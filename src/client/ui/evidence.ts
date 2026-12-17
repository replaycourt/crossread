// Display thresholds (SPEC §5.1) as the UI applies them: ranked, thin (hatched, never in a headline) or hidden, and
// "lead, not proof" for compared intervals that overlap. Thin adapter over src/shared/stats/wilson.ts (one rule for
// screens and backtest, D-6); the UI takes intervals as [lo, hi] tuples.
import { RANKED, evidence, overlaps as sharedOverlaps, type Evidence as Level } from '../../shared/stats/wilson.ts';

export type EvidenceLevel = Level;

export const RANK_MIN_N = RANKED.minN;
export const RANK_MIN_MAPS = RANKED.minMaps;
export const RANK_MIN_LOWER = RANKED.minLower;
export const SHOW_MIN_n = RANKED.minShown;

export interface Evidence {
  /** Rounds (or events) with the pattern. */
  n: number;
  /** Rounds it could have happened in. */
  N: number;
  /** Maps behind N; unknown counts as enough. */
  maps?: number;
  /** Lower bound of an interval the caller already has (else 95 % Wilson). */
  lo?: number;
}

/**
 * ranked: N ≥ 10 from ≥ 2 maps and Wilson lower bound ≥ 20 %; thin: n ≥ 3 and the ranked rule fails;
 * hidden: n < 3.
 */
export function evidenceLevel(e: Evidence): EvidenceLevel {
  const maps = e.maps ?? RANKED.minMaps;
  if (e.lo === undefined) return evidence(Math.max(0, Math.min(e.n, e.N)), e.N, maps);
  if (e.n < RANKED.minShown) return 'hidden';
  return e.N >= RANKED.minN && maps >= RANKED.minMaps && e.lo >= RANKED.minLower ? 'ranked' : 'thin';
}

/** Two intervals overlap: a comparison between them is a "lead, not proof". */
export function overlaps(a: readonly [number, number], b: readonly [number, number]): boolean {
  return sharedOverlaps({ lo: a[0], hi: a[1] }, { lo: b[0], hi: b[1] });
}
