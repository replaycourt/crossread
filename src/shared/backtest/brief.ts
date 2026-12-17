// The frozen brief (SPEC §7.1 step 3): the forecast patterns with their training counts, serialised canonically and
// hashed (SHA-256) before a single target round is read. `freezeBrief` only ever sees the training rounds: it gets a
// copy of the shard cut at the cut-off, so the target map cannot leak into the selection even by mistake.
import type { MapId, Side, TeamMapShard } from '../contract/index.ts';
import type { EraMode } from '../metrics/era.ts';
import { icc, pooledIcc } from '../stats/dispersion.ts';
import { castIndex, selectPatterns, type Pattern } from './patterns.ts';
import { canonicalJson, sha256Hex } from './sha256.ts';
import { trainingSet, type LineupHistory, type TrainingSet } from './training.ts';

/** Bumped whenever pattern selection or counting changes: old hashes then no longer match on purpose. */
export const BRIEF_GENERATOR = 'crossread-brief/1';

export interface FrozenBrief {
  generator: string;
  team: string;
  map: MapId;
  /** The team's side in the forecast half. */
  side: Side;
  /** The match the brief is for (scheduled, not yet played): its game key and opponent id. */
  target: { key: string; opp: string };
  /** Data cut-off: nothing at or after the target's start is read (start − 1 s). */
  cutoff: string;
  era: { mode: EraMode; lineup: string[]; fromThisMapOnly: boolean };
  /** Training maps (oldest first) and the rounds on `side` in them. */
  training: { maps: { key: string; date: string; opp: string; flagged: boolean }[]; rounds: number; excluded: number };
  /** How the forecast treats map-to-map variation (dispersion.ts); each pattern carries its ρ. */
  model: { dispersion: Dispersion };
  patterns: Pattern[];
}

/**
 * 'none': rounds independent (plain Jeffreys Beta-Binomial, SPEC §7.2 as written); 'brief': one ρ pooled over the
 * brief's own patterns from their per-map training counts; 'pattern': each pattern's own ρ.
 */
export type Dispersion = 'none' | 'brief' | 'pattern';
export const DEFAULT_DISPERSION: Dispersion = 'pattern';

export function assignRho(patterns: Pattern[], mode: Dispersion): void {
  const pooled = mode === 'brief' ? pooledIcc(patterns.map((p) => p.perMap ?? [])) : 0;
  for (const p of patterns) p.rho = mode === 'none' ? 0 : mode === 'brief' ? pooled : icc(p.perMap ?? []);
}

export interface Frozen {
  brief: FrozenBrief;
  /** SHA-256 (hex) of the canonical JSON of `brief`. */
  hash: string;
  training: TrainingSet;
}

export function briefHash(brief: FrozenBrief): string {
  return sha256Hex(canonicalJson(brief));
}

/** The shard cut at the cut-off: games before the target start only, with their rounds and casts re-indexed. */
export function shardBefore(shard: TeamMapShard, before: string): TeamMapShard {
  const gameMap = new Map<number, number>();
  const games = shard.games.filter((g, i) => {
    if (g.date >= before) return false;
    gameMap.set(i, gameMap.size);
    return true;
  });
  const roundMap = new Map<number, number>();
  const rounds = shard.rounds.flatMap((r, i) => {
    const g = gameMap.get(r.g);
    if (g === undefined) return [];
    roundMap.set(i, roundMap.size);
    return [{ ...r, g }];
  });
  const pick = <T extends object>(cols: T, rowOk: (row: number) => number | undefined): T => {
    const out: Record<string, unknown[]> = {};
    const keys = Object.keys(cols) as (keyof T & string)[];
    const first = (cols as Record<string, unknown[]>)['round'] ?? [];
    for (const k of keys) out[k] = [];
    first.forEach((_, row) => {
      const newRound = rowOk(row);
      if (newRound === undefined) return;
      for (const k of keys) out[k]!.push(k === 'round' ? newRound : (cols as Record<string, unknown[]>)[k]![row]);
    });
    return out as T;
  };
  const casts = pick(shard.casts, (row) => roundMap.get(shard.casts.round[row]!));
  const kills = pick(shard.kills, (row) => roundMap.get(shard.kills.round[row]!));
  return { team: shard.team, map: shard.map, games, rounds, casts, kills };
}

export interface FreezeOptions {
  /** Index into `shard.games` of the target map. */
  target: number;
  side: Side;
  era?: EraMode;
  history?: LineupHistory;
  dispersion?: Dispersion;
}

/** Build and hash the brief for a target map from the training data only. */
export function freezeBrief(shard: TeamMapShard, opts: FreezeOptions): Frozen {
  const target = shard.games[opts.target];
  if (!target) throw new RangeError(`no game ${opts.target} in shard ${shard.team}/${shard.map}`);
  const before = shardBefore(shard, target.date);
  // The cut shard has no target; add a stub with what is known before the match (key, date, opponent) and nothing
  // the match itself produced (lineup, agents, result, side).
  const stub = { ...target, lineup: [], agents: [], result: [0, 0] as [number, number], startSide: opts.side };
  const probe: TeamMapShard = { ...before, games: [...before.games, stub], rounds: before.rounds };
  const history = opts.history?.filter((m) => m.date < target.date);
  const trainOpts: Parameters<typeof trainingSet>[1] = { target: before.games.length, side: opts.side };
  if (opts.era) trainOpts.era = opts.era;
  if (history) trainOpts.history = history;
  const training = trainingSet(probe, trainOpts);
  const patterns = selectPatterns(before, training, castIndex(before));
  const dispersion = opts.dispersion ?? DEFAULT_DISPERSION;
  assignRho(patterns, dispersion);
  const brief: FrozenBrief = {
    generator: BRIEF_GENERATOR,
    team: shard.team,
    map: shard.map,
    side: opts.side,
    target: { key: target.key, opp: target.opp },
    cutoff: training.cutoff,
    era: { mode: training.era, lineup: [...training.lineup].sort(), fromThisMapOnly: training.eraFromThisMapOnly },
    training: {
      maps: training.games.map((i) => {
        const g = before.games[i]!;
        return { key: g.key, date: g.date, opp: g.oppName, flagged: g.flagged };
      }),
      rounds: training.rounds.length,
      excluded: training.excluded.length,
    },
    model: { dispersion },
    patterns,
  };
  return { brief, hash: briefHash(brief), training };
}
