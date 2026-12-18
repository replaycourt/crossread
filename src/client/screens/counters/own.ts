// "Break your own habit" (OwnHabit.tsx): the rounds in scope where the habit repeated, and the record sentence. Pure,
// unit-tested in own.test.ts.
import type { TeamMapShard } from '../../../shared/contract/index.ts';
import { applies, castIndex, hits, type Pattern } from '../../../shared/backtest/patterns.ts';
import type { PatternRecord } from '../../../shared/backtest/readability.ts';
import { phaseOf } from '../../../shared/metrics/phase.ts';

export interface OwnRound {
  id: string;
  ri: number;
  date: string;
  oppName: string;
  r: number;
  /** Round time of the habit's cast in that round. */
  t: number;
  won: boolean;
  flagged: boolean;
}

/** The rounds in scope (the home team's, on its side) where the habit happened, newest first, with its cast time. */
export function habitRounds(p: Pattern, shard: TeamMapShard, rounds: readonly number[]): { rows: OwnRound[]; applicable: number; casts: number[] } {
  const idx = castIndex(shard);
  const c = shard.casts;
  const rows: OwnRound[] = [];
  const casts: number[] = [];
  let applicable = 0;
  for (const ri of rounds) {
    if (!applies(p, shard, ri)) continue;
    applicable++;
    if (!hits(p, shard, ri, idx)) continue;
    const mine = (idx.get(ri) ?? []).filter((i) => c.player[i] === p.player && c.agent[i] === p.agent && c.ability[i] === p.ability && c.zone[i] === p.zone && phaseOf(c.t[i]!) === p.phase);
    casts.push(...mine);
    const r = shard.rounds[ri]!;
    const g = shard.games[r.g]!;
    rows.push({ id: `${g.key}#${r.r}`, ri, date: g.date, oppName: g.oppName, r: r.r, t: Math.min(...mine.map((i) => c.t[i]!)), won: r.won, flagged: g.flagged });
  }
  rows.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.r - b.r));
  return { rows, applicable, casts };
}

export function recordSentence(rec: PatternRecord, where: string): string {
  if (rec.forecasts === 0) return `No earlier ${where} map of yours had a brief that forecast it yet.`;
  if (rec.held === rec.forecasts) return rec.forecasts === 1 ? `The brief frozen before your last ${where} map called it.` : `Briefs frozen before each of your last ${rec.forecasts} ${where} maps called it every time.`;
  return `Briefs frozen before your ${where} maps called it on ${rec.held} of ${rec.forecasts}.`;
}

