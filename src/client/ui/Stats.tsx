// Numbers with their sample (SPEC §5: every proportion shows n/N and a 95 % interval): n/N, interval text, stat tiles.
import type { ComponentChildren } from 'preact';
import { evidenceLevel, type EvidenceLevel } from './evidence.ts';
import { ciText, fmtInt, wilson } from './format.ts';
import { Tag, ThinTag } from './Tag.tsx';
import { Tip } from './Tooltip.tsx';

/** "31/32" with the denominator small and muted (mockup .nn). `of` writes "31 of 32" instead. */
export function NN({ n, N, of, class: cls }: { n: number; N: number; of?: boolean; class?: string }) {
  return (
    <span class={['nn', 'num', cls ?? ''].filter(Boolean).join(' ')} aria-label={`${n} of ${N}`}>
      <b>{fmtInt(n)}</b>
      {of ? <span class="nn-of"> of </span> : <small>/</small>}
      <small>{fmtInt(N)}</small>
    </span>
  );
}

/** "95% CI 53–72%"; computes the Wilson interval when none is given. */
export function Ci({ n, N, ci, label }: { n: number; N: number; ci?: readonly [number, number]; label?: string }) {
  const [lo, hi] = ci ?? wilson(n, N);
  return <span class="ci">{ciText(lo, hi, label)}</span>;
}

export interface StatTileProps {
  n: number;
  N: number;
  /** What n counts ("first kills on defense"). */
  label: ComponentChildren;
  /** Interval to show; default the 95 % Wilson interval. `false` hides the CI line (use `sub` instead). */
  ci?: readonly [number, number] | false;
  /** Replaces the CI line ("A 7/25 · B 7/14 · C 9/29"). */
  sub?: ComponentChildren;
  /** Maps behind N (for the thin rule and the hover). */
  maps?: number;
  /** Opponents behind N (hover). */
  opponents?: number;
  /** Override the automatic level (SPEC §5.1). */
  level?: EvidenceLevel;
  /** Value colour: neutral ink (default), opponent orange or Cloud9 blue. */
  tone?: 'neutral' | 'opp' | 'c9';
  /** Extra hover text. */
  hint?: ComponentChildren;
  /** A last line under the interval (the league rate). */
  foot?: ComponentChildren;
  /** A small mark in the top-right corner (the backtest verdict). */
  corner?: ComponentChildren;
}

/** KPI tile of The Read (mockup .tile): big n/N, label, interval; hatched with a "thin" tag when thin. */
export function StatTile(p: StatTileProps) {
  const ci = p.ci === false ? null : (p.ci ?? wilson(p.n, p.N));
  const level = p.level ?? evidenceLevel({ n: p.n, N: p.N, maps: p.maps, lo: ci?.[0] });
  const behind = [p.maps !== undefined ? `${p.maps} maps` : '', p.opponents !== undefined ? `${p.opponents} opponents` : ''].filter(Boolean).join(' · ');
  const tip = (
    <div class="tip-body">
      <div class="tip-title"><NN n={p.n} N={p.N} of /> {p.label}</div>
      {ci && <div>{ciText(ci[0], ci[1])} (Wilson)</div>}
      {behind && <div class="muted">from {behind}</div>}
      {p.hint && <div class="muted">{p.hint}</div>}
    </div>
  );
  return (
    <Tip content={tip}>
      <div class={['tile', `tile-${level}`, p.tone && p.tone !== 'neutral' ? `tone-${p.tone}` : ''].filter(Boolean).join(' ')} tabIndex={0}>
        <div class="tile-v num">
          {level === 'hidden' ? <span class="dim">–</span> : <>{fmtInt(p.n)}<small>/{fmtInt(p.N)}</small></>}
        </div>
        <div class="tile-l">{p.label}</div>
        <div class="tile-s">
          {level === 'hidden' ? 'fewer than 3 rounds' : p.sub ?? (ci ? ciText(ci[0], ci[1]) : null)}
          {level === 'thin' && <> <ThinTag maps={p.maps} /></>}
        </div>
        {p.foot && <div class="tile-f">{p.foot}</div>}
        {p.corner && <div class="tile-corner">{p.corner}</div>}
      </div>
    </Tip>
  );
}

/** Two n/N numbers top right of a call ("27/43 · 56/100"), with an optional "lead, not proof" tag. */
export function NNPair({ a, b, lead }: { a: [number, number]; b: [number, number]; lead?: boolean }) {
  return (
    <span class="nn-pair">
      <NN n={a[0]} N={a[1]} /> <span class="sep">·</span> <NN n={b[0]} N={b[1]} />
      {lead && <> <Tag kind="lead" /></>}
    </span>
  );
}
