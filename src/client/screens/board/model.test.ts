import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MapGeometry, ShardRound, TeamMapShard } from '../../../shared/contract/index.ts';
import {
  BIN_COUNT, binOf, castTimes, collisionRows, contacts, findCollision, findSetups, histogram, inWindow, lastMeeting, openingKills,
  pickSetups, plants, readCounts, weaponKills, windowCasts, type Scoped,
} from './model.ts';

// A made-up map: one callout per region, world cm.
const CALLOUTS: MapGeometry['callouts'] = [
  { name: 'A Long', region: 'A', x: 0, y: 0 },
  { name: 'A Site', region: 'A', x: 0, y: 2000 },
  { name: 'B Site', region: 'B', x: 6000, y: 0 },
  { name: 'Mid Top', region: 'Mid', x: 3000, y: 1000 },
];

type CastRow = { round: number; t: number; player: string; agent: string; ability: string; lx: number; ly: number; method: 'placed' | 'calibrated' | 'none' };

function shard(rounds: ShardRound[], casts: CastRow[], games = 2): TeamMapShard {
  const col = <K extends keyof CastRow>(k: K) => casts.map((c) => c[k]);
  return {
    team: 'T', map: 'haven',
    games: Array.from({ length: games }, (_, g) => ({
      key: `${100 + g}:1`, date: `2026-0${g + 1}-01T00:00:00.000Z`, opp: g === games - 1 ? 'HOME' : `O${g}`, oppName: g === games - 1 ? 'Home' : `Opp ${g}`,
      patch: '12.0' + g, lineup: ['p1', 'p2'], agents: ['killjoy', 'sova'], result: [13, 9] as [number, number], startSide: 'def' as const,
      flagged: false, supplementHz: 5 as const,
    })),
    rounds,
    casts: {
      round: col('round'), t: col('t'), player: col('player'), agent: col('agent'), ability: col('ability'), slot: casts.map(() => 'Q' as const),
      cx: casts.map((c) => c.lx - 500), cy: col('ly'), cz: casts.map(() => null), heading: casts.map(() => null), pitch: casts.map(() => null),
      lx: col('lx'), ly: col('ly'), r50: casts.map((c) => (c.method === 'calibrated' ? 700 : null)), r80: casts.map((c) => (c.method === 'calibrated' ? 1100 : null)),
      method: col('method'), zone: casts.map(() => 'A Long'),
    },
    kills: {
      round: [0, 1, 2], t: [12, 30, 8], killer: ['p1', 'x', 'p1'], victim: ['x', 'p1', 'y'], weapon: ['operator', 'vandal', 'operator'],
      kx: [100, 200, 300], ky: [100, 200, null], vx: [900, 800, 700], vy: [900, 800, 700], killerTeam: ['us', 'them', 'us'],
    },
  };
}

const R = (g: number, r: number, over: Partial<ShardRound> = {}): ShardRound => ({
  g, r, side: 'def', won: true, winType: 'elim', buy: 'full', oppBuy: 'full', opHolders: [], ...over,
});

// 12 defence rounds over two maps (the setup's N), one attack round that must never count.
const ROUNDS: ShardRound[] = [
  ...Array.from({ length: 12 }, (_, i) => R(i < 6 ? 0 : 1, i + 1, {
    won: i % 3 !== 0,
    ...(i < 7 ? { fk: { t: 10 + i, by: 'us' as const, killer: 'p1', victim: 'v', weapon: 'vandal', zone: i < 4 ? 'A Site' : 'B Site', vx: 0, vy: 2000 } } : {}),
    ...(i % 4 === 0 ? { plant: { t: 50, site: 'A' as const, x: 0, y: 2000, by: 'e' } } : {}),
  })),
  R(1, 13, { side: 'atk' }),
];
// p1 places an alarmbot at the same spot in 9 of the 12 defence rounds (buy phase), and once far away
const CASTS: CastRow[] = [
  ...Array.from({ length: 9 }, (_, i) => ({ round: i, t: -20 + i, player: 'p1', agent: 'killjoy', ability: 'alarmbot', lx: 1000 + i * 20, ly: 500, method: 'placed' as const })),
  { round: 9, t: -5, player: 'p1', agent: 'killjoy', ability: 'alarmbot', lx: 9000, ly: 9000, method: 'placed' },
  // a cast in the attack round never counts
  { round: 12, t: -10, player: 'p1', agent: 'killjoy', ability: 'alarmbot', lx: 1000, ly: 500, method: 'placed' },
  // p2's recon bolt after 0:15 is outside the default window
  ...Array.from({ length: 4 }, (_, i) => ({ round: i, t: 40, player: 'p2', agent: 'sova', ability: 'recon-bolt', lx: 3000, ly: 1000, method: 'calibrated' as const })),
];
const S = shard(ROUNDS, CASTS);
const DEF: Scoped = { shard: S, side: 'def', rounds: ROUNDS.flatMap((r, i) => (r.side === 'def' ? [i] : [])) };
const W = { from: -30, to: 15 };

test('window: open ends at the clock limits, closed in between', () => {
  assert.ok(inWindow(-80, W), 'long buy phase (tactical timeout) is still the buy phase');
  assert.ok(inWindow(14.9, W));
  assert.ok(!inWindow(15, W));
  assert.ok(inWindow(400, { from: 90, to: 100 }), '1:40+ is open');
  assert.equal(binOf(-80), 0);
  assert.equal(binOf(0), 6);
  assert.equal(binOf(250), BIN_COUNT - 1);
  const h = histogram([-80, -1, 0, 4.9, 5, 101]);
  assert.equal(h.reduce((a, b) => a + b, 0), 6);
  assert.equal(h[0], 1);
  assert.equal(h[6], 2);
});

test('windowCasts keeps the scope rounds and the window only', () => {
  const casts = windowCasts(DEF, W);
  assert.equal(casts.length, 10, 'nine alarmbots + the far one; not the attack round, not the 0:40 bolts');
  assert.equal(castTimes(DEF).length, 14);
});

test('setups: one cluster per player-ability, n of N rounds with that agent, ranked by SPEC §5.1', () => {
  const setups = findSetups(DEF, windowCasts(DEF, W), CALLOUTS);
  assert.equal(setups.length, 1);
  const s = setups[0]!;
  assert.equal(s.id, 'p1|alarmbot');
  assert.equal(s.name, 'Alarmbot', 'official capitals read as a word');
  assert.equal(s.n, 9);
  assert.equal(s.N, 12, 'the far cast is noise, N = defence rounds p1 played Killjoy');
  assert.equal(s.maps, 2);
  assert.equal(s.level, 'ranked');
  assert.ok(s.tMed < 0);
  assert.equal(s.zone, 'A Long');
  assert.equal(pickSetups(setups).length, 1);
  // the bolts form a setup in a wider window, with the calibrated halo
  const wide = findSetups(DEF, windowCasts(DEF, { from: -30, to: 100 }), CALLOUTS);
  const bolt = wide.find((x) => x.ability === 'recon-bolt');
  assert.ok(bolt);
  assert.equal(bolt.n, 4);
  assert.equal(bolt.r80, 1100);
  assert.equal(bolt.dashed, false);
});

test('pickSetups keeps ranked ones only, at most perPlayer each', () => {
  const setups = findSetups(DEF, windowCasts(DEF, W), CALLOUTS);
  assert.equal(pickSetups(setups, 6, 0).length, 0);
  assert.equal(pickSetups(setups.map((s) => ({ ...s, level: 'thin' as const }))).length, 0);
});

test('read counts: first kills, no-plant and post-plant wins per site', () => {
  const rc = readCounts(DEF);
  assert.equal(rc.rounds, 12);
  assert.equal(rc.firstKills, 7);
  assert.equal(rc.planted, 3);
  assert.equal(rc.noPlant, 9);
  // rounds 1, 4, 7, 10 are lost (i % 3 === 0); plants in rounds 1, 5, 9 (i % 4 === 0)
  assert.deepEqual(rc.bySite.A, [2, 3]);
  assert.equal(rc.plantedWon + rc.noPlantWon, 8);
});

test('opening kills carry the victim region; collision needs ≥ 30 % on both sides', () => {
  const fk = openingKills(DEF, CALLOUTS);
  assert.equal(fk.length, 7);
  assert.equal(fk.filter((k) => k.region === 'A').length, 4);
  const home = shard([R(0, 1, { side: 'atk', contact: { t: 9, x: 0, y: 100, zone: 'A Long' } }), R(0, 2, { side: 'atk', contact: { t: 11, x: 50, y: 0, zone: 'A Long' } }), R(0, 3, { side: 'atk', contact: { t: 20, x: 6000, y: 0, zone: 'B Site' } })], [], 1);
  const ours = contacts({ shard: home, side: 'atk', rounds: [0, 1, 2] }, CALLOUTS);
  assert.equal(ours.length, 3);
  const rows = collisionRows(ours, fk, ['A', 'B', 'Mid']);
  assert.deepEqual(rows.map((r) => [r.region, r.ours.length, r.theirs.length]), [['A', 2, 4], ['B', 1, 3], ['Mid', 0, 0]]);
  const c = findCollision(ours, fk, ['A', 'B', 'Mid']);
  assert.ok(c);
  assert.equal(c.region, 'A', 'A: 2 of 3 contacts and 4 of 7 kills beats B: 1 of 3 and 3 of 7');
  assert.equal(c.ourMed, 10);
  assert.equal(c.theirMed, 11.5);
  assert.equal(c.gap, 1.5);
  assert.equal(findCollision(ours, fk, ['A', 'B'], 0.9), undefined);
});

test('plants, Operator kills with positions, last meeting on the side', () => {
  assert.equal(plants(DEF).length, 3);
  const ops = weaponKills(DEF);
  assert.equal(ops.length, 1, 'the second Operator kill has no killer y and is not drawn');
  const lm = lastMeeting(S, 'HOME', 'def');
  assert.ok(lm);
  assert.deepEqual(lm.score, [9, 13]);
  assert.equal(lm.rounds, 6);
  assert.equal(lm.firstKills, 1);
  assert.equal(lastMeeting(S, 'NOBODY', 'def'), undefined);
});

test('sliceWindow on the time-sorted casts equals the filtered list', async () => {
  const { sortedCasts, sliceWindow } = await import('./model.ts');
  const sorted = sortedCasts(DEF);
  assert.equal(sorted.length, 14);
  assert.ok(sorted.every((c, i) => i === 0 || sorted[i - 1]!.t <= c.t));
  for (const w of [W, { from: -15, to: 0 }, { from: 0, to: 100 }, { from: 40, to: 41 }, { from: 39, to: 40 }, { from: -30, to: 100 }]) {
    const a = sliceWindow(sorted, w).map((c) => c.i).sort((x, y) => x - y);
    const b = windowCasts(DEF, w).map((c) => c.i).sort((x, y) => x - y);
    assert.deepEqual(a, b, JSON.stringify(w));
  }
});
