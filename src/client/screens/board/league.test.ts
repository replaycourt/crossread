// League notes on the Board: the right sample (other teams, same circuit and patch major), both n/N in the lines, a
// "clear" verdict only when the intervals do not overlap, and an explanation instead of a rate when the league is thin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Baselines, TeamMapShard } from '../../../shared/contract/index.ts';
import { addShard, finishBaselines, groupKey } from '../../../shared/metrics/league.ts';
import { SYNTH_AGENTS, SYNTH_FIVE, SYNTH_HABITS, synthShard } from '../../../shared/backtest/synthetic.ts';
import { counterNotes, labelled, leagueView, metricNote, ownHabit, setupKey, setupNote } from './league.ts';
import type { CastPoint, Scoped, Setup } from './model.ts';

const DATES = ['2026-03-01', '2026-04-01', '2026-05-01', '2026-06-01'].map((d) => `${d}T20:00:00.000Z`);

function team(id: string, seed: number, habitScale: number, circuit = 'Game Changers NA'): TeamMapShard {
  const s = synthShard({
    team: id, seed,
    games: DATES.map((date, i) => ({ key: `${id}${i}:1`, date, lineup: SYNTH_FIVE, agents: SYNTH_AGENTS })),
    habits: SYNTH_HABITS.map((h) => ({ ...h, p: h.p * habitScale })),
  });
  for (const g of s.games) {
    g.circuit = circuit;
    g.patch = '12.05';
  }
  return s;
}

function base(shards: TeamMapShard[]): Baselines {
  const b: Baselines = { map: 'haven', groups: {} };
  for (const s of shards) addShard(b, s, (g) => groupKey(g.circuit ?? '?', g.patch));
  return finishBaselines(b, 1);
}

const opp = team('opp', 3, 1);
const others = [team('o1', 5, 0.1), team('o2', 9, 0.1), team('o3', 11, 0.2)];
const vct = team('v1', 13, 1, 'VCT Americas');
const scope: Scoped = { shard: opp, side: 'def', rounds: opp.rounds.flatMap((r, i) => (r.side === 'def' ? [i] : [])) };

test('the league is the other teams of the same circuit and patch major', () => {
  const v = leagueView(base([opp, ...others, vct]), scope, 'Game Changers NA');
  assert.equal(v.why, undefined);
  assert.equal(v.league.teams, 3, 'the VCT team is not in the group');
  assert.equal(v.who, '3 other Game Changers NA teams · Haven defense · patch 12');
  const onlyOthers = base(others).groups['Game Changers NA|12']!.def;
  assert.deepEqual(v.league.firstKill, onlyOthers.firstKill);
});

test('a tile note: league rate with n/N, the comparison and who', () => {
  const v = leagueView(base([opp, ...others]), scope, 'Game Changers NA');
  const fk = v.league.firstKill;
  const note = metricNote(v, 'firstKill', [40, 48])!;
  assert.match(note.text, /^league \d+%$/);
  assert.equal(note.league, fk);
  assert.match(note.lines[0]!, new RegExp(`^League: other teams took the first kill in \\d+% of rounds · ${fk[0]} of ${fk[1]}$`));
  assert.equal(note.lines.at(-1), `Other teams: ${v.who}`);
  assert.equal(metricNote(undefined, 'firstKill', [1, 2]), undefined, 'no baselines in the build: nothing at all');
});

test('a thin league explains itself instead of a rate', () => {
  const v = leagueView(base([opp, others[0]!]), scope, 'Game Changers NA');
  assert.match(v.why!, /only 1 other team played Haven defense/);
  const note = metricNote(v, 'firstKill', [30, 48])!;
  assert.equal(note.text, 'no league rate');
  assert.equal(note.clear, 'none');
  assert.equal(labelled('first kill', note), note, 'no label on a missing rate');
});

function setupFor(player: string, ability: string): Setup {
  const casts: CastPoint[] = [];
  const c = opp.casts;
  for (let i = 0; i < c.round.length; i++) {
    if (c.player[i] !== player || c.ability[i] !== ability) continue;
    casts.push({ i, round: c.round[i]!, t: c.t[i]!, player, agent: c.agent[i]!, ability, method: 'placed', cx: 0, cy: 0, lx: 0, ly: 0, r80: undefined, hz1: false });
  }
  const rounds = [...new Set(casts.map((k) => k.round))];
  return {
    id: `${player}|${ability}`, player, agent: casts[0]!.agent, ability, name: ability, kind: undefined, method: 'placed', x: 0, y: 0,
    zone: c.zone[casts[0]!.i]!, casts, rounds, n: rounds.length, N: 48, maps: 4, level: 'ranked', lo: 0.5, tMed: casts[0]!.t, r80: undefined, dashed: false,
  };
}

test('a setup is compared on its M8 key with the same definition on both sides', () => {
  const all = [opp, ...others];
  const v = leagueView(base(all), scope, 'Game Changers NA');
  const s = setupFor('birch', 'alarmbot');
  assert.deepEqual(setupKey(s, opp), { zone: 'B Site', phase: 'buy' });
  const own = ownHabit(scope, 'birch', 'killjoy', 'alarmbot', 'B Site', 'buy');
  assert.equal(own[0], s.rounds.length);
  assert.equal(own[1], 48);
  const note = setupNote(v, s, scope)!;
  assert.equal(note.clear, 'above', '85 % against about 8 %');
  assert.match(note.lines[1]!, /^Same habit \(Alarmbot at B Site, buy phase\): birch \d+ of 48 rounds\. \d+(\.\d)?× the league rate; the 95% intervals do not overlap\.$/);
  const others3 = base(others).groups['Game Changers NA|12']!.def;
  assert.deepEqual(note.league, [others3.habits['killjoy|alarmbot|B Site|buy']![0], others3.agents!['killjoy']]);
});

test('counter cards: the rates each card states', () => {
  const v = leagueView(base([opp, ...others]), scope, 'Game Changers NA');
  assert.deepEqual(counterNotes(v, 'duel', scope).map((x) => x.label), ['first kill']);
  assert.deepEqual(counterNotes(v, 'plant', scope).map((x) => x.label), ['won with no plant', 'won after a plant']);
  assert.deepEqual(counterNotes(v, 'operator', scope).map((x) => x.label), ['Operator']);
  const fk = counterNotes(v, 'duel', scope)[0]!;
  assert.match(labelled(fk.label, fk.note).text, /^first kill \d+%$/);
  assert.deepEqual(counterNotes(undefined, 'duel', scope), []);
});
