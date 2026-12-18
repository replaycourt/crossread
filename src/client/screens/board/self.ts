// "Scout yourself" (SPEC §2.2, §7.6): the Board with the roles swapped, so the numbered setups, The Read and the
// clock are the home team's own (as an opponent with this tool would see them), and the opponent's first contacts are
// the dots. Pure: the words of both views, and the track record of a setup over the team's own frozen briefs
// (data/t/<team>/readability.json, src/shared/backtest/readability.ts). Unit-tested in self.test.ts.
import type { Side, TeamMapShard } from '../../../shared/contract/index.ts';
import type { Pattern } from '../../../shared/backtest/patterns.ts';
import { patternRecord, type PatternRecord, type SideReadability } from '../../../shared/backtest/readability.ts';
import { day } from '../../../shared/calls/text.ts';
import { phaseOf } from '../../../shared/metrics/phase.ts';
import type { Setup } from './model.ts';
import type { TrackMark } from './track.ts';

/** Pronouns of one team in the Board's sentences. */
export interface Pron {
  subj: 'they' | 'you';
  Subj: 'They' | 'You';
  poss: 'their' | 'your';
  Poss: 'Their' | 'Your';
}

/**
 * Who is who in the Board's sentences: `s` = the scouted team (the setups, The Read), `o` = the other team (the first
 * contacts). Normal view: they are scouted, you are the other. "Scout yourself": the reverse.
 */
export interface Voice {
  self: boolean;
  s: Pron;
  o: Pron;
}

const THEY: Pron = { subj: 'they', Subj: 'They', poss: 'their', Poss: 'Their' };
const YOU: Pron = { subj: 'you', Subj: 'You', poss: 'your', Poss: 'Your' };

export const THEM_VIEW: Voice = { self: false, s: THEY, o: YOU };
export const SELF_VIEW: Voice = { self: true, s: YOU, o: THEY };

/** `self` route param of the Board: "1" turns "Scout yourself" on. */
export function parseSelf(value: string | undefined): boolean {
  return value === '1';
}

/** The side data of a team's readability file for its own side on a map. */
export function sideOf(file: { sides: Record<string, SideReadability> } | undefined, map: string, side: Side): SideReadability | undefined {
  return file?.sides[`${map}|${side}`];
}

/**
 * The forecasts behind a numbered setup over the team's own maps: briefs whose habit of the same player, agent and
 * ability holds at least a quarter of the setup's casts in its zone and phase (the rule of track.ts setupMark).
 */
export function setupRecord(side: SideReadability | undefined, s: Setup, shard: TeamMapShard): PatternRecord {
  return patternRecord(side, (p) => {
    if (p.kind !== 'habit' || p.player !== s.player || p.agent !== s.agent || p.ability !== s.ability) return false;
    const inKey = s.casts.filter((c) => shard.casts.zone[c.i] === p.zone && phaseOf(c.t) === p.phase).length;
    return inKey * 4 >= s.casts.length;
  });
}

/** Majority verdict of a record: ✓ when at least half of the forecasts held, else the direction of the latest miss. */
export function recordStatus(rec: PatternRecord): TrackMark['status'] {
  if (rec.held * 2 >= rec.forecasts) return 'held';
  const miss = [...rec.marks].reverse().find((m) => m.row.status !== 'held');
  return miss?.row.status === 'more' ? 'more' : 'less';
}

/** One line per scored map: "20 Jul vs FlyQuest Red: forecast 8.5 of 12 (80% band 6–10), happened 11 · held". */
export function recordLines(rec: PatternRecord, level = 0.8): string[] {
  return rec.marks.map((m) => {
    const r = m.row;
    const verdict = r.status === 'held' ? 'held' : r.status === 'more' ? 'missed, more often' : 'missed, less often';
    return `${day(m.date, { year: false })} vs ${m.oppName}: forecast ${r.expected.toFixed(1)} of ${r.N} (${Math.round(level * 100)}% band ${r.lo}–${r.hi}), happened ${r.actual} · ${verdict}`;
  });
}

/** The setup chip's badge and the tooltip / receipts lines of a record; undefined when nothing was ever forecast. */
export function recordMark(rec: PatternRecord, label: string, level = 0.8): TrackMark | undefined {
  if (rec.forecasts === 0) return undefined;
  const last = rec.marks.at(-1)!;
  const status = recordStatus(rec);
  const words = `called on ${rec.held} of ${rec.forecasts} ${rec.forecasts === 1 ? 'map' : 'maps'}`;
  const pattern: Pattern = { id: last.row.id, kind: 'habit', k: last.row.k, n: last.row.n, maps: 0 };
  return {
    status,
    text: `called ${rec.held}/${rec.forecasts}`,
    short: `${rec.held}/${rec.forecasts}`,
    line: `Your own maps: a brief frozen before each forecast ${label}; ${words}.`,
    lines: [`Briefs frozen before your own maps forecast ${label}: ${words}.`, ...recordLines(rec, level)],
    pattern,
  };
}
