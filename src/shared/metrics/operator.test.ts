import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MapGeometry, ShardRound, TeamMapShard } from '../contract/index.ts';
import { angleClassifier, operatorProfile } from './operator.ts';

// Made-up map: attackers spawn at x = 10,000, site A at x = 2,000, so "forward" means x ≥ 2,500 around the site.
const callouts: MapGeometry['callouts'] = [
  { name: 'Attacker Side Spawn', region: 'Atk', x: 10000, y: 0 },
  { name: 'A Site', region: 'A', x: 2000, y: 0 },
  { name: 'A Long', region: 'A', x: 4000, y: 0 },
];
const sites: MapGeometry['sites'] = [{ site: 'A', x: 2000, y: 0 }];

const round = (r: number, buy: ShardRound['buy'], opHolders: string[]): ShardRound => ({ g: 0, r, side: 'def', won: true, winType: 'elim', buy, oppBuy: 'full', opHolders });

type Kill = [round: number, t: number, killer: string, victim: string, weapon: string, us: boolean, kx: number | null, vx: number | null];
function shard(rounds: ShardRound[], kills: Kill[], map: TeamMapShard['map'] = 'haven'): TeamMapShard {
  const col = <T>(f: (k: Kill) => T) => kills.map(f);
  return {
    team: '1', map,
    games: [{ key: '1:1', date: '2026-01-01T00:00:00Z', opp: '2', oppName: 'Two', patch: '12.02', lineup: ['ash', 'birch'], agents: ['jett', 'sova'], result: [13, 0], startSide: 'def', flagged: false, supplementHz: 5 }],
    rounds,
    casts: { round: [], t: [], player: [], agent: [], ability: [], slot: [], cx: [], cy: [], cz: [], heading: [], pitch: [], lx: [], ly: [], r50: [], r80: [], method: [], zone: [] },
    kills: {
      round: col((k) => k[0]), t: col((k) => k[1]), killer: col((k) => k[2]), victim: col((k) => k[3]), weapon: col((k) => k[4]),
      killerTeam: col((k) => (k[5] ? 'us' : 'them')), kx: col((k) => k[6]), ky: col((k) => (k[6] === null ? null : 0)), vx: col((k) => k[7]), vy: col((k) => (k[7] === null ? null : 0)),
    },
  } as TeamMapShard;
}

const rounds = [
  round(1, 'pistol', []), round(2, 'force', ['ash']), round(3, 'full', ['ash']), round(4, 'full', ['ash', 'birch']),
  round(5, 'full', ['ash']), round(6, 'full', []), round(7, 'full', ['ash']),
];
const kills: Kill[] = [
  [1, 12, 'ash', 'x', 'operator', true, 4000, 9000], // forward, early
  [1, 30, 'y', 'ash', 'vandal', false, 9000, 1000], //  the later death does not count
  [2, 5, 'ash', 'x', 'sheriff', true, 4000, 9000], //   not an Operator kill
  [2, 20, 'y', 'ash', 'vandal', false, 9000, 4100], //  forward; 20.0 s belongs to the second window
  [3, 8, 'birch', 'x', 'operator', true, 4000, 9000], // the other holder
  [3, 55, 'ash', 'y', 'operator', true, 1500, 9000], // back, late
  [4, 15, 'ash', 'y', 'operator', true, null, null], // no position: counted in time only
];
const all = rounds.map((_, i) => i);

test('first duel of the main holder, by window and angle', () => {
  const p = operatorProfile({ shard: shard(rounds, kills), rounds: all, side: 'def', callouts, sites })!;
  assert.equal(p.player, 'ash');
  assert.deepEqual(p.agents, ['jett']);
  assert.equal(p.rounds, 5);
  assert.deepEqual(p.others, [{ player: 'birch', rounds: 1 }]);
  assert.deepEqual(p.windows.map((w) => [w.id, w.n, w.forward, w.back]), [['early', 2, 1, 0], ['mid', 1, 1, 0], ['late', 1, 0, 1]]);
  assert.equal(p.noDuel, 1);
  assert.equal(p.windows.reduce((a, w) => a + w.n, 0) + p.noDuel, p.rounds);
  assert.deepEqual(p.angles, { forward: 2, placed: 3 }, 'two duels do not name a zone');
  const more = [...kills, [6, 10, 'ash', 'y', 'operator', true, 4000, 9000] as Kill];
  assert.deepEqual(operatorProfile({ shard: shard(rounds, more), rounds: all, side: 'def', callouts, sites })!.angles, { forward: 3, placed: 4, topForward: { zone: 'A Long', n: 3 } });
});

test('Operator rounds per buy; buy types without rounds are left out', () => {
  const s = shard(rounds, kills);
  assert.deepEqual(operatorProfile({ shard: s, rounds: all, side: 'def' })!.buys.map((b) => [b.id, b.n, b.N]), [['full', 4, 5], ['ecoforce', 1, 1], ['pistol', 0, 1]]);
  assert.deepEqual(operatorProfile({ shard: s, rounds: [2, 3], side: 'def' })!.buys.map((b) => [b.id, b.n, b.N]), [['full', 2, 2]]);
});

test('no angle split on attack, without geometry or on Fracture; no profile without an Operator', () => {
  const s = shard(rounds, kills);
  assert.equal(operatorProfile({ shard: s, rounds: all, side: 'atk', callouts, sites })!.angles, undefined);
  assert.equal(operatorProfile({ shard: s, rounds: all, side: 'def' })!.angles, undefined);
  assert.equal(angleClassifier('fracture', callouts, sites), undefined);
  assert.equal(operatorProfile({ shard: s, rounds: [0, 5], side: 'def', callouts, sites }), undefined);
});

test('forward starts 5 m in front of the nearest site', () => {
  const f = angleClassifier('haven', callouts, sites)!;
  assert.equal(f(2499, 0), 'back');
  assert.equal(f(2500, 0), 'forward');
  assert.equal(f(500, 0), 'back');
});
