import { test } from 'node:test';
import assert from 'node:assert/strict';
import { median, quantile } from './stats.ts';

test('median', () => {
  assert.equal(median([]), undefined);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test('quantile interpolates linearly', () => {
  assert.equal(quantile([], 0.5), undefined);
  assert.equal(quantile([0, 10], 0.25), 2.5);
  assert.equal(quantile([5], 0.9), 5);
  assert.equal(quantile([1, 2, 3, 4, 5], 1), 5);
});
