// Resampling and rank statistics for the self-scout readability (SPEC §5 M16, §7.6): a seeded PRNG (results must be
// the same on every build), a cluster bootstrap (rounds of one map are not independent, so whole maps are resampled,
// SPEC §7.2) and Spearman's rank correlation for the corpus stability check.

/** Small deterministic PRNG (mulberry32): the same seed gives the same sequence on every machine. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 32-bit FNV-1a hash of a string: a stable bootstrap seed per team, map and side. */
export function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Empirical quantile of sorted values (linear interpolation between order statistics). */
function sortedQuantile(sorted: readonly number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export interface BootstrapOptions {
  resamples?: number;
  /** Central level of the percentile interval (default 0.95). */
  level?: number;
  seed?: number;
}

/**
 * Percentile interval of a ratio statistic Σ num / Σ den under the cluster bootstrap: each resample draws as many
 * clusters (maps) as there are, with replacement, and sums their numerators and denominators. Resamples whose
 * denominator is 0 are skipped. Returns null without clusters or when the statistic is undefined.
 */
export function clusterRatioInterval(
  clusters: readonly { num: number; den: number }[], opts: BootstrapOptions = {},
): [number, number] | null {
  const n = clusters.length;
  if (n === 0) return null;
  const B = opts.resamples ?? 2000;
  const level = opts.level ?? 0.95;
  const rand = mulberry32(opts.seed ?? 1);
  const stats: number[] = [];
  for (let b = 0; b < B; b++) {
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i++) {
      const c = clusters[Math.floor(rand() * n)]!;
      num += c.num;
      den += c.den;
    }
    if (den > 0) stats.push(num / den);
  }
  if (stats.length === 0) return null;
  stats.sort((a, b) => a - b);
  const tail = (1 - level) / 2;
  return [sortedQuantile(stats, tail), sortedQuantile(stats, 1 - tail)];
}

/** Ranks 1..n with ties sharing their mean rank. */
export function ranks(values: readonly number[]): number[] {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(values.length);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++;
    for (let k = i; k <= j; k++) out[order[k]![1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return out;
}

/** Pearson correlation; NaN when either side has no spread or fewer than two pairs. */
export function pearson(x: readonly number[], y: readonly number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return Number.NaN;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i]!;
    my += y[i]!;
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i]! - mx) * (y[i]! - my);
    sxx += (x[i]! - mx) ** 2;
    syy += (y[i]! - my) ** 2;
  }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : Number.NaN;
}

/** Spearman's ρ: the Pearson correlation of the ranks (ties get mean ranks). */
export function spearman(x: readonly number[], y: readonly number[]): number {
  return pearson(ranks(x), ranks(y));
}

/**
 * Percentile interval of Spearman's ρ when the pairs (teams) are resampled with replacement. Resamples without
 * spread on either side are skipped; null when none is left.
 */
export function spearmanInterval(x: readonly number[], y: readonly number[], opts: BootstrapOptions = {}): [number, number] | null {
  const n = Math.min(x.length, y.length);
  if (n < 3) return null;
  const B = opts.resamples ?? 2000;
  const level = opts.level ?? 0.95;
  const rand = mulberry32(opts.seed ?? 1);
  const stats: number[] = [];
  const xs = new Array<number>(n);
  const ys = new Array<number>(n);
  for (let b = 0; b < B; b++) {
    for (let i = 0; i < n; i++) {
      const k = Math.floor(rand() * n);
      xs[i] = x[k]!;
      ys[i] = y[k]!;
    }
    const r = spearman(xs, ys);
    if (Number.isFinite(r)) stats.push(r);
  }
  if (stats.length === 0) return null;
  stats.sort((a, b) => a - b);
  const tail = (1 - level) / 2;
  return [sortedQuantile(stats, tail), sortedQuantile(stats, 1 - tail)];
}
