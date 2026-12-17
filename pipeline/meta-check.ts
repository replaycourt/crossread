// Feed ↔ meta check over the corpus (SPEC §10 real-data checks):
//   node pipeline/meta-check.ts --data <STL_DATA_DIR> [--scope all|cloud9] [--threads N] [--series id,id] [--out f.json]
// Streams every selected series through the worker pool, rebuilds rounds with rollbacks, compares each usable map
// with `meta/` and prints counts (no records). Exit code 1 when a usable map fails a core check.
import { existsSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs, intArg, stringArg } from './lib/args.ts';
import { buildCorpus, inScope, type Scope } from './index/build-index.ts';
import { loadMeta } from './index/meta.ts';
import { checkGame, summarize, type GameCheck } from './checks/meta-check.ts';
import type { GameDigest } from './checks/digest.ts';
import { defaultThreads, runSeriesPool } from './pool.ts';
import type { SeriesDigest, SeriesTask } from './worker.ts';

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
}

function addCounts(into: Record<string, number>, from: object): void {
  for (const [k, v] of Object.entries(from)) if (typeof v === 'number') into[k] = (into[k] ?? 0) + v;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const dataDir = resolve(stringArg(args, 'data') ?? process.env['STL_DATA_DIR'] ?? '../stl-hackathon-2026-grid-starter');
  const scope = (stringArg(args, 'scope') ?? 'all') as Scope;
  const threads = intArg(args, 'threads') ?? defaultThreads();
  const only = stringArg(args, 'series')?.split(',').filter(Boolean);
  const out = stringArg(args, 'out');

  const meta = loadMeta(dataDir);
  const corpus = buildCorpus(meta);
  const series = meta.series.filter((s) => inScope(scope, s.event) && (!only || only.includes(s.seriesId)) && existsSync(join(dataDir, s.file)));
  const tasks: SeriesTask[] = series
    .map((s) => ({
      seriesId: s.seriesId, feedPath: join(dataDir, s.file), bytes: statSync(join(dataDir, s.file)).size,
      ...(s.supplement ? { supplementPath: join(dataDir, s.supplement) } : {}),
    }))
    .sort((a, b) => b.bytes - a.bytes);
  const seriesIds = new Set(series.map((s) => s.seriesId));
  const usable = corpus.usable.filter((g) => seriesIds.has(g.seriesId));
  console.error(`meta-check: ${tasks.length} series, ${usable.length} usable maps, ${threads} threads, data ${dataDir}`);

  const wallStart = performance.now();
  let lastLog = 0;
  const { results, errors } = await runSeriesPool<SeriesDigest>(tasks, {
    threads,
    onDone: (done, total) => {
      const now = performance.now();
      if (done === total || now - lastLog > 15_000) {
        lastLog = now;
        console.error(`  ${done}/${total} series, ${((now - wallStart) / 1000).toFixed(0)} s`);
      }
    },
  });
  const wallSec = (performance.now() - wallStart) / 1000;

  const digests = new Map<string, GameDigest>();
  const totals: Record<string, number> = {};
  const replay: Record<string, number> = {};
  const extract: Record<string, number> = {};
  const lines: Record<string, number> = {};
  const perSeriesMs: number[] = [];
  let compressedBytes = 0;
  let maxLineBytes = 0;
  for (const s of results) {
    compressedBytes += s.bytes;
    perSeriesMs.push(s.ms);
    addCounts(replay, s.replay);
    addCounts(extract, s.extract);
    addCounts(lines, { lines: s.lines.lines, bytes: s.lines.bytes });
    maxLineBytes = Math.max(maxLineBytes, s.lines.maxLineBytes);
    for (const g of s.games) digests.set(g.gameId, g);
  }
  perSeriesMs.sort((a, b) => a - b);

  const checks: GameCheck[] = [];
  let agentChecks = 0;
  const usableDigests: GameDigest[] = [];
  for (const g of usable) {
    const roster = corpus.rostersByGame.get(g.gameId) ?? [];
    agentChecks += roster.filter((r) => r.active).length;
    const d = digests.get(g.gameId);
    if (d) usableDigests.push(d);
    checks.push(checkGame(g, d, roster));
  }
  const winTypes: Record<string, number> = {};
  const buys: Record<string, number> = {};
  const supplement: Record<string, number> = {};
  for (const s of results) {
    addCounts(supplement, { lines: s.supplement.lines, joined: s.supplement.joined, notInGrid: s.supplement.notInGrid });
    const rate = s.supplement.hz === null ? 'none' : `hz${s.supplement.hz}`;
    supplement[rate] = (supplement[rate] ?? 0) + 1;
  }
  let switchFalse = 0;
  let switchTrue = 0;
  const noSwitch: string[] = [];
  const keyOf = new Map(usable.map((g) => [g.gameId, `${g.seriesId}:${g.gameNumber}`]));
  for (const d of usableDigests) {
    addCounts(totals, {
      rounds: d.rounds, noBarrier: d.noBarrier, noWinner: d.noWinner, unknownWinType: d.unknownWinType,
      firstKillFlagMismatch: d.firstKillFlagMismatch, roundsWithKills: d.roundsWithKills, duplicateRounds: d.duplicateRounds, abandonedRounds: d.abandonedRounds,
      sidesKnown: d.sidesKnown, kills: d.kills, postRoundKills: d.postRoundKills, casts: d.casts,
      buyPhaseCasts: d.buyPhaseCasts, plants: d.plants, defuses: d.defuses, damageEvents: d.damageEvents,
      contactBoth: d.contactBoth, operatorPlayerRounds: d.operatorPlayerRounds, outOfBounds: d.outOfBounds,
      staleSidesFixed: d.staleSidesFixed, castsJoined: d.castsJoined, castsJoinedOk: d.castsJoinedOk, pairs: d.pairs,
    });
    addCounts(buys, d.buys);
    addCounts(winTypes, d.winTypes);
    if (d.switchAfter12 === true) switchTrue++;
    if (d.switchAfter12 === false) {
      switchFalse++;
      if (noSwitch.length < 20) noSwitch.push(keyOf.get(d.gameId) ?? '?');
    }
  }
  const unusableInFeed = corpus.unusable.filter((u) => seriesIds.has(u.game.seriesId) && digests.has(u.game.gameId)).length;
  const summary = summarize(checks, agentChecks);
  const report = {
    scope, starterDataDir: dataDir, threads, series: tasks.length, seriesErrors: errors.length,
    errors: errors.slice(0, 10).map((e) => ({ seriesId: e.task.seriesId, error: e.error.split('\n')[0] })),
    gamesInFeed: digests.size, unusableMapsInFeed: unusableInFeed,
    check: summary,
    roundTotals: totals, winTypes, buys, supplement, sideSwitchAfter12: { yes: switchTrue, no: switchFalse, noKeys: noSwitch },
    replay, extract,
    throughput: {
      wallSec: Math.round(wallSec), compressedMB: Math.round(compressedBytes / 1e6), uncompressedGB: +((lines['bytes'] ?? 0) / 1e9).toFixed(1),
      lines: lines['lines'] ?? 0, maxLineKB: Math.round(maxLineBytes / 1e3),
      parsedWholeGB: +((extract['bytesParsedWhole'] ?? 0) / 1e9).toFixed(1),
      seriesMs: { p50: Math.round(quantile(perSeriesMs, 0.5)), p90: Math.round(quantile(perSeriesMs, 0.9)), max: Math.round(perSeriesMs.at(-1) ?? 0) },
    },
  };
  if (out) writeFileSync(out, `${JSON.stringify(report, null, 1)}\n`);
  console.log(JSON.stringify(report, null, 1));
  if (summary.failed > 0 || errors.length > 0) process.exitCode = 1;
}

await main();
