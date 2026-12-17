// Contract tests on the synthetic fixtures (SPEC §10): supplement join, calibration pairing, landing estimates per
// kind, team-map shards (structure, no GRID ids, budget) and baselines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { checkShardBudget, findForbiddenContent, validateShard } from '../../src/shared/contract/validate.ts';
import { abilityInfo, slotKey } from '../../src/shared/abilities/catalogue.ts';
import type { TeamMapShard } from '../../src/shared/contract/index.ts';
import { alongHeading, calibrateAbility, type AbilityCalibration, type PairRecord } from '../calibration/landing.ts';
import { LandingEstimator } from '../calibration/estimator.ts';
import { buildCorpus } from '../index/build-index.ts';
import { loadMeta } from '../index/meta.ts';
import { mapFacts } from '../maps/vapi.ts';
import { BaselineBuilder } from '../baselines.ts';
import { ShardBuilder } from './build.ts';
import type { SeriesRun } from '../series.ts';
import { FIXTURE_DATA_DIR, runFixtureSeries } from '../../tests/fixtures/lib/load.ts';
import { buildFixtureCorpus } from '../../tests/fixtures/lib/scenarios.ts';

const SERIES = ['9000001', '9000002', '9000003'];
let runs: SeriesRun[] | undefined;
async function fixtureRuns(): Promise<SeriesRun[]> {
  runs ??= await Promise.all(SERIES.map((id) => runFixtureSeries(id)));
  return runs;
}

test('every surviving fixture cast joins its supplement record', async () => {
  for (const run of await fixtureRuns()) {
    let casts = 0;
    for (const g of run.games) for (const r of g.rounds) for (const c of r.casts) {
      casts++;
      assert.ok(c.sup, `cast ${c.ability} in ${run.seriesId} without supplement`);
    }
    assert.equal(run.supplement.joined, casts);
    assert.equal(run.supplement.hz, 5);
  }
});

test('ability damage pairs with the cast that caused it, along the heading', async () => {
  const plans = buildFixtureCorpus().find((s) => s.seriesId === '9000001')!;
  const run = (await fixtureRuns())[0]!;
  const pairs = run.games.flatMap((g) => g.rounds.flatMap((r) => r.pairs));
  assert.equal(plans.games.length, 1);
  assert.equal(pairs.length, run.games[0]!.rounds.length, 'one snake-bite pair per round');
  for (const p of pairs) {
    assert.equal(p.ability, 'snake-bite');
    assert.ok(Math.abs(p.dt - 1.5) < 0.01);
    const d = alongHeading(p)!;
    assert.ok(d > 300 && d < 2000, `along-heading distance ${d}`);
  }
});

function calibrationFrom(rs: readonly SeriesRun[]): AbilityCalibration[] {
  const pairs: PairRecord[] = rs.flatMap((r) => r.games.flatMap((g) => g.rounds.flatMap((x) => x.pairs.map((p) => ({ ...p, series: `${r.seriesId}:${x.round % 6}`, hz: 5 as const })))));
  return [calibrateAbility('snake-bite', 5, pairs)];
}

test('landing estimator: calibrated, borrowed, 1 Hz fallback, placed, wall, none', async () => {
  const cals = calibrationFrom(await fixtureRuns());
  assert.ok(cals[0]!.calibrated, JSON.stringify({ ...cals[0], model: undefined }));
  const est = new LandingEstimator(cals, abilityInfo);
  const aim = { x: 0, y: 0, vx: 1, vy: 0, vz: 0 };
  const own = est.estimate('snake-bite', 5, aim);
  assert.equal(own.method, 'calibrated');
  assert.ok(own.lx! > 500 && Math.abs(own.ly!) < 1e-6 && own.r80! >= own.r50!);
  assert.equal(est.estimate('snake-bite', 1, aim).method, 'borrowed', '1 Hz borrows the 5 Hz calibration');
  const borrower = Object.values((await import('../../src/shared/abilities/catalogue.ts')).ABILITIES)
    .find((a) => typeof a.calibration === 'object' && a.calibration.borrow === 'snake-bite');
  if (borrower) assert.equal(est.estimate(borrower.id, 5, aim).method, 'borrowed');
  const wall = est.estimate('toxic-screen', 5, aim);
  assert.equal(wall.method, 'wall');
  assert.equal(wall.lx, abilityInfo('toxic-screen')!.lengthCm);
  assert.equal(est.estimate('trapwire', 5, aim).method, 'placed');
  assert.deepEqual(est.estimate('dark-cover', 5, aim), { method: 'none' });
  assert.deepEqual(est.estimate('snake-bite', 5, undefined), { method: 'none' });
  assert.deepEqual(est.estimate('snake-bite', 5, { ...aim, vx: 0, vy: 0, vz: 1 }), { method: 'none' });
});

async function fixtureShards(): Promise<TeamMapShard[]> {
  const rs = await fixtureRuns();
  const corpus = buildCorpus(loadMeta(FIXTURE_DATA_DIR));
  const est = new LandingEstimator(calibrationFrom(rs), abilityInfo);
  const builder = new ShardBuilder();
  const models = new Map(rs.flatMap((r) => r.games.map((g) => [g.gameId, g] as const)));
  for (const row of corpus.usable) {
    const model = models.get(row.gameId)!;
    const map = row.map as 'haven' | 'lotus' | 'split' | 'ascent';
    builder.addGame(row, model, corpus.rostersByGame.get(row.gameId) ?? [], map, {
      callouts: mapFacts(map).callouts, estimator: est, hz: 5, circuit: row.seriesId === '9000003' ? 'Game Changers NA' : 'FX League',
      slotOf: (ability, sup) => (sup ? slotKey(sup) : undefined) ?? abilityInfo(ability)?.slot,
    });
  }
  return [...builder.shards()];
}

test('team-map shards: valid structure, nicknames only, no GRID ids, within budget', async () => {
  const shards = await fixtureShards();
  assert.equal(shards.length, 8, 'two teams per usable map');
  const text = JSON.stringify(shards);
  assert.ok(!/fxev-|fxenv-|fxcor-|fxgame-/.test(text), 'event, envelope or game ids leaked into a shard');
  for (const s of shards) {
    assert.deepEqual(validateShard(s), [], `${s.team}/${s.map}`);
    assert.deepEqual(findForbiddenContent(s), []);
    assert.deepEqual(checkShardBudget(gzipSync(JSON.stringify(s)).length), []);
    assert.ok(s.casts.round.length > 0 && s.kills.round.length > 0);
    assert.ok(s.casts.heading.every((h) => h !== null), 'every fixture cast has an aim');
  }
  const alphaHaven = shards.find((s) => s.team === '9101' && s.map === 'haven')!;
  assert.deepEqual(alphaHaven.games[0]!.lineup, ['ace', 'bolt', 'cairn', 'dune', 'echo']);
  assert.deepEqual(alphaHaven.games[0]!.agents, ['jett', 'sova', 'omen', 'killjoy', 'kayo']);
  assert.equal(alphaHaven.games[0]!.key, '9000001:1');
  assert.equal(alphaHaven.games[0]!.circuit, 'FX League', 'games carry their circuit (0.3.1)');
  assert.deepEqual(alphaHaven.games[0]!.result, [13, 7]);
  assert.equal(alphaHaven.rounds.length, 20);
  assert.equal(alphaHaven.rounds.filter((r) => r.won).length, 13);
  assert.ok(alphaHaven.rounds.every((r) => r.fk && r.contact));
  assert.equal(alphaHaven.rounds[0]!.buy, 'pistol');
  const plants = alphaHaven.rounds.filter((r) => r.plant);
  assert.ok(plants.length > 0 && plants.every((r) => ['A', 'B', 'C', '?'].includes(r.plant!.site)));
  const methods = new Set(shards.filter((x) => x.map === 'haven').flatMap((x) => x.casts.method));
  for (const m of ['wall', 'placed', 'none', 'calibrated']) assert.ok(methods.has(m as never), `method ${m}`);
  const lotus = shards.find((s) => s.map === 'lotus')!;
  assert.equal(lotus.games[0]!.flagged, true);
  const charlieAscent = shards.find((s) => s.team === '9103' && s.map === 'ascent')!;
  assert.equal(charlieAscent.games[0]!.lineup.length, 6, 'substitute in the lineup');
});

test('baselines from shards: side counts and habits', async () => {
  const b = new BaselineBuilder();
  for (const s of await fixtureShards()) b.add(s, (key) => (key.startsWith('9000003') ? 'Game Changers NA' : 'FX League'));
  const all = [...b.done()];
  const haven = all.find((x) => x.map === 'haven')!;
  const group = haven.groups['FX League|12']!;
  assert.equal(group.atk.rounds + group.def.rounds, 40, 'each of 20 rounds counted once per team');
  assert.equal(group.atk.firstKill[1], group.atk.rounds);
  assert.equal(group.atk.firstKill[0] + group.def.firstKill[0], 20, 'exactly one side makes each first kill');
  assert.ok(group.atk.plants?.C, 'haven has a C site');
  assert.ok(Object.keys(group.atk.habits).length > 0);
  // 0.3.1: every habit is kept (n ≥ 1, so a team's own rounds can be subtracted exactly), N = rounds of its agent
  for (const [key, [n, N]] of Object.entries(group.atk.habits)) {
    assert.ok(n >= 1 && n <= N, key);
    assert.equal(N, group.atk.agents![key.split('|')[0]!], `${key}: N is the agent's rounds`);
  }
  for (const side of [group.atk, group.def]) {
    assert.deepEqual([...side.teams!].sort(), ['9101', '9102'], 'both haven teams in the group');
    assert.equal(side.planted![1], side.rounds);
    assert.equal(side.plantWins![1], side.planted![0]);
  }
  assert.equal(group.atk.planted![0], group.def.planted![0], 'a plant is one round seen from both sides');
  assert.equal(group.atk.plantWins![0] + group.def.plantWins![0], group.atk.planted![0], 'one side wins each planted round');
});
