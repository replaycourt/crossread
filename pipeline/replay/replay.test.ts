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
