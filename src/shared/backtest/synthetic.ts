// Synthetic team-map shards for tests and fixture runs of the backtest and calls (made-up teams and players, no GRID
// data). Deterministic: the same spec gives the same shard.
import type { MapId, ShardCast, ShardGame, ShardKill, ShardRound, Side, TeamMapShard } from '../contract/index.ts';

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SynthHabit {
  player: string;
  agent: string;
  ability: string;
  zone: string;
  /** Round time of the cast (negative = buy phase). */
  t: number;
  /** Probability per round on the side. */
  p: number;
}

export interface SynthGame {
  key: string;
  date: string;
  opp?: string;
  oppName?: string;
  lineup: string[];
  agents: string[];
  /** Side of the first half. */
  startSide?: Side;
  /** Regulation rounds played (default 24: 12 per side). */
  rounds?: number;
  flagged?: boolean;
  /** Per-game overrides of habit probabilities (by `player|ability`), e.g. a plan change. */
  habitP?: Record<string, number>;
}

export interface SynthSpec {
  team: string;
  map?: MapId;
  seed?: number;
  games: SynthGame[];
  habits?: SynthHabit[];
  /** Per-round rates on each side. */
  rates?: Partial<Record<Side, { firstKill?: number; win?: number; plant?: number; operator?: number; duelA?: number }>>;
}

const DEFAULT_RATES = {
  atk: { firstKill: 0.5, win: 0.45, plant: 0.6, operator: 0.1, duelA: 0.35 },
  def: { firstKill: 0.55, win: 0.55, plant: 0.5, operator: 0.4, duelA: 0.35 },
} as const;

export function synthShard(spec: SynthSpec): TeamMapShard {
  const rand = rng(spec.seed ?? 7);
  const games: ShardGame[] = [];
  const rounds: ShardRound[] = [];
  const casts: ShardCast[] = [];
  const kills: ShardKill[] = [];
  spec.games.forEach((sg, g) => {
    const startSide = sg.startSide ?? 'def';
    const total = sg.rounds ?? 24;
    let us = 0;
    let them = 0;
    for (let r = 1; r <= total; r++) {
      const side: Side = r <= 12 ? startSide : startSide === 'atk' ? 'def' : 'atk';
      const rates = { ...DEFAULT_RATES[side], ...spec.rates?.[side] };
      const won = rand() < rates.win;
      if (won) us++;
      else them++;
      const fkUs = rand() < rates.firstKill;
      const duelA = rand() < rates.duelA;
      const zone = duelA ? 'A Long' : 'C Site';
      const planted = rand() < rates.plant;
      const op = rand() < rates.operator;
      const ri = rounds.length;
      const round: ShardRound = {
        g, r, side, won, winType: planted ? (won === (side === 'atk') ? 'boom' : 'defuse') : 'elim',
        buy: r === 1 || r === 13 ? 'pistol' : 'full', oppBuy: r === 1 || r === 13 ? 'pistol' : 'full',
        fk: {
          t: 10 + Math.round(rand() * 30), by: fkUs ? 'us' : 'them', killer: fkUs ? sg.lineup[0]! : 'rival1',
          victim: fkUs ? 'rival2' : sg.lineup[1]!, weapon: op && fkUs ? 'operator' : 'vandal',
          kx: 1000, ky: -5000, vx: duelA ? 4000 : 500, vy: duelA ? -4000 : -9000, zone,
        },
        opHolders: op ? [sg.lineup[2]!] : [],
      };
      if (planted) round.plant = { t: 40, site: duelA ? 'A' : 'C', x: 4000, y: -4000, by: side === 'atk' ? sg.lineup[3]! : 'rival3' };
      rounds.push(round);
      kills.push({ round: ri, t: round.fk!.t, killer: round.fk!.killer, victim: round.fk!.victim, weapon: round.fk!.weapon, killerTeam: fkUs ? 'us' : 'them' });
      for (const h of spec.habits ?? []) {
        const idx = sg.lineup.indexOf(h.player);
        if (idx < 0 || sg.agents[idx] !== h.agent || side !== 'def') continue;
        const p = sg.habitP?.[`${h.player}|${h.ability}`] ?? h.p;
        if (rand() < p) casts.push({ round: ri, t: h.t, player: h.player, agent: h.agent, ability: h.ability, slot: 'C', cx: 0, cy: 0, method: 'none', zone: h.zone });
      }
    }
    games.push({
      key: sg.key, date: sg.date, opp: sg.opp ?? 'x9', oppName: sg.oppName ?? 'Rivals', patch: '12.00', lineup: sg.lineup,
      agents: sg.agents, result: [us, them], startSide, flagged: sg.flagged ?? false, supplementHz: 5,
    });
  });
  const col = <T extends object, K extends keyof T>(rows: T[], k: K) => rows.map((r) => (r[k] === undefined ? null : r[k]));
  return {
    team: spec.team,
    map: spec.map ?? 'haven',
    games,
    rounds,
    casts: {
      round: col(casts, 'round') as number[], t: col(casts, 't') as number[], player: col(casts, 'player') as string[],
      agent: col(casts, 'agent') as string[], ability: col(casts, 'ability') as string[], slot: col(casts, 'slot') as ShardCast['slot'][],
      cx: col(casts, 'cx') as number[], cy: col(casts, 'cy') as number[], cz: col(casts, 'cz') as (number | null)[],
      heading: col(casts, 'heading') as (number | null)[], pitch: col(casts, 'pitch') as (number | null)[],
      lx: col(casts, 'lx') as (number | null)[], ly: col(casts, 'ly') as (number | null)[],
      r50: col(casts, 'r50') as (number | null)[], r80: col(casts, 'r80') as (number | null)[],
      method: col(casts, 'method') as ShardCast['method'][], zone: col(casts, 'zone') as string[],
    },
    kills: {
      round: col(kills, 'round') as number[], t: col(kills, 't') as number[], killer: col(kills, 'killer') as string[],
      victim: col(kills, 'victim') as string[], weapon: col(kills, 'weapon') as string[],
      kx: col(kills, 'kx') as (number | null)[], ky: col(kills, 'ky') as (number | null)[],
      vx: col(kills, 'vx') as (number | null)[], vy: col(kills, 'vy') as (number | null)[],
      killerTeam: col(kills, 'killerTeam') as ('us' | 'them')[],
    },
  };
}

/** A five-player team and a stock set of habits used by the tests. */
export const SYNTH_FIVE = ['ash', 'birch', 'cedar', 'dune', 'elm'];
export const SYNTH_AGENTS = ['viper', 'killjoy', 'omen', 'sova', 'neon'];
export const SYNTH_HABITS: SynthHabit[] = [
  { player: 'ash', agent: 'viper', ability: 'poison-cloud', zone: 'C Window', t: -10, p: 0.75 },
  { player: 'birch', agent: 'killjoy', ability: 'alarmbot', zone: 'B Site', t: -20, p: 0.85 },
  { player: 'dune', agent: 'sova', ability: 'recon-bolt', zone: 'A Long', t: 1, p: 0.55 },
  { player: 'cedar', agent: 'omen', ability: 'dark-cover', zone: 'A Site', t: 2, p: 0.08 },
];

/** Eight earlier maps of the current five plus two maps of an older lineup, then map 1 of the target series and the target (key "t:2"). */
export function synthCorpus(seed = 7, targetHabitP?: Record<string, number>): TeamMapShard {
  const old = ['ash', 'oak', 'pine', 'reed', 'sage'];
  const games: SynthGame[] = [
    { key: 'o1:1', date: '2025-05-01T20:00:00.000Z', lineup: old, agents: SYNTH_AGENTS },
    { key: 'o2:1', date: '2025-06-01T20:00:00.000Z', lineup: old, agents: SYNTH_AGENTS },
  ];
  for (let i = 1; i <= 8; i++) {
    games.push({ key: `s${i}:1`, date: `2026-0${i}-1${i}T20:00:00.000Z`, lineup: SYNTH_FIVE, agents: SYNTH_AGENTS });
  }
  games.push({ key: 't:1', date: '2026-10-01T19:00:00.000Z', lineup: SYNTH_FIVE, agents: SYNTH_AGENTS });
  const target: SynthGame = { key: 't:2', date: '2026-10-01T21:00:00.000Z', lineup: SYNTH_FIVE, agents: SYNTH_AGENTS, opp: 'home', oppName: 'Home Team' };
  if (targetHabitP) target.habitP = targetHabitP;
  games.push(target);
  return synthShard({ team: 'opp1', seed, games, habits: SYNTH_HABITS });
}
