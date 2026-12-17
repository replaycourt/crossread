// Bars with intervals (Counters outcome bars, Read breakdowns) and the 0–N band scale of the Backtest forecast table.
// SVG so they print as vectors; hatched fill when thin (SPEC §2.7).
import type { ComponentChildren } from 'preact';
import { evidenceLevel } from './evidence.ts';
import { ciText, fmtInt, wilson } from './format.ts';
import { HATCH_ID } from './Hatch.tsx';
import { NN } from './Stats.tsx';
import { ThinTag } from './Tag.tsx';

export type Tone = 'c9' | 'opp' | 'neutral';

const FILL: Record<Tone, string> = { c9: 'var(--c9)', opp: 'var(--opp)', neutral: 'var(--ink-3)' };
const WHISKER: Record<Tone, string> = { c9: '#9cc6f5', opp: '#f5b496', neutral: 'var(--ink-2)' };

export interface IntervalBarProps {
  n: number;
  N: number;
  /** Interval as proportions; default 95 % Wilson. */
  ci?: readonly [number, number];
  tone?: Tone;
  thin?: boolean;
  /** Bar height in px (default 10). */
  height?: number;
}

/** A proportion bar with its interval drawn as a light line across the bar (mockup counters bars). */
export function IntervalBar({ n, N, ci, tone = 'neutral', thin, height = 10 }: IntervalBarProps) {
  const p = N > 0 ? n / N : 0;
  const [lo, hi] = ci ?? wilson(n, N);
  const pc = (v: number) => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(2)}%`;
  const h = height;
  const label = `${fmtInt(n)} of ${fmtInt(N)}, ${ciText(lo, hi)}`;
  return (
    <svg class="ibar" width="100%" height={h + 4} role="img" aria-label={label} preserveAspectRatio="none">
      <title>{label}</title>
      <rect x="0" y="2" width="100%" height={h} rx="3" fill="var(--bar-track, #1b2836)" />
      <rect x="0" y="2" width={pc(p)} height={h} rx="3" fill={FILL[tone]} opacity={thin ? 0.55 : 1} />
      {thin && <rect x="0" y="2" width={pc(p)} height={h} rx="3" fill={`url(#${HATCH_ID})`} />}
      <rect x={pc(lo)} y={2 + h / 2 - 1.25} width={pc(hi - lo)} height="2.5" rx="1.25" fill={WHISKER[tone]} opacity=".9" />
    </svg>
  );
}

export interface BarRowProps extends IntervalBarProps {
  label: ComponentChildren;
  /** Maps behind N: a thin sample gets the hatch and a "thin: k maps" tag. */
  maps?: number;
}

/** Label · bar · n/N (mockup "They win A duel → they win ▬▬▬ 15/25"). */
export function BarRow(p: BarRowProps) {
  const ci = p.ci ?? wilson(p.n, p.N);
  const thin = p.thin ?? evidenceLevel({ n: p.n, N: p.N, maps: p.maps, lo: ci[0] }) !== 'ranked';
  return (
    <div class={['bar-row', thin ? 'is-thin' : ''].filter(Boolean).join(' ')}>
      <div class="bar-label">{p.label}{thin && p.maps !== undefined && <> <ThinTag maps={p.maps} /></>}</div>
      <IntervalBar n={p.n} N={p.N} ci={ci} tone={p.tone} thin={thin} height={p.height} />
      <NN n={p.n} N={p.N} class="bar-nn" />
    </div>
  );
}

export interface BandScaleProps {
  /** Target rounds (axis 0 … N). */
  N: number;
  /** Predictive band (counts, inclusive). */
  lo: number;
  hi: number;
  /** Expected count. */
  expected: number;
  /** What happened (count); omit before the target is scored. */
  actual?: number;
  /** Width in px of the drawing (it scales to 100 % of its box). */
  width?: number;
}

/** Backtest row: 0–N axis with ticks, the 80 % band, the expected tick and the actual dot (mockup backtest). */
export function BandScale({ N, lo, hi, expected, actual, width = 480 }: BandScaleProps) {
  const padL = 8;
  const padR = 26;
  const w = width - padL - padR;
  const x = (v: number) => padL + (N > 0 ? (v / N) * w : 0);
  const outside = actual !== undefined && (actual < lo || actual > hi);
  const label = `band ${lo}–${hi} of ${N}, expected ${expected.toFixed(1)}${actual !== undefined ? `, actual ${actual}` : ''}`;
  return (
    <svg class="band-scale" viewBox={`0 0 ${width} 24`} width="100%" height="24" role="img" aria-label={label}>
      <title>{label}</title>
      <line x1={x(0)} x2={x(N)} y1="12" y2="12" stroke="var(--line-2)" stroke-width="1" />
      {Array.from({ length: N + 1 }, (_, i) => (
        <line key={i} x1={x(i)} x2={x(i)} y1="9" y2="15" stroke="var(--ink-5)" stroke-width="1" />
      ))}
      <rect x={x(lo) - 4} y="6.5" width={Math.max(8, x(hi) - x(lo) + 8)} height="11" rx="5.5" fill="rgba(217,89,38,.22)" stroke="rgba(217,89,38,.75)" stroke-width="1.2" />
      <line x1={x(expected)} x2={x(expected)} y1="4" y2="20" stroke="var(--opp)" stroke-width="2" />
      {actual !== undefined && (
        <>
          <circle cx={x(actual)} cy="12" r="6.5" fill="var(--c9)" stroke="#dbe9fb" stroke-width="1.5" />
          <text x={x(actual) + 10} y="16" font-size="12" font-weight="600" fill={outside ? 'var(--opp-ink-2)' : 'var(--c9-ink)'}>{actual}</text>
        </>
      )}
    </svg>
  );
}
