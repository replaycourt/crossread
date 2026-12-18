import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eligibleTargets, runBacktest } from './backtest.ts';
import { briefHash, freezeBrief, shardBefore } from './brief.ts';
import { LeagueRates, backtestTeam, summarizeCalibration } from './calibration.ts';
import { deviationReplay } from './deviation.ts';
import { castIndex, regionOfZone, type Pattern } from './patterns.ts';
import { scoreBrief } from './score.ts';
import { synthCorpus, synthShard, SYNTH_AGENTS, SYNTH_FIVE } from './synthetic.ts';
import { targetRounds, trainingSet } from './training.ts';

const shard = synthCorpus();
const target = shard.games.findIndex((g) => g.key === 't:2');

test('training: era, same series and the cut-off', () => {
  const t = trainingSet(shard, { target, side: 'def' });
  const keys = t.games.map((i) => shard.games[i]!.key);
  assert.deepEqual(keys, ['s1:1', 's2:1', 's3:1', 's4:1', 's5:1', 's6:1', 's7:1', 's8:1']);
  assert.deepEqual(t.excluded.map((e) => [shard.games[e.game]!.key, e.reason]), [['o1:1', 'era'], ['o2:1', 'era'], ['t:1', 'same-series']]);
  assert.equal(t.rounds.length, 8 * 12);
  assert.equal(t.cutoff, '2026-10-01T20:59:59.000Z');
  assert.ok(t.rounds.every((ri) => shard.rounds[ri]!.side === 'def'));
  assert.deepEqual(targetRounds(shard, target, 'def').map((ri) => shard.rounds[ri]!.r), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test('training: a map starting at t₀ is excluded from the frozen brief', () => {
  const tied = structuredClone(shard);
  tied.games.find((g) => g.key === 's8:1')!.date = tied.games[target]!.date;
  const t = trainingSet(tied, { target, side: 'def' });
  assert.deepEqual(t.games.map((i) => tied.games[i]!.key), ['s1:1', 's2:1', 's3:1', 's4:1', 's5:1', 's6:1', 's7:1']);
  const { brief } = freezeBrief(tied, { target, side: 'def' });
  assert.equal(brief.training.maps.length, 7);
  assert.equal(brief.training.rounds, 84);
});

test('shardBefore keeps only earlier games and re-indexes rounds and casts', () => {
  const cut = shardBefore(shard, shard.games[target]!.date);
  assert.equal(cut.games.length, shard.games.length - 1);
  assert.ok(cut.rounds.every((r) => r.g < cut.games.length));
  assert.ok(cut.casts.round.every((r) => r < cut.rounds.length));
  assert.equal(cut.kills.round.length, cut.rounds.length);
});

test('pattern selection: ranked habits, one per player-ability, base rates, at most 12', () => {
  const { brief } = freezeBrief(shard, { target, side: 'def' });
  const ids = brief.patterns.map((p) => p.id);
  assert.ok(ids.includes('habit:ash|viper|poison-cloud|C Window|buy'));
  assert.ok(ids.includes('habit:birch|killjoy|alarmbot|B Site|buy'));
  assert.ok(!ids.some((id) => id.startsWith('habit:cedar')), 'an 8 % habit never passes the ranked rule');
  for (const k of ['operator', 'firstKill', 'noPlant', 'win']) assert.ok(ids.includes(k));
  assert.ok(brief.patterns.length <= 12);
  const habit = brief.patterns.find((p) => p.kind === 'habit')!;
  assert.equal(habit.perMap!.length, 8);
  assert.equal(habit.perMap!.reduce((s, [k]) => s + k, 0), habit.k);
  assert.equal(brief.training.maps.length, 8);
  assert.equal(brief.training.rounds, 96);
});

test('the brief and its hash never depend on the target rounds', () => {
  const a = freezeBrief(shard, { target, side: 'def' });
  const changed = synthCorpus(7, { 'ash|poison-cloud': 0 });
  const b = freezeBrief(changed, { target, side: 'def' });
  assert.equal(a.hash, b.hash);
  assert.equal(briefHash(a.brief), a.hash);
  assert.match(a.hash, /^[0-9a-f]{64}$/);
});

test('scoring: a dropped habit is "less", a habit of a player on another agent is void', () => {
  const dropped = synthCorpus(7, { 'ash|poison-cloud': 0 });
  const bt = runBacktest(dropped, { target, side: 'def' });
  const row = bt.score.rows.find((r) => r.pattern.id === 'habit:ash|viper|poison-cloud|C Window|buy')!;
  assert.equal(row.actual, 0);
  assert.equal(row.status, 'less');
  assert.equal(bt.score.misses[0]!.pattern.id, row.pattern.id);
  assert.ok(bt.score.expectedHeld > 0 && bt.score.expectedHeld <= bt.score.scored);
  const swapped = structuredClone(dropped);
  swapped.games[target]!.agents = ['astra', ...SYNTH_AGENTS.slice(1)];
  const casts = castIndex(swapped);
  const s = scoreBrief(bt.brief.patterns, swapped, targetRounds(swapped, target, 'def'), 0.8, casts);
  assert.equal(s.rows.find((r) => r.pattern.id === row.pattern.id)!.status, 'void');
  assert.equal(s.scored, bt.score.scored - 1);
});

test('deviation replay: the alert fires from round 6 on, not before', () => {
  const dropped = synthCorpus(7, { 'ash|poison-cloud': 0 });
  const bt = runBacktest(dropped, { target, side: 'def' });
  assert.equal(bt.replay.steps.length, 12);
  assert.ok(bt.replay.steps.slice(0, 5).every((s) => s.alerts.length === 0));
  assert.equal(bt.replay.first?.pattern.id, 'habit:ash|viper|poison-cloud|C Window|buy');
  assert.equal(bt.replay.first?.after, 6);
  assert.equal(bt.replay.first?.count, 0);
  const calm = deviationReplay([] as Pattern[], dropped, targetRounds(dropped, target, 'def'));
  assert.equal(calm.first, undefined);
});

test('deviation replay: the minimum is six applicable rounds', () => {
  const dropped = synthCorpus(7, { 'ash|poison-cloud': 0 });
  const bt = runBacktest(dropped, { target, side: 'def' });
  const pattern = bt.brief.patterns.find((p) => p.id === 'habit:ash|viper|poison-cloud|C Window|buy')!;
  const replayShard = structuredClone(dropped);
  const otherGame = replayShard.games.findIndex((g) => g.key === 's1:1');
  const player = replayShard.games[otherGame]!.lineup.indexOf(pattern.player!);
  assert.ok(player >= 0);
  // the synthetic games share one agents array: replace it for this game only, do not mutate it
  replayShard.games[otherGame]!.agents = replayShard.games[otherGame]!.agents.map((a, i) => (i === player ? 'astra' : a));
  const inapplicable = replayShard.rounds.findIndex((r) => r.g === otherGame && r.side === 'def');
  const applicable = targetRounds(replayShard, target, 'def').slice(0, 6);
  const replay = deviationReplay([pattern], replayShard, [inapplicable, ...applicable]);
  assert.equal(replay.steps[5]!.alerts.length, 0);
  const sixApplicable = replay.steps[6]!.alerts.find((a) => a.pattern.id === pattern.id);
  assert.ok(sixApplicable);
  assert.equal(sixApplicable.n, 6);
  assert.equal(replay.first?.after, 7);
});

test('eligible targets need 40 training rounds on the side; flagged maps are never targets', () => {
  const list = eligibleTargets(shard);
  assert.ok(list.some((e) => e.key === 't:2' && e.side === 'def'));
  assert.ok(!list.some((e) => e.key === 's1:1'), 'no training before the first map of the era');
  const flagged = structuredClone(shard);
  flagged.games[target]!.flagged = true;
  assert.ok(!eligibleTargets(flagged).some((e) => e.key === 't:2'));
});

test('calibration: records, coverage curve and league baseline on a synthetic corpus', () => {
  const shards = [shard, synthShard({ team: 'opp2', seed: 11, games: shard.games.map((g, i) => ({ key: `${g.key}b${i}`, date: g.date, lineup: SYNTH_FIVE, agents: SYNTH_AGENTS })) })];
  const league = new LeagueRates();
  for (const s of shards) league.add(s);
  const runs = [backtestTeam([shards[0]!], { league }), backtestTeam([shards[1]!], { league })];
  const sum = summarizeCalibration(runs);
  assert.ok(sum.forecasts > 0);
  assert.equal(sum.coverage.length, 9);
  assert.ok(sum.share80 > 0 && sum.share80 <= 1);
  assert.equal(sum.logScore.forecasts, sum.forecasts);
  assert.ok(sum.byKind.win);
  assert.ok(Number.isFinite(sum.logScore.model) && Number.isFinite(sum.logScore.baseline));
});

test('zone → super-region', () => {
  assert.equal(regionOfZone('A Long'), 'A');
  assert.equal(regionOfZone('Mid Courtyard'), 'Mid');
  assert.equal(regionOfZone('Attacker Side Spawn'), 'Atk');
  assert.equal(regionOfZone('Defender Side Spawn'), 'Def');
  assert.equal(regionOfZone(undefined), undefined);
});
