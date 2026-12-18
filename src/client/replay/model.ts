// The round replay (SPEC §2.8), level 1: one round's events on one clock, from the shards the app already loads and
// nothing else. GRID has no movement track (DATA §4): players exist only where an event put them, so the replay draws
// the events at their time and never a player between events. Pure (no DOM); unit-tested in model.test.ts.
//
// A team's shard holds its own casts and first contact, the plant and every kill of the round; the opponent's shard
// (when the build has it) adds the opponent's casts and first contact.
import type { LandingMethod, MapId, Side, Site, TeamMapShard, WinType } from '../../shared/contract/index.ts';
import { abilityLabel } from '../../shared/calls/text.ts';
import type { ReplayRef } from './link.ts';

export type TeamIx = 0 | 1;

export interface ReplayTeam {
  id: string;
  name: string;
  side: Side;
  /** This team's utility is in the build (its shard is loaded). */
  casts: boolean;
}

export interface ReplayCast {
  id: string;
  t: number;
  team: TeamIx;
  player: string;
  agent: string;
  ability: string;
  /** Display name ("Toxic Screen"). */
  name: string;
  cx: number;
  cy: number;
  /** Landing / placed point or the wall's far end; absent for 'none' (cast spot only, never a fake point). */
  lx?: number;
  ly?: number;
  method: LandingMethod;
  /** P80 landing error (cm) of estimated landings: the halo. */
  r80?: number;
  /** Borrowed calibration or a 1 Hz supplement: the halo is drawn dashed. */
  dashed: boolean;
  zone: string;
}

export interface ReplayKill {
  id: string;
  t: number;
  /** The killer's team. */
  team: TeamIx;
  killer: string;
  victim: string;
  weapon: string;
  kx?: number;
  ky?: number;
  vx?: number;
  vy?: number;
  /** The round's first kill. */
  first: boolean;
}

export interface ReplayContact {
  id: string;
  t: number;
  team: TeamIx;
  x: number;
  y: number;
  zone: string;
}

export interface ReplayPlant {
  id: string;
  t: number;
  /** The planting (attacking) team. */
  team: TeamIx;
  site: Site | '?';
  x: number;
  y: number;
  by: string;
}

export type ReplayEvent =
  | { kind: 'cast'; t: number; id: string; cast: ReplayCast }
  | { kind: 'kill'; t: number; id: string; kill: ReplayKill }
  | { kind: 'contact'; t: number; id: string; contact: ReplayContact }
  | { kind: 'plant'; t: number; id: string; plant: ReplayPlant };

export interface RoundReplay {
  ref: ReplayRef;
  map: MapId;
  date: string;
  /** Round number and the map's rounds in order (winner per round), for the score strip. */
  r: number;
  rounds: { r: number; winner: TeamIx; ri: number }[];
  /** [the shard's team, its opponent]. */
  teams: [ReplayTeam, ReplayTeam];
  /** Nicknames of team 0 on this map (a victim's team: team 0 when listed, else team 1). */
  lineup0: string[];
  winner: TeamIx;
  winType: WinType;
  /** Score [team 0, team 1] before and after this round. */
  before: [number, number];
  after: [number, number];
  flagged: boolean;
  supplementHz: 1 | 5;
  casts: ReplayCast[];
  kills: ReplayKill[];
  contacts: ReplayContact[];
  plant?: ReplayPlant;
  /** Every event in time order (casts, kills, contacts, the plant). */
  events: ReplayEvent[];
  /** Clock range of the replay: from the earliest event (buy phase included) to just after the last one. */
  start: number;
  end: number;
}

const DASHED: ReadonlySet<LandingMethod> = new Set(['borrowed']);

function castsOf(shard: TeamMapShard, ri: number, team: TeamIx, hz1: boolean): ReplayCast[] {
  const c = shard.casts;
  const out: ReplayCast[] = [];
  for (let i = 0; i < c.round.length; i++) {
    if (c.round[i] !== ri) continue;
    const method = c.method[i]!;
    const lx = c.lx[i];
    const ly = c.ly[i];
    const r80 = c.r80[i];
    const cast: ReplayCast = {
      id: `c${team}.${i}`, t: c.t[i]!, team, player: c.player[i]!, agent: c.agent[i]!, ability: c.ability[i]!, name: abilityLabel(c.ability[i]!),
      cx: c.cx[i]!, cy: c.cy[i]!, method, dashed: DASHED.has(method) || hz1, zone: c.zone[i]!,
    };
    if (method !== 'none' && lx !== null && lx !== undefined && ly !== null && ly !== undefined) {
      cast.lx = lx;
      cast.ly = ly;
    }
    if ((method === 'calibrated' || method === 'borrowed') && r80 !== null && r80 !== undefined) cast.r80 = r80;
    out.push(cast);
  }
  return out;
}

/** The round of `ref` from the team's shard, with the opponent's casts and contact when its shard is given. */
export function buildReplay(main: TeamMapShard, ref: ReplayRef, other?: TeamMapShard | undefined, mainName = ''): RoundReplay | undefined {
  const gi = main.games.findIndex((g) => g.key === ref.key);
  if (gi < 0) return undefined;
  const g = main.games[gi]!;
  const ri = main.rounds.findIndex((r) => r.g === gi && r.r === ref.r);
  if (ri < 0) return undefined;
  const round = main.rounds[ri]!;
  const rounds = main.rounds
    .map((r, i) => ({ r: r.r, winner: (r.won ? 0 : 1) as TeamIx, ri: i, g: r.g }))
    .filter((r) => r.g === gi)
    .sort((a, b) => a.r - b.r)
    .map(({ r, winner, ri: i }) => ({ r, winner, ri: i }));
  const before: [number, number] = [0, 0];
  for (const x of rounds) if (x.r < ref.r) before[x.winner]++;
  const winner: TeamIx = round.won ? 0 : 1;
  const after: [number, number] = [before[0] + (winner === 0 ? 1 : 0), before[1] + (winner === 1 ? 1 : 0)];
  const otherSide: Side = round.side === 'atk' ? 'def' : 'atk';
  const hz1 = g.supplementHz === 1;

  // the opponent's shard: the same game key and round number
  const og = other ? other.games.findIndex((x) => x.key === ref.key) : -1;
  const ori = other && og >= 0 ? other.rounds.findIndex((r) => r.g === og && r.r === ref.r) : -1;
  const otherOk = !!other && ori >= 0;

  const casts = [...castsOf(main, ri, 0, hz1), ...(otherOk ? castsOf(other!, ori, 1, hz1) : [])].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
  const k = main.kills;
  const kills: ReplayKill[] = [];
  for (let i = 0; i < k.round.length; i++) {
    if (k.round[i] !== ri) continue;
    const kill: ReplayKill = {
      id: `k${i}`, t: k.t[i]!, team: k.killerTeam[i] === 'us' ? 0 : 1, killer: k.killer[i]!, victim: k.victim[i]!, weapon: k.weapon[i]!, first: false,
    };
    const [kx, ky, vx, vy] = [k.kx[i], k.ky[i], k.vx[i], k.vy[i]];
    if (kx !== null && kx !== undefined && ky !== null && ky !== undefined) { kill.kx = kx; kill.ky = ky; }
    if (vx !== null && vx !== undefined && vy !== null && vy !== undefined) { kill.vx = vx; kill.vy = vy; }
    kills.push(kill);
  }
  kills.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
  if (kills[0]) kills[0].first = true;

  const contacts: ReplayContact[] = [];
  if (round.contact) contacts.push({ id: 'n0', t: round.contact.t, team: 0, x: round.contact.x, y: round.contact.y, zone: round.contact.zone });
  const oc = otherOk ? other!.rounds[ori]!.contact : undefined;
  if (oc) contacts.push({ id: 'n1', t: oc.t, team: 1, x: oc.x, y: oc.y, zone: oc.zone });
  contacts.sort((a, b) => a.t - b.t);

  const plant: ReplayPlant | undefined = round.plant
    ? { id: 'p', t: round.plant.t, team: round.side === 'atk' ? 0 : 1, site: round.plant.site, x: round.plant.x, y: round.plant.y, by: round.plant.by }
    : undefined;

  const order = { contact: 0, plant: 1, kill: 2, cast: 3 } as const;
  const events: ReplayEvent[] = [
    ...casts.map((c) => ({ kind: 'cast' as const, t: c.t, id: c.id, cast: c })),
    ...kills.map((x) => ({ kind: 'kill' as const, t: x.t, id: x.id, kill: x })),
    ...contacts.map((c) => ({ kind: 'contact' as const, t: c.t, id: c.id, contact: c })),
    ...(plant ? [{ kind: 'plant' as const, t: plant.t, id: plant.id, plant }] : []),
  ].sort((a, b) => a.t - b.t || order[a.kind] - order[b.kind] || (a.id < b.id ? -1 : 1));
  const first = events[0]?.t ?? 0;
  const last = events.at(-1)?.t ?? 0;
  const out: RoundReplay = {
    ref, map: main.map, date: g.date, r: ref.r, rounds,
    teams: [
      { id: main.team, name: mainName, side: round.side, casts: true },
      { id: g.opp, name: g.oppName, side: otherSide, casts: otherOk },
    ],
    lineup0: [...g.lineup], winner, winType: round.winType, before, after, flagged: g.flagged, supplementHz: g.supplementHz,
    casts, kills, contacts, events,
    start: Math.min(0, Math.floor(first)), end: Math.max(Math.ceil(last) + 3, 10),
  };
  if (plant) out.plant = plant;
  return out;
}

/** Index of the last event at or before t (−1 when none has happened yet). */
export function lastEventAt(events: readonly ReplayEvent[], t: number): number {
  let lo = 0;
  let hi = events.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (events[mid]!.t <= t + 1e-9) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** The time of the next event strictly after t (or the end), and of the previous one strictly before it (or the start). */
export function stepTime(r: RoundReplay, t: number, dir: 1 | -1): number {
  if (dir > 0) return r.events.find((e) => e.t > t + 1e-6)?.t ?? r.end;
  for (let i = r.events.length - 1; i >= 0; i--) if (r.events[i]!.t < t - 1e-6) return r.events[i]!.t;
  return r.start;
}

/** Players of each team still alive at time t: five a side minus the deaths so far. A victim's team comes from team 0's
 *  lineup, not from the killer (self-kills and friendly fire); positions are never inferred. */
export function aliveAt(r: RoundReplay, t: number): [number, number] {
  const dead: [Set<string>, Set<string>] = [new Set(), new Set()];
  const ours = new Set(r.lineup0);
  for (const k of r.kills) if (k.t <= t) dead[ours.has(k.victim) ? 0 : 1].add(k.victim);
  return [Math.max(0, 5 - dead[0].size), Math.max(0, 5 - dead[1].size)];
}

/** How a round ended, in words: "elimination", "spike detonated", "defused", "time ran out". */
export function winWords(w: WinType): string {
  return w === 'elim' ? 'elimination' : w === 'boom' ? 'spike detonated' : w === 'defuse' ? 'spike defused' : 'time ran out';
}
