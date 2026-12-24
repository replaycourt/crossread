// From D's matchup (both teams cut to the scope) to what the Board draws: the window-independent base (Read,
// collision, calls, clock histogram), the window-dependent setups, and the map scene. Pure: no DOM, no signals, so
// the Board, the Brief's print map (parts.tsx) and tests derive the same numbers.
import type { Baselines, FeaturedBacktest, MapGeometry, TeamMapShard } from '../../../shared/contract/index.ts';
import type { ClockWindow } from '../../app/route.ts';
import { COLOR, PLAYER_COLORS, PLAYER_OTHER } from '../../ui/tokens.ts';
import type { Scene, SceneCast, SceneLine, ScenePoint, SceneSetup } from '../../map/scene.ts';
import {
  castTimes, clockRegions, collisionRows, contacts, findCollision, findSetups, histogram, lastMeeting, openingKills,
  pickSetups, plants, readCounts, regionOfZone, sliceWindow, sortedCasts, weaponKills, windowCasts,
  type CastPoint, type ClockRow, type Collision, type ContactPoint, type KillPoint, type LastMeeting, type PlantPoint,
  type ReadCounts, type Scoped, type Setup,
} from './model.ts';
import { collisionSetup, readView, setupLine, type ReadView } from './read.ts';
import { counterCards, topCalls, type Call } from '../../../shared/calls/counters.ts';
import { fmtClock } from '../../ui/format.ts';
import { leagueView, metricNote, setupKey, setupNote, type LeagueNote, type LeagueView } from './league.ts';
import { callMark, metricMark, setupMark, trackFrom, type Track, type TrackMark } from './track.ts';
import type { SideReadability } from '../../../shared/backtest/readability.ts';
import { THEM_VIEW, recordMark, setupRecord, type Voice } from './self.ts';
import { abilityLabel, phaseLabel, zonePreposition } from '../../../shared/calls/text.ts';
import { abilityInfo } from '../../../shared/abilities/catalogue.ts';

export const DEFAULT_LAYERS = { utility: true, contacts: true, plants: true, operator: false };
export type Layers = typeof DEFAULT_LAYERS;
const LAYER_KEYS: [keyof Layers, string][] = [['utility', 'util'], ['contacts', 'contact'], ['plants', 'plants'], ['operator', 'op']];

/** `layers` route param ("util,contact,plants") ↔ toggles. */
export function parseLayers(s: string | undefined): Layers {
  if (s === undefined || s === '') return { ...DEFAULT_LAYERS };
  const on = new Set(s.split(','));
  return { utility: on.has('util'), contacts: on.has('contact'), plants: on.has('plants'), operator: on.has('op') };
}

export function formatLayers(l: Layers): string {
  const s = LAYER_KEYS.filter(([k]) => l[k]).map(([, v]) => v).join(',');
  return s || 'none';
}

/** The window the collision label uses: buy phase to 0:15 (stable while the clock plays). */
export const CALL_WINDOW: ClockWindow = { from: -30, to: 15 };

export interface BoardInput {
  geometry: MapGeometry;
  /** Scoped teams with their colour lookup (D's TeamScope satisfies this). */
  home: Scoped & { team: { id: string; name: string } };
  opp: Scoped & { team: { id: string; name: string; lineup: { name: string }[]; circuit?: string }; colorOf?: (p: string) => string };
}

/**
 * Files the Board reads besides the matchup, when the build has them: the map's league baselines (league rate next to
 * a habit) and the featured frozen brief of this exact matchup and side (track record). Loaded by extras.ts.
 */
export interface BoardExtras {
  baselines?: Baselines | undefined;
  featured?: FeaturedBacktest | undefined;
  /** "Scout yourself" (self.ts): the scouted team is the home team, and its own frozen briefs give the setup records. */
  voice?: Voice | undefined;
  /** The scouted team's readability on this map and side (data/t/<team>/readability.json), in the self view. */
  self?: SideReadability | undefined;
}

export const NO_EXTRAS: BoardExtras = {};

export interface BoardBase {
  input: BoardInput;
  ourContacts: ContactPoint[];
  theirFk: KillPoint[];
  rows: ClockRow[];
  collision: Collision | undefined;
  collisionSetup: Setup | undefined;
  /** Plants of the attacking side ("your plants" when we attack). */
  plantPts: PlantPoint[];
  plantsOurs: boolean;
  plantShard: TeamMapShard;
  ops: KillPoint[];
  oppRead: ReadCounts;
  homeRead: ReadCounts;
  meeting: LastMeeting | undefined;
  read: ReadView;
  /** Three calls from C's calls engine (src/shared/calls/, SPEC §5.3): the same calls as the Counters cards. */
  calls: Call[];
  bins: number[];
  callSetups: Setup[];
  colourOf: (player: string) => string;
  /** The opponent's casts in scope sorted by time (windows are binary-search slices). */
  sorted: CastPoint[];
  /** The other teams on this map and side (undefined without baselines in the build). */
  league: LeagueView | undefined;
  /** The featured backtest of this matchup scored on its target map (undefined for every other matchup). */
  track: Track | undefined;
  /** League note and backtest mark per Read tile (same order as read.tiles). */
  tileNotes: (LeagueNote | undefined)[];
  tileMarks: (TrackMark | undefined)[];
  /** League note and backtest mark of a setup (memoised per setup). */
  noteOf: (s: Setup) => LeagueNote | undefined;
  markOf: (s: Setup) => TrackMark | undefined;
  callMarkOf: (c: Call) => TrackMark | undefined;
  /** Window-independent scene parts (built once per scope). */
  stat: { contacts: ScenePoint[]; plants: ScenePoint[]; opKills: SceneLine[]; plantColour: string; contactColour: string; collision?: Scene['collision'] };
  /** Who "they" and "you" are in the sentences (the self view swaps them). */
  voice: Voice;
}

export function deriveBase(input: BoardInput, extras: BoardExtras = NO_EXTRAS): BoardBase {
  const { geometry: geo, home, opp } = input;
  const voice = extras.voice ?? THEM_VIEW;
  const league = extras.baselines ? leagueView(extras.baselines, opp, opp.team.circuit ?? '') : undefined;
  const track = !voice.self && extras.featured && extras.featured.side === opp.side ? trackFrom(extras.featured, opp.shard) : undefined;
  const marks = new Map<string, TrackMark | undefined>();
  const notes = new Map<string, LeagueNote | undefined>();
  const setupMemo = (s: Setup) => `${s.id}|${s.n}|${s.N}|${s.casts.length}|${s.casts[0]?.i ?? -1}`;
  const regions = clockRegions(geo);
  const ourContacts = contacts(home, geo.callouts);
  const theirFk = openingKills(opp, geo.callouts);
  const rows = collisionRows(ourContacts, theirFk, regions);
  const collision = findCollision(ourContacts, theirFk, regions);
  const callSetups = pickSetups(findSetups(opp, windowCasts(opp, CALL_WINDOW), geo.callouts));
  const cSetup = collisionSetup(collision, callSetups, (s) => regionOfZone(geo.callouts, s.zone));
  const plantsOurs = home.side === 'atk';
  const attack = plantsOurs ? home : opp;
  const oppRead = readCounts(opp);
  const homeRead = readCounts(home);
  const meeting = lastMeeting(opp.shard, home.team.id, opp.side);
  const read = readView(oppRead, meeting, home.team.name, voice);
  const order = opp.team.lineup.map((p) => p.name);
  const colourOf = opp.colorOf ?? ((p: string) => PLAYER_COLORS[order.indexOf(p)] ?? PLAYER_OTHER);
  return {
    input, ourContacts, theirFk, rows, collision, collisionSetup: cSetup,
    plantPts: plants(attack), plantsOurs, plantShard: attack.shard,
    ops: weaponKills(opp), oppRead, homeRead, meeting,
    read,
    // the calls are the home team's against the opponent: the self view shows the scouted team's own habits instead
    calls: voice.self ? [] : topCalls(counterCards({
      opp: { id: opp.team.id, name: opp.team.name, shard: opp.shard, rounds: opp.rounds },
      home: { id: home.team.id, name: home.team.name, shard: home.shard, rounds: home.rounds },
      side: opp.side,
      callouts: geo.callouts,
      sites: geo.sites,
    })),
    bins: histogram(castTimes(opp)),
    callSetups,
    colourOf,
    sorted: sortedCasts(opp),
    league, track,
    tileNotes: read.tiles.map((t) => metricNote(league, t.metric, [t.n, t.N])),
    tileMarks: read.tiles.map((t) => metricMark(track, t.metric)),
    noteOf: (s) => {
      const k = setupMemo(s);
      if (!notes.has(k)) notes.set(k, setupNote(league, s, opp));
      return notes.get(k);
    },
    markOf: (s) => {
      if (!voice.self) return setupMark(track, s, opp.shard);
      const k = setupMemo(s);
      if (!marks.has(k)) marks.set(k, recordMark(setupRecord(extras.self, s, opp.shard), habitWords(s, opp.shard)));
      return marks.get(k);
    },
    callMarkOf: (c) => callMark(track, c),
    stat: staticScene(collision, collisionText(collision, cSetup, voice), ourContacts, plants(attack), weaponKills(opp), plantsOurs, voice),
    voice,
  };
}

/** "Toxic Screen across A Sewer, buy phase": the habit a setup stands for (its most common zone and phase). */
export function habitWords(s: Setup, shard: TeamMapShard): string {
  const { zone, phase } = setupKey(s, shard);
  return `${abilityLabel(s.ability)} ${zonePreposition(abilityInfo(s.ability)?.kind)} ${zone}, ${phaseLabel(phase)}`;
}

function staticScene(c: Collision | undefined, ct: { title: string; sub: string } | undefined, ours: readonly ContactPoint[], plantPts: readonly PlantPoint[], ops: readonly KillPoint[], plantsOurs: boolean, v: Voice): BoardBase['stat'] {
  // blue stays Cloud9's: in the self view the first contacts are the opponent's (orange) and the plants follow
  // whoever attacks
  return {
    contacts: ours.map((k) => ({ id: String(k.round), x: k.x, y: k.y, t: k.t })),
    plants: plantPts.map((k) => ({ id: String(k.round), x: k.x, y: k.y, t: k.t })),
    opKills: opLines(ops),
    plantColour: plantsOurs !== v.self ? COLOR.c9Ink : COLOR.oppInk,
    contactColour: v.self ? COLOR.opp : COLOR.c9,
    ...(c && ct ? { collision: { x: c.cx, y: c.cy, rx: c.rx, ry: c.ry, ...ct } } : {}),
  };
}

/** The base with one player's utility and Operator kills on the map and the clock; the team-level numbers stay. */
export function onlyPlayer(base: BoardBase, player: string): BoardBase {
  const sorted = base.sorted.filter((c) => c.player === player);
  const ops = base.ops.filter((k) => k.killer === player);
  return { ...base, sorted, bins: histogram(sorted.map((c) => c.t)), ops, stat: { ...base.stat, opKills: opLines(ops) } };
}

function opLines(ops: readonly KillPoint[]): SceneLine[] {
  return ops.map((k, i) => ({ id: String(i), x0: k.kx!, y0: k.ky!, x1: k.vx!, y1: k.vy!, t: k.t }));
}

export interface WindowUtil {
  casts: CastPoint[];
  setups: Setup[];
  /** The same, as map scene parts (built once per window step, reused by every frame inside it). */
  sceneSetups: SceneSetup[];
  sceneCasts: SceneCast[];
}

export function deriveWindow(base: BoardBase, w: ClockWindow): WindowUtil {
  const casts = sliceWindow(base.sorted, w);
  const setups = pickSetups(findSetups(base.input.opp, casts, base.input.geometry.callouts));
  const members = new Set<number>();
  for (const s of setups) for (const c of s.casts) members.add(c.i);
  const sceneSetups: SceneSetup[] = setups.map((s, i) => {
    const note = base.noteOf(s);
    const league = note && note.clear !== 'none' ? note.text : undefined;
    const mark = base.markOf(s);
    return {
    id: s.id, num: i + 1, colour: base.colourOf(s.player), x: s.x, y: s.y,
    title: `${s.player} · ${s.name}`, sub: setupLine(s, !!league), subShort: `${s.n}/${s.N} · ${s.tMed < 0 ? 'buy phase' : fmtClock(s.tMed)}`, method: s.method,
    ...(league ? { league, leagueClear: note!.clear !== 'level' } : {}),
    ...(mark ? { badge: { status: mark.status, text: mark.text, short: mark.short } } : {}),
    ...((s.method === 'calibrated' || s.method === 'borrowed') && s.r80 ? { halo: { r: s.r80, dashed: s.dashed } } : {}),
    ...(s.wall ? { wall: s.wall } : {}),
    casts: s.casts.map((k) => ({ cx: k.cx, cy: k.cy, lx: k.lx ?? k.cx, ly: k.ly ?? k.cy })),
    };
  });
  const sceneCasts: SceneCast[] = [];
  for (const k of casts) {
    if (members.has(k.i) || k.method === 'none') continue;
    sceneCasts.push({ cx: k.cx, cy: k.cy, ...(k.lx !== undefined && k.ly !== undefined ? { lx: k.lx, ly: k.ly } : {}), colour: base.colourOf(k.player), method: k.method });
  }
  return { casts, setups, sceneSetups, sceneCasts };
}

/** Window steps for the setups: 0.5 s. Playback moves the window every frame; setups are re-clustered 8 times a second. */
export const WINDOW_STEP_S = 0.5;

/** deriveWindow memoised on the window rounded to WINDOW_STEP_S (small LRU). */
export function windowCache(base: BoardBase, size = 48): (w: ClockWindow) => WindowUtil {
  const cache = new Map<string, WindowUtil>();
  return (w) => {
    const q = (t: number) => Math.round(t / WINDOW_STEP_S) * WINDOW_STEP_S;
    const qw = { from: q(w.from), to: q(w.to) };
    const key = `${qw.from}|${qw.to}`;
    let u = cache.get(key);
    if (u) {
      cache.delete(key);
      cache.set(key, u);
      return u;
    }
    u = deriveWindow(base, qw);
    cache.set(key, u);
    if (cache.size > size) cache.delete(cache.keys().next().value!);
    return u;
  };
}

export function collisionText(c: Collision | undefined, s: Setup | undefined, v: Voice = THEM_VIEW): { title: string; sub: string } | undefined {
  if (!c) return undefined;
  const theirs = s ? `${v.s.poss} ${s.name} ${s.tMed < 0 ? 'in buy phase' : fmtClock(s.tMed)}` : `${v.s.poss} first kill ${fmtClock(c.theirMed)}`;
  return { title: `Collision · ${c.zones.join(' to ')}`, sub: `${theirs} · ${v.o.poss} contact ${fmtClock(c.ourMed)}` };
}

/** The map scene for a window: static parts by reference, the window's setups, the window itself. */
export function buildScene(base: BoardBase, util: WindowUtil, w: ClockWindow, layers: Layers): Scene {
  return { ...base.stat, layers, setups: util.sceneSetups, casts: util.sceneCasts, window: [w.from, w.to] };
}

/**
 * The short view's scene: the numbered markers and our first contacts, and one name on the map. That is the collision,
 * or their first setup when the two teams meet nowhere.
 */
export function buildShortScene(base: BoardBase, util: WindowUtil, w: ClockWindow): Scene {
  return { ...base.stat, layers: SHORT_LAYERS, chipIds: shortChips(base), setups: util.sceneSetups, casts: [], window: [w.from, w.to] };
}
/** The setup the short view names without a collision: the first of the default window, whatever the clock shows. */
export function shortSetup(base: BoardBase): Setup | undefined {
  return base.collision ? undefined : base.callSetups[0];
}

// one array per base: the map lays its names out again only when the array changes, not on every playback frame
const chipsOf = new WeakMap<BoardBase, readonly string[]>();
function shortChips(base: BoardBase): readonly string[] {
  let ids = chipsOf.get(base);
  if (!ids) {
    const lead = shortSetup(base);
    ids = lead ? [lead.id] : [];
    chipsOf.set(base, ids);
  }
  return ids;
}
const SHORT_LAYERS: Layers = { utility: true, contacts: true, plants: false, operator: false };

/** The clock window in words: "buy-phase and 0:00–0:15", "0:15–0:30", "1:20–1:40+". */
export function windowWords(w: ClockWindow): string {
  const end = (t: number) => (t >= 100 ? '1:40+' : fmtClock(t));
  if (w.from <= -30) return w.to <= 0 ? 'buy-phase' : `buy-phase and 0:00–${end(w.to)}`;
  if (w.from < 0) return `late buy-phase to ${end(w.to)}`;
  return `${fmtClock(w.from)}–${end(w.to)}`;
}

/** Caption of the round clock. */
export function clockCaption(base: BoardBase, util: WindowUtil, w: ClockWindow): string {
  return `Showing ${base.voice.s.poss} ${windowWords(w)} utility · ${util.casts.length.toLocaleString('en-US')} casts in ${base.input.opp.rounds.length} rounds, binned by 5 s`;
}
