// Scoring a frozen brief on the target rounds (SPEC §7.2). Each pattern's count in the N target rounds it applies to
// is compared with the central band of Beta-Binomial(N, k + ½, n − k + ½): inside = held, above = more, below = less.
// A habit whose player is not on that agent in the target map is void (not scored), never a miss.
import type { TeamMapShard } from '../contract/index.ts';
import { centralBand, predictive, tailProbability, type Band, type Predictive } from '../stats/betabinom.ts';
import { newMapBeta } from '../stats/dispersion.ts';
import { applies, castIndex, hits, type CastIndex, type Pattern } from './patterns.ts';

export type Status = 'held' | 'more' | 'less' | 'void';

export const DEFAULT_LEVEL = 0.8;

export interface ForecastRow {
  pattern: Pattern;
  /** Target rounds the pattern applies to. */
  N: number;
  /** Target rounds with the pattern. */
  actual: number;
  /** Mean of the predictive count (N·(k + ½)/(n + 1)). */
  expected: number;
  /** Central band at the scoring level (absent when void). */
  band?: Band;
  status: Status;
  /** Probability of a count at least this far out on its side (P(X ≥ actual) above the mean, else P(X ≤ actual)). */
  tail: number;
  /** Indices into `shard.rounds` of the target rounds where it happened. */
  hitRounds: number[];
}

export interface Scorecard {
  level: number;
  rows: ForecastRow[];
  /** Non-void rows. */
  scored: number;
  held: number;
  /** Rows the model expected inside their band if nothing had changed: Σ band mass (≈ level × scored, a bit above). */
  expectedHeld: number;
  /** Rows outside their band, most surprising first (smallest tail probability). */
  misses: ForecastRow[];
  /** Indices into `shard.rounds` of the scored target rounds, in round order. */
  targetRounds: number[];
}

/** Predictive count of p in N new rounds: Beta-Binomial with the Jeffreys posterior widened by the map spread ρ. */
export function forecastFor(p: Pattern, N: number): Predictive {
  const { a, b } = newMapBeta(p.k, p.n, p.rho ?? 0);
  return predictive(N, a, b);
}

export function statusOf(band: Band, actual: number): Exclude<Status, 'void'> {
  return actual < band.lo ? 'less' : actual > band.hi ? 'more' : 'held';
}

export function scoreRow(p: Pattern, shard: TeamMapShard, target: readonly number[], casts: CastIndex, level: number): ForecastRow {
  const applicable = target.filter((ri) => applies(p, shard, ri));
  const hitRounds = applicable.filter((ri) => hits(p, shard, ri, casts));
  const N = applicable.length;
  const actual = hitRounds.length;
  if (N === 0 || p.n === 0) {
    return { pattern: p, N, actual, expected: 0, status: 'void', tail: 1, hitRounds };
  }
  const pred = forecastFor(p, N);
  const band = centralBand(pred, level);
  return { pattern: p, N, actual, expected: pred.expected, band, status: statusOf(band, actual), tail: tailProbability(pred, actual), hitRounds };
}

export function scoreBrief(
  patterns: readonly Pattern[], shard: TeamMapShard, target: readonly number[], level: number = DEFAULT_LEVEL,
  casts: CastIndex = castIndex(shard),
): Scorecard {
  const rows = patterns.map((p) => scoreRow(p, shard, target, casts, level));
  const scoredRows = rows.filter((r) => r.status !== 'void');
  const misses = scoredRows.filter((r) => r.status !== 'held').sort((a, b) => a.tail - b.tail);
  return {
    level,
    rows,
    scored: scoredRows.length,
    held: scoredRows.filter((r) => r.status === 'held').length,
    expectedHeld: scoredRows.reduce((s, r) => s + (r.band?.mass ?? 0), 0),
    misses,
    targetRounds: [...target],
  };
}
