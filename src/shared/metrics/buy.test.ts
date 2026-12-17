import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buyType, isPistolRound } from './buy.ts';

test('pistol rounds are the first of each regulation half only', () => {
  assert.deepEqual([1, 2, 12, 13, 14, 25].map(isPistolRound), [true, false, false, true, false, false]);
});

test('buy thresholds: eco < 5,000 <= force < 20,000 <= full', () => {
  assert.equal(buyType(4_999, 2), 'eco');
  assert.equal(buyType(5_000, 2), 'force');
  assert.equal(buyType(19_999, 2), 'force');
  assert.equal(buyType(20_000, 2), 'full');
  assert.equal(buyType(30_000, 13), 'pistol');
});
