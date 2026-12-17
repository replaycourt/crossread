// Training and target rounds of a backtest (SPEC §7.1): for a target map M of team O (start t₀, O's side s), the
// training data are O's usable maps on the same map with start < t₀, outside M's series, in O's roster era relative
// to t₀ (lineup = O's latest map before t₀ on any map). The target rounds are O's regulation rounds on side s in M.
import type { Side, TeamMapShard } from '../contract/index.ts';
import { rosterEra, type EraMap, type EraMode } from '../metrics/era.ts';

/** Rounds per regulation map (two halves of 12); overtime rounds are never scored. */
export const REGULATION_ROUNDS = 24;

/** One map of a team on any map: what the roster era needs (players as nicknames, as in shards). */
export type LineupHistory = readonly EraMap[];

export function seriesOf(gameKey: string): string {
  const i = gameKey.indexOf(':');
  return i < 0 ? gameKey : gameKey.slice(0, i);
}

/** Lineup history from the team's shards (all its maps); pass every shard of the team for the era to be exact. */
export function historyFromShards(shards: readonly TeamMapShard[]): EraMap[] {
  const seen = new Set<string>();
  const out: EraMap[] = [];
  for (const s of shards) {
    for (const g of s.games) {
      if (seen.has(g.key)) continue;
      seen.add(g.key);
      out.push({ key: g.key, date: g.date, players: g.lineup });
    }
  }
  return out;
}

export interface TrainingOptions {
  /** Index into `shard.games` of the target map. */
  target: number;
  /** The team's side in the scored half. */
  side: Side;
  era?: EraMode;
  /** Lineup history over all of the team's maps; without it the era is judged from this map's games only. */
  history?: LineupHistory;
}

export interface TrainingSet {
  /** ISO time one second before the target map starts: no round at or after it is read. */
  cutoff: string;
  /** Lineup the era is measured against (the team's latest map before the target). */
  lineup: string[];
  era: EraMode;
  /** Indices into `shard.games` used for training, oldest first. */
  games: number[];
  /** Earlier maps on this map left out, with the reason. */
  excluded: { game: number; reason: 'era' | 'same-series' }[];
  /** Indices into `shard.rounds`: the team's rounds on `side` in the training games. */
  rounds: number[];
  side: Side;
  /** True when the era was judged from this map's games only (no cross-map history given). */
  eraFromThisMapOnly: boolean;
}

function cutoffOf(date: string): string {
  return new Date(Date.parse(date) - 1000).toISOString();
}

export function trainingSet(shard: TeamMapShard, opts: TrainingOptions): TrainingSet {
  const target = shard.games[opts.target];
  if (!target) throw new RangeError(`no game ${opts.target} in shard ${shard.team}/${shard.map}`);
  const era = opts.era ?? 'current';
  const history = opts.history ?? shard.games.map((g) => ({ key: g.key, date: g.date, players: g.lineup }));
  const e = rosterEra(history, era, target.date);
  const inEra = new Set(e.inEra);
  const targetSeries = seriesOf(target.key);
  const games: number[] = [];
  const excluded: TrainingSet['excluded'] = [];
  shard.games.forEach((g, i) => {
    if (g.date >= target.date) return;
    if (seriesOf(g.key) === targetSeries) excluded.push({ game: i, reason: 'same-series' });
    else if (!inEra.has(g.key)) excluded.push({ game: i, reason: 'era' });
    else games.push(i);
  });
  games.sort((a, b) => (shard.games[a]!.date < shard.games[b]!.date ? -1 : 1));
  const use = new Set(games);
  const rounds: number[] = [];
  shard.rounds.forEach((r, i) => {
    if (use.has(r.g) && r.side === opts.side) rounds.push(i);
  });
  return {
    cutoff: cutoffOf(target.date), lineup: e.lineup, era, games, excluded, rounds, side: opts.side,
    eraFromThisMapOnly: opts.history === undefined,
  };
}

/** Indices into `shard.rounds` of the team's regulation rounds on `side` in game `target`, in round order. */
export function targetRounds(shard: TeamMapShard, target: number, side: Side): number[] {
  const out: number[] = [];
  shard.rounds.forEach((r, i) => {
    if (r.g === target && r.side === side && r.r <= REGULATION_ROUNDS) out.push(i);
  });
  return out.sort((a, b) => shard.rounds[a]!.r - shard.rounds[b]!.r);
}

/** Distinct training maps behind a set of round indices. */
export function mapsBehind(shard: TeamMapShard, rounds: readonly number[]): number {
  return new Set(rounds.map((i) => shard.rounds[i]!.g)).size;
}
