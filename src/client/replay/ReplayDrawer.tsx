// The round replay (SPEC §2.8): one round over time on the true-to-scale map, opened from any receipt's ▶. Events
// only: casts appear at their time (cast spot → estimated landing with its halo, wall line or placed point, the Board's
// glyphs), kills as killer → victim lines with ✕, first contacts ●, the plant ◆, a kill feed, the map's round strip.
// Players are never drawn between events (GRID has no movement track), and the panel says so.
// Keys: Space plays or pauses, ←/→ jump to the previous / next event, Home / End, Esc closes (the app's drawer stack).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { abilityInfo } from '../../shared/abilities/catalogue.ts';
import { mapLabel, sideLabel } from '../../shared/calls/text.ts';
import { geometry, index, shard, teamById } from '../app/data.ts';
import { scope, setParams } from '../app/store.ts';
import { MapView, type TipContent } from '../map/MapView.tsx';
import type { Hit, Scene, SceneRound } from '../map/scene.ts';
import { COLOR, ChipGroup, Drawer, Glyph, Skeleton, Tag, fmtClock, fmtDate, fmtMetres, fmtRoundTime as clockOf } from '../ui/index.ts';
import { formatAt, type ReplayRef } from './link.ts';
import { aliveAt, buildReplay, lastEventAt, stepTime, winWords, type ReplayEvent, type RoundReplay, type TeamIx } from './model.ts';
import { closeReplay, switchReplay } from './open.ts';
import './replay.css';

/** The other team when neither side of the round is Cloud9 or the scouted opponent. */
const NEUTRAL = '#9fb0c4';
const SPEEDS = [
  { value: '1', label: '1×' },
  { value: '2', label: '2×' },
  { value: '4', label: '4×' },
] as const;

// stable scene parts: the map lays its overlay out again only when these change, never per frame
const NO_LAYERS = { utility: false, contacts: false, plants: false, operator: false };
const EMPTY: never[] = [];
const WINDOW: [number, number] = [-30, 100];

/** Blue stays Cloud9's (the matchup's home team), orange the team being scouted; a third team is neutral. */
export function teamColours(r: RoundReplay, homeId: string): [string, string] {
  const [a, b] = r.teams;
  if (a.id === homeId) return [COLOR.c9, COLOR.opp];
  if (b.id === homeId) return [COLOR.opp, COLOR.c9];
  return [COLOR.opp, NEUTRAL];
}

function roundScene(r: RoundReplay, colours: [string, string], t: number, focus: string | undefined): SceneRound {
  return {
    t,
    focus,
    casts: r.casts.map((c) => ({
      id: c.id, t: c.t, cx: c.cx, cy: c.cy, method: c.method, dashed: c.dashed, colour: colours[c.team],
      ...(c.lx !== undefined && c.ly !== undefined ? { lx: c.lx, ly: c.ly } : {}), ...(c.r80 !== undefined ? { r80: c.r80 } : {}),
    })),
    kills: r.kills.map((k) => ({
      id: k.id, t: k.t, colour: colours[k.team], first: k.first,
      ...(k.kx !== undefined && k.ky !== undefined ? { kx: k.kx, ky: k.ky } : {}), ...(k.vx !== undefined && k.vy !== undefined ? { vx: k.vx, vy: k.vy } : {}),
    })),
    contacts: r.contacts.map((c) => ({ id: c.id, t: c.t, x: c.x, y: c.y, colour: colours[c.team] })),
    ...(r.plant ? { plant: { id: r.plant.id, t: r.plant.t, x: r.plant.x, y: r.plant.y, colour: colours[r.plant.team] } } : {}),
  };
}

const castHow = (method: string, r80: number | undefined) =>
  method === 'wall' ? 'wall line along the aim, nominal length'
    : method === 'placed' ? 'placed a fixed distance along the aim'
      : method === 'none' ? 'cast spot only: aimed on the map or self, never a fake point'
        : `estimated landing; halo = P80 error ${r80 ? fmtMetres(r80) : '–'}${method === 'borrowed' ? ', borrowed calibration' : ''}`;

export function ReplayDrawer({ refr, at }: { refr: ReplayRef; at: number | undefined }) {
  const idx = index.value;
  // a link to a team or map this build does not have (stale or hand-edited) requests nothing
  const listed = idx.state === 'ready' && !!teamById(refr.team)?.maps[refr.map];
  const main = listed ? shard(refr.team, refr.map) : undefined;
  const geo = listed ? geometry(refr.map) : undefined;
  const mainTeam = teamById(refr.team);
  const game = main?.state === 'ready' ? main.data.games.find((g) => g.key === refr.key) : undefined;
  // the opponent's shard only when the build lists that team on this map (no request that could 404)
  const otherId = game?.opp;
  const otherListed = !!otherId && !!teamById(otherId)?.maps[refr.map];
  const other = otherListed ? shard(otherId!, refr.map) : undefined;
  const otherReady = !other || other.state !== 'loading';
  const replay = useMemo(
    () => (main?.state === 'ready' && otherReady ? buildReplay(main.data, refr, other?.state === 'ready' ? other.data : undefined, mainTeam?.name ?? refr.team) : undefined),
    [main, other, otherReady, refr.team, refr.map, refr.key, refr.r, mainTeam],
  );
  const width = Math.min(1180, Math.max(760, (typeof window === 'undefined' ? 1366 : window.innerWidth) - 180));
  const title = replay
    ? <span class="rp-title">R{replay.r} · <span class="rp-tn">{replay.teams[0].name}</span> <span class="rp-vs">vs</span> <span class="rp-tn">{replay.teams[1].name}</span></span>
    : `Round ${refr.r}`;
  const nav = replay ? <RoundNav r={replay} refr={refr} /> : null;
  return (
    <Drawer open onClose={closeReplay} cap={<>Round replay · {mapLabel(refr.map)}{game ? ` · ${fmtDate(game.date)}` : ''}</>} title={title} width={width} actions={nav} qa="replay">
      {main?.state === 'ready' && geo?.state === 'ready' && replay
        ? <ReplayBody key={`${refr.key}|${refr.r}`} r={replay} geo={geo.data} at={at} homeId={scope.value.home} />
        : idx.state === 'loading' || main?.state === 'loading' || geo?.state === 'loading' || !otherReady
          ? <div class="rp-loading"><Skeleton w="100%" h={420} r={12} /></div>
          : main?.state === 'error' ? <p class="note">The round could not be loaded: {main.message}</p>
            : geo?.state === 'error' ? <p class="note">The map could not be loaded: {geo.message}</p>
              : <p class="note">This round is not in this build's data.</p>}
    </Drawer>
  );
}

function RoundNav({ r, refr }: { r: RoundReplay; refr: ReplayRef }) {
  const i = r.rounds.findIndex((x) => x.r === r.r);
  const prev = r.rounds[i - 1];
  const next = r.rounds[i + 1];
  return (
    <span class="rp-nav">
      <button type="button" class="icon-btn" disabled={!prev} onClick={() => prev && switchReplay({ ...refr, r: prev.r })} aria-label="Previous round" title={prev ? `R${prev.r}` : 'First round'}>
        <Glyph kind="chevron" size={14} class="rot90" />
      </button>
      <button type="button" class="icon-btn" disabled={!next} onClick={() => next && switchReplay({ ...refr, r: next.r })} aria-label="Next round" title={next ? `R${next.r}` : 'Last round'}>
        <Glyph kind="chevron" size={14} class="rot-90" />
      </button>
    </span>
  );
}

function ReplayBody({ r, geo, at, homeId }: { r: RoundReplay; geo: Parameters<typeof MapView>[0]['geo']; at: number | undefined; homeId: string }) {
  const colours = useMemo(() => teamColours(r, homeId), [r, homeId]);
  const [t, setT] = useState(() => Math.max(r.start, Math.min(r.end, at ?? r.start)));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<'1' | '2' | '4'>('2');
  const [hover, setHover] = useState<string | undefined>(undefined);
  const tRef = useRef(t);
  tRef.current = t;
  // a round switch (strip cell, ‹ ›) remounts this body: the focused control may be gone or disabled, so focus Play
  // (the drawer's trap only works while focus is inside it)
  useEffect(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body || (a as HTMLButtonElement).disabled || !a.isConnected) {
      document.querySelector<HTMLElement>('[data-qa="replay-play"]')?.focus();
    }
  }, []);

  // playback: real time × speed, stops at the end
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const next = Math.min(r.end, tRef.current + dt * Number(speed));
      setT(next);
      if (next >= r.end) { setPlaying(false); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, r]);

  // the position goes into the link when the replay rests (never per frame)
  useEffect(() => {
    if (playing) return;
    const id = setTimeout(() => setParams({ at: formatAt(tRef.current) }, { replace: true }), 250);
    return () => clearTimeout(id);
  }, [playing, t]);

  const seek = (v: number) => {
    setPlaying(false);
    setT(Math.max(r.start, Math.min(r.end, v)));
  };
  const toggle = () => {
    if (!playing && tRef.current >= r.end - 1e-6) setT(r.start);
    setPlaying(!playing);
  };
  // keys while the replay is open, wherever the focus is in it (the drawer is modal): Space, ←/→, Home / End. On the
  // window in the capture phase, so a focused button never also gets the Space; the speed radios keep their arrows.
  const keys = useRef({ toggle, seek, r });
  keys.current = { toggle, seek, r };
  useEffect(() => {
    let spaced = false;
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.altKey || e.ctrlKey || e.metaKey || (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA'))) return;
      const k = keys.current;
      const slider = el?.getAttribute('role') === 'slider';
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeReplay();
      } else if (e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        spaced = true;
        if (!e.repeat) k.toggle();
      } else if (((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && el?.getAttribute('role') !== 'radio') || (slider && (e.key === 'ArrowUp' || e.key === 'ArrowDown'))) {
        e.preventDefault();
        e.stopPropagation();
        k.seek(stepTime(k.r, tRef.current, e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : -1));
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        k.seek(e.key === 'Home' ? k.r.start : k.r.end);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ' && spaced) {
        e.preventDefault();
        spaced = false;
      }
    };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, []);

  const scene: Scene = useMemo(() => ({
    setups: EMPTY, casts: EMPTY, contacts: EMPTY, plants: EMPTY, opKills: EMPTY, layers: NO_LAYERS, window: WINDOW,
    round: roundScene(r, colours, t, hover),
  }), [r, colours, t, hover]);
  const feed = useMemo(() => r.events.filter((e) => e.kind !== 'cast'), [r]);
  const nowAt = lastEventAt(feed, t);
  const alive = aliveAt(r, t);
  const byId = useMemo(() => new Map(r.events.map((e) => [e.id, e])), [r]);
  const name = (ix: TeamIx) => r.teams[ix].name;
  const tip = (h: Hit): TipContent | undefined => {
    const e = h.kind === 'event' ? byId.get(h.id) : undefined;
    return e ? tipOf(e, r, colours) : undefined;
  };
  const casts = r.casts.length;
  const castsOther = r.casts.filter((c) => c.team === 1).length;
  return (
    <div class="rp">
      <ScoreStrip r={r} colours={colours} />
      <div class="rp-main">
        <div class="rp-map" data-qa="replay-map">
          <MapView
            geo={geo}
            scene={scene}
            tip={tip}
            onPick={(h) => { const e = h && byId.get(h.id); if (e) seek(e.t); }}
            label={`${mapLabel(r.map)}, round ${r.r} at ${clockOf(t)}: ${r.events.filter((e) => e.t <= t).length} of ${r.events.length} events so far. Events only; positions between events are not shown.`}
          />
          <p class="rp-honest" data-qa="replay-honest" title="GRID has no movement track: players exist only where an event (a cast, a kill, the first contact, the plant) put them.">Events only · positions between events are not shown</p>
        </div>
        <aside class="rp-side" aria-label="Round state and kill feed">
          <div class="rp-now">
            <div class="rp-clock num" aria-live="off">{clockOf(t)}</div>
            <div class="rp-alive" aria-label={`Alive: ${name(0)} ${alive[0]}, ${name(1)} ${alive[1]}`}>
              <AliveDots n={alive[0]} colour={colours[0]} /><span class="rp-alive-n num">{alive[0]} v {alive[1]}</span><AliveDots n={alive[1]} colour={colours[1]} />
            </div>
          </div>
          <Legend r={r} colours={colours} />
          <ol class="rp-feed" aria-label="Kill feed" data-qa="replay-feed">
            {feed.map((e, i) => {
              const state = e.t > t + 1e-9 ? 'future' : i === nowAt ? 'now' : 'past';
              return (
                <li key={e.id} class={`rp-ev rp-ev-${state}`} onMouseEnter={() => setHover(e.id)} onMouseLeave={() => setHover(undefined)}>
                  <button type="button" class="rp-ev-b" onClick={() => seek(e.t)} title={`Jump to ${clockOf(e.t)}`}>
                    <span class="rp-ev-t num">{clockOf(e.t)}</span>
                    <FeedLine e={e} r={r} colours={colours} />
                  </button>
                </li>
              );
            })}
            {feed.length === 0 && <li class="rp-ev rp-ev-past"><span class="note">No kill, contact or plant with a time in this round.</span></li>}
          </ol>
          <p class="note rp-casts">
            {casts} utility {casts === 1 ? 'cast' : 'casts'} on the map{r.teams[1].casts ? ` (${casts - castsOther} · ${castsOther})` : ''}; hover one for its player and method.
            {!r.teams[1].casts && <> {name(1)}'s utility is not in this build.</>}
          </p>
        </aside>
      </div>
      <Transport r={r} t={t} colours={colours} playing={playing} onToggle={toggle} onSeek={seek} speed={speed} onSpeed={setSpeed} />
    </div>
  );
}

function AliveDots({ n, colour }: { n: number; colour: string }) {
  return (
    <span class="rp-dots" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => <span key={i} class={i < n ? 'on' : ''} style={i < n ? { background: colour } : undefined} />)}
    </span>
  );
}

function teamChip(r: RoundReplay, ix: TeamIx, colours: [string, string]): ComponentChildren {
  return <span class="rp-team"><Glyph kind="dot" color={colours[ix]} size={11} />{r.teams[ix].name}</span>;
}

function FeedLine({ e, r, colours }: { e: ReplayEvent; r: RoundReplay; colours: [string, string] }) {
  if (e.kind === 'kill') {
    const k = e.kill;
    return (
      <span class="rp-ev-x">
        <Glyph kind="kill" color={colours[k.team]} size={11} />
        <b>{k.killer}</b><span class="rp-arrow" aria-hidden="true">→</span><span>{k.victim}</span>
        <span class="rp-w">{weaponWord(k.weapon)}</span>
        {k.first && <Tag kind="plain">first kill</Tag>}
      </span>
    );
  }
  if (e.kind === 'plant') {
    return <span class="rp-ev-x"><Glyph kind="plant" color={colours[e.plant.team]} size={12} /><b>{e.plant.by}</b> planted {e.plant.site === '?' ? 'the spike' : e.plant.site}</span>;
  }
  if (e.kind === 'contact') {
    return <span class="rp-ev-x"><Glyph kind="contact" color={colours[e.contact.team]} size={12} />{r.teams[e.contact.team].name} first contact<span class="rp-w">{e.contact.zone}</span></span>;
  }
  return null;
}

function weaponWord(w: string): string {
  const a = abilityInfo(w);
  return a ? a.name : w.charAt(0).toUpperCase() + w.slice(1);
}

function tipOf(e: ReplayEvent, r: RoundReplay, colours: [string, string]): TipContent {
  if (e.kind === 'cast') {
    const c = e.cast;
    return { title: `${c.player} · ${c.name}`, colour: colours[c.team], lines: [`${clockOf(c.t)} · ${c.zone}`, castHow(c.method, c.r80), r.teams[c.team].name] };
  }
  if (e.kind === 'kill') {
    const k = e.kill;
    return { title: `${k.killer} → ${k.victim}`, colour: colours[k.team], lines: [`${clockOf(k.t)} · ${weaponWord(k.weapon)}`, ...(k.first ? ['First kill of the round'] : []), `${r.teams[k.team].name} kill`] };
  }
  if (e.kind === 'contact') {
    const c = e.contact;
    return { title: `${r.teams[c.team].name} first contact`, colour: colours[c.team], lines: [`${clockOf(c.t)} · ${c.zone}`, 'First damage or kill between the teams involving this team'] };
  }
  return { title: `Plant · ${e.plant.site === '?' ? 'site unclear' : `site ${e.plant.site}`}`, colour: colours[e.plant.team], lines: [`${e.plant.by} · ${fmtClock(e.plant.t)}`] };
}

function Legend({ r, colours }: { r: RoundReplay; colours: [string, string] }) {
  return (
    <div class="rp-legend" aria-label="Legend">
      {teamChip(r, 0, colours)}
      {teamChip(r, 1, colours)}
      <span class="rp-key"><Glyph kind="kill" color="var(--ink-2)" size={10} />kill</span>
      <span class="rp-key"><Glyph kind="contact" color="var(--ink-2)" size={11} />first contact</span>
      <span class="rp-key"><Glyph kind="plant" color="var(--ink-2)" size={11} />plant</span>
      <span class="rp-key"><svg width="16" height="12" aria-hidden="true"><circle cx="8" cy="6" r="5" fill="none" stroke="var(--ink-3)" stroke-dasharray="2 2" /><circle cx="8" cy="6" r="2" fill="var(--ink-2)" /></svg>est. landing</span>
    </div>
  );
}

function ScoreStrip({ r, colours }: { r: RoundReplay; colours: [string, string] }) {
  const sides = r.teams.map((x) => sideLabel(x.side));
  return (
    <div class="rp-strip" data-qa="replay-score">
      <div class="rp-score">
        <span class="rp-st">{teamChip(r, 0, colours)}<span class="cap">{sides[0]}</span></span>
        <span class="rp-sc num" aria-label={`Score after this round: ${r.after[0]} to ${r.after[1]}`}>{r.after[0]}<span class="rp-sep">:</span>{r.after[1]}</span>
        <span class="rp-st right"><span class="cap">{sides[1]}</span>{teamChip(r, 1, colours)}</span>
      </div>
      <div class="rp-res note">
        R{r.r} won by <b style={{ color: colours[r.winner] === NEUTRAL ? 'var(--ink)' : colours[r.winner] === COLOR.c9 ? 'var(--c9-ink)' : 'var(--opp-ink)' }}>{r.teams[r.winner].name}</b> · {winWords(r.winType)} · {r.before[0]}:{r.before[1]} before
        {r.flagged && <> <Tag kind="flagged" /></>}
        {r.supplementHz === 1 && <> <Tag kind="est" title="1 Hz supplement: every landing halo is drawn dashed">1 Hz</Tag></>}
      </div>
      <div class="rp-cells" role="group" aria-label="Rounds of the map">
        {r.rounds.map((x) => (
          <button
            type="button" key={x.r}
            class={['rp-cell', x.r === r.r ? 'on' : '', x.r === 13 || x.r === 25 ? 'half' : ''].filter(Boolean).join(' ')}
            style={{ background: x.r === r.r ? undefined : colours[x.winner] }}
            title={`R${x.r}: won by ${r.teams[x.winner].name}`}
            aria-label={`Round ${x.r}, won by ${r.teams[x.winner].name}${x.r === r.r ? ' (this round)' : ''}`}
            aria-current={x.r === r.r ? 'true' : undefined}
            onClick={() => x.r !== r.r && switchReplay({ ...r.ref, r: x.r })}
          >
            {x.r === r.r && <span style={{ background: colours[x.winner] }} />}
          </button>
        ))}
      </div>
    </div>
  );
}

function Transport({ r, t, colours, playing, onToggle, onSeek, speed, onSpeed }: {
  r: RoundReplay; t: number; colours: [string, string]; playing: boolean; onToggle: () => void; onSeek: (t: number) => void;
  speed: '1' | '2' | '4'; onSpeed: (s: '1' | '2' | '4') => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const pad = 10;
  // the buy phase gets at most a fifth of the track (few events, often long); the round from 0:00 the rest
  const span = Math.max(1, w - 2 * pad);
  const bw = r.start < 0 ? Math.min(0.2, -r.start / (r.end - r.start)) : 0;
  const x = (v: number) => (v < 0 ? pad + ((v - r.start) / -r.start) * bw * span : pad + bw * span + (v / r.end) * (1 - bw) * span);
  const inv = (px: number) => {
    const f = Math.max(0, Math.min(1, (px - pad) / span));
    return f < bw ? r.start + (f / bw) * -r.start : ((f - bw) / (1 - bw)) * r.end;
  };
  const H = 46;
  const mid = 23;
  const drag = useRef(false);
  const at = (ev: PointerEvent) => {
    const rect = (ev.currentTarget as SVGElement).getBoundingClientRect();
    return inv(ev.clientX - rect.left);
  };
  const labels: number[] = [];
  for (let v = 0; v <= r.end; v += 15) labels.push(v);
  return (
    <div class="rp-transport">
      <button type="button" class="rp-play" onClick={onToggle} aria-pressed={playing} aria-label={playing ? 'Pause (Space)' : 'Play (Space)'} data-autofocus data-qa="replay-play">
        <Glyph kind={playing ? 'pause' : 'play'} size={14} />
      </button>
      <div class="rp-time num"><b>{clockOf(t)}</b><span> / {fmtClock(r.end)}</span></div>
      <div class="rp-track" ref={wrap}>
        <svg
          width={w} height={H} role="slider" tabIndex={0} aria-label="Round time (←/→ previous / next event)"
          aria-valuemin={Math.round(r.start)} aria-valuemax={Math.round(r.end)} aria-valuenow={Math.round(t)} aria-valuetext={clockOf(t)}
          onPointerDown={(ev) => { drag.current = true; (ev.currentTarget as SVGElement).setPointerCapture(ev.pointerId); onSeek(at(ev)); }}
          onPointerMove={(ev) => { if (drag.current) onSeek(at(ev)); }}
          onPointerUp={() => { drag.current = false; }}
          onPointerCancel={() => { drag.current = false; }}
        >
          {r.start < 0 && <rect x={x(r.start)} y={4} width={Math.max(0, x(0) - x(r.start))} height={H - 18} class="rp-buy" />}
          <line x1={x(r.start)} x2={x(r.end)} y1={mid} y2={mid} class="rp-axis" />
          <line x1={x(r.start)} x2={x(t)} y1={mid} y2={mid} class="rp-done" />
          {labels.map((v) => <text key={v} x={x(v)} y={H - 2} class="rp-lab" text-anchor="middle">{v === 0 ? '0:00' : fmtClock(v)}</text>)}
          {r.start < 0 && x(0) - x(r.start) > 64 && <text x={x(r.start) + 2} y={H - 2} class="rp-lab">buy phase</text>}
          {r.casts.map((c) => <line key={c.id} x1={x(c.t)} x2={x(c.t)} y1={c.team === 0 ? mid - 13 : mid + 4} y2={c.team === 0 ? mid - 4 : mid + 13} stroke={colours[c.team]} class={c.t <= t ? 'rp-tick' : 'rp-tick fut'} />)}
          {r.contacts.map((c) => <circle key={c.id} cx={x(c.t)} cy={mid} r="4" fill={colours[c.team]} class={c.t <= t ? 'rp-mk' : 'rp-mk fut'} />)}
          {r.plant && <path d={`M${x(r.plant.t)} ${mid - 6} l6 6 l-6 6 l-6 -6 Z`} fill="var(--panel)" stroke={colours[r.plant.team]} stroke-width="2" class={r.plant.t <= t ? 'rp-mk' : 'rp-mk fut'} />}
          {r.kills.map((k) => {
            const kx = x(k.t);
            return <path key={k.id} d={`M${kx - 4} ${mid - 4}L${kx + 4} ${mid + 4}M${kx + 4} ${mid - 4}L${kx - 4} ${mid + 4}`} stroke={colours[k.team]} class={k.t <= t ? 'rp-kx' : 'rp-kx fut'} />;
          })}
          <line x1={x(t)} x2={x(t)} y1={2} y2={H - 14} class="rp-head" />
          <circle cx={x(t)} cy={mid} r="6" class="rp-knob" />
        </svg>
      </div>
      <ChipGroup label="Playback speed" value={speed} options={SPEEDS} onChange={onSpeed} variant="segmented" qa="replay-speed" />
    </div>
  );
}
