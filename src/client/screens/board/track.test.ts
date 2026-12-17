// Track record on the Board: the featured frozen brief scored on the Board's own shard must give the Backtest screen's
// numbers, and only forecasts that match a setup, a number or a call get a mark.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FeaturedBacktest } from '../../../shared/contract/index.ts';
import { runBacktest } from '../../../shared/backtest/backtest.ts';
import { synthCorpus } from '../../../shared/backtest/synthetic.ts';
import { callMark, metricMark, setupMark, trackFrom } from './track.ts';
import type { CastPoint, Setup } from './model.ts';

// The target half where ash's Poison Cloud disappears (a plan change): that forecast must miss.
const shard = synthCorpus(7, { 'ash|poison-cloud': 0 });
const target = shard.games.findIndex((g) => g.key === 't:2');
const bt = runBacktest(shard, { target, side: 'def' });
const featured: FeaturedBacktest = { key: 't:2', side: 'def', hash: bt.hash, brief: bt.brief };

test('scored like the Backtest screen: same held, scored and statuses', () => {
  const t = trackFrom(featured, shard)!;
  assert.equal(t.held, bt.score.held);
  assert.equal(t.scored, bt.score.scored);
  assert.equal(t.line, `${bt.score.held} of ${bt.score.scored} forecasts held on 1 Oct`);
  for (const row of bt.score.rows) {
    if (row.status === 'void') continue;
    assert.equal(t.marks.get(row.pattern.id)?.status, row.status, row.pattern.id);
  }
  const miss = t.marks.get('habit:ash|viper|poison-cloud|C Window|buy')!;
  assert.equal(miss.status, 'less');
  assert.equal(miss.text, 'missed 1 Oct');
  assert.match(miss.lines[1]!, /happened 0 of 12\. Missed: less often than forecast\./);
});

test('no track for another map, team or a game the shard lacks', () => {
  assert.equal(trackFrom({ ...featured, key: 'nope:1' }, shard), undefined);
  assert.equal(trackFrom({ ...featured, brief: { ...featured.brief, team: 'other' } }, shard), undefined);
});

function setupOf(player: string, agent: string, ability: string, zone: string, t: number, rounds: number[]): Setup {
  // casts with the given zone written into the shard's zone column (the setup reads zones through c.i)
  const casts: CastPoint[] = [];
  for (let i = 0; i < shard.casts.round.length && casts.length < rounds.length; i++) {
    if (shard.casts.player[i] === player && shard.casts.ability[i] === ability && shard.casts.zone[i] === zone) {
      casts.push({ i, round: shard.casts.round[i]!, t, player, agent, ability, method: 'placed', cx: 0, cy: 0, lx: 0, ly: 0, r80: undefined, hz1: false });
    }
  }
  return {
    id: `${player}|${ability}`, player, agent, ability, name: ability, kind: undefined, method: 'placed', x: 0, y: 0, zone,
    casts, rounds, n: rounds.length, N: 20, maps: 4, level: 'ranked', lo: 0.4, tMed: t, r80: undefined, dashed: false,
  };
}

test('a setup gets the mark of its own forecast only (player, agent, ability, zone and phase)', () => {
  const t = trackFrom(featured, shard)!;
  const bolt = setupOf('birch', 'killjoy', 'alarmbot', 'B Site', -20, [1, 2, 3, 4, 5, 6]);
  assert.equal(setupMark(t, bolt, shard)?.pattern.id, 'habit:birch|killjoy|alarmbot|B Site|buy');
  assert.equal(setupMark(t, { ...bolt, player: 'elm' }, shard), undefined, 'another player');
  assert.equal(setupMark(t, { ...bolt, casts: bolt.casts.map((c) => ({ ...c, t: 40 })) }, shard), undefined, 'same spot, another phase');
  assert.equal(setupMark(undefined, bolt, shard), undefined);
});

test('numbers and calls: first kill, Operator, the duel region', () => {
  const t = trackFrom(featured, shard)!;
  assert.equal(metricMark(t, 'firstKill')?.pattern.id, 'firstKill');
  assert.equal(metricMark(t, 'noPlantWins'), undefined, 'not a forecast pattern');
  assert.equal(callMark(t, { id: 'operator', kind: 'operator' })?.pattern.id, 'operator');
  assert.equal(callMark(t, { id: 'plant:A', kind: 'plant' }), undefined);
  const duel = [...t.marks.keys()].find((k) => k.startsWith('duel:'));
  if (duel) assert.equal(callMark(t, { id: duel, kind: 'duel' })?.pattern.id, duel);
});
