// Brief · PDF (SPEC §2.5): the same data as the screens on two landscape pages (A4 or US Letter).
// Page 1: The Read, the map with their defaults and our first contact, the collision clock, three calls.
// Page 2: the top three counters with five receipts each, the backtest summary (when a past meeting exists), evidence,
// method notes and the disclosure. `#/brief?…&print=1` renders only the pages and opens the print dialog
// (`autoprint=0` for tools/pdf.mjs, which waits for `data-brief-ready` and prints over CDP).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Rich } from '../../../shared/calls/rich.ts';
import { counterCards, type CounterCard } from '../../../shared/calls/counters.ts';
import { headline as backtestHeadline, patternLabel } from '../../../shared/calls/backtest.ts';
import { modelCard, manifest, index } from '../../app/data.ts';
import { DISCLOSURE } from '../../app/disclosure.ts';
import { matchup, qaState, type Matchup } from '../../app/matchup.ts';
import { MatchupState } from '../../app/MatchupState.tsx';
import { noCallReason } from '../../../shared/calls/counters.ts';
import { landingSummary } from '../../app/landing.ts';
import { matchesReadyPdf } from '../../app/route.ts';
import type { ClockWindow } from '../../app/route.ts';
import { linkTo, printMode, scope, setParam, useParam } from '../../app/store.ts';
import { Logo } from '../../app/TopBar.tsx';
import { loadBacktest, type BacktestView } from '../backtest/model.ts';
import { BoardCollisionClock, BoardMap } from '../board/parts.tsx';
import { mapFontsLoaded, mapFontsReady } from '../../map/MapView.tsx';
import { deriveBase, type BoardBase } from '../board/derive.ts';
import { boardExtras } from '../board/extras.ts';
import { MeetingLine, tileHint, tileParts } from '../board/panels.tsx';
import { counterNotes, type LeagueNote, type LeagueView } from '../board/league.ts';
import { LeagueLine } from '../counters/CountersScreen.tsx';
import {
  BarRow, ChipGroup, DataTable, Glyph, KV, NN, NNPair, Result, StatTile, Tag, VodTime,
  fmtDate, fmtDateShort, fmtInt, fmtMetres, mapName, plural, sideWord, type Column,
} from '../../ui/index.ts';
import type { Receipt } from '../../../shared/calls/counters.ts';
import './brief.css';

export type Paper = 'a4' | 'letter';

/** The brief shows the same window as the Board's default: buy phase to 0:15. */
const BRIEF_WINDOW: ClockWindow = { from: -30, to: 15 };

function RichText({ parts }: { parts: Rich }) {
  return <>{parts.map((x, i) => (typeof x === 'string' ? x : <em key={i}>{x.em}</em>))}</>;
}

function latestDate(m: Matchup): string {
  let latest = '';
  for (const t of [m.home, m.opp]) for (const g of t.games) if (t.shard.games[g]!.date > latest) latest = t.shard.games[g]!.date;
  return latest;
}

function Sheet({ n, of, children, m, paper, kind }: { n: number; of: number; children: ComponentChildren; m: Matchup; paper: Paper; kind: string }) {
  const s = m.scope;
  const built = manifest.value;
  return (
    <section class={`sheet sheet-${paper}`} aria-label={`Brief page ${n} of ${of}`} data-qa="brief-page">
      <header class="sheet-head">
        <div class="sheet-brand">
          <Logo size={30} />
          <div>
            <div class="cap">CROSSREAD · match brief · {kind}</div>
            <h1 class="sheet-title">
              <span class="dot" style={{ background: 'var(--c9)' }} aria-hidden="true" /> {m.home.team.name} <span class="side">{sideWord(m.home.side)}</span>
              <span class="x">×</span>
              <span class="side">{sideWord(m.opp.side)}</span> {m.opp.team.name} <span class="dot" style={{ background: 'var(--opp)' }} aria-hidden="true" />
              <span class="map">{mapName(s.map)}</span>
            </h1>
          </div>
        </div>
        <div class="sheet-meta">
          <div>{m.opp.meetings.length > 0 ? 'Rematch prep' : 'First meeting'} · data to {fmtDate(latestDate(m))}</div>
          <div class="dim">{built.state === 'ready' ? `build ${fmtDate(built.data.builtAt)} · starter ${built.data.starterSha.slice(0, 7)}` : ''} · page {n} of {of}</div>
        </div>
      </header>
      <div class="sheet-body">{children}</div>
      <footer class="sheet-foot">
        <span>{DISCLOSURE}</span>
      </footer>
    </section>
  );
}

function Legend({ m }: { m: Matchup }) {
  return (
    <div class="brief-legend">
      {m.opp.lineup.map((p) => (
        <span key={p.name}><span class="dot" style={{ background: p.color }} aria-hidden="true" />{p.name}<small>{p.agent ?? ''}</small></span>
      ))}
      <span><Glyph kind="contact" color="var(--c9)" size={12} />{m.home.team.name} first contact</span>
    </div>
  );
}

/** Size of an element's content box, updated on resize (the map is drawn to fit its slot). */
function useBox<T extends HTMLElement>(): [{ current: T | null }, { w: number; h: number } | null] {
  const ref = useRef<T>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const w = Math.floor(el.clientWidth);
      const h = Math.floor(el.clientHeight);
      setBox((b) => (b && b.w === w && b.h === h ? b : { w, h }));
    };
    const ro = new ResizeObserver(read);
    ro.observe(el);
    read();
    return () => ro.disconnect();
  }, []);
  return [ref, box];
}

function PageOne({ m, base, fonts, onBox }: { m: Matchup; base: BoardBase; fonts: boolean; onBox: (box: { w: number; h: number } | null) => void }) {
  const [slot, measured] = useBox<HTMLDivElement>();
  // Measure only with the final fonts: the legend's line count decides the slot's height.
  const box = fonts ? measured : null;
  useEffect(() => onBox(box), [box?.w, box?.h]);
  const read = base.read;
  return (
    <div class="p1">
      <div class="brief-panel brief-read">
        <div class="br-text">
          <div class="cap strong">The read · {m.opp.team.name}, {mapName(m.scope.map)} {sideWord(m.opp.side)}</div>
          <p class="brief-headline"><RichText parts={read.headline} /></p>
          <MeetingLine text={read.meeting} track={base.track} meetingDate={base.meeting?.date} class="brief-meeting" />
        </div>
        <div class="tiles">
          {read.tiles.map((t, i) => {
            const note = base.tileNotes[i];
            const mark = base.tileMarks[i];
            const hint = tileHint(note, mark);
            return (
              <StatTile
                key={t.label} n={t.n} N={t.N} label={t.label} maps={m.opp.maps} opponents={m.opp.opponents} {...(t.sub ? { sub: t.sub } : {})}
                {...tileParts(note, mark)} {...(hint ? { hint } : {})}
              />
            );
          })}
        </div>
      </div>
      <div class="p1-map brief-panel">
        <div class="brief-panel-head">
          <h2 class="brief-h2">Their default × your first contact</h2>
          <span class="note">buy phase–0:15</span>
        </div>
        <Legend m={m} />
        <div class="p1-map-slot" ref={slot}>
          {box && box.w > 50 && box.h > 50 && <BoardMap matchup={m} window={BRIEF_WINDOW} width={box.w} height={box.h} print />}
        </div>
        <div class="note p1-map-note">
          Numbered setups ranked by rounds; halos = measured landing error (P80); map-targeted abilities sit at the caster.
          Outline drawn from recorded positions, true to scale.
        </div>
      </div>
      <div class="p1-side">
        <div class="brief-panel brief-clock">
          <div class="brief-panel-head">
            <span class="cap strong">Collision clock</span>
            <span class="note">your first contact (<Glyph kind="contact" color="var(--c9)" size={10} />) against their opening kills (<Glyph kind="kill" color="var(--opp)" size={9} />), per site</span>
          </div>
          <BoardCollisionClock matchup={m} />
        </div>
        <div class="brief-panel brief-calls" data-fit="0">
          <div class="cap strong">{base.meeting ? 'Three calls for the rematch' : 'Three calls for the match'}</div>
          {base.calls.length === 0 && <p class="note">Not enough rounds on both sides for a call that passes the evidence rule.</p>}
          <ol>
            {base.calls.map((c, i) => (
              <li key={c.id}>
                <span class="n" aria-hidden="true">{i + 1}</span>
                <div>
                  <h3>{c.title}</h3>
                  <p><RichText parts={c.detail} /></p>
                </div>
                <NNPair a={c.pairs[0]} b={c.pairs[1]} lead={c.lead} />
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

const RECEIPT_COLUMNS: readonly Column<Receipt>[] = [
  { key: 'opp', label: 'Date · opponent', width: '31%', render: (r) => <span class="opp-name" title={r.oppName}><span class="dimcell">{fmtDateShort(r.date)}</span> {r.oppName}{r.flagged ? ' *' : ''}</span> },
  { key: 'r', label: 'Rd', num: true, width: '20px', render: (r) => r.r },
  { key: 'what', label: 'What happened', render: (r) => <span class="what" title={r.what}>{r.what}</span> },
  { key: 'res', label: 'Won', width: '34px', render: (r) => <Result good={r.homeSideWon}>{r.result.replace(/ WIN$/i, '')}</Result> },
  { key: 't', label: 'VOD', width: '40px', render: (r) => <VodTime t={r.t} /> },
];

function CounterBlock({ card, n, homeName, league, lv }: { card: CounterCard; n: number; homeName: string; league: { label: string; note: LeagueNote }[]; lv: LeagueView | undefined }) {
  return (
    <article class={['brief-panel', 'brief-counter', card.thin ? 'thin' : ''].filter(Boolean).join(' ')} data-fit="0">
      <div class="bc-head">
        <span class="n num" aria-hidden="true">{n}</span>
        <div>
          <h3>{card.title}</h3>
          <p class="bc-ev"><RichText parts={card.evidence} />{card.compare.lead && <> <Tag kind="lead" /></>}{card.thin && <> <Tag kind="thin" /></>}</p>
          <LeagueLine items={league} lv={lv} />
        </div>
      </div>
      <div class="bc-bars">
        {card.bars.map((b) => <BarRow key={b.label} label={b.label} n={b.n} N={b.N} tone={b.tone} maps={b.maps} height={8} />)}
      </div>
      <DataTable caption={card.receiptsCaption} columns={RECEIPT_COLUMNS} rows={card.receipts} rowKey={(r) => r.id} initial={0} mark={(r) => r.ours} markLabel={`${homeName} round`} dense empty="No round in scope." />
      {!card.call && <p class="note">{noCallReason(card.id, homeName)}</p>}
      {card.call && (
        <div class="bc-call">
          <div class="cap">Your call · {homeName}{card.call.lead ? ' · lead, not proof' : ''}</div>
          <div class="bc-call-t">{card.call.title}</div>
          <div class="bc-call-d"><RichText parts={card.call.detail} /></div>
        </div>
      )}
    </article>
  );
}

function BacktestBlock({ view, homeName }: { view: BacktestView; homeName: string }) {
  const score = view.bt.score;
  const g = view.shard.games[view.target]!;
  const h = backtestHeadline(score, g.date);
  const rows = score.rows.filter((r) => r.status !== 'void').sort((a, b) => a.tail - b.tail).slice(0, 6);
  return (
    <div class="brief-panel brief-backtest">
      <div class="cap strong">Backtest · brief frozen before {fmtDate(g.date)}, scored on {homeName}'s rounds</div>
      <p class="bt-head"><RichText parts={h.lead} /><RichText parts={h.held} /><RichText parts={h.tail} /></p>
      <table class="rc bt-table">
        <thead><tr><th>Pattern</th><th class="r">Before</th><th class="r">Band</th><th class="r">Actual</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const l = patternLabel(r.pattern, view.side);
            return (
              <tr key={r.pattern.id}>
                <td><b>{l.title}</b> <span class="dimcell">{l.sub}</span></td>
                <td class="r num"><NN n={r.pattern.k} N={r.pattern.n} /></td>
                <td class="r num">{r.band ? `${r.band.lo}–${r.band.hi}` : '–'} <span class="dimcell">of {r.N}</span></td>
                <td class="r num"><b>{r.actual}</b></td>
                <td class={`st ${r.status}`}><Glyph kind={r.status === 'held' ? 'held' : r.status === 'more' ? 'more' : 'less'} size={10} /> {r.status}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p class="note">Most surprising first, {rows.length} of {score.scored} shown. {score.held} of {score.scored} inside the {Math.round(score.level * 100)} % band · about {Math.round(score.expectedHeld)} expected if nothing had changed. Brief hash {view.bt.hash.slice(0, 12)}…</p>
    </div>
  );
}

function EvidenceBlock({ m }: { m: Matchup }) {
  const mc = modelCard.value;
  const sum = mc.state === 'ready' ? landingSummary(mc.data, 5) : null;
  const o = m.opp;
  const h = m.home;
  return (
    <div class="brief-panel brief-evidence">
      <div class="cap strong">Evidence</div>
      <KV
        rows={[
          [`${o.team.name} ${sideWord(o.side)}`, plural(o.rounds.length, 'round')],
          ['maps · opponents · patches', `${o.maps} · ${o.opponents} · ${o.patches}`],
          [`${h.team.name} ${sideWord(h.side)}`, plural(h.rounds.length, 'round'), 'gap'],
          ['maps · patches', `${h.maps} · ${h.patches}`],
        ]}
      />
      <p class="note">
        Roster era: {o.team.name}'s current five ({o.lineup.map((p) => p.name).join(', ')}) since {o.era.start ? fmtDate(o.era.start) : '–'};
        {' '}{plural(o.era.excluded.length, 'map')} with another lineup kept out. Every proportion is n/N with a 95 % Wilson
        interval; thin samples are hatched and never ranked. * = session flagged by GRID, used because it passes every check.
      </p>
      {sum && (
        <p class="note">
          Landing model <Tag kind="est" />: thrown utility from aim and a distance calibrated on {fmtInt(sum.pairs)} damage events,
          held-out median error {fmtMetres(sum.p50[0]).replace(' m', '')}–{fmtMetres(sum.p50[1])} by ability{sum.outlier && <> ({sum.outlier.agent}’s {sum.outlier.name}: {fmtMetres(sum.outlier.p50)})</>}.
        </p>
      )}
    </div>
  );
}

function PageTwo({ m, counters, bt, lv }: { m: Matchup; counters: CounterCard[]; bt: BacktestView | null; lv: LeagueView | undefined }) {
  return (
    <div class="p2">
      <div class="p2-counters" style={{ gridTemplateColumns: `repeat(${Math.max(1, counters.length)}, minmax(0, 1fr))` }}>
        {counters.length === 0 && <div class="brief-panel note">Fewer than 6 rounds behind every counter on this side in scope.</div>}
        {counters.map((c, i) => <CounterBlock key={c.id} card={c} n={i + 1} homeName={m.home.team.name} league={counterNotes(lv, c.id, m.opp)} lv={lv} />)}
      </div>
      <div class={['p2-bottom', bt ? '' : 'no-bt'].filter(Boolean).join(' ')}>
        {bt && <BacktestBlock view={bt} homeName={m.home.team.name} />}
        <EvidenceBlock m={m} />
      </div>
    </div>
  );
}

/** The two pages for a ready matchup; reports readiness (data, fonts, map drawn) through data-brief-ready. */
function Pages({ m, paper, onReady }: { m: Matchup; paper: Paper; onReady?: (ready: boolean) => void }) {
  const extras = boardExtras(m);
  const base = useMemo(() => deriveBase(m, extras), [m, extras.baselines, extras.featured]);
  const counters = useMemo(() => counterCards({
    opp: { id: m.opp.team.id, name: m.opp.team.name, shard: m.opp.shard, rounds: m.opp.rounds },
    home: { id: m.home.team.id, name: m.home.team.name, shard: m.home.shard, rounds: m.home.rounds },
    side: m.scope.side,
    callouts: m.geometry.callouts,
  }, 'evidence').slice(0, 3).map((c) => ({ ...c, receipts: c.receipts.slice(0, 5) })), [m]);
  const btLoad = loadBacktest({ home: m.scope.home, opp: m.scope.opp, map: m.scope.map, side: m.scope.side, level: 0.8 });
  const idx = index.value;
  let bt: BacktestView | null = null;
  if (btLoad.state === 'ready') {
    const v = btLoad.data;
    const target = v.shard.games[v.target]!;
    const featured = idx.state === 'ready' && idx.data.featured.some((f) => f.backtest === target.key);
    if (target.opp === m.scope.home || featured) bt = v;
  }
  const settled = btLoad.state !== 'loading' && extras.settled;
  const fonts = useFontsReady();
  const [mapBox, setMapBox] = useState<{ w: number; h: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // Ready = backtest settled, fonts in, map drawn at its final size, every text box fitted (two frames after the last
  // change so the canvas has painted). tools/pdf.mjs prints only then.
  useLayoutEffect(() => {
    setReady(false);
    if (!settled || !fonts || !mapBox) return;
    let alive = true;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!alive || !root.current) return;
      // The slot may have changed size since the map was drawn (paper switch): the resize observer re-runs this.
      const slot = root.current.querySelector<HTMLElement>('.p1-map-slot');
      if (slot && (Math.floor(slot.clientWidth) !== mapBox.w || Math.floor(slot.clientHeight) !== mapBox.h)) return;
      fitText(root.current);
      setReady(true);
    }));
    return () => { alive = false; };
  }, [settled, fonts, mapBox?.w, mapBox?.h, m, paper, bt, base]);
  useEffect(() => {
    onReady?.(ready);
    if (ready) document.documentElement.dataset['briefReady'] = '1';
    return () => { delete document.documentElement.dataset['briefReady']; };
  }, [ready]);
  return (
    <div class={`sheets paper-${paper}`} ref={root}>
      <Sheet n={1} of={2} m={m} paper={paper} kind="the read">
        <PageOne m={m} base={base} fonts={fonts} onBox={setMapBox} />
      </Sheet>
      <Sheet n={2} of={2} m={m} paper={paper} kind="counters and proof">
        <PageTwo m={m} counters={counters} bt={bt} lv={base.league} />
      </Sheet>
    </div>
  );
}

/** True once the web fonts have loaded, including the faces the map measures on its canvas (layout is final). */
function useFontsReady(): boolean {
  const [ok, setOk] = useState(() => document.fonts.status === 'loaded' && mapFontsLoaded());
  useEffect(() => {
    let alive = true;
    void Promise.all([document.fonts.ready, mapFontsReady()]).then(() => alive && setOk(true));
    return () => { alive = false; };
  }, []);
  return ok;
}

/**
 * Generated text varies in length, the sheet does not: every [data-fit] box steps down its type (levels 1–4 in
 * brief.css) until its content fits. Reflows synchronously; runs once per layout.
 */
function fitText(root: HTMLElement): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-fit]')) {
    let level = 0;
    el.dataset['fit'] = '0';
    while (level < 4 && el.scrollHeight > el.clientHeight + 1) {
      level++;
      el.dataset['fit'] = String(level);
    }
  }
}

/** @page size for the chosen paper (a style element, since @page cannot be switched by a class). */
function PageRule({ paper }: { paper: Paper }) {
  const size = paper === 'letter' ? 'letter landscape' : 'A4 landscape';
  return <style>{`@page { size: ${size}; margin: 0; }`}</style>;
}

/** Pre-rendered PDF of this matchup (tools/pdf.mjs at build time), if the build has one. */
export function briefFileName(home: string, opp: string, map: string, paper: Paper): string {
  return `briefs/crossread-${home}-${opp}-${map}-${paper}.pdf`;
}

/** Pre-rendered briefs of this build, listed by tools/pdf.mjs in index.html (no request, so no 404 when absent). */
const PREBUILT: ReadonlySet<string> = new Set(
  (document.querySelector('meta[name="crossread-briefs"]')?.getAttribute('content') ?? '').split(',').filter(Boolean),
);

function usePrebuilt(path: string): boolean {
  return PREBUILT.has(path);
}

export function BriefScreen() {
  const m = matchup.value;
  const paper: Paper = useParam('paper', 'a4') === 'letter' ? 'letter' : 'a4';
  const print = printMode.value;
  const autoprint = useParam('autoprint', '1') !== '0';
  const s = scope.value;
  const prebuilt = usePrebuilt(briefFileName(s.home, s.opp, s.map, paper));
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!print || !autoprint) return;
    const timer = setInterval(() => {
      if (document.documentElement.dataset['briefReady'] === '1') {
        clearInterval(timer);
        window.print();
      }
    }, 150);
    return () => clearInterval(timer);
  }, [print, autoprint]);

  const state = m.state === 'ready' ? (ready ? 'ready' : 'loading') : qaState(m);
  if (m.state !== 'ready') return <section class="brief-root" data-screen="brief" data-state={state}><MatchupState load={m} /></section>;

  if (print) {
    return (
      <section class="brief-root" data-screen="brief" data-state={state}>
        <PageRule paper={paper} />
        <Pages m={m.data} paper={paper} onReady={setReady} />
      </section>
    );
  }

  // with a filter set or the sides swapped, only the printed brief matches the screen
  const plain = index.value.state === 'ready' && matchesReadyPdf(s, index.value.data.featured);
  const printHref = linkTo('brief', {}, { print: '1', paper });
  return (
    <section class="brief-screen" data-screen="brief" data-state={state}>
      <PageRule paper={paper} />
      <div class="brief-toolbar">
        <div>
          <div class="cap">Brief · PDF · 2 pages, landscape, vector text</div>
          <h1 class="h1 brief-title">Everything on one sheet for the team: <em>the read, the calls</em>, and the rounds that prove them.</h1>
        </div>
        <div class="brief-actions">
          <ChipGroup<Paper> label="Paper" value={paper} options={[{ value: 'a4', label: 'A4' }, { value: 'letter', label: 'US Letter' }]} onChange={(v) => setParam('paper', v === 'a4' ? null : v)} />
          {prebuilt && plain && <a class="btn" href={`./${briefFileName(s.home, s.opp, s.map, paper)}`} download><Glyph kind="download" size={14} /> Pre-rendered PDF</a>}
          <a class="btn primary" href={printHref} target="_blank" rel="noopener" data-qa="download-pdf"><Glyph kind="print" size={15} /> Download PDF</a>
        </div>
      </div>
      <Pages m={m.data} paper={paper} onReady={setReady} />
    </section>
  );
}
