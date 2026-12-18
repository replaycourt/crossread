import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ShardCast, ShardKill, ShardRound, TeamMapShard } from '../../shared/contract/index.ts';
import { formatAt, formatReplay, parseAt, parseReplay, viewUnder } from './link.ts';
import { aliveAt, buildReplay, lastEventAt, stepTime, winWords } from './model.ts';

function cols<T extends object>(rows: T[], keys: (keyof T)[]): Record<string, unknown[]> {
  return Object.fromEntries(keys.map((k) => [k, rows.map((r) => (r[k] === undefined ? null : r[k]))]));
}

const CAST_KEYS: (keyof ShardCast)[] = ['round', 't', 'player', 'agent', 'ability', 'slot', 'cx', 'cy', 'cz', 'heading', 'pitch', 'lx', 'ly', 'r50', 'r80', 'method', 'zone'];
const KILL_KEYS: (keyof ShardKill)[] = ['round', 't', 'killer', 'victim', 'weapon', 'kx', 'ky', 'vx', 'vy', 'killerTeam'];

function shard(team: string, opp: string, rounds: ShardRound[], casts: ShardCast[], kills: ShardKill[], hz: 1 | 5 = 5): TeamMapShard {
  return {
    team, map: 'haven',
    games: [
      { key: '900:1', date: '2026-07-01T20:00:00Z', opp: 'zz', oppName: 'Older', patch: '12.0', lineup: ['a1', 'a2', 'a3', 'a4', 'a5'], agents: ['viper', 'sova', 'omen', 'jett', 'killjoy'], result: [13, 5], startSide: 'atk', flagged: false, supplementHz: 5 },
      { key: '901:2', date: '2026-07-20T20:00:00Z', opp, oppName: opp === 'H' ? 'Home Team' : 'Rivals', patch: '12.0', lineup: ['a1', 'a2', 'a3', 'a4', 'a5'], agents: ['viper', 'sova', 'omen', 'jett', 'killjoy'], result: [2, 1], startSide: 'atk', flagged: true, supplementHz: hz },
    ],
    rounds,
    casts: cols(casts, CAST_KEYS) as unknown as TeamMapShard['casts'],
    kills: cols(kills, KILL_KEYS) as unknown as TeamMapShard['kills'],
  };
}

const R = (g: number, r: number, won: boolean, over: Partial<ShardRound> = {}): ShardRound => ({ g, r, side: 'atk', won, winType: 'elim', buy: 'full', oppBuy: 'full', opHolders: [], ...over });

// The rival's shard: game 1 has three rounds (won, lost, won); round 2 is replayed.
const rounds = [
  R(0, 1, true), R(1, 1, true), R(1, 3, true),
  R(1, 2, false, { winType: 'boom', plant: { t: 52, site: 'A', x: 100, y: 200, by: 'a4' }, contact: { t: 9, x: 300, y: 400, zone: 'A Long' } }),
];
const main = shard('O', 'H', rounds, [
  { round: 3, t: -12, player: 'a1', agent: 'viper', ability: 'toxic-screen', slot: 'E', cx: 0, cy: 0, lx: 1000, ly: 0, method: 'wall', zone: 'A Sewer' },
  { round: 3, t: 4, player: 'a2', agent: 'sova', ability: 'recon-bolt', slot: 'E', cx: 10, cy: 10, lx: 800, ly: 900, r50: 500, r80: 1100, method: 'borrowed', zone: 'A Long' },
  { round: 3, t: 30, player: 'a3', agent: 'omen', ability: 'dark-cover', slot: 'E', cx: 20, cy: 20, method: 'none', zone: 'A Site' },
  { round: 1, t: 5, player: 'a2', agent: 'sova', ability: 'recon-bolt', slot: 'E', cx: 1, cy: 1, method: 'none', zone: 'B Site' },
], [
  { round: 3, t: 40, killer: 'h1', victim: 'a5', weapon: 'vandal', kx: 0, ky: 0, vx: 50, vy: 50, killerTeam: 'them' },
  { round: 3, t: 12, killer: 'a1', victim: 'h2', weapon: 'phantom', killerTeam: 'us' },
  { round: 3, t: 61, killer: 'h3', victim: 'a1', weapon: 'operator', kx: 5, ky: 5, vx: 9, vy: 9, killerTeam: 'them' },
]);
// The home team's shard of the same game: its own casts and its own first contact.
const home = shard('H', 'O', [R(1, 1, false, { side: 'def' }), R(1, 2, true, { side: 'def', contact: { t: 7, x: 1, y: 2, zone: 'A Lobby' } })], [
  { round: 1, t: 2, player: 'h1', agent: 'cypher', ability: 'trapwire', slot: 'C', cx: 5, cy: 5, lx: 50, ly: 50, method: 'placed', zone: 'A Lobby' },
], []);
const ref = { team: 'O', map: 'haven' as const, key: '901:2', r: 2 };

test('the replay param names one round of one shard; at is the time it opens', () => {
  const v = formatReplay(ref);
  assert.equal(v, 'O.haven.901.2.2');
  assert.equal(parseReplay('52324.haven.2972883.1.7')?.key, '2972883:1');
  assert.deepEqual(parseReplay('52324.haven.2972883.1.7'), { team: '52324', map: 'haven', key: '2972883:1', r: 7 });
  assert.equal(parseReplay('52324.nowhere.1.1.7'), undefined);
  assert.equal(parseReplay('52324.haven.1.1.0'), undefined);
  assert.equal(parseReplay(undefined), undefined);
  assert.equal(parseAt('28.4'), 28.4);
  assert.equal(parseAt('-12'), -12);
  assert.equal(parseAt('x'), undefined);
  assert.equal(formatAt(28.44), '28.4');
  // closing goes back to the view under the replay: the same screen and params without replay and at
  assert.equal(viewUnder('#/counters?home=1&opp=2&replay=2.haven.9.1.5&at=28'), viewUnder('#/counters?home=1&opp=2'));
  assert.notEqual(viewUnder('#/counters?home=1&opp=2&replay=2.haven.9.1.5'), viewUnder('#/board?home=1&opp=2'));
});

test('one round: both teams\' casts, every kill, both first contacts, the plant, in time order', () => {
  const r = buildReplay(main, ref, home, 'Rival Red')!;
  assert.equal(r.teams[0].name, 'Rival Red');
  assert.deepEqual(r.teams.map((t) => [t.id, t.side, t.casts]), [['O', 'atk', true], ['H', 'def', true]]);
  assert.deepEqual(r.casts.map((c) => [c.t, c.team, c.player]), [[-12, 0, 'a1'], [2, 1, 'h1'], [4, 0, 'a2'], [30, 0, 'a3']]);
  const bolt = r.casts.find((c) => c.ability === 'recon-bolt')!;
  assert.equal(bolt.name, 'Recon Bolt');
  assert.deepEqual([bolt.lx, bolt.ly, bolt.r80, bolt.dashed], [800, 900, 1100, true], 'borrowed: halo and dashed');
  const wall = r.casts.find((c) => c.method === 'wall')!;
  assert.deepEqual([wall.lx, wall.ly, wall.r80, wall.dashed], [1000, 0, undefined, false], 'a wall has its far end, no halo');
  const smoke = r.casts.find((c) => c.method === 'none')!;
  assert.equal(smoke.lx, undefined, 'never a fake point');
  assert.deepEqual(r.kills.map((k) => [k.t, k.team, k.first]), [[12, 0, true], [40, 1, false], [61, 1, false]]);
  assert.equal(r.kills[0]!.kx, undefined, 'a kill without positions stays in the feed only');
  assert.deepEqual(r.contacts.map((c) => [c.t, c.team, c.zone]), [[7, 1, 'A Lobby'], [9, 0, 'A Long']]);
  assert.deepEqual([r.plant?.t, r.plant?.team, r.plant?.site], [52, 0, 'A']);
  assert.deepEqual(r.events.map((e) => e.kind), ['cast', 'cast', 'cast', 'contact', 'contact', 'kill', 'cast', 'kill', 'plant', 'kill']);
  assert.deepEqual([r.start, r.end], [-12, 64]);
  assert.equal(r.flagged, true);
});

test('the score strip: the map\'s rounds in order, the score before and after this one', () => {
  const r = buildReplay(main, ref, home)!;
  assert.deepEqual(r.rounds.map((x) => [x.r, x.winner]), [[1, 0], [2, 1], [3, 0]]);
  assert.deepEqual([r.before, r.after, r.winner, winWords(r.winType)], [[1, 0], [1, 1], 1, 'spike detonated']);
});

test('without the opponent\'s shard: its utility and contact are absent, and the replay says so', () => {
  const r = buildReplay(main, ref, undefined)!;
  assert.equal(r.teams[1].casts, false);
  assert.ok(r.casts.every((c) => c.team === 0));
  assert.deepEqual(r.contacts.map((c) => c.team), [0]);
  assert.equal(buildReplay(main, { ...ref, r: 9 }), undefined);
  assert.equal(buildReplay(main, { ...ref, key: '1:1' }), undefined);
  // a 1 Hz map draws every halo dashed
  const hz1 = buildReplay(shard('O', 'H', rounds, [{ round: 3, t: 4, player: 'a2', agent: 'sova', ability: 'shock-bolt', slot: 'Q', cx: 0, cy: 0, lx: 9, ly: 9, r80: 900, method: 'calibrated', zone: 'A Long' }], [], 1), ref)!;
  assert.equal(hz1.casts[0]!.dashed, true);
});

test('stepping from event to event, the last event at a time, players alive', () => {
  const r = buildReplay(main, ref, home)!;
  assert.equal(lastEventAt(r.events, -20), -1);
  assert.equal(r.events[lastEventAt(r.events, 12)]!.kind, 'kill');
  assert.equal(stepTime(r, 12, 1), 30);
  assert.equal(stepTime(r, 12, -1), 9);
  assert.equal(stepTime(r, -12, -1), r.start);
  assert.equal(stepTime(r, 61, 1), r.end);
  assert.deepEqual(aliveAt(r, 0), [5, 5]);
  assert.deepEqual(aliveAt(r, 45), [4, 4]);
  assert.deepEqual(aliveAt(r, 70), [3, 4]);
  // a self-kill or friendly fire counts for the victim's own team, not against the killer's opponent
  const selfKill = buildReplay(shard('O', 'H', rounds, [], [{ round: 3, t: 20, killer: 'a2', victim: 'a2', weapon: 'showstopper', killerTeam: 'us' }]), ref)!;
  assert.deepEqual(aliveAt(selfKill, 30), [4, 5]);
});
