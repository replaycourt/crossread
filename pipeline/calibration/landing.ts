// Landing calibration (SPEC §6.2–6.3, DATA §10). A thrown or bolt ability lands at
//   cast position + heading × d(pitch),
// d = median along-heading distance from the cast to the damaged victims in the ability's 5° pitch bucket (fallback:
// the ability's overall median). Victims stand up to an effect radius from the true landing point, so the measured
// errors are an upper bound. Errors are held out by series (series-grouped k-fold); the "at the caster" baseline is
// the distance from the cast point to the victim. Separate models per sampling rate (5 Hz GC/Masters, 1 Hz VCT 2025).
import type { CalibrationPair } from '../round/model.ts';

export interface PairRecord extends CalibrationPair {
  series: string;
  hz: 1 | 5;
}

export const PITCH_BUCKET_DEG = 5;
export const MIN_BUCKET_PAIRS = 5;
export const MIN_PAIRS = 30;
export const MIN_SERIES = 5;
export const FOLDS = 10;

export interface BucketModel {
  /** Overall median along-heading distance, cm. */
  overall: number;
  /** Pitch bucket index (floor(pitch / 5°)) → median along-heading distance, cm. */
  buckets: Record<string, number>;
}

export interface AbilityCalibration {
  ability: string;
  hz: 1 | 5;
  pairs: number;
  series: number;
  /** Held-out error quantiles, cm. */
  p50: number;
  p80: number;
  /** Median distance from the cast point to the victim, cm ("at the caster"). */
  baselineP50: number;
  /** Enough pairs and series, and better than the baseline. */
  calibrated: boolean;
  /** Trained on all pairs (used by the estimator). */
  model: BucketModel;
}

function unit2(vx: number, vy: number): { ux: number; uy: number } | undefined {
  const n = Math.hypot(vx, vy);
  return n < 1e-6 ? undefined : { ux: vx / n, uy: vy / n };
}

export function pitchDeg(vz: number): number {
  return (Math.asin(Math.max(-1, Math.min(1, vz))) * 180) / Math.PI;
}

export function headingDeg(vx: number, vy: number): number {
  return (Math.atan2(vy, vx) * 180) / Math.PI;
}

export function bucketOf(vz: number): number {
  return Math.floor(pitchDeg(vz) / PITCH_BUCKET_DEG);
}

/** Distance from the cast to the victim projected on the heading, cm (negative = behind the caster). */
export function alongHeading(p: CalibrationPair): number | undefined {
  const u = unit2(p.vx, p.vy);
  return u ? (p.tx - p.cx) * u.ux + (p.ty - p.cy) * u.uy : undefined;
}

export function median(sorted: readonly number[]): number {
  if (sorted.length === 0) return Number.NaN;
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return Number.NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export function trainBuckets(pairs: readonly CalibrationPair[]): BucketModel {
  const all: number[] = [];
  const byBucket = new Map<number, number[]>();
  for (const p of pairs) {
    const d = alongHeading(p);
    if (d === undefined) continue;
    all.push(d);
    const b = bucketOf(p.vz);
    const list = byBucket.get(b);
    if (list) list.push(d);
    else byBucket.set(b, [d]);
  }
  all.sort((a, b) => a - b);
  const buckets: Record<string, number> = {};
  for (const [b, list] of byBucket) {
    if (list.length < MIN_BUCKET_PAIRS) continue;
    list.sort((x, y) => x - y);
    buckets[String(b)] = Math.round(median(list));
  }
  return { overall: Math.round(median(all)), buckets };
}

/** Estimated landing point of a cast (cm), or undefined without a usable aim. */
export function estimateLanding(model: BucketModel, cx: number, cy: number, vx: number, vy: number, vz: number): { x: number; y: number } | undefined {
  const u = unit2(vx, vy);
  if (!u || !Number.isFinite(model.overall)) return undefined;
  const d = model.buckets[String(bucketOf(vz))] ?? model.overall;
  return { x: cx + u.ux * d, y: cy + u.uy * d };
}

function foldOf(series: string, folds: number): number {
  let h = 2166136261;
  for (let i = 0; i < series.length; i++) h = Math.imul(h ^ series.charCodeAt(i), 16777619);
  return (h >>> 0) % folds;
}

/** Held-out errors and baseline for one ability and rate. */
export function calibrateAbility(ability: string, hz: 1 | 5, pairs: readonly PairRecord[]): AbilityCalibration {
  const series = new Set(pairs.map((p) => p.series));
  const folds = Math.min(FOLDS, series.size);
  const errors: number[] = [];
  const baseline: number[] = [];
  for (let k = 0; k < folds; k++) {
    const train = pairs.filter((p) => foldOf(p.series, folds) !== k);
    const test = pairs.filter((p) => foldOf(p.series, folds) === k);
    if (train.length === 0 || test.length === 0) continue;
    const model = trainBuckets(train);
    for (const p of test) {
      const e = estimateLanding(model, p.cx, p.cy, p.vx, p.vy, p.vz);
      if (!e) continue;
      errors.push(Math.hypot(p.tx - e.x, p.ty - e.y));
      baseline.push(Math.hypot(p.tx - p.cx, p.ty - p.cy));
    }
  }
  errors.sort((a, b) => a - b);
  baseline.sort((a, b) => a - b);
  const p50 = Math.round(quantile(errors, 0.5));
  const p80 = Math.round(quantile(errors, 0.8));
  const baselineP50 = Math.round(quantile(baseline, 0.5));
  return {
    ability, hz, pairs: pairs.length, series: series.size, p50, p80, baselineP50,
    calibrated: pairs.length >= MIN_PAIRS && series.size >= MIN_SERIES && errors.length > 0 && p50 < baselineP50,
    model: trainBuckets(pairs),
  };
}

/** Calibrations for every ability and rate present in the pairs, largest first. */
export function calibrateAll(pairs: readonly PairRecord[]): AbilityCalibration[] {
  const groups = new Map<string, PairRecord[]>();
  for (const p of pairs) {
    const key = `${p.ability}|${p.hz}`;
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  }
  const out: AbilityCalibration[] = [];
  for (const [key, list] of groups) {
    const [ability, hz] = key.split('|');
    out.push(calibrateAbility(ability!, Number(hz) as 1 | 5, list));
  }
  return out.sort((a, b) => b.pairs - a.pairs);
}
