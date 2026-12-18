// Self-scout readability (SPEC §5 M16, §7.6): the frozen-brief backtest of §7.1–7.2 run with a team as the forecast
// team over its own maps. For every map of the team that has a brief (≥ 10 training rounds on the side from ≥ 2
// earlier maps, the brief's own sample rule), freeze the brief from the earlier maps, score the map: "an opponent with
// this tool would have called k of K of your patterns on your last M maps". Called = the count landed inside its 80 %
// band. Interval: cluster bootstrap over the target maps (rounds of one map are not independent, §7.2). Second number:
// the mean log-score gain per forecast over the league baseline of §7.3 (ln P(actual) of the brief minus ln P(actual)
// of Binomial(N, league rate)); positive = the team-specific brief predicted the map better than the league did.
//
// Pure. The prep runs it for every team (data/readability.json, data/t/<team>/readability.json); the Board's "Scout
// yourself" view, the Counters "Break your own habit" card and the Method page read those files.
import type { MapId, Phase, ShardGame, Side, TeamMapShard } from '../contract/index.ts';
import { rosterEra } from '../metrics/era.ts';
import { binomialPmf } from '../stats/betabinom.ts';
import { clusterRatioInterval, seedOf, spearman, spearmanInterval } from '../stats/bootstrap.ts';
import { RANKED, evidence, type Evidence } from '../stats/wilson.ts';
import { MIN_TRAINING_ROUNDS, eligibleTargets, runBacktest } from './backtest.ts';
import { freezeBrief } from './brief.ts';
import type { LeagueRates } from './calibration.ts';
import type { Pattern, PatternKind, Region } from './patterns.ts';
import { DEFAULT_LEVEL, forecastFor } from './score.ts';
import { historyFromShards, type LineupHistory } from './training.ts';

/** Bumped whenever the definition or the file shape changes. */
export const READABILITY_GENERATOR = 'crossread-readability/1';
/** A self-scout target needs a brief: ≥ 10 training rounds on the side (from ≥ 2 maps, checked by selectPatterns). */
export const SELF_MIN_TRAINING = RANKED.minN;
/** Bootstrap resamples of every interval in the files. */
export const RESAMPLES = 2000;
/** The corpus stability check uses the §7.3 targets (≥ 40 training rounds) and needs this many maps per half. */
export const STABILITY_MIN_MAPS_PER_HALF = 2;

/** One scored forecast of a self-scout target (void rows are left out). */
export interface SelfRow {
  /** Pattern id (key into `SideReadability.patterns`). */
  id: string;
  /** Training rounds with the pattern (k) of the rounds it could happen in (n). */
  k: number;
  n: number;
  /** Target rounds it applied to, rounds it happened in, the forecast's mean and its band. */
  N: number;
  actual: number;
  expected: number;
  lo: number;
  hi: number;
  status: 'held' | 'more' | 'less';
}

/** One (map, side) target: the brief frozen before the map, scored on the team's regulation rounds of that side. */
export interface SelfTarget {
  key: string;
  date: string;
  oppName: string;
  map: MapId;
  side: Side;
  trainingMaps: number;
  trainingRounds: number;
  /** The map is in the team's current roster era (≥ 4 of the latest five): it counts in the readability. */
  inEra: boolean;
  /** Scored forecasts and those inside their band. */
  scored: number;
  held: number;
  /** Σ band mass: forecasts the model expected inside their band if nothing had changed. */
  mass: number;
  /** Σ (model − league) log score over the forecasts with a league rate, and how many those are. */
  gain: number;
  based: number;
  rows: SelfRow[];
}

/** A forecast pattern without its counts (the counts differ per target). */
export interface PatternRef {
  id: string;
  kind: PatternKind;
  player?: string;
  agent?: string;
  ability?: string;
  zone?: string;
  phase?: Phase;
  region?: Region;
}

export interface ReadabilitySummary {
  /** Target maps (M), (map, side) targets, scored forecasts (K) and the forecasts inside their band (k). */
  maps: number;
  targets: number;
  forecasts: number;
  called: number;
  share: number;
  /** 95 % cluster-bootstrap interval of the share (whole target maps resampled). */
  ci: [number, number];
  /** Share the bands themselves expected (mean band mass). */
  expected: number;
  /** Mean log-score gain per forecast over the league baseline (nats), its 95 % cluster-bootstrap interval. */
  gain: number | null;
  gainCi: [number, number] | null;
  /** Forecasts with a league rate (the gain's denominator). */
  based: number;
  /** Dates of the first and the last target map. */
  first: string;
  last: string;
  /** SPEC §5.1 on (called, forecasts, maps): ranked, thin (hatched, never ranked) or hidden. */
  evidence: Evidence;
}

export interface SideReadability {
  /** In-era targets on this map and side; null without any. */
  summary: ReadabilitySummary | null;
  /** In-era targets, oldest first. */
  targets: SelfTarget[];
  /** Every pattern a target's brief forecast, by id. */
  patterns: Record<string, PatternRef>;
  /** The brief an opponent would freeze from these maps today (every in-era map on this map and side). */
  next: Pattern[];
}

/** data/t/<team>/readability.json */
export interface TeamReadability {
  generator: string;
  team: string;
  level: number;
  /** Over every map and side (in-era targets). */
  all: ReadabilitySummary | null;
  /** Key "<map>|<side>" (the team's own side). */
  sides: Record<string, SideReadability>;
}

export interface RankCheck {
  /** Spearman's ρ of the team scores in the two halves, and its 95 % bootstrap interval (teams resampled). */
  rho: number | null;
  ci: [number, number] | null;
}

export interface StabilityCheck {
  /** Targets used: §7.3's (≥ 40 training rounds on the side). */
  minTraining: number;
  minMapsPerHalf: number;
  /** Teams with enough target maps in both halves. */
  teams: number;
  /** Mean of the team scores in the first and the second half. */
  halves: { share: [number, number]; gain: [number, number] };
  share: RankCheck;
  gain: RankCheck;
}

export interface TrainingBucket {
  /** Training rounds on the side: from (inclusive) to (exclusive; null = open). */
  from: number;
  to: number | null;
  forecasts: number;
  held: number;
  share80: number;
  expected80: number;
}

/** data/readability.json */
export interface ReadabilityIndex {
  generator: string;
  level: number;
  minTraining: number;
  resamples: number;
  /** In-era readability of every team with a self-scout target. */
  teams: Record<string, ReadabilitySummary>;
  stability: StabilityCheck;
  byTraining: TrainingBucket[];
}

export const sideKey = (map: MapId, side: Side): string => `${map}|${side}`;

export function patternRef(p: Pattern): PatternRef {
  const r: PatternRef = { id: p.id, kind: p.kind };
  if (p.player !== undefined) r.player = p.player;
  if (p.agent !== undefined) r.agent = p.agent;
  if (p.ability !== undefined) r.ability = p.ability;
  if (p.zone !== undefined) r.zone = p.zone;
  if (p.phase !== undefined) r.phase = p.phase;
  if (p.region !== undefined) r.region = p.region;
  return r;
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const round4 = (v: number) => Math.round(v * 1e4) / 1e4;

export interface SelfScoutOptions {
  history: LineupHistory;
  league?: LeagueRates | undefined;
  minTraining?: number;
  level?: number;
  /** Game keys in the team's current roster era (marks `inEra`); default: every target counts as in era. */
  eraKeys?: ReadonlySet<string> | undefined;
}

/** Every self-scout target of a team on one map (both sides), oldest first, with the patterns their briefs used. */
export function selfScoutShard(shard: TeamMapShard, opts: SelfScoutOptions): { targets: SelfTarget[]; patterns: Map<string, PatternRef> } {
  const level = opts.level ?? DEFAULT_LEVEL;
  const targets: SelfTarget[] = [];
  const patterns = new Map<string, PatternRef>();
  for (const t of eligibleTargets(shard, { history: opts.history, minTraining: opts.minTraining ?? SELF_MIN_TRAINING })) {
    const bt = runBacktest(shard, { target: t.game, side: t.side, history: opts.history, level });
    if (bt.brief.patterns.length === 0) continue;
    const target: SelfTarget = {
      key: t.key, date: t.date, oppName: t.oppName, map: shard.map, side: t.side, trainingMaps: t.maps, trainingRounds: t.rounds,
      inEra: opts.eraKeys ? opts.eraKeys.has(t.key) : true, scored: 0, held: 0, mass: 0, gain: 0, based: 0, rows: [],
    };
    for (const row of bt.score.rows) {
      if (row.status === 'void' || !row.band) continue;
      const p = row.pattern;
      if (!patterns.has(p.id)) patterns.set(p.id, patternRef(p));
      target.scored++;
      if (row.status === 'held') target.held++;
      target.mass += row.band.mass;
      const p0 = opts.league?.rate(shard.map, t.side, p);
      if (p0 !== undefined) {
        const model = Math.log(Math.max(1e-300, forecastFor(p, row.N).pmf[row.actual]!));
        const base = Math.log(Math.max(1e-300, binomialPmf(row.N, p0)[row.actual]!));
        target.gain += model - base;
        target.based++;
      }
      target.rows.push({
        id: p.id, k: p.k, n: p.n, N: row.N, actual: row.actual, expected: round2(row.expected), lo: row.band.lo, hi: row.band.hi,
        status: row.status,
      });
    }
    if (target.scored > 0) targets.push(target);
  }
  targets.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.side < b.side ? -1 : 1));
  return { targets, patterns };
}

/** Readability of a set of targets; null without a scored forecast. `seed` makes the bootstrap reproducible. */
export function summarize(targets: readonly SelfTarget[], seed: number, resamples = RESAMPLES): ReadabilitySummary | null {
  const byMap = new Map<string, { held: number; scored: number; gain: number; based: number; mass: number; date: string }>();
  for (const t of targets) {
    const c = byMap.get(t.key) ?? { held: 0, scored: 0, gain: 0, based: 0, mass: 0, date: t.date };
    c.held += t.held;
    c.scored += t.scored;
    c.gain += t.gain;
    c.based += t.based;
    c.mass += t.mass;
    byMap.set(t.key, c);
  }
  const maps = [...byMap.values()];
  const forecasts = maps.reduce((a, c) => a + c.scored, 0);
  if (forecasts === 0) return null;
  const called = maps.reduce((a, c) => a + c.held, 0);
  const based = maps.reduce((a, c) => a + c.based, 0);
  const gainSum = maps.reduce((a, c) => a + c.gain, 0);
  const ci = clusterRatioInterval(maps.map((c) => ({ num: c.held, den: c.scored })), { resamples, seed }) ?? [0, 1];
  const gainCi = based > 0 ? clusterRatioInterval(maps.map((c) => ({ num: c.gain, den: c.based })), { resamples, seed: seed ^ 0x9e3779b9 }) : null;
  const dates = maps.map((c) => c.date).sort();
  return {
    maps: maps.length, targets: targets.length, forecasts, called, share: round4(called / forecasts),
    ci: [round4(ci[0]), round4(ci[1])],
    expected: round4(maps.reduce((a, c) => a + c.mass, 0) / forecasts),
    gain: based > 0 ? round4(gainSum / based) : null,
    gainCi: gainCi ? [round4(gainCi[0]), round4(gainCi[1])] : null,
    based, first: dates[0]!, last: dates.at(-1)!,
    evidence: evidence(called, forecasts, maps.length),
  };
}

/** Far-future start of the "next map" stub: every map in the data lies before it. */
export const NEXT_DATE = '9999-12-31T00:00:00.000Z';

/**
 * The brief an opponent would freeze today for the team's next map on this map and side: the frozen-brief generator
 * with a stub target after every map in the data (training = the team's in-era maps on this map, side `side`).
 */
export function nextBrief(shard: TeamMapShard, side: Side, history?: LineupHistory): Pattern[] {
  if (shard.games.length === 0) return [];
  const stub: ShardGame = {
    key: 'next:1', date: NEXT_DATE, opp: '', oppName: '', patch: '', lineup: [], agents: [], result: [0, 0], startSide: side,
    flagged: false, supplementHz: 5,
  };
  const probe: TeamMapShard = { ...shard, games: [...shard.games, stub] };
  return freezeBrief(probe, { target: probe.games.length - 1, side, ...(history ? { history } : {}) }).brief.patterns;
}

export interface TeamReadabilityResult {
  file: TeamReadability;
  /** Every self-scout target of the team in any era (the corpus checks use them). */
  targets: SelfTarget[];
}

/** Readability of one team over all its shards (pass every shard: the roster era spans maps). */
export function teamReadability(
  shards: readonly TeamMapShard[],
  opts: { league?: LeagueRates | undefined; minTraining?: number; resamples?: number; level?: number } = {},
): TeamReadabilityResult {
  const team = shards[0]?.team ?? '';
  const level = opts.level ?? DEFAULT_LEVEL;
  const history = historyFromShards(shards);
  const eraKeys = new Set(rosterEra(history, 'current').inEra);
  const resamples = opts.resamples ?? RESAMPLES;
  const sides: Record<string, SideReadability> = {};
  const all: SelfTarget[] = [];
  const sorted = [...shards].sort((a, b) => (a.map < b.map ? -1 : 1));
  for (const shard of sorted) {
    const { targets, patterns } = selfScoutShard(shard, {
      history, league: opts.league, level, eraKeys, ...(opts.minTraining !== undefined ? { minTraining: opts.minTraining } : {}),
    });
    all.push(...targets);
    for (const side of ['atk', 'def'] as Side[]) {
      const inEra = targets.filter((t) => t.side === side && t.inEra);
      const next = nextBrief(shard, side, history);
      if (inEra.length === 0 && next.length === 0) continue;
      const used: Record<string, PatternRef> = {};
      for (const t of inEra) for (const r of t.rows) used[r.id] = patterns.get(r.id)!;
      const key = sideKey(shard.map, side);
      sides[key] = { summary: summarize(inEra, seedOf(`${team}|${key}`), resamples), targets: inEra, patterns: used, next };
    }
  }
  const inEra = all.filter((t) => t.inEra);
  return {
    file: { generator: READABILITY_GENERATOR, team, level, all: summarize(inEra, seedOf(`${team}|all`), resamples), sides },
    targets: all,
  };
}

/**
 * Is readability a team trait? Each team's §7.3 targets (≥ 40 training rounds) in date order, split at the middle map
 * into two halves of its season; the team scores of the halves are compared by Spearman's ρ across teams with at
 * least `minMapsPerHalf` target maps in each half. ρ near 1: the ranking holds; near 0: it does not.
 */
export function stabilityCheck(
  byTeam: ReadonlyMap<string, readonly SelfTarget[]>,
  opts: { minTraining?: number; minMapsPerHalf?: number; resamples?: number } = {},
): StabilityCheck {
  const minTraining = opts.minTraining ?? MIN_TRAINING_ROUNDS;
  const minMaps = opts.minMapsPerHalf ?? STABILITY_MIN_MAPS_PER_HALF;
  const shareA: number[] = [];
  const shareB: number[] = [];
  const gainA: number[] = [];
  const gainB: number[] = [];
  let teams = 0;
  for (const team of [...byTeam.keys()].sort()) {
    const ts = byTeam.get(team)!.filter((t) => t.trainingRounds >= minTraining);
    const keys = [...new Map(ts.map((t) => [t.key, t.date])).entries()].sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0] < b[0] ? -1 : 1)).map(([k]) => k);
    if (keys.length < 2 * minMaps) continue;
    const first = new Set(keys.slice(0, Math.floor(keys.length / 2)));
    const score = (part: readonly SelfTarget[]) => {
      const K = part.reduce((a, t) => a + t.scored, 0);
      const b = part.reduce((a, t) => a + t.based, 0);
      return { share: K ? part.reduce((a, t) => a + t.held, 0) / K : Number.NaN, gain: b ? part.reduce((a, t) => a + t.gain, 0) / b : Number.NaN };
    };
    const a = score(ts.filter((t) => first.has(t.key)));
    const b = score(ts.filter((t) => !first.has(t.key)));
    // each check keeps the teams it has numbers for (a half without a league rate drops out of the gain check only)
    if (Number.isFinite(a.share) && Number.isFinite(b.share)) {
      shareA.push(a.share);
      shareB.push(b.share);
      teams++;
    }
    if (Number.isFinite(a.gain) && Number.isFinite(b.gain)) {
      gainA.push(a.gain);
      gainB.push(b.gain);
    }
  }
  const mean = (v: readonly number[]) => (v.length ? round4(v.reduce((s, x) => s + x, 0) / v.length) : 0);
  const check = (x: number[], y: number[], seed: number): RankCheck => {
    const rho = spearman(x, y);
    const ci = spearmanInterval(x, y, { resamples: opts.resamples ?? RESAMPLES, seed });
    return { rho: Number.isFinite(rho) ? round4(rho) : null, ci: ci ? [round4(ci[0]), round4(ci[1])] : null };
  };
  return {
    minTraining, minMapsPerHalf: minMaps, teams,
    halves: { share: [mean(shareA), mean(shareB)], gain: [mean(gainA), mean(gainB)] },
    share: check(shareA, shareB, seedOf('stability|share')),
    gain: check(gainA, gainB, seedOf('stability|gain')),
  };
}

/** Calibration of the self-scout forecasts by training size (the §7.3 figure covers ≥ 40 training rounds only). */
export function trainingBuckets(targets: readonly SelfTarget[], edges: readonly number[] = [SELF_MIN_TRAINING, 20, MIN_TRAINING_ROUNDS]): TrainingBucket[] {
  return edges.map((from, i) => {
    const to = edges[i + 1] ?? null;
    const ts = targets.filter((t) => t.trainingRounds >= from && (to === null || t.trainingRounds < to));
    const forecasts = ts.reduce((a, t) => a + t.scored, 0);
    const held = ts.reduce((a, t) => a + t.held, 0);
    const mass = ts.reduce((a, t) => a + t.mass, 0);
    return { from, to, forecasts, held, share80: forecasts ? round4(held / forecasts) : 0, expected80: forecasts ? round4(mass / forecasts) : 0 };
  });
}

/** Both readability files from every team's shards (pass 1 of the league rates is the caller's, as for calibration). */
export function readabilityFiles(
  byTeam: ReadonlyMap<string, readonly TeamMapShard[]>, opts: { league?: LeagueRates | undefined; resamples?: number } = {},
): { index: ReadabilityIndex; teams: TeamReadability[] } {
  const resamples = opts.resamples ?? RESAMPLES;
  const teams: TeamReadability[] = [];
  const targets = new Map<string, SelfTarget[]>();
  const summaries: Record<string, ReadabilitySummary> = {};
  for (const team of [...byTeam.keys()].sort()) {
    const r = teamReadability(byTeam.get(team)!, { league: opts.league, resamples });
    targets.set(team, r.targets);
    if (Object.keys(r.file.sides).length > 0) teams.push(r.file);
    if (r.file.all) summaries[team] = r.file.all;
  }
  return {
    index: {
      generator: READABILITY_GENERATOR, level: DEFAULT_LEVEL, minTraining: SELF_MIN_TRAINING, resamples, teams: summaries,
      stability: stabilityCheck(targets, { resamples }),
      byTraining: trainingBuckets([...targets.values()].flat()),
    },
    teams,
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Reading the files (client): the track record of a pattern over the team's own maps

export interface RecordMark {
  key: string;
  date: string;
  oppName: string;
  row: SelfRow;
}

export interface PatternRecord {
  /** Target maps whose brief forecast a matching pattern, and how many of those forecasts held. */
  forecasts: number;
  held: number;
  /** Oldest first. */
  marks: RecordMark[];
}

/** The record of every target forecast whose pattern passes `match` (at most one row per target: the first match). */
export function patternRecord(side: SideReadability | undefined, match: (p: PatternRef, row: SelfRow) => boolean): PatternRecord {
  const marks: RecordMark[] = [];
  for (const t of side?.targets ?? []) {
    const row = t.rows.find((r) => {
      const p = side!.patterns[r.id];
      return !!p && match(p, r);
    });
    if (row) marks.push({ key: t.key, date: t.date, oppName: t.oppName, row });
  }
  return { forecasts: marks.length, held: marks.filter((m) => m.row.status === 'held').length, marks };
}

/** Habits of the next brief with their records (exact pattern id), most forecastable first: most maps held, then the
 *  fewest misses, then the stronger training rate (Wilson lower bound order of the brief). */
export function forecastableHabits(side: SideReadability | undefined): { pattern: Pattern; record: PatternRecord }[] {
  if (!side) return [];
  const out = side.next
    .filter((p) => p.kind === 'habit')
    .map((pattern, order) => ({ pattern, order, record: patternRecord(side, (p) => p.id === pattern.id) }));
  out.sort((a, b) => b.record.held - a.record.held || (a.record.forecasts - a.record.held) - (b.record.forecasts - b.record.held) || a.order - b.order);
  return out.map(({ pattern, record }) => ({ pattern, record }));
}
