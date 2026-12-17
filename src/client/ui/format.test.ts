import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bandLabel, bandStatus, ciText, comparePatch, fmtClock, fmtDate, fmtDateShort, fmtInt, fmtMetres, intervalLabel, mapName, patchRange, pct,
  plural, wilson,
} from './format.ts';

test('wilson matches published 95 % values', () => {
  // 63 of 100 → 0.5322–0.7181 (standard Wilson score interval)
  const [lo, hi] = wilson(63, 100);
  assert.ok(Math.abs(lo - 0.5322) < 5e-4, String(lo));
  assert.ok(Math.abs(hi - 0.7181) < 5e-4, String(hi));
  const [a, b] = wilson(0, 10);
  assert.equal(a, 0);
  assert.ok(Math.abs(b - 0.2775) < 5e-4, String(b));
  assert.deepEqual(wilson(0, 0), [0, 1]);
});

test('clock, dates and numbers read like the mockups', () => {
  assert.equal(fmtClock(28), '0:28');
  assert.equal(fmtClock(74.9), '1:14');
  assert.equal(fmtClock(-3), 'buy');
  assert.equal(fmtClock(-3, 'buy phase'), 'buy phase');
  assert.equal(fmtDate('2026-07-20T18:02:00Z'), '20 Jul 2026');
  assert.equal(fmtDate('2026-07-20T18:02:00Z', { year: false }), '20 Jul');
  assert.equal(fmtDateShort('2026-07-20T18:02:00Z'), '07/20');
  assert.equal(pct(0.634), '63%');
  assert.equal(pct(0.001), '<1%');
  assert.equal(pct(0.999), '>99%');
  assert.equal(ciText(0.53, 0.72), '95% CI 53–72%');
  assert.equal(fmtInt(1490), '1,490');
  assert.equal(plural(1, 'round'), '1 round');
  assert.equal(plural(12, 'round'), '12 rounds');
  assert.equal(fmtMetres(1073), '10.7 m');
  assert.equal(fmtMetres(2440), '24 m');
  assert.equal(mapName('haven'), 'Haven');
});

test('patches sort numerically and print as a range', () => {
  assert.ok(comparePatch('12.11', '12.02') > 0);
  assert.ok(comparePatch('13.01', '12.11') > 0);
  assert.equal(patchRange(['12.11', '12.02', '12.05', '12.02']), '12.02–12.11');
  assert.equal(patchRange(['13.04']), '13.04');
  assert.equal(patchRange([]), '–');
});

test('bar text alternatives carry what colour and hatch show (J3: thin sample, held / more / less)', () => {
  assert.equal(intervalLabel(15, 25, 0.4072, 0.7655), '15 of 25, 95% CI 41–77%');
  assert.equal(intervalLabel(4, 7, 0.2, 0.84, true), '4 of 7, 95% CI 20–84%, thin sample');
  assert.equal(bandStatus(3, 7, 3), 'held');
  assert.equal(bandStatus(3, 7, 7), 'held');
  assert.equal(bandStatus(3, 7, 8), 'more');
  assert.equal(bandStatus(3, 7, 2), 'less');
  assert.equal(bandLabel(12, 3, 7, 4.94), 'band 3–7 of 12, expected 4.9');
  assert.equal(bandLabel(12, 3, 7, 4.94, 0), 'band 3–7 of 12, expected 4.9, actual 0 (less)');
  assert.equal(bandLabel(12, 3, 7, 7.2, 10), 'band 3–7 of 12, expected 7.2, actual 10 (more)');
  assert.equal(bandLabel(12, 3, 7, 5, 5), 'band 3–7 of 12, expected 5.0, actual 5 (held)');
});
