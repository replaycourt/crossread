// Board right column: The Read (headline + three KPI tiles + last meeting), the collision clock panel and three calls.
// Built from D's shared components (Panel, StatTile, NNPair, Glyph).
import { Glyph, LeagueTag, NNPair, Panel, SectionHead, StatTile, TrackTag, COLOR, ciText, fmtDate, wilson } from '../../ui/index.ts';
import type { ReadView, Rich } from './read.ts';
import type { Call } from '../../../shared/calls/counters.ts';
import { linkTo } from '../../app/store.ts';
import type { LeagueNote } from './league.ts';
import type { Track, TrackMark } from './track.ts';
import { CollisionClock } from './CollisionClock.tsx';
import type { ClockRow } from './model.ts';
import { THEM_VIEW, type Voice } from './self.ts';
import type { ComponentChildren } from 'preact';

function RichText({ parts }: { parts: Rich }) {
  return <>{parts.map((x, i) => (typeof x === 'string' ? x : <em key={i}>{x.em}</em>))}</>;
}

export interface ReadExtras {
  /** League note and backtest mark per tile (same order as view.tiles). */
  notes?: (LeagueNote | undefined)[];
  marks?: (TrackMark | undefined)[];
  track?: Track | undefined;
  /** Day of the last meeting (the track-record pill joins its line when the backtest scored that map). */
  meetingDate?: string | undefined;
}

/** A tile's league line ("league 55%") and its backtest mark in the corner; their n/N go into the tile's tooltip. */
export function tileParts(note: LeagueNote | undefined, mark: TrackMark | undefined) {
  return {
    ...(note ? { foot: <LeagueTag note={note} tip={false} /> } : {}),
    ...(mark ? { corner: <TrackTag mark={mark} tip={false} compact /> } : {}),
  };
}

export function tileHint(note: LeagueNote | undefined, mark: TrackMark | undefined) {
  const lines = [...(note?.lines ?? []), ...(mark?.lines ?? [])];
  return lines.length ? <>{lines.map((l, i) => <div key={i} class={i === 0 || (note && i === note.lines.length) ? 'tip-sec' : undefined}>{l}</div>)}</> : undefined;
}

/** "✓ 9 of 12 forecasts held on 20 Jul →", the featured backtest's score as a pill (a link to the Backtest on screen). */
export function TrackPill({ track, href }: { track: Track; href?: string | undefined }) {
  const body = <><Glyph kind="held" size={11} /><span><b>{track.held} of {track.scored}</b><span class="trk-long"> forecasts</span> held<span class="trk-long"> on {fmtDate(track.date, { year: false })}</span></span>{href && <span class="arr" aria-hidden="true">→</span>}</>;
  const title = `The brief frozen before ${fmtDate(track.date)} (training maps only), scored on that map: ${track.held} of ${track.scored} forecasts inside their ${Math.round(track.level * 100)}% band`;
  return href
    ? <a class="b-track" href={href} data-qa="track-record" title={`${title}. Open the Backtest.`}>{body}</a>
    : <span class="b-track" data-qa="track-record" title={title}>{body}</span>;
}

/** The last-meeting line, with the track-record pill when the backtest scored that very map (else on its own line). */
export function MeetingLine({ text, track, meetingDate, href, class: cls }: { text: string | undefined; track: Track | undefined; meetingDate?: string | undefined; href?: string | undefined; class: string }) {
  const sameDay = !!track && !!meetingDate && fmtDate(track.date) === fmtDate(meetingDate);
  return (
    <>
      {text && <p class={cls}><Glyph kind="dot" color={COLOR.c9} size={12} /><span>{text}{sameDay && <> <TrackPill track={track!} href={href} /></>}</span></p>}
      {track && !(text && sameDay) && <p class={`${cls} track-alone`}><Glyph kind="held" color="var(--good)" size={12} /><span><TrackPill track={track} href={href} /></span></p>}
    </>
  );
}

export function ReadPanel({ view, cap, maps, opponents, extras = {}, readability }: { view: ReadView; cap: string; maps: number; opponents: number; extras?: ReadExtras; readability?: ComponentChildren }) {
  return (
    <Panel variant="hero" cap={cap} class="b-read" aria-label="The read" data-qa="the-read">
      <p class="b-headline"><RichText parts={view.headline} /></p>
      <div class="b-tiles">
        {view.tiles.map((t, i) => {
          const note = extras.notes?.[i];
          const mark = extras.marks?.[i];
          const hint = tileHint(note, mark);
          return (
            <div key={t.label} class="b-tile" data-qa="kpi-tile">
              <StatTile
                n={t.n} N={t.N} label={t.label} maps={maps} opponents={opponents}
                {...(t.sub ? { sub: <>{ciText(...wilson(t.n, t.N))}<span class="b-tile-sites">{t.sub}</span></> } : {})}
                {...tileParts(note, mark)}
                {...(hint ? { hint } : {})}
              />
            </div>
          );
        })}
      </div>
      {readability}
      <MeetingLine text={view.meeting} track={extras.track} meetingDate={extras.meetingDate} href={linkTo('backtest')} class="b-meeting" />
    </Panel>
  );
}

export function CollisionPanel({ rows, hot, onRow, voice = THEM_VIEW }: { rows: ClockRow[]; hot: string | undefined; onRow: () => void; voice?: Voice }) {
  // blue stays Cloud9's: in the self view the dots are the opponent's first contacts, the crosses your opening kills
  const dot = voice.self ? COLOR.opp : COLOR.c9;
  const cross = voice.self ? COLOR.c9Ink : '#e8743f';
  return (
    <Panel class="b-clock" aria-label="Collision clock" data-qa="collision-clock">
      <SectionHead cap="Collision clock" note={<>{voice.o.poss} first contact (<Glyph kind="contact" color={dot} size={11} />) against {voice.s.poss} opening kills (<Glyph kind="kill" color={cross} size={10} />), per site</>} />
      <CollisionClock rows={rows} hot={hot} ourLabel={voice.o.subj} theirLabel={voice.s.subj} onRow={onRow} swap={voice.self} />
    </Panel>
  );
}

export function CallsPanel({ calls, title, markOf }: { calls: Call[]; title: string; markOf?: (c: Call) => TrackMark | undefined }) {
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
            <p class="b-call-d"><RichText parts={c.detail} />{markOf?.(c) && <> <TrackTag mark={markOf(c)!} href={linkTo('backtest')} /></>}</p>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
