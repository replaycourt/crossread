// League rates (SPEC §5 M14) and the league rate shown next to a habit. One counting rule for both ends: the pipeline
// builds data/baselines/<map>.json with `addShard` over every team-map shard (each round once per team, so each side is
// counted from the team that played it), and the client subtracts the scouted team's own rounds with the same code,
// so "league" always means the OTHER teams on the same map and side, in the same circuit and patch major.
//
// Habit keys follow M8: "agent|ability|zone|phase"; n = rounds with such a cast by a player on that agent, N = rounds
// that agent played on that side (agents are unique within a team, so a round counts at most once per key).
import type { Baselines, BaselineSide, Count, Phase, ShardGame, Side, Site, TeamMapShard } from '../contract/index.ts';
import { overlaps, wilson } from '../stats/wilson.ts';
import { phaseOf } from './phase.ts';

/** "12.08" → "12". */
export function patchMajor(patch: string): string {
  return patch.split('.')[0] ?? patch;
}

/** Group key of the baselines: "<circuit>|<patch major>", e.g. "Game Changers NA|12". */
export function groupKey(circuit: string, patch: string): string {
  return `${circuit}|${patchMajor(patch)}`;
}

export function habitKey(agent: string, ability: string, zone: string, phase: Phase): string {
  return `${agent}|${ability}|${zone}|${phase}`;
}

/** Maps with a C site (plants per site count A, B and C there; A and B elsewhere). */
const THREE_SITES = new Set(['haven', 'lotus']);

export function emptySide(side: Side): BaselineSide {
  const s: BaselineSide = { rounds: 0, firstKill: [0, 0], operator: [0, 0], habits: {}, planted: [0, 0], plantWins: [0, 0], agents: {}, teams: [] };
  if (side === 'atk') s.plants = {};
  else s.noPlantWins = [0, 0];
  return s;
}

function inc(c: Count, hit: boolean): void {
  c[0] += hit ? 1 : 0;
  c[1] += 1;
}

/**
 * Count one team-map shard into `b` (habit counts are numerators only until `finishBaselines`). `groupOf` names the
 * group of a game; games for which it returns undefined are skipped.
 */
export function addShard(b: Baselines, shard: TeamMapShard, groupOf: (game: ShardGame) => string | undefined): void {
  const c = shard.casts;
  const castsByRound = new Map<number, number[]>();
  c.round.forEach((r, i) => {
    const list = castsByRound.get(r);
    if (list) list.push(i);
    else castsByRound.set(r, [i]);
  });
  const sites: Site[] = THREE_SITES.has(shard.map) ? ['A', 'B', 'C'] : ['A', 'B'];
  shard.rounds.forEach((round, ri) => {
    const game = shard.games[round.g];
    if (!game) return;
    const group = groupOf(game);
    if (group === undefined) return;
    const sides = (b.groups[group] ??= { atk: emptySide('atk'), def: emptySide('def') });
    const s = sides[round.side];
    s.rounds++;
    const teams = (s.teams ??= []);
    if (!teams.includes(shard.team)) teams.push(shard.team);
    inc(s.firstKill, round.fk?.by === 'us');
    inc(s.operator, round.opHolders.length > 0);
    inc((s.planted ??= [0, 0]), !!round.plant);
    if (round.plant) inc((s.plantWins ??= [0, 0]), round.won);
    if (round.side === 'atk' && s.plants) for (const site of sites) inc((s.plants[site] ??= [0, 0]), round.plant?.site === site);
    if (round.side === 'def' && s.noPlantWins && !round.plant) inc(s.noPlantWins, round.won);
    const agents = (s.agents ??= {});
    for (const agent of game.agents) {
      agents[agent] = (agents[agent] ?? 0) + 1;
      const keys = new Set<string>();
      for (const i of castsByRound.get(ri) ?? []) {
        if (c.agent[i] !== agent) continue;
        keys.add(habitKey(agent, c.ability[i]!, c.zone[i]!, phaseOf(c.t[i]!)));
      }
      for (const key of keys) (s.habits[key] ??= [0, 0])[0]++;
    }
  });
}

function agentOfKey(key: string): string {
  return key.slice(0, key.indexOf('|'));
}

/** Fill habit denominators from the per-agent round counts; drop habits under `minHabit` rounds (pipeline: 1 keeps all). */
export function finishBaselines(b: Baselines, minHabit = 1): Baselines {
  for (const sides of Object.values(b.groups)) {
    for (const s of Object.values(sides)) {
      const habits: Record<string, Count> = {};
      for (const [k, v] of Object.entries(s.habits)) {
        if (v[0] < minHabit) continue;
        habits[k] = [v[0], s.agents?.[agentOfKey(k)] ?? v[1]];
      }
      s.habits = habits;
    }
  }
  return b;
}

// ---------------------------------------------------------------------------------------------------------------------
// The league of a scouted team: baselines minus the team's own rounds

/** League rates are shown from this sample on (otherwise the line says why there is none). */
export const LEAGUE_MIN = { rounds: 30, teams: 2 } as const;

export interface League {
  side: Side;
  /** Group keys the league is drawn from ("Game Changers NA|12"). */
  groups: string[];
  /** Distinct other teams behind the rounds (undefined for baselines written before 0.3.1). */
  teams: number | undefined;
  /** Other teams' rounds on this side. */
  rounds: number;
  firstKill: Count;
  operator: Count;
  planted: Count | undefined;
  plantWins: Count | undefined;
  noPlantWins: Count | undefined;
  plants: Partial<Record<Site, Count>>;
  /** M8 count of other teams for a habit key; N = rounds other teams played that agent on this side. */
  habit(agent: string, ability: string, zone: string, phase: Phase): Count;
  /** Enough other teams and rounds to show a league rate (LEAGUE_MIN). */
  usable: boolean;
}

function sub(a: Count | undefined, b: Count | undefined): Count | undefined {
  if (!a) return undefined;
  return [Math.max(0, a[0] - (b?.[0] ?? 0)), Math.max(0, a[1] - (b?.[1] ?? 0))];
}

export interface LeagueOptions {
  side: Side;
  /** Groups of the scouted games (the scope's circuit and patch majors). */
  groups: ReadonlySet<string>;
  /** Group of one of the team's own games (circuit of the game, else the team's circuit). */
  groupOf: (game: ShardGame) => string;
}

/** The league on one map and side for a team: every other team's rounds in the given groups. */
export function leagueOf(base: Baselines, own: TeamMapShard, opts: LeagueOptions): League {
  const mine: Baselines = { map: base.map, groups: {} };
  addShard(mine, own, (g) => {
    const k = opts.groupOf(g);
    return opts.groups.has(k) ? k : undefined;
  });
  finishBaselines(mine, 1);
  const groups = [...opts.groups].filter((g) => base.groups[g]).sort();
  const pairs = groups.map((g) => ({ all: base.groups[g]![opts.side], me: mine.groups[g]?.[opts.side] }));
  const total = (pick: (s: BaselineSide) => Count | undefined): Count | undefined => {
    let out: Count | undefined;
    for (const { all, me } of pairs) {
      const d = sub(pick(all), me ? pick(me) : undefined);
      if (!d) return undefined;
      out = out ? [out[0] + d[0], out[1] + d[1]] : d;
    }
    return out ?? [0, 0];
  };
  let rounds = 0;
  const others = new Set<string>();
  let known = pairs.length > 0;
  for (const { all, me } of pairs) {
    rounds += all.rounds - (me?.rounds ?? 0);
    if (!all.teams) known = false;
    for (const t of all.teams ?? []) if (t !== own.team) others.add(t);
  }
  const teams = known ? others.size : undefined;
  const plants: Partial<Record<Site, Count>> = {};
  for (const site of ['A', 'B', 'C'] as Site[]) {
    const c = total((s) => s.plants?.[site]);
    if (c && c[1] > 0) plants[site] = c;
  }
  const habit = (agent: string, ability: string, zone: string, phase: Phase): Count => {
    const key = habitKey(agent, ability, zone, phase);
    let n = 0;
    let N = 0;
    for (const { all, me } of pairs) {
      const allN = all.agents?.[agent] ?? Object.entries(all.habits).find(([k]) => agentOfKey(k) === agent)?.[1][1] ?? 0;
      n += Math.max(0, (all.habits[key]?.[0] ?? 0) - (me?.habits[key]?.[0] ?? 0));
      N += Math.max(0, allN - (me?.agents?.[agent] ?? 0));
    }
    return [Math.min(n, N), N];
  };
  return {
    side: opts.side, groups, teams, rounds,
    firstKill: total((s) => s.firstKill) ?? [0, 0],
    operator: total((s) => s.operator) ?? [0, 0],
    planted: total((s) => s.planted),
    plantWins: total((s) => s.plantWins),
    noPlantWins: total((s) => s.noPlantWins),
    plants,
    habit,
    usable: rounds >= LEAGUE_MIN.rounds && (teams === undefined || teams >= LEAGUE_MIN.teams),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Team rate against the league rate

export interface LeagueCompare {
  /** Team rate and league rate. */
  p: number;
  p0: number;
  /** p / p0 (undefined when the league rate is 0). */
  ratio: number | undefined;
  /** 'above' / 'below' when the two 95 % Wilson intervals do not overlap, else 'level' (no clear difference). */
  clear: 'above' | 'below' | 'level';
}

export function compareToLeague(own: Count, league: Count): LeagueCompare | undefined {
  if (own[1] <= 0 || league[1] <= 0) return undefined;
  const p = own[0] / own[1];
  const p0 = league[0] / league[1];
  const a = wilson(own[0], own[1]);
  const b = wilson(league[0], league[1]);
  const clear = overlaps(a, b) ? 'level' : p > p0 ? 'above' : 'below';
  return { p, p0, ratio: p0 > 0 ? p / p0 : undefined, clear };
}

/** "2.2×", "13×" (under 10 with one decimal). */
export function ratioText(ratio: number): string {
  return ratio >= 9.95 ? `${Math.round(ratio)}×` : `${ratio.toFixed(1)}×`;
}
