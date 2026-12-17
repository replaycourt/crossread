// Track record on the main screen (gap close, COMPETITION-2026-12-17 §4.1): when the matchup in view is a featured
// backtest (data/backtests/<key>.json, the brief frozen at prep time before the target map), the Board marks every
// setup, number and call that the frozen brief also forecast with "held / missed <date>", and The Read carries the
// overall "9 of 12 forecasts held on 20 Jul" line. Scored with the Backtest screen's own code (src/shared/backtest/), on
// the same shard the Board already holds; no other matchup gets a mark. Pure, unit-tested in track.test.ts.
import type { FeaturedBacktest, TeamMapShard } from '../../../shared/contract/index.ts';
import { castIndex, type Pattern } from '../../../shared/backtest/patterns.ts';
import { DEFAULT_LEVEL, scoreBrief, type ForecastRow } from '../../../shared/backtest/score.ts';
import { targetRounds } from '../../../shared/backtest/training.ts';
import { patternLabel } from '../../../shared/calls/backtest.ts';
import { day } from '../../../shared/calls/text.ts';
import { phaseOf } from '../../../shared/metrics/phase.ts';
import type { Setup } from './model.ts';

export interface TrackMark {
  status: 'held' | 'more' | 'less';
  /** "held 20 Jul" / "missed 20 Jul"; `short` is the date only ("20 Jul") where the glyph says the rest. */
  text: string;
  short: string;
  /** One line for small tooltips: "Backtest 20 Jul: forecast 8.5 of 12 (band 6–10), happened 0: missed". */
  line: string;
  /** Tooltip lines: the forecast, its band, what happened. */
  lines: string[];
  pattern: Pattern;
}

export interface Track {
  /** Target game key and date. */
  key: string;
  date: string;
  level: number;
  held: number;
  scored: number;
  /** "9 of 12 forecasts held on 20 Jul". */
  line: string;
  marks: Map<string, TrackMark>;
}

function markOf(row: ForecastRow, date: string, side: FeaturedBacktest['side'], level: number): TrackMark | undefined {
  if (row.status === 'void' || !row.band) return undefined;
  const l = patternLabel(row.pattern, side);
  const held = row.status === 'held';
  const verdict = held ? 'Held: inside the band.' : row.status === 'more' ? 'Missed: more often than forecast.' : 'Missed: less often than forecast.';
  return {
    status: row.status,
    text: `${held ? 'held' : 'missed'} ${day(date, { year: false })}`,
    short: day(date, { year: false }),
    line: `Backtest ${day(date, { year: false })}: forecast ${row.expected.toFixed(1)} of ${row.N} (${Math.round(level * 100)}% band ${row.band.lo}–${row.band.hi}), happened ${row.actual}: ${held ? 'held' : 'missed'}.`,
    lines: [
      `Frozen brief before ${day(date)}: ${l.title} (${l.sub}), ${row.pattern.k} of ${row.pattern.n} training rounds`,
      `Forecast ${row.expected.toFixed(1)} of ${row.N}, ${Math.round(level * 100)}% band ${row.band.lo}–${row.band.hi}; happened ${row.actual} of ${row.N}. ${verdict}`,
    ],
    pattern: row.pattern,
  };
}

/** Score the featured brief on its target half of `shard` (the opponent's shard on that map); undefined without one. */
export function trackFrom(fb: FeaturedBacktest, shard: TeamMapShard, level = DEFAULT_LEVEL): Track | undefined {
  const gi = shard.games.findIndex((g) => g.key === fb.key);
  if (gi < 0 || fb.brief.team !== shard.team || fb.brief.map !== shard.map) return undefined;
  const target = targetRounds(shard, gi, fb.side);
  if (target.length === 0) return undefined;
  const date = shard.games[gi]!.date;
  const score = scoreBrief(fb.brief.patterns, shard, target, level, castIndex(shard));
  const marks = new Map<string, TrackMark>();
  for (const row of score.rows) {
    const m = markOf(row, date, fb.side, level);
    if (m) marks.set(row.pattern.id, m);
  }
  return {
    key: fb.key, date, level, held: score.held, scored: score.scored, marks,
    line: `${score.held} of ${score.scored} forecasts held on ${day(date, { year: false })}`,
  };
}

/**
 * The forecast behind a numbered setup: the same player, agent and ability, and at least a quarter of the setup's casts
 * in the forecast's zone and phase (so a setup that moved elsewhere is not credited with an old forecast).
 */
export function setupMark(track: Track | undefined, s: Setup, shard: TeamMapShard): TrackMark | undefined {
  if (!track) return undefined;
  for (const m of track.marks.values()) {
    const p = m.pattern;
    if (p.kind !== 'habit' || p.player !== s.player || p.agent !== s.agent || p.ability !== s.ability) continue;
    const inKey = s.casts.filter((c) => shard.casts.zone[c.i] === p.zone && phaseOf(c.t) === p.phase).length;
    if (inKey * 4 >= s.casts.length) return m;
  }
  return undefined;
}

/** The forecast of a team-level number: first kills and Operator rounds are forecast as exactly that. */
export function metricMark(track: Track | undefined, metric: string): TrackMark | undefined {
  if (!track) return undefined;
  return metric === 'firstKill' || metric === 'operator' ? track.marks.get(metric) : undefined;
}

/** The forecast a call stands on: the opening duel in its region, or the Operator. */
export function callMark(track: Track | undefined, call: { id: string; kind: string }): TrackMark | undefined {
  if (!track) return undefined;
  if (call.kind === 'duel') return track.marks.get(call.id);
  if (call.kind === 'operator') return track.marks.get('operator');
  return undefined;
}
