// Board (SPEC §2.2, mockup concept-1-board.png): the opponent's defaults and our own habits on one map and one clock.
// Left: D's scope rail with our layer switches. Centre: the map (their numbered setups with P80 halos, our first
// contacts, plants, Operator angles, the collision box) and the round clock. Right: The Read, the collision clock,
// three calls. Hover = tooltip, click = pin + receipts drawer. Keys (wired by the app): ←/→ move the clock window,
// Space plays it, Esc closes the drawer. Screen params: `layers` (util,contact,plants,op) and `pin` (kind:id).
//
// Frame budget: the round-clock window lives in a signal that only LiveMap and LiveClock read, so playback re-renders
// the map and the clock and nothing else (rail, Read, collision clock and calls stay out of the per-frame path); the
// setups behind a window come from a cache keyed on 0.5 s steps (derive.ts windowCache).
import { useSignal, type Signal } from '@preact/signals';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { matchup, type Matchup } from '../../app/matchup.ts';
import { MatchupState } from '../../app/MatchupState.tsx';
import { ScopePanel } from '../../app/ScopePanel.tsx';
import { CLOCK_MAX, CLOCK_MIN, type ClockWindow } from '../../app/route.ts';
import { clockPlaying, scope, setParam, setScope, useParam } from '../../app/store.ts';
import { COLOR, Glyph, Skeleton, Switch, fmtClock, mapName, plural, sideWord } from '../../ui/index.ts';
import { MapView, type TipContent } from '../../map/MapView.tsx';
import { RoundClock } from '../../map/RoundClock.tsx';
import { MAP } from '../../map/palette.ts';
import { hitKey, type Hit } from '../../map/scene.ts';
import { median } from './stats.ts';
import { agentName, setupDetail } from './read.ts';
import { buildScene, clockCaption, deriveBase, formatLayers, parseLayers, windowCache, type BoardBase, type Layers, type WindowUtil } from './derive.ts';
import { boardExtras } from './extras.ts';
import { CallsPanel, CollisionPanel, ReadPanel } from './panels.tsx';
import { Receipts, sortRows, type ReceiptGroup, type ReceiptsView } from './Receipts.tsx';
import './board.css';

/** The clock draws the open "1:40+" bin up to 105 s; the store writes an open end as CLOCK_MAX. */
const CLOCK_END = CLOCK_MAX + 5;
const toClock = (w: ClockWindow): [number, number] => [w.from, w.to >= CLOCK_MAX ? CLOCK_END : w.to];
const fromClock = ([a, b]: readonly [number, number]): ClockWindow => ({ from: Math.max(CLOCK_MIN, a), to: b >= CLOCK_MAX ? CLOCK_MAX : b });

type BoardState = 'loading' | 'ready' | 'thin' | 'empty' | 'missing' | 'error';

export function BoardScreen() {
  const m = matchup.value;
  if (m.state === 'ready') return <Board m={m.data} />;
  const state: BoardState = m.state === 'loading' ? 'loading' : m.state === 'out-of-scope' || m.state === 'missing' ? 'missing' : m.state === 'error' ? 'error' : 'empty';
  return (
    <section class="board-screen" data-screen="board" data-state={state} aria-busy={state === 'loading'}>
      <MatchupState load={m} skeleton={<BoardSkeleton />} />
    </section>
  );
}

function BoardSkeleton() {
  return (
    <div class="board" aria-label="Loading the Board">
      <ScopePanel class="b-rail" />
      <section class="panel b-map"><Skeleton w="100%" h="100%" r={12} /></section>
      <div class="b-right">
        <section class="panel"><Skeleton h={260} r={10} /></section>
        <section class="panel"><Skeleton h={250} r={10} /></section>
        <section class="panel b-grow"><Skeleton h={220} r={10} /></section>
      </div>
    </div>
  );
}

function parseHit(s: string): Hit | undefined {
  const i = s.indexOf(':');
  if (i < 0) return undefined;
  const kind = s.slice(0, i);
  if (kind !== 'setup' && kind !== 'contact' && kind !== 'plant' && kind !== 'op' && kind !== 'collision') return undefined;
  return { kind, id: s.slice(i + 1) };
}

function Board({ m }: { m: Matchup }) {
  const t = scope.value.t;
  const win = useSignal<[number, number]>(toClock(t));
  const playing = clockPlaying.value;
  const layers = parseLayers(useParam('layers'));
  const pinned = parseHit(useParam('pin'));
  const [painted, setPainted] = useState(false);

  // the store's window (keyboard ←/→, back/forward, shared links) drives the local one; drags and playback write back
  // once they end (a hash write per frame would be throttled by the browser)
  useEffect(() => {
    const next = toClock(t);
    const cur = win.peek();
    if (next[0] !== cur[0] || next[1] !== cur[1]) win.value = next;
  }, [t.from, t.to]);
  const commit = (w: readonly [number, number]) => {
    const s = fromClock(w);
    const cur = scope.peek().t;
    if (Math.abs(s.from - cur.from) > 0.01 || Math.abs(s.to - cur.to) > 0.01) setScope({ t: { from: Math.round(s.from), to: Math.round(s.to) } }, { replace: true });
  };
  useEffect(() => {
    if (!playing) commit(win.peek());
  }, [playing]);
  useEffect(() => () => { clockPlaying.value = false; }, []);
  useEffect(() => {
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setPainted(true)));
    return () => cancelAnimationFrame(r);
  }, []);

  const extras = boardExtras(m);
  const base = useMemo(() => deriveBase(m, extras), [m, extras.baselines, extras.featured]);
  const cache = useMemo(() => windowCache(base), [base]);

  const setLayer = (k: keyof Layers, v: boolean) => setParam('layers', formatLayers({ ...layers, [k]: v }), { replace: true });
  const pin = (h: Hit | undefined) => {
    clockPlaying.value = false;
    setParam('pin', h ? hitKey(h) : null, { replace: true });
  };

  const oppName = m.opp.team.name;
  const homeName = m.home.team.name;
  const homeShort = homeName.replace(/^Cloud9\b/, 'C9');
  const map = mapName(m.scope.map);
  const state: BoardState = !painted ? 'loading' : m.opp.rounds.length < 10 || m.opp.maps < 2 ? 'thin' : 'ready';

  const layerSwitches = (
    <>
      <Switch on={layers.utility} onChange={(v) => setLayer('utility', v)} label="Their utility, estimated landing" />
      <Switch on={layers.contacts} onChange={(v) => setLayer('contacts', v)} label={`Your first contact (${base.ourContacts.length} rounds)`} />
      <Switch on={layers.plants} onChange={(v) => setLayer('plants', v)} label={`${base.plantsOurs ? 'Your' : 'Their'} plants (${base.plantPts.length})`} />
      <Switch on={layers.operator} onChange={(v) => setLayer('operator', v)} label={`Their Operator angles (${base.ops.length})`} />
    </>
  );

  return (
    <section class="board" data-screen="board" data-state={state} aria-label={`Board: ${oppName} on ${map}`}>
      <ScopePanel class="b-rail" layers={layerSwitches} />
      <section class="panel b-map" aria-label="Map and round clock">
        <header class="b-maphead">
          <h1 class="b-maptitle">Their default × your first contact</h1>
          <div class="b-legend" aria-label="Legend">
            {m.opp.lineup.map((p) => <span key={p.name}><Glyph kind="dot" color={p.color} size={11} />{p.name}</span>)}
            <span class="b-legend-us"><Glyph kind="contact" color={COLOR.c9} size={13} />{homeShort} contact</span>
          </div>
        </header>
        <div class="b-mapwrap" data-qa="map">
          <LiveMap m={m} base={base} cache={cache} win={win} layers={layers} pinned={pinned} onPick={pin} />
        </div>
        <div class="b-scrub" data-qa="round-clock">
          <LiveClock base={base} cache={cache} win={win} playing={playing} commit={commit} />
        </div>
      </section>
      <div class="b-right">
        <ReadPanel view={base.read} cap={`The read · ${oppName}, ${map} ${sideWord(m.opp.side)}`} maps={m.opp.maps} opponents={m.opp.opponents} extras={{ notes: base.tileNotes, marks: base.tileMarks, track: base.track, meetingDate: base.meeting?.date }} />
        <CollisionPanel rows={base.rows} hot={base.collision?.region} onRow={() => pin({ kind: 'collision', id: 'collision' })} />
        <CallsPanel calls={base.calls} title={base.meeting ? 'Three calls for the rematch' : 'Three calls for the match'} markOf={base.callMarkOf} />
      </div>
      <LiveReceipts m={m} base={base} cache={cache} win={win} pinned={pinned} homeShort={homeShort} onClose={() => pin(undefined)} />
      <span class="sr-only" aria-live="polite">{playing ? 'Round clock playing' : ''}</span>
    </section>
  );
}

interface LiveProps {
  base: BoardBase;
  cache: (w: ClockWindow) => WindowUtil;
  win: Signal<[number, number]>;
}

/** The map: the only Board part besides the clock that follows the window frame by frame. */
function LiveMap({ m, base, cache, win, layers, pinned, onPick }: LiveProps & { m: Matchup; layers: Layers; pinned: Hit | undefined; onPick: (h: Hit | undefined) => void }) {
  const w = fromClock(win.value);
  const util = cache(w);
  const scene = useMemo(() => buildScene(base, util, w, layers), [base, util, w.from, w.to, layers.utility, layers.contacts, layers.plants, layers.operator]);
  const tip = (h: Hit): TipContent | undefined => tipFor(h, base, util, m);
  return (
    <MapView
      geo={m.geometry}
      scene={scene}
      pinned={pinned}
      onPick={onPick}
      tip={tip}
      label={`${mapName(m.scope.map)} map: ${util.setups.length} numbered setups of ${m.opp.team.name}, ${base.ourContacts.length} first contacts of ${m.home.team.name}${base.collision ? `, collision at ${base.collision.region}` : ''}.`}
    />
  );
}

function LiveClock({ base, cache, win, playing, commit }: LiveProps & { playing: boolean; commit: (w: readonly [number, number]) => void }) {
  const cw = win.value;
  const w = fromClock(cw);
  const ticks = useMemo(() => base.ourContacts.map((c) => c.t), [base]);
  return (
    <RoundClock
      bins={base.bins}
      ticks={ticks}
      window={cw}
      onWindow={(nw, final) => {
        win.value = nw;
        if (final) commit(nw);
      }}
      playing={playing}
      onPlaying={(p) => { clockPlaying.value = p; }}
      caption={clockCaption(base, cache(w), w)}
      barColour={COLOR.opp}
      tickColour={COLOR.c9}
    />
  );
}

function LiveReceipts({ m, base, cache, win, pinned, homeShort, onClose }: LiveProps & { m: Matchup; pinned: Hit | undefined; homeShort: string; onClose: () => void }) {
  // reads the window only while something is pinned (playback stops on pin), so it stays out of the playback path
  const view = pinned ? receiptsFor(pinned, base, cache(fromClock(win.value)), m) : undefined;
  return <Receipts view={view} homeId={m.home.team.id} homeShort={homeShort} onClose={onClose} />;
}

// ---------------------------------------------------------------------------------------------------------------------
// Tooltips and receipts

function roundLine(shard: Matchup['opp']['shard'], ri: number, t: number): string {
  const r = shard.rounds[ri]!;
  const g = shard.games[r.g]!;
  const d = new Date(g.date);
  return `R${r.r} vs ${g.oppName} · ${d.getUTCDate()} ${d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })} · ${fmtClock(t)}`;
}

function findSetup(base: BoardBase, util: WindowUtil, id: string) {
  return util.setups.find((s) => s.id === id) ?? base.callSetups.find((s) => s.id === id);
}

function tipFor(h: Hit, base: BoardBase, util: WindowUtil, m: Matchup): TipContent | undefined {
  if (h.kind === 'setup') {
    const s = findSetup(base, util, h.id);
    if (!s) return undefined;
    const note = base.noteOf(s);
    const mark = base.markOf(s);
    return {
      title: `${s.player} · ${s.name}`, colour: base.colourOf(s.player),
      lines: [...setupDetail(s), ...(note ? note.lines.slice(0, 2) : []), ...(mark ? [mark.line] : []), 'Click to pin and list the rounds'],
    };
  }
  if (h.kind === 'contact') {
    const k = base.ourContacts.find((c) => String(c.round) === h.id);
    if (!k) return undefined;
    return { title: `Your first contact · ${k.zone}`, colour: MAP.c9, lines: [roundLine(m.home.shard, k.round, k.t), k.won ? 'Round won' : 'Round lost', 'Click for every contact in this zone'] };
  }
  if (h.kind === 'plant') {
    const k = base.plantPts.find((c) => String(c.round) === h.id);
    if (!k) return undefined;
    return { title: `${base.plantsOurs ? 'Your' : 'Their'} plant · site ${k.site}`, colour: base.plantsOurs ? MAP.plant : COLOR.oppInk, lines: [roundLine(base.plantShard, k.round, k.t), k.won ? 'Won after the plant' : 'Lost after the plant'] };
  }
  if (h.kind === 'op') {
    const k = base.ops[Number(h.id)];
    if (!k) return undefined;
    return { title: `${k.killer} · Operator kill`, colour: MAP.operator, lines: [`on ${k.victim}`, roundLine(m.opp.shard, k.round, k.t)] };
  }
  const c = base.collision;
  if (!c) return undefined;
  return {
    title: `Collision · ${c.region === 'Mid' ? 'Mid' : `${c.region} site`}`, colour: MAP.c9,
    lines: [
      `Your first contact is here in ${c.ourShare[0]} of ${c.ourShare[1]} ${sideWord(m.home.side)} rounds (median ${fmtClock(c.ourMed)})`,
      `Their opening kills here: ${c.theirShare[0]} of ${c.theirShare[1]} (median ${fmtClock(c.theirMed)})`,
      'Click to list the rounds',
    ],
  };
}

function receiptsFor(pinned: Hit, base: BoardBase, util: WindowUtil, m: Matchup): ReceiptsView | undefined {
  const opp = m.opp.shard;
  const home = m.home.shard;
  if (pinned.kind === 'setup') {
    const s = findSetup(base, util, pinned.id);
    if (!s) return undefined;
    const first = new Map<number, number>();
    for (const c of s.casts) if (!first.has(c.round) || c.t < first.get(c.round)!) first.set(c.round, c.t);
    const rows = sortRows([...first.entries()].map(([round, t]) => ({ shard: opp, round, t, what: `${s.name} · ${s.zone}`, team: 'them' as const })));
    return {
      title: `${s.player} · ${s.name}`, colour: base.colourOf(s.player),
      sub: `${s.n} of ${s.N} ${sideWord(m.opp.side)} rounds in which ${s.player} played ${agentName(s.agent)}; median ${s.tMed < 0 ? 'in the buy phase' : fmtClock(s.tMed)}.`,
      notes: [
        ...(base.noteOf(s) ? [{ kind: 'league' as const, lines: base.noteOf(s)!.lines }] : []),
        ...(base.markOf(s) ? [{ kind: base.markOf(s)!.status === 'held' ? 'held' as const : 'miss' as const, lines: base.markOf(s)!.lines }] : []),
      ],
      groups: [{ title: 'Their rounds', rows }],
    };
  }
  if (pinned.kind === 'contact') {
    const k = base.ourContacts.find((c) => String(c.round) === pinned.id);
    if (!k) return undefined;
    const same = base.ourContacts.filter((c) => c.zone === k.zone);
    const rows = sortRows(same.map((c) => ({ shard: home, round: c.round, t: c.t, what: `first contact · ${c.zone}`, team: 'us' as const, hot: c.round === k.round })));
    return {
      title: `Your first contact · ${k.zone}`, colour: MAP.c9,
      sub: `${plural(same.length, 'round')} of ${base.ourContacts.length} with a contact; median ${fmtClock(median(same.map((c) => c.t)) ?? 0)}; ${same.filter((c) => c.won).length} won.`,
      groups: [{ title: 'Your rounds', rows }],
    };
  }
  if (pinned.kind === 'plant') {
    const k = base.plantPts.find((c) => String(c.round) === pinned.id);
    if (!k) return undefined;
    const same = base.plantPts.filter((c) => c.site === k.site);
    const team = base.plantsOurs ? 'us' as const : 'them' as const;
    const rows = sortRows(same.map((c) => ({ shard: base.plantShard, round: c.round, t: c.t, what: `plant · site ${c.site}`, team, hot: c.round === k.round })));
    return { title: `${base.plantsOurs ? 'Your' : 'Their'} plants · site ${k.site}`, colour: base.plantsOurs ? MAP.plant : COLOR.oppInk, sub: `${same.filter((c) => c.won).length} of ${same.length} won after the plant.`, groups: [{ title: base.plantsOurs ? 'Your rounds' : 'Their rounds', rows }] };
  }
  if (pinned.kind === 'op') {
    const rows = sortRows(base.ops.map((k, i) => ({ shard: opp, round: k.round, t: k.t, what: `${k.killer} → ${k.victim}`, team: 'them' as const, hot: String(i) === pinned.id })));
    return { title: 'Their Operator kills', colour: MAP.operator, sub: `${plural(base.ops.length, 'kill')} in ${plural(new Set(base.ops.map((k) => k.round)).size, 'round')}.`, groups: [{ title: 'Their rounds', rows }] };
  }
  const c = base.collision;
  if (!c) return undefined;
  const row = base.rows.find((r) => r.region === c.region);
  const groups: ReceiptGroup[] = [
    { title: `Your first contacts at ${c.region}`, rows: sortRows((row?.ours ?? []).map((k) => ({ shard: home, round: k.round, t: k.t, what: `contact · ${k.zone}`, team: 'us' as const }))) },
    { title: `Their opening kills at ${c.region}`, rows: sortRows((row?.theirs ?? []).map((k) => ({ shard: opp, round: k.round, t: k.t, what: `${k.killer} → ${k.victim} · ${k.weapon}`, team: 'them' as const }))) },
  ];
  return { title: `Collision · ${c.zones.join(' to ')}`, colour: MAP.c9, sub: `Your median contact ${fmtClock(c.ourMed)}, their median opening kill ${fmtClock(c.theirMed)}.`, groups };
}
