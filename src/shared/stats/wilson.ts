// Shared statistics library (C-5): moved here unchanged from src/shared/backtest/wilson.ts (agent C) so every screen and
// the backtest use one implementation. Owners switch their imports to src/shared/stats/ and delete their copies.
// 95 % Wilson score interval and the display thresholds of SPEC §5.1. Lives here until agent A adopts it into
// src/shared/stats/ (proposals/C.md).

export const Z95 = 1.959963984540054;

export interface Interval {
  lo: number;
  hi: number;
}

/** Wilson score interval for k successes in n trials (proportions in [0, 1]); n = 0 gives [0, 1]. */
export function wilson(k: number, n: number, z: number = Z95): Interval {
  if (n <= 0) return { lo: 0, hi: 1 };
  if (k < 0 || k > n) throw new RangeError(`need 0 ≤ k ≤ n, got ${k}/${n}`);
  const p = k / n;
  const z2 = z * z;
  const d = 1 + z2 / n;
  const c = p + z2 / (2 * n);
  const r = z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return { lo: Math.max(0, (c - r) / d), hi: Math.min(1, (c + r) / d) };
}

/** Do two intervals overlap? Comparisons whose intervals overlap carry "lead, not proof" (SPEC §5.1). */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.lo <= b.hi && b.lo <= a.hi;
}

/** SPEC §5.1 display thresholds. */
export const RANKED = { minN: 10, minMaps: 2, minLower: 0.2, minShown: 3 } as const;

export type Evidence = 'ranked' | 'thin' | 'hidden';

/**
 * Ranked (headline, numbered setup, call, forecast): N ≥ 10 rounds from ≥ 2 maps and Wilson lower bound ≥ 20 %.
 * Thin (hatched, never in a headline): 3 ≤ n and the ranked rule fails. Hidden: n < 3.
 */
export function evidence(k: number, n: number, maps: number): Evidence {
  if (k < RANKED.minShown) return 'hidden';
  if (n >= RANKED.minN && maps >= RANKED.minMaps && wilson(k, n).lo >= RANKED.minLower) return 'ranked';
  return 'thin';
}

/** The sample part of the ranked rule only (N ≥ 10 from ≥ 2 maps), for base-rate forecasts such as "they win". */
export function enoughSample(n: number, maps: number): boolean {
  return n >= RANKED.minN && maps >= RANKED.minMaps;
}
