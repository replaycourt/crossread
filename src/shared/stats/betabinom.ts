// Shared statistics library (C-5): moved here unchanged from src/shared/backtest/betabinom.ts (agent C) so every screen and
// the backtest use one implementation. Owners switch their imports to src/shared/stats/ and delete their copies.
// Beta-Binomial predictive distribution (SPEC §7.2). For a pattern seen in k of n training rounds the Jeffreys
// posterior of its rate is Beta(k + ½, n − k + ½); the count in N new rounds then follows
// Beta-Binomial(N, k + ½, n − k + ½). Bands are central quantile intervals of that discrete distribution.
//
// Lives here until agent A adopts it into src/shared/stats/ (proposals/C.md); pure, no dependencies.

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
] as const;

/** ln Γ(x) for x > 0 (Lanczos, g = 7; relative error < 1e-13 on the range used here). */
export function lnGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  const z = x - 1;
  let a: number = LANCZOS[0];
  const t = z + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i]! / (z + i);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

/** ln B(a, b). */
export function lnBeta(a: number, b: number): number {
  return lnGamma(a) + lnGamma(b) - lnGamma(a + b);
}

/** Probability mass of Beta-Binomial(N, a, b) at x = 0..N (sums to 1). */
export function betaBinomialPmf(N: number, a: number, b: number): number[] {
  if (!(N >= 0) || !Number.isInteger(N)) throw new RangeError(`N must be a non-negative integer, got ${N}`);
  if (!(a > 0) || !(b > 0)) throw new RangeError(`a and b must be positive, got ${a}, ${b}`);
  const pmf = new Array<number>(N + 1);
  // pmf(0) = B(a, N + b) / B(a, b); pmf(x + 1) = pmf(x) · (N − x)/(x + 1) · (x + a)/(N − x − 1 + b).
  pmf[0] = Math.exp(lnBeta(a, N + b) - lnBeta(a, b));
  for (let x = 0; x < N; x++) pmf[x + 1] = pmf[x]! * ((N - x) / (x + 1)) * ((x + a) / (N - x - 1 + b));
  let sum = 0;
  for (const p of pmf) sum += p;
  for (let x = 0; x <= N; x++) pmf[x] = pmf[x]! / sum;
  return pmf;
}

/** Cumulative distribution F(x) = P(X ≤ x) for x = 0..N. */
export function cumulative(pmf: readonly number[]): number[] {
  const cdf = new Array<number>(pmf.length);
  let acc = 0;
  for (let x = 0; x < pmf.length; x++) {
    acc += pmf[x]!;
    cdf[x] = Math.min(1, acc);
  }
  return cdf;
}

/** Smallest x with F(x) ≥ q (q in [0, 1]). */
export function quantile(cdf: readonly number[], q: number): number {
  for (let x = 0; x < cdf.length; x++) if (cdf[x]! >= q - 1e-12) return x;
  return cdf.length - 1;
}

/** Jeffreys posterior parameters for k of n. */
export function jeffreys(k: number, n: number): { a: number; b: number } {
  if (!(n >= 0) || k < 0 || k > n) throw new RangeError(`need 0 ≤ k ≤ n, got ${k}/${n}`);
  return { a: k + 0.5, b: n - k + 0.5 };
}

export interface Predictive {
  N: number;
  a: number;
  b: number;
  pmf: number[];
  cdf: number[];
  /** Mean count, N·a/(a + b) (= N·(k + ½)/(n + 1) for the Jeffreys posterior). */
  expected: number;
}

export function predictive(N: number, a: number, b: number): Predictive {
  const pmf = betaBinomialPmf(N, a, b);
  return { N, a, b, pmf, cdf: cumulative(pmf), expected: (N * a) / (a + b) };
}

export interface Band {
  lo: number;
  hi: number;
  level: number;
  /** Probability the predictive puts inside [lo, hi]. */
  mass: number;
}

/**
 * How a central band of a discrete count is cut:
 * - 'nearest' (default, the bands on screen): the counts whose mid cumulative probability (F(x − 1) + F(x))/2 lies in
 *   the central level range [(1 − L)/2, (1 + L)/2]. Quantiles rounded to the nearest count, so over many forecasts
 *   the bands carry about L of the probability. Always contains the median count for L ≥ 0.5.
 * - 'cover': lo = quantile((1 − L)/2), hi = quantile((1 + L)/2); holds at least L (often far more for small N).
 */
export type BandRule = 'nearest' | 'cover';

export function centralBand(pred: Predictive, level: number, rule: BandRule = 'nearest'): Band {
  if (!(level > 0 && level < 1)) throw new RangeError(`level must be in (0, 1), got ${level}`);
  const qa = (1 - level) / 2;
  const qb = (1 + level) / 2;
  let lo: number;
  let hi: number;
  if (rule === 'cover') {
    lo = quantile(pred.cdf, qa);
    hi = quantile(pred.cdf, qb);
  } else {
    const mid = (x: number) => ((x > 0 ? pred.cdf[x - 1]! : 0) + pred.cdf[x]!) / 2;
    const median = quantile(pred.cdf, 0.5);
    lo = median;
    hi = median;
    while (lo > 0 && mid(lo - 1) >= qa) lo--;
    while (hi < pred.N && mid(hi + 1) <= qb) hi++;
  }
  const mass = pred.cdf[hi]! - (lo > 0 ? pred.cdf[lo - 1]! : 0);
  return { lo, hi, level, mass };
}

/** Tail probability of an observed count on its side of the distribution: P(X ≥ x) above the mean, else P(X ≤ x). */
export function tailProbability(pred: Predictive, x: number): number {
  const below = pred.cdf[x] ?? 1;
  const above = 1 - (x > 0 ? pred.cdf[x - 1]! : 0);
  return x >= pred.expected ? above : below;
}

/**
 * Randomised PIT interval of an observed count: the predictive puts it in [F(x − 1), F(x)]. A calibrated forecaster
 * spreads these uniformly over [0, 1]; used for the coverage curve of the calibration figure (SPEC §7.3).
 */
export function pitInterval(pred: Predictive, x: number): [number, number] {
  return [x > 0 ? pred.cdf[x - 1]! : 0, pred.cdf[x]!];
}

/**
 * Share of the observation's PIT interval that falls inside the central level-L range of [0, 1]. Its mean over many
 * forecasts equals L for a calibrated forecaster, whatever the discreteness of the counts.
 */
export function pitCoverage(pit: readonly [number, number], level: number): number {
  const [lo, hi] = pit;
  const a = (1 - level) / 2;
  const b = (1 + level) / 2;
  if (hi - lo <= 1e-15) return lo >= a && lo <= b ? 1 : 0;
  return Math.max(0, Math.min(hi, b) - Math.max(lo, a)) / (hi - lo);
}

/** Binomial(N, p) pmf (the league-baseline forecaster of the calibration log score). */
export function binomialPmf(N: number, p: number): number[] {
  const q = Math.min(1 - 1e-9, Math.max(1e-9, p));
  const pmf = new Array<number>(N + 1);
  pmf[0] = Math.exp(N * Math.log(1 - q));
  for (let x = 0; x < N; x++) pmf[x + 1] = pmf[x]! * ((N - x) / (x + 1)) * (q / (1 - q));
  return pmf;
}
