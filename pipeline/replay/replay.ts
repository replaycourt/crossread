// Rollback-aware replay of one series (SPEC §4.1, DATA §2). Events are buffered per game and per round attempt:
// - `series-started-game` opens a game; `series-!started-game` drops that game id (restarted map); a later start
//   that reuses a dropped id opens a fresh game;
// - `game-started-round` opens a round attempt; `game-!started-round` drops the attempt (technical restart);
// - any other `!` event removes the event it reverts. GRID names it in `revertedEventId` (every `!` event of the
//   corpus carries it); an id the replay does not know removes nothing. Only without the id, the latest earlier kept
//   event with the same base type, actor id and target id in the same game is removed (the rule of DATA §2).
// GRID unwinds a restarted map event by event in reverse order and then reverts the game start; both paths end in the
// same state.
// Events go to the latest attempt of their game; late events of a rolled-back attempt thus stay in it and stay out.
// `team-won-round` and `round-ended-freezetime` carry their own round number: when it differs from the latest attempt
// (a late event after the next round start), they go to the latest attempt with that number.
// Restarts without rollback events (found by the corpus meta check, docs/qa/pipeline-m0.md): some feeds start a new
// round attempt with the next round number while the previous attempt never got a `team-won-round`. Such abandoned
// attempts are dropped, a repeated round number keeps its last attempt, and the surviving rounds are renumbered
// 1..N in feed order, so round numbers are the in-game ones (pistol rounds, halves). A renumbering that abandoned
// attempts do not explain (a feed gap) is kept but flagged (`renumberUnexplained`).
import type { FeedEvent } from './events.ts';

export interface Attempt {
  /** In-game round number (after renumbering in `finish`; the feed's number until then). */
  round: number;
  /** Round number as the feed wrote it. */
  feedRound: number;
  startId: string;
  startAt: number;
  dropped: boolean;
  events: FeedEvent[];
}

export interface GameBuffer {
  gameId: string;
  /** Id of the game's first `series-started-game` (undefined for games opened by a round start). */
  startId?: string;
  startAt: number;
  dropped: boolean;
  attempts: Attempt[];
  /** Events of the game before its first round start (kept for diagnostics only). */
  pre: number;
}

export interface ReplayStats {
  events: number;
  reverts: number;
  revertedById: number;
  revertedByMatch: number;
  /** Reverts whose `revertedEventId` the replay does not know, or without the id and without a look-alike. */
  revertsUnmatched: number;
  /** Reverts by id whose target was already removed or dropped (no effect). */
  revertsRedundant: number;
  attemptsDropped: number;
  gamesDropped: number;
  /** `series-started-game` for a dropped game id: a fresh game was opened. */
  gamesReopened: number;
  /** Round-won and barrier-drop events that went to an earlier attempt by their own round number. */
  roundEventsReattached: number;
  /** Round-won and barrier-drop events whose round number matches no attempt (kept on the latest attempt). */
  roundEventsUnmatched: number;
  /** Events with no open game. */
  orphanEvents: number;
  /** Events whose own game id differs from the open game (attributed to their own game when it exists). */
  gameIdMismatches: number;
  /** Games opened by a round start without a `series-started-game` (feed gaps). */
  implicitGames: number;
  /** Surviving attempts without a round winner, dropped (restart without rollback events). */
  attemptsAbandoned: number;
  /** Surviving attempts that repeated an earlier feed round number (the last one is kept). */
  attemptsRepeated: number;
  /** Games whose round numbers changed when renumbered 1..N. */
  gamesRenumbered: number;
  /** Renumbered games whose shift abandoned attempts do not explain (feed gap, rolled-back middle round, odd order). */
  gamesRenumberedUnexplained: number;
}

export interface ReplayedGame {
  gameId: string;
  startAt: number;
  /** Rounds 1..N in feed order; events in feed order without reverted ones. */
  rounds: Attempt[];
  /** Feed round numbers that had more than one surviving attempt with a winner (the last one is kept). */
  duplicateRounds: number[];
  /** Feed round numbers of dropped attempts without a winner. */
  abandonedRounds: number[];
  /**
   * Renumbered although not every skipped feed round number belongs to an abandoned attempt (or the kept feed numbers
   * are out of order): later round numbers may be off (sides, pistol rounds). Diagnostics only.
   */
  renumberUnexplained: boolean;
}

interface Located {
  game: GameBuffer;
  attempt?: Attempt;
  event: FeedEvent;
}

export class Replay {
  readonly stats: ReplayStats = {
    events: 0, reverts: 0, revertedById: 0, revertedByMatch: 0, revertsUnmatched: 0, revertsRedundant: 0,
    attemptsDropped: 0, gamesDropped: 0, gamesReopened: 0, roundEventsReattached: 0, roundEventsUnmatched: 0,
    orphanEvents: 0, gameIdMismatches: 0, implicitGames: 0,
    attemptsAbandoned: 0, attemptsRepeated: 0, gamesRenumbered: 0, gamesRenumberedUnexplained: 0,
  };
  private readonly games = new Map<string, GameBuffer>();
  private readonly order: GameBuffer[] = [];
  private current: GameBuffer | undefined;
  private readonly byId = new Map<string, Located>();
  private readonly removed = new Set<string>();

  push(ev: FeedEvent): void {
    this.stats.events++;
    switch (ev.kind) {
      case 'game-start':
        return this.startGame(ev);
      case 'revert':
        return this.revert(ev);
      case 'round-start':
        return this.startRound(ev);
      default:
        return this.add(ev);
    }
  }

  private startGame(ev: FeedEvent & { kind: 'game-start' }): void {
    const gameId = ev.gameId!;
    let game = this.games.get(gameId);
    if (game?.dropped) {
      // A restarted map that reuses the dropped game's id: the dropped buffer stays in `order` (skipped) and `byId`.
      this.stats.gamesReopened++;
      game = undefined;
    }
    if (!game) {
      game = { gameId, startAt: ev.at, dropped: false, attempts: [], pre: 0 };
      this.games.set(gameId, game);
      this.order.push(game);
    }
    game.startId ??= ev.id;
    this.current = game;
    this.byId.set(ev.id, { game, event: ev });
  }

  private gameFor(ev: FeedEvent): GameBuffer | undefined {
    if (ev.gameId !== undefined) {
      const own = this.games.get(ev.gameId);
      if (own && own !== this.current) this.stats.gameIdMismatches++;
      if (own) return own;
    }
    return this.current;
  }

  private startRound(ev: FeedEvent & { kind: 'round-start' }): void {
    let game = this.gameFor(ev);
    if (!game && ev.gameId !== undefined) {
      // A round of a game whose start the feed does not carry (feed gap): open the game implicitly.
      game = { gameId: ev.gameId, startAt: ev.at, dropped: false, attempts: [], pre: 0 };
      this.games.set(ev.gameId, game);
      this.order.push(game);
      this.current = game;
      this.stats.implicitGames++;
    }
    if (!game) {
      this.stats.orphanEvents++;
      return;
    }
    const attempt: Attempt = { round: ev.round, feedRound: ev.round, startId: ev.id, startAt: ev.at, dropped: false, events: [] };
    game.attempts.push(attempt);
    this.byId.set(ev.id, { game, attempt, event: ev });
  }

  private add(ev: FeedEvent): void {
    const game = this.gameFor(ev);
    if (!game) {
      this.stats.orphanEvents++;
      return;
    }
    const attempt = this.attemptFor(game, ev);
    if (!attempt) {
      game.pre++;
      return;
    }
    attempt.events.push(ev);
    this.byId.set(ev.id, { game, attempt, event: ev });
  }

  /**
   * The latest attempt (also when it was rolled back: its late events stay out with it). A round-won or barrier-drop
   * event whose own round number differs from the latest attempt arrived late, after the next round start: it goes to
   * the latest surviving attempt with that number, else to the latest rolled-back one (stays out).
   */
  private attemptFor(game: GameBuffer, ev: FeedEvent): Attempt | undefined {
    const last = game.attempts.at(-1);
    if (!last || (ev.kind !== 'round-won' && ev.kind !== 'freeze-end') || ev.round === undefined || ev.round === last.feedRound) {
      return last;
    }
    let rolledBack: Attempt | undefined;
    for (let i = game.attempts.length - 2; i >= 0; i--) {
      const a = game.attempts[i]!;
      if (a.feedRound !== ev.round) continue;
      if (!a.dropped) {
        this.stats.roundEventsReattached++;
        return a;
      }
      rolledBack ??= a;
    }
    if (rolledBack) {
      this.stats.roundEventsReattached++;
      return rolledBack;
    }
    this.stats.roundEventsUnmatched++;
    return last;
  }

  /** False when the game was already dropped. */
  private dropGame(game: GameBuffer): boolean {
    if (game.dropped) return false;
    game.dropped = true;
    this.stats.gamesDropped++;
    if (this.current === game) this.current = undefined;
    return true;
  }

  /** False when the attempt was already dropped. */
  private dropAttempt(attempt: Attempt): boolean {
    if (attempt.dropped) return false;
    attempt.dropped = true;
    this.stats.attemptsDropped++;
    return true;
  }

  /** False when the target was already removed or dropped. */
  private apply(target: Located): boolean {
    const { event } = target;
    if (event.kind === 'game-start') return this.dropGame(target.game);
    if (event.kind === 'round-start' && target.attempt) return this.dropAttempt(target.attempt);
    if (this.removed.has(event.id)) return false;
    this.removed.add(event.id);
    return true;
  }

  private revert(ev: FeedEvent & { kind: 'revert' }): void {
    this.stats.reverts++;
    if (ev.revertedId !== undefined) {
      // Named by id: an id the replay does not know (pre-round event, feed gap) removes nothing.
      const byId = this.byId.get(ev.revertedId);
      if (!byId) this.stats.revertsUnmatched++;
      else if (this.apply(byId)) this.stats.revertedById++;
      else this.stats.revertsRedundant++;
      return;
    }
    const match = this.findMatch(ev);
    if (match) {
      this.apply(match);
      this.stats.revertedByMatch++;
    } else this.stats.revertsUnmatched++;
  }

  /** Fallback without `revertedEventId`: the latest kept event with the same base type, actor and target. */
  private findMatch(ev: FeedEvent & { kind: 'revert' }): Located | undefined {
    if (ev.type === 'series-started-game') {
      const game = ev.gameId !== undefined ? this.games.get(ev.gameId) : this.current;
      return game && !game.dropped && game.startId !== undefined ? this.byId.get(game.startId) : undefined;
    }
    const game = this.gameFor(ev);
    if (!game) return undefined;
    if (ev.type === 'game-started-round') {
      for (let i = game.attempts.length - 1; i >= 0; i--) {
        const a = game.attempts[i]!;
        if (!a.dropped && (ev.round === undefined || a.round === ev.round)) return this.byId.get(a.startId);
      }
      return undefined;
    }
    for (let i = game.attempts.length - 1; i >= 0; i--) {
      const a = game.attempts[i]!;
      if (a.dropped) continue;
      for (let j = a.events.length - 1; j >= 0; j--) {
        const e = a.events[j]!;
        if (this.removed.has(e.id)) continue;
        if (e.type === ev.type && e.actorId === ev.actorId && e.targetId === ev.targetId) return { game, attempt: a, event: e };
      }
    }
    return undefined;
  }

  /** Surviving games in start order with their surviving round attempts, renumbered 1..N in feed order. */
  finish(): ReplayedGame[] {
    const out: ReplayedGame[] = [];
    for (const game of this.order) {
      if (game.dropped) continue;
      const abandonedRounds: number[] = [];
      const won: Attempt[] = [];
      for (const a of game.attempts) {
        if (a.dropped) continue;
        const events = a.events.filter((e) => !this.removed.has(e.id));
        if (!events.some((e) => e.kind === 'round-won')) {
          abandonedRounds.push(a.feedRound);
          this.stats.attemptsAbandoned++;
          continue;
        }
        won.push({ ...a, events });
      }
      const lastOf = new Map<number, Attempt>();
      for (const a of won) lastOf.set(a.feedRound, a);
      const duplicateRounds: number[] = [];
      const kept = won.filter((a) => {
        if (lastOf.get(a.feedRound) === a) return true;
        duplicateRounds.push(a.feedRound);
        this.stats.attemptsRepeated++;
        return false;
      });
      let renumbered = false;
      const rounds = kept.map((a, i) => {
        if (a.feedRound !== i + 1) renumbered = true;
        return { ...a, round: i + 1 };
      });
      const renumberUnexplained = renumbered && !shiftExplained(kept, abandonedRounds);
      if (renumbered) this.stats.gamesRenumbered++;
      if (renumberUnexplained) this.stats.gamesRenumberedUnexplained++;
      out.push({ gameId: game.gameId, startAt: game.startAt, rounds, duplicateRounds, abandonedRounds, renumberUnexplained });
    }
    return out;
  }
}

/**
 * True when the kept attempts' feed round numbers rise and every number they skip (from 1 on) belongs to an abandoned
 * attempt, i.e. the renumbering only closes the gaps of restarts without rollback events.
 */
function shiftExplained(kept: readonly Attempt[], abandonedRounds: readonly number[]): boolean {
  const abandoned = new Set(abandonedRounds);
  let prev = 0;
  for (const a of kept) {
    if (a.feedRound <= prev) return false;
    for (let n = prev + 1; n < a.feedRound; n++) if (!abandoned.has(n)) return false;
    prev = a.feedRound;
  }
  return true;
}
