import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SelfTarget, SideReadability } from '../../../shared/backtest/readability.ts';
import { synthCorpus } from '../../../shared/backtest/synthetic.ts';
import type { Setup } from './model.ts';
import { SELF_VIEW, THEM_VIEW, parseSelf, recordLines, recordMark, recordStatus, setupRecord, sideOf } from './self.ts';
import { collisionText } from './derive.ts';
import type { Collision } from './model.ts';

const row = (id: string, status: 'held' | 'more' | 'less', actual: number) => ({ id, k: 30, n: 40, N: 12, actual, expected: 9.04, lo: 7, hi: 11, status });
const target = (key: string, date: string, rows: ReturnType<typeof row>[]): SelfTarget => ({
  key, date, oppName: 'Rival Red', map: 'haven', side: 'def', trainingMaps: 3, trainingRounds: 36, inEra: true,
  scored: rows.length, held: rows.filter((r) => r.status === 'held').length, mass: rows.length * 0.8, gain: 0, based: 0, rows,
});
const SIDE: SideReadability = {
  summary: null,
  targets: [
    target('s1:1', '2026-07-20T20:00:00Z', [row('habit:ash|viper|poison-cloud|C Window|buy', 'held', 9)]),
    target('s2:1', '2026-08-04T20:00:00Z', [row('habit:ash|viper|poison-cloud|C Long|buy', 'less', 2)]),
    target('s3:1', '2026-08-17T20:00:00Z', [row('habit:ash|viper|poison-cloud|C Window|buy', 'held', 10)]),
  ],
  patterns: {
    'habit:ash|viper|poison-cloud|C Window|buy': { id: 'habit:ash|viper|poison-cloud|C Window|buy', kind: 'habit', player: 'ash', agent: 'viper', ability: 'poison-cloud', zone: 'C Window', phase: 'buy' },
    'habit:ash|viper|poison-cloud|C Long|buy': { id: 'habit:ash|viper|poison-cloud|C Long|buy', kind: 'habit', player: 'ash', agent: 'viper', ability: 'poison-cloud', zone: 'C Long', phase: 'buy' },
  },
  next: [],
};

// A setup of ash's Poison Cloud: four casts, all in the buy phase, three of them landing in C Window.
const shard = synthCorpus();
const castsAt = (zones: string[]) => {
  const c = shard.casts;
  const zone = [...c.zone];
  const out = zones.map((z, k) => {
    zone[k] = z;
    return { i: k, round: c.round[k]!, t: -10 } as Setup['casts'][number];
  });
  return { setupCasts: out, shardZones: { ...shard, casts: { ...c, zone } } };
};

test('the self view: `self=1`, the pronouns swap, the side data by map and side', () => {
  assert.equal(parseSelf('1'), true);
  assert.equal(parseSelf(undefined), false);
  assert.equal(parseSelf('0'), false);
  assert.deepEqual([THEM_VIEW.s.Poss, THEM_VIEW.o.poss, SELF_VIEW.s.Poss, SELF_VIEW.o.poss], ['Their', 'your', 'Your', 'their']);
  assert.equal(sideOf({ sides: { 'haven|def': SIDE } }, 'haven', 'def'), SIDE);
  assert.equal(sideOf({ sides: {} }, 'haven', 'atk'), undefined);
  assert.equal(sideOf(undefined, 'haven', 'atk'), undefined);
  const c = { region: 'A', zones: ['A Lobby', 'A Site'], ourMed: 10, theirMed: 21 } as Collision;
  assert.equal(collisionText(c, undefined)!.sub, 'their first kill 0:21 · your contact 0:10');
  assert.equal(collisionText(c, undefined, SELF_VIEW)!.sub, 'your first kill 0:21 · their contact 0:10');
});

test('a setup\'s record: forecasts of the same player and ability whose zone and phase hold a quarter of its casts', () => {
  const { setupCasts, shardZones } = castsAt(['C Window', 'C Window', 'C Window', 'C Long']);
  const s = { player: 'ash', agent: 'viper', ability: 'poison-cloud', casts: setupCasts } as Setup;
  const rec = setupRecord(SIDE, s, shardZones);
  // C Window (3 of 4 casts) and C Long (1 of 4, exactly a quarter) both count
  assert.deepEqual([rec.forecasts, rec.held], [3, 2]);
  const other = setupRecord(SIDE, { ...s, player: 'birch' } as Setup, shardZones);
  assert.equal(other.forecasts, 0, 'another player\'s setup has no record');
  const onlyWindow = castsAt(['C Window', 'C Window', 'C Window', 'C Window', 'C Window']);
  assert.equal(setupRecord(SIDE, { ...s, casts: onlyWindow.setupCasts } as Setup, onlyWindow.shardZones).forecasts, 2, 'C Long holds none of these casts');
});

test('a record as a chip badge: majority verdict, "called h/f", one tooltip line per map', () => {
  const { setupCasts, shardZones } = castsAt(['C Window', 'C Window', 'C Window', 'C Long']);
  const rec = setupRecord(SIDE, { player: 'ash', agent: 'viper', ability: 'poison-cloud', casts: setupCasts } as Setup, shardZones);
  assert.equal(recordStatus(rec), 'held');
  assert.equal(recordStatus({ forecasts: 3, held: 1, marks: rec.marks }), 'less', 'mostly missed: the direction of the latest miss');
  const m = recordMark(rec, 'Poison Cloud into C Window, buy phase')!;
  assert.deepEqual([m.status, m.text, m.short], ['held', 'called 2/3', '2/3']);
  assert.equal(m.lines[0], 'Briefs frozen before your own maps forecast Poison Cloud into C Window, buy phase: called on 2 of 3 maps.');
  assert.deepEqual(recordLines(rec), [
    '20 Jul vs Rival Red: forecast 9.0 of 12 (80% band 7–11), happened 9 · held',
    '4 Aug vs Rival Red: forecast 9.0 of 12 (80% band 7–11), happened 2 · missed, less often',
    '17 Aug vs Rival Red: forecast 9.0 of 12 (80% band 7–11), happened 10 · held',
  ]);
  assert.equal(recordMark({ forecasts: 0, held: 0, marks: [] }, 'x'), undefined, 'never forecast: no badge');
});
