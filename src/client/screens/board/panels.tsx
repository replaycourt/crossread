// Board right column: The Read (headline + three KPI tiles + last meeting), the collision clock panel and three calls.
// Built from D's shared components (Panel, StatTile, NNPair, Glyph).
import { Glyph, NNPair, Panel, SectionHead, StatTile, COLOR, ciText, wilson } from '../../ui/index.ts';
import type { ReadView, Rich } from './read.ts';
import type { Call } from '../../../shared/calls/counters.ts';
import { CollisionClock } from './CollisionClock.tsx';
import type { ClockRow } from './model.ts';

function RichText({ parts }: { parts: Rich }) {
  return <>{parts.map((x, i) => (typeof x === 'string' ? x : <em key={i}>{x.em}</em>))}</>;
}

export function ReadPanel({ view, cap, maps, opponents }: { view: ReadView; cap: string; maps: number; opponents: number }) {
  return (
    <Panel variant="hero" cap={cap} class="b-read" aria-label="The read" data-qa="the-read">
      <p class="b-headline"><RichText parts={view.headline} /></p>
      <div class="b-tiles">
        {view.tiles.map((t) => (
          <div key={t.label} class="b-tile" data-qa="kpi-tile">
            <StatTile
              n={t.n} N={t.N} label={t.label} maps={maps} opponents={opponents}
              {...(t.sub ? { sub: <>{ciText(...wilson(t.n, t.N))}<span class="b-tile-sites">{t.sub}</span></> } : {})}
            />
          </div>
        ))}
      </div>
      {view.meeting && (
        <p class="b-meeting"><Glyph kind="dot" color={COLOR.c9} size={12} />{view.meeting}</p>
      )}
    </Panel>
  );
}

export function CollisionPanel({ rows, hot, onRow }: { rows: ClockRow[]; hot: string | undefined; onRow: () => void }) {
  return (
    <Panel class="b-clock" aria-label="Collision clock" data-qa="collision-clock">
      <SectionHead cap="Collision clock" note={<>your first contact (<Glyph kind="contact" color={COLOR.c9} size={11} />) against their opening kills (<Glyph kind="kill" color="#e8743f" size={10} />), per site</>} />
      <CollisionClock rows={rows} hot={hot} ourLabel="you" theirLabel="they" onRow={onRow} />
    </Panel>
  );
}

export function CallsPanel({ calls, title }: { calls: Call[]; title: string }) {
  return (
    <Panel class="b-calls" aria-label={title} data-qa="calls">
      <SectionHead cap={title} />
      {calls.length === 0 && <p class="note">Not enough rounds on both sides for a call that passes the evidence rule.</p>}
      <ol class="b-call-list">
        {calls.map((c, i) => (
          <li key={c.id} class="b-call" data-qa="call">
            <span class="b-call-n" aria-hidden="true">{i + 1}</span>
            <h3 class="b-call-h">{c.title}</h3>
            <span class="b-call-e"><NNPair a={c.pairs[0]} b={c.pairs[1]} lead={c.lead} /></span>
            <p class="b-call-d"><RichText parts={c.detail} /></p>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
