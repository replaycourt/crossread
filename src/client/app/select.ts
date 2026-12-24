// The rounds behind every number: one team's shard cut to the active scope (side, roster era, patch window, buy).
// Board, Counters and Brief all count from `TeamScope.rounds`, so "rounds on side s under the active filters"
// (SPEC §5) means the same thing on every screen. Pure; tested in select.test.ts on a synthetic shard.
import type { IndexTeam, MapId, Side, TeamMapShard } from '../../shared/contract/index.ts';
import { ABILITIES } from '../../shared/abilities/catalogue.ts';
import { rosterEra, type EraMap } from '../../shared/metrics/era.ts';
import { PLAYER_COLORS, PLAYER_OTHER } from '../ui/tokens.ts';
import { comparePatch, patchRange } from '../ui/format.ts';
import { CLOCK_MAX, CLOCK_MIN, type BuyFilter, type ClockWindow, type EraOption } from './route.ts';

export interface LineupEntry {
  /** In-game nickname. */
  name: string;
  /** Agent display name on this map (latest in-scope map the player played), or null without one. */
  agent: string | null;
  /** Player colour (opponent's five: --p1 … --p5 in lineup order). */
  color: string;
}

export interface EraInfo {
  mode: EraOption;
  /** The reference lineup (nicknames). */
  lineup: string[];
  /** First map of the current lineup across all maps (index), ISO. */
  start: string | undefined;
  /** Games (indices) the era option keeps out. */
  excluded: number[];
  /** Players of the latest excluded game who are not in the lineup (the "3 of 5 different"), or null. */
  latestExcludedDiff: { different: number; of: number; date: string } | null;
}

export interface TeamScope {
  team: IndexTeam;
  map: MapId;
  /** The side this team plays in the view. */
  side: Side;
  shard: TeamMapShard;
  era: EraInfo;
  /** Game indices in scope (era and patch), oldest first. */
  games: number[];
  /** Round indices on `side` in those games, before the buy filter (the Rounds chips count from these). */
  roundsAnyBuy: number[];
  /** Round indices on `side` in scope after the buy filter: the N of every proportion. */
  rounds: number[];
  /** 1 for every round index in `rounds` (fast cast / kill filtering). */
  roundMask: Uint8Array;
  /** Rounds per buy filter on `side` in scope (chip counts). */
  buyCounts: Record<BuyFilter, number>;
  /** Every patch of the era's maps with the rounds on `side` since then (any buy, whatever the patch filter), oldest first. */
  sincePatch: { patch: string; rounds: number }[];
  /** Maps, opponents and patches behind `rounds`. */
  maps: number;
  opponents: number;
  patches: string;
  /** The current five with agent and colour. */
  lineup: LineupEntry[];
  colorOf(player: string): string;
  /** Games (indices, newest first) against `vsTeam`. */
  meetings: number[];
}

export interface SelectOptions {
  side: Side;
  era: EraOption;
  buy: BuyFilter;
  /** 'all', "12.02-12.11" (inclusive) or "12.08-" (since). */
  patch: string;
  /** Exclusive ISO cut-off (backtests): only maps before it, era relative to it. */
  before?: string;
  /** The other team of the matchup (for `meetings`). */
  vsTeam?: string;
}

const AGENT_NAMES = new Map<string, string>(Object.values(ABILITIES).map((a) => [a.agent.toLowerCase(), a.agent]));

/** GRID agent name (lower case) → display name ("kay/o" → "KAY/O"). */
export function agentName(grid: string): string {
  return AGENT_NAMES.get(grid.toLowerCase()) ?? (grid ? grid[0]!.toUpperCase() + grid.slice(1) : grid);
}

export function buyPasses(filter: BuyFilter, buy: TeamMapShard['rounds'][number]['buy']): boolean {
  switch (filter) {
    case 'all': return true;
    case 'full': return buy === 'full';
    case 'ecoforce': return buy === 'eco' || buy === 'force';
    case 'pistol': return buy === 'pistol';
  }
}

function patchPasses(patch: string, range: string): boolean {
  if (range === 'all') return true;
  const [lo = '', hi = ''] = range.split('-');
  return comparePatch(patch, lo) >= 0 && (hi === '' || comparePatch(patch, hi) <= 0);
}

const NOW = '9999-12-31T00:00:00.000Z';

export function selectTeam(team: IndexTeam, shard: TeamMapShard, opts: SelectOptions): TeamScope {
  const games = shard.games;
  const eraMaps: EraMap[] = games.map((g, i) => ({ key: String(i), date: g.date, players: g.lineup }));
  // Reference lineup: the team's latest map on any map (index) for "now"; the latest map before the cut-off otherwise.
  const anchor = opts.before === undefined ? [{ key: 'now', date: NOW, players: team.lineup.map((p) => p.name) }] : [];
  const era = rosterEra([...eraMaps, ...anchor], opts.era, opts.before);
  const inEra = new Set(era.inEra.filter((k) => k !== 'now').map(Number));
  const excluded = era.excluded.map(Number);
  const lineupSet = new Set(era.lineup);

  const inScope = new Uint8Array(games.length);
  const gameList: number[] = [];
  games.forEach((g, i) => {
    if (inEra.has(i) && patchPasses(g.patch, opts.patch)) {
      inScope[i] = 1;
      gameList.push(i);
    }
  });

  const roundsAnyBuy: number[] = [];
  const rounds: number[] = [];
  const roundMask = new Uint8Array(shard.rounds.length);
  const buyCounts: Record<BuyFilter, number> = { all: 0, full: 0, ecoforce: 0, pistol: 0 };
  const gamesWithRounds = new Set<number>();
  const perPatch = new Map<string, number>();
  shard.rounds.forEach((r, i) => {
    if (r.side !== opts.side) return;
    const patch = games[r.g]!.patch;
    if (inEra.has(r.g)) perPatch.set(patch, (perPatch.get(patch) ?? 0) + 1);
    if (!inScope[r.g]) return;
    roundsAnyBuy.push(i);
    buyCounts.all++;
    if (r.buy === 'full') buyCounts.full++;
    else if (r.buy === 'eco' || r.buy === 'force') buyCounts.ecoforce++;
    else if (r.buy === 'pistol') buyCounts.pistol++;
    if (buyPasses(opts.buy, r.buy)) {
      rounds.push(i);
      roundMask[i] = 1;
      gamesWithRounds.add(r.g);
    }
  });

  const eraPatches = [...perPatch.keys()].sort(comparePatch);
  const sincePatch = eraPatches.map((patch, i) => ({ patch, rounds: eraPatches.slice(i).reduce((a, p) => a + perPatch.get(p)!, 0) }));

  const used = [...gamesWithRounds].map((i) => games[i]!);
  const lastExcluded = excluded.at(-1);
  let latestExcludedDiff: EraInfo['latestExcludedDiff'] = null;
  if (lastExcluded !== undefined) {
    const g = games[lastExcluded]!;
    latestExcludedDiff = { different: g.lineup.filter((p) => !lineupSet.has(p)).length, of: g.lineup.length, date: g.date };
  }

  // Colours follow the index lineup order (stable across maps); agents from the latest in-scope game of each player.
  const order = opts.before === undefined ? team.lineup.map((p) => p.name) : era.lineup;
  const color = new Map(order.map((name, i) => [name, PLAYER_COLORS[i] ?? PLAYER_OTHER]));
  const lineup: LineupEntry[] = order.map((name) => {
    let agent: string | null = null;
    for (let i = gameList.length - 1; i >= 0 && agent === null; i--) {
      const g = games[gameList[i]!]!;
      const k = g.lineup.indexOf(name);
      if (k >= 0 && g.agents[k]) agent = agentName(g.agents[k]);
    }
    return { name, agent, color: color.get(name) ?? PLAYER_OTHER };
  });

  const meetings: number[] = [];
  if (opts.vsTeam) for (let i = games.length - 1; i >= 0; i--) if (games[i]!.opp === opts.vsTeam && (opts.before === undefined || games[i]!.date < opts.before)) meetings.push(i);

  return {
    team,
    map: shard.map,
    side: opts.side,
    shard,
    era: { mode: opts.era, lineup: era.lineup, start: opts.before === undefined ? team.eraStart : era.eraStart, excluded, latestExcludedDiff },
    games: gameList,
    roundsAnyBuy,
    rounds,
    roundMask,
    buyCounts,
    sincePatch,
    maps: used.length,
    opponents: new Set(used.map((g) => g.opp)).size,
    patches: patchRange(used.map((g) => g.patch)),
    lineup,
    colorOf: (player) => color.get(player) ?? PLAYER_OTHER,
    meetings,
  };
}

function inWindow(t: number, w: ClockWindow | undefined): boolean {
  if (!w) return true;
  const from = w.from <= CLOCK_MIN ? Number.NEGATIVE_INFINITY : w.from;
  const to = w.to >= CLOCK_MAX ? Number.POSITIVE_INFINITY : w.to;
  return t >= from && t < to;
}

/** Cast indices of in-scope rounds, optionally inside a round-clock window. */
export function castsInScope(ts: TeamScope, window?: ClockWindow): number[] {
  const { round, t } = ts.shard.casts;
  const out: number[] = [];
  for (let i = 0; i < round.length; i++) if (ts.roundMask[round[i]!] && inWindow(t[i]!, window)) out.push(i);
  return out;
}
