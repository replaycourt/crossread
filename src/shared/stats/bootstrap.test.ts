import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clusterRatioInterval, mulberry32, pearson, ranks, seedOf, spearman, spearmanInterval } from './bootstrap.ts';

test('the PRNG and the seeds are deterministic', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  const xs = Array.from({ length: 5 }, () => a());
  assert.deepEqual(xs, Array.from({ length: 5 }, () => b()));
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  assert.equal(seedOf('3429|haven|atk'), seedOf('3429|haven|atk'));
  assert.notEqual(seedOf('3429|haven|atk'), seedOf('3429|haven|def'));
});

test('ranks share ties, Spearman is Pearson on ranks', () => {
  assert.deepEqual(ranks([10, 30, 20, 30]), [1, 3.5, 2, 3.5]);
  assert.equal(spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1);
  assert.equal(spearman([1, 2, 3, 4], [40, 30, 20, 10]), -1);
  // monotone but not linear: Spearman 1, Pearson below 1
  assert.equal(spearman([1, 2, 3, 4, 5], [1, 4, 9, 16, 100]), 1);
  assert.ok(pearson([1, 2, 3, 4, 5], [1, 4, 9, 16, 100]) < 1);
  assert.ok(Number.isNaN(spearman([1, 1, 1], [1, 2, 3])), 'no spread: undefined');
  // textbook example (n = 10, ρ = −0.1758 from d² = 194)
  const iq = [106, 100, 86, 101, 99, 103, 97, 113, 112, 110];
  const tv = [7, 27, 2, 50, 28, 29, 20, 12, 6, 17];
  assert.ok(Math.abs(spearman(iq, tv) - (1 - (6 * 194) / (10 * 99))) < 1e-12);
});

test('cluster bootstrap of a ratio: inside the data range, reproducible, wider with fewer clusters', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ num: 8 + (i % 3), den: 12 }));
  const ci = clusterRatioInterval(many, { seed: 7 })!;
  const point = many.reduce((a, c) => a + c.num, 0) / many.reduce((a, c) => a + c.den, 0);
  assert.ok(ci[0] <= point && point <= ci[1]);
  assert.ok(ci[0] >= 8 / 12 && ci[1] <= 10 / 12);
  assert.deepEqual(clusterRatioInterval(many, { seed: 7 }), ci, 'same seed, same interval');
  const few = clusterRatioInterval(many.slice(0, 3), { seed: 7 })!;
  assert.ok(few[1] - few[0] >= ci[1] - ci[0]);
  assert.deepEqual(clusterRatioInterval([{ num: 5, den: 10 }], { seed: 1 }), [0.5, 0.5], 'one cluster: no spread');
  assert.equal(clusterRatioInterval([], {}), null);
});

test('Spearman bootstrap interval covers the estimate and needs three pairs', () => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8];
  const y = [2, 1, 4, 3, 6, 5, 8, 7];
  const rho = spearman(x, y);
  const ci = spearmanInterval(x, y, { seed: 3 })!;
  assert.ok(ci[0] <= rho && rho <= ci[1] && ci[1] <= 1);
  assert.equal(spearmanInterval([1, 2], [1, 2]), null);
});
