import { test } from 'node:test';
import assert from 'node:assert/strict';
import { median, quantile } from './quantile.ts';

test('median and quantile with linear interpolation', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.equal(quantile([1, 2, 3, 4, 5], 0.8), 4.2);
  assert.equal(quantile([7], 0.3), 7);
  assert.ok(Number.isNaN(median([])));
});
