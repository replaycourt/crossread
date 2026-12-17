// Feed events the round model needs, normalized from GRID events (DATA §2–§8), and the line pre-filter that decides
// what to read from each envelope line (SPEC §4.1):
// - lines without a needed event type are never decoded;
// - small lines (partial states) are JSON.parsed whole;
// - in big full-state lines only the needed keys are read (pickObject), except `round-ended-freezetime`, whose full
//   state (sides, loadouts, inventories, agents, positions) is parsed whole.
import { indexWithin, pickObject, type Pick } from '../stream/json-scan.ts';
import { revertedIdOf, scanLine, type EventSlot } from '../stream/envelope.ts';

export interface Pos {
  x: number;
  y: number;
}

export interface PlayerSnap {
  id: string;
  team: string;
  side?: string;
  pos?: Pos;
}

export interface FreezePlayer {
  id: string;
  name: string;
  agent: string;
  active: boolean;
  loadout: number;
  money: number;
  armor: number;
  items: string[];
  pos?: Pos;
}

export interface FreezeTeam {
  id: string;
  name: string;
  side: string;
  players: FreezePlayer[];
}

export interface FreezeState {
  map: string;
  bounds?: { min: Pos; max: Pos };
  patch: string;
  teams: FreezeTeam[];
}

interface Base {
  /** GRID event id (kept in memory for rollbacks only; never written). */
  id: string;
  /** GRID type without the `!`. */
  type: string;
  at: number;
  gameId?: string;
  actorId?: string;
  targetId?: string;
}

export type FeedEvent =
  | (Base & { kind: 'game-start' })
  | (Base & { kind: 'round-start'; round: number })
  | (Base & { kind: 'freeze-end'; round?: number; state: FreezeState })
  | (Base & { kind: 'round-won'; team: string; round?: number; winType?: string; score?: number })
  | (Base & { kind: 'kill'; killer: PlayerSnap; victim: PlayerSnap; weapon?: string; firstKillFlag: boolean })
  | (Base & { kind: 'damage'; attacker: PlayerSnap; victim: PlayerSnap; /** damage source names (weapon or ability id) */ sources: string[] })
  | (Base & { kind: 'cast'; player: PlayerSnap; ability: string })
  | (Base & { kind: 'plant'; player: PlayerSnap })
  | (Base & { kind: 'defuse'; player: PlayerSnap })
  | (Base & { kind: 'revert'; revertedId?: string; round?: number });

export type FeedEventKind = FeedEvent['kind'];

/** Base types the round model reads; their `!` forms are read as reverts. */
export const NEEDED_TYPES: ReadonlySet<string> = new Set([
  'series-started-game',
  'game-started-round',
  'round-ended-freezetime',
  'team-won-round',
  'player-killed-player',
  'player-damaged-player',
  'player-used-ability',
  'player-completed-plantBomb',
  'player-completed-defuseBomb',
]);

export function baseType(type: string): string {
  return type.replace('-!', '-');
}

export function isRevert(type: string): boolean {
  return type.includes('-!');
}

export function isNeeded(type: string): boolean {
  return NEEDED_TYPES.has(isRevert(type) ? baseType(type) : type);
}

// ------------------------------------------------------------------------------------------------------------------
// Normalization from (possibly partial) event objects

type Obj = Record<string, unknown>;

function obj(v: unknown): Obj | undefined {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : undefined;
}
function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}
function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}
function pos(v: unknown): Pos | undefined {
  const o = obj(v);
  const x = num(o?.['x']);
  const y = num(o?.['y']);
  return x === undefined || y === undefined ? undefined : { x, y };
}
function path(v: unknown, ...keys: string[]): unknown {
  let cur = v;
  for (const k of keys) cur = obj(cur)?.[k];
  return cur;
}

function roundFromId(id: string | undefined): number | undefined {
  const m = id ? /^round-(\d+)$/.exec(id) : null;
  return m ? Number(m[1]) : undefined;
}

function playerSnap(entity: unknown): PlayerSnap | undefined {
  const id = str(path(entity, 'id'));
  const state = path(entity, 'state');
  const team = str(path(state, 'teamId'));
  if (id === undefined || team === undefined) return undefined;
  const snap: PlayerSnap = { id, team };
  const side = str(path(state, 'side'));
  if (side !== undefined) snap.side = side;
  const p = pos(path(state, 'game', 'position'));
  if (p) snap.pos = p;
  return snap;
}

function gameIdOf(ev: Obj): string | undefined {
  const fromDelta = str(path(arr(path(ev, 'seriesStateDelta', 'games'))[0], 'id'));
  if (fromDelta !== undefined) return fromDelta;
  const actor = obj(ev['actor']);
  if (str(actor?.['type']) === 'game') return str(actor?.['id']);
  if (str(actor?.['type']) === 'series') return str(path(arr(path(actor, 'stateDelta', 'games'))[0], 'id'));
  return undefined;
}

function freezeState(ev: Obj, gameId: string | undefined): { state: FreezeState; gameId?: string } | undefined {
  const games = arr(path(ev, 'seriesState', 'games'));
  const game = obj(games.find((g) => str(path(g, 'id')) === gameId) ?? games.at(-1));
  if (!game) return undefined;
  const teams: FreezeTeam[] = arr(game['teams']).map((t) => ({
    id: str(path(t, 'id')) ?? '',
    name: str(path(t, 'name')) ?? '',
    side: str(path(t, 'side')) ?? '',
    players: arr(path(t, 'players')).map((p) => {
      const player: FreezePlayer = {
        id: str(path(p, 'id')) ?? '',
        name: str(path(p, 'name')) ?? '',
        agent: str(path(p, 'character', 'name')) ?? '',
        active: str(path(p, 'participationStatus')) !== 'inactive',
        loadout: num(path(p, 'loadoutValue')) ?? 0,
        money: num(path(p, 'money')) ?? 0,
        armor: num(path(p, 'currentArmor')) ?? 0,
        items: arr(path(p, 'inventory', 'items')).map((i) => str(path(i, 'id')) ?? ''),
      };
      const pp = pos(path(p, 'position'));
      if (pp) player.pos = pp;
      return player;
    }),
  }));
  const min = pos(path(game, 'map', 'bounds', 'min'));
  const max = pos(path(game, 'map', 'bounds', 'max'));
  const state: FreezeState = {
    map: str(path(game, 'map', 'name')) ?? '',
    patch: str(path(game, 'titleVersion', 'name')) ?? '',
    teams,
  };
  if (min && max) state.bounds = { min, max };
  const id = str(game['id']);
  return id === undefined ? { state } : { state, gameId: id };
}

/** Normalizes one GRID event object (whole or picked) into a FeedEvent, or null when it is not needed or malformed. */
export function normalize(ev: Obj, at: number, revertedId?: string): FeedEvent | null {
  const type = str(ev['type']);
  const id = str(ev['id']);
  if (type === undefined || id === undefined || !isNeeded(type)) return null;
  const actor = obj(ev['actor']);
  const target = obj(ev['target']);
  const base: Base = { id, type: baseType(type), at };
  const gameId = gameIdOf(ev);
  if (gameId !== undefined) base.gameId = gameId;
  const actorId = str(actor?.['id']);
  if (actorId !== undefined) base.actorId = actorId;
  const targetId = str(target?.['id']);
  if (targetId !== undefined) base.targetId = targetId;

  if (isRevert(type)) {
    const rev: FeedEvent = { ...base, kind: 'revert' };
    const rid = revertedId ?? str(ev['revertedEventId']);
    if (rid !== undefined) rev.revertedId = rid;
    const round =
      roundFromId(targetId) ?? num(path(arr(path(actor, 'stateDelta', 'segments'))[0], 'sequenceNumber'));
    if (base.type === 'game-started-round' && round !== undefined) rev.round = round;
    return rev;
  }

  switch (type) {
    case 'series-started-game': {
      const gid = str(path(arr(path(actor, 'stateDelta', 'games'))[0], 'id')) ?? targetId;
      if (gid === undefined) return null;
      return { ...base, gameId: gid, kind: 'game-start' };
    }
    case 'game-started-round': {
      const round =
        num(path(arr(path(actor, 'stateDelta', 'segments'))[0], 'sequenceNumber')) ?? roundFromId(targetId);
      if (round === undefined || actorId === undefined) return null;
      return { ...base, gameId: actorId, kind: 'round-start', round };
    }
    case 'round-ended-freezetime': {
      const fs = freezeState(ev, gameId);
      if (!fs) return null;
      const e: FeedEvent = { ...base, kind: 'freeze-end', state: fs.state };
      if (e.gameId === undefined && fs.gameId !== undefined) e.gameId = fs.gameId;
      const round = num(path(actor, 'state', 'sequenceNumber')) ?? roundFromId(actorId);
      if (round !== undefined) e.round = round;
      return e;
    }
    case 'team-won-round': {
      if (actorId === undefined) return null;
      const e: FeedEvent = { ...base, kind: 'round-won', team: actorId };
      const round = num(path(target, 'state', 'sequenceNumber')) ?? roundFromId(targetId);
      if (round !== undefined) e.round = round;
      const winType = str(path(actor, 'stateDelta', 'round', 'winType')) ?? str(path(actor, 'state', 'round', 'winType'));
      if (winType) e.winType = winType;
      const score = num(path(actor, 'state', 'game', 'score'));
      if (score !== undefined) e.score = score;
      return e;
    }
    case 'player-killed-player': {
      const killer = playerSnap(actor);
      const victim = playerSnap(target);
      if (!killer || !victim) return null;
      const roundDelta = path(actor, 'stateDelta', 'round');
      const weapons = Object.keys(obj(path(roundDelta, 'weaponKills')) ?? {});
      const e: FeedEvent = { ...base, kind: 'kill', killer, victim, firstKillFlag: path(roundDelta, 'firstKill') === true };
      if (weapons[0] !== undefined) e.weapon = weapons[0];
      return e;
    }
    case 'player-damaged-player': {
      const attacker = playerSnap(actor);
      const victim = playerSnap(target);
      if (!attacker || !victim) return null;
      const sources = arr(path(actor, 'stateDelta', 'round', 'damageDealtSources'))
        .map((s) => str(path(s, 'source', 'name')))
        .filter((s): s is string => s !== undefined);
      return { ...base, kind: 'damage', attacker, victim, sources };
    }
    case 'player-used-ability': {
      const player = playerSnap(actor);
      if (!player || targetId === undefined) return null;
      return { ...base, kind: 'cast', player, ability: targetId };
    }
    case 'player-completed-plantBomb':
    case 'player-completed-defuseBomb': {
      const player = playerSnap(actor);
      if (!player) return null;
      return { ...base, kind: type === 'player-completed-plantBomb' ? 'plant' : 'defuse', player };
    }
    default:
      return null;
  }
}

// ------------------------------------------------------------------------------------------------------------------
// Line pre-filter and extraction

/** What to read from a needed event in a big line (keys in GRID order: id, includesFullState, type, actor, …). */
function pickFor(type: string): Pick | 'line' {
  const base = baseType(type);
  if (!isRevert(type) && base === 'round-ended-freezetime') return 'line';
  const head: Pick = { id: true, type: true };
  if (isRevert(type)) {
    // `revertedEventId` comes after the full state; it is read separately with indexOf (revertedIdOf).
    return { ...head, actor: { type: true, id: true, stateDelta: true }, target: { type: true, id: true }, seriesStateDelta: true };
  }
  switch (base) {
    case 'series-started-game':
    case 'game-started-round':
      return { ...head, actor: { type: true, id: true, stateDelta: true } };
    default:
      // Player and team events: their actor and target are small; the delta carries the game id.
      return { ...head, actor: true, target: true, seriesStateDelta: true };
  }
}

export interface ExtractStats {
  lines: number;
  linesSkipped: number;
  linesParsedWhole: number;
  linesPicked: number;
  bytesParsedWhole: number;
  fallbacks: number;
}

export function newExtractStats(): ExtractStats {
  return { lines: 0, linesSkipped: 0, linesParsedWhole: 0, linesPicked: 0, bytesParsedWhole: 0, fallbacks: 0 };
}

export interface ExtractOptions {
  /** Lines up to this many bytes are JSON.parsed whole (default 64 KiB); 0 forces picking everywhere (tests). */
  smallLineBytes?: number;
}

function wholeLine(line: Buffer, at: number, out: FeedEvent[], stats: ExtractStats): void {
  stats.linesParsedWhole++;
  stats.bytesParsedWhole += line.length;
  const env = JSON.parse(line.toString('utf8')) as Obj;
  const envAt = Date.parse(str(env['occurredAt']) ?? '');
  for (const ev of arr(env['events'])) {
    const o = obj(ev);
    if (!o) continue;
    const fe = normalize(o, Number.isFinite(envAt) ? envAt : at);
    if (fe) out.push(fe);
  }
}

/** Reads the needed events of one envelope line. */
export function extractLine(line: Buffer, stats: ExtractStats, options: ExtractOptions = {}): FeedEvent[] {
  stats.lines++;
  const out: FeedEvent[] = [];
  const scanned = scanLine(line);
  if (!scanned) {
    stats.fallbacks++;
    wholeLine(line, Number.NaN, out, stats);
    return out;
  }
  const needed = scanned.slots.filter((s) => isNeeded(s.type));
  if (needed.length === 0) {
    stats.linesSkipped++;
    return out;
  }
  const small = options.smallLineBytes ?? 64 * 1024;
  if (line.length <= small || needed.some((s) => pickFor(s.type) === 'line')) {
    wholeLine(line, scanned.at, out, stats);
    return out;
  }
  stats.linesPicked++;
  for (const slot of needed) {
    const fe = pickEvent(line, slot, scanned.at);
    if (fe) out.push(fe);
  }
  return out;
}

const ACTOR_KEY = Buffer.from('"actor":');

function pickEvent(line: Buffer, slot: EventSlot, at: number): FeedEvent | null {
  const pick = pickFor(slot.type);
  if (pick === 'line') return null;
  // Sanity: the event must have an actor inside its range (all GRID events do).
  if (indexWithin(line, ACTOR_KEY, slot.start, slot.bound) < 0) return null;
  const { value } = pickObject(line, slot.start, pick);
  const rid = isRevert(slot.type) ? revertedIdOf(line, slot) : undefined;
  return normalize(value, at, rid);
}
