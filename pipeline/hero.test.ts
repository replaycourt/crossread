// Real-data check (SPEC §10, local only): the hero backtest numbers of the concept phase, recomputed from the shards
// the pipeline writes. Skipped without STL_DATA_DIR. Asserts counts only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { abilityInfo, slotKey } from '../src/shared/abilities/catalogue.ts';
import { validateShard } from '../src/shared/contract/validate.ts';
import { rosterEra } from '../src/shared/metrics/era.ts';
import { LandingEstimator } from './calibration/estimator.ts';
import { activePlayers, buildCorpus } from './index/build-index.ts';
import { loadMeta } from './index/meta.ts';
import { gameKey } from './index/usable.ts';
import { mapFacts } from './maps/vapi.ts';
import { processSeriesFile } from './series.ts';
import { ShardBuilder } from './shards/build.ts';

const DATA = process.env['STL_DATA_DIR'];
const skip = !DATA || !existsSync(join(DATA, 'meta', 'games.csv')) ? 'STL_DATA_DIR not set' : false;
const C9GC = '3429';
const FQR = '52324';
const HERO_SERIES = '2972883';

test('hero: Cloud9 GC vs FlyQuest Red, Haven, 20 Jul 2026', { skip }, async () => {
  const meta = loadMeta(DATA!);
  const corpus = buildCorpus(meta);
  const row = corpus.usable.find((g) => g.seriesId === HERO_SERIES && g.map === 'haven')!;
  const s = meta.series.find((x) => x.seriesId === HERO_SERIES)!;
  const run = await processSeriesFile(HERO_SERIES, join(DATA!, s.file), {}, join(DATA!, s.supplement));
  const model = run.games.find((g) => g.gameId === row.gameId)!;
  const builder = new ShardBuilder();
  builder.addGame(row, model, corpus.rostersByGame.get(row.gameId) ?? [], 'haven', {
    callouts: mapFacts('haven').callouts, estimator: new LandingEstimator([], abilityInfo), hz: 5,
    slotOf: (ability, sup) => (sup ? slotKey(sup) : undefined) ?? abilityInfo(ability)?.slot,
  });
  const shard = [...builder.shards()].find((x) => x.team === C9GC)!;
  assert.deepEqual(validateShard(shard), []);
  const game = shard.games[0]!;
  assert.equal(game.key, gameKey(row));
  assert.deepEqual(game.result, [9, 13]);
  assert.equal(shard.rounds.length, 22);
  const attack = shard.rounds.filter((r) => r.side === 'atk');
  assert.equal(attack.length, 12);
  assert.equal(attack.filter((r) => r.won).length, 3, 'Cloud9 GC attack half 3-9');
  assert.equal(attack.filter((r) => r.fk?.by === 'them').length, 10, 'FlyQuest Red first kill in 10 of 12');

  // Training data of the frozen brief (SPEC §7.1): FlyQuest Red's usable Haven maps before the target, in the era of
  // their lineup at that time (7, one of them from a GRID-flagged session).
  const fqMaps = corpus.usable.filter((g) => (g.team1.id === FQR || g.team2.id === FQR) && g.seriesId !== HERO_SERIES);
  const era = rosterEra(
    fqMaps.map((g) => ({ key: gameKey(g), date: g.startedAt, players: activePlayers(corpus, g.gameId, FQR).map((r) => r.playerId) })),
    'current',
    row.startedAt,
  );
  const inEra = new Set(era.inEra);
  const training = fqMaps.filter((g) => g.map === 'haven' && g.startedAt < row.startedAt && inEra.has(gameKey(g)));
  assert.equal(training.length, 7);
  assert.equal(training.filter((g) => !g.sessionValid).length, 1);
});
