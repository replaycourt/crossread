// Backtest screen (SPEC §2.4, §7; mockup concept-1-backtest.png): would the brief, frozen before the match from the
// opponent's earlier rounds only, have called the match? Forecast table with 80 % bands, what changed, the
// between-maps alert replayed round by round, the rounds strip, the model-check line from the corpus calibration.
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ShardRound } from '../../../shared/contract/index.ts';
import type { ForecastRow } from '../../../shared/backtest/score.ts';
import {
  alertBody, alertCaption, alertTitle, bandFooter, expectationLine, headline, independenceNote, modelCheck, noAlertText,
  patternLabel, sourceLine, statusWord, voidReason,
} from '../../../shared/calls/backtest.ts';
import { plain } from '../../../shared/calls/rich.ts';
import { clock, day, flip, mapLabel, sideLabel } from '../../../shared/calls/text.ts';
import { scope, setParam, setParams, setScope, useParam } from '../../app/store.ts';
import { BandScale, Chip, ChipGroup, EmptyState, Glyph, Panel, Skeleton, SkeletonLines, Tag } from '../../ui/index.ts';
import { RichText } from '../counters/RichText.tsx';
import { openReplay } from '../../replay/open.ts';
import { CalibrationFigure } from './CalibrationFigure.tsx';
import { calibration, featuredFile, loadBacktest, type BacktestView } from './model.ts';
import './backtest.css';

const BAND_OPTIONS = [
  { value: '80', label: <>Band <b>80%</b></> },
  { value: '90', label: <b>90%</b> },
] as const;

export function BacktestScreen() {
  const s = scope.value;
  const band = useParam('band', '80') === '90' ? '90' : '80';
  const target = useParam('target', '') || undefined;
  const input = { home: s.home, opp: s.opp, map: s.map, side: s.side, level: band === '90' ? 0.9 : 0.8, ...(target ? { target } : {}) };
  const load = loadBacktest(input);
  const root = (state: string, body: ComponentChildren) => (
    <section class="bt" data-screen="backtest" data-state={state} aria-labelledby="bt-title" aria-busy={state === 'loading' ? 'true' : undefined}>{body}</section>
  );
  if (load.state === 'loading') return root('loading', <BacktestSkeleton />);
  if (load.state === 'missing') {
    return root('missing', <EmptyState title={<span id="bt-title">This team is outside the hosted scope</span>}>Run the app locally on all 857 series to backtest it ({load.path}).</EmptyState>);
  }
  if (load.state === 'error') return root('error', <EmptyState title={<span id="bt-title">The backtest could not be computed</span>}>{load.message}</EmptyState>);
  if (load.state === 'none') {
    return root('empty', (
      <EmptyState
        title={<span id="bt-title">No past {mapLabel(load.map)} map of {load.oppTeam.name} can be backtested on {sideLabel(load.side)}</span>}
        actions={load.otherSide ? <Chip onClick={() => setScope({ side: flip(load.side) })} value={`Backtest their ${sideLabel(flip(load.side))}`} /> : undefined}
      >
        A backtest needs at least 40 of their earlier {sideLabel(load.side)} rounds on {mapLabel(load.map)} with the same lineup
        (at least 4 of 5) before the match, and a map that GRID did not flag.
      </EmptyState>
    ));
  }
  return root('ready', <BacktestBody view={load.data} band={band} />);
}

function BacktestSkeleton() {
  return (
    <>
      <div class="bt-title"><div><Skeleton w={420} h={12} /><Skeleton w={900} h={30} class="mt8" /><Skeleton w={700} h={14} class="mt8" /></div></div>
      <div class="bt-grid">
        <Panel class="bt-fc"><SkeletonLines lines={12} /></Panel>
        <Panel class="bt-dv"><SkeletonLines lines={8} /></Panel>
      </div>
      <Panel class="bt-strip"><SkeletonLines lines={4} /></Panel>
    </>
  );
}

function BacktestBody({ view, band }: { view: BacktestView; band: '80' | '90' }) {
  const { bt, shard, side } = view;
  const game = shard.games[view.target]!;
  const homeName = game.oppName;
  const homeSide = flip(side);
  const N = bt.score.targetRounds.length;
  const h = headline(bt.score, game.date);
  const flaggedTraining = bt.brief.training.maps.filter((m) => m.flagged).length;
  const fileLoad = view.featured ? featuredFile(game.key) : undefined;
  const fileHash = fileLoad?.state === 'ready' ? fileLoad.data.hash : undefined;
  return (
    <>
      <div class="bt-title">
        <div class="bt-title-text">
          <div class="cap">Backtest · brief frozen before the match, scored on the real rounds</div>
          <h1 class="h1 bt-h1" id="bt-title">{plain(h.lead)}<em>{plain(h.held)}</em>{plain(h.tail)}</h1>
          <p class="bt-sub">
            {sourceLine({
              oppName: view.oppTeam.name, homeName, map: shard.map, side, trainingMaps: bt.brief.training.maps.length,
              trainingRounds: bt.brief.training.rounds, targetRounds: N, game, homeHalfWon: view.homeHalfWon,
            })}
          </p>
        </div>
        <div class="bt-actions">
          <ChipGroup label="Band" value={band} options={BAND_OPTIONS} onChange={(v) => setParam('band', v === '80' ? null : v)} />
          <Chip label="Hold-out" value="by series" title="The target's whole series is left out of the training data" />
          <TargetPicker view={view} />
        </div>
      </div>
      <div class="bt-grid">
        <ForecastPanel view={view} band={band} />
        <ChangedPanel view={view} homeName={homeName} />
      </div>
      <RoundsStrip view={view} homeName={homeName} />
      <div class="bt-proof note">
        <span title={`SHA-256 of the canonical brief: ${bt.hash}`} data-qa="frozen-hash">
          Brief SHA-256 <code>{bt.hash.slice(0, 16)}…</code> frozen with data up to {day(bt.brief.cutoff)} {bt.brief.cutoff.slice(11, 19)} UTC
        </span>
        {' · '}
        {bt.brief.training.maps.length} training maps{flaggedTraining ? ` (${flaggedTraining} from a GRID-flagged session)` : ''}
        {bt.brief.era.fromThisMapOnly ? ' · era judged from this map' : ' · era across all their maps'}
        {fileHash !== undefined && (fileHash === bt.hash
          ? <> · <Tag kind="good" title="The brief the build froze has the same hash">hash matches the build</Tag></>
          : <> · <Tag kind="lead" title={`Build hash ${fileHash}`}>build hash differs</Tag></>)}
        {' · '}{sideLabel(homeSide)} rounds of {homeName}, regulation only
      </div>
    </>
  );
}

function TargetPicker({ view }: { view: BacktestView }) {
  const options = view.eligible.filter((e) => e.side === view.side);
  const current = view.shard.games[view.target]!.key;
  if (options.length < 2) return null;
  return (
    <label class="chip bt-target">
      <span class="chip-label">Target</span>
      <select
        value={current}
        aria-label="Choose the target match"
        onChange={(e) => setParams({ target: (e.currentTarget as HTMLSelectElement).value })}
      >
        {options.map((e) => (
          <option key={e.key} value={e.key} title={`${e.maps} training maps, ${e.rounds} rounds`}>
            {day(e.date)} · {e.oppName}
          </option>
        ))}
      </select>
    </label>
  );
}

function statusGlyph(row: ForecastRow) {
  if (row.status === 'void') return <span class="st void">– {statusWord(row)}</span>;
  const kind = row.status === 'held' ? 'held' : row.status;
  return <span class={`st ${row.status}`}><Glyph kind={kind} size={11} /> {statusWord(row)}</span>;
}

function ForecastPanel({ view, band }: { view: BacktestView; band: string }) {
  const { bt, side } = view;
  const N = bt.score.targetRounds.length;
  const homeSide = flip(side);
  return (
    <Panel class="bt-fc" scroll data-qa="forecast-table" cap={`Forecast for ${N} ${sideLabel(homeSide)} rounds · band = ${band}% range if they played as before`}>
      <div class="frow hd" aria-hidden="true">
        <span>Pattern</span><span>Before</span><span>Rounds out of {N} · band vs actual</span><span class="r">Status</span>
      </div>
      <div class="frows" role="list">
        {bt.score.rows.map((row) => {
          const label = patternLabel(row.pattern, side);
          const per = row.pattern.perMap?.map(([k, n]) => `${k}/${n}`).join(' · ') ?? '';
          return (
            <div class={`frow ${row.status}`} role="listitem" key={row.pattern.id} data-qa="forecast-row">
              <span class="lb"><b>{label.title}</b> <span>· {label.sub}</span></span>
              <span class="bs num" title={`Per training map: ${per}`}>{row.pattern.k}/{row.pattern.n}</span>
              <span class="scale">
                {row.band
                  ? <BandScale N={row.N} lo={row.band.lo} hi={row.band.hi} expected={row.expected} actual={row.actual} width={520} />
                  : <span class="note">{voidReason(row.pattern)}</span>}
              </span>
              {statusGlyph(row)}
            </div>
          );
        })}
      </div>
      <div class="fc-foot">
        <span class="lg"><svg width="30" height="12" aria-hidden="true"><rect x="1" y="1" width="28" height="10" rx="5" fill="rgba(217,89,38,.22)" stroke="rgba(217,89,38,.75)" /></svg> {band}% band</span>
        <span class="lg"><svg width="8" height="14" aria-hidden="true"><line x1="4" x2="4" y1="0" y2="14" stroke="var(--opp)" stroke-width="2" /></svg> expected</span>
        <span class="lg"><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5.5" fill="var(--c9)" stroke="#dbe9fb" stroke-width="1.5" /></svg> what happened</span>
        <span class="fc-sum">{bandFooter(bt.score)}</span>
      </div>
    </Panel>
  );
}

function ChangedPanel({ view, homeName }: { view: BacktestView; homeName: string }) {
  const { bt, side } = view;
  const cal = calibration.value;
  return (
    <Panel class="bt-dv" scroll cap={`What changed against ${homeName}`} data-qa="what-changed">
      <div class="dv-list">
        {bt.score.misses.length === 0 && <p class="note">Every forecast landed inside its band: they played {mapLabel(view.shard.map)} as before.</p>}
        {bt.score.misses.map((row) => {
          const label = patternLabel(row.pattern, side);
          return (
            <div class="dv-row" key={row.pattern.id}>
              <div>
                <div class="dv-t">{label.title}</div>
                <div class="note">{expectationLine(row)} · chance {row.tail < 0.01 ? 'under 1%' : `${Math.round(row.tail * 100)}%`} if nothing had changed</div>
              </div>
              <div class={`dv-n num ${row.status}`}>{row.actual}<small> /{row.N}</small></div>
            </div>
          );
        })}
      </div>
      <AlertCard view={view} />
      <div class="dv-foot">
        <div class={['model-check', cal.state === 'ready' ? 'with-fig' : ''].filter(Boolean).join(' ')} data-qa="model-check">
          {cal.state === 'ready' && <CalibrationFigure summary={cal.data} />}
          <div>
            <span class="cap">Model check</span>
            {cal.state === 'ready'
              ? <>
                  <p><RichText value={modelCheck(cal.data)} /></p>
                  <p class="note">Every eligible past map of every team, backtested like this one. Dashed diagonal = calibrated; green box = the 75–85 % target. The curve is randomised coverage ({coverage80(cal.data)} at the 80% level): a count on a band's edge counts only by the probability the edge carries.</p>
                </>
              : <p class="note">{cal.state === 'loading' ? 'Loading the corpus calibration…' : 'The corpus calibration is written by npm run prep (data/calibration.json); this build does not have it.'}</p>}
          </div>
        </div>
        <p class="note">{independenceNote()}</p>
      </div>
    </Panel>
  );
}

/** The calibration curve's 80 % point ("78.7%"), the randomised coverage the figure draws. */
function coverage80(c: { coverage: { level: number; observed: number }[] }): string {
  const p = c.coverage.find((x) => Math.abs(x.level - 0.8) < 1e-9);
  return p ? `${Math.round(p.observed * 1000) / 10}%` : '–';
}

function AlertCard({ view }: { view: BacktestView }) {
  const { bt, side } = view;
  const N = bt.score.targetRounds.length;
  const pos = Math.max(1, Math.min(N, Number(useParam('rnd', String(N))) || N));
  const step = bt.replay.steps[pos - 1];
  const fired = bt.replay.first && bt.replay.first.after <= pos ? bt.replay.first : undefined;
  const others = (step?.alerts ?? []).filter((a) => a.pattern.id !== fired?.pattern.id);
  if (!fired) {
    return (
      <div class="alert calm" role="status">
        <div class="k">Between-maps alert · after round {pos}</div>
        <div class="c">{pos < 6 ? `Watching: alerts start after round 6 (${pos} played)` : bt.replay.first ? 'No alert yet' : 'No alert in this half'}</div>
        <div class="d">{pos >= N && !bt.replay.first ? noAlertText() : alertBody()}</div>
      </div>
    );
  }
  return (
    <div class="alert" role="status">
      <div class="k">{alertCaption(fired)}</div>
      <div class="c">{alertTitle(fired, side)}</div>
      <div class="d">{alertBody()}</div>
      {others.length > 0 && (
        <div class="d more">Also outside after round {pos}: {others.map((a) => `${patternLabel(a.pattern, side).short} ${a.count} of ${a.n}`).join(' · ')}</div>
      )}
    </div>
  );
}

function roundFlags(r: ShardRound): { text: string; cls: string }[] {
  const out: { text: string; cls: string }[] = [];
  if (r.opHolders.length) out.push({ text: 'Operator', cls: 'op' });
  if (r.fk) out.push(r.fk.by === 'us' ? { text: 'their pick', cls: 'them' } : { text: 'your pick', cls: 'you' });
  return out;
}

function RoundsStrip({ view, homeName }: { view: BacktestView; homeName: string }) {
  const { bt, shard, side } = view;
  const N = bt.score.targetRounds.length;
  const rnd = Number(useParam('rnd', String(N))) || N;
  const pos = Math.max(1, Math.min(N, rnd));
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      const cur = Number(new URLSearchParams(location.hash.split('?')[1] ?? '').get('rnd') ?? N) || N;
      if (cur >= N) { setPlaying(false); return; }
      setParam('rnd', String(cur + 1), { replace: true });
    }, 650);
    return () => clearInterval(id);
  }, [playing, N]);
  const homeSide = flip(side);
  const firstHalf = useMemo(() => shard.rounds[bt.score.targetRounds[0]!]!.r <= 12, [bt, shard]);
  const play = () => {
    if (!playing && pos >= N) setParam('rnd', '1', { replace: true });
    setPlaying(!playing);
  };
  return (
    <Panel class="bt-strip" data-qa="rounds-strip">
      <div class="strip-head">
        <div class="cap strong">The {N} rounds · {homeName} {sideLabel(homeSide)}, {firstHalf ? 'first' : 'second'} half</div>
        <div class="note">first kill · plant · flags</div>
        <div class="replay">
          <button type="button" class="btn-icon" onClick={play} aria-label={playing ? 'Pause the replay' : 'Replay the half round by round'}>
            <Glyph kind={playing ? 'pause' : 'play'} size={12} />
          </button>
          <span class="note">Replay</span>
          <input
            type="range" min={1} max={N} step={1} value={pos} aria-label="Rounds of the half played"
            onInput={(e) => { setPlaying(false); setParam('rnd', String((e.currentTarget as HTMLInputElement).value), { replace: true }); }}
          />
          <span class="num pos">after R{shard.rounds[bt.score.targetRounds[pos - 1]!]!.r}</span>
        </div>
      </div>
      <div class="rounds" style={{ gridTemplateColumns: `repeat(${N}, minmax(0, 1fr))` }}>
        {bt.score.targetRounds.map((ri, i) => {
          const r = shard.rounds[ri]!;
          const homeWon = !r.won;
          const fk = r.fk;
          const alertHere = bt.replay.first && bt.replay.first.after === i + 1;
          return (
            <div class={['rd', homeWon ? 'won' : 'lost', i >= pos ? 'future' : '', alertHere ? 'alert-here' : ''].filter(Boolean).join(' ')} key={ri}>
              <div class="top">
                <span class="no num">R{r.r}</span>
                <button
                  type="button" class="rd-play" data-qa="replay-open"
                  aria-label={`Replay R${r.r}${fk ? ` from the first kill at ${clock(fk.t)}` : ''}`} title={`Replay R${r.r} on the map`}
                  onClick={() => openReplay({ team: shard.team, map: shard.map, key: shard.games[r.g]!.key, r: r.r }, fk?.t)}
                ><Glyph kind="play" size={9} /></button>
                <span class={`res ${homeWon ? 'w' : 'l'}`}>{homeWon ? 'WON' : 'LOST'}</span>
              </div>
              <div class="who">{fk ? fk.killer : 'no kill'}</div>
              <div class="where">{fk ? `${fk.zone ?? '?'} · ${clock(fk.t)}` : ''}</div>
              <div class="dim">{r.plant ? `planted ${r.plant.site} ${clock(r.plant.t)}` : 'no plant'}</div>
              <div class="fl">{roundFlags(r).map((f) => <span class={`f ${f.cls}`} key={f.text}>{f.text}</span>)}</div>
              {alertHere && <div class="alert-pin" title="The between-maps alert fires after this round">alert</div>}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
