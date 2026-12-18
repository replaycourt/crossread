// Collision clock (SPEC §2.2): per site, our first contacts (●, blue, above the line) against their opening kills
// (✕, orange, below) on a 0:00–1:40+ axis, with counts and medians per row. Shape and colour both carry the team.
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { fmtClock } from '../../ui/format.ts';
import type { ClockRow } from './model.ts';
import './collision-clock.css';

export interface CollisionClockProps {
  rows: ClockRow[];
  /** Highlighted row (the collision region). */
  hot?: string | undefined;
  ourLabel: string;
  theirLabel: string;
  onRow?: (region: string) => void;
  /** Fixed width (print); default: the container width. */
  width?: number;
  /** "Scout yourself": the dots are the opponent's (orange) and the crosses Cloud9's (blue). */
  swap?: boolean;
}

const AXIS: [number, string][] = [[0, '0:00'], [20, '0:20'], [40, '0:40'], [60, '1:00'], [80, '1:20'], [100, '1:40+']];

export function CollisionClock({ rows, hot, ourLabel, theirLabel, onRow, width, swap }: CollisionClockProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const [measured, setW] = useState(560);
  useLayoutEffect(() => {
    if (width) return;
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [width]);
  const w = width ?? measured;
  const compact = w < 470;
  const X0 = compact ? 104 : 128;
  const X1 = w - 14;
  const rowH = compact ? 42 : 46;
  const top = 6;
  const tx = (t: number) => X0 + (Math.max(0, Math.min(100, t)) / 100) * (X1 - X0);
  const H = top + rows.length * rowH + 18;
  const med = (t: number | undefined) => (t === undefined ? '–' : fmtClock(t));
  return (
    <div ref={wrap} class={['cclock', compact ? 'compact' : '', swap ? 'swap' : ''].filter(Boolean).join(' ')}>
      <svg width={w} height={H} role="img" aria-label={`Collision clock: ${rows.map((r) => `${r.region}: ${ourLabel} ${r.ours.length} (median ${med(r.ourMed)}), ${theirLabel} ${r.theirs.length} (median ${med(r.theirMed)})`).join('; ')}`}>
        {AXIS.map(([t, s]) => (
          <g key={s}>
            <line x1={tx(t)} y1={top} x2={tx(t)} y2={top + rows.length * rowH - 6} class="cc-grid" />
            <text x={tx(t)} y={H - 2} class="cc-axis" text-anchor={t === 0 ? 'start' : t === 100 ? 'end' : 'middle'}>{s}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const y0 = top + i * rowH;
          const mid = y0 + rowH / 2 + 2;
          const on = hot === r.region;
          return (
            <g key={r.region} class={`cc-row${on ? ' hot' : ''}`} onClick={on ? () => onRow?.(r.region) : undefined}>
              {on && <rect x={X0 - 8} y={y0 + 2} width={X1 - X0 + 16} height={rowH - 4} rx="7" class="cc-hot" />}
              <text x="0" y={mid - (compact ? 10 : 12)} class="cc-site">{r.region === 'Mid' ? 'Mid' : `${r.region} site`}</text>
              <text x="0" y={mid + (compact ? 3 : 4)} class="cc-us">{r.ours.length ? `${ourLabel} ${r.ours.length} · med ${med(r.ourMed)}` : `${ourLabel} –`}</text>
              <text x="0" y={mid + (compact ? 15 : 17)} class="cc-them">{r.theirs.length ? `${theirLabel} ${r.theirs.length} · med ${med(r.theirMed)}` : `${theirLabel} –`}</text>
              <line x1={X0} y1={mid} x2={X1} y2={mid} class="cc-axisline" />
              {r.ourMed !== undefined && <line x1={tx(r.ourMed)} y1={mid - 20} x2={tx(r.ourMed)} y2={mid - 1} class="cc-med us" />}
              {r.theirMed !== undefined && <line x1={tx(r.theirMed)} y1={mid + 1} x2={tx(r.theirMed)} y2={mid + 20} class="cc-med them" />}
              {r.ours.map((c, k) => (
                <circle key={`o${k}`} cx={tx(c.t)} cy={mid - 7 - (k % 2) * 7} r="4.2" class="cc-dot" />
              ))}
              {r.theirs.map((d, k) => {
                const x = tx(d.t);
                const y = mid + 7 + (k % 2) * 7;
                return <path key={`t${k}`} d={`M${x - 3.5} ${y - 3.5}L${x + 3.5} ${y + 3.5}M${x + 3.5} ${y - 3.5}L${x - 3.5} ${y + 3.5}`} class="cc-x" />;
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
