// Calibration over the corpus (SPEC §7.3, "the honesty number"): every eligible target of every team is backtested
// with the same code as the hero; the share of forecasts inside their 80 % band and a coverage curve over all levels
// are reported, plus the mean log score against a league-baseline forecaster (same patterns, league rates).
//
// Pure and streaming-friendly: agent A's prep (or any script) feeds the shards team by team:
//   const league = new LeagueRates(); for (const s of allShards) league.add(s);          // pass 1
//   const runs = teams.map((shards) => backtestTeam(shards, { league }));                // pass 2
//   const summary = summarizeCalibration(runs);                                          // data/calibration.json
import type { MapId, Side, TeamMapShard } from '../contract/index.ts';
import { phaseOf } from '../metrics/phase.ts';
import { binomialPmf, centralBand, pitCoverage, pitInterval } from '../stats/betabinom.ts';
import { eligibleTargets, runBacktest, MIN_TRAINING_ROUNDS } from './backtest.ts';
import { DEFAULT_DISPERSION, type Dispersion } from './brief.ts';
import { castIndex, hits, regionOfZone, type Pattern, type PatternKind } from './patterns.ts';
import { forecastFor } from './score.ts';
import { historyFromShards } from './training.ts';

/** Levels of the coverage curve (the calibration figure). */
export const COVERAGE_LEVELS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9] as const;
/** SPEC §7.3: the share inside the 80 % band must land in this range before the model is shown. */
export const TARGET_RANGE = [0.75, 0.85] as const;

/** League rate key of a pattern: the same pattern without the player (habit) on the same map and side. */
export function leagueKey(p: Pattern): string {
  return p.kind === 'habit' ? `habit:${p.agent}|${p.ability}|${p.zone}|${p.phase}` : p.id;
}

/** League rates per map, side and pattern (all teams, all dates): the baseline forecaster of the log score. */
export class LeagueRates {
  private readonly counts = new Map<string, [number, number]>();

  private inc(key: string, hit: boolean): void {
    const c = this.counts.get(key) ?? [0, 0];
    if (hit) c[0]++;
    c[1]++;
    this.counts.set(key, c);
  }

  add(shard: TeamMapShard): void {
    const casts = castIndex(shard);
    const c = shard.casts;
    shard.rounds.forEach((round, ri) => {
      const pre = `${shard.map}|${round.side}|`;
      for (const kind of ['operator', 'firstKill', 'noPlant', 'win'] as PatternKind[]) {
        this.inc(pre + kind, hits({ id: kind, kind, k: 0, n: 0, maps: 0 }, shard, ri, casts));
      }
      const region = regionOfZone(round.fk?.zone);
      for (const r of ['A', 'B', 'C', 'Mid']) this.inc(`${pre}duel:${r}`, region === r);
      const game = shard.games[round.g];
      if (!game) return;
      const seen = new Set<string>();
      for (const i of casts.get(ri) ?? []) seen.add(`habit:${c.agent[i]}|${c.ability[i]}|${c.zone[i]}|${phaseOf(c.t[i]!)}`);
      // Habit denominators: rounds each agent was played; numerators: rounds with the habit by that agent.
      for (const agent of new Set(game.agents)) this.inc(`${pre}agent:${agent}`, false);
      for (const key of seen) {
        const cnt = this.counts.get(pre + key) ?? [0, 0];
        cnt[0]++;
        this.counts.set(pre + key, cnt);
      }
    });
  }

  /** Smoothed league rate (k + ½)/(n + 1) of a pattern on a map and side; undefined without league rounds. */
  rate(map: MapId, side: Side, p: Pattern): number | undefined {
    const pre = `${map}|${side}|`;
    if (p.kind === 'habit') {
      const k = this.counts.get(pre + leagueKey(p))?.[0] ?? 0;
      const n = this.counts.get(`${pre}agent:${p.agent}`)?.[1] ?? 0;
      return n > 0 ? (Math.min(k, n) + 0.5) / (n + 1) : undefined;
    }
    const c = this.counts.get(pre + leagueKey(p));
    return c && c[1] > 0 ? (c[0] + 0.5) / (c[1] + 1) : undefined;
  }
}

/** One scored forecast of the corpus run (no names: pattern kind and counts only). */
export interface ForecastRecord {
  team: string;
  map: MapId;
  key: string;
  side: Side;
  kind: PatternKind;
  k: number;
  n: number;
  N: number;
  actual: number;
  inside80: boolean;
  mass80: number;
  inside90: boolean;
  mass90: number;
  /** Randomised PIT interval [F(x − 1), F(x)]. */
  pit: [number, number];
  /** ln P(actual) under the model and under the league-baseline Binomial(N, p₀). */
  logScore: number;
  baseLogScore?: number;
}

export interface TeamRun {
  team: string;
  targets: { map: MapId; key: string; side: Side; patterns: number; scored: number; held80: number }[];
  records: ForecastRecord[];
}

/** Backtest every eligible target of one team (pass all its shards: the roster era spans maps). */
export function backtestTeam(
  shards: readonly TeamMapShard[], opts: { league?: LeagueRates; minTraining?: number; dispersion?: Dispersion } = {},
): TeamRun {
  const history = historyFromShards(shards);
  const team = shards[0]?.team ?? '';
  const run: TeamRun = { team, targets: [], records: [] };
  for (const shard of shards) {
    for (const t of eligibleTargets(shard, { history, minTraining: opts.minTraining ?? MIN_TRAINING_ROUNDS })) {
      const bt = runBacktest(shard, { target: t.game, side: t.side, history, level: 0.8, dispersion: opts.dispersion ?? DEFAULT_DISPERSION });
      let held = 0;
      for (const row of bt.score.rows) {
        if (row.status === 'void' || !row.band) continue;
        const pred = forecastFor(row.pattern, row.N);
        const b90 = centralBand(pred, 0.9);
        const inside80 = row.status === 'held';
        if (inside80) held++;
        const rec: ForecastRecord = {
          team, map: shard.map, key: t.key, side: t.side, kind: row.pattern.kind, k: row.pattern.k, n: row.pattern.n,
          N: row.N, actual: row.actual, inside80, mass80: row.band.mass,
          inside90: row.actual >= b90.lo && row.actual <= b90.hi, mass90: b90.mass,
          pit: pitInterval(pred, row.actual), logScore: Math.log(Math.max(1e-300, pred.pmf[row.actual]!)),
        };
        const p0 = opts.league?.rate(shard.map, t.side, row.pattern);
        if (p0 !== undefined) rec.baseLogScore = Math.log(Math.max(1e-300, binomialPmf(row.N, p0)[row.actual]!));
        run.records.push(rec);
      }
      run.targets.push({ map: shard.map, key: t.key, side: t.side, patterns: bt.brief.patterns.length, scored: bt.score.scored, held80: held });
    }
  }
  return run;
}

export interface CoveragePoint {
  level: number;
  /** Mean PIT coverage (equals `level` for a calibrated forecaster). */
  observed: number;
}

export interface CalibrationGroup {
  forecasts: number;
  inside80: number;
  share80: number;
  /** Mean band mass: the share the model itself expects inside its (discrete) 80 % bands. */
  expected80: number;
  pit80: number;
}

export interface CalibrationSummary {
  generator: string;
  /** Scored forecasts, distinct target maps, (team, map, side) targets, teams. */
  forecasts: number;
  maps: number;
  targets: number;
  teams: number;
  /** Forecasts inside their 80 % / 90 % band, and the share. */
  inside80: number;
  share80: number;
  expected80: number;
  inside90: number;
  share90: number;
  expected90: number;
  /** Is share80 inside TARGET_RANGE? */
  withinTarget: boolean;
  coverage: CoveragePoint[];
  /** Mean log score per forecast (nats): model vs league baseline, on the forecasts that have a baseline. */
  logScore: { model: number; baseline: number; forecasts: number };
  byKind: Partial<Record<PatternKind, CalibrationGroup>>;
}

function group(records: readonly ForecastRecord[]): CalibrationGroup {
  const n = records.length;
  const inside = records.filter((r) => r.inside80).length;
  const sum = (f: (r: ForecastRecord) => number) => records.reduce((s, r) => s + f(r), 0);
  return {
    forecasts: n, inside80: inside, share80: n ? inside / n : 0, expected80: n ? sum((r) => r.mass80) / n : 0,
    pit80: n ? sum((r) => pitCoverage(r.pit, 0.8)) / n : 0,
  };
}

export function summarizeCalibration(runs: readonly TeamRun[], generator = 'crossread-calibration/1'): CalibrationSummary {
  const records = runs.flatMap((r) => r.records);
  const n = records.length;
  const mean = (f: (r: ForecastRecord) => number, rs: readonly ForecastRecord[] = records) =>
    rs.length ? rs.reduce((s, r) => s + f(r), 0) / rs.length : 0;
  const inside80 = records.filter((r) => r.inside80).length;
  const inside90 = records.filter((r) => r.inside90).length;
  const withBase = records.filter((r) => r.baseLogScore !== undefined);
  const byKind: CalibrationSummary['byKind'] = {};
  for (const kind of ['habit', 'operator', 'firstKill', 'duel', 'noPlant', 'win'] as PatternKind[]) {
    const rs = records.filter((r) => r.kind === kind);
    if (rs.length) byKind[kind] = group(rs);
  }
  const share80 = n ? inside80 / n : 0;
  return {
    generator,
    forecasts: n,
    maps: new Set(records.map((r) => r.key)).size,
    targets: runs.reduce((s, r) => s + r.targets.filter((t) => t.scored > 0).length, 0),
    teams: runs.filter((r) => r.records.length > 0).length,
    inside80, share80, expected80: mean((r) => r.mass80),
    inside90, share90: n ? inside90 / n : 0, expected90: mean((r) => r.mass90),
    withinTarget: share80 >= TARGET_RANGE[0] && share80 <= TARGET_RANGE[1],
    coverage: COVERAGE_LEVELS.map((level) => ({ level, observed: mean((r) => pitCoverage(r.pit, level)) })),
    logScore: { model: mean((r) => r.logScore, withBase), baseline: mean((r) => r.baseLogScore!, withBase), forecasts: withBase.length },
    byKind,
  };
}
