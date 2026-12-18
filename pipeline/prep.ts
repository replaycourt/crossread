// `npm run prep -- --data <STL_DATA_DIR> [--scope cloud9|all] [--threads N] [--out public/data] [--report f.json]
//  [--debug-png <dir>]` (SPEC §4.1, DATA §13). Streams the scope's series through the worker pool (rollback replay,
// round model, supplement join), checks every usable map against meta/, calibrates the landing model, draws map
// outlines from recorded positions and writes the client data to the git-ignored public/data/:
//   index.json, manifest.json, model-card.json, maps/<map>.json, baselines/<map>.json, t/<team>/<map>.json,
//   calibration.json, backtests/<key>.json, readability.json, t/<team>/history.json, t/<team>/readability.json.
// The console and the report print counts only, never records (SPEC §8).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import {
  CONTRACT_VERSION, isMapId, type FeaturedBacktest, type MapGeometry, type MapId, type Manifest, type ModelCard, type ModelCardEntry,
  type TeamHistory, type TeamMapShard,
} from '../src/shared/contract/index.ts';
import { LeagueRates, backtestTeam, summarizeCalibration } from '../src/shared/backtest/calibration.ts';
import { freezeBrief } from '../src/shared/backtest/brief.ts';
import { readabilityFiles } from '../src/shared/backtest/readability.ts';
import { historyFromShards } from '../src/shared/backtest/training.ts';
import { checkShardBudget, findForbiddenContent } from '../src/shared/contract/validate.ts';
import { ABILITIES, abilityInfo, slotKey } from '../src/shared/abilities/catalogue.ts';
import { BaselineBuilder } from './baselines.ts';
import { LandingEstimator } from './calibration/estimator.ts';
import { calibrateAll, type AbilityCalibration, type PairRecord } from './calibration/landing.ts';
import { checkGame, summarize } from './checks/meta-check.ts';
import type { GameDigest } from './checks/digest.ts';
import { CELL_CM, OccupancyCounter } from './geometry/occupancy.ts';
import { flattenPolygons, outlineFromGrid } from './geometry/outline.ts';
import { buildContractIndex, buildCorpus, circuitOf, seriesWithFeeds, type Scope } from './index/build-index.ts';
import { loadMeta } from './index/meta.ts';
import { gameKey } from './index/usable.ts';
import { intArg, parseArgs, stringArg, type Args } from './lib/args.ts';
import { drawLine, encodePng } from './lib/png.ts';
import { mapFacts } from './maps/vapi.ts';
import { defaultThreads, runSeriesPool } from './pool.ts';
import type { GameModel } from './round/model.ts';
import { ShardBuilder } from './shards/build.ts';
import type { SeriesDigest, SeriesTask } from './worker.ts';

/** Maps seen in fewer series get the wide outline dilation. */
export const THIN_MAP_SERIES = 10;

/** Where prep looks for the starter clone when neither `--data` nor STL_DATA_DIR is given (relative to the cwd). */
export const DEFAULT_DATA_DIR = '../stl-hackathon-2026-grid-starter';

/** The starter tables prep reads before anything else (`loadMeta`). */
const STARTER_TABLES = ['val/series.csv', 'meta/games.csv', 'meta/rosters.csv', 'meta/teams.csv', 'meta/players.csv'];

export const PREP_USAGE = [
  'usage: npm run prep -- --data <starter clone> [--scope cloud9|all] [--threads N] [--out public/data]',
  '                       [--report <file.json>] [--debug-png <dir>]',
  '',
  '  --data    the folder of the stl-hackathon-2026-grid-starter clone (sparse: val, val-ability-supplements, meta);',
  `            or set STL_DATA_DIR; default ${DEFAULT_DATA_DIR} next to this repository`,
  '  --scope   cloud9 (default, the hosted scope) or all (every series)',
  '  --threads worker threads (default: a quarter of the cores, 1–4)',
  '  --out     output folder (default public/data, git-ignored)',
  '',
  'The clone command is in README.md, "Run it locally on all 857 series".',
].join('\n');

export interface PrepOptions {
  dataDir: string;
  scope: Scope;
}

/**
 * Resolves `--data` / STL_DATA_DIR / the sibling default and `--scope`, and checks that the starter tables are
 * there. Returns a message for the user instead of throwing, so a newcomer gets the usage text, not a stack trace (J4).
 */
export function prepOptions(args: Args, env: Readonly<Record<string, string | undefined>>, cwd: string): PrepOptions | { error: string } {
  const given = stringArg(args, 'data') ?? env['STL_DATA_DIR'];
  const dataDir = resolve(cwd, given ?? DEFAULT_DATA_DIR);
  const scope = stringArg(args, 'scope') ?? 'cloud9';
  if (scope !== 'cloud9' && scope !== 'all') return { error: `prep: --scope must be cloud9 or all, got "${scope}"` };
  const missing = STARTER_TABLES.filter((rel) => !existsSync(join(dataDir, rel)));
  if (missing.length === STARTER_TABLES.length) {
    return {
      error: given === undefined
        ? `prep: no starter data: pass --data <starter clone> or set STL_DATA_DIR (looked in ${dataDir})`
        : `prep: ${dataDir} is not a starter clone (no ${STARTER_TABLES[0]}, no meta/ tables)`,
    };
  }
  if (missing.length > 0) return { error: `prep: ${dataDir} misses ${missing.join(', ')} (sparse checkout: val val-ability-supplements meta)` };
  return { dataDir, scope };
}

/** Commit SHA of the starter clone, read from its .git without running git. */
export function starterSha(dataDir: string): string {
  try {
    const git = join(dataDir, '.git');
    const head = readFileSync(join(git, 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref: ')) return head;
    const ref = head.slice(5);
    if (existsSync(join(git, ref))) return readFileSync(join(git, ref), 'utf8').trim();
    const packed = readFileSync(join(git, 'packed-refs'), 'utf8').split('\n').find((l) => l.endsWith(` ${ref}`));
    return packed?.split(' ')[0] ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

class Writer {
  readonly hashes: Record<string, string> = {};
  bytes = 0;
  readonly dir: string;
  constructor(dir: string) {
    this.dir = dir;
  }

  json(rel: string, value: unknown): { text: string; gzip: number } {
    const problems = findForbiddenContent(value);
    if (problems.length > 0) throw new Error(`refusing to write ${rel}: ${problems.slice(0, 3).map((p) => `${p.path} ${p.problem}`).join('; ')}`);
    const text = `${JSON.stringify(value)}\n`;
    const path = join(this.dir, rel);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    this.hashes[rel] = createHash('sha256').update(text).digest('hex');
    this.bytes += text.length;
    return { text, gzip: gzipSync(text).length };
  }
}

function quantileOf(sorted: readonly number[], q: number): number {
  return sorted.length === 0 ? 0 : sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
}

/** Model card (SPEC §6.3): every thrown/bolt ability at both rates, plus every other measured ability. */
function modelCard(calibrations: readonly AbilityCalibration[], estimator: LandingEstimator, builtAt: string): ModelCard {
  const byKey = new Map(calibrations.map((c) => [`${c.ability}|${c.hz}`, c]));
  const entries: ModelCardEntry[] = [];
  const seen = new Set<string>();
  for (const info of Object.values(ABILITIES)) {
    if (info.kind !== 'thrown' && info.kind !== 'bolt') continue;
    for (const hz of [5, 1] as const) {
      const measured = byKey.get(`${info.id}|${hz}`);
      const used = estimator.calibrationFor(info.id, hz);
      const ref = measured ?? used?.cal;
      const entry: ModelCardEntry = {
        ability: info.id, name: info.name, agent: info.agent, kind: info.kind, hz,
        pairs: measured?.pairs ?? 0, series: measured?.series ?? 0,
        p50: used?.cal.p50 ?? ref?.p50 ?? 0, p80: used?.cal.p80 ?? ref?.p80 ?? 0, baselineP50: ref?.baselineP50 ?? 0,
        method: used?.method ?? 'none',
      };
      if (used && (used.cal.ability !== info.id || used.cal.hz !== hz)) entry.borrowFrom = `${used.cal.ability} (${used.cal.hz} Hz)`;
      entries.push(entry);
      seen.add(`${info.id}|${hz}`);
    }
  }
  for (const c of calibrations) {
    if (seen.has(`${c.ability}|${c.hz}`) || c.pairs < 30) continue;
    const info = abilityInfo(c.ability);
    entries.push({
      ability: c.ability, name: info?.name ?? c.ability, agent: info?.agent ?? '', kind: info?.kind ?? 'unknown', hz: c.hz,
      pairs: c.pairs, series: c.series, p50: c.p50, p80: c.p80, baselineP50: c.baselineP50,
      method: info?.kind === 'placed' ? 'placed' : info?.kind === 'wall' ? 'wall' : 'none',
    });
  }
  return { builtAt, entries };
}

function renderOutline(path: string, counter: OccupancyCounter, outline: number[][][], callouts: MapGeometry['callouts'], minSeries: number): void {
  const { w, h, minX, minY } = counter.frame;
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = counter.counts[x + y * w]!;
      const v = c === 0 ? 12 : c < minSeries ? 60 : Math.min(255, 90 + c * 4);
      // Image rows top to bottom = world y from max to min.
      rgb.set([v / 3, v / 2, v], (x + (h - 1 - y) * w) * 3);
    }
  }
  const px = (wx: number) => (wx - minX) / CELL_CM;
  const py = (wy: number) => h - 1 - (wy - minY) / CELL_CM;
  for (const ring of outline) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      drawLine(rgb, w, h, px(a[0]!), py(a[1]!), px(b[0]!), py(b[1]!), [255, 200, 60]);
    }
  }
  for (const c of callouts) {
    for (let d = -2; d <= 2; d++) {
      drawLine(rgb, w, h, px(c.x) + d, py(c.y), px(c.x) + d, py(c.y), [255, 60, 60]);
      drawLine(rgb, w, h, px(c.x), py(c.y) + d, px(c.x), py(c.y) + d, [255, 60, 60]);
    }
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, encodePng(w, h, rgb));
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args['help'] === true || args['h'] === true) {
    console.log(PREP_USAGE);
    return;
  }
  const opts = prepOptions(args, process.env, process.cwd());
  if ('error' in opts) {
    console.error(`${opts.error}\n\n${PREP_USAGE}`);
    process.exitCode = 2;
    return;
  }
  const { dataDir, scope } = opts;
  const threads = intArg(args, 'threads') ?? defaultThreads();
  const outDir = resolve(stringArg(args, 'out') ?? fileURLToPath(new URL('../public/data/', import.meta.url)));
  const reportPath = stringArg(args, 'report');
  const debugPng = stringArg(args, 'debug-png');
  const builtAt = new Date().toISOString();
  const sha = starterSha(dataDir);
  const t0 = performance.now();
  const lap = () => Math.round((performance.now() - t0) / 1000);

  const meta = loadMeta(dataDir);
  const corpus = buildCorpus(meta);
  // Series without a feed file (a partial clone, the fixture's meta-only series) are skipped and counted (A-1, E-4).
  const picked = seriesWithFeeds(meta.series, scope, (rel) => existsSync(join(dataDir, rel)));
  const series = picked.series;
  const seriesWithoutFeed = picked.skipped.length;
  if (seriesWithoutFeed > 0) console.error(`prep: warning: ${seriesWithoutFeed} series without a feed file skipped (their maps are not usable)`);
  const eventOf = new Map(meta.series.map((s) => [s.seriesId, s.event]));
  const tasks: SeriesTask[] = series
    .map((s) => ({
      seriesId: s.seriesId, feedPath: join(dataDir, s.file), bytes: statSync(join(dataDir, s.file)).size, mode: 'prep' as const,
      ...(s.supplement && existsSync(join(dataDir, s.supplement)) ? { supplementPath: join(dataDir, s.supplement) } : {}),
    }))
    .sort((a, b) => b.bytes - a.bytes);
  console.error(`prep: scope ${scope}, ${tasks.length} series, ${threads} threads, starter ${sha.slice(0, 12)}`);
  const { results, errors } = await runSeriesPool<SeriesDigest>(tasks, { threads });
  const tPool = lap();

  // Feed ↔ meta checks.
  const digests = new Map<string, GameDigest>();
  const models = new Map<string, { model: GameModel; hz: 1 | 5 }>();
  for (const s of results) {
    for (const g of s.games) digests.set(g.gameId, g);
    for (const m of s.models ?? []) models.set(m.gameId, { model: m, hz: s.supplement.hz ?? 5 });
  }
  const ids = new Set(series.map((s) => s.seriesId));
  const usable = corpus.usable.filter((g) => ids.has(g.seriesId));
  const checks = usable.map((g) => checkGame(g, digests.get(g.gameId), corpus.rostersByGame.get(g.gameId) ?? []));
  const summary = summarize(checks, 0);
  const passed = new Set(checks.filter((c) => c.problems.length === 0).map((c) => c.key));

  // Landing calibration (per ability and rate) and estimator.
  const pairs: PairRecord[] = [];
  for (const s of results) {
    if (s.supplement.hz === null) continue;
    for (const p of s.pairs ?? []) pairs.push({ ...p, series: s.seriesId, hz: s.supplement.hz });
  }
  const calibrations = calibrateAll(pairs);
  const estimator = new LandingEstimator(calibrations, abilityInfo);
  const tCal = lap();

  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  const out = new Writer(outDir);

  // Map geometry: outlines from recorded positions, callouts, sites.
  const counters = new Map<string, OccupancyCounter>();
  for (const s of results) {
    for (const [map, occ] of Object.entries(s.occupancy ?? {})) {
      let c = counters.get(map);
      if (!c) {
        c = new OccupancyCounter(occ);
        counters.set(map, c);
      }
      c.add(occ);
    }
  }
  const geometry: Record<string, { rings: number; points: number; cells: number; series: number; thin: boolean }> = {};
  const facts = new Map<MapId, ReturnType<typeof mapFacts>>();
  for (const [map, counter] of counters) {
    if (!isMapId(map)) continue;
    const f = mapFacts(map);
    facts.set(map, f);
    const minSeries = counter.series >= 20 ? 2 : 1;
    const grid = { w: counter.frame.w, h: counter.frame.h, data: counter.binary(minSeries) };
    // Thin maps (few series, e.g. summit with 3) get a wider dilation so sparse positions still form corridors.
    const thin = counter.series < THIN_MAP_SERIES;
    const options = thin ? { dilateCm: 300, closeCm: 300 } : {};
    const outline = flattenPolygons(outlineFromGrid(grid, counter.frame.minX + CELL_CM / 2, counter.frame.minY + CELL_CM / 2, options));
    const bounds = [...models.values()].find((m) => m.model.map === map)?.model.bounds;
    if (!bounds) continue;
    const geo: MapGeometry = { map, bounds, transform: f.transform, outline, outlineSeries: counter.series, outlinePositions: counter.positions, callouts: f.callouts, sites: f.sites };
    out.json(`maps/${map}.json`, geo);
    let cells = 0;
    for (const v of grid.data) cells += v;
    geometry[map] = { rings: outline.length, points: outline.reduce((a, r) => a + r.length, 0), cells, series: counter.series, thin };
    if (debugPng) renderOutline(join(debugPng, `${map}.png`), counter, outline, f.callouts, minSeries);
  }
  const tGeo = lap();

  // Shards per team and map.
  const shards = new ShardBuilder();
  const slotOf = (ability: string, supplementSlot: string | undefined) =>
    (supplementSlot ? slotKey(supplementSlot) : undefined) ?? abilityInfo(ability)?.slot;
  let gamesSharded = 0;
  for (const row of usable) {
    const m = models.get(row.gameId);
    if (!m || !passed.has(gameKey(row)) || !isMapId(row.map)) continue;
    const f = facts.get(row.map) ?? mapFacts(row.map);
    shards.addGame(row, m.model, corpus.rostersByGame.get(row.gameId) ?? [], row.map, { callouts: f.callouts, estimator, slotOf, hz: m.hz, circuit: circuitOf(eventOf.get(row.seriesId) ?? '') });
    gamesSharded++;
  }
  const baselines = new BaselineBuilder();
  const circuitOfKey = (key: string) => circuitOf(eventOf.get(key.split(':')[0]!) ?? '');
  const gzipSizes: number[] = [];
  let overBudget = 0;
  let shardCount = 0;
  let castsWritten = 0;
  const methods: Record<string, number> = {};
  const allShards: TeamMapShard[] = [];
  for (const shard of shards.shards()) {
    allShards.push(shard);
    const { gzip } = out.json(`t/${shard.team}/${shard.map}.json`, shard satisfies TeamMapShard);
    gzipSizes.push(gzip);
    if (checkShardBudget(gzip).length > 0) overBudget++;
    shardCount++;
    castsWritten += shard.casts.round.length;
    for (const m of shard.casts.method) methods[m] = (methods[m] ?? 0) + 1;
    baselines.add(shard, circuitOfKey);
  }
  for (const b of baselines.done()) out.json(`baselines/${b.map}.json`, b);
  gzipSizes.sort((a, b) => a - b);
  const byTeam = new Map<string, TeamMapShard[]>();
  for (const sh of allShards) {
    const list = byTeam.get(sh.team);
    if (list) list.push(sh);
    else byTeam.set(sh.team, [sh]);
  }
  // Lineup history per team over all its maps (C-3): the roster era at t₀ on any map.
  for (const [team, list] of byTeam) {
    const maps = list
      .flatMap((sh) => sh.games.map((g) => ({ key: g.key, date: g.date, map: sh.map, lineup: g.lineup })))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.key.localeCompare(b.key)));
    out.json(`t/${team}/history.json`, { team, maps } satisfies TeamHistory);
  }
  const tShards = lap();

  // Corpus calibration of the backtest (SPEC §7.3) and the featured frozen briefs (C-1), agent C's code.
  const league = new LeagueRates();
  for (const sh of allShards) league.add(sh);
  const runs = [...byTeam.values()].map((list) => backtestTeam(list, { league }));
  const calibration = summarizeCalibration(runs);
  out.json('calibration.json', calibration);
  const indexForFeatured = buildContractIndex(corpus, { scope, builtAt, starterSha: sha });
  let featuredBacktests = 0;
  for (const f of indexForFeatured.featured) {
    if (!f.backtest) continue;
    const list = byTeam.get(f.opp) ?? [];
    const shard = list.find((x) => x.map === f.map);
    const target = shard?.games.findIndex((g) => g.key === f.backtest) ?? -1;
    if (!shard || target < 0) continue;
    // The opponent's first-half side in the target map (round 1 of its shard): the view's and the backtest's side.
    const side = shard.rounds.find((r) => r.g === target && r.r === 1)?.side ?? 'def';
    f.side = side;
    const { brief, hash } = freezeBrief(shard, { target, side, history: historyFromShards(list) });
    out.json(`backtests/${f.backtest.replace(':', '-')}.json`, { key: f.backtest, side, hash, brief } satisfies FeaturedBacktest);
    featuredBacktests++;
  }
  const tBacktest = lap();

  // Self-scout readability (SPEC §5 M16, §7.6): every team's frozen briefs scored on its own maps, the same league
  // rates as the calibration; one small index (all teams, the corpus stability check) and one file per team.
  const readability = readabilityFiles(byTeam, { league });
  out.json('readability.json', readability.index);
  for (const r of readability.teams) out.json(`t/${r.team}/readability.json`, r);
  const tReadability = lap();

  const card = modelCard(calibrations, estimator, builtAt);
  out.json('model-card.json', card);
  const index = indexForFeatured;
  out.json('index.json', index);

  const supplement = { series: 0, hz5: 0, hz1: 0, none: 0, joined: 0, lines: 0, notInGrid: 0 };
  for (const s of results) {
    supplement.series++;
    if (s.supplement.hz === 5) supplement.hz5++;
    else if (s.supplement.hz === 1) supplement.hz1++;
    else supplement.none++;
    supplement.joined += s.supplement.joined;
    supplement.lines += s.supplement.lines;
    supplement.notInGrid += s.supplement.notInGrid;
  }
  const casts = [...digests.values()].reduce((a, d) => a + d.casts, 0);
  const buys: Record<string, number> = {};
  const loadoutHist: Record<string, number> = {};
  for (const d of digests.values()) {
    for (const [k, v] of Object.entries(d.buys)) buys[k] = (buys[k] ?? 0) + v;
    for (const [k, v] of Object.entries(d.loadoutHist)) loadoutHist[k] = (loadoutHist[k] ?? 0) + v;
  }
  const manifest: Manifest = {
    scope, starterSha: sha, builtAt, generator: `crossread-pipeline ${CONTRACT_VERSION}`,
    counts: {
      series: tasks.length, seriesErrors: errors.length, usableMaps: usable.length, mapsPassed: summary.passed,
      mapsFailed: summary.failed, gamesSharded, shards: shardCount, shardsOverBudget: overBudget, teams: index.teams.length,
      maps: Object.keys(geometry).length, castsWritten, seriesWithoutFeed, featuredBacktests,
      calibrationForecasts: calibration.forecasts, readabilityTeams: Object.keys(readability.index.teams).length, seconds: lap(),
    },
    hashes: out.hashes,
  };
  out.json('manifest.json', manifest);

  const report = {
    scope, counts: manifest.counts, seconds: { pool: tPool, calibration: tCal - tPool, geometry: tGeo - tCal, shards: tShards - tGeo, backtest: tBacktest - tShards, readability: tReadability - tBacktest, total: lap() },
    backtestCalibration: { forecasts: calibration.forecasts, maps: calibration.maps, targets: calibration.targets, share80: calibration.share80, withinTarget: calibration.withinTarget, logScore: calibration.logScore },
    readability: { teams: Object.keys(readability.index.teams).length, stability: readability.index.stability, byTraining: readability.index.byTraining },
    errors: errors.slice(0, 5).map((e) => ({ seriesId: e.task.seriesId, error: e.error.split('\n')[0] })),
    check: { ...summary, failing: summary.failing.length },
    supplement: { ...supplement, castsInFeeds: casts },
    shardGzipKB: { p50: Math.round(quantileOf(gzipSizes, 0.5) / 1024), p90: Math.round(quantileOf(gzipSizes, 0.9) / 1024), max: Math.round((gzipSizes.at(-1) ?? 0) / 1024) },
    shardStats: shards.stats, castMethods: methods, geometry, buys, loadoutHist,
    calibration: calibrations.filter((c) => c.pairs >= 30).map((c) => ({ ability: c.ability, hz: c.hz, pairs: c.pairs, series: c.series, p50: c.p50, p80: c.p80, base: c.baselineP50, ok: c.calibrated })),
    writtenMB: +(out.bytes / 1e6).toFixed(1),
  };
  if (reportPath) writeFileSync(reportPath, `${JSON.stringify(report, null, 1)}\n`);
  console.log(JSON.stringify({ counts: manifest.counts, seconds: report.seconds, shardGzipKB: report.shardGzipKB }));
  if (summary.failed > 0 || errors.length > 0 || overBudget > 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
