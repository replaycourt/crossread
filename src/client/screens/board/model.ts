// Board model (SPEC §2.2, §5): everything the Board draws, derived from the two team scopes D's select.ts cuts
// (`matchup.value.data.home/opp`: shard + round indices after side, era, patch and buy). Pure (no DOM), so the numbers
// are unit-tested (model.test.ts) and the map, clocks and panels only render.
//
// Words: "opp" = the scouted opponent (their shard), "home" = Cloud9 / Cloud9 GC (our shard). In a shard, 'us' means
// the shard's own team, so in the opponent's shard `fk.by === 'us'` is *their* first kill.
import type { LandingMethod, MapGeometry, ShardRound, Side, Site, TeamMapShard, Zone } from '../../../shared/contract/index.ts';
import { abilityInfo, type AbilityKind } from '../../../shared/abilities/catalogue.ts';
import { CLOCK_MAX, CLOCK_MIN, type ClockWindow } from '../../app/route.ts';
import { evidenceLevel, type EvidenceLevel } from '../../ui/evidence.ts';
import { wilson } from '../../ui/format.ts';
import { clusters, EPS_PLACED_CM, EPS_THROWN_CM, type ClusterPoint } from '../../map/cluster.ts';
import { median, quantile } from './stats.ts';

/** The part of D's `TeamScope` the model needs (structural, so tests build it from a synthetic shard). */
export interface Scoped {
  shard: TeamMapShard;
  side: Side;
  /** Round indices in scope: the N of every proportion. */
  rounds: readonly number[];
}

export type Region = MapGeometry['callouts'][number]['region'];
export type SiteRegion = 'A' | 'B' | 'C' | 'Mid';

/** Round clock: 5 s bins from the buy phase (−30 s) to 1:40, then one "1:40+" bin. */
export const BIN_S = 5;
export const BIN_COUNT = (CLOCK_MAX - CLOCK_MIN) / BIN_S + 1;

export function binOf(t: number): number {
  if (t >= CLOCK_MAX) return BIN_COUNT - 1;
  return Math.max(0, Math.floor((t - CLOCK_MIN) / BIN_S));
}

/** Same rule as select.ts: the window's ends at the clock limits are open (all of the buy phase, all of 1:40+). */
export function inWindow(t: number, w: ClockWindow): boolean {
  const lo = w.from <= CLOCK_MIN ? -Infinity : w.from;
  const hi = w.to >= CLOCK_MAX ? Infinity : w.to;
  return t >= lo && t < hi;
}

function roundSet(s: Scoped): Uint8Array {
  const m = new Uint8Array(s.shard.rounds.length);
  for (const r of s.rounds) m[r] = 1;
  return m;
}

// -------------------------------------------------------------------------------------------------------------------
// Their utility: casts in the window, setups (M8/M9)

export interface CastPoint {
  /** Index into shard.casts columns. */
  i: number;
  round: number;
  t: number;
  player: string;
  agent: string;
  ability: string;
  method: LandingMethod;
  cx: number;
  cy: number;
  /** Landing / placed point or wall end; undefined for 'none'. */
  lx: number | undefined;
  ly: number | undefined;
  r80: number | undefined;
  /** 1 Hz supplement (VCT Americas 2025): drawn dashed until its own calibration is shown. */
  hz1: boolean;
}

export interface Setup {
  /** "player|ability". */
  id: string;
  player: string;
  agent: string;
  ability: string;
  name: string;
  kind: AbilityKind | undefined;
  method: LandingMethod;
  /** Cluster centre (landing, placed point or wall midpoint), world cm. */
  x: number;
  y: number;
  zone: Zone;
  /** Walls: median cast point and median far end. */
  wall?: { x0: number; y0: number; x1: number; y1: number };
  casts: CastPoint[];
  /** Rounds with a member cast (n) of the rounds the player played this agent on this side (N), maps behind N. */
  rounds: number[];
  n: number;
  N: number;
  maps: number;
  level: EvidenceLevel;
  lo: number;
  tMed: number;
  /** Halo radius (P80, cm) and whether it is dashed (borrowed calibration or 1 Hz). */
  r80: number | undefined;
  dashed: boolean;
}

const POINT_METHODS: ReadonlySet<LandingMethod> = new Set(['calibrated', 'borrowed', 'placed', 'wall']);

/** Casts of the scope's rounds in the window (all methods). */
export function windowCasts(scope: Scoped, window: ClockWindow): CastPoint[] {
  const c = scope.shard.casts;
  const mask = roundSet(scope);
  const out: CastPoint[] = [];
  for (let i = 0; i < c.round.length; i++) {
    const r = c.round[i]!;
    if (!mask[r]) continue;
    const t = c.t[i]!;
    if (!inWindow(t, window)) continue;
    const g = scope.shard.games[scope.shard.rounds[r]!.g]!;
    out.push({
      i, round: r, t, player: c.player[i]!, agent: c.agent[i]!, ability: c.ability[i]!, method: c.method[i]!,
      cx: c.cx[i]!, cy: c.cy[i]!, lx: c.lx[i] ?? undefined, ly: c.ly[i] ?? undefined, r80: c.r80[i] ?? undefined,
      hz1: g.supplementHz === 1,
    });
  }
  return out;
}

/** Every cast of the scope's rounds, sorted by round time: built once, then windows are slices (sliceWindow). */
export function sortedCasts(scope: Scoped): CastPoint[] {
  return windowCasts(scope, { from: CLOCK_MIN, to: CLOCK_MAX }).sort((a, b) => a.t - b.t || a.i - b.i);
}

/** First index in `sorted` (ascending by t) with t ≥ x. */
export function lowerBound(sorted: readonly { t: number }[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]!.t < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The casts of a window as a slice of the time-sorted list (binary search on both ends; same rule as inWindow). */
export function sliceWindow(sorted: readonly CastPoint[], w: ClockWindow): CastPoint[] {
  const a = w.from <= CLOCK_MIN ? 0 : lowerBound(sorted, w.from);
  const b = w.to >= CLOCK_MAX ? sorted.length : lowerBound(sorted, w.to);
  return sorted.slice(a, Math.max(a, b));
}

/** Rounds (indices) of the scope in which each player played each agent: key "player|agent". */
export function playerAgentRounds(scope: Scoped): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const ri of scope.rounds) {
    const g = scope.shard.games[scope.shard.rounds[ri]!.g]!;
    g.lineup.forEach((p, k) => {
      const key = `${p}|${g.agents[k] ?? ''}`;
      const list = out.get(key);
      if (list) list.push(ri);
      else out.set(key, [ri]);
    });
  }
  return out;
}

function clusterPoint(c: CastPoint): ClusterPoint | undefined {
  if (!POINT_METHODS.has(c.method) || c.lx === undefined || c.ly === undefined) return undefined;
  if (c.method === 'wall') return { x: (c.cx + c.lx) / 2, y: (c.cy + c.ly) / 2, round: c.round };
  return { x: c.lx, y: c.ly, round: c.round };
}

/** Official names in capitals (ALARMBOT, TURRET) read as words on the map. */
export function displayAbility(name: string): string {
  if (name.length <= 3 || name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}

export function nearestZone(callouts: MapGeometry['callouts'], x: number, y: number): Zone {
  let best = '';
  let d = Infinity;
  for (const c of callouts) {
    const e = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (e < d) {
      d = e;
      best = c.name;
    }
  }
  return best;
}

/**
 * Setups of every (player, ability) in the window: DBSCAN per pair (3 m placed and walls, 6 m thrown), the best
 * cluster per pair; ranked first (SPEC §5.1), then by Wilson lower bound.
 */
export function findSetups(scope: Scoped, casts: readonly CastPoint[], callouts: MapGeometry['callouts']): Setup[] {
  const agentRounds = playerAgentRounds(scope);
  const groups = new Map<string, CastPoint[]>();
  for (const c of casts) {
    if (!POINT_METHODS.has(c.method) || c.lx === undefined) continue;
    const key = `${c.player}|${c.ability}`;
    const list = groups.get(key);
    if (list) list.push(c);
    else groups.set(key, [c]);
  }
  const out: Setup[] = [];
  for (const [key, list] of groups) {
    const sep = key.lastIndexOf('|');
    const player = key.slice(0, sep);
    const ability = key.slice(sep + 1);
    const usable: CastPoint[] = [];
    const pts: ClusterPoint[] = [];
    for (const c of list) {
      const p = clusterPoint(c);
      if (p) {
        usable.push(c);
        pts.push(p);
      }
    }
    const info = abilityInfo(ability);
    const placedLike = info ? info.kind === 'placed' || info.kind === 'wall' : list[0]!.method === 'placed' || list[0]!.method === 'wall';
    const best = clusters(pts, placedLike ? EPS_PLACED_CM : EPS_THROWN_CM)[0];
    if (!best) continue;
    const members = best.members.map((m) => usable[m]!);
    const agent = members[0]!.agent;
    const agentRoundList = agentRounds.get(`${player}|${agent}`) ?? [];
    const N = agentRoundList.length;
    const n = best.rounds.length;
    const allMaps = new Set(agentRoundList.map((r) => scope.shard.rounds[r]!.g)).size;
    const method = members[0]!.method;
    const wall = method === 'wall'
      ? {
          x0: median(members.map((c) => c.cx))!, y0: median(members.map((c) => c.cy))!,
          x1: median(members.map((c) => c.lx!))!, y1: median(members.map((c) => c.ly!))!,
        }
      : undefined;
    const r80s = members.map((c) => c.r80).filter((r): r is number => r !== undefined);
    const lo = wilson(n, N)[0];
    out.push({
      id: key, player, agent, ability, name: displayAbility(info?.name ?? ability), kind: info?.kind, method,
      x: best.x, y: best.y, zone: nearestZone(callouts, best.x, best.y), wall, casts: members, rounds: best.rounds,
      n, N, maps: allMaps, level: evidenceLevel({ n, N, maps: allMaps, lo }), lo,
      tMed: median(members.map((c) => c.t)) ?? 0,
      r80: r80s.length ? median(r80s) : undefined,
      dashed: method === 'borrowed' || members.some((c) => c.hz1),
    });
  }
  const rank = (l: EvidenceLevel) => (l === 'ranked' ? 0 : l === 'thin' ? 1 : 2);
  return out.sort((a, b) => rank(a.level) - rank(b.level) || b.lo - a.lo || b.n - a.n);
}

/** Up to `max` ranked setups with at most `perPlayer` per player (variety on the map), by share, for numbering 1..k. */
export function pickSetups(all: readonly Setup[], max = 6, perPlayer = 3): Setup[] {
  const out: Setup[] = [];
  const per = new Map<string, number>();
  for (const s of all) {
    if (s.level !== 'ranked') continue;
    const k = per.get(s.player) ?? 0;
    if (k >= perPlayer) continue;
    per.set(s.player, k + 1);
    out.push(s);
    if (out.length >= max) break;
  }
  return out.sort((a, b) => b.n / b.N - a.n / a.N || b.n - a.n);
}

export function regionOfZone(callouts: MapGeometry['callouts'], zone: Zone | undefined): Region | undefined {
  if (!zone) return undefined;
  return callouts.find((c) => c.name === zone)?.region;
}

// -------------------------------------------------------------------------------------------------------------------
// Events on the map: our first contacts, plants, opening kills, Operator kills

export interface ContactPoint { round: number; t: number; x: number; y: number; zone: Zone; region: Region | undefined; won: boolean }
export interface PlantPoint { round: number; t: number; x: number; y: number; site: Site | '?'; won: boolean }
export interface KillPoint {
  round: number; t: number; kx: number | undefined; ky: number | undefined; vx: number | undefined; vy: number | undefined;
  zone: Zone | undefined; region: Region | undefined; killer: string; victim: string; weapon: string;
}

export function contacts(scope: Scoped, callouts: MapGeometry['callouts']): ContactPoint[] {
  const out: ContactPoint[] = [];
  for (const ri of scope.rounds) {
    const r = scope.shard.rounds[ri]!;
    if (r.contact) out.push({ round: ri, ...r.contact, region: regionOfZone(callouts, r.contact.zone), won: r.won });
  }
  return out;
}

export function plants(scope: Scoped): PlantPoint[] {
  const out: PlantPoint[] = [];
  for (const ri of scope.rounds) {
    const r = scope.shard.rounds[ri]!;
    if (r.plant) out.push({ round: ri, t: r.plant.t, x: r.plant.x, y: r.plant.y, site: r.plant.site, won: r.won });
  }
  return out;
}

/** The scope team's own first kills (M1/M2), with the victim's zone and region. */
export function openingKills(scope: Scoped, callouts: MapGeometry['callouts']): KillPoint[] {
  const out: KillPoint[] = [];
  for (const ri of scope.rounds) {
    const fk = scope.shard.rounds[ri]!.fk;
    if (!fk || fk.by !== 'us') continue;
    out.push({
      round: ri, t: fk.t, kx: fk.kx, ky: fk.ky, vx: fk.vx, vy: fk.vy, zone: fk.zone,
      region: regionOfZone(callouts, fk.zone), killer: fk.killer, victim: fk.victim, weapon: fk.weapon,
    });
  }
  return out;
}

/** The scope team's kills with one weapon (default the Operator) where both positions are known. */
export function weaponKills(scope: Scoped, weapon = 'operator'): KillPoint[] {
  const k = scope.shard.kills;
  const mask = roundSet(scope);
  const out: KillPoint[] = [];
  for (let i = 0; i < k.round.length; i++) {
    if (k.killerTeam[i] !== 'us' || k.weapon[i] !== weapon || !mask[k.round[i]!]) continue;
    const kx = k.kx[i];
    const ky = k.ky[i];
    const vx = k.vx[i];
    const vy = k.vy[i];
    if (kx == null || ky == null || vx == null || vy == null) continue;
    out.push({ round: k.round[i]!, t: k.t[i]!, kx, ky, vx, vy, zone: undefined, region: undefined, killer: k.killer[i]!, victim: k.victim[i]!, weapon });
  }
  return out;
}

// -------------------------------------------------------------------------------------------------------------------
// Collision clock (per site) and the collision zone (M4)

export interface ClockRow {
  region: SiteRegion;
  ours: ContactPoint[];
  theirs: KillPoint[];
  ourMed: number | undefined;
  theirMed: number | undefined;
}

export const CLOCK_REGIONS: readonly SiteRegion[] = ['A', 'B', 'C', 'Mid'];

/** Regions of the map that are sites or Mid (two-site maps have no C row). */
export function clockRegions(geo: MapGeometry): SiteRegion[] {
  const have = new Set(geo.callouts.map((c) => c.region));
  return CLOCK_REGIONS.filter((r) => have.has(r));
}

export function collisionRows(ours: readonly ContactPoint[], theirs: readonly KillPoint[], regions: readonly SiteRegion[]): ClockRow[] {
  return regions.map((region) => {
    const o = ours.filter((c) => c.region === region && c.t >= 0);
    const t = theirs.filter((k) => k.region === region && k.t >= 0);
    return { region, ours: o, theirs: t, ourMed: median(o.map((c) => c.t)), theirMed: median(t.map((k) => k.t)) };
  });
}

export interface Collision {
  region: SiteRegion;
  /** [n, N] of our first contacts and of their opening kills in the region. */
  ourShare: [number, number];
  theirShare: [number, number];
  /** The two most frequent zones of those events ("A Lobby", "A Site"). */
  zones: Zone[];
  ourMed: number;
  theirMed: number;
  /** Their opening-kill median minus our contact median, seconds (M4 gap). */
  gap: number;
  /** World-space ellipse around the events: centre and radii (cm). */
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

/** M4: the region with ≥ 30 % of our first contacts and ≥ 30 % of their opening kills (largest smaller share wins). */
export function findCollision(ours: readonly ContactPoint[], theirs: readonly KillPoint[], regions: readonly SiteRegion[], min = 0.3): Collision | undefined {
  const oN = ours.filter((c) => c.t >= 0).length;
  const tN = theirs.filter((k) => k.t >= 0).length;
  if (oN === 0 || tN === 0) return undefined;
  let best: Collision | undefined;
  let bestScore = -1;
  for (const row of collisionRows(ours, theirs, regions)) {
    const os = row.ours.length / oN;
    const ts = row.theirs.length / tN;
    if (os < min || ts < min) continue;
    const score = Math.min(os, ts);
    if (score <= bestScore) continue;
    const xs = [...row.ours.map((c) => c.x), ...row.theirs.flatMap((k) => (k.vx === undefined ? [] : [k.vx]))];
    const ys = [...row.ours.map((c) => c.y), ...row.theirs.flatMap((k) => (k.vy === undefined ? [] : [k.vy]))];
    const cx = median(xs)!;
    const cy = median(ys)!;
    const rx = Math.max(450, quantile(xs.map((x) => Math.abs(x - cx)), 0.6)! * 1.15);
    const ry = Math.max(450, quantile(ys.map((y) => Math.abs(y - cy)), 0.6)! * 1.15);
    const zc = new Map<Zone, number>();
    for (const z of [...row.ours.map((c) => c.zone), ...row.theirs.map((k) => k.zone ?? '')]) if (z) zc.set(z, (zc.get(z) ?? 0) + 1);
    const zones = [...zc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([z]) => z);
    bestScore = score;
    best = {
      region: row.region, ourShare: [row.ours.length, oN], theirShare: [row.theirs.length, tN], zones,
      ourMed: row.ourMed!, theirMed: row.theirMed!, gap: row.theirMed! - row.ourMed!, cx, cy, rx, ry,
    };
  }
  return best;
}

// -------------------------------------------------------------------------------------------------------------------
// The Read: KPI counts for a side

export interface ReadCounts {
  side: Side;
  rounds: number;
  firstKills: number;
  /** Rounds without a plant and those the scope team won; rounds with a plant and those won. */
  noPlant: number;
  noPlantWon: number;
  planted: number;
  plantedWon: number;
  /** Per site: [rounds the scope team won after the plant, plants]. */
  bySite: Record<Site, [won: number, plants: number]>;
}

export function readCounts(scope: Scoped): ReadCounts {
  const out: ReadCounts = {
    side: scope.side, rounds: 0, firstKills: 0, noPlant: 0, noPlantWon: 0, planted: 0, plantedWon: 0,
    bySite: { A: [0, 0], B: [0, 0], C: [0, 0] },
  };
  for (const ri of scope.rounds) {
    const r: ShardRound = scope.shard.rounds[ri]!;
    out.rounds++;
    if (r.fk?.by === 'us') out.firstKills++;
    if (r.plant) {
      out.planted++;
      if (r.won) out.plantedWon++;
      const s = r.plant.site;
      if (s !== '?') {
        out.bySite[s][1]++;
        if (r.won) out.bySite[s][0]++;
      }
    } else {
      out.noPlant++;
      if (r.won) out.noPlantWon++;
    }
  }
  return out;
}

export interface LastMeeting {
  date: string;
  /** [home score, opp score]. */
  score: [number, number];
  rounds: number;
  /** Rounds of that map on the opponent's side with the opponent's first kill, and those without a plant. */
  firstKills: number;
  noPlant: number;
}

/** The latest map of the opponent against the home team, counted on the opponent's side. */
export function lastMeeting(opp: TeamMapShard, homeId: string, side: Side): LastMeeting | undefined {
  let gi = -1;
  opp.games.forEach((g, i) => {
    if (g.opp === homeId && (gi < 0 || g.date > opp.games[gi]!.date)) gi = i;
  });
  if (gi < 0) return undefined;
  const g = opp.games[gi]!;
  const out: LastMeeting = { date: g.date, score: [g.result[1], g.result[0]], rounds: 0, firstKills: 0, noPlant: 0 };
  for (const r of opp.rounds) {
    if (r.g !== gi || r.side !== side) continue;
    out.rounds++;
    if (r.fk?.by === 'us') out.firstKills++;
    if (!r.plant) out.noPlant++;
  }
  return out;
}

// -------------------------------------------------------------------------------------------------------------------
// Round clock histogram

export function histogram(times: Iterable<number>): number[] {
  const bins = new Array<number>(BIN_COUNT).fill(0);
  for (const t of times) bins[binOf(t)]!++;
  return bins;
}

/** Every cast time of the scope's rounds (the clock's full histogram, independent of the window). */
export function castTimes(scope: Scoped): number[] {
  const c = scope.shard.casts;
  const mask = roundSet(scope);
  const out: number[] = [];
  for (let i = 0; i < c.round.length; i++) if (mask[c.round[i]!]) out.push(c.t[i]!);
  return out;
}
