// League rate next to a habit: the baselines of all teams minus the team's own rounds must equal the baselines of the
// other teams alone, per group, side, outcome and habit key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Baselines, ShardGame, TeamMapShard } from '../contract/index.ts';
import { SYNTH_AGENTS, SYNTH_FIVE, SYNTH_HABITS, synthShard } from '../backtest/synthetic.ts';
import { addShard, compareToLeague, finishBaselines, groupKey, leagueOf, LEAGUE_MIN, patchMajor, ratioText } from './league.ts';

function team(id: string, seed: number, circuit: string, p: number, dates: string[]): TeamMapShard {
  const s = synthShard({
    team: id, seed,
    games: dates.map((date, i) => ({ key: `${id}${i}:1`, date, lineup: SYNTH_FIVE, agents: SYNTH_AGENTS })),
    habits: SYNTH_HABITS.map((h) => ({ ...h, p: Math.min(1, h.p * p) })),
  });
  s.games.forEach((g, i) => {
    g.circuit = circuit;
    g.patch = i === 0 ? '11.08' : '12.03';
  });
  return s;
}

const groupOf = (g: ShardGame) => groupKey(g.circuit ?? '?', g.patch);

function baselines(shards: TeamMapShard[]): Baselines {
  const b: Baselines = { map: 'haven', groups: {} };
  for (const s of shards) addShard(b, s, groupOf);
  return finishBaselines(b, 1);
}

const DATES = ['2026-01-10T20:00:00.000Z', '2026-02-10T20:00:00.000Z', '2026-03-10T20:00:00.000Z'];
const A = team('a1', 3, 'Game Changers NA', 1, DATES);
const B = team('b2', 5, 'Game Changers NA', 0.5, DATES);
const C = team('c3', 9, 'Game Changers NA', 0.2, DATES);
const D = team('d4', 11, 'VCT Americas', 1, DATES);

test('group key: circuit and patch major', () => {
  assert.equal(patchMajor('12.08'), '12');
  assert.equal(groupKey('Game Changers NA', '12.08'), 'Game Changers NA|12');
});

test('league of a team = the other teams of its groups, counted alone', () => {
  const all = baselines([A, B, C, D]);
  const others = baselines([B, C]);
  const groups = new Set(['Game Changers NA|12']);
  for (const side of ['atk', 'def'] as const) {
    const l = leagueOf(all, A, { side, groups, groupOf });
    const o = others.groups['Game Changers NA|12']![side];
    assert.equal(l.rounds, o.rounds, side);
    assert.deepEqual(l.firstKill, o.firstKill);
    assert.deepEqual(l.operator, o.operator);
    assert.deepEqual(l.planted, o.planted);
    assert.deepEqual(l.plantWins, o.plantWins);
    if (side === 'def') assert.deepEqual(l.noPlantWins, o.noPlantWins);
    else assert.deepEqual(l.plants, Object.fromEntries(Object.entries(o.plants!).filter(([, c]) => c[1] > 0)));
    assert.equal(l.teams, 2, 'b2 and c3; the VCT team is another circuit');
    assert.deepEqual(l.groups, ['Game Changers NA|12']);
  }
  const def = leagueOf(all, A, { side: 'def', groups, groupOf });
  for (const h of SYNTH_HABITS) {
    const phase = h.t < 0 ? 'buy' : '0-15';
    const want = others.groups['Game Changers NA|12']!.def.habits[`${h.agent}|${h.ability}|${h.zone}|${phase}`] ?? [0, 0];
    const got = def.habit(h.agent, h.ability, h.zone, phase);
    assert.equal(got[0], want[0], `${h.ability} n`);
    assert.equal(got[1], others.groups['Game Changers NA|12']!.def.agents![h.agent], `${h.ability} N = other teams' rounds on the agent`);
  }
  assert.deepEqual(def.habit('viper', 'toxic-screen', 'Nowhere', 'buy')[0], 0, 'a habit nobody else has: 0 of their rounds');
});

test('two patch groups add up; a group the baselines do not have is ignored', () => {
  const all = baselines([A, B, C]);
  const l = leagueOf(all, A, { side: 'def', groups: new Set(['Game Changers NA|11', 'Game Changers NA|12', 'Nowhere|1']), groupOf });
  const o = baselines([B, C]);
  const sum = (k: 'rounds') => o.groups['Game Changers NA|11']!.def[k] + o.groups['Game Changers NA|12']!.def[k];
  assert.equal(l.rounds, sum('rounds'));
  assert.deepEqual(l.groups, ['Game Changers NA|11', 'Game Changers NA|12']);
});

test('usable only with enough other teams and rounds', () => {
  const more = [...DATES, '2026-04-10T20:00:00.000Z', '2026-05-10T20:00:00.000Z'];
  const all = baselines([team('a1', 3, 'Game Changers NA', 1, more), team('b2', 5, 'Game Changers NA', 0.5, more)]);
  const l = leagueOf(all, A, { side: 'def', groups: new Set(['Game Changers NA|12']), groupOf });
  assert.equal(l.teams, 1);
  assert.ok(l.rounds >= LEAGUE_MIN.rounds);
  assert.equal(l.usable, false, 'one other team is not a league');
  const old: Baselines = JSON.parse(JSON.stringify(baselines([A, B, C])));
  for (const sides of Object.values(old.groups)) for (const s of Object.values(sides)) delete s.teams;
  const l2 = leagueOf(old, A, { side: 'def', groups: new Set(['Game Changers NA|12']), groupOf });
  assert.equal(l2.teams, undefined, 'baselines before 0.3.1 have no team list');
  assert.equal(l2.usable, true);
});

test('compare with the league: clear only when the 95 % intervals do not overlap', () => {
  const hi = compareToLeague([80, 88], [26, 389])!;
  assert.equal(hi.clear, 'above');
  assert.ok(Math.abs(hi.ratio! - (80 / 88) / (26 / 389)) < 1e-9);
  assert.equal(compareToLeague([63, 100], [258, 473])!.clear, 'level');
  assert.equal(compareToLeague([2, 50], [200, 400])!.clear, 'below');
  assert.equal(compareToLeague([3, 10], [0, 0]), undefined);
  assert.equal(compareToLeague([3, 10], [0, 50])!.ratio, undefined);
  assert.equal(ratioText(13.6), '14×');
  assert.equal(ratioText(2.24), '2.2×');
});
