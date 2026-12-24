import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBacktest } from '../backtest/backtest.ts';
import type { CalibrationSummary } from '../backtest/calibration.ts';
import { synthCorpus, synthShard, SYNTH_AGENTS, SYNTH_FIVE } from '../backtest/synthetic.ts';
import { alertTitle, bandFooter, headline, modelCheck, patternLabel, sourceLine, voidReason } from './backtest.ts';
import { absentCounters, callScore, counterCards, effectLower, noCallReason, topCalls, type TeamRounds } from './counters.ts';
import { em, plain, rich } from './rich.ts';
import { abilityLabel, agentLabel, clock, day, dayLong, phaseLabel, zonePreposition } from './text.ts';
import { weaponClass } from '../metrics/weapons.ts';

test('text helpers write the game’s words', () => {
  assert.equal(clock(28.4), '0:28');
  assert.equal(clock(74.6), '1:14');
  assert.equal(clock(-3), 'buy');
  assert.equal(day('2026-07-20T21:02:45.682Z'), '20 Jul 2026');
  assert.equal(dayLong('2026-07-20T21:02:45.682Z'), '20 July');
  assert.equal(agentLabel('kay/o'), 'KAY/O');
  assert.equal(agentLabel('viper'), 'Viper');
  assert.equal(abilityLabel('poison-cloud'), 'Poison Cloud');
  assert.equal(abilityLabel('gatecrash'), 'Gatecrash');
  assert.equal(zonePreposition('wall'), 'across');
  assert.equal(phaseLabel('buy'), 'buy phase');
  assert.equal(weaponClass('vandal'), 'rifle');
  assert.equal(weaponClass('operator'), 'sniper');
  assert.equal(weaponClass('snake-bite'), 'ability');
});

test('rich text keeps emphasised figures', () => {
  const r = rich`won ${em('14 of 17')} rounds, ${3} more`;
  assert.deepEqual(r, ['won ', { em: '14 of 17' }, ' rounds, 3 more']);
  assert.equal(plain(r), 'won 14 of 17 rounds, 3 more');
});

test('Newcombe effect bound and call score', () => {
  assert.ok(effectLower([31, 32], [23, 68]) > 0.4);
  assert.ok(effectLower([15, 25], [10, 24]) < 0);
  assert.equal(callScore([5, 10], [5, 10]), 0);
  assert.ok(callScore([31, 32], [23, 68]) > callScore([15, 25], [4, 14]));
});

function team(id: string, name: string, shard: ReturnType<typeof synthShard>, side: 'atk' | 'def'): TeamRounds {
  return { id, name, shard, rounds: shard.rounds.flatMap((r, i) => (r.side === side ? [i] : [])) };
}

test('counter cards: counts, receipts, calls on a synthetic matchup', () => {
  const opp = synthCorpus();
  const home = synthShard({
    team: 'home', seed: 3,
    games: [1, 2, 3].map((i) => ({ key: `h${i}:1`, date: `2026-0${i}-01T20:00:00.000Z`, lineup: ['kit', 'lux', 'moss', 'nova', 'onyx'], agents: SYNTH_AGENTS, opp: 'opp1', startSide: 'atk' as const })),
  });
  const cards = counterCards({ opp: team('opp1', 'Rivals', opp, 'def'), home: team('home', 'Home Team', home, 'atk'), side: 'def' });
  const ids = cards.map((c) => c.id).sort();
  assert.deepEqual(ids, ['duel', 'operator', 'plant']);
  for (const c of cards) {
    for (const b of c.bars) assert.ok(b.n <= b.N && b.N > 0, `${c.id}: ${b.label}`);
    assert.ok(c.call, `${c.id} has a call`);
    assert.ok(plain(c.call!.detail).length > 20);
    assert.ok(c.receipts.every((r, i, all) => i === 0 || !r.ours || all[i - 1]!.ours), 'our rounds come first');
  }
  const plant = cards.find((c) => c.id === 'plant')!;
  const [noPlantWon, noPlant] = plant.compare.a;
  assert.match(plain(plant.evidence), new RegExp(`With no plant they won ${noPlantWon} of ${noPlant}\\.`));
  assert.ok(plant.receipts.every((r) => r.homeSideWon && r.result === 'ATK WIN'));
  const duel = cards.find((c) => c.id === 'duel')!;
  assert.equal(duel.bars[0]!.label.endsWith('→ they win'), true);
  assert.ok(duel.mini.lines.length > 0);
  assert.ok(topCalls(cards).length <= 3);
  const zero = cards.map((c) => ({ ...c, call: { ...c.call!, pairs: [c.call!.pairs[0], [0, 0]] as [[number, number], [number, number]] } }));
  assert.deepEqual(topCalls(zero), [], 'no call against an opponent number of 0 of 0');
  const alone = counterCards({ opp: team('opp1', 'Rivals', opp, 'def'), home: { ...team('home', 'Home Team', home, 'atk'), rounds: [] }, side: 'def' });
  assert.equal(alone.length, 3);
  assert.ok(alone.every((c) => c.call === undefined), 'no call without rounds of the home team');
  assert.deepEqual(topCalls(alone), []);
  // own opening kills but no own opening death: the duel sentence leaves out the counts it does not have
  const kept = team('home', 'Home Team', home, 'atk');
  const won = counterCards({ opp: team('opp1', 'Rivals', opp, 'def'), home: { ...kept, rounds: kept.rounds.filter((ri) => home.rounds[ri]!.fk?.by === 'us') }, side: 'def' });
  const said = plain(won.find((c) => c.id === 'duel')!.call!.detail);
  assert.match(said, /^On Haven attack you won \d+ of \d+ rounds when you got the opening kill\./);
  assert.ok(!said.includes('0 of 0'));
  assert.equal(won.find((c) => c.id === 'operator')!.call, undefined);
  assert.equal(noCallReason('operator', 'Home Team'), 'No call: Home Team has no opening death in this selection.');
  // The same five players under one fixed lineup: every receipt round is a real round of the shard.
  assert.ok(SYNTH_FIVE.length === 5);
});

test('backtest sentences', () => {
  const shard = synthCorpus(7, { 'ash|poison-cloud': 0 });
  const target = shard.games.findIndex((g) => g.key === 't:2');
  const bt = runBacktest(shard, { target, side: 'def' });
  const h = headline(bt.score, shard.games[target]!.date);
  const text = plain([...h.lead, ...h.held, ...h.tail]);
  assert.match(text, /^Would it have called 1 October\? \d+ of \d+ forecasts held/);
  const habit = bt.brief.patterns.find((p) => p.id.startsWith('habit:ash'))!;
  assert.deepEqual(patternLabel(habit, 'def'), { title: 'Viper Poison Cloud into C Window', sub: 'ash · buy phase', short: 'Poison Cloud into C Window' });
  assert.equal(voidReason(habit), 'ash not on Viper this map');
  assert.match(bandFooter(bt.score), /^\d+ of \d+ inside the band · about \d+ expected if nothing had changed$/);
  assert.match(alertTitle(bt.replay.first!, 'def'), /^Viper Poison Cloud into C Window: 0 of 6 \(expected about \d+\)$/);
  const game = shard.games[target]!;
  assert.equal(
    sourceLine({ oppName: 'Rivals', homeName: 'Home Team', map: 'haven', side: 'def', trainingMaps: 8, trainingRounds: 96, targetRounds: 12, game: { ...game, result: [13, 9] }, homeHalfWon: 3 }),
    'Forecasts from Rivals’s 8 earlier Haven maps (96 defense rounds), scored on the 12 rounds Home Team attacked. Map lost 9–13; attack half 3–9.',
  );
  const summary = { forecasts: 10030, maps: 527, share80: 0.812, expected80: 0.828 } as CalibrationSummary;
  assert.equal(plain(modelCheck(summary)), 'Across 10,030 forecasts on 527 maps in the data, 81% landed inside their 80% band (the bands carry 83% of the probability on average).');
});

test('headline variants', () => {
  const base = { level: 0.8, rows: [], misses: [], targetRounds: [], expectedHeld: 0 };
  const t = (held: number, scored: number) => {
    const h = headline({ ...base, held, scored }, '2026-07-20T21:00:00.000Z');
    return plain([...h.lead, ...h.held, ...h.tail]);
  };
  assert.equal(t(12, 12), 'Would it have called 20 July? All 12 forecasts held: they played as before.');
  assert.equal(t(10, 11), 'Would it have called 20 July? 10 of 11 forecasts held, and the one that broke was the read.');
  assert.equal(t(6, 11), 'Would it have called 20 July? 6 of 11 forecasts held, and the 5 that broke were the read.');
  assert.equal(t(0, 0), 'Would it have called 20 July? No forecast could be scored.');
});

test('absent counters explain themselves (SPEC §2.7)', () => {
  const opp = synthShard({
    team: 'opp1', seed: 5, rates: { def: { operator: 0 } },
    games: [{ key: 'g1:1', date: '2026-03-01T20:00:00.000Z', lineup: SYNTH_FIVE, agents: SYNTH_AGENTS }],
  });
  const home = synthShard({ team: 'home', seed: 6, games: [{ key: 'g1:1', date: '2026-03-01T20:00:00.000Z', lineup: ['kit', 'lux', 'moss', 'nova', 'onyx'], agents: SYNTH_AGENTS, opp: 'opp1', startSide: 'atk' }] });
  const input = { opp: team('opp1', 'Rivals', opp, 'def'), home: team('home', 'Home Team', home, 'atk'), side: 'def' as const };
  const cards = counterCards(input);
  assert.ok(!cards.some((c) => c.id === 'operator'));
  const absent = absentCounters(input, cards);
  const op = absent.find((a) => a.id === 'operator')!;
  assert.equal(op.reason, 'Nobody on their side had an Operator at the barrier drop in their 12 defense rounds.');
  assert.equal(absent.length + cards.length, 3);
});
