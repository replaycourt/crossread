import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scopeFiles } from './starter-scope-files.ts';

test('scope files: feeds and supplements of the scope series, as sparse-checkout patterns', () => {
  const csv = readFileSync(new URL('../tests/fixtures/val/series.csv', import.meta.url), 'utf8');
  assert.deepEqual(scopeFiles(csv, 'cloud9'), ['/val/events_9000003_grid.jsonl.zst', '/val-ability-supplements/9000003.jsonl.zst']);
  const all = scopeFiles(csv, 'all');
  assert.equal(all.length, 7, 'four feeds, three supplements (the meta-only series has none)');
  assert.ok(all.every((p) => p.startsWith('/val')));
});
