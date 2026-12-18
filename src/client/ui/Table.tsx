// Receipts tables (mockup .rc): date, opponent, round, what happened, result, ▶ round time. The first rows show,
// the rest open on demand and scroll; Cloud9's own rounds against this opponent are marked (SPEC §2.3).
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { fmtClock } from './format.ts';
import { Glyph } from './Glyph.tsx';

export interface Column<R> {
  key: string;
  label: ComponentChildren;
  align?: 'left' | 'right' | 'center';
  /** CSS width ("64px", "40%"). */
  width?: string;
  /** Cell content; default `String(row[key])`. */
  render?: (row: R, index: number) => ComponentChildren;
  /** Figures column (tabular display type). */
  num?: boolean;
}

export interface DataTableProps<R> {
  columns: readonly Column<R>[];
  rows: readonly R[];
  rowKey: (row: R, index: number) => string;
  /** Rows shown before "Show all" (default 5; 0 = all). */
  initial?: number;
  /** Mark a row (e.g. Cloud9's own rounds) with the blue edge and a screen-reader note. */
  mark?: (row: R) => boolean;
  markLabel?: string;
  /** Visible caption above the table (receipts heading). */
  caption?: ComponentChildren;
  /** Text when there are no rows. */
  empty?: ComponentChildren;
  /** Max height of the expanded body before it scrolls (px). */
  maxHeight?: number;
  /** Compact rows (brief, mini tables). */
  dense?: boolean;
  /**
   * Whole row clickable. For keyboard and screen-reader users the first cell's content becomes a real button (WCAG
   * 2.1.1), so the first column must not hold a control of its own.
   */
  onRowClick?: (row: R) => void;
}

/** Button that looks like the cell text it wraps; the focus ring comes from the global :focus-visible style. */
const ROW_BUTTON_STYLE = {
  font: 'inherit', color: 'inherit', background: 'none', border: 0, padding: 0, margin: 0, textAlign: 'inherit', cursor: 'pointer',
} as const;

export function DataTable<R>(p: DataTableProps<R>) {
  const [all, setAll] = useState(false);
  const initial = p.initial ?? 5;
  const shown = all || initial === 0 ? p.rows : p.rows.slice(0, initial);
  const more = p.rows.length - shown.length;
  return (
    <div class={['table-wrap', p.dense ? 'dense' : ''].filter(Boolean).join(' ')}>
      {p.caption && <div class="cap table-cap">{p.caption}</div>}
      <div class="table-scroll" style={all && p.maxHeight ? { maxHeight: `${p.maxHeight}px` } : undefined}>
        <table class="rc">
          <thead>
            <tr>
              {p.columns.map((c) => (
                <th key={c.key} scope="col" style={{ width: c.width, textAlign: c.align ?? (c.num ? 'right' : 'left') }}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.length === 0 && (
              <tr><td class="empty" colSpan={p.columns.length}>{p.empty ?? 'No rounds.'}</td></tr>
            )}
            {shown.map((row, i) => {
              const marked = p.mark?.(row) ?? false;
              return (
                <tr
                  key={p.rowKey(row, i)}
                  class={[marked ? 'marked' : '', p.onRowClick ? 'clickable' : ''].filter(Boolean).join(' ')}
                  onClick={p.onRowClick ? () => p.onRowClick!(row) : undefined}
                >
                  {p.columns.map((c, ci) => {
                    const body = <>
                      {ci === 0 && marked && <span class="sr-only">{p.markLabel ?? 'Your round'}: </span>}
                      {c.render ? c.render(row, i) : String((row as Record<string, unknown>)[c.key] ?? '')}
                    </>;
                    return (
                      <td key={c.key} class={c.num ? 'r num' : undefined} style={{ textAlign: c.align ?? (c.num ? 'right' : 'left') }}>
                        {/* Enter / Space click the button; the click bubbles to the row's handler (one call). */}
                        {ci === 0 && p.onRowClick ? <button type="button" class="row-open" style={ROW_BUTTON_STYLE}>{body}</button> : body}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(more > 0 || all) && p.rows.length > initial && initial > 0 && (
        <button type="button" class="table-more" onClick={() => setAll(!all)} aria-expanded={all}>
          {all ? 'Show first ' + initial : `Show all ${p.rows.length}`}
          <Glyph kind="chevron" size={12} class={all ? 'flip' : ''} />
        </button>
      )}
    </div>
  );
}

/** Result badge (mockup .res): "ATK WIN", "WON", "LOST". `us` decides the colour (blue for our win). */
export function Result({ good, children }: { good: boolean; children: ComponentChildren }) {
  return <span class={`res ${good ? 'w' : 'l'}`}>{children}</span>;
}

/**
 * "▶ 0:28": the round time to jump to in the VOD (no video links in the data, DATA §12). With `onClick` it is a button
 * (the round replay opens there); `label` is its accessible description, the visible time stays part of the name.
 */
export function VodTime({ t, onClick, label, qa, text: shown }: { t: number; onClick?: () => void; label?: string; qa?: string; /** Overrides the time text ("−0:31" for a buy-phase moment). */ text?: string }) {
  const text = shown ?? fmtClock(t, 'buy');
  const body = <><Glyph kind="play" size={8} color="var(--c9)" /> {text}</>;
  const title = label ?? `Round time ${text} after the barriers drop`;
  return onClick
    ? <button type="button" class="vod" onClick={onClick} title={title} aria-label={label ? `${label} (${text})` : undefined} data-qa={qa}>{body}</button>
    : <span class="vod" title={title}>{body}</span>;
}
