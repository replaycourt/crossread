// Leak guard core (owner: E; SPEC §8.2, §10): finds GRID raw files, extracts and per-round records in the files a
// commit would contain (the "tree") and anything beyond §8.2 in a built dist/. CLI: tools/check-no-data.mjs.
//
// Tree = every file of the build folder that .gitignore does not exclude (plus `git ls-files` when the folder is a
// repository, to catch force-added files). Never in the tree: raw formats (.zst, .jsonl, …), starter folders, archives,
// public/data/, shard/index/manifest-shaped JSON, JSON with GRID keys or UUIDs, data files with real player names or
// game keys, text with receipt-like lines (real nickname + round + round time). Synthetic fixtures (tests/fixtures/)
// may use the GRID schema but no UUIDs and no real series or game ids.
// Dist = the hosted-demo build: derived shards are allowed (§8.2), raw envelopes, full states, supplement lines,
// GRID ids, meta CSVs and decompressed files are not; every file under data/ must be one prep wrote (manifest).
//
// Output names files, rules and line numbers only, never matched content (CI logs print counts, never records).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findForbiddenContent } from '../../src/shared/contract/validate.ts';
import { parseCsvRows } from '../../pipeline/lib/csv.ts';
import { isIgnored, parseGitignore, type IgnoreRule } from './gitignore.ts';

export const BUILD_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const IDEAS_TMP = resolve(BUILD_ROOT, '..', '..', '..', '.tmp');

export type Severity = 'error' | 'warning';

export interface Finding {
  severity: Severity;
  rule: string;
  /** Path relative to the scanned folder, '/' separators. */
  file: string;
  line?: number;
  detail: string;
}

/** Real-corpus identifiers from the starter's meta/ (only when the data is on this machine; CI runs without). */
export interface Fingerprints {
  nicknames: Set<string>;
  /** Nicknames that contain a space or punctuation and need a substring test. */
  phraseNicknames: string[];
  seriesIds: Set<string>;
  gameKeys: Set<string>;
  gameIds: Set<string>;
  teamNames: Set<string>;
}

const RAW_EXT = new Set(['.zst', '.zstd', '.jsonl', '.ndjson', '.parquet', '.sqlite', '.sqlite3', '.db', '.duckdb', '.arrow', '.feather', '.avro']);
const ARCHIVE_EXT = new Set(['.gz', '.tgz', '.zip', '.7z', '.tar', '.br', '.xz', '.bz2', '.rar']);
const BINARY_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.ico', '.woff', '.woff2', '.ttf', '.otf', '.mp4', '.webm', '.mov', '.mp3', '.wav', '.ogg', '.pdf']);
const DATA_EXT = new Set(['.json', '.csv', '.tsv', '.txt']);
const STARTER_SEGMENTS = new Set(['val', 'val-ability-supplements', 'meta', 'lol', 'stl-hackathon-2026-grid-starter']);
const FIXTURE_PREFIX = 'tests/fixtures/';
const LARGE_DATA_BYTES = 2 * 1024 * 1024;
const MAX_READ_BYTES = 32 * 1024 * 1024;
/** Lines that look like receipts allowed per text file before it fails (a short worked example in a doc). */
export const RECEIPT_LINES_MAX = 5;
/** .gitignore lines the public repo must keep (SPEC §8.2). */
export const REQUIRED_IGNORES = ['public/data/', '.tmp/', 'dist/', '*.zst', '*.jsonl'];
/** Rules switched off per path, each with the reason. Only E edits this list. */
export const ALLOW: readonly { path: RegExp; rules: readonly string[]; why: string }[] = [
  { path: /^pipeline\/maps\/vapi-maps\.json$/, rules: ['uuid'], why: 'valorant-api.com map UUIDs (community data, disclosed)' },
  { path: /^package-lock\.json$/, rules: ['json-content', 'large-data-file'], why: 'npm lockfile' },
  { path: /^src\/shared\/contract\/validate\.test\.ts$/, rules: ['uuid-text'], why: 'test vector of the UUID detector (not a corpus game id)' },
  { path: /^tools\/qa\/leak-guard\.test\.ts$/, rules: ['uuid-text'], why: 'test vectors of this guard' },
];
const UUID_G = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const RAW_KEY_IN_TEXT = /"(?:seriesStateDelta|seriesState|grid_event_id|revertedEventId|includesFullState|correlationId|sequenceNumber|frame_before|frame_after|interpolated)"\s*:/;
/** Lines with GRID raw keys a text file of the tree may hold (a short worked example in a doc). */
export const RAW_KEY_LINES_MAX = 10;
/** UUID-shaped strings a text file of the tree may hold before the warning becomes an error. */
export const UUID_TEXT_MAX = 3;
/** Base64 of a gzip (H4sI) or zstd (KLUv/) stream, long enough to be a payload and not a prefix in a doc. */
const BASE64_ARCHIVE = /(?:H4sI|KLUv\/)[A-Za-z0-9+\/]{200,}/;
const ROUND_REF = /\b(?:R|[Rr]ound\s*|[Rr]d\.?\s*)\d{1,2}\b|"r"\s*:\s*\d{1,2}\b/;
const ROUND_TIME = /(?<![\d:])-?\d:\d{2}(?![\d:])|"t"\s*:\s*-?\d/;

const allowed = (rel: string, rule: string) => ALLOW.some((a) => a.path.test(rel) && a.rules.includes(rule));

// ---------------------------------------------------------------------------------------------- fingerprints

/** README location of the starter clone: next to this repository. */
export const SIBLING_STARTER = resolve(BUILD_ROOT, '..', 'stl-hackathon-2026-grid-starter');

/**
 * Default starter clone: --data, then $STL_DATA_DIR, then a clone next to the repository (the README layout), then
 * the development machine's scratch folder.
 */
export function defaultDataDir(explicit?: string): string | null {
  const candidates = [explicit, process.env['STL_DATA_DIR'], SIBLING_STARTER, join(IDEAS_TMP, 'stl-hackathon-2026-grid-starter')];
  return candidates.find((d): d is string => !!d && existsSync(join(d, 'meta', 'players.csv'))) ?? null;
}

function csvTable(path: string): Record<string, string>[] {
  if (!existsSync(path)) return [];
  const [head, ...rows] = parseCsvRows(readFileSync(path, 'utf8'));
  if (!head) return [];
  return rows.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

export function loadFingerprints(dataDir: string): Fingerprints {
  const val = (rows: Record<string, string>[]) => rows.filter((r) => r['title'] === undefined || r['title'] === 'val');
  const nicknames = new Set<string>();
  const phraseNicknames: string[] = [];
  for (const r of val(csvTable(join(dataDir, 'meta', 'players.csv')))) {
    const name = (r['name'] ?? '').trim();
    if (name.length < 3 || /^\d+$/.test(name)) continue;
    if (/^[\p{L}\p{N}_]+$/u.test(name)) nicknames.add(name); else phraseNicknames.push(name);
  }
  const seriesIds = new Set(csvTable(join(dataDir, 'val', 'series.csv')).map((r) => r['series_id'] ?? '').filter(Boolean));
  const gameKeys = new Set<string>();
  const gameIds = new Set<string>();
  for (const r of val(csvTable(join(dataDir, 'meta', 'games.csv')))) {
    if (r['series_id'] && r['game_number']) gameKeys.add(`${r['series_id']}:${r['game_number']}`);
    if (r['game_id']) gameIds.add(r['game_id']);
  }
  const teamNames = new Set(val(csvTable(join(dataDir, 'meta', 'teams.csv'))).map((r) => r['name'] ?? '').filter((n) => n.length >= 3));
  return { nicknames, phraseNicknames, seriesIds, gameKeys, gameIds, teamNames };
}

// ---------------------------------------------------------------------------------------------- file lists

export interface TreeFiles {
  /** Files a commit would contain. */
  files: string[];
  /** Ignored files with a raw data format (they must not be inside the build folder at all, SPEC §12). */
  ignoredRaw: string[];
}

/** Ignored folders not worth descending into for the raw-file sweep (huge, or checked elsewhere). */
const SKIP_SWEEP = new Set(['node_modules', '.git', 'dist', '.tsbuild']);

export function listTreeFiles(root: string): TreeFiles {
  const files: string[] = [];
  const ignoredRaw: string[] = [];
  const walk = (dirRel: string, rules: IgnoreRule[], ignoredHere: boolean) => {
    const abs = join(root, dirRel);
    let local = rules;
    if (!ignoredHere && existsSync(join(abs, '.gitignore'))) local = [...rules, ...parseGitignore(readFileSync(join(abs, '.gitignore'), 'utf8'), dirRel)];
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const rel = dirRel ? `${dirRel}/${entry.name}` : entry.name;
      if (entry.name === '.git') continue;
      if (entry.isDirectory()) {
        const ign = ignoredHere || isIgnored(local, rel, true);
        if (ign && (SKIP_SWEEP.has(entry.name) || rel === 'public/data')) continue;
        walk(rel, local, ign);
      } else if (entry.isFile()) {
        const ign = ignoredHere || isIgnored(local, rel, false);
        if (!ign) files.push(rel);
        else if (RAW_EXT.has(extname(entry.name).toLowerCase())) ignoredRaw.push(rel);
      }
    }
  };
  walk('', [], false);
  if (existsSync(join(root, '.git'))) {
    // a repository (CI, the public repo): force-added files count too
    try {
      const out = execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      const set = new Set(files);
      for (const f of out.split('\0').filter(Boolean)) if (!set.has(f) && existsSync(join(root, f))) files.push(f);
    } catch { /* git missing: the walk stands */ }
  }
  return { files: files.sort(), ignoredRaw: ignoredRaw.sort() };
}

function listAll(dir: string, rel = ''): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listAll(dir, r));
    else if (entry.isFile()) out.push(r);
  }
  return out.sort();
}

// ---------------------------------------------------------------------------------------------- per-file checks

export interface CheckContext {
  mode: 'tree' | 'dist';
  fingerprints: Fingerprints | null;
}

/** Path-only rules (no content needed). */
export function checkPath(rel: string, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const add = (rule: string, detail: string, severity: Severity = 'error') => { if (!allowed(rel, rule)) out.push({ severity, rule, file: rel, detail }); };
  const name = rel.slice(rel.lastIndexOf('/') + 1);
  const ext = extname(name).toLowerCase();
  const segments = rel.split('/');
  if (RAW_EXT.has(ext)) add('raw-format', `raw or extract data format (${ext})`);
  if (ARCHIVE_EXT.has(ext)) add('archive', `archive or compressed file (${ext}) may hold data`, ctx.mode === 'dist' ? 'warning' : 'error');
  if (/^events_\d+_grid/i.test(name) || /^\d{7}\.jsonl/i.test(name)) add('starter-file', 'file named like a GRID feed or supplement');
  if (!rel.startsWith(FIXTURE_PREFIX) && segments.slice(0, -1).some((s) => STARTER_SEGMENTS.has(s.toLowerCase()))) add('starter-path', 'inside a folder named like the starter repo (val/, meta/, lol/, …)');
  if (ctx.mode === 'tree' && rel.startsWith('public/data/')) add('public-data', 'public/data/ is prep output and must stay git-ignored');
  if (ctx.mode === 'tree' && ext === '.pdf') add('pdf', 'PDF in the tree: pre-rendered briefs hold receipts; publish them only in dist/');
  if (ctx.mode === 'dist' && /\.(csv|tsv)$/i.test(name)) add('dist-csv', 'CSV in the demo build (meta tables must never be republished)');
  return out;
}

function addJsonShape(rel: string, value: unknown, out: Finding[]): void {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return;
  const k = new Set(Object.keys(value));
  const shapes: [string, boolean][] = [
    ['team-map shard', k.has('games') && k.has('rounds') && (k.has('casts') || k.has('kills'))],
    ['data index', k.has('teams') && k.has('featured') && k.has('starterSha')],
    ['data manifest', k.has('hashes') && k.has('counts') && k.has('generator')],
    ['baselines', k.has('groups') && k.has('map')],
    ['map geometry', k.has('outline') && k.has('callouts') && k.has('bounds')],
    ['model card', k.has('entries') && k.has('builtAt')],
  ];
  for (const [what, hit] of shapes) {
    if (hit && !allowed(rel, 'shard-shaped')) out.push({ severity: 'error', rule: 'shard-shaped', file: rel, detail: `looks like a public/data ${what} (derived data from the corpus never goes into the repo)` });
  }
}

function collectStrings(value: unknown, into: string[]): void {
  if (typeof value === 'string') into.push(value);
  else if (typeof value === 'number') into.push(String(value));
  else if (Array.isArray(value)) for (const v of value) collectStrings(v, into);
  else if (value && typeof value === 'object') for (const [key, v] of Object.entries(value)) { into.push(key); collectStrings(v, into); }
}

/** Real-corpus identifiers among the cells/values of a data file. */
function realHits(cells: readonly string[], fp: Fingerprints): { names: number; gameKeys: number; seriesIds: number; gameIds: number; teams: number } {
  const names = new Set<string>(), keys = new Set<string>(), series = new Set<string>(), games = new Set<string>(), teams = new Set<string>();
  for (const raw of cells) {
    const c = raw.trim();
    if (fp.nicknames.has(c) || fp.phraseNicknames.includes(c)) names.add(c);
    if (fp.gameKeys.has(c)) keys.add(c);
    if (fp.seriesIds.has(c)) series.add(c);
    if (fp.gameIds.has(c.toLowerCase()) || fp.gameIds.has(c)) games.add(c);
    if (fp.teamNames.has(c)) teams.add(c);
  }
  return { names: names.size, gameKeys: keys.size, seriesIds: series.size, gameIds: games.size, teams: teams.size };
}

function receiptLines(text: string, fp: Fingerprints): number[] {
  const lines: number[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!ROUND_REF.test(line) || !ROUND_TIME.test(line)) return;
    const tokens = line.split(/[^\p{L}\p{N}_]+/u);
    if (tokens.some((t) => fp.nicknames.has(t)) || fp.phraseNicknames.some((n) => line.includes(n))) lines.push(i + 1);
  });
  return lines;
}

/** Content rules for one text file of the tree or the dist. */
export function checkText(rel: string, text: string, ctx: CheckContext): Finding[] {
  const out: Finding[] = [];
  const add = (rule: string, detail: string, severity: Severity = 'error', line?: number) => {
    if (!allowed(rel, rule)) out.push({ severity, rule, file: rel, detail, ...(line ? { line } : {}) });
  };
  const ext = extname(rel).toLowerCase();
  const fixture = rel.startsWith(FIXTURE_PREFIX);
  const fp = ctx.fingerprints;
  if (DATA_EXT.has(ext) && Buffer.byteLength(text) > LARGE_DATA_BYTES && ctx.mode === 'tree') add('large-data-file', `data-like file over ${LARGE_DATA_BYTES / 1048576} MB`);

  // a .json that does not parse (JSON lines, a trailing comma) gets the text rules below instead (Air review A2, F1)
  const json = ext === '.json' ? parseJson(text) : null;
  const asText = !json || !json.ok;
  if (ext === '.json' && !allowed(rel, 'json-content')) {
    if (json?.ok) {
      const value = json.value;
      const problems = findForbiddenContent(value);
      const keys = problems.filter((p) => p.problem.startsWith('forbidden key'));
      const uuids = problems.filter((p) => p.problem.startsWith('UUID'));
      // synthetic fixtures may use the GRID schema (their keys), never real-looking ids
      if (keys.length && !fixture) add('forbidden-key', `${keys.length} GRID raw key(s), e.g. at ${keys[0]!.path}`);
      if (uuids.length) add('uuid', `${uuids.length} UUID-shaped string(s) (GRID event, envelope or game ids), e.g. at ${uuids[0]!.path}`);
      if (ctx.mode === 'tree' && !fixture) addJsonShape(rel, value, out);
      if (fp) {
        const cells: string[] = [];
        collectStrings(value, cells);
        const hits = realHits(cells, fp);
        if (fixture) {
          if (hits.seriesIds || hits.gameKeys || hits.gameIds) add('fixture-real-id', `fixture holds ${hits.seriesIds + hits.gameKeys + hits.gameIds} real series/game id(s): fixtures must be synthetic`);
          if (hits.teams) add('fixture-real-team', `fixture uses ${hits.teams} real team name(s)`, 'warning');
        } else if (ctx.mode === 'tree') {
          if (hits.names >= 3) add('real-names', `${hits.names} distinct real player nicknames in a data file (per-player records from the corpus?)`);
          if (hits.gameKeys >= 3 || hits.gameIds >= 1) add('real-game-keys', `${hits.gameKeys + hits.gameIds} real game key(s)/id(s) in a data file`);
        }
      }
    }
  } else if ((ext === '.csv' || ext === '.tsv') && fp) {
    const cells = parseCsvRows(text).flat();
    const hits = realHits(cells, fp);
    if (fixture) {
      if (hits.seriesIds || hits.gameKeys || hits.gameIds) add('fixture-real-id', `fixture holds ${hits.seriesIds + hits.gameKeys + hits.gameIds} real series/game id(s): fixtures must be synthetic`);
    } else if (ctx.mode === 'tree') {
      if (hits.names >= 3) add('real-names', `${hits.names} distinct real player nicknames in a CSV`);
      if (hits.seriesIds >= 3 || hits.gameKeys >= 3 || hits.gameIds >= 1) add('real-game-keys', 'real series/game ids in a CSV (a copy of meta/?)');
    }
  }

  if (ctx.mode === 'tree' && asText) {
    // JSON lines hidden under any extension (.txt, .bak, .md, .ts, a .json that is really JSONL)
    const hits = text.split(/\r?\n/).map((l, i) => (RAW_KEY_IN_TEXT.test(l) ? i + 1 : 0)).filter(Boolean);
    if (hits.length > RAW_KEY_LINES_MAX) add('raw-key-lines', `${hits.length} lines with GRID raw JSON keys (raw feed lines in a text file?), first at line ${hits[0]}`, 'error', hits[0]);
  }

  if (ctx.mode === 'tree' && BASE64_ARCHIVE.test(text)) add('base64-archive', 'long base64 blob that decodes to a gzip or zstd stream');

  if (asText) {
    const uuids = text.match(UUID_G) ?? [];
    const uuidCount = uuids.length;
    const realGameIds = fp ? uuids.filter((u) => fp.gameIds.has(u.toLowerCase()) || fp.gameIds.has(u)).length : 0;
    if (realGameIds) add('real-game-keys', `${realGameIds} real corpus game id(s) in text`);
    // a short example may stay; more than UUID_TEXT_MAX ids in one file look like pasted event lines (Air review A2, F3)
    if (uuidCount && ctx.mode === 'tree' && !(ext === '.xml' || ext === '.iml')) add('uuid-text', `${uuidCount} UUID-shaped string(s) in text (GRID ids?)`, fixture || uuidCount > UUID_TEXT_MAX ? 'error' : 'warning');
    if (ctx.mode === 'dist' && uuidCount > 20) add('uuid-text', `${uuidCount} UUID-shaped strings in a built asset`, 'warning');
    if (ctx.mode === 'dist' && RAW_KEY_IN_TEXT.test(text)) add('dist-raw-key', 'GRID raw JSON keys inside a built asset (raw envelopes or supplement lines bundled?)');
  }
  if (fp && ctx.mode === 'tree' && !fixture && asText) {
    const lines = receiptLines(text, fp);
    if (lines.length > RECEIPT_LINES_MAX) add('receipt-lines', `${lines.length} receipt-like lines (real nickname + round + round time), first at line ${lines[0]}; more than ${RECEIPT_LINES_MAX} = a per-round excerpt`, 'error', lines[0]);
    else if (lines.length > 0) add('receipt-lines', `${lines.length} receipt-like line(s) (real nickname + round + round time)`, 'warning', lines[0]);
  }
  return out;
}

/** JSON.parse, after dropping a byte-order mark (JSON.parse rejects it; Windows editors write it). */
function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try { return { ok: true, value: JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text) }; } catch { return { ok: false }; }
}

/** Magic bytes of gzip, zstd, zip, xz, bzip2, 7z, parquet: a compressed payload under any extension. */
export function archiveMagic(head: Uint8Array): string | null {
  const at = (...b: number[]) => b.every((v, i) => head[i] === v);
  if (at(0x1f, 0x8b)) return 'gzip';
  if (at(0x28, 0xb5, 0x2f, 0xfd)) return 'zstd';
  if (at(0x50, 0x4b, 0x03, 0x04)) return 'zip';
  if (at(0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00)) return 'xz';
  if (at(0x42, 0x5a, 0x68)) return 'bzip2';
  if (at(0x37, 0x7a, 0xbc, 0xaf)) return '7z';
  if (at(0x50, 0x41, 0x52, 0x31)) return 'parquet';
  return null;
}

/** How the media files the text scan skips must start (one signature per line); others get the archive check only. */
const MEDIA_MAGIC: Readonly<Record<string, readonly (readonly number[])[]>> = {
  '.png': [[0x89, 0x50, 0x4e, 0x47]],
  '.jpg': [[0xff, 0xd8, 0xff]],
  '.jpeg': [[0xff, 0xd8, 0xff]],
  '.gif': [[0x47, 0x49, 0x46, 0x38]],
  '.webp': [[0x52, 0x49, 0x46, 0x46]],
  '.ico': [[0x00, 0x00, 0x01, 0x00]],
  '.woff': [[0x77, 0x4f, 0x46, 0x46]],
  '.woff2': [[0x77, 0x4f, 0x46, 0x32]],
  '.ttf': [[0x00, 0x01, 0x00, 0x00], [0x74, 0x72, 0x75, 0x65]],
  '.otf': [[0x4f, 0x54, 0x54, 0x4f]],
  '.pdf': [[0x25, 0x50, 0x44, 0x46]],
};

/** The first bytes of a file, without reading the rest (files may be large). */
function headBytes(abs: string, n = 8): Uint8Array {
  const fd = openSync(abs, 'r');
  try {
    const buf = Buffer.alloc(n);
    return buf.subarray(0, readSync(fd, buf, 0, n, 0));
  } finally { closeSync(fd); }
}

/**
 * Media files are not read as text, so check that they are what their extension says (red-team J5 review): a gzip
 * stream or feed lines renamed to .png would otherwise pass unseen.
 */
function mediaFinding(abs: string, rel: string, ext: string): Finding | null {
  const head = headBytes(abs);
  if (head.length === 0) return null;
  const magic = archiveMagic(head);
  if (magic) return { severity: 'error', rule: 'archive-content', file: rel, detail: `${magic} payload under the extension ${ext}` };
  const sigs = MEDIA_MAGIC[ext];
  if (sigs && !sigs.some((s) => s.every((v, i) => head[i] === v))) return { severity: 'error', rule: 'disguised-binary', file: rel, detail: `content does not start like a ${ext} file` };
  return null;
}

function readText(abs: string): string | null {
  const size = statSync(abs).size;
  if (size > MAX_READ_BYTES) return null;
  const buf = readFileSync(abs);
  if (buf.subarray(0, 8192).includes(0)) return null;
  return buf.toString('utf8');
}

// ---------------------------------------------------------------------------------------------- scans

export interface ScanResult {
  findings: Finding[];
  scanned: number;
}

export function scanTree(root: string, fingerprints: Fingerprints | null): ScanResult & { ignoredRaw: number } {
  const { files, ignoredRaw } = listTreeFiles(root);
  const ctx: CheckContext = { mode: 'tree', fingerprints };
  const findings: Finding[] = [];
  for (const rel of files) {
    findings.push(...checkPath(rel, ctx));
    const ext = extname(rel).toLowerCase();
    const abs = join(root, rel);
    if (BINARY_EXT.has(ext)) {
      const media = mediaFinding(abs, rel, ext);
      if (media) findings.push(media);
      continue;
    }
    const text = readText(abs);
    if (text === null) {
      const magic = archiveMagic(headBytes(abs));
      if (magic) { findings.push({ severity: 'error', rule: 'archive-content', file: rel, detail: `${magic} payload under the extension ${ext || '(none)'}` }); continue; }
      // unknown binaries cannot be checked, so they cannot be committed either (Air review A2, F2); allow-list real ones
      findings.push({ severity: 'error', rule: 'unreadable', file: rel, detail: 'binary or very large file of unknown type (cannot be checked)' });
      continue;
    }
    findings.push(...checkText(rel, text, ctx));
  }
  for (const rel of ignoredRaw) findings.push({ severity: 'warning', rule: 'raw-in-build', file: rel, detail: 'git-ignored, but GRID data must never be copied into build/ (SPEC §12)' });
  const gi = existsSync(join(root, '.gitignore')) ? readFileSync(join(root, '.gitignore'), 'utf8').split(/\r?\n/).map((l) => l.trim()) : [];
  for (const need of REQUIRED_IGNORES) {
    if (!gi.includes(need) && !gi.includes('/' + need)) findings.push({ severity: 'error', rule: 'gitignore', file: '.gitignore', detail: `missing the line "${need}" (SPEC §8.2)` });
  }
  return { findings, scanned: files.length, ignoredRaw: ignoredRaw.length };
}

export interface DistInfo {
  scope: string | null;
  dataFiles: number;
}

export function scanDist(dist: string, fingerprints: Fingerprints | null, { publish = false } = {}): ScanResult & DistInfo {
  const files = listAll(dist);
  const ctx: CheckContext = { mode: 'dist', fingerprints };
  const findings: Finding[] = [];
  for (const rel of files) {
    findings.push(...checkPath(rel, ctx));
    const ext = extname(rel).toLowerCase();
    if (BINARY_EXT.has(ext)) {
      const media = mediaFinding(join(dist, rel), rel, ext);
      if (media) findings.push(media);
      continue;
    }
    const text = readText(join(dist, rel));
    if (text === null) { findings.push({ severity: 'error', rule: 'unreadable', file: rel, detail: 'binary or very large file of unknown type in the demo build' }); continue; }
    findings.push(...checkText(rel, text, ctx));
  }
  // data/ must be exactly what prep wrote: the manifest lists every file with its SHA-256
  const dataFiles = files.filter((f) => f.startsWith('data/'));
  let scope: string | null = null;
  if (dataFiles.length) {
    const manifestPath = join(dist, 'data', 'manifest.json');
    if (!existsSync(manifestPath)) findings.push({ severity: 'error', rule: 'dist-manifest', file: 'data/manifest.json', detail: 'missing: cannot prove data/ holds only prep output' });
    else {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { scope?: string; hashes?: Record<string, string> };
      scope = manifest.scope ?? null;
      const hashes = manifest.hashes ?? {};
      for (const rel of dataFiles) {
        const inner = rel.slice('data/'.length);
        if (inner === 'manifest.json') continue;
        const want = hashes[inner];
        if (!want) { findings.push({ severity: 'error', rule: 'dist-unlisted', file: rel, detail: 'file under data/ that prep did not write (not in the manifest)' }); continue; }
        const got = createHash('sha256').update(readFileSync(join(dist, rel))).digest('hex');
        if (got !== want) findings.push({ severity: 'error', rule: 'dist-hash', file: rel, detail: 'content differs from the manifest hash (edited after prep?)' });
      }
      for (const inner of Object.keys(hashes)) if (!existsSync(join(dist, 'data', inner))) findings.push({ severity: 'warning', rule: 'dist-missing', file: `data/${inner}`, detail: 'listed in the manifest but missing' });
      if (scope !== 'cloud9') {
        findings.push({ severity: publish ? 'error' : 'warning', rule: 'dist-scope', file: 'data/manifest.json', detail: `scope "${scope}": only the Cloud9 scope may be published (SPEC §8.2); local builds stay local` });
      }
    }
  }
  return { findings, scanned: files.length, scope, dataFiles: dataFiles.length };
}

/** Sorts findings errors first, then by file. */
export function sortFindings(list: Finding[]): Finding[] {
  return [...list].sort((a, b) => (a.severity === b.severity ? a.file.localeCompare(b.file) || a.rule.localeCompare(b.rule) : a.severity === 'error' ? -1 : 1));
}
