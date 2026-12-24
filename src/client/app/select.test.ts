import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { IndexTeam, ShardRound, TeamMapShard } from '../../shared/contract/index.ts';
import { agentName, castsInScope, selectTeam } from './select.ts';

// Synthetic team (made-up names): two maps with an old lineup, three with the current five.
const OLD = ['ash', 'birch', 'cedar', 'dune', 'elm'];
const NOW = ['ash', 'birch', 'fern', 'gale', 'heath'];

const team: IndexTeam = {
  id: '900', name: 'Test Red', circuit: 'Game Changers NA', eraStart: '2026-02-01T00:00:00Z',
  lineup: NOW.map((name, i) => ({ id: String(i), name })), maps: { haven: { all: 5, era: 3, rounds: 50 } },
};

function game(date: string, lineup: string[], opp: string, patch: string) {
  return { key: `1:${date.slice(5, 7)}`, date, opp, oppName: `Opp ${opp}`, patch, lineup, agents: ['viper', 'sova', 'kay/o', 'killjoy', 'neon'],
    result: [13, 9] as [number, number], startSide: 'def' as const, flagged: false, supplementHz: 5 as const };
}

const games = [
  game('2025-10-01T00:00:00Z', OLD, '1', '11.08'),
  game('2025-11-01T00:00:00Z', OLD, '2', '11.10'),
  game('2026-03-01T00:00:00Z', NOW, '3', '12.04'),
  game('2026-04-01T00:00:00Z', [...NOW.slice(0, 4), 'cedar'], '3429', '12.06'), // one substitute: still in era
  game('2026-05-01T00:00:00Z', NOW, '4', '12.08'),
];

const rounds: ShardRound[] = [];
games.forEach((_, g) => {
  for (let r = 1; r <= 10; r++) {
    rounds.push({ g, r, side: r <= 5 ? 'def' : 'atk', won: r % 2 === 0, winType: 'elim', buy: r === 1 || r === 6 ? 'pistol' : r === 2 ? 'eco' : 'full', oppBuy: 'full', opHolders: [] });
  }
});

const shard: TeamMapShard = {
  team: '900', map: 'haven', games, rounds,
  casts: {
    round: [0, 20, 21, 40], t: [-5, 3, 20, 2], player: ['ash', 'ash', 'fern', 'gale'], agent: ['viper', 'viper', 'kay/o', 'killjoy'],
    ability: ['toxic-screen', 'toxic-screen', 'zeropoint', 'alarmbot'], slot: ['E', 'E', 'E', 'Q'], cx: [0, 0, 0, 0], cy: [0, 0, 0, 0],
    cz: [null, null, null, null], heading: [null, null, null, null], pitch: [null, null, null, null], lx: [null, null, null, null],
    ly: [null, null, null, null], r50: [null, null, null, null], r80: [null, null, null, null], method: ['wall', 'wall', 'none', 'placed'],
    zone: ['A Long', 'A Long', 'Mid Doors', 'B Site'],
  },
  kills: { round: [], t: [], killer: [], victim: [], weapon: [], kx: [], ky: [], vx: [], vy: [], killerTeam: [] },
};

test('current era keeps maps with ≥ 4 of the index lineup, names the excluded ones', () => {
  const s = selectTeam(team, shard, { side: 'def', era: 'current', buy: 'all', patch: 'all', vsTeam: '3429' });
  assert.deepEqual(s.games, [2, 3, 4]);
  assert.deepEqual(s.era.excluded, [0, 1]);
  assert.deepEqual(s.era.latestExcludedDiff, { different: 3, of: 5, date: '2025-11-01T00:00:00Z' });
  assert.equal(s.rounds.length, 15);
  assert.equal(s.maps, 3);
  assert.equal(s.opponents, 3);
  assert.equal(s.patches, '12.04–12.08');
  assert.deepEqual(s.meetings, [3]);
  assert.deepEqual(s.buyCounts, { all: 15, full: 9, ecoforce: 3, pistol: 3 });
});

test('exact five drops the substitute map; all maps keeps everything', () => {
  assert.deepEqual(selectTeam(team, shard, { side: 'def', era: 'exact', buy: 'all', patch: 'all' }).games, [2, 4]);
  assert.equal(selectTeam(team, shard, { side: 'def', era: 'all', buy: 'all', patch: 'all' }).games.length, 5);
});

test('buy, patch and side filters cut the rounds; casts follow the round mask and the clock window', () => {
  const s = selectTeam(team, shard, { side: 'def', era: 'current', buy: 'full', patch: '12.04-12.06', vsTeam: '3429' });
  assert.equal(s.rounds.length, 6);
  assert.ok(s.rounds.every((i) => shard.rounds[i]!.buy === 'full' && shard.rounds[i]!.side === 'def'));
  const all = selectTeam(team, shard, { side: 'def', era: 'current', buy: 'all', patch: 'all' });
  assert.deepEqual(castsInScope(all), [1, 2, 3]);
  assert.deepEqual(castsInScope(all, { from: -30, to: 15 }), [1, 3]);
  assert.equal(selectTeam(team, shard, { side: 'atk', era: 'current', buy: 'all', patch: 'all' }).rounds.length, 15);
});

test('lineup carries colours in index order and the agent of the latest in-scope map', () => {
  const s = selectTeam(team, shard, { side: 'def', era: 'current', buy: 'all', patch: 'all' });
  assert.deepEqual(s.lineup.map((p) => p.name), NOW);
  assert.equal(s.lineup[0]!.agent, 'Viper');
  assert.equal(s.lineup[2]!.agent, 'KAY/O');
  assert.equal(s.colorOf('ash'), '#d95926');
  assert.equal(s.colorOf('cedar'), '#7d8a99');
  assert.equal(agentName('kay/o'), 'KAY/O');
});

test('a cut-off (backtest) uses the lineup of the latest map before it', () => {
  const s = selectTeam(team, shard, { side: 'def', era: 'current', buy: 'all', patch: 'all', before: '2026-01-01T00:00:00Z' });
  assert.deepEqual(s.games, [0, 1]);
  assert.deepEqual(s.era.lineup, OLD);
});

test('since a patch: open range, and the menu counts ignore the filter itself', () => {
  const s = selectTeam(team, shard, { side: 'def', era: 'current', buy: 'full', patch: '12.06-' });
  assert.deepEqual(s.games, [3, 4]);
  assert.equal(s.patches, '12.06–12.08');
  assert.deepEqual(s.sincePatch, [{ patch: '12.04', rounds: 15 }, { patch: '12.06', rounds: 10 }, { patch: '12.08', rounds: 5 }]);
});
