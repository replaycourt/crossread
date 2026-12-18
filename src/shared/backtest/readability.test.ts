import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LeagueRates, backtestTeam } from './calibration.ts';
import type { Pattern } from './patterns.ts';
import {
  NEXT_DATE, forecastableHabits, nextBrief, patternRecord, readabilityFiles, selfScoutShard, sideKey, stabilityCheck, summarize,
  teamReadability, trainingBuckets, type SelfTarget, type SideReadability,
} from './readability.ts';
import { SYNTH_AGENTS, SYNTH_FIVE, SYNTH_HABITS, synthCorpus, synthShard } from './synthetic.ts';
import { historyFromShards } from './training.ts';

const haven = synthCorpus(7);
const lotus = synthShard({
  team: 'opp1', map: 'lotus', seed: 11, habits: SYNTH_HABITS,
  games: Array.from({ length: 6 }, (_, i) => ({ key: `l${i + 1}:1`, date: `2026-0${i + 1}-20T20:00:00.000Z`, lineup: SYNTH_FIVE, agents: SYNTH_AGENTS })),
});
const shards = [haven, lotus];
const league = new LeagueRates();
for (const s of shards) league.add(s);

test('self-scout targets: briefs from ≥ 10 earlier rounds on ≥ 2 maps, every scored row counted once', () => {
  const history = historyFromShards(shards);
  const { targets, patterns } = selfScoutShard(haven, { history, league });
  assert.ok(targets.length > 0);
  for (const t of targets) {
    assert.ok(t.trainingRounds >= 10 && t.trainingMaps >= 2, `${t.key} trains on ${t.trainingRounds} rounds from ${t.trainingMaps} maps`);
    assert.equal(t.scored, t.rows.length);
    assert.equal(t.held, t.rows.filter((r) => r.status === 'held').length);
    assert.ok(t.mass > 0 && t.mass <= t.scored);
    assert.equal(t.based, t.scored, 'the synthetic league has a rate for every pattern');
    for (const r of t.rows) {
      assert.ok(patterns.has(r.id));
      assert.ok(r.lo <= r.hi && r.actual <= r.N);
      assert.equal(r.status === 'held', r.actual >= r.lo && r.actual <= r.hi);
    }
  }
  // the first map of the current five trains on the two maps of the old lineup (the era at its own start)
  assert.equal(targets[0]!.key, 's1:1');
  assert.ok(!targets.some((t) => t.key === 'o2:1'), 'one earlier map: no brief, no target');
  const dates = targets.map((t) => t.date);
  assert.deepEqual(dates, [...dates].sort(), 'oldest first');
});

test('with ≥ 40 training rounds the self-scout scores exactly what the corpus calibration scores', () => {
  const run = backtestTeam(shards, { league });
  const r = teamReadability(shards, { league, resamples: 200 });
  const big = r.targets.filter((t) => t.trainingRounds >= 40);
  assert.equal(big.reduce((a, t) => a + t.scored, 0), run.records.length);
  assert.equal(big.reduce((a, t) => a + t.held, 0), run.records.filter((x) => x.inside80).length);
  const gain = run.records.reduce((a, x) => a + (x.logScore - x.baseLogScore!), 0);
  assert.ok(Math.abs(big.reduce((a, t) => a + t.gain, 0) - gain) < 1e-6);
});

test('summary: k of K over the target maps, a cluster-bootstrap interval, the §5.1 evidence level', () => {
  const r = teamReadability(shards, { league, resamples: 300 });
  const side = r.file.sides[sideKey('haven', 'def')]!;
  const s = side.summary!;
  assert.equal(s.forecasts, side.targets.reduce((a, t) => a + t.scored, 0));
  assert.equal(s.called, side.targets.reduce((a, t) => a + t.held, 0));
  assert.equal(s.maps, new Set(side.targets.map((t) => t.key)).size);
  assert.ok(s.ci[0] <= s.share && s.share <= s.ci[1]);
  assert.ok(s.expected > 0.7 && s.expected < 0.95, 'band mass is about 80 %');
  assert.ok(s.gain !== null && s.gainCi !== null && s.gainCi[0] <= s.gain && s.gain <= s.gainCi[1]);
  assert.equal(s.evidence, 'ranked');
  assert.ok(side.targets.every((t) => t.inEra && t.side === 'def'));
  assert.deepEqual(teamReadability(shards, { league, resamples: 300 }).file, r.file, 'the bootstrap is seeded: same file every run');
  // the synthetic habits are cast on defence only: attack briefs carry base rates
  assert.ok(r.file.sides[sideKey('haven', 'atk')]!.next.every((p) => p.kind !== 'habit'));
  // team-wide: every in-era target of both maps
  const all = r.file.all!;
  assert.equal(all.forecasts, Object.values(r.file.sides).reduce((a, x) => a + x.targets.reduce((b, t) => b + t.scored, 0), 0));
  assert.equal(summarize([], 1), null);
});

test('one or two maps are thin: never ranked', () => {
  const t = (key: string, held: number, scored: number): SelfTarget => ({
    key, date: `2026-01-0${key.length}T00:00:00Z`, oppName: 'R', map: 'haven', side: 'def', trainingMaps: 2, trainingRounds: 24, inEra: true,
    scored, held, mass: scored * 0.8, gain: 0.5 * scored, based: scored, rows: [],
  });
  assert.equal(summarize([t('a', 9, 12)], 1)!.evidence, 'thin');
  assert.equal(summarize([t('a', 2, 4)], 1)!.evidence, 'hidden');
  assert.equal(summarize([t('a', 9, 12), t('bb', 10, 12)], 1)!.evidence, 'ranked');
  assert.deepEqual(summarize([t('a', 9, 12)], 1)!.ci, [0.75, 0.75], 'one map: the bootstrap has no spread');
});

test('the next brief trains on every in-era map of the side', () => {
  const next = nextBrief(haven, 'def', historyFromShards(shards));
  const ash = next.find((p) => p.id === 'habit:ash|viper|poison-cloud|C Window|buy')!;
  assert.ok(ash, 'the strongest habits are forecast');
  // s1–s8, t:1 and t:2: ten maps of the current five, 12 defence rounds each
  assert.equal(ash.n, 120);
  assert.equal(ash.maps, 10);
  assert.ok(NEXT_DATE > haven.games.at(-1)!.date);
  assert.deepEqual(nextBrief({ ...haven, games: [], rounds: [] }, 'def'), []);
});

test('stability: Spearman ρ of the team scores between the two halves of each team\'s maps', () => {
  const make = (team: string, first: number, second: number, maps = 4): SelfTarget[] => Array.from({ length: maps }, (_, i) => {
    const held = i < Math.floor(maps / 2) ? first : second;
    return {
      key: `${team}${i}:1`, date: `2026-0${i + 1}-01T00:00:00Z`, oppName: 'R', map: 'haven', side: 'def', trainingMaps: 5, trainingRounds: 60,
      inEra: true, scored: 10, held, mass: 8, gain: held / 10, based: 10, rows: [],
    };
  });
  const same = new Map([['a', make('a', 9, 9)], ['b', make('b', 7, 8)], ['c', make('c', 5, 6)], ['d', make('d', 3, 4)], ['e', make('e', 8, 9, 3)]]);
  const s = stabilityCheck(same, { resamples: 200 });
  assert.equal(s.teams, 4, 'three maps: fewer than two in each half');
  assert.equal(s.share.rho, 1);
  assert.equal(s.gain.rho, 1);
  assert.ok(s.share.ci && s.share.ci[1] <= 1);
  assert.deepEqual(s.halves.share, [0.6, 0.675]);
  const flipped = new Map([['a', make('a', 9, 3)], ['b', make('b', 7, 5)], ['c', make('c', 5, 7)], ['d', make('d', 3, 9)]]);
  assert.equal(stabilityCheck(flipped, { resamples: 200 }).share.rho, -1);
  // a team without league rates in a half stays in the share check, leaves the gain check
  const noGain = new Map([...same, ['f', make('f', 6, 7).map((t) => ({ ...t, based: 0, gain: 0 }))]]);
  const ng = stabilityCheck(noGain, { resamples: 200 });
  assert.equal(ng.teams, 5);
  assert.equal(ng.gain.rho, 1, 'the gain check keeps its four teams');
  const small = new Map([['a', make('a', 9, 9).map((t) => ({ ...t, trainingRounds: 20 }))]]);
  assert.equal(stabilityCheck(small).teams, 0, 'targets under 40 training rounds are not in the check');
});

test('calibration by training size', () => {
  const t = (rounds: number, held: number): SelfTarget => ({
    key: `k${rounds}`, date: '2026-01-01T00:00:00Z', oppName: 'R', map: 'haven', side: 'def', trainingMaps: 3, trainingRounds: rounds, inEra: true,
    scored: 10, held, mass: 8.2, gain: 0, based: 0, rows: [],
  });
  const b = trainingBuckets([t(12, 7), t(25, 8), t(39, 9), t(40, 8), t(90, 6)]);
  assert.deepEqual(b.map((x) => [x.from, x.to, x.forecasts, x.held]), [[10, 20, 10, 7], [20, 40, 20, 17], [40, null, 20, 14]]);
  assert.equal(b[1]!.share80, 0.85);
  assert.equal(b[2]!.expected80, 0.82);
});

test('records: the track of a pattern over the team\'s maps, and the most forecastable habit first', () => {
  const p = (id: string, player: string, k: number): Pattern => ({ id, kind: 'habit', player, agent: 'viper', ability: 'poison-cloud', zone: 'C Window', phase: 'buy', k, n: 40, maps: 4 });
  const row = (id: string, status: 'held' | 'more' | 'less') => ({ id, k: 30, n: 40, N: 12, actual: status === 'held' ? 9 : status === 'less' ? 1 : 12, expected: 9, lo: 7, hi: 11, status });
  const target = (key: string, rows: ReturnType<typeof row>[]): SelfTarget => ({
    key, date: `2026-0${key}-01T00:00:00Z`, oppName: 'R', map: 'haven', side: 'def', trainingMaps: 3, trainingRounds: 36, inEra: true,
    scored: rows.length, held: rows.filter((r) => r.status === 'held').length, mass: rows.length * 0.8, gain: 0, based: 0, rows,
  });
  const side: SideReadability = {
    summary: null,
    targets: [target('1', [row('habit:a', 'held'), row('habit:b', 'less')]), target('2', [row('habit:a', 'held'), row('habit:b', 'held')]), target('3', [row('habit:a', 'more')])],
    patterns: {
      'habit:a': { id: 'habit:a', kind: 'habit', player: 'ash', agent: 'viper', ability: 'poison-cloud', zone: 'C Window', phase: 'buy' },
      'habit:b': { id: 'habit:b', kind: 'habit', player: 'birch', agent: 'viper', ability: 'poison-cloud', zone: 'C Window', phase: 'buy' },
    },
    next: [p('habit:b', 'birch', 35), p('habit:a', 'ash', 30), p('habit:c', 'cedar', 20), { id: 'win', kind: 'win', k: 20, n: 40, maps: 4 }],
  };
  const a = patternRecord(side, (x) => x.player === 'ash');
  assert.deepEqual([a.forecasts, a.held, a.marks.map((m) => m.row.status)], [3, 2, ['held', 'held', 'more']]);
  const ranked = forecastableHabits(side);
  assert.deepEqual(ranked.map((h) => [h.pattern.id, h.record.held, h.record.forecasts]), [['habit:a', 2, 3], ['habit:b', 1, 2], ['habit:c', 0, 0]]);
  assert.deepEqual(forecastableHabits(undefined), []);
});

test('both files from every team: the index carries every team with a target and the corpus checks', () => {
  const other = synthShard({
    team: 'opp2', seed: 5, habits: SYNTH_HABITS,
    games: Array.from({ length: 5 }, (_, i) => ({ key: `m${i + 1}:1`, date: `2026-0${i + 1}-05T20:00:00.000Z`, lineup: SYNTH_FIVE, agents: SYNTH_AGENTS })),
  });
  const files = readabilityFiles(new Map([['opp1', shards], ['opp2', [other]]]), { league, resamples: 100 });
  assert.deepEqual(Object.keys(files.index.teams), ['opp1', 'opp2']);
  assert.deepEqual(files.teams.map((t) => t.team), ['opp1', 'opp2']);
  assert.equal(files.index.minTraining, 10);
  assert.equal(files.index.byTraining.length, 3);
  assert.ok(files.index.byTraining.reduce((a, b) => a + b.forecasts, 0) > 0);
  assert.equal(files.index.stability.minTraining, 40);
  assert.ok(Object.keys(files.teams[0]!.sides).every((k) => /^(haven|lotus)\|(atk|def)$/.test(k)));
});
