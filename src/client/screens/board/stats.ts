// Order statistics the Board needs (collision medians, the collision box). Wilson and the evidence rule come from D's
// ui/format.ts and ui/evidence.ts until A's src/shared/stats/ exists (proposals/B.md, B-5).

/** Median (mean of the two middle values for even counts); undefined for an empty list. */
export function median(xs: readonly number[]): number | undefined {
  if (xs.length === 0) return undefined;
  const s = xs.toSorted((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1]! + s[m]!) / 2;
}

/** Quantile by linear interpolation (q in [0, 1]); undefined for an empty list. */
export function quantile(xs: readonly number[], q: number): number | undefined {
  if (xs.length === 0) return undefined;
  const s = xs.toSorted((a, b) => a - b);
  const pos = Math.min(1, Math.max(0, q)) * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}
