// Tests of the leak guard (tools/check-no-data.mjs, tools/qa/leak-guard.ts). Synthetic inputs only: made-up names
// and ids, temp folders under <ideas>/.tmp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isIgnored, parseGitignore } from './gitignore.ts';
import {
  BUILD_ROOT, IDEAS_TMP, RECEIPT_LINES_MAX, checkPath, checkText, defaultDataDir, loadFingerprints, scanDist, scanTree,
  type CheckContext, type Fingerprints,
} from './leak-guard.ts';

const FP: Fingerprints = {
  nicknames: new Set(['zorblax', 'quenta', 'mirvel', 'tollu']),
  phraseNicknames: ['mr fixture'],
  seriesIds: new Set(['1234567']),
  gameKeys: new Set(['1234567:1', '1234567:2', '1234567:3']),
  gameIds: new Set(['0a0b0c0d-1111-4222-8333-444455556666']),
  teamNames: new Set(['Made Up Team']),
};
const TREE: CheckContext = { mode: 'tree', fingerprints: FP };
const DIST: CheckContext = { mode: 'dist', fingerprints: FP };
const rules = (list: { rule: string; severity: string }[]) => list.map((f) => `${f.severity}:${f.rule}`).sort();

let tmpCount = 0;
function tmpDir(): string {
  const dir = join(IDEAS_TMP, `cr-E-test-${process.pid}-${++tmpCount}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}
function put(root: string, rel: string, text: string): void {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
}

test('gitignore: basename, anchored, directory-only and negated patterns', () => {
  const r = parseGitignore('node_modules/\n*.zst\n/meta/\npublic/data/\n.idea/workspace.xml\n*.log\n!keep.log\n# comment\n');
  assert.equal(isIgnored(r, 'node_modules', true), true);
  assert.equal(isIgnored(r, 'a/node_modules', true), true);
  assert.equal(isIgnored(r, 'node_modules', false), false);
  assert.equal(isIgnored(r, 'x/y/events.zst', false), true);
  assert.equal(isIgnored(r, 'meta', true), true);
  assert.equal(isIgnored(r, 'tests/fixtures/meta', true), false);
  assert.equal(isIgnored(r, 'public/data', true), true);
  assert.equal(isIgnored(r, 'src/public/data', true), false);
  assert.equal(isIgnored(r, '.idea/workspace.xml', false), true);
  assert.equal(isIgnored(r, '.idea/misc.xml', false), false);
  assert.equal(isIgnored(r, 'a.log', false), true);
  assert.equal(isIgnored(r, 'keep.log', false), false);
  const nested = parseGitignore('*.png\n', 'shots');
  assert.equal(isIgnored(nested, 'shots/a.png', false), true);
  assert.equal(isIgnored(nested, 'docs/a.png', false), false);
});

test('path rules: raw formats, starter folders and feed names fail; synthetic fixtures may sit in meta/ and val/', () => {
  assert.deepEqual(rules(checkPath('x/events_1234567_grid.jsonl.zst', TREE)), ['error:raw-format', 'error:starter-file']);
  assert.deepEqual(rules(checkPath('data/cache.jsonl', TREE)), ['error:raw-format']);
  assert.deepEqual(rules(checkPath('meta/players.csv', TREE)), ['error:starter-path']);
  assert.deepEqual(rules(checkPath('tests/fixtures/meta/players.csv', TREE)), []);
  assert.deepEqual(rules(checkPath('public/data/index.json', TREE)), ['error:public-data']);
  assert.deepEqual(rules(checkPath('docs/brief.pdf', TREE)), ['error:pdf']);
  assert.deepEqual(rules(checkPath('briefs/brief.pdf', DIST)), []);
  assert.deepEqual(rules(checkPath('assets/x.js.gz', DIST)), ['warning:archive']);
  assert.deepEqual(rules(checkPath('meta.csv', DIST)), ['error:dist-csv']);
});

test('JSON: GRID keys fail outside fixtures, UUIDs fail everywhere, shard-shaped files fail in the tree', () => {
  const raw = JSON.stringify([{ id: 'fxenv-1', seriesStateDelta: {}, events: [] }]);
  assert.deepEqual(rules(checkText('tests/e2e/x.json', raw, TREE)), ['error:forbidden-key']);
  assert.deepEqual(rules(checkText('tests/fixtures/feeds/1.feed.json', raw, TREE)), []);
  const withUuid = JSON.stringify({ id: '9a9b9c9d-aaaa-4bbb-8ccc-dddddddddddd' });
  assert.deepEqual(rules(checkText('tests/fixtures/x.json', withUuid, TREE)), ['error:uuid']);
  const shard = JSON.stringify({ team: '1', map: 'haven', games: [], rounds: [], casts: {}, kills: {} });
  assert.deepEqual(rules(checkText('docs/golden.json', shard, TREE)), ['error:shard-shaped']);
  assert.deepEqual(rules(checkText('data/t/1/haven.json', shard, DIST)), []);
  assert.deepEqual(rules(checkText('pipeline/maps/vapi-maps.json', JSON.stringify({ uuid: '9a9b9c9d-aaaa-4bbb-8ccc-dddddddddddd' }), TREE)), []);
});

test('real-corpus fingerprints: player names and game keys in data files, real ids in fixtures', () => {
  const golden = JSON.stringify([{ killer: 'zorblax', victim: 'quenta' }, { killer: 'mirvel', victim: 'tollu' }]);
  assert.deepEqual(rules(checkText('tests/golden.json', golden, TREE)), ['error:real-names']);
  const two = JSON.stringify([{ killer: 'zorblax', victim: 'quenta' }]);
  assert.deepEqual(rules(checkText('tests/golden.json', two, TREE)), []);
  assert.deepEqual(rules(checkText('tests/keys.json', JSON.stringify(['1234567:1', '1234567:2', '1234567:3']), TREE)), ['error:real-game-keys']);
  assert.deepEqual(rules(checkText('tests/fixtures/meta/games.csv', 'series_id,x\n1234567,1\n', TREE)), ['error:fixture-real-id']);
  assert.deepEqual(rules(checkText('tests/fixtures/meta/games.csv', 'series_id,x\n9000001,1\n', TREE)), []);
  assert.deepEqual(rules(checkText('docs/x.md', 'game 0a0b0c0d-1111-4222-8333-444455556666', TREE)), ['error:real-game-keys', 'warning:uuid-text']);
});

test('receipt-like lines: a short example warns, a per-round excerpt fails', () => {
  const line = (i: number) => `| 20 Jul | R${i} | zorblax opened A Long | 0:${String(10 + i).padStart(2, '0')} |`;
  const few = Array.from({ length: 2 }, (_, i) => line(i + 1)).join('\n');
  assert.deepEqual(rules(checkText('docs/a.md', few, TREE)), ['warning:receipt-lines']);
  const many = Array.from({ length: RECEIPT_LINES_MAX + 1 }, (_, i) => line(i + 1)).join('\n');
  assert.deepEqual(rules(checkText('docs/a.md', many, TREE)), ['error:receipt-lines']);
  // aggregates with a name but no round reference and round time pass
  assert.deepEqual(rules(checkText('docs/a.md', 'zorblax · Toxic Screen · 68/100 rounds · buy phase', TREE)), []);
  // without fingerprints (CI) name rules are skipped
  assert.deepEqual(rules(checkText('docs/a.md', many, { mode: 'tree', fingerprints: null })), []);
});

test('dist assets with GRID raw keys fail; clean bundles pass', () => {
  assert.deepEqual(rules(checkText('assets/index.js', 'const a = {"seriesStateDelta": {}}', DIST)), ['error:dist-raw-key']);
  assert.deepEqual(rules(checkText('assets/index.js', 'const FORBIDDEN = ["seriesStateDelta", "grid_event_id"];', DIST)), []);
});

test('scanTree: ignored raw files warn, committed raw files fail, missing ignore lines fail', () => {
  const root = tmpDir();
  try {
    put(root, '.gitignore', 'node_modules/\ndist/\n.tmp/\npublic/data/\n*.zst\n');
    put(root, 'src/a.ts', 'export const a = 1;\n');
    put(root, 'cache/x.zst', 'x');
    put(root, 'leak/rounds.jsonl', '{}\n');
    put(root, 'public/data/index.json', '{}');
    const res = scanTree(root, null);
    assert.deepEqual(rules(res.findings), ['error:gitignore', 'error:raw-format', 'warning:raw-in-build']);
    assert.equal(res.scanned, 3);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('scanDist: data/ must match the manifest; non-Cloud9 scope fails only when publishing', () => {
  const dist = tmpDir();
  try {
    const shard = JSON.stringify({ team: '1', map: 'haven', games: [], rounds: [], casts: {}, kills: {} });
    put(dist, 'index.html', '<!doctype html>');
    put(dist, 'data/t/1/haven.json', shard);
    put(dist, 'data/extra.json', '{}');
    const sha = createHash('sha256').update(shard).digest('hex');
    put(dist, 'data/manifest.json', JSON.stringify({ scope: 'all', generator: 'x', counts: {}, hashes: { 't/1/haven.json': sha } }));
    assert.deepEqual(rules(scanDist(dist, null).findings), ['error:dist-unlisted', 'warning:dist-scope']);
    assert.deepEqual(rules(scanDist(dist, null, { publish: true }).findings), ['error:dist-scope', 'error:dist-unlisted']);
    put(dist, 'data/t/1/haven.json', shard + ' ');
    assert.ok(rules(scanDist(dist, null).findings).includes('error:dist-hash'));
  } finally { rmSync(dist, { recursive: true, force: true }); }
});

test('the build folder itself is clean (no GRID data or per-round records would be committed)', () => {
  const dataDir = defaultDataDir();
  const res = scanTree(BUILD_ROOT, dataDir ? loadFingerprints(dataDir) : null);
  const errors = res.findings.filter((f) => f.severity === 'error').map((f) => `${f.rule} ${f.file}${f.line ? `:${f.line}` : ''}`);
  assert.deepEqual(errors, []);
});
