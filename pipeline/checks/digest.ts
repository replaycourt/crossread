// Compact per-game summary of a round model: what the meta check compares and what the QA report counts.
// Built in the worker so only small objects cross the thread boundary. Counts only, no records.
import type { BuyType } from '../../src/shared/contract/index.ts';
import { buyType } from '../../src/shared/metrics/buy.ts';
import type { GameModel } from '../round/model.ts';

export interface GameDigest {
  gameId: string;
  map: string;
  patch: string;
  rounds: number;
  /** Round numbers are exactly 1..rounds. */
  contiguous: boolean;
  wins: Record<string, number>;
  /** Agents seen per player id in the barrier-drop states (lower case as GRID writes them). */
  agents: Record<string, string[]>;
  noBarrier: number;
  noWinner: number;
  unknownWinType: number;
  winTypes: Record<string, number>;
  /** Rounds whose first kill lacks GRID's firstKill flag, or where a later kill carries it. */
  firstKillFlagMismatch: number;
  roundsWithKills: number;
  duplicateRounds: number;
  /** Dropped round attempts without a winner (restarts without rollback events). */
  abandonedRounds: number;
  /** Rounds where both teams have a side. */
  sidesKnown: number;
  /** Sides swap between round 12 and 13 (null when the map has fewer than 13 rounds or sides are unknown). */
  switchAfter12: boolean | null;
  kills: number;
  postRoundKills: number;
  casts: number;
  buyPhaseCasts: number;
  plants: number;
  defuses: number;
  damageEvents: number;
  /** Rounds with a first contact for both teams. */
  contactBoth: number;
  operatorPlayerRounds: number;
  outOfBounds: number;
  /** Round-13 stale sides fixed (pipeline/round/model.ts). */
  staleSidesFixed: number;
  /** Team-rounds per buy type (SPEC §4.3 thresholds). */
  buys: Record<BuyType, number>;
  /** Team loadout value at the barrier drop in non-pistol rounds, 2,500-credit buckets (threshold check). */
  loadoutHist: Record<string, number>;
  /** Casts with a joined supplement record / with quality ok. */
  castsJoined: number;
  castsJoinedOk: number;
  /** Ability-damage calibration pairs. */
  pairs: number;
}

export function digestGame(g: GameModel): GameDigest {
  const d: GameDigest = {
    gameId: g.gameId, map: g.map, patch: g.patch, rounds: g.rounds.length,
    contiguous: g.rounds.every((r, i) => r.round === i + 1), wins: { ...g.wins }, agents: {},
    noBarrier: 0, noWinner: 0, unknownWinType: 0, winTypes: {}, firstKillFlagMismatch: 0, roundsWithKills: 0,
    duplicateRounds: g.duplicateRounds.length, abandonedRounds: g.abandonedRounds.length, sidesKnown: 0, switchAfter12: null, kills: 0, postRoundKills: 0,
    casts: 0, buyPhaseCasts: 0, plants: 0, defuses: 0, damageEvents: 0, contactBoth: 0, operatorPlayerRounds: 0,
    outOfBounds: 0, staleSidesFixed: g.staleSidesFixed, buys: { pistol: 0, eco: 0, force: 0, full: 0 }, loadoutHist: {},
    castsJoined: 0, castsJoinedOk: 0, pairs: 0,
  };
  const agents = new Map<string, Set<string>>();
  for (const r of g.rounds) {
    if (r.barrierAt === null) d.noBarrier++;
    if (r.winner === null) d.noWinner++;
    else if (r.winType === null) d.unknownWinType++;
    if (r.rawWinType !== null) d.winTypes[r.rawWinType] = (d.winTypes[r.rawWinType] ?? 0) + 1;
    if (Object.keys(r.sides).length === 2) d.sidesKnown++;
    if (r.firstKill) {
      d.roundsWithKills++;
      const flagged = r.kills.filter((k) => k.firstFlag);
      if (!r.firstKill.firstFlag || flagged.length !== 1) d.firstKillFlagMismatch++;
    }
    d.kills += r.kills.length;
    d.postRoundKills += r.kills.filter((k) => k.post).length;
    d.casts += r.casts.length;
    d.buyPhaseCasts += r.casts.filter((c) => c.t !== null && c.t < 0).length;
    if (r.plant) d.plants++;
    if (r.defuse) d.defuses++;
    d.damageEvents += r.damageEvents;
    if (Object.keys(r.contact).length === 2) d.contactBoth++;
    d.outOfBounds += r.outOfBounds;
    for (const loadout of Object.values(r.teamLoadout)) {
      const type = buyType(loadout, r.round);
      d.buys[type]++;
      if (type !== 'pistol') {
        const bucket = String(Math.floor(loadout / 2500) * 2500);
        d.loadoutHist[bucket] = (d.loadoutHist[bucket] ?? 0) + 1;
      }
    }
    for (const c of r.casts) {
      if (!c.sup) continue;
      d.castsJoined++;
      if (c.sup.quality === 'ok') d.castsJoinedOk++;
    }
    d.pairs += r.pairs.length;
    for (const p of r.players) {
      if (!p.active) continue;
      if (p.operator) d.operatorPlayerRounds++;
      if (!p.agent) continue;
      const set = agents.get(p.id) ?? new Set<string>();
      set.add(p.agent);
      agents.set(p.id, set);
    }
  }
  for (const [id, set] of agents) d.agents[id] = [...set].sort();
  const r12 = g.rounds.find((r) => r.round === 12);
  const r13 = g.rounds.find((r) => r.round === 13);
  if (r12 && r13 && Object.keys(r12.sides).length === 2 && Object.keys(r13.sides).length === 2) {
    d.switchAfter12 = Object.entries(r12.sides).every(([team, side]) => r13.sides[team] !== undefined && r13.sides[team] !== side);
  }
  return d;
}
