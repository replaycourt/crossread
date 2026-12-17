// Round model per map (DATA §13 step 4) built from the replayed events of one game. Times are seconds since the
// barrier drop (`round-ended-freezetime`); buy-phase events are negative (SPEC §4.1). Positions outside the game's
// `map.bounds` are dropped (DATA §4). Casts carry their supplement record (3D position, aim) when the series has one;
// ability damage is paired with the cast that caused it for the landing calibration (DATA §10).
import type { Side, WinType } from '../../src/shared/contract/index.ts';
import type { FeedEvent, FreezeState, Pos } from '../replay/events.ts';
import type { ReplayedGame } from '../replay/replay.ts';
import type { SupCast } from '../stream/supplement.ts';

export interface RoundPlayer {
  id: string;
  name: string;
  agent: string;
  team: string;
  active: boolean;
  loadout: number;
  /** Operator in the inventory at the barrier drop (SPEC M10). */
  operator: boolean;
  pos?: Pos;
}

export interface RoundKill {
  t: number | null;
  killer: string;
  killerTeam: string;
  victim: string;
  victimTeam: string;
  weapon: string;
  killerPos?: Pos;
  victimPos?: Pos;
  /** GRID's `firstKill` flag on the killer's round delta. */
  firstFlag: boolean;
  /** After the round was won (post-round kills). */
  post: boolean;
}

export interface RoundCast {
  /** GRID event id: in memory only (supplement join, calibration pairing), never written. */
  id: string;
  t: number | null;
  player: string;
  team: string;
  ability: string;
  pos?: Pos;
  sup?: SupCast;
}

/** One ability-damage pair for the landing calibration: cast (supplement) → first damage to one victim. */
export interface CalibrationPair {
  ability: string;
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  vz: number;
  /** Victim position (GRID 2D) at the damage. */
  tx: number;
  ty: number;
  /** Seconds from cast to damage. */
  dt: number;
}

export interface RoundModel {
  round: number;
  startAt: number;
  /** Barrier drop, epoch ms (null when the attempt has no `round-ended-freezetime`). */
  barrierAt: number | null;
  sides: Record<string, Side>;
  winner: string | null;
  winType: WinType | null;
  rawWinType: string | null;
  tWon: number | null;
  players: RoundPlayer[];
  /** Sum of the active players' loadout value per team at the barrier drop. */
  teamLoadout: Record<string, number>;
  kills: RoundKill[];
  firstKill: RoundKill | null;
  plant: { t: number | null; by: string; team: string; pos?: Pos } | null;
  defuse: { t: number | null; by: string; team: string } | null;
  /** First enemy contact per team (SPEC §4.3): earliest damage or kill with t >= 0 involving a player of the team. */
  contact: Record<string, { t: number; player: string; pos?: Pos }>;
  casts: RoundCast[];
  pairs: CalibrationPair[];
  damageEvents: number;
  /** In-bounds attacker and victim positions of damage events (map outlines only; dropped before shards). */
  damagePositions: Pos[];
  /** Positions dropped because they were outside the map bounds. */
  outOfBounds: number;
}

export interface GameModel {
  gameId: string;
  startAt: number;
  map: string;
  patch: string;
  bounds?: { min: Pos; max: Pos };
  teams: { id: string; name: string }[];
  rounds: RoundModel[];
  /** Round wins per team id. */
  wins: Record<string, number>;
  duplicateRounds: number[];
  abandonedRounds: number[];
  /** Round-13 states that still showed the first-half sides while round 14 had swapped (fixed to swapped). */
  staleSidesFixed: number;
}

const WIN_TYPES: Record<string, WinType> = {
  opponentEliminated: 'elim',
  bombDefused: 'defuse',
  bombExploded: 'boom',
  timeExpired: 'time',
};

/** Longest gap between a cast and damage attributed to it (calibration pairing). */
export const PAIR_MAX_SECONDS = 20;

function sideOf(raw: string): Side | null {
  return raw === 'attacker' ? 'atk' : raw === 'defender' ? 'def' : null;
}

function inBounds(p: Pos | undefined, bounds: GameModel['bounds']): boolean {
  if (!p) return false;
  if (!bounds) return true;
  return p.x >= bounds.min.x && p.x <= bounds.max.x && p.y >= bounds.min.y && p.y <= bounds.max.y;
}

export function buildRound(
  round: number,
  startAt: number,
  events: readonly FeedEvent[],
  bounds: GameModel['bounds'],
  supplement?: ReadonlyMap<string, SupCast>,
): RoundModel {
  const m: RoundModel = {
    round, startAt, barrierAt: null, sides: {}, winner: null, winType: null, rawWinType: null, tWon: null,
    players: [], teamLoadout: {}, kills: [], firstKill: null, plant: null, defuse: null, contact: {}, casts: [],
    pairs: [], damageEvents: 0, damagePositions: [], outOfBounds: 0,
  };
  const freeze = events.find((e): e is FeedEvent & { kind: 'freeze-end' } => e.kind === 'freeze-end');
  if (freeze) {
    m.barrierAt = freeze.at;
    for (const team of freeze.state.teams) {
      const side = sideOf(team.side);
      if (side) m.sides[team.id] = side;
      let loadout = 0;
      for (const p of team.players) {
        const player: RoundPlayer = {
          id: p.id, name: p.name, agent: p.agent, team: team.id, active: p.active, loadout: p.loadout,
          operator: p.items.includes('operator'),
        };
        if (inBounds(p.pos, bounds)) player.pos = p.pos!;
        else if (p.pos) m.outOfBounds++;
        if (p.active) loadout += p.loadout;
        m.players.push(player);
      }
      m.teamLoadout[team.id] = loadout;
    }
  }
  const t = (at: number): number | null => (m.barrierAt === null ? null : (at - m.barrierAt) / 1000);
  const keep = (p: Pos | undefined): Pos | undefined => {
    if (!p) return undefined;
    if (inBounds(p, bounds)) return p;
    m.outOfBounds++;
    return undefined;
  };
  // Latest cast per player and ability (calibration pairing) and the victims already paired per cast.
  const lastCast = new Map<string, { at: number; cast: RoundCast }>();
  const paired = new Set<string>();
  let wonAt: number | null = null;
  for (const e of events) {
    switch (e.kind) {
      case 'round-won':
        if (m.winner === null) {
          m.winner = e.team;
          m.rawWinType = e.winType ?? null;
          m.winType = e.winType !== undefined ? (WIN_TYPES[e.winType] ?? null) : null;
          wonAt = e.at;
          m.tWon = t(e.at);
        }
        break;
      case 'kill': {
        const kill: RoundKill = {
          t: t(e.at), killer: e.killer.id, killerTeam: e.killer.team, victim: e.victim.id, victimTeam: e.victim.team,
          weapon: e.weapon ?? 'unknown', firstFlag: e.firstKillFlag, post: wonAt !== null && e.at > wonAt,
        };
        const kp = keep(e.killer.pos);
        if (kp) kill.killerPos = kp;
        const vp = keep(e.victim.pos);
        if (vp) kill.victimPos = vp;
        m.kills.push(kill);
        if (m.firstKill === null && !kill.post) m.firstKill = kill;
        noteContact(m, kill.t, e.killer.team, e.victim.team, e.killer.id, e.victim.id, kp, vp);
        break;
      }
      case 'damage': {
        m.damageEvents++;
        const vp = keep(e.victim.pos);
        const ap = keep(e.attacker.pos);
        if (ap) m.damagePositions.push(ap);
        if (vp) m.damagePositions.push(vp);
        noteContact(m, t(e.at), e.attacker.team, e.victim.team, e.attacker.id, e.victim.id, ap, vp);
        for (const source of e.sources) {
          const last = lastCast.get(`${e.attacker.id}|${source}`);
          if (!last || !vp || e.at - last.at > PAIR_MAX_SECONDS * 1000) continue;
          const sup = last.cast.sup;
          const key = `${last.cast.id}|${e.victim.id}`;
          if (!sup || sup.quality !== 'ok' || paired.has(key)) continue;
          paired.add(key);
          m.pairs.push({ ability: source, cx: sup.x, cy: sup.y, vx: sup.vx, vy: sup.vy, vz: sup.vz, tx: vp.x, ty: vp.y, dt: (e.at - last.at) / 1000 });
        }
        break;
      }
      case 'cast': {
        const cast: RoundCast = { id: e.id, t: t(e.at), player: e.player.id, team: e.player.team, ability: e.ability };
        const p = keep(e.player.pos);
        if (p) cast.pos = p;
        const sup = supplement?.get(e.id);
        if (sup) cast.sup = sup;
        m.casts.push(cast);
        lastCast.set(`${e.player.id}|${e.ability}`, { at: e.at, cast });
        break;
      }
      case 'plant':
        if (m.plant === null) {
          m.plant = { t: t(e.at), by: e.player.id, team: e.player.team };
          const p = keep(e.player.pos);
          if (p) m.plant.pos = p;
        }
        break;
      case 'defuse':
        if (m.defuse === null) m.defuse = { t: t(e.at), by: e.player.id, team: e.player.team };
        break;
      default:
        break;
    }
  }
  return m;
}

function noteContact(
  m: RoundModel, t: number | null, teamA: string, teamB: string, playerA: string, playerB: string,
  posA: Pos | undefined, posB: Pos | undefined,
): void {
  if (t === null || t < 0 || teamA === teamB) return;
  if (!m.contact[teamA]) m.contact[teamA] = posA ? { t, player: playerA, pos: posA } : { t, player: playerA };
  if (!m.contact[teamB]) m.contact[teamB] = posB ? { t, player: playerB, pos: posB } : { t, player: playerB };
}

function firstFreeze(game: ReplayedGame): FreezeState | undefined {
  for (const a of game.rounds) for (const e of a.events) if (e.kind === 'freeze-end') return e.state;
  return undefined;
}

function swapped(sides: Record<string, Side>): Record<string, Side> {
  return Object.fromEntries(Object.entries(sides).map(([team, side]) => [team, side === 'atk' ? 'def' : 'atk'])) as Record<string, Side>;
}

function sameSides(a: Record<string, Side>, b: Record<string, Side>): boolean {
  const ka = Object.keys(a);
  return ka.length === 2 && ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

/**
 * Two corpus maps show the first-half sides again in the round-13 barrier-drop state while round 14 has swapped
 * (docs/qa/pipeline-m0.md). Round 13 then takes the swapped sides.
 */
function fixStaleRound13(rounds: RoundModel[]): number {
  const r12 = rounds[11];
  const r13 = rounds[12];
  const r14 = rounds[13];
  if (!r12 || !r13 || !r14) return 0;
  if (sameSides(r12.sides, r13.sides) && sameSides(swapped(r12.sides), r14.sides)) {
    r13.sides = swapped(r13.sides);
    return 1;
  }
  return 0;
}

export function buildGame(game: ReplayedGame, supplement?: ReadonlyMap<string, SupCast>): GameModel {
  const freeze = firstFreeze(game);
  const bounds = freeze?.bounds;
  const rounds = game.rounds.map((a) => buildRound(a.round, a.startAt, a.events, bounds, supplement));
  const model: GameModel = {
    gameId: game.gameId,
    startAt: game.startAt,
    map: freeze?.map ?? '',
    patch: freeze?.patch ?? '',
    teams: (freeze?.teams ?? []).map((t) => ({ id: t.id, name: t.name })),
    rounds,
    wins: {},
    duplicateRounds: game.duplicateRounds,
    abandonedRounds: game.abandonedRounds,
    staleSidesFixed: fixStaleRound13(rounds),
  };
  if (bounds) model.bounds = bounds;
  for (const t of model.teams) model.wins[t.id] = 0;
  for (const r of model.rounds) if (r.winner !== null) model.wins[r.winner] = (model.wins[r.winner] ?? 0) + 1;
  return model;
}
