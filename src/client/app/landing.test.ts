import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ModelCard } from '../../shared/contract/index.ts';
import { landingSummary } from './landing.ts';

const card = (p50: number[], over: Partial<ModelCard['entries'][number]> = {}): ModelCard => ({
  entries: p50.map((v, i) => ({ ability: `a${i}`, name: `Ability ${i}`, agent: 'Test', kind: 'thrown', hz: 5, pairs: 100, series: 20, p50: v, p80: v * 2, baselineP50: 2000, method: 'calibrated', ...over })),
}) as unknown as ModelCard;

test('one ability far off the rest is named, the range covers the others', () => {
  const s = landingSummary(card([700, 1457, 536, 838]))!;
  assert.deepEqual(s.p50, [536, 838]);
  assert.deepEqual(s.outlier, { name: 'Ability 1', agent: 'Test', p50: 1457 });
  assert.equal(s.pairs, 400, 'its damage events still count');
  assert.deepEqual(s.p80, [1072, 2914], 'the P80 range keeps every ability');
});

test('no outlier at 1.5 times the next one, nor among two abilities', () => {
  assert.deepEqual(landingSummary(card([500, 800, 1200]))!.p50, [500, 1200]);
  assert.equal(landingSummary(card([500, 800, 1200]))!.outlier, undefined);
  assert.equal(landingSummary(card([500, 800, 1201]))!.outlier!.p50, 1201);
  assert.equal(landingSummary(card([500, 5000]))!.outlier, undefined);
});

test('borrowed calibrations and the other sampling rate stay out', () => {
  assert.equal(landingSummary(card([500], { method: 'borrowed' })), null);
  assert.equal(landingSummary(card([500]), 1), null);
});
