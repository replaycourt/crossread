// End-to-end meta check on the fixtures: index → stream → replay → round model → digest → compare with meta/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadMeta } from '../index/meta.ts';
import { buildCorpus } from '../index/build-index.ts';
import { processSeriesStream } from '../series.ts';
import { digestGame, type GameDigest } from './digest.ts';
import { checkGame, normAgent, summarize } from './meta-check.ts';
import { FIXTURE_DATA_DIR, fixtureZstdStream } from '../../tests/fixtures/lib/load.ts';

async function fixtureDigests(): Promise<Map<string, GameDigest>> {
  const meta = loadMeta(FIXTURE_DATA_DIR);
  const digests = new Map<string, GameDigest>();
  for (const s of meta.series.filter((x) => x.supplement !== '')) {
    const run = await processSeriesStream(s.seriesId, fixtureZstdStream(s.seriesId), { smallLineBytes: 0 });
    for (const g of run.games) digests.set(g.gameId, digestGame(g));
  }
  return digests;
}

test('every usable fixture map passes the feed/meta checks, agents included', async () => {
  const corpus = buildCorpus(loadMeta(FIXTURE_DATA_DIR));
  const digests = await fixtureDigests();
  const checks = corpus.usable.map((g) => checkGame(g, digests.get(g.gameId), corpus.rostersByGame.get(g.gameId) ?? []));
  const summary = summarize(checks, 0);
  assert.equal(summary.usableMaps, 4);
  assert.equal(summary.passed, 4, JSON.stringify(summary.failing));
  assert.equal(summary.flaggedUsable, 1);
  assert.equal(summary.agentMismatches, 0);
  assert.equal(summary.agentMissing, 0);
  const ascent = digests.get('fxgame-9000003-2')!;
  assert.equal(Object.keys(ascent.agents).length, 11, 'ten starters plus the substitute');
  assert.equal(ascent.switchAfter12, true);
  assert.equal(digests.get('fxgame-9000002-1')!.abandonedRounds, 1);
});

test('checks flag a wrong round count, team score, winner, map and agent', async () => {
  const corpus = buildCorpus(loadMeta(FIXTURE_DATA_DIR));
  const digests = await fixtureDigests();
  const game = corpus.usable.find((g) => g.seriesId === '9000001')!;
  const roster = corpus.rostersByGame.get(game.gameId)!;
  const d = digests.get(game.gameId)!;
  const flipped: GameDigest = { ...d, rounds: d.rounds + 1, wins: { [game.team1.id]: 7, [game.team2.id]: 13 }, map: 'lotus', agents: { ...d.agents, [roster[0]!.playerId]: ['reyna'] } };
  const check = checkGame(game, flipped, roster);
  assert.deepEqual(check.problems.sort(), ['map-name', 'round-count', 'team-score', 'winner']);
  assert.equal(check.agentMismatches, 1);
  assert.deepEqual(checkGame(game, undefined, roster).problems, ['missing-in-feed']);
  assert.equal(normAgent('KAY/O'), normAgent('kayo'));
});
