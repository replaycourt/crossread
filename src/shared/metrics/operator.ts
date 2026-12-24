// Operator profile (SPEC §5, M17): what a coach asks about the other team's sniper. Who has the Operator at the barrier
// drop, on which buys, when in the round it duels, and on defence whether from forward angles or from the site and
// behind it. The feed records no sightings, so "the Operator duels" = the holder's first duel of the round: their first
// Operator kill or their own death, whichever comes first, at the holder's position.
import type { BuyType, MapGeometry, Side, TeamMapShard, Zone } from '../contract/index.ts';
import { zoneOf } from './zones.ts';

/** Clock windows of the profile, seconds after the barrier drop (the category's own example: 0-20 s against 20-40 s). */
export const OP_WINDOWS = [
  { id: 'early', label: '0–20 s', to: 20 },
  { id: 'mid', label: '20–40 s', to: 40 },
  { id: 'late', label: 'after 0:40', to: Number.POSITIVE_INFINITY },
] as const;

/** A holder stands forward when at least this much nearer to the attackers' spawn than the nearest site is (cm). */
export const FORWARD_CM = 500;

/** A forward zone is named from this many duels in it (the display minimum of every count). */
const MIN_ZONE = 3;

export type OpWindowId = (typeof OP_WINDOWS)[number]['id'];
export type Angle = 'forward' | 'back';

export interface OpWindow {
  id: OpWindowId;
  label: string;
  /** First duels in this window; `forward + back` can be lower when a position is missing or angles do not apply. */
  n: number;
  forward: number;
  back: number;
}

export interface OpBuy { id: 'full' | 'ecoforce' | 'pistol'; label: string; n: number; N: number }

export interface OperatorProfile {
  /** The player who holds it most, their rounds with it and the agents they played in those rounds. */
  player: string;
  agents: string[];
  rounds: number;
  /** Everyone else who held it, most rounds first. */
  others: { player: string; rounds: number }[];
  /** Team rounds with an Operator per buy type (only buy types with rounds in scope). */
  buys: OpBuy[];
  windows: OpWindow[];
  /** Rounds in which the holder neither killed with it nor died. */
  noDuel: number;
  /** Forward / placed duels of the holder; undefined where the split does not apply (attack side, Fracture). */
  angles?: { forward: number; placed: number; topForward?: { zone: Zone; n: number } };
}

export interface OperatorProfileInput {
  shard: TeamMapShard;
  rounds: readonly number[];
  side: Side;
  callouts?: MapGeometry['callouts'] | undefined;
  sites?: MapGeometry['sites'] | undefined;
}

/**
 * Forward or back for a defender's position, by straight-line distance to the attackers' spawn. Undefined without a
 * spawn callout or sites, and on Fracture, where the attackers come from both ends of the map.
 */
export function angleClassifier(map: string, callouts: MapGeometry['callouts'], sites: MapGeometry['sites']): ((x: number, y: number) => Angle) | undefined {
  const spawn = callouts.find((c) => c.name === 'Attacker Side Spawn');
  if (!spawn || sites.length === 0 || map === 'fracture') return undefined;
  const toSpawn = (p: { x: number; y: number }) => Math.hypot(p.x - spawn.x, p.y - spawn.y);
  return (x, y) => {
    let site = sites[0]!;
    for (const s of sites) if (Math.hypot(s.x - x, s.y - y) < Math.hypot(site.x - x, site.y - y)) site = s;
    return toSpawn(site) - toSpawn({ x, y }) >= FORWARD_CM ? 'forward' : 'back';
  };
}

const BUYS: { id: OpBuy['id']; label: string; has: (b: BuyType) => boolean }[] = [
  { id: 'full', label: 'full buy', has: (b) => b === 'full' },
  { id: 'ecoforce', label: 'eco · force', has: (b) => b === 'eco' || b === 'force' },
  { id: 'pistol', label: 'pistol', has: (b) => b === 'pistol' },
];

export function operatorProfile(input: OperatorProfileInput): OperatorProfile | undefined {
  const { shard, rounds, side } = input;
  const held = new Map<string, number>();
  for (const ri of rounds) for (const p of shard.rounds[ri]!.opHolders) held.set(p, (held.get(p) ?? 0) + 1);
  const ranked = [...held].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const [main, ...rest] = ranked;
  if (!main) return undefined;
  const player = main[0];
  const mine = new Set(rounds.filter((ri) => shard.rounds[ri]!.opHolders.includes(player)));

  const agents = new Set<string>();
  for (const ri of mine) {
    const g = shard.games[shard.rounds[ri]!.g]!;
    const agent = g.agents[g.lineup.indexOf(player)];
    if (agent) agents.add(agent);
  }

  const k = shard.kills;
  const first = new Map<number, number>();
  for (let i = 0; i < k.round.length; i++) {
    const ri = k.round[i]!;
    if (!mine.has(ri)) continue;
    const kill = k.killerTeam[i] === 'us' && k.killer[i] === player && k.weapon[i] === 'operator';
    const death = k.victim[i] === player;
    if (!kill && !death) continue;
    const cur = first.get(ri);
    if (cur === undefined || k.t[i]! < k.t[cur]!) first.set(ri, i);
  }

  const angleOf = side === 'def' && input.callouts && input.sites ? angleClassifier(shard.map, input.callouts, input.sites) : undefined;
  const windows: OpWindow[] = OP_WINDOWS.map(({ id, label }) => ({ id, label, n: 0, forward: 0, back: 0 }));
  const zones = new Map<Zone, number>();
  for (const i of first.values()) {
    const w = windows[OP_WINDOWS.findIndex((o) => k.t[i]! < o.to)]!;
    w.n++;
    if (!angleOf) continue;
    const died = k.victim[i] === player;
    const x = died ? k.vx[i] : k.kx[i];
    const y = died ? k.vy[i] : k.ky[i];
    if (x == null || y == null) continue;
    const angle = angleOf(x, y);
    w[angle]++;
    if (angle === 'forward') {
      const z = zoneOf(input.callouts!, x, y);
      zones.set(z, (zones.get(z) ?? 0) + 1);
    }
  }
  const forward = windows.reduce((a, w) => a + w.forward, 0);
  const placed = forward + windows.reduce((a, w) => a + w.back, 0);
  const top = [...zones].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];

  return {
    player,
    agents: [...agents],
    rounds: mine.size,
    others: rest.map(([p, n]) => ({ player: p, rounds: n })),
    buys: BUYS.flatMap(({ id, label, has }) => {
      const of = rounds.filter((ri) => has(shard.rounds[ri]!.buy));
      return of.length ? [{ id, label, n: of.filter((ri) => shard.rounds[ri]!.opHolders.length > 0).length, N: of.length }] : [];
    }),
    windows,
    noDuel: mine.size - first.size,
    ...(angleOf && placed > 0 ? { angles: { forward, placed, ...(top && top[1] >= MIN_ZONE ? { topForward: { zone: top[0], n: top[1] } } : {}) } } : {}),
  };
}
