// Between-maps (deviation) alert replay (SPEC §7.4): after each round r ≥ 6 of the scored half, every pattern's count
// so far is compared with the Beta-Binomial predictive band for the rounds so far at 90 %; an alert fires when the
// count is outside the band and its tail probability is below 5 %. The alert band is the covering one (at least 90 %
// of the probability), so an alert never fires on rounding. The demo replays a past map round by round.
import type { TeamMapShard } from '../contract/index.ts';
import { centralBand } from '../stats/betabinom.ts';
import { applies, castIndex, hits, type CastIndex, type Pattern } from './patterns.ts';
import { forecastFor } from './score.ts';

export const ALERT = { level: 0.9, minRounds: 6, maxTail: 0.05 } as const;

export interface Alert {
  pattern: Pattern;
  /** Rounds of the half played so far (the alert fires after this round). */
  after: number;
  /** Applicable rounds so far and the count in them. */
  n: number;
  count: number;
  expected: number;
  lo: number;
  hi: number;
  tail: number;
  direction: 'more' | 'less';
}

export interface ReplayStep {
  /** Rounds of the half played so far (1-based position in the half, not the map round number). */
  after: number;
  /** Map round number of the last round played. */
  round: number;
  /** Patterns outside their 90 % band with tail < 5 % after this round, most surprising first. */
  alerts: Alert[];
}

export interface Replay {
  steps: ReplayStep[];
  /** The first alert of the half (earliest round, then smallest tail). */
  first?: Alert;
  /** First alert per pattern id. */
  firstByPattern: Map<string, Alert>;
}

export function deviationReplay(
  patterns: readonly Pattern[], shard: TeamMapShard, target: readonly number[],
  opts: { level?: number; minRounds?: number; maxTail?: number } = {}, casts: CastIndex = castIndex(shard),
): Replay {
  const level = opts.level ?? ALERT.level;
  const minRounds = opts.minRounds ?? ALERT.minRounds;
  const maxTail = opts.maxTail ?? ALERT.maxTail;
  const app = patterns.map((p) => target.map((ri) => applies(p, shard, ri)));
  const hit = patterns.map((p, j) => target.map((ri, i) => app[j]![i]! && hits(p, shard, ri, casts)));
  const steps: ReplayStep[] = [];
  const firstByPattern = new Map<string, Alert>();
  let first: Alert | undefined;
  for (let r = 1; r <= target.length; r++) {
    const alerts: Alert[] = [];
    if (r >= minRounds) {
      patterns.forEach((p, j) => {
        if (p.n === 0) return;
        let n = 0;
        let count = 0;
        for (let i = 0; i < r; i++) {
          if (!app[j]![i]) continue;
          n++;
          if (hit[j]![i]) count++;
        }
        if (n < minRounds) return;
        const pred = forecastFor(p, n);
        const band = centralBand(pred, level, 'cover');
        if (count >= band.lo && count <= band.hi) return;
        const tail = count > band.hi ? 1 - (count > 0 ? pred.cdf[count - 1]! : 0) : pred.cdf[count]!;
        if (tail >= maxTail) return;
        alerts.push({ pattern: p, after: r, n, count, expected: pred.expected, lo: band.lo, hi: band.hi, tail, direction: count > band.hi ? 'more' : 'less' });
      });
      alerts.sort((a, b) => a.tail - b.tail);
      for (const a of alerts) if (!firstByPattern.has(a.pattern.id)) firstByPattern.set(a.pattern.id, a);
      if (!first && alerts[0]) first = alerts[0];
    }
    steps.push({ after: r, round: shard.rounds[target[r - 1]!]!.r, alerts });
  }
  const out: Replay = { steps, firstByPattern };
  if (first) out.first = first;
  return out;
}
