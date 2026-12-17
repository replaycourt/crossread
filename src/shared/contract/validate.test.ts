import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkShardBudget, findForbiddenContent } from './validate.ts';
import { SHARD_BUDGET_GZIP_BYTES, isMapId } from './index.ts';

test('a clean shard-like value has no problems', () => {
  const value = { team: '3429', map: 'haven', games: [{ key: '2934512:1', lineup: ['a', 'b'] }], rounds: [] };
  assert.deepEqual(findForbiddenContent(value), []);
});

test('forbidden keys are found at any depth with their path', () => {
  const value = { rounds: [{ fk: { grid_event_id: 'x' } }], seriesState: {} };
  const problems = findForbiddenContent(value);
  assert.deepEqual(problems.map((p) => p.path).sort(), ['$.rounds[0].fk.grid_event_id', '$.seriesState']);
});

test('UUID-shaped strings and keys are flagged (GRID event and game ids)', () => {
  const uuid = '8b23f47e-4205-49d0-9c0d-844ed4e9afac';
  const problems = findForbiddenContent({ games: [{ key: uuid }], byId: { [uuid]: 1 } });
  assert.equal(problems.length, 2);
});

test('shard budget', () => {
  assert.deepEqual(checkShardBudget(SHARD_BUDGET_GZIP_BYTES), []);
  assert.equal(checkShardBudget(SHARD_BUDGET_GZIP_BYTES + 1).length, 1);
});

test('map ids', () => {
  assert.ok(isMapId('summit'));
  assert.ok(!isMapId('Haven'));
});
