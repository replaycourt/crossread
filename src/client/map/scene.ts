// What the map draws, in world cm, decided by the screen (Board, Brief, mini-maps): the map only renders and reports
// hovers and clicks. Pure types and helpers.
//
// Time-based points carry their round time `t`; the map dims the ones outside `window` while it draws, so a moving
// round-clock window changes one number in the scene instead of rebuilding every point (playback at frame rate).
import type { LandingMethod } from '../../shared/contract/index.ts';

export interface SceneSetup {
  id: string;
  /** 1..k: ranked setups only (SPEC §5.1); thin ones never get a number. */
  num: number;
  colour: string;
  x: number;
  y: number;
  title: string;
  sub: string;
  /** Shorter second line for small maps ("80/88 · buy phase"). */
  subShort: string;
  /** League rate of the same habit ("league 6%"), drawn after the second line; brighter when clearly apart. */
  league?: string;
  leagueClear?: boolean;
  /** Featured-backtest verdict on this setup's forecast ("held 20 Jul"), a pill at the end of the title line. */
  badge?: { status: 'held' | 'more' | 'less'; text: string; /** Date only ("20 Jul"), for small maps: the glyph says held or missed. */ short: string };
  method: LandingMethod;
  /** P80 halo radius (cm) for estimated landings; dashed for borrowed calibrations and 1 Hz casts. */
  halo?: { r: number; dashed: boolean };
  wall?: { x0: number; y0: number; x1: number; y1: number };
  /** Member casts: cast spot and landing / placed point / wall end. */
  casts: { cx: number; cy: number; lx: number; ly: number }[];
}

export interface SceneCast {
  cx: number;
  cy: number;
  lx?: number;
  ly?: number;
  colour: string;
  method: LandingMethod;
}

export interface ScenePoint {
  id: string;
  x: number;
  y: number;
  /** Round time (s): dimmed outside the scene window. */
  t: number;
}

export interface SceneLine {
  id: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  t: number;
}

export interface SceneCollision {
  x: number;
  y: number;
  /** World radii along x and y (cm). */
  rx: number;
  ry: number;
  title: string;
  sub: string;
}

export interface Scene {
  setups: SceneSetup[];
  casts: SceneCast[];
  contacts: ScenePoint[];
  plants: ScenePoint[];
  /** Plants belong to the attacking side: our blue or their orange. */
  plantColour?: string;
  /** First contacts: Cloud9's blue (default), the opponent's orange in "Scout yourself". */
  contactColour?: string;
  opKills: SceneLine[];
  collision?: SceneCollision;
  layers: { utility: boolean; contacts: boolean; plants: boolean; operator: boolean };
  /** Setups that get a name chip; the others keep only their numbered marker (undefined = every setup). */
  chipIds?: readonly string[];
  /** Round-clock window [from, to] (s); ends at or beyond −30 / 100 are open. Contacts and kills outside are dimmed. */
  window: [number, number];
  /** One round replayed over time (src/client/replay/): drawn instead of the scouting layers. */
  round?: SceneRound;
}

/** A cast of the replayed round: cast spot, and its estimated landing, placed point or wall end when it has one. */
export interface SceneRoundCast {
  id: string;
  t: number;
  cx: number;
  cy: number;
  lx?: number;
  ly?: number;
  method: LandingMethod;
  /** P80 halo (cm) of an estimated landing; dashed for borrowed calibrations and 1 Hz casts. */
  r80?: number;
  dashed: boolean;
  colour: string;
}

export interface SceneRoundKill {
  id: string;
  t: number;
  /** Killer and victim positions (either may be absent: then the line, or the whole kill, stays off the map). */
  kx?: number;
  ky?: number;
  vx?: number;
  vy?: number;
  /** The killer's team colour. */
  colour: string;
  first: boolean;
}

export interface SceneRoundPoint {
  id: string;
  t: number;
  x: number;
  y: number;
  colour: string;
}

/**
 * The replayed round at time `t`: only events at or before t are drawn, the newest ones emphasised (they fade into the
 * picture over a few seconds). Players are never drawn between events: GRID has no movement track.
 */
export interface SceneRound {
  t: number;
  casts: SceneRoundCast[];
  kills: SceneRoundKill[];
  contacts: SceneRoundPoint[];
  plant?: SceneRoundPoint;
  /** Hovered event (map or feed): ringed. */
  focus?: string | undefined;
}

export type HitKind = 'setup' | 'contact' | 'plant' | 'op' | 'collision' | 'event';

export interface Hit {
  kind: HitKind;
  id: string;
}

export function hitKey(h: Hit | undefined): string {
  return h ? `${h.kind}:${h.id}` : '';
}

/** Inside the window, with the clock's open ends (all of the buy phase, all of 1:40+). */
export function inSceneWindow(t: number, w: readonly [number, number]): boolean {
  return (w[0] <= -30 || t >= w[0]) && (w[1] >= 100 || t < w[1]);
}

/** Deterministic display jitter in [−25, 25] cm: positions are rounded to 0.5 m in the shards, so dots on the same
 *  lattice point would stack; the jitter stays inside the rounding cell (display only, never used for numbers). */
export function jitter(i: number, salt = 0): [number, number] {
  let h = (i * 374761393 + salt * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  const a = ((h & 0xffff) / 0xffff) * 50 - 25;
  const b = (((h >>> 16) & 0xffff) / 0xffff) * 50 - 25;
  return [a, b];
}

/** The same jitter as a lookup table (no allocation while drawing): JITTER[2k], JITTER[2k + 1] for k = (i·7 + salt) mod n. */
export const JITTER_N = 4096;
export const JITTER: Float32Array = (() => {
  const t = new Float32Array(2 * JITTER_N);
  for (let k = 0; k < JITTER_N; k++) {
    const [a, b] = jitter(k, 1);
    t[2 * k] = a;
    t[2 * k + 1] = b;
  }
  return t;
})();

export function jitterIndex(i: number, salt: number): number {
  return 2 * ((i * 7 + salt * 131) % JITTER_N);
}
