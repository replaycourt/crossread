import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Index } from '../../shared/contract/index.ts';
import { featuredHook, featuredItems, isCurrent, theirSideText } from './featured.ts';

type Lite = Pick<Index, 'featured' | 'meetings' | 'teams'>;

const team = (id: string, name: string) => ({ id, name, circuit: 'Game Changers NA', lineup: [], eraStart: '2026-01-01T00:00:00Z', maps: {} });

const INDEX: Lite = {
  teams: [team('3429', 'Cloud9 GC'), team('52324', 'FlyQuest Red'), team('79', 'Cloud9'), team('96', 'G2 Esports'), team('7', 'New Team')],
  featured: [
    { home: '3429', opp: '52324', map: 'haven', backtest: '2972883:1', side: 'def' },
    { home: '79', opp: '96', map: 'lotus', backtest: '2819704:2', side: 'def' },
    { home: '3429', opp: '7', map: 'split', side: 'atk' },
    { home: '3429', opp: '404', map: 'split' },
  ],
  meetings: [
    { home: '3429', opp: '52324', map: 'haven', date: '2026-07-20T21:02:45Z', key: '2972883:1', result: [9, 13] },
    { home: '79', opp: '96', map: 'lotus', date: '2025-08-17T22:14:55Z', key: '2819704:2', result: [9, 13] },
    { home: '79', opp: '96', map: 'lotus', date: '2025-01-20T00:25:55Z', key: '2748750:1', result: [6, 13] },
    // a later meeting on another map and a later one on the same map that is not the backtest target
    { home: '3429', opp: '52324', map: 'split', date: '2026-09-01T00:00:00Z', key: '9:1', result: [13, 4] },
  ],
};

test('hook: their side, the result of the backtest map from the home side, and the backtest', () => {
  assert.equal(featuredHook(INDEX, INDEX.featured[0]!), 'They defend · lost 9–13 on 20 Jul 2026 · frozen-brief backtest');
});

test('hook: the backtest target is the result shown, marked as a rematch after an earlier meeting on the map', () => {
  const idx = { meetings: [...INDEX.meetings, { home: '79', opp: '96', map: 'lotus' as const, date: '2025-09-01T00:00:00Z', key: '1:1', result: [13, 2] as [number, number] }] };
  assert.equal(featuredHook(idx, INDEX.featured[1]!), 'They defend · lost 9–13 on 17 Aug 2025 (rematch) · frozen-brief backtest');
});

test('hook: no meeting and no backtest says first meeting; side defaults to defense; a single meeting is no rematch', () => {
  assert.ok(!/rematch/.test(featuredHook(INDEX, INDEX.featured[0]!)));
  assert.equal(featuredHook(INDEX, INDEX.featured[2]!), 'They attack · first meeting on Split');
  assert.equal(featuredHook({ meetings: [] }, { home: '1', opp: '2', map: 'bind' }), 'They defend · first meeting on Bind');
});

test('items: teams outside the index are skipped; names, map label and ids are filled', () => {
  const items = featuredItems(INDEX);
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((i) => i.id), ['3429-52324-haven', '79-96-lotus', '3429-7-split']);
  assert.equal(items[0]!.oppName, 'FlyQuest Red');
  assert.equal(items[0]!.mapLabel, 'Haven');
  assert.equal(items[0]!.backtest, '2972883:1');
  assert.equal(items[2]!.backtest, undefined);
  assert.ok(items.every((i) => !/NaN|undefined|null/.test(i.hook)));
});

test('current: home, opponent, map and side all match', () => {
  const [hero] = featuredItems(INDEX);
  assert.ok(isCurrent(hero!, { home: '3429', opp: '52324', map: 'haven', side: 'def' }));
  assert.ok(!isCurrent(hero!, { home: '3429', opp: '52324', map: 'haven', side: 'atk' }));
  assert.equal(theirSideText('atk'), 'They attack');
});
