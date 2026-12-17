// Forecast patterns of the frozen brief (SPEC §7.1 step 2) and how a round is counted for each. Selection reads the
// training rounds only. Every pattern is a per-round yes/no of the team (O) on one side:
// - habit (M8): player p (on agent g) cast ability a with zone z in phase φ; counted only in rounds p plays g
// - operator (M10): any player of O had an Operator at the barrier drop
// - firstKill (M1): O made the round's first kill
// - duel (collision, M2 × M3): the round's first kill (either team) has its victim in super-region R
// - noPlant (M7 / its attack mirror): the round ended without a plant
// - win: O won the round
import type { Phase, ShardGame, ShardRound, TeamMapShard } from '../contract/index.ts';
import { abilityInfo } from '../abilities/catalogue.ts';
import { phaseOf } from '../metrics/phase.ts';
import type { TrainingSet } from './training.ts';
import { enoughSample, evidence, wilson } from './wilson.ts';

export type PatternKind = 'habit' | 'operator' | 'firstKill' | 'duel' | 'noPlant' | 'win';
export type Region = 'A' | 'B' | 'C' | 'Mid' | 'Atk' | 'Def';

export interface Pattern {
  /** Stable id, e.g. "habit:melya|viper|toxic-screen|A Sewer|buy", "duel:A", "win". */
  id: string;
  kind: PatternKind;
  /** habit only. */
  player?: string;
  agent?: string;
  ability?: string;
  zone?: string;
  phase?: Phase;
  /** duel only. */
  region?: Region;
  /** Training rounds with the pattern (k) of the rounds it could happen in (n). */
  k: number;
  n: number;
  /** Training maps behind n. */
  maps: number;
  /** Training counts per map [k, n], oldest map first (shows the map-to-map spread behind k/n). */
  perMap?: [number, number][];
  /** Between-map correlation ρ the forecast uses (0 = rounds treated as independent); see dispersion.ts. */
  rho?: number;
}

export const MAX_PATTERNS = 12;
export const MAX_HABITS = 7;
export const MAX_DUELS = 2;
/** Ability kinds whose zone is a movement or self buff, not a read of the map: never a forecast. */
const NOT_A_READ = new Set(['self']);

/** Super-region of a zone name ("A Long" → A, "Attacker Side Spawn" → Atk); see zoneName() in metrics/zones.ts. */
export function regionOfZone(zone: string | undefined): Region | undefined {
  if (!zone) return undefined;
  if (zone.startsWith('Attacker Side')) return 'Atk';
  if (zone.startsWith('Defender Side')) return 'Def';
  const head = zone.split(' ', 1)[0];
  return head === 'A' || head === 'B' || head === 'C' || head === 'Mid' ? head : undefined;
}

/** Cast indices per round index of a shard. */
export type CastIndex = ReadonlyMap<number, readonly number[]>;

export function castIndex(shard: TeamMapShard): CastIndex {
  const out = new Map<number, number[]>();
  shard.casts.round.forEach((r, i) => {
    const list = out.get(r);
    if (list) list.push(i);
    else out.set(r, [i]);
  });
  return out;
}

function playsAgent(game: ShardGame, player: string, agent: string): boolean {
  for (let i = 0; i < game.lineup.length; i++) if (game.lineup[i] === player && game.agents[i] === agent) return true;
  return false;
}

/** Can pattern p happen in round `ri` at all (habit: the player is on that agent in this map)? */
export function applies(p: Pattern, shard: TeamMapShard, ri: number): boolean {
  if (p.kind !== 'habit') return true;
  const round = shard.rounds[ri];
  const game = round ? shard.games[round.g] : undefined;
  return !!game && playsAgent(game, p.player!, p.agent!);
}

/** Did pattern p happen in round `ri`? (Call `applies` first for habits.) */
export function hits(p: Pattern, shard: TeamMapShard, ri: number, casts: CastIndex): boolean {
  const round = shard.rounds[ri];
  if (!round) return false;
  switch (p.kind) {
    case 'operator':
      return round.opHolders.length > 0;
    case 'firstKill':
      return round.fk?.by === 'us';
    case 'duel':
      return regionOfZone(round.fk?.zone) === p.region;
    case 'noPlant':
      return !round.plant;
    case 'win':
      return round.won;
    case 'habit': {
      const c = shard.casts;
      for (const i of casts.get(ri) ?? []) {
        if (c.player[i] === p.player && c.agent[i] === p.agent && c.ability[i] === p.ability && c.zone[i] === p.zone
          && phaseOf(c.t[i]!) === p.phase) return true;
      }
      return false;
    }
  }
}

/** Count pattern p over the given rounds: k = rounds with it, n = rounds where it applies. */
export function countPattern(p: Pattern, shard: TeamMapShard, rounds: readonly number[], casts: CastIndex): { k: number; n: number } {
  let k = 0;
  let n = 0;
  for (const ri of rounds) {
    if (!applies(p, shard, ri)) continue;
    n++;
    if (hits(p, shard, ri, casts)) k++;
  }
  return { k, n };
}

function habitKey(player: string, agent: string, ability: string, zone: string, phase: Phase): string {
  return `${player}|${agent}|${ability}|${zone}|${phase}`;
}

function byStrength(a: Pattern, b: Pattern): number {
  const d = wilson(b.k, b.n).lo - wilson(a.k, a.n).lo;
  return d !== 0 ? d : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Utility-habit candidates (M8) over the training rounds, every one that passes the ranked rule. */
export function habitCandidates(shard: TeamMapShard, rounds: readonly number[], casts: CastIndex): Pattern[] {
  const denom = new Map<string, { n: number; maps: Set<number> }>();
  const hit = new Map<string, { k: number; maps: Set<number> }>();
  const c = shard.casts;
  for (const ri of rounds) {
    const round = shard.rounds[ri]!;
    const game = shard.games[round.g]!;
    game.lineup.forEach((player, i) => {
      const key = `${player}|${game.agents[i] ?? ''}`;
      const d = denom.get(key) ?? { n: 0, maps: new Set<number>() };
      d.n++;
      d.maps.add(round.g);
      denom.set(key, d);
    });
    const seen = new Set<string>();
    for (const i of casts.get(ri) ?? []) {
      const kind = abilityInfo(c.ability[i]!)?.kind;
      if (kind && NOT_A_READ.has(kind)) continue;
      const key = habitKey(c.player[i]!, c.agent[i]!, c.ability[i]!, c.zone[i]!, phaseOf(c.t[i]!));
      if (seen.has(key)) continue;
      seen.add(key);
      const h = hit.get(key) ?? { k: 0, maps: new Set<number>() };
      h.k++;
      h.maps.add(round.g);
      hit.set(key, h);
    }
  }
  const out: Pattern[] = [];
  for (const [key, h] of hit) {
    const [player, agent, ability, zone, phase] = key.split('|') as [string, string, string, string, Phase];
    const d = denom.get(`${player}|${agent}`);
    if (!d || !zone) continue;
    if (h.maps.size < 2 || evidence(h.k, d.n, d.maps.size) !== 'ranked') continue;
    out.push({ id: `habit:${key}`, kind: 'habit', player, agent, ability, zone, phase, k: h.k, n: d.n, maps: d.maps.size });
  }
  return out.sort(byStrength);
}

function outcome(kind: PatternKind, shard: TeamMapShard, rounds: readonly number[], casts: CastIndex, maps: number, region?: Region): Pattern {
  const p: Pattern = { id: region ? `${kind}:${region}` : kind, kind, k: 0, n: 0, maps };
  if (region) p.region = region;
  const { k, n } = countPattern(p, shard, rounds, casts);
  p.k = k;
  p.n = n;
  return p;
}

/**
 * Up to 12 forecast patterns from the training rounds only (SPEC §7.1): up to 7 utility habits (ranked rule, one per
 * player-ability, strongest Wilson lower bound first), Operator bought, first kill, up to 2 duel regions (ranked
 * rule), no plant, round won. Base-rate patterns (Operator, first kill, no plant, win) need the sample part of the
 * ranked rule only (N ≥ 10 from ≥ 2 maps): a low rate is a forecast too.
 */
/** Training counts of p per map, oldest first. */
export function perMapCounts(p: Pattern, shard: TeamMapShard, training: TrainingSet, casts: CastIndex): [number, number][] {
  const byGame = new Map<number, number[]>();
  for (const ri of training.rounds) {
    const g = shard.rounds[ri]!.g;
    const list = byGame.get(g);
    if (list) list.push(ri);
    else byGame.set(g, [ri]);
  }
  return training.games.flatMap((g) => {
    const rs = byGame.get(g);
    if (!rs) return [];
    const { k, n } = countPattern(p, shard, rs, casts);
    return n > 0 ? [[k, n] as [number, number]] : [];
  });
}

export function selectPatterns(shard: TeamMapShard, training: TrainingSet, casts: CastIndex = castIndex(shard)): Pattern[] {
  const rounds = training.rounds;
  const maps = new Set(rounds.map((ri) => shard.rounds[ri]!.g)).size;
  if (!enoughSample(rounds.length, maps)) return [];
  const habits: Pattern[] = [];
  const perPlayerAbility = new Set<string>();
  for (const h of habitCandidates(shard, rounds, casts)) {
    const pa = `${h.player}|${h.ability}`;
    if (perPlayerAbility.has(pa)) continue;
    perPlayerAbility.add(pa);
    habits.push(h);
    if (habits.length === MAX_HABITS) break;
  }
  const duels = (['A', 'B', 'C', 'Mid'] as Region[])
    .map((r) => outcome('duel', shard, rounds, casts, maps, r))
    .filter((p) => evidence(p.k, p.n, maps) === 'ranked')
    .sort(byStrength)
    .slice(0, MAX_DUELS);
  const base = (['operator', 'firstKill', 'noPlant', 'win'] as PatternKind[]).map((k) => outcome(k, shard, rounds, casts, maps));
  const room = MAX_PATTERNS - habits.length - base.length;
  const [operator, firstKill, noPlant, win] = base as [Pattern, Pattern, Pattern, Pattern];
  const chosen = [...habits, operator, firstKill, ...duels.slice(0, Math.max(0, room)), noPlant, win];
  for (const p of chosen) p.perMap = perMapCounts(p, shard, training, casts);
  return chosen;
}

/** Round view used by the deviation replay and the rounds strip. */
export interface RoundRef {
  index: number;
  round: ShardRound;
  game: ShardGame;
}
