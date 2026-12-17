// Feed ↔ meta checks for every usable map (SPEC §4.1, §10; DATA §13 step 5): rounds reconstructed from the feed =
// score sum, round wins per team = meta scores, feed winner = meta winner, map name, agents per player =
// `meta/rosters.csv`. A usable map passes when the core checks hold; agent and quality findings are counted.
import type { GameRow, RosterRow } from '../index/meta.ts';
import type { GameDigest } from './digest.ts';

export type CoreProblem = 'missing-in-feed' | 'round-count' | 'team-score' | 'winner' | 'map-name' | 'round-numbers';

export interface GameCheck {
  key: string;
  seriesId: string;
  gameNumber: number;
  map: string;
  flagged: boolean;
  problems: CoreProblem[];
  /** Active roster players whose feed agent differs from `meta/rosters.csv` (case-insensitive). */
  agentMismatches: number;
  /** Active roster players never seen in a barrier-drop state. */
  agentMissing: number;
}

/** Agent names compare without case and punctuation ("KAY/O" = "kayo"). */
export function normAgent(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function checkGame(g: GameRow, digest: GameDigest | undefined, roster: readonly RosterRow[]): GameCheck {
  const check: GameCheck = {
    key: `${g.seriesId}:${g.gameNumber}`, seriesId: g.seriesId, gameNumber: g.gameNumber, map: g.map,
    flagged: !g.sessionValid, problems: [], agentMismatches: 0, agentMissing: 0,
  };
  if (!digest) {
    check.problems.push('missing-in-feed');
    return check;
  }
  if (digest.rounds !== g.team1.score + g.team2.score) check.problems.push('round-count');
  if (!digest.contiguous) check.problems.push('round-numbers');
  if ((digest.wins[g.team1.id] ?? 0) !== g.team1.score || (digest.wins[g.team2.id] ?? 0) !== g.team2.score) {
    check.problems.push('team-score');
  }
  const w1 = digest.wins[g.team1.id] ?? 0;
  const w2 = digest.wins[g.team2.id] ?? 0;
  const feedWinner = w1 > w2 ? g.team1.id : w2 > w1 ? g.team2.id : '';
  if (feedWinner !== g.winnerTeamId) check.problems.push('winner');
  if (digest.map !== g.map) check.problems.push('map-name');
  for (const r of roster) {
    if (!r.active) continue;
    const seen = digest.agents[r.playerId];
    if (!seen || seen.length === 0) check.agentMissing++;
    else if (seen.length !== 1 || normAgent(seen[0]!) !== normAgent(r.characterName)) check.agentMismatches++;
  }
  return check;
}

export interface CheckSummary {
  usableMaps: number;
  passed: number;
  failed: number;
  flaggedUsable: number;
  byProblem: Record<string, number>;
  agentChecks: number;
  agentMismatches: number;
  agentMissing: number;
  /** Keys of failing maps (series id and map number only; at most 50). */
  failing: { key: string; map: string; problems: CoreProblem[] }[];
}

export function summarize(checks: readonly GameCheck[], agentChecks: number): CheckSummary {
  const s: CheckSummary = {
    usableMaps: checks.length, passed: 0, failed: 0, flaggedUsable: 0, byProblem: {}, agentChecks,
    agentMismatches: 0, agentMissing: 0, failing: [],
  };
  for (const c of checks) {
    if (c.flagged) s.flaggedUsable++;
    s.agentMismatches += c.agentMismatches;
    s.agentMissing += c.agentMissing;
    if (c.problems.length === 0) {
      s.passed++;
      continue;
    }
    s.failed++;
    for (const p of c.problems) s.byProblem[p] = (s.byProblem[p] ?? 0) + 1;
    if (s.failing.length < 50) s.failing.push({ key: c.key, map: c.map, problems: c.problems });
  }
  return s;
}
