// Shared setup of E's QA runs (e2e, screenshots, perf): synthetic fixture data through the real pipeline, an app build
// in <project>/.tmp (never the shared dist/ unless asked), and the folder to serve. Owner: E.
//
//   const app = await prepareApp({ data: 'fixture' | 'real', build: true });   // { dist, data, matchup, index }
//
// Fixture data: tests/fixtures/ → `make-fixtures --data-dir` → `prep --scope all --out` (all in <project>/.tmp/cr-E/).
// Real data: the git-ignored public/data/ that A's prep wrote (local only; screenshots are fine, records never leave).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';
import { IDEAS_TMP, ROOT } from '../lib/browser.mjs';

export const WORK = join(IDEAS_TMP, 'cr-E');
export const SHOTS_TMP = join(IDEAS_TMP, 'shots-crossread');
const FX_SRC = join(WORK, 'fx-src');
const FX_DATA = join(WORK, 'fx-data');
const BUILD_DIR = join(IDEAS_TMP, 'cr-dist-E');

function run(label, args, { log = console.log } = {}) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (r.status !== 0) {
    const err = new Error(`${label} failed (exit ${r.status}):\n${out.split(/\r?\n/).filter((l) => l.trim()).slice(-25).join('\n')}`);
    err.output = out;
    throw err;
  }
  log(`${label}: ok in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return out;
}

/** Synthetic fixture corpus → prep → <project>/.tmp/cr-E/fx-data. Returns the data folder. */
export function prepareFixtureData({ log = console.log } = {}) {
  rmSync(FX_SRC, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  run('fixtures', ['tools/make-fixtures.ts', '--data-dir', FX_SRC], { log });
  // Workaround for bug A-1 (docs/qa/bugs.md): prep stats every series of series.csv, but the fixture corpus has
  // meta-only series without a feed file. An empty feed stands in so prep runs; those maps are rejected as designed.
  const seriesCsv = readFileSync(join(FX_SRC, 'val', 'series.csv'), 'utf8').split(/\r?\n/).slice(1).filter(Boolean);
  let stubs = 0;
  for (const line of seriesCsv) {
    const file = line.split(',')[5];
    if (file && !existsSync(join(FX_SRC, file))) { mkdirSync(join(FX_SRC, 'val'), { recursive: true }); writeFileSync(join(FX_SRC, file), zstdCompressSync(Buffer.from(''))); stubs++; }
  }
  if (stubs) log(`fixtures: ${stubs} empty feed stub(s) for meta-only series (bug A-1 workaround)`);
  run('prep (fixtures)', ['pipeline/prep.ts', '--data', FX_SRC, '--scope', 'all', '--out', FX_DATA, '--threads', '2'], { log });
  return FX_DATA;
}

/** `vite build` into <project>/.tmp/cr-dist-E (or `outDir`). Throws with the tail of the output when it fails. */
export function buildApp({ outDir = BUILD_DIR, log = console.log } = {}) {
  const out = run('vite build', ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir, '--emptyOutDir'], { log });
  return { outDir, output: out };
}

/** A copy of the build with `dataDir` as its data/ folder (fixture builds are self-contained, so the leak guard can scan them). */
export function withData(buildDir, dataDir, outDir) {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const entry of readdirSync(buildDir)) if (entry !== 'data') cpSync(join(buildDir, entry), join(outDir, entry), { recursive: true });
  cpSync(dataDir, join(outDir, 'data'), { recursive: true });
  return outDir;
}

/** The matchup a run opens: the index's first featured matchup, else two teams that share a map. */
export function pickMatchup(index) {
  const f = index.featured?.[0];
  if (f) return { home: f.home, opp: f.opp, map: f.map, side: 'def' };
  for (const a of index.teams) for (const b of index.teams) {
    if (a.id === b.id) continue;
    const map = Object.keys(a.maps).find((m) => b.maps[m]);
    if (map) return { home: a.id, opp: b.id, map, side: 'def' };
  }
  throw new Error('no two teams share a map in this data');
}

/**
 * Prepares what a run serves: { dist, dataDir, index, matchup, data }. data 'fixture' (default) or 'real';
 * build false reuses the last build in <project>/.tmp/cr-dist-E.
 */
export async function prepareApp({ data = 'fixture', build = true, log = console.log } = {}) {
  if (build || !existsSync(join(BUILD_DIR, 'index.html'))) buildApp({ log });
  let dataDir;
  let dist;
  if (data === 'real') {
    dataDir = join(ROOT, 'public', 'data');
    if (!existsSync(join(dataDir, 'index.json'))) throw new Error('no public/data/index.json: run A\'s prep first (npm run prep -- --data <STL_DATA_DIR>)');
    dist = BUILD_DIR; // Vite copied public/data into the build
  } else {
    dataDir = prepareFixtureData({ log });
    dist = withData(BUILD_DIR, dataDir, join(IDEAS_TMP, 'cr-dist-E-fx'));
  }
  const index = JSON.parse(readFileSync(join(dataDir, 'index.json'), 'utf8'));
  return { dist, dataDir, index, matchup: pickMatchup(index), data };
}

/** `#/<screen>?home=…&opp=…&map=…&side=…` for a matchup. */
export function hashFor(screen, m, extra = {}) {
  // the Board opens in its short view; the QA runs look at the full one unless they ask for `view: 'short'`
  const q = new URLSearchParams({ home: m.home, opp: m.opp, map: m.map, side: m.side, ...(screen === 'board' ? { view: 'full' } : {}), ...extra });
  return `#/${screen}?${q}`;
}

export function stamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
