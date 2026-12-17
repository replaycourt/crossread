import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderFixtureFiles, staleFixtureFiles } from './make-fixtures.ts';

test('generated fixtures on disk are up to date (run `npm run fixtures` after changing scenarios)', () => {
  assert.deepEqual(staleFixtureFiles(), []);
});

test('fixtures contain no UUID-shaped ids and no data-like file types', () => {
  const files = renderFixtureFiles();
  for (const [rel, text] of Object.entries(files)) {
    assert.ok(!/\.(zst|jsonl)$/.test(rel), rel);
    assert.ok(!/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(text), `${rel} has a UUID-shaped id`);
  }
});
