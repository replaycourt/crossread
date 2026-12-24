// Tests of the leak guard (tools/check-no-data.mjs, tools/qa/leak-guard.ts). Synthetic inputs only: made-up names
// and ids, temp folders under <project>/.tmp (or $CR_TEST_TMP when set).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join, resolve } from 'node:path';
import { isIgnored, parseGitignore } from './gitignore.ts';
import {
  BUILD_ROOT, IDEAS_TMP, RAW_KEY_LINES_MAX, RECEIPT_LINES_MAX, SIBLING_STARTER, UUID_TEXT_MAX, checkPath, checkText,
  defaultDataDir, listTreeFiles, loadFingerprints, scanDist, scanTree,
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

/** Parent of the temp folders: $CR_TEST_TMP (a sandbox; created when absent), else <project>/.tmp. */
const TEST_TMP = process.env['CR_TEST_TMP'] ? resolve(process.env['CR_TEST_TMP']) : IDEAS_TMP;
function tmpDir(): string {
  mkdirSync(TEST_TMP, { recursive: true });
  return mkdtempSync(join(TEST_TMP, 'cr-E-test-'));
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

// The next two tests come from the leak-guard red-team (docs/jetbrains/junie/reports/J5.md): Junie found the holes of the
// first test; the lead's review of that fix found the second (media extensions were never opened).
test('red-team J5: raw feed lines under any extension, starter folders in another case, archive payloads under harmless names', () => {
  const feed = Array.from({ length: RAW_KEY_LINES_MAX + 1 }, (_, i) => JSON.stringify({ seriesStateDelta: {}, sequenceNumber: i })).join('\n');
  for (const f of ['data/a.jsonl.txt', 'data/a.json.bak', 'docs/a.md', 'src/a.ts', 'data/a.json', 'tests/fixtures/a.txt']) {
    assert.deepEqual(rules(checkText(f, feed, TREE)), ['error:raw-key-lines'], f);
  }
  const few = feed.split('\n').slice(0, RAW_KEY_LINES_MAX).join('\n');
  assert.deepEqual(rules(checkText('docs/a.md', few, TREE)), []);
  assert.deepEqual(rules(checkPath('docs/Meta/games.csv', TREE)), ['error:starter-path']);
  assert.deepEqual(rules(checkPath('src/VAL/x.txt', TREE)), ['error:starter-path']);
  const b64 = gzipSync(Buffer.from(Array.from({ length: 600 }, (_, i) => (i * i * 7919 + i) % 251))).toString('base64');
  assert.deepEqual(rules(checkText('src/a.ts', `export const b = "${b64}";`, TREE)), ['error:base64-archive']);
  const root = tmpDir();
  try {
    put(root, '.gitignore', 'node_modules/\ndist/\n.tmp/\npublic/data/\n*.zst\n*.jsonl\n');
    writeFileSync(join(root, 'a.bin'), gzipSync(Buffer.from(feed)));
    writeFileSync(join(root, 'b.dat'), Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0, 1, 2]));
    writeFileSync(join(root, 'c.bin'), Buffer.from([1, 2, 3, 0, 0]));
    assert.deepEqual(rules(scanTree(root, null).findings), ['error:archive-content', 'error:archive-content', 'error:unreadable']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('red-team J5 review: data disguised under an image, font or PDF extension fails; real media pass', () => {
  const feed = Array.from({ length: 20 }, (_, i) => JSON.stringify({ seriesStateDelta: {}, sequenceNumber: i })).join('\n');
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  for (const mode of ['tree', 'dist'] as const) {
    const root = tmpDir();
    try {
      put(root, '.gitignore', 'node_modules/\ndist/\n.tmp/\npublic/data/\n*.zst\n*.jsonl\n');
      writeFileSync(join(root, 'shot.png'), png);
      writeFileSync(join(root, 'font.woff2'), Buffer.from([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0]));
      writeFileSync(join(root, 'empty.png'), Buffer.alloc(0));
      writeFileSync(join(root, 'feed.png'), gzipSync(Buffer.from(feed)));
      writeFileSync(join(root, 'lines.woff2'), feed);
      writeFileSync(join(root, 'brief.pdf'), feed);
      const found = (mode === 'tree' ? scanTree(root, null) : scanDist(root, null)).findings;
      assert.deepEqual(found.filter((f) => ['archive-content', 'disguised-binary'].includes(f.rule)).map((f) => `${f.rule} ${f.file}`).sort(),
        ['archive-content feed.png', 'disguised-binary brief.pdf', 'disguised-binary lines.woff2'], mode);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }
});

// From the Air review of the guard (docs/jetbrains/air/2026-12-17-leak-guard.md, F1 and F3).
test('Air review A2: a .json that does not parse gets the text rules, a BOM does not hide JSON, pasted ids fail', () => {
  const ids = ['3a3b3c3d-4444-4555-8666-777788889999', '9a9b9c9d-aaaa-4bbb-8ccc-dddddddddddd', '1a1b1c1d-2222-4333-8444-555566667777',
    '2a2b2c2d-3333-4444-8555-666677778888'];
  const lines = ids.map((id, i) => JSON.stringify({ id, round: i + 1 })).join('\n');
  assert.deepEqual(rules(checkText('docs/events.json', lines, TREE)), ['error:uuid-text']);
  assert.deepEqual(rules(checkText('docs/events.txt', lines, TREE)), ['error:uuid-text']);
  const few = ids.slice(0, UUID_TEXT_MAX).join(' ');
  assert.deepEqual(rules(checkText('docs/example.md', few, TREE)), ['warning:uuid-text']);
  assert.deepEqual(rules(checkText('docs/game.json', '\uFEFF' + JSON.stringify({ gameId: ids[0] }), TREE)), ['error:uuid']);
});

// The remaining A2 items (F4\u2013F10), owner E. Without starter data (CI) unless a test says otherwise.
const NO_DATA: CheckContext = { mode: 'tree', fingerprints: null };
const fakeFk = (i: number) => ({ t: 10 + i, by: 'us', killer: 'Made Up One', victim: 'Made Up Two', weapon: 'vandal', kx: 100 * i, ky: 200, vx: 300, vy: 400, zone: 'A Long' });
const fakeRound = (i: number) => ({ g: 0, r: i, side: 'atk', won: i % 2 === 0, winType: 'elim', buy: 'full', oppBuy: 'eco', fk: fakeFk(i), opHolders: [] });

test('Air review A2 F4: per-round records with the shard key signature fail without starter data (JSON at any depth, CSV, tables, JSON lines)', () => {
  const rounds = [1, 2, 3].map(fakeRound);
  const json: [string, unknown][] = [
    ['docs/qa/rounds.json', rounds],
    ['tests/golden/haven.json', { team: 'Made Up Team', maps: { haven: { rounds } } }],
    ['data/by-round.json', { r1: fakeRound(1), r2: fakeRound(2) }],
    // kills as prep writes them: one array per key
    ['docs/kills.json', { kills: { round: [0, 1], t: [5.5, 7], killer: ['Made Up One', 'Made Up Two'], victim: ['Made Up Two', 'Made Up One'], weapon: ['vandal', 'ghost'], kx: [1, 2], ky: [3, 4], vx: [5, 6], vy: [7, 8], killerTeam: ['us', 'them'] } }],
    // a synthetic fixture never holds prep output (tests/fixtures/ holds GRID input and meta CSVs)
    ['tests/fixtures/rounds.json', rounds],
  ];
  for (const [file, value] of json) assert.deepEqual(rules(checkText(file, JSON.stringify(value), NO_DATA)), ['error:round-records'], file);
  // a shard wrapped in another object is still a shard
  const shard = { team: '1', map: 'haven', games: [], rounds: [], casts: {}, kills: {} };
  assert.deepEqual(rules(checkText('docs/wrapped.json', JSON.stringify({ haven: shard }), NO_DATA)), ['error:shard-shaped']);
  // and the other files prep writes: a featured backtest with its frozen brief, the calibration summary
  const backtest = { key: '9000001:1', side: 'atk', hash: 'fx', brief: { cutoff: '2026-04-01', training: { maps: [] }, patterns: [] } };
  assert.deepEqual(rules(checkText('docs/bt.json', JSON.stringify({ featured: backtest }), NO_DATA)), ['error:shard-shaped']);
  assert.deepEqual(rules(checkText('docs/cal.json', JSON.stringify({ forecasts: 3, inside80: 2, coverage: [] }), NO_DATA)), ['error:shard-shaped']);
  // CSV and TSV headers with the record keys
  const csv = 'g,r,side,won,winType,buy,oppBuy\n0,1,atk,true,elim,pistol,pistol\n0,2,atk,false,boom,eco,full\n';
  assert.deepEqual(rules(checkText('docs/rounds.csv', csv, NO_DATA)), ['error:round-records']);
  const tsv = ['round\tt\tkiller\tvictim\tweapon\tkx\tky', '0\t5.5\tMade Up One\tMade Up Two\tvandal\t1\t2', '1\t7\tMade Up Two\tMade Up One\tghost\t3\t4'].join('\n');
  assert.deepEqual(rules(checkText('docs/kills.tsv', tsv, NO_DATA)), ['error:round-records']);
  // JSON lines in a text file
  assert.deepEqual(rules(checkText('docs/rounds.txt', rounds.map((r) => JSON.stringify(r)).join('\n'), NO_DATA)), ['error:round-records']);
  // a Markdown table: a short worked example passes, a per-round table fails
  const md = (n: number) => ['| r | side | won | winType | buy |', '|---|---|---|---|---|', ...Array.from({ length: n }, (_, i) => `| ${i + 1} | atk | yes | elim | full |`)].join('\n');
  assert.deepEqual(rules(checkText('docs/a.md', md(RECEIPT_LINES_MAX), NO_DATA)), []);
  assert.deepEqual(rules(checkText('docs/a.md', md(RECEIPT_LINES_MAX + 1), NO_DATA)), ['error:round-records']);
  // a single example record, ordinary JSON and header-only CSVs pass
  assert.deepEqual(rules(checkText('docs/example.json', JSON.stringify({ round: fakeRound(1) }), NO_DATA)), []);
  assert.deepEqual(rules(checkText('docs/points.json', JSON.stringify([{ t: 1, x: 2, y: 3, zone: 'A' }, { t: 2, x: 3, y: 4, zone: 'B' }]), NO_DATA)), []);
  assert.deepEqual(rules(checkText('docs/schema.csv', 'g,r,side,won,winType\n', NO_DATA)), []);
  assert.deepEqual(rules(checkText('package.json', JSON.stringify({ name: 'x', scripts: { test: 'node --test' } }), NO_DATA)), []);
  // derived shards are what the hosted demo is for
  assert.deepEqual(rules(checkText('data/t/1/haven.json', JSON.stringify({ rounds }), DIST)), []);
});

test('Air review A2 F5: starter CSV headers fail without starter data; fixtures mirror them, but not with real nicknames', () => {
  assert.deepEqual(rules(checkText('docs/games.csv', 'title,series_id,game_id,game_number,map\nval,9000001,fxgame-1,1,haven\n', NO_DATA)), ['error:starter-csv']);
  assert.deepEqual(rules(checkText('src/export.csv', 'series_id,game_number,kills\n9000001,1,20\n', NO_DATA)), ['error:starter-csv']);
  assert.deepEqual(rules(checkText('docs/ids.txt', 'game_id;map\nfxgame-1;haven\n', NO_DATA)), ['error:starter-csv']);
  // three starter columns and any id column (a meta table the fixtures do not mirror)
  assert.deepEqual(rules(checkText('docs/events.csv', 'title,event_id,event,stage\nval,7,Made Up Cup,Final\n', NO_DATA)), ['error:starter-csv']);
  // a header alone, or named in prose, holds no data
  assert.deepEqual(rules(checkText('docs/schema.csv', 'series_id,game_number\n', NO_DATA)), []);
  assert.deepEqual(rules(checkText('docs/a.md', 'The starter keys a map by `series_id,game_number`.\n', NO_DATA)), []);
  // every fixture CSV mirrors a starter header: recognised anywhere else, allowed in tests/fixtures/
  for (const f of ['meta/games.csv', 'meta/players.csv', 'meta/rosters.csv', 'meta/teams.csv', 'val/series.csv']) {
    const text = readFileSync(join(BUILD_ROOT, 'tests', 'fixtures', f), 'utf8');
    assert.deepEqual(rules(checkText(`docs/copy-${f.replace('/', '-')}`, text, NO_DATA)), ['error:starter-csv'], f);
    assert.deepEqual(rules(checkText(`tests/fixtures/${f}`, text, NO_DATA)), [], f);
  }
  // real nicknames in fixtures (with starter data): one common word may collide, two or more are a copy
  const players = (names: string[]) => JSON.stringify({ players: names.map((name, i) => ({ id: `fx-${i}`, name })) });
  assert.deepEqual(rules(checkText('tests/fixtures/feeds/1.feed.json', players(['zorblax', 'quenta', 'blip']), TREE)), ['error:fixture-real-name']);
  assert.deepEqual(rules(checkText('tests/fixtures/feeds/1.feed.json', players(['zorblax', 'blip']), TREE)), []);
  const csv = 'title,player_id,name\nval,1,zorblax\nval,2,mirvel\n';
  assert.deepEqual(rules(checkText('tests/fixtures/meta/players.csv', csv, TREE)), ['error:fixture-real-name']);
  assert.deepEqual(rules(checkText('tests/fixtures/meta/players.csv', csv, NO_DATA)), []);
});

test('Air review A2 F6: any UUID in a built non-JSON asset fails; an archive outside data/ fails under --publish', () => {
  const id = '3a3b3c3d-4444-4555-8666-777788889999';
  assert.deepEqual(rules(checkText('assets/index-fx.js', `const a = "${id}";`, DIST)), ['error:uuid-text']);
  assert.deepEqual(rules(checkText('index.html', `<meta name="x" content="${id}">`, DIST)), ['error:uuid-text']);
  assert.deepEqual(rules(checkText('assets/index-fx.css', `/* ${id} */`, DIST)), ['error:uuid-text']);
  assert.deepEqual(rules(checkText('assets/index-fx.js', 'const a = 1;', DIST)), []);
  const publish: CheckContext = { ...DIST, publish: true };
  assert.deepEqual(rules(checkPath('assets/x.js.br', DIST)), ['warning:archive']);
  assert.deepEqual(rules(checkPath('assets/x.js.br', publish)), ['error:archive']);
  assert.deepEqual(rules(checkPath('assets/x.js.gz', publish)), ['error:archive']);
  // under data/ the manifest decides what may be there (and the CLI fails on any warning under --publish)
  assert.deepEqual(rules(checkPath('data/t/1/haven.json.br', publish)), ['warning:archive']);
});

/** One case per folder of a temp repository: its .gitignore, more ignore files below it, and the files to check. */
const GITIGNORE_CASES: { ignore: string; nested?: Record<string, string>; files: string[] }[] = [
  // `**` is special only as a whole segment; anywhere else it is a plain `*`, which never crosses a slash
  { ignore: '**/deep\nm/**\nn/**/o\na**b\ns/**t\np***q\n/r**\n', files: ['u/deep/f', 'deep', 'm/f', 'm/m1/g', 'n/o', 'n/n1/n2/o', 'axb', 'ax/yb', 's/xt', 's/x/t', 'pzzq', 'pa/q', 'r1/f', 'rr', 'keep.txt'] },
  // bracket expressions: ranges, negation with ! and ^ (never a slash), a leading ], POSIX classes, escapes, unclosed and reversed
  { ignore: '[a-c]z.log\n/x[!a]y\n/w[^a]v\nk[]]\nd[[:digit:]]\ne[\\]]f\nq[b\nh[z-a]\n', files: ['az.log', 'dz.log', 'x/y', 'xzy', 'xay', 'w/v', 'wbv', 'k]', 'd1', 'dx', 'e]f', 'q[b', 'hb'] },
  // escapes and trailing whitespace: unescaped trailing spaces go, an escaped space and a tab stay
  { ignore: '\\#h\n\\!bang\nesc\\[1]\nst\\*r\ntr   \nsp\\ \ntb\t\n', files: ['#h', '!bang', 'esc[1]', 'esc1', 'star', 'tr', 'sp', 'tb'] },
  // directories and negation (nothing below an ignored folder comes back)
  { ignore: '*.zst\n!keep.zst\nlogs/\n!logs/x\ndocs/*\n!docs/keep.md\nbuild\n', files: ['a.zst', 'keep.zst', 'logs/x', 'docs/keep.md', 'docs/other.md', 'build/out.js', 'src/build'] },
  // a nested .gitignore (with a byte-order mark) that negates its parent, and an anchored nested rule
  { ignore: '*.txt\n', nested: { 'sub/.gitignore': '\uFEFF!b.txt\n/only.md\n' }, files: ['a.txt', 'sub/b.txt', 'sub/c.txt', 'sub/only.md', 'sub/deeper/only.md'] },
  // a raw file, ignored, then force-added below
  { ignore: '*.jsonl\n', files: ['rounds.jsonl'] },
];
const HAS_GIT = (() => { const r = spawnSync('git', ['--version'], { encoding: 'utf8' }); return !r.error && r.status === 0; })();

test('Air review A2 F9: the .gitignore matcher agrees with git check-ignore; a force-added raw file is still reported', { skip: HAS_GIT ? false : 'git is not on PATH' }, () => {
  const base = tmpDir();
  try {
    // no system or global git config (excludes files, ignoreCase) may change the answer
    const noConfig = join(base, 'empty-config');
    writeFileSync(noConfig, '');
    const root = join(base, 'repo');
    mkdirSync(root);
    const git = (args: string[], input?: string): string => {
      const r = spawnSync('git', ['-c', `core.excludesFile=${noConfig}`, '-c', 'core.ignoreCase=false', '-C', root, ...args], {
        encoding: 'utf8', timeout: 60_000, env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: noConfig }, ...(input === undefined ? {} : { input }),
      });
      if (r.error || (r.status !== 0 && !(args[0] === 'check-ignore' && r.status === 1))) throw new Error(`git ${args[0]} failed: ${r.error?.message ?? r.stderr}`);
      return r.stdout;
    };
    git(['init', '-q']);
    const files: string[] = [];
    GITIGNORE_CASES.forEach((c, i) => {
      put(root, `c${i}/.gitignore`, c.ignore);
      for (const [rel, text] of Object.entries(c.nested ?? {})) put(root, `c${i}/${rel}`, text);
      for (const f of c.files) { put(root, `c${i}/${f}`, 'x\n'); files.push(`c${i}/${f}`); }
    });
    const gitIgnores = new Set(git(['check-ignore', '--no-index', '--stdin', '-z'], files.join('\0') + '\0').split('\0').filter(Boolean));
    const kept = new Set(listTreeFiles(root).files);
    const mismatches = files.filter((f) => gitIgnores.has(f) === kept.has(f))
      .map((f) => `${f}: git ${gitIgnores.has(f) ? 'ignores' : 'keeps'} it, the guard ${kept.has(f) ? 'keeps' : 'ignores'} it`);
    assert.deepEqual(mismatches, []);
    // `git add -f` puts an ignored raw file into the commit: the guard reads `git ls-files` and must still fail it
    const raw = `c${GITIGNORE_CASES.length - 1}/rounds.jsonl`;
    assert.ok(gitIgnores.has(raw));
    git(['add', '-f', raw]);
    const found = scanTree(root, null).findings.filter((f) => f.file === raw).map((f) => `${f.severity}:${f.rule}`);
    assert.ok(found.includes('error:raw-format'), found.join(', '));
  } finally { rmSync(base, { recursive: true, force: true }); }
});

/** A dist/ laid out as `npm run prep` + `npm run build` write it, with synthetic data (the CI step of SPEC \u00A710). */
function writeFixtureDist(dist: string, scope: string): void {
  const shard = {
    team: '9101', map: 'haven',
    games: [{ key: '9000001:1', date: '2026-04-15T21:01:00.000Z', opp: '9102', oppName: 'FX Bravo', patch: '12.06', lineup: ['blip', 'cove', 'dart', 'echo', 'fizz'], agents: ['jett', 'sova', 'omen', 'sage', 'kayo'], result: [13, 7], startSide: 'atk', flagged: false, supplementHz: 5 }],
    rounds: [fakeRound(1), fakeRound(2)],
    casts: { round: [0], t: [3], player: ['blip'], agent: ['sova'], ability: ['recon-bolt'], slot: ['E'], cx: [1], cy: [2], lx: [3], ly: [4], method: ['calibrated'], zone: ['A Long'] },
    kills: { round: [0], t: [5], killer: ['blip'], victim: ['Made Up Two'], weapon: ['vandal'], kx: [1], ky: [2], vx: [3], vy: [4], killerTeam: ['us'] },
  };
  const data: Record<string, string> = {
    'index.json': JSON.stringify({ builtAt: '2026-12-17T00:00:00.000Z', starterSha: 'fixture', scope, teams: [], featured: [], meetings: [] }),
    'maps/haven.json': JSON.stringify({ map: 'haven', bounds: { min: { x: 0, y: 0 }, max: { x: 1, y: 1 } }, outline: [], callouts: [], sites: [] }),
    't/9101/haven.json': JSON.stringify(shard),
  };
  put(dist, 'index.html', '<!doctype html><script type="module" src="./assets/index-fx.js"></script>');
  put(dist, 'assets/index-fx.js', 'const FORBIDDEN = ["seriesStateDelta", "grid_event_id"]; export { FORBIDDEN };');
  put(dist, 'assets/index-fx.css', 'body { color: #fff }');
  mkdirSync(join(dist, 'fonts'), { recursive: true });
  writeFileSync(join(dist, 'fonts', 'inter.woff2'), Buffer.from([0x77, 0x4f, 0x46, 0x32, 0, 1, 0, 0]));
  for (const [rel, text] of Object.entries(data)) put(dist, `data/${rel}`, text);
  const hashes = Object.fromEntries(Object.entries(data).map(([rel, text]) => [rel, createHash('sha256').update(text).digest('hex')]));
  put(dist, 'data/manifest.json', JSON.stringify({ scope, starterSha: 'fixture', builtAt: '2026-12-17T00:00:00.000Z', generator: 'fixture', counts: { shards: 1 }, hashes }));
}

test('Air review A2 F7/F10: check-no-data on a fixture dist, with and without --publish, and without a dist', () => {
  const base = tmpDir();
  try {
    // a clean tree, a synthetic starter for the fingerprints (so the result does not depend on this machine), builds
    const tree = join(base, 'tree');
    put(tree, '.gitignore', 'node_modules/\ndist/\n.tmp/\npublic/data/\n*.zst\n*.jsonl\n');
    put(tree, 'src/a.ts', 'export const a = 1;\n');
    const starter = join(base, 'starter');
    put(starter, 'meta/players.csv', 'title,player_id,name\nval,1,zorblax\n');
    const cli = (...args: string[]): number | null => {
      const r = spawnSync(process.execPath, [join(BUILD_ROOT, 'tools', 'check-no-data.mjs'), '--root', tree, '--data', starter, ...args], { encoding: 'utf8', timeout: 120_000 });
      assert.ok(!r.error, r.error?.message);
      return r.status;
    };
    const dist = (name: string, scope = 'cloud9') => { const d = join(base, name); writeFixtureDist(d, scope); return d; };
    const clean = dist('clean');
    assert.equal(cli('--dist', clean), 0);
    assert.equal(cli('--dist', clean, '--publish'), 0);
    assert.deepEqual(rules(scanDist(clean, null, { publish: true }).findings), []);
    // a local (non-Cloud9) build may be scanned, never published
    const all = dist('all', 'all');
    assert.equal(cli('--dist', all), 0);
    assert.equal(cli('--dist', all, '--publish'), 1);
    // a warning (a manifest file gone missing) passes a check, fails a publish
    const missing = dist('missing');
    rmSync(join(missing, 'data', 'maps', 'haven.json'));
    assert.deepEqual(rules(scanDist(missing, null).findings), ['warning:dist-missing']);
    assert.equal(cli('--dist', missing), 0);
    assert.equal(cli('--dist', missing, '--publish'), 1);
    // a warning in the tree fails a publish too
    put(tree, 'docs/example.md', 'An id looks like 3a3b3c3d-4444-4555-8666-777788889999.\n');
    assert.equal(cli('--dist', clean), 0);
    assert.equal(cli('--dist', clean, '--publish'), 1);
    rmSync(join(tree, 'docs'), { recursive: true });
    // a GRID-looking id bundled into the JavaScript fails always
    const bundled = dist('bundled');
    put(bundled, 'assets/chunk-fx.js', 'export const id = "3a3b3c3d-4444-4555-8666-777788889999";');
    assert.equal(cli('--dist', bundled), 1);
    // nothing to check: exit 2
    assert.equal(cli('--dist', join(base, 'no-such-dist'), '--publish'), 2);
    assert.equal(cli('--publish'), 2);
  } finally { rmSync(base, { recursive: true, force: true }); }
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

test('starter lookup: --data, then STL_DATA_DIR, then the README location next to the repository', () => {
  assert.equal(SIBLING_STARTER, resolve(BUILD_ROOT, '..', 'stl-hackathon-2026-grid-starter'));
  const a = tmpDir();
  const b = tmpDir();
  const saved = process.env['STL_DATA_DIR'];
  try {
    for (const d of [a, b]) put(d, 'meta/players.csv', 'id,name\n1,zorblax\n');
    process.env['STL_DATA_DIR'] = b;
    assert.equal(defaultDataDir(a), a);
    assert.equal(defaultDataDir(), b);
    assert.equal(defaultDataDir(join(a, 'missing')), b);
  } finally {
    if (saved === undefined) delete process.env['STL_DATA_DIR']; else process.env['STL_DATA_DIR'] = saved;
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
});

test('the build folder itself is clean (no GRID data or per-round records would be committed)', () => {
  const dataDir = defaultDataDir();
  const res = scanTree(BUILD_ROOT, dataDir ? loadFingerprints(dataDir) : null);
  const errors = res.findings.filter((f) => f.severity === 'error').map((f) => `${f.rule} ${f.file}${f.line ? `:${f.line}` : ''}`);
  assert.deepEqual(errors, []);
});
