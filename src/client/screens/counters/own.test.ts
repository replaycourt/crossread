import { test } from 'node:test';
import assert from 'node:assert/strict';
import { castIndex, countPattern, type Pattern } from '../../../shared/backtest/patterns.ts';
import { synthCorpus } from '../../../shared/backtest/synthetic.ts';
import { habitRounds, recordSentence } from './own.ts';

const shard = synthCorpus();
const habit: Pattern = {
  id: 'habit:ash|viper|poison-cloud|C Window|buy', kind: 'habit', player: 'ash', agent: 'viper', ability: 'poison-cloud', zone: 'C Window', phase: 'buy',
  k: 0, n: 0, maps: 0,
};

test('the rounds a habit repeated in: the same count as the brief\'s, newest first, with the cast time', () => {
  const def = shard.rounds.flatMap((r, i) => (r.side === 'def' ? [i] : []));
  const { rows, applicable, casts } = habitRounds(habit, shard, def);
  const { k, n } = countPattern(habit, shard, def, castIndex(shard));
  assert.equal(rows.length, k);
  assert.equal(applicable, n);
  assert.ok(rows.length > 10);
  assert.ok(rows.every((r) => r.t === -10), 'the synthetic habit is cast 10 s before the barriers drop');
  assert.ok(casts.length >= rows.length);
  const dates = rows.map((r) => r.date);
  assert.deepEqual(dates, [...dates].sort().reverse(), 'newest first');
  assert.deepEqual(habitRounds(habit, shard, shard.rounds.flatMap((r, i) => (r.side === 'atk' ? [i] : []))).rows, [], 'cast on defence only');
});

test('the record in words', () => {
  assert.equal(recordSentence({ forecasts: 0, held: 0, marks: [] }, 'Haven'), 'No earlier Haven map of yours had a brief that forecast it yet.');
  assert.equal(recordSentence({ forecasts: 1, held: 1, marks: [] }, 'Haven'), 'The brief frozen before your last Haven map called it.');
  assert.equal(recordSentence({ forecasts: 4, held: 4, marks: [] }, 'Haven'), 'Briefs frozen before each of your last 4 Haven maps called it every time.');
  assert.equal(recordSentence({ forecasts: 4, held: 3, marks: [] }, 'Haven'), 'Briefs frozen before your Haven maps called it on 3 of 4.');
});
