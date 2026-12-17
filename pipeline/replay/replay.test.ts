// Rollback replay and round model on the synthetic fixtures (SPEC §10): round restart, isolated `!` kill, `!` event
// without revertedEventId, restarted map, abandoned attempt without rollback events, round time and buy phase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { processSeriesStream, type SeriesRun } from '../series.ts';
import { fixtureZstdStream } from '../../tests/fixtures/lib/load.ts';
import { buildFixtureCorpus, type FixtureSeries } from '../../tests/fixtures/lib/scenarios.ts';
import { FeedBuilder, plannedRound, rng, type FxTeam } from '../../tests/fixtures/lib/grid-builder.ts';
import { zstdCompressSync } from 'node:zlib';
import { zstdStreamFrom } from '../stream/lines.ts';
import { Replay, type Attempt, type ReplayedGame } from './replay.ts';
import type { FeedEvent } from './events.ts';

const corpus = buildFixtureCorpus().filter((s) => s.lines.length > 0);

async function run(s: FixtureSeries, smallLineBytes?: number): Promise<SeriesRun> {
  return processSeriesStream(s.seriesId, fixtureZstdStream(s.seriesId), smallLineBytes === undefined ? {} : { smallLineBytes });
}

for (const s of corpus) {
  test(`fixture ${s.seriesId}: picked extraction equals whole-line parsing`, async () => {
    const picked = await run(s, 0);
    const whole = await run(s, Number.POSITIVE_INFINITY);
    assert.ok(picked.extract.linesPicked > 0);
    assert.equal(whole.extract.linesPicked, 0);
    assert.ok(isDeepStrictEqual(picked.games, whole.games), 'round models differ between extraction paths');
  });

  test(`fixture ${s.seriesId}: rounds, wins and rollback counts`, async () => {
    const r = await run(s, 0);
    const games = s.games.filter((g) => g.inFeed);
    assert.deepEqual(r.games.map((g) => g.gameId), games.map((g) => g.gameId));
    for (const g of r.games) {
      assert.deepEqual(g.wins, s.expect.wins[g.gameId]);
      assert.deepEqual(g.rounds.map((x) => x.round), g.rounds.map((_, i) => i + 1));
      assert.ok(g.rounds.every((x) => x.winner !== null && x.barrierAt !== null));
      assert.deepEqual(g.abandonedRounds, s.expect.abandoned?.[g.gameId] ?? []);
    }
    assert.equal(r.replay.revertedById, s.expect.revertedById);
    assert.equal(r.replay.revertedByMatch, s.expect.revertedByMatch);
    assert.equal(r.replay.revertsUnmatched, 0);
    assert.equal(r.replay.attemptsDropped, s.expect.attemptsDropped);
    assert.equal(r.replay.gamesDropped, s.expect.gamesDropped);
    assert.equal(r.extract.fallbacks, 0);
    for (const [gameId, perRound] of Object.entries(s.expect.kills ?? {})) {
      const g = r.games.find((x) => x.gameId === gameId)!;
      for (const [round, n] of Object.entries(perRound)) assert.equal(g.rounds[Number(round) - 1]!.kills.length, n, `kills in round ${round}`);
    }
    for (const [gameId, perRound] of Object.entries(s.expect.casts ?? {})) {
      const g = r.games.find((x) => x.gameId === gameId)!;
      for (const [round, n] of Object.entries(perRound)) assert.equal(g.rounds[Number(round) - 1]!.casts.length, n, `casts in round ${round}`);
    }
    for (const [gameId, perRound] of Object.entries(s.expect.roundWinners ?? {})) {
      const g = r.games.find((x) => x.gameId === gameId)!;
      for (const [round, team] of Object.entries(perRound)) assert.equal(g.rounds[Number(round) - 1]!.winner, team, `winner of round ${round}`);
    }
  });
}

test('round model: barrier-drop time base, buy phase, first kill, sides, contact, plant, operator', async () => {
  const s = corpus.find((x) => x.seriesId === '9000001')!;
  const r = await run(s, 0);
  const g = r.games[0]!;
  assert.equal(g.map, 'haven');
  assert.equal(g.patch, '12.06');
  const all = g.rounds;
  assert.ok(all.some((x) => x.casts.some((c) => c.t !== null && c.t < 0)), 'buy-phase casts have t < 0');
  for (const round of all) {
    assert.ok(round.firstKill?.firstFlag, 'first kill carries the GRID flag');
    assert.equal(round.kills.filter((k) => k.firstFlag).length, 1);
    assert.ok(round.firstKill!.t! > 0);
    assert.equal(Object.keys(round.sides).length, 2);
    assert.equal(Object.keys(round.contact).length, 2);
    for (const c of Object.values(round.contact)) assert.ok(c.t >= 0 && c.t <= round.firstKill!.t!);
    if (round.plant) assert.ok(round.plant.t! > 0 && round.plant.pos);
    assert.equal(round.players.filter((p) => p.active).length, 10);
    assert.ok(round.teamLoadout['9101']! >= 5 * 3900);
  }
  const sideOf = (n: number) => all[n - 1]!.sides['9101'];
  assert.equal(sideOf(1), 'atk');
  assert.equal(sideOf(12), 'atk');
  assert.equal(sideOf(13), 'def');
  assert.ok(all.some((x) => x.players.some((p) => p.operator)));
});

test('restarted map: the unwound game disappears, the replay is won in overtime 14-12', async () => {
  const s = corpus.find((x) => x.seriesId === '9000003')!;
  const r = await run(s, 0);
  assert.equal(r.games.length, 2);
  const split = r.games[0]!;
  assert.equal(split.rounds.length, 26);
  assert.deepEqual(Object.values(split.wins).sort(), [12, 14]);
  assert.equal(split.rounds[24]!.sides['9101'], split.rounds[23]!.sides['9101'] === 'atk' ? 'def' : 'atk', 'sides swap before round 25');
});

test('a repeated round number keeps its last attempt; an abandoned last attempt is dropped', async () => {
  const teams: [FxTeam, FxTeam] = buildFixtureCorpus()[0]!.games[0]!.teams;
  const b = new FeedBuilder('9000099', '2026-01-01T00:00:00.000Z', 5).feedStart();
  b.startGame('fxgame-9000099-1', { name: 'pearl', bounds: { min: { x: 0, y: 0 }, max: { x: 10000, y: 10000 } }, patch: '13.00' }, teams, 'attacker');
  const rand = rng(7);
  b.round(plannedRound(rand, 0, 0));
  b.round(plannedRound(rand, 1, 0)).round(plannedRound(rand, 0, 0), { repeatNumber: true });
  b.round(plannedRound(rand, 1, 0), { abandon: true });
  const lines = b.toLines();
  const r = await processSeriesStream('9000099', zstdStreamFrom(zstdCompressSync(Buffer.from(lines.join('\n')))));
  const g = r.games[0]!;
  assert.deepEqual(g.rounds.map((x) => [x.round, x.winner]), [[1, '9101'], [2, '9101']]);
  assert.deepEqual(g.duplicateRounds, [2]);
  assert.deepEqual(g.abandonedRounds, [3]);
  assert.equal(r.replay.attemptsRepeated, 1);
  assert.equal(r.replay.attemptsAbandoned, 1);
});

// ------------------------------------------------------------------------------------------------------------------
// Hand-built replays (no feed): reverts by id and by look-alike, late events, unusual attempt orders
// (docs/jetbrains/air/2026-12-17-replay.md, F1–F9).

const TA = '9101';
const TB = '9102';
const LOOK = { gameId: 'G1', actorId: 'pA', targetId: 'pB' };

function gs(id: string, gameId: string, at = 0): FeedEvent {
  return { id, type: 'series-started-game', at, gameId, kind: 'game-start' };
}
function rs(id: string, gameId: string, round: number): FeedEvent {
  return { id, type: 'game-started-round', at: 0, gameId, actorId: gameId, kind: 'round-start', round };
}
function kill(id: string, gameId?: string): FeedEvent {
  const e: FeedEvent = {
    id, type: 'player-killed-player', at: 0, actorId: 'pA', targetId: 'pB', kind: 'kill',
    killer: { id: 'pA', team: TA }, victim: { id: 'pB', team: TB }, firstKillFlag: false,
  };
  if (gameId !== undefined) e.gameId = gameId;
  return e;
}
function won(id: string, gameId: string, round: number, team = TA): FeedEvent {
  return { id, type: 'team-won-round', at: 0, gameId, actorId: team, targetId: `round-${round}`, kind: 'round-won', team, round };
}
function freeze(id: string, gameId: string, round: number): FeedEvent {
  return {
    id, type: 'round-ended-freezetime', at: 0, gameId, actorId: `round-${round}`, kind: 'freeze-end', round,
    state: { map: 'pearl', patch: '13.00', teams: [] },
  };
}
function rev(id: string, type: string, revertedId?: string, from: { gameId?: string; actorId?: string; targetId?: string } = {}): FeedEvent {
  const e: FeedEvent = { id, type, at: 0, kind: 'revert', ...from };
  if (revertedId !== undefined) e.revertedId = revertedId;
  return e;
}
function replayOf(events: readonly FeedEvent[]): { replay: Replay; games: ReplayedGame[] } {
  const replay = new Replay();
  for (const e of events) replay.push(e);
  return { replay, games: replay.finish() };
}
const ids = (a: Attempt): string[] => a.events.map((e) => e.id);
const numbers = (g: ReplayedGame): [number, number][] => g.rounds.map((a) => [a.round, a.feedRound]);

test('replay F1/F6: a revert naming an unknown event id removes nothing (no look-alike fallback)', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), kill('k1', 'G1'), kill('k2', 'G1'),
    rev('x1', 'player-killed-player', 'nope', LOOK),
    won('w1', 'G1', 1),
  ]);
  assert.deepEqual(games[0]!.rounds.map(ids), [['k1', 'k2', 'w1']]);
  assert.equal(replay.stats.revertsUnmatched, 1);
  assert.equal(replay.stats.revertedByMatch, 0);
  assert.equal(replay.stats.revertedById, 0);
});

test('replay F1/F6: a revert of a pre-round event does not remove a later look-alike', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), kill('p1', 'G1'), rs('r1', 'G1', 1), kill('k1', 'G1'), won('w1', 'G1', 1),
    rev('x1', 'player-killed-player', 'p1', LOOK),
  ]);
  assert.deepEqual(games[0]!.rounds.map(ids), [['k1', 'w1']]);
  assert.equal(replay.stats.revertsUnmatched, 1);
  assert.equal(replay.stats.revertedByMatch, 0);
});

test('replay F6: a revert by id removes its event in an earlier attempt or another game', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), kill('k1', 'G1'), kill('k2', 'G1'), won('w1', 'G1', 1),
    rs('r2', 'G1', 2), kill('k3', 'G1'), won('w2', 'G1', 2),
    gs('g2', 'G2'), rs('r21', 'G2', 1), kill('k4', 'G2'),
    // Named by id: the event of game G1 goes although the revert sits in game G2 and k4 looks the same.
    rev('x1', 'player-killed-player', 'k1', { ...LOOK, gameId: 'G2' }),
    won('w21', 'G2', 1),
  ]);
  assert.deepEqual(games.map((g) => g.rounds.map(ids)), [[['k2', 'w1'], ['k3', 'w2']], [['k4', 'w21']]]);
  assert.equal(replay.stats.revertedById, 1);
  assert.equal(replay.stats.revertedByMatch, 0);
});

test('replay F5/F6: a second revert of the same event, round start or game start is counted as redundant', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), kill('k1', 'G1'), kill('k2', 'G1'), won('w1', 'G1', 1),
    rev('x1', 'player-killed-player', 'k2', LOOK), rev('x2', 'player-killed-player', 'k2', LOOK),
    rs('r2', 'G1', 2), rev('x3', 'game-started-round', 'r2'), rev('x4', 'game-started-round', 'r2'),
    gs('g2', 'G2'), rs('r21', 'G2', 1), won('w21', 'G2', 1),
    rev('x5', 'series-started-game', 'g2'), rev('x6', 'series-started-game', 'g2'),
  ]);
  assert.deepEqual(games.map((g) => g.gameId), ['G1']);
  assert.deepEqual(games[0]!.rounds.map(ids), [['k1', 'w1']]);
  assert.equal(replay.stats.revertedById, 3);
  assert.equal(replay.stats.revertsRedundant, 3);
  assert.equal(replay.stats.attemptsDropped, 1);
  assert.equal(replay.stats.gamesDropped, 1);
});

test('replay F7: without an id the latest kept look-alike of the own game goes, skipping removed events and dropped attempts', () => {
  const replay = new Replay();
  const push = (...events: FeedEvent[]) => events.forEach((e) => replay.push(e));
  push(
    gs('g1', 'G1'), rs('r1', 'G1', 1), kill('k1', 'G1'), won('w1', 'G1', 1),
    rs('r2', 'G1', 2), kill('k2', 'G1'), won('w2', 'G1', 2),
    rs('r3', 'G1', 3), kill('k5', 'G1'), rev('x0', 'game-started-round', 'r3'),
    gs('g2', 'G2'), rs('r21', 'G2', 1), kill('k3', 'G2'), won('w21', 'G2', 1),
  );
  // k5 sits in a rolled-back attempt and k3 in another game: the latest kept look-alike of G1 is k2.
  push(rev('x1', 'player-killed-player', undefined, LOOK));
  assert.deepEqual(replay.finish().map((g) => g.rounds.map(ids)), [[['k1', 'w1'], ['w2']], [['k3', 'w21']]]);
  // Then k1; a third revert finds nothing in G1 and leaves k3 alone.
  push(rev('x2', 'player-killed-player', undefined, LOOK), rev('x3', 'player-killed-player', undefined, LOOK));
  assert.deepEqual(replay.finish().map((g) => g.rounds.map(ids)), [[['w1'], ['w2']], [['k3', 'w21']]]);
  assert.equal(replay.stats.revertedByMatch, 2);
  assert.equal(replay.stats.revertsUnmatched, 1);
  assert.equal(replay.stats.revertedById, 1);
});

test('replay F8: events after game-!started-round stay in the rolled-back attempt', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), kill('k1', 'G1'), won('w1', 'G1', 1),
    rs('r2', 'G1', 2), kill('k2', 'G1'), rev('x1', 'game-started-round', 'r2'),
    kill('k3', 'G1'), // late event of the rolled-back attempt, no new round start yet
    rs('r2b', 'G1', 2), kill('k4', 'G1'), won('w2', 'G1', 2),
  ]);
  assert.deepEqual(games[0]!.rounds.map(ids), [['k1', 'w1'], ['k4', 'w2']]);
  assert.deepEqual(numbers(games[0]!), [[1, 1], [2, 2]]);
  assert.deepEqual(games[0]!.abandonedRounds, []);
  assert.equal(replay.stats.attemptsDropped, 1);
});

test('replay F8: after series-!started-game, events without a game id are orphans and events of the game stay out', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), kill('k1', 'G1'), won('w1', 'G1', 1),
    rev('x1', 'series-started-game', 'g1'),
    kill('k2'), kill('k3', 'G1'),
  ]);
  assert.deepEqual(games, []);
  assert.equal(replay.stats.gamesDropped, 1);
  assert.equal(replay.stats.orphanEvents, 1);
});

test('replay F2: a game start that reuses a dropped game id opens a fresh game', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1', 1), rs('r1', 'G1', 1), kill('k1', 'G1'), won('w1', 'G1', 1),
    rev('x1', 'series-started-game', 'g1'),
    gs('g1b', 'G1', 2), rs('r1b', 'G1', 1), kill('k2', 'G1'), won('w2', 'G1', 1),
  ]);
  assert.deepEqual(games.map((g) => [g.gameId, g.startAt]), [['G1', 2]]);
  assert.deepEqual(games[0]!.rounds.map(ids), [['k2', 'w2']]);
  assert.equal(replay.stats.gamesDropped, 1);
  assert.equal(replay.stats.gamesReopened, 1);
});

test('replay F3/F9: a late win and barrier drop after the next round start go to their own round', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), kill('k1', 'G1'),
    rs('r2', 'G1', 2), freeze('f1', 'G1', 1), won('w1', 'G1', 1, TB),
    freeze('f2', 'G1', 2), kill('k2', 'G1'), won('w2', 'G1', 2),
  ]);
  assert.deepEqual(games[0]!.rounds.map(ids), [['k1', 'f1', 'w1'], ['f2', 'k2', 'w2']]);
  assert.deepEqual(games[0]!.abandonedRounds, []);
  assert.equal(replay.stats.roundEventsReattached, 2);
  assert.equal(replay.stats.roundEventsUnmatched, 0);
});

test('replay F3: a late win after the next attempt was rolled back still reaches its round', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), kill('k1', 'G1'),
    rs('r2', 'G1', 2), rev('x1', 'game-started-round', 'r2'), won('w1', 'G1', 1),
  ]);
  assert.deepEqual(games[0]!.rounds.map(ids), [['k1', 'w1']]);
  assert.equal(replay.stats.roundEventsReattached, 1);
});

test('replay F3/Q3: late events of a rolled-back attempt stay out, also behind a later attempt', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), won('w1', 'G1', 1),
    rs('r2', 'G1', 2), kill('k2', 'G1'), rev('x1', 'game-started-round', 'r2'),
    won('w2', 'G1', 2), kill('k3', 'G1'), // late events of the rolled-back attempt (it is still the last one)
    rs('r3', 'G1', 3), freeze('f2', 'G1', 2), // a late barrier drop of the rolled-back round 2 after round 3 started
    freeze('f3', 'G1', 3), won('w3', 'G1', 3),
  ]);
  assert.deepEqual(games[0]!.rounds.map(ids), [['w1'], ['f3', 'w3']]);
  assert.equal(replay.stats.roundEventsReattached, 1);
  assert.equal(replay.stats.roundEventsUnmatched, 0);
});

test('replay F3: a round event whose number matches no attempt stays on the latest attempt and is counted', () => {
  const { replay, games } = replayOf([gs('g1', 'G1'), rs('r1', 'G1', 1), kill('k1', 'G1'), won('w1', 'G1', 7)]);
  assert.deepEqual(games[0]!.rounds.map(ids), [['k1', 'w1']]);
  assert.equal(replay.stats.roundEventsUnmatched, 1);
  assert.equal(replay.stats.roundEventsReattached, 0);
});

test('replay F9: a winnerless repeat of a won round number keeps the won attempt', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), won('w1', 'G1', 1),
    rs('r2', 'G1', 2), kill('k2', 'G1'), won('w2', 'G1', 2),
    rs('r2b', 'G1', 2), kill('k2b', 'G1'),
    rs('r3', 'G1', 3), won('w3', 'G1', 3),
  ]);
  const g = games[0]!;
  assert.deepEqual(g.rounds.map((a) => a.startId), ['r1', 'r2', 'r3']);
  assert.deepEqual(numbers(g), [[1, 1], [2, 2], [3, 3]]);
  assert.deepEqual(g.abandonedRounds, [2]);
  assert.deepEqual(g.duplicateRounds, []);
  assert.equal(replay.stats.gamesRenumbered, 0);
});

test('replay F9/F4: an abandoned attempt in the middle is dropped and explains the renumbering', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), won('w1', 'G1', 1),
    rs('r2', 'G1', 2), kill('k2', 'G1'),
    rs('r3', 'G1', 3), won('w3', 'G1', 3),
    rs('r4', 'G1', 4), won('w4', 'G1', 4),
  ]);
  const g = games[0]!;
  assert.deepEqual(numbers(g), [[1, 1], [2, 3], [3, 4]]);
  assert.deepEqual(g.abandonedRounds, [2]);
  assert.equal(g.renumberUnexplained, false);
  assert.equal(replay.stats.gamesRenumbered, 1);
  assert.equal(replay.stats.gamesRenumberedUnexplained, 0);
});

test('replay F4: a feed gap or a rolled-back middle round is renumbered as before and flagged as unexplained', () => {
  const { replay, games } = replayOf([
    gs('g1', 'G1'), rs('r1', 'G1', 1), won('w1', 'G1', 1), rs('r2', 'G1', 2), won('w2', 'G1', 2),
    rs('r4', 'G1', 4), won('w4', 'G1', 4), rs('r5', 'G1', 5), won('w5', 'G1', 5),
    gs('g2', 'G2'), rs('s1', 'G2', 1), won('v1', 'G2', 1), rs('s2', 'G2', 2), won('v2', 'G2', 2),
    rs('s3', 'G2', 3), won('v3', 'G2', 3), rev('x1', 'game-started-round', 's2'),
  ]);
  assert.deepEqual(games.map(numbers), [[[1, 1], [2, 2], [3, 4], [4, 5]], [[1, 1], [2, 3]]]);
  assert.deepEqual(games.map((g) => g.renumberUnexplained), [true, true]);
  assert.equal(replay.stats.gamesRenumbered, 2);
  assert.equal(replay.stats.gamesRenumberedUnexplained, 2);
});
