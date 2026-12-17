// Shared statistics library (C-5): moved here unchanged from src/shared/backtest/dispersion.ts (agent C) so every screen and
// the backtest use one implementation. Owners switch their imports to src/shared/stats/ and delete their copies.
// Map-to-map variation (overdispersion). Rounds of one map are not independent: a team changes its plan per map,
// so a pattern's rate varies between maps more than coin flips would. The intra-class correlation ρ of the per-map
// counts measures that; the forecast for a new map then mixes the posterior of the long-run rate with the
// between-map spread (moment-matched Beta-Binomial).

/** Per-map training counts of one pattern: [k, n] per map. */
export type PerMap = readonly (readonly [number, number])[];

export interface Anova {
  /** Between- and within-map mean squares, the size-adjusted maps count n₀, maps m. */
  msb: number;
  msw: number;
  n0: number;
  m: number;
}

/** One-way ANOVA of binary outcomes grouped by map (Fleiss); undefined with fewer than 2 maps of data. */
export function anova(groups: PerMap): Anova | undefined {
  const g = groups.filter(([, n]) => n > 0);
  const m = g.length;
  const N = g.reduce((s, [, n]) => s + n, 0);
  if (m < 2 || N <= m) return undefined;
  const pBar = g.reduce((s, [k]) => s + k, 0) / N;
  let ssb = 0;
  let ssw = 0;
  let sumN2 = 0;
  for (const [k, n] of g) {
    const p = k / n;
    ssb += n * (p - pBar) ** 2;
    ssw += n * p * (1 - p);
    sumN2 += n * n;
  }
  return { msb: ssb / (m - 1), msw: ssw / (N - m), n0: (N - sumN2 / N) / (m - 1), m };
}

/** ANOVA estimate of ρ for one pattern, clamped to [0, maxRho]. */
export function icc(groups: PerMap, maxRho = 0.5): number {
  const a = anova(groups);
  if (!a) return 0;
  const den = a.msb + (a.n0 - 1) * a.msw;
  if (!(den > 0)) return 0;
  return Math.min(maxRho, Math.max(0, (a.msb - a.msw) / den));
}

/** ρ pooled over several patterns (sums of the ANOVA terms), clamped to [0, maxRho]. */
export function pooledIcc(all: readonly PerMap[], maxRho = 0.5): number {
  let num = 0;
  let den = 0;
  for (const groups of all) {
    const a = anova(groups);
    if (!a) continue;
    num += a.msb - a.msw;
    den += a.msb + (a.n0 - 1) * a.msw;
  }
  return den > 0 ? Math.min(maxRho, Math.max(0, num / den)) : 0;
}

/**
 * Beta parameters of the rate on a new map: mean (k + ½)/(n + 1), variance = Jeffreys posterior variance + between-map
 * variance ρ·m(1 − m). ρ = 0 gives back the Jeffreys posterior Beta(k + ½, n − k + ½).
 */
export function newMapBeta(k: number, n: number, rho: number): { a: number; b: number } {
  const a0 = k + 0.5;
  const b0 = n - k + 0.5;
  if (!(rho > 0)) return { a: a0, b: b0 };
  const mean = a0 / (a0 + b0);
  const v = mean * (1 - mean);
  const varPost = v / (a0 + b0 + 1);
  const conc = v / (varPost + rho * v) - 1;
  return { a: mean * conc, b: (1 - mean) * conc };
}
