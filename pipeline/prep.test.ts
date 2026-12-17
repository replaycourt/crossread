// `npm run prep` without usable starter data prints the usage text and exits 2, not a raw ENOENT stack trace (J4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { DEFAULT_DATA_DIR, PREP_USAGE, prepOptions } from './prep.ts';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const FIXTURES = fileURLToPath(new URL('../tests/fixtures/', import.meta.url));

test('prepOptions: --data, then STL_DATA_DIR, then the sibling default', () => {
  const a = prepOptions({ data: FIXTURES }, { STL_DATA_DIR: '/elsewhere' }, HERE);
  assert.ok(!('error' in a));
  assert.equal(a.dataDir, resolve(FIXTURES));
  assert.equal(a.scope, 'cloud9');
  const b = prepOptions({ scope: 'all' }, { STL_DATA_DIR: FIXTURES }, HERE);
  assert.ok(!('error' in b) && b.scope === 'all');
  const c = prepOptions({}, {}, HERE);
  assert.ok('error' in c);
  assert.match(c.error, /no starter data: pass --data <starter clone> or set STL_DATA_DIR/);
  assert.ok(c.error.includes(join(HERE, DEFAULT_DATA_DIR)), 'says where it looked');
});

test('prepOptions: a wrong folder and a bad scope give a message, not an exception', () => {
  const wrong = prepOptions({ data: HERE }, {}, HERE);
  assert.ok('error' in wrong && /is not a starter clone \(no val\/series\.csv, no meta\/ tables\)/.test(wrong.error));
  const inner = prepOptions({ data: join(FIXTURES, 'meta') }, {}, HERE);
  assert.ok('error' in inner && /is not a starter clone/.test(inner.error), 'meta/ itself is not the clone root');
  const scope = prepOptions({ data: FIXTURES, scope: 'vct' }, {}, HERE);
  assert.ok('error' in scope && /--scope must be cloud9 or all, got "vct"/.test(scope.error));
});

test('npm run prep without --data and without STL_DATA_DIR prints the usage, exit 2, no stack trace', () => {
  const env = { ...process.env };
  delete env['STL_DATA_DIR'];
  // cwd = pipeline/, so the sibling default (../stl-hackathon-2026-grid-starter) points into the repo, where it never is
  const run = spawnSync(process.execPath, [join(HERE, 'prep.ts')], { cwd: HERE, env, encoding: 'utf8', timeout: 60_000 });
  assert.equal(run.status, 2, run.stderr);
  assert.match(run.stderr, /^prep: no starter data: pass --data <starter clone> or set STL_DATA_DIR/);
  assert.ok(run.stderr.includes(PREP_USAGE), 'the usage text follows');
  assert.doesNotMatch(run.stderr, /ENOENT|\n\s+at /, 'no raw error or stack trace');
  assert.equal(run.stdout, '');
  const help = spawnSync(process.execPath, [join(HERE, 'prep.ts'), '--help'], { cwd: HERE, env, encoding: 'utf8', timeout: 60_000 });
  assert.equal(help.status, 0);
  assert.equal(help.stdout.trim(), PREP_USAGE);
});
