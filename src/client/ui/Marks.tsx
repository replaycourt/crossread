// Two small marks next to a habit rate: the league rate of the other teams ("league 6%", its n/N in the tooltip) and
// the featured backtest's verdict on the same forecast ("✓ held 20 Jul" / "▲ missed 20 Jul", the band in the tooltip).
// Text always carries the meaning; colour only repeats it (SPEC §11).
import { Glyph } from './Glyph.tsx';
import { Tip, TipBody } from './Tooltip.tsx';

export interface LeagueMark {
  text: string;
  clear: 'above' | 'below' | 'level' | 'none';
  lines: string[];
}

export interface TrackMarkView {
  status: 'held' | 'more' | 'less';
  text: string;
  lines: string[];
}

/** "league 6%": plain inline text (inside another tooltip owner, e.g. a tile) or with its own tooltip (`tip`). */
export function LeagueTag({ note, tip = true, class: cls }: { note: LeagueMark; tip?: boolean; class?: string }) {
  const el = (
    <span class={['lg', `lg-${note.clear}`, cls ?? ''].filter(Boolean).join(' ')} data-qa="league" tabIndex={tip ? 0 : undefined}>
      {note.text}
    </span>
  );
  return tip ? <Tip content={<TipBody title="Against the league" lines={note.lines} />}>{el}</Tip> : el;
}

/**
 * "✓ held 20 Jul" / "▲ missed 20 Jul": a link to the Backtest when `href` is given. `compact` shows the glyph and the
 * date ("✓ 20 Jul"; ▲▼ = more or less than forecast) and keeps the words for assistive tech.
 */
export function TrackTag({ mark, href, tip = true, compact }: { mark: TrackMarkView & { short?: string }; href?: string; tip?: boolean; compact?: boolean }) {
  const cls = `trk trk-${mark.status === 'held' ? 'held' : 'miss'}${compact ? ' trk-compact' : ''}`;
  const body = compact && mark.short
    ? <><Glyph kind={mark.status} size={10} /><span class="sr-only">{mark.status === 'held' ? 'held ' : 'missed '}</span><span class="trk-d">{mark.short}</span></>
    : <><Glyph kind={mark.status} size={10} />{mark.text}</>;
  const el = href
    ? <a class={cls} href={href} data-qa="track-mark">{body}</a>
    : <span class={cls} data-qa="track-mark" tabIndex={tip ? 0 : undefined}>{body}</span>;
  return tip ? <Tip content={<TipBody title="Track record · frozen-brief backtest" lines={mark.lines} />}>{el}</Tip> : el;
}
