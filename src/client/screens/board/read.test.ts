import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentName, buildCalls, operatorCounts, rankedPair, readView, setupLine, type Rich } from './read.ts';
import type { Collision, ReadCounts, Scoped, Setup } from './model.ts';
import type { ShardRound, TeamMapShard } from '../../../shared/contract/index.ts';

const text = (r: Rich) => r.map((x) => (typeof x === 'string' ? x : x.em)).join('');

// The FlyQuest Red haven defence numbers of the concept mockup (SPEC §2.2), as counts.
const DEF: ReadCounts = {
  side: 'def', rounds: 100, firstKills: 63, noPlant: 32, noPlantWon: 31, planted: 68, plantedWon: 23,
  bySite: { A: [7, 25], B: [6, 13], C: [9, 29] },
};

test('the Read headline and tiles are filled from the counts', () => {
  const v = readView(DEF, { date: '2026-07-20T21:02:45Z', score: [9, 13], rounds: 12, firstKills: 10, noPlant: 6 }, 'Cloud9 GC');
  assert.equal(text(v.headline), 'They live on the opening pick: 31 of 32 rounds won without a plant, only 23 of 68 once the spike is down.');
  assert.deepEqual(v.tiles.map((t) => [t.n, t.N, t.label]), [[63, 100, 'first kills on defense'], [31, 32, 'rounds won with no plant'], [23, 68, 'rounds won after a plant']]);
  assert.equal(v.tiles[2]!.sub, 'A 7/25 · B 6/13 · C 9/29');
  assert.equal(v.meeting, 'vs Cloud9 GC, 20 Jul: they took the first kill in 10 of 12 rounds; 6 rounds ended with no plant. Map lost 9–13.');
});

test('other headlines when the no-plant pattern does not hold', () => {
  const fk = readView({ ...DEF, noPlantWon: 20 }, undefined, 'Cloud9 GC');
  assert.equal(text(fk.headline), 'They take the first duel: 63 of 100 defense rounds start with their kill.');
  assert.equal(fk.meeting, undefined);
  const atk = readView({ ...DEF, side: 'atk', firstKills: 40 }, undefined, 'Cloud9 GC');
  assert.equal(text(atk.headline), 'They play for the plant: 68 of 100 attack rounds plant, and 23 of 68 of those are won.');
  assert.equal(atk.tiles[1]!.label, 'rounds with a plant');
});

test('agent names come from the catalogue', () => {
  assert.equal(agentName('sova'), 'Sova');
  assert.equal(agentName('kayo'), 'KAY/O');
});

// A tiny opponent scope for the Operator call: rounds 0–3, edith holds the Operator in 0–2.
const R = (r: number, over: Partial<ShardRound> = {}): ShardRound => ({ g: 0, r, side: 'def', won: true, winType: 'elim', buy: 'full', oppBuy: 'full', opHolders: [], ...over });
const OPP: TeamMapShard = {
  team: 'O', map: 'haven',
  games: [{ key: '1:1', date: '2026-01-01T00:00:00Z', opp: 'H', oppName: 'Home', patch: '12.0', lineup: ['edith'], agents: ['chamber'], result: [13, 5], startSide: 'def', flagged: false, supplementHz: 5 }],
  rounds: [
    R(1, { opHolders: ['edith'], fk: { t: 9, by: 'us', killer: 'edith', victim: 'v', weapon: 'operator' } }),
    R(2, { opHolders: ['edith'] }),
    R(3, { opHolders: ['edith'] }),
    R(4),
  ],
  casts: { round: [], t: [], player: [], agent: [], ability: [], slot: [], cx: [], cy: [], cz: [], heading: [], pitch: [], lx: [], ly: [], r50: [], r80: [], method: [], zone: [] },
  kills: {
    round: [0, 1, 2, 3], t: [20, 25, 30, 40], killer: ['a', 'b', 'c', 'd'], victim: ['edith', 'edith', 'edith', 'x'],
    weapon: ['vandal', 'phantom', 'sheriff', 'vandal'], kx: [0, 0, 0, 0], ky: [0, 0, 0, 0], vx: [0, 0, 0, 0], vy: [0, 0, 0, 0],
    killerTeam: ['them', 'them', 'them', 'them'],
  },
};
const OPP_SCOPE: Scoped = { shard: OPP, side: 'def', rounds: [0, 1, 2, 3] };

test('Operator counts: rounds with a holder, opening kills, how the holder died', () => {
  assert.deepEqual(operatorCounts(OPP_SCOPE), { rounds: 3, N: 4, holder: 'edith', openingKills: 1, deaths: 3, rifleDeaths: 2 });
});

test('calls name both counts and stay at timing / plant / trade level', () => {
  const collision: Collision = {
    region: 'A', ourShare: [28, 43], theirShare: [25, 63], zones: ['A Lobby', 'A Site'], ourMed: 10.15, theirMed: 21, gap: 10.85,
    cx: 0, cy: 0, rx: 1, ry: 1,
  };
  const bolt = { id: 'evv|recon-bolt', player: 'evv', agent: 'sova', ability: 'recon-bolt', name: 'Recon Bolt', n: 52, N: 100, tMed: 1.4, zone: 'A Long' } as Setup;
  const alarm = { id: 'kj|alarmbot', player: 'kj', agent: 'killjoy', ability: 'alarmbot', name: 'Alarmbot', n: 75, N: 88, tMed: -18, zone: 'B Site' } as Setup;
  const home: Scoped = { shard: OPP, side: 'atk', rounds: [] };
  const homeRead: ReadCounts = { ...DEF, side: 'atk', bySite: { A: [13, 16], B: [1, 2], C: [4, 9] } };
  const contacts = [...Array.from({ length: 28 }, () => ({ region: 'A', t: 10 })), ...Array.from({ length: 20 }, () => ({ region: 'B', t: 14 }))];
  const regionOf = (s: Setup) => s.zone[0];
  const calls = buildCalls({ home, opp: OPP_SCOPE, collision, collisionSetup: bolt, setups: [bolt, alarm], homeRead, oppRead: DEF, contacts, regionOf });
  assert.equal(calls.length, 3);
  assert.equal(calls[0]!.title, "Don't take A contact at 0:10");
  assert.equal(calls[0]!.detail, 'Your first contact is at A in 28 of 43 attack rounds (median 0:10). Their Sova Recon Bolt is up at 0:01 in 52 of 100 rounds.');
  assert.deepEqual([calls[0]!.a, calls[0]!.b], [[28, 43], [52, 100]]);
  assert.equal(calls[1]!.title, 'Play for the A plant');
  assert.equal(calls[1]!.detail, 'You won 13 of 16 rounds after planting A. Their A falls in 18 of 25 post-plants.');
  // the Operator scope has 4 rounds: never ranked, so the buy-phase setup call takes the third place
  assert.ok(!calls.some((c) => c.title.includes('Operator')));
  assert.equal(calls[2]!.title, "Clear kj's Alarmbot before you hit B");
  assert.deepEqual([calls[2]!.a, calls[2]!.b], [[20, 48], [75, 88]]);
});

test('defending: the site call is about stopping the plant, and only ranked pairs make a call', () => {
  const home: Scoped = { shard: OPP, side: 'def', rounds: [] };
  const oppAtk: ReadCounts = { ...DEF, side: 'atk', bySite: { A: [16, 20], B: [1, 4], C: [5, 12] } };
  const homeDef: ReadCounts = { ...DEF, side: 'def', bySite: { A: [1, 12], B: [2, 4], C: [6, 10] } };
  const calls = buildCalls({ home, opp: { ...OPP_SCOPE, side: 'atk' }, collision: undefined, collisionSetup: undefined, setups: [], homeRead: homeDef, oppRead: oppAtk, contacts: [], regionOf: () => undefined });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.title, 'Stop the A plant before it lands');
  assert.equal(calls[0]!.detail, 'They win 16 of 20 rounds after planting A; your retakes of A failed in 11 of 12.');
  assert.ok(rankedPair([16, 20], [11, 12]));
  assert.ok(!rankedPair([12, 157], [6, 8]), 'an Operator in 12 of 157 rounds is not a call');
});

test('setup chip line', () => {
  const s = { n: 80, N: 88, tMed: -16.7, method: 'wall' } as Setup;
  assert.equal(setupLine(s), '80/88 rounds · buy phase · wall line');
  assert.equal(setupLine({ ...s, tMed: 1.4, method: 'borrowed' } as Setup), '80/88 rounds · 0:01 · est. landing');
});
