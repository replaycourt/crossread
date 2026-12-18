// Formatting for every number, time and date on screen and in the brief, so all views write them the same way.
// Pure functions (no DOM); tested in format.test.ts.
import type { MapId, Side } from '../../shared/contract/index.ts';
import { Z95, wilson as sharedWilson } from '../../shared/stats/wilson.ts';

/** Display name of a map id ("haven" → "Haven"). */
export function mapName(map: MapId | string): string {
  return map ? map[0]!.toUpperCase() + map.slice(1) : '';
}

/** "attack" / "defense" (US spelling, as the game writes it). */
export function sideWord(side: Side): 'attack' | 'defense' {
  return side === 'atk' ? 'attack' : 'defense';
}

export function otherSide(side: Side): Side {
  return side === 'atk' ? 'def' : 'atk';
}

/**
 * Round time (seconds since the barrier drop) as the in-game clock reads it from the round start:
 * 28 → "0:28", 74.6 → "1:14", negative → "buy" (buy phase). `buyLabel` overrides the buy-phase word.
 */
export function fmtClock(t: number, buyLabel = 'buy'): string {
  if (!Number.isFinite(t)) return '–';
  if (t < 0) return buyLabel;
  const s = Math.floor(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Round time with the buy phase as negative time: "0:28", "−0:12" (12 s before the barriers drop). */
export function fmtRoundTime(t: number): string {
  return t < 0 ? `−${fmtClock(-t)}` : fmtClock(t);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** ISO date → "20 Jul 2026" (UTC, the data's time zone). `year: false` → "20 Jul". */
export function fmtDate(iso: string, opts: { year?: boolean } = {}): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  const base = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return opts.year === false ? base : `${base} ${d.getUTCFullYear()}`;
}

/** ISO date → "07/20" (receipts tables, compact). */
export function fmtDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** Proportion → "63%" (rounded, no decimals; "<1%" / ">99%" at the ends of open intervals). */
export function pct(p: number): string {
  if (!Number.isFinite(p)) return '–';
  const v = Math.round(p * 100);
  if (v === 0 && p > 0) return '<1%';
  if (v === 100 && p < 1) return '>99%';
  return `${v}%`;
}

/** Interval → "95% CI 53–72%" (or "80% band …" with a custom label). */
export function ciText(lo: number, hi: number, label = '95% CI'): string {
  return `${label} ${pct(lo).replace('%', '')}–${pct(hi)}`;
}

/** Thousands with a thin separator: 1490 → "1,490". */
export function fmtInt(n: number): string {
  return Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '–';
}

/** Text alternative of an interval bar; a thin sample says so, since the hatch is visual only (WCAG 1.4.1). */
export function intervalLabel(n: number, N: number, lo: number, hi: number, thin = false): string {
  return `${fmtInt(n)} of ${fmtInt(N)}, ${ciText(lo, hi)}${thin ? ', thin sample' : ''}`;
}

/** Backtest status of a count against its band, in the screen's words (SPEC §7.2): inside = held. */
export function bandStatus(lo: number, hi: number, actual: number): 'held' | 'more' | 'less' {
  return actual < lo ? 'less' : actual > hi ? 'more' : 'held';
}

/** Text alternative of a band scale; the status is also carried by colour on screen, so it is spelled out. */
export function bandLabel(N: number, lo: number, hi: number, expected: number, actual?: number): string {
  const result = actual !== undefined ? `, actual ${actual} (${bandStatus(lo, hi, actual)})` : '';
  return `band ${lo}–${hi} of ${N}, expected ${expected.toFixed(1)}${result}`;
}

/** "1 round", "12 rounds". */
export function plural(n: number, word: string, many = `${word}s`): string {
  return `${fmtInt(n)} ${n === 1 ? word : many}`;
}

/** Metres from world centimetres, one decimal under 20 m: 1073 → "10.7 m", 2440 → "24 m". */
export function fmtMetres(cm: number): string {
  const m = cm / 100;
  return `${m < 20 ? m.toFixed(1) : Math.round(m)} m`;
}

/**
 * 95 % Wilson score interval for n of N as a [lo, hi] tuple (the UI's shape); the math is src/shared/stats/wilson.ts.
 * n is clamped into [0, N] so a rendering never throws; N = 0 gives [0, 1].
 */
export function wilson(n: number, N: number, z = Z95): [number, number] {
  if (!(N > 0)) return [0, 1];
  const i = sharedWilson(Math.max(0, Math.min(n, N)), N, z);
  return [i.lo, i.hi];
}

/** Patch strings ("12.02", "13.05") compare by major, then minor. */
export function comparePatch(a: string, b: string): number {
  const [am = 0, an = 0] = a.split('.').map(Number);
  const [bm = 0, bn = 0] = b.split('.').map(Number);
  return am - bm || an - bn;
}

/** "12.02–12.11" for a set of patches, "12.11" for one, "–" for none. */
export function patchRange(patches: Iterable<string>): string {
  const list = [...new Set(patches)].sort(comparePatch);
  if (list.length === 0) return '–';
  return list.length === 1 ? list[0]! : `${list[0]}–${list.at(-1)}`;
}
