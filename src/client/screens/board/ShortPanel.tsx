// The Board's short view (the default): what a coach needs in ten seconds. One sentence about the opponent, the one
// place on the map where both teams meet, one call; each opens its evidence, "Show all the evidence" the full board.
import { Glyph, NNPair, Panel, TrackTag } from '../../ui/index.ts';
import type { Hit } from '../../map/scene.ts';
import { linkTo } from '../../app/store.ts';
import { sideWord } from '../../ui/format.ts';
import { habitWords, collisionText, shortSetup, type BoardBase } from './derive.ts';
import { TrackPill } from './panels.tsx';
import type { Rich } from './read.ts';

function RichText({ parts }: { parts: Rich }) {
  return <>{parts.map((x, i) => (typeof x === 'string' ? x : <em key={i}>{x.em}</em>))}</>;
}

/** The place the map names: the collision, else their first setup (shortSetup, as in buildShortScene). */
function placeOf(base: BoardBase): { hit: Hit; title: string; text: string } | undefined {
  const c = base.collision;
  const v = base.voice;
  if (c) {
    const t = collisionText(c, base.collisionSetup, v)!;
    return {
      hit: { kind: 'collision', id: 'collision' }, title: c.zones.join(' to '),
      text: `You meet them here first in ${c.ourShare[0]} of ${c.ourShare[1]} rounds; ${c.theirShare[0]} of their ${c.theirShare[1]} opening kills fall here. ${t.sub.charAt(0).toUpperCase()}${t.sub.slice(1)}.`,
    };
  }
  const s = shortSetup(base);
  if (!s) return undefined;
  return { hit: { kind: 'setup', id: s.id }, title: `${s.player} · ${s.name}`, text: `${habitWords(s, base.input.opp.shard)}: ${s.n} of ${s.N} rounds, counted from the buy phase to 0:15.` };
}

export function ShortPanel({ base, cap, filters, home, onPick, onFull }: { base: BoardBase; cap: string; filters: string; home: string; onPick: (h: Hit) => void; onFull: () => void }) {
  const place = placeOf(base);
  const call = base.calls[0];
  const mark = call && base.callMarkOf(call);
  const { opp, home: own } = base.input;
  return (
    <Panel variant="hero" class="b-short" aria-label="In short" data-qa="short-panel">
      <div class="b-short-sec">
        <div class="cap">The read · {cap}</div>
        <h2 class="b-short-h" data-qa="short-read"><RichText parts={base.read.headline} /></h2>
        <p class="note">From {opp.rounds.length} of their {sideWord(opp.side)} rounds and {own.rounds.length} of your {sideWord(own.side)} rounds{filters}.{base.track && <> <TrackPill track={base.track} href={linkTo('backtest')} /></>}</p>
      </div>
      {place && (
        <button type="button" class="b-short-sec b-short-link" onClick={() => onPick(place.hit)} data-qa="short-place">
          <span class="cap"><Glyph kind="contact" size={12} /> On the map</span>
          <span class="b-short-t">{place.title}</span>
          <span class="b-short-d">{place.text}</span>
          <span class="b-short-more">List the rounds →</span>
        </button>
      )}
      <div class="b-short-sec b-short-call" data-qa="short-call">
        <div class="cap">Your call · {home}</div>
        {call ? (
          <>
            <div class="b-short-callhead"><h3 class="b-short-t">{call.title}</h3><NNPair a={call.pairs[0]} b={call.pairs[1]} lead={call.lead} /></div>
            <p class="b-short-d"><RichText parts={call.detail} />{mark && <> <TrackTag mark={mark} href={linkTo('backtest')} /></>}</p>
            <a class="b-short-more" href={linkTo('counters')}>Rounds that prove it →</a>
          </>
        ) : <p class="note">Not enough rounds on both sides for a call that passes the evidence rule.</p>}
      </div>
      <button type="button" class="btn primary b-short-all" onClick={onFull} data-qa="show-all">Show all the evidence</button>
    </Panel>
  );
}
