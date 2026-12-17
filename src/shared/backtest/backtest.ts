// One backtest end to end (SPEC §7.1–7.4): freeze the brief from the training data, hash it, then (and only then)
// read the target rounds, score them and replay the between-maps alert.
import type { Side, TeamMapShard } from '../contract/index.ts';
import type { EraMode } from '../metrics/era.ts';
import { freezeBrief, type Dispersion, type Frozen } from './brief.ts';
import { deviationReplay, type Replay } from './deviation.ts';
import { castIndex } from './patterns.ts';
import { DEFAULT_LEVEL, scoreBrief, type Scorecard } from './score.ts';
import { targetRounds, trainingSet, type LineupHistory } from './training.ts';

/** SPEC §7.3: a (team, map, side) target is eligible with at least this many training rounds on the side in era. */
export const MIN_TRAINING_ROUNDS = 40;

export interface BacktestOptions {
  /** Index into `shard.games` of the target map. */
  target: number;
  /** The team's side in the scored half. */
  side: Side;
  level?: number;
  era?: EraMode;
  history?: LineupHistory;
  dispersion?: Dispersion;
}

export interface Backtest extends Frozen {
  score: Scorecard;
  replay: Replay;
}

export function runBacktest(shard: TeamMapShard, opts: BacktestOptions): Backtest {
  const freeze: Parameters<typeof freezeBrief>[1] = { target: opts.target, side: opts.side };
  if (opts.era) freeze.era = opts.era;
  if (opts.history) freeze.history = opts.history;
  if (opts.dispersion) freeze.dispersion = opts.dispersion;
  const frozen = freezeBrief(shard, freeze);
  // The brief and its hash exist now; the target rounds are read from here on.
  const target = targetRounds(shard, opts.target, opts.side);
  const casts = castIndex(shard);
  const score = scoreBrief(frozen.brief.patterns, shard, target, opts.level ?? DEFAULT_LEVEL, casts);
  const replay = deviationReplay(frozen.brief.patterns, shard, target, {}, casts);
  return { ...frozen, score, replay };
}

export interface Eligible {
  /** Index into `shard.games`. */
  game: number;
  key: string;
  date: string;
  opp: string;
  oppName: string;
  side: Side;
  /** Training maps and rounds on the side. */
  maps: number;
  rounds: number;
  /** Regulation target rounds on the side. */
  targetRounds: number;
}

/**
 * Targets of a team on this map that a backtest can score: not GRID-flagged, with ≥ `minTraining` training rounds on
 * the side in era (SPEC §7.3). Training is counted with the same rules as the backtest itself.
 */
export function eligibleTargets(shard: TeamMapShard, opts: { history?: LineupHistory; era?: EraMode; minTraining?: number } = {}): Eligible[] {
  const min = opts.minTraining ?? MIN_TRAINING_ROUNDS;
  const out: Eligible[] = [];
  shard.games.forEach((g, gi) => {
    if (g.flagged) return;
    for (const side of ['atk', 'def'] as Side[]) {
      const t: Parameters<typeof trainingSet>[1] = { target: gi, side };
      if (opts.era) t.era = opts.era;
      if (opts.history) t.history = opts.history;
      const training = trainingSet(shard, t);
      if (training.rounds.length < min) continue;
      const scored = targetRounds(shard, gi, side).length;
      if (scored === 0) continue;
      out.push({
        game: gi, key: g.key, date: g.date, opp: g.opp, oppName: g.oppName, side, maps: training.games.length,
        rounds: training.rounds.length, targetRounds: scored,
      });
    }
  });
  return out;
}
