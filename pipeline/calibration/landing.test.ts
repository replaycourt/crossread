import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alongHeading, bucketOf, calibrateAbility, estimateLanding, headingDeg, pitchDeg, quantile, trainBuckets, type PairRecord } from './landing.ts';
import { rng } from '../../tests/fixtures/lib/grid-builder.ts';

/** Synthetic throws: distance grows with pitch (1,000 cm + 60 cm per degree), victims scattered ±150 cm. */
function throws(n: number, seed: number): PairRecord[] {
  const rand = rng(seed);
  const out: PairRecord[] = [];
  for (let i = 0; i < n; i++) {
    const heading = rand() * 2 * Math.PI;
    const pitch = -10 + rand() * 30;
    const vz = Math.sin((pitch * Math.PI) / 180);
    const h = Math.cos((pitch * Math.PI) / 180);
    const vx = Math.cos(heading) * h;
    const vy = Math.sin(heading) * h;
    const d = 1000 + 60 * pitch;
    const cx = rand() * 5000;
    const cy = rand() * 5000;
    const tx = cx + Math.cos(heading) * d + (rand() - 0.5) * 300;
    const ty = cy + Math.sin(heading) * d + (rand() - 0.5) * 300;
    out.push({ ability: 'fx-molly', cx, cy, vx, vy, vz, tx, ty, dt: 1, series: `s${i % 12}`, hz: 5 });
  }
  return out;
}

test('angles and buckets', () => {
  assert.equal(Math.round(pitchDeg(Math.sin(Math.PI / 6))), 30);
  assert.equal(Math.round(headingDeg(0, 1)), 90);
  assert.equal(bucketOf(Math.sin((7 * Math.PI) / 180)), 1);
  assert.equal(bucketOf(Math.sin((-3 * Math.PI) / 180)), -1);
  assert.equal(alongHeading({ ability: 'x', cx: 0, cy: 0, vx: 1, vy: 0, vz: 0, tx: 300, ty: 400, dt: 0 }), 300);
  assert.equal(quantile([1, 2, 3, 4, 5], 0.8), 4.2);
});

test('bucket model learns distance by pitch and estimates along the heading', () => {
  const model = trainBuckets(throws(2000, 1));
  const flat = model.buckets['0']!;
  const steep = model.buckets['3']!;
  assert.ok(Math.abs(flat - (1000 + 60 * 2.5)) < 60, `flat ${flat}`);
  assert.ok(Math.abs(steep - (1000 + 60 * 17.5)) < 60, `steep ${steep}`);
  const e = estimateLanding(model, 0, 0, 0, 1, 0)!;
  assert.ok(Math.abs(e.x) < 1e-6 && Math.abs(e.y - flat) < 1e-6);
  assert.equal(estimateLanding(model, 0, 0, 0, 0, 1), undefined, 'straight up has no heading');
});

test('held-out calibration beats the at-the-caster baseline and is marked calibrated', () => {
  const cal = calibrateAbility('fx-molly', 5, throws(600, 2));
  assert.equal(cal.series, 12);
  assert.ok(cal.calibrated);
  assert.ok(cal.p50 < 200, `p50 ${cal.p50}`);
  assert.ok(cal.p80 >= cal.p50);
  assert.ok(cal.baselineP50 > 900);
  const thin = calibrateAbility('fx-molly', 1, throws(20, 3));
  assert.equal(thin.calibrated, false, 'fewer than 30 pairs');
});
