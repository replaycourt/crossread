// "Scout yourself" parts of the Board (SPEC §2.2, §7.6): the readability tile in The Read ("an opponent with this tool
// would have called k of K of your patterns on your last M maps") and, in place of the three calls, the three habits a
// brief frozen from your maps today would forecast, each with its record on your earlier maps.
import type { Side } from '../../../shared/contract/index.ts';
import { forecastableHabits, type ReadabilitySummary, type SideReadability } from '../../../shared/backtest/readability.ts';
import { patternLabel } from '../../../shared/calls/backtest.ts';
import { mapLabel, phaseLabel, sideLabel } from '../../../shared/calls/text.ts';
import { linkTo } from '../../app/store.ts';
import { Glyph, NN, Panel, SectionHead, ThinTag, Tip, TrackTag, ciText, fmtDate, plural } from '../../ui/index.ts';
import { recordMark } from './self.ts';

/** "+0.88" / "−0.04" nats with a real minus sign. */
export function signedNats(v: number): string {
  return `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
}

/** The readability lines a tile and the Method page share. */
export function readabilityWords(s: ReadabilitySummary, where: string): { lead: string; ci: string; gain: string | undefined } {
  return {
    lead: `of your patterns called on your last ${plural(s.maps, `${where} map`)}`,
    ci: `${ciText(s.ci[0], s.ci[1])} over maps · the bands expected ${Math.round(s.expected * 100)}%`,
    gain: s.gain === null ? undefined : `league gain ${signedNats(s.gain)} nats`,
  };
}

/** The Read's readability tile (self view): k/K called on this map and side, the team-wide number underneath. */
export function ReadabilityTile({ side, all, map, ownSide, state }: {
  side: SideReadability | undefined; all: ReadabilitySummary | null | undefined; map: string; ownSide: Side;
  /** 'loading' while the team's file is on its way, 'absent' when the build has none. */
  state: 'ready' | 'loading' | 'absent';
}) {
  const where = `${mapLabel(map)} ${sideLabel(ownSide)}`;
  const s = side?.summary ?? null;
  const allLine = all ? `All your maps: ${all.called} of ${all.forecasts} called on ${plural(all.maps, 'map')}${all.gain !== null ? `, league gain ${signedNats(all.gain)} nats` : ''}` : undefined;
  if (!s) {
    const why = state === 'loading' ? 'Loading your own backtests…'
      : state === 'absent' ? 'This build has no self-scout file (npm run prep writes it).'
        : `No ${where} map of yours had a brief yet: it needs 10 earlier rounds on the side from 2 maps.`;
    return (
      <div class="b-rd tile tile-hidden" data-qa="readability">
        <div class="b-rd-v num"><span class="dim">–</span></div>
        <div class="b-rd-t"><div class="tile-l">{why}</div>{allLine && <div class="tile-s">{allLine}</div>}</div>
      </div>
    );
  }
  const w = readabilityWords(s, where);
  const tip = (
    <div class="tip-body">
      <div class="tip-title">{s.called} of {s.forecasts} forecasts held · {where}</div>
      <div>For each of your last {plural(s.maps, 'map')} here, a brief frozen from your earlier maps only, scored on that map: a pattern is called when its count landed inside its 80% band.</div>
      <div>{ciText(s.ci[0], s.ci[1])}: bootstrap over the maps (whole maps resampled, 2,000 times). The bands expected {Math.round(s.expected * 100)}%.</div>
      {s.gain !== null && <div>League gain: {signedNats(s.gain)} nats a forecast{s.gainCi ? ` (95% CI ${signedNats(s.gainCi[0])} to ${signedNats(s.gainCi[1])})` : ''}: log score of the brief minus the league baseline; above 0 = your own patterns predicted you better than the league did.</div>}
      <div class="muted">Maps from {fmtDate(s.first)} to {fmtDate(s.last)}. Method §7.6.</div>
    </div>
  );
  return (
    <Tip content={tip}>
      <div class={`b-rd tile tile-${s.evidence}`} data-qa="readability" tabIndex={0}>
        <div class="b-rd-v num">{s.called}<small>/{s.forecasts}</small></div>
        <div class="b-rd-t">
          <div class="tile-l">{w.lead}{s.evidence === 'thin' && <> <ThinTag maps={s.maps} /></>}</div>
          <div class="tile-s">{w.ci}{w.gain && <> · <span class="b-rd-gain">{w.gain}</span></>}</div>
          {allLine && <div class="tile-s b-rd-all">{allLine}</div>}
        </div>
      </div>
    </Tip>
  );
}

/** Self view, in place of the three calls: the habits a scout's brief would forecast next, most forecastable first. */
export function HabitsPanel({ side, map, ownSide, state }: { side: SideReadability | undefined; map: string; ownSide: Side; state: 'ready' | 'loading' | 'absent' }) {
  const habits = forecastableHabits(side).slice(0, 3);
  const where = `${mapLabel(map)} ${sideLabel(ownSide)}`;
  return (
    <Panel class="b-calls b-habits" aria-label="Three habits a scout would call" data-qa="calls">
      <SectionHead cap="Three habits a scout would call" note={`the brief an opponent would freeze from your ${where} maps today`} />
      {habits.length === 0 && (
        <p class="note">{state === 'loading' ? 'Loading your own backtests…' : state === 'absent' ? 'This build has no self-scout file (npm run prep writes it).' : `No habit of yours on ${where} passes the ranked rule on 2 maps: nothing for a scout to bank on here.`}</p>
      )}
      <ol class="b-call-list">
        {habits.map(({ pattern: p, record }, i) => {
          const l = patternLabel(p, ownSide);
          const mark = recordMark(record, `${l.short}, ${phaseLabel(p.phase!)}`);
          const scored = record.forecasts === 0
            ? 'No earlier map of yours had a brief that forecast it yet.'
            : record.held === record.forecasts
              ? `A brief frozen before ${record.forecasts === 1 ? 'your last map called it' : `each of your last ${record.forecasts} maps called it every time`}.`
              : `Briefs frozen before your maps called it on ${record.held} of ${record.forecasts}.`;
          return (
            <li key={p.id} class="b-call" data-qa="call">
              <span class="b-call-n" aria-hidden="true">{i + 1}</span>
              <h3 class="b-call-h">{l.title}</h3>
              <span class="b-call-e nn-pair">
                <NN n={p.k} N={p.n} />
                {record.forecasts > 0 && <> <span class="sep">·</span> <NN n={record.held} N={record.forecasts} /></>}
              </span>
              <p class="b-call-d">
                {p.player} · {phaseLabel(p.phase!)}: in <em>{p.k} of {p.n}</em> of your {where} rounds on {plural(p.maps, 'map')}. {scored}
                {mark && <> <TrackTag mark={mark} /></>}
              </p>
            </li>
          );
        })}
      </ol>
      {habits.length > 0 && (
        <a class="b-habits-link" href={linkTo('counters')}><Glyph kind="swap" size={12} /> Break your own habit: receipts on Counters</a>
      )}
    </Panel>
  );
}
