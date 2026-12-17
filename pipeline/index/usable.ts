// Usable-map rule (SPEC §4.1, DATA §1): from `meta/games.csv` alone, a map is usable when it is finished and its final
// score is regular (13 with a 2-round margin, or overtime won by 2) and the recorded winner has the higher score.
// The feed-side half of the rule (rounds reconstructed = score sum, winner = meta winner) is checked by
// pipeline/checks/meta-check.ts. Maps from sessions GRID flags `session_valid = False` stay usable when they pass;
// they are marked `flagged` and are never a backtest target.
import type { GameRow } from './meta.ts';

export type UnusableReason = 'not-finished' | 'irregular-score' | 'winner-mismatch';

export const REGULATION_WIN = 13;

export function isRegularScore(a: number, b: number): boolean {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  if (hi === REGULATION_WIN) return hi - lo >= 2;
  return hi > REGULATION_WIN && hi - lo === 2;
}

export function unusableReason(g: GameRow): UnusableReason | null {
  if (!g.finished) return 'not-finished';
  if (!isRegularScore(g.team1.score, g.team2.score)) return 'irregular-score';
  const leader = g.team1.score > g.team2.score ? g.team1.id : g.team2.id;
  if (g.winnerTeamId !== leader) return 'winner-mismatch';
  return null;
}

export function isUsable(g: GameRow): boolean {
  return unusableReason(g) === null;
}

/** Game key used in shards and receipts: `<seriesId>:<gameNumber>` (SPEC §4.2). */
export function gameKey(g: Pick<GameRow, 'seriesId' | 'gameNumber'>): string {
  return `${g.seriesId}:${g.gameNumber}`;
}
