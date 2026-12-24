// Counters screen (SPEC §2.3; mockup concept-1-counters.png): how the opponent's side has lost on this map, each
// counter with outcome bars (n/N, 95 % Wilson), a mini-map of the events, the receipts (every round, Cloud9's own
// rounds against them marked) and a "Your call" box that joins the counter with Cloud9's own numbers. Under the cards,
// "Break your own habit" (OwnHabit.tsx): the home team's most forecastable habit with its receipts. Every receipt's ▶
// opens the round replay (src/client/replay/).
import { useMemo } from 'preact/hooks';
import { absentCounters, counterCards, type AbsentCounter, type CounterCard, type CounterSort, type Receipt } from '../../../shared/calls/counters.ts';
import { mapLabel, sideLabel } from '../../../shared/calls/text.ts';
import { matchup, type MatchupLoad } from '../../app/matchup.ts';
import { MatchupState } from '../../app/MatchupState.tsx';
import { buyCaption, patchCaption } from '../../app/route.ts';
import { linkTo, setParam, useParam } from '../../app/store.ts';
import { BarRow, Chip, ChipGroup, DataTable, LeagueTag, Panel, Result, Tag, VodTime, fmtDateShort, type Column } from '../../ui/index.ts';
import { baselines, teamReadability } from '../../app/data.ts';
import { openReplay } from '../../replay/open.ts';
import { OwnHabitCard } from './OwnHabit.tsx';
import { counterNotes, labelled, leagueView, type LeagueNote, type LeagueView } from '../board/league.ts';
import { RichText } from './RichText.tsx';
import { MiniMap } from './MiniMap.tsx';
import { OperatorProfileView } from './OperatorProfile.tsx';
import './counters.css';

const SORTS = [
  { value: 'evidence', label: <>Sort <b>evidence</b></> },
  { value: 'effect', label: <>Sort <b>effect</b></> },
  { value: 'recency', label: <>Sort <b>recency</b></> },
] as const;

const COLUMNS: readonly Column<Receipt>[] = [
  { key: 'date', label: 'Date', width: '50px', render: (r) => <span class="dim">{fmtDateShort(r.date)}</span> },
  {
    key: 'opp', label: 'Opponent',
    render: (r) => (
      <span class="opp-cell">
        <span class="opp-name" title={r.oppName}>{r.oppName}</span>
        {r.flagged && <Tag kind="flagged" title="GRID flagged this session; the map passed every check">flagged</Tag>}
      </span>
    ),
  },
  { key: 'r', label: 'Rd', num: true, width: '30px', render: (r) => r.r },
  { key: 'what', label: 'What happened', render: (r) => <span class="what">{r.what}</span> },
  { key: 'res', label: 'Result', width: '70px', render: (r) => <Result good={r.homeSideWon}>{r.result}</Result> },
  { key: 'vod', label: 'Replay', width: '62px', render: (r) => <VodTime t={r.t} qa="replay-open" label={`Replay R${r.r} vs ${r.oppName}`} onClick={() => openReplay({ team: r.team, map: r.map, key: r.key, r: r.r }, r.t)} /> },
];

/** QA hook value of the screen root (docs/qa/README.md). */
function loadState(m: MatchupLoad): string {
  switch (m.state) {
    case 'loading': return 'loading';
    case 'missing':
    case 'out-of-scope': return 'missing';
    case 'error': return 'error';
    case 'ready': return 'ready';
    default: return 'empty';
  }
}

export function CountersScreen() {
  const m = matchup.value;
  const sort = (useParam('sort', 'evidence') as CounterSort) || 'evidence';
  const { cards, absent } = useMemo(() => {
    if (m.state !== 'ready') return { cards: [] as CounterCard[], absent: [] as AbsentCounter[] };
    const { home, opp, geometry, scope } = m.data;
    const input = {
      opp: { id: opp.team.id, name: opp.team.name, shard: opp.shard, rounds: opp.rounds },
      home: { id: home.team.id, name: home.team.name, shard: home.shard, rounds: home.rounds },
      side: scope.side,
      callouts: geometry.callouts,
      sites: geometry.sites,
    };
    const list = counterCards(input, sort);
    return { cards: list, absent: absentCounters(input, list) };
  }, [m, sort]);
  if (m.state !== 'ready') {
    return <section class="ct" data-screen="counters" data-state={loadState(m)}><MatchupState load={m} /></section>;
  }
  const { home, opp, geometry, scope } = m.data;
  const side = sideLabel(scope.side);
  const base = baselines(scope.map);
  const lv = base.state === 'ready' ? leagueView(base.data, opp, opp.team.circuit) : undefined;
  const eraWord = scope.era === 'current' ? 'current roster' : scope.era === 'exact' ? 'exact five' : 'all rosters';
  const own = teamReadability(home.team.id);
  const ownSide = own.state === 'ready' ? own.data.sides[`${scope.map}|${home.side}`] : undefined;
  const ownState = own.state === 'loading' ? 'loading' : own.state === 'ready' ? 'ready' : 'absent';
  const ownOpen = useParam('own') === '1';
  const state = cards.length === 0 ? 'empty' : cards.every((c) => c.thin) ? 'thin' : 'ready';
  return (
    <section class="ct" data-screen="counters" data-state={state} aria-labelledby="ct-title">
      <div class="ct-title">
        <div>
          <div class="cap">Counters with receipts · {opp.rounds.length} {opp.team.name} {side} rounds · {eraWord}{buyCaption(scope.buy)}{patchCaption(scope.patch)}</div>
          <h1 class="h1 ct-h1" id="ct-title">How their {mapLabel(geometry.map)} {side} has lost, <em>and the rounds that prove it</em></h1>
          <p class="ct-sub">Every counter cites the real rounds where it worked, with the round time to jump to in your VOD. No rule-of-thumb advice without a receipt.</p>
        </div>
        <div class="ct-actions">
          <ChipGroup label="Sort" value={sort} options={SORTS} onChange={(v) => setParam('sort', v === 'evidence' ? null : v)} />
          <Chip href={linkTo('brief')} value="Export to brief" title="The top three counters with five receipts each go on page 2 of the brief" />
        </div>
      </div>
      <div class="ct-cards with-own">
        {cards.slice(0, 3).map((c, i) => <CounterView key={c.id} card={c} n={i + 1} geo={geometry} homeName={home.team.name} league={counterNotes(lv, c.id, opp)} lv={lv} />)}
        {absent.slice(0, Math.max(0, 3 - cards.length)).map((a) => (
          <Panel as="article" class="ct-card ct-absent" key={a.id} aria-labelledby={`ct-${a.id}`} data-qa="counter-card" data-empty="true">
            <h2 class="t" id={`ct-${a.id}`}>{a.title}</h2>
            <p class="note">{a.reason}</p>
            <p class="note">Widen the roster era or the rounds filter on the Board, or pick another map.</p>
          </Panel>
        ))}
        <OwnHabitCard side={ownSide} state={ownState} shard={home.shard} rounds={home.rounds} ownSide={home.side} geo={geometry} homeName={home.team.name} vsId={opp.team.id} open={ownOpen} onOpen={(v) => setParam('own', v ? '1' : null, { replace: true })} />
      </div>
    </section>
  );
}

/** "League · first kill 55% · won with no plant 72%" under a counter's evidence; the n/N in each tooltip. */
export function LeagueLine({ items, lv }: { items: { label: string; note: LeagueNote }[]; lv: LeagueView | undefined }) {
  if (!lv || items.length === 0) return null;
  const usable = items.filter((x) => x.note.clear !== 'none');
  return (
    <p class="ct-league">
      <span class="ct-league-k">League</span>
      {usable.length === 0
        ? <LeagueTag note={items[0]!.note} />
        : usable.map((x, i) => <span key={x.label}><LeagueTag note={labelled(x.label, x.note)} />{i < usable.length - 1 && <span class="sep" aria-hidden="true">·</span>}</span>)}
    </p>
  );
}

function CounterView({ card, n, geo, homeName, league, lv }: { card: CounterCard; n: number; geo: Parameters<typeof MiniMap>[0]['geo']; homeName: string; league: { label: string; note: LeagueNote }[]; lv: LeagueView | undefined }) {
  return (
    <Panel as="article" class={['ct-card', card.thin ? 'thin' : ''].filter(Boolean).join(' ')} scroll aria-labelledby={`ct-${card.id}`} data-qa="counter-card">
      <div class="ch">
        <div class="n num" aria-hidden="true">{n}</div>
        <div>
          <h2 class="t" id={`ct-${card.id}`}>{card.title}</h2>
          <p class="p"><RichText value={card.evidence} />{card.compare.lead && <> <Tag kind="lead" title="The two compared intervals overlap">lead, not proof</Tag></>}{card.thin && <> <Tag kind="thin">thin</Tag></>}</p>
          <LeagueLine items={league} lv={lv} />
        </div>
      </div>
      <MiniMap geo={geo} spec={card.mini} label={`${card.title}: ${card.mini.lines.length || card.mini.points.length} events on the map`} />
      {card.profile && <OperatorProfileView p={card.profile} />}
      <div class="ev">
        {card.bars.map((b) => <div data-qa="outcome-bar" key={b.label}><BarRow label={b.label} n={b.n} N={b.N} tone={b.tone} maps={b.maps} /></div>)}
      </div>
      <div data-qa="receipts">
      <DataTable
        caption={card.receiptsCaption}
        columns={COLUMNS}
        rows={card.receipts}
        rowKey={(r) => r.id}
        initial={5}
        mark={(r) => r.ours}
        markLabel={`${homeName} round`}
        maxHeight={260}
        dense
        empty="No round in scope."
      />
      </div>
      {!card.call && <p class="note">No call: {homeName} has no rounds in this selection to set against it.</p>}
      {card.call && (
        <div class={['ct-call', card.call.lead ? 'lead' : ''].filter(Boolean).join(' ')} data-qa="your-call">
          <div class="ct-call-k">Your call · {homeName}{card.call.lead && <span class="lead-note"> · lead, not proof</span>}</div>
          <div class="ct-call-c">{card.call.title}</div>
          <div class="ct-call-d"><RichText value={card.call.detail} /></div>
        </div>
      )}
    </Panel>
  );
}
