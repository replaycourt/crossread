import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLOCK_MAX, CLOCK_MIN, DEFAULT_WINDOW, formatHash, formatWindow, paramsFromScope, parseHash, parseWindow, boardView, buyCaption, eraCaption, matchesReadyPdf, patchCaption, scopeFromParams } from './route.ts';

const D = { home: '3429', opp: '52324', map: 'haven', side: 'def' } as const;

test('parseHash reads screen and params; unknown screens fall back to the board', () => {
  assert.deepEqual(parseHash('#/counters?opp=1&map=split'), { screen: 'counters', params: { opp: '1', map: 'split' } });
  assert.equal(parseHash('').screen, 'board');
  assert.equal(parseHash('#/nope?x=1').screen, 'board');
  assert.equal(parseHash('#/method').screen, 'method');
});

test('formatHash writes core params first in a fixed order, then the rest alphabetically', () => {
  const h = formatHash({ screen: 'board', params: { layers: 'util', t: 'buy-15', opp: '9', home: '1', band: '80', map: 'haven' } });
  assert.equal(h, '#/board?home=1&opp=9&map=haven&t=buy-15&band=80&layers=util');
  assert.equal(formatHash({ screen: 'brief', params: {} }), '#/brief');
});

test('round-trip: parse(format(route)) is the route', () => {
  const r = { screen: 'backtest' as const, params: { home: '3429', opp: '52324', map: 'haven', side: 'def', target: '2972883:1' } };
  assert.deepEqual(parseHash(formatHash(r)), r);
});

test('clock window: buy and end keywords, numbers, bad input → default', () => {
  assert.deepEqual(parseWindow('buy-15'), { from: CLOCK_MIN, to: 15 });
  assert.deepEqual(parseWindow('0-15'), { from: 0, to: 15 });
  assert.deepEqual(parseWindow('15-end'), { from: 15, to: CLOCK_MAX });
  assert.deepEqual(parseWindow('-12-30'), { from: -12, to: 30 });
  assert.deepEqual(parseWindow('30-10'), DEFAULT_WINDOW);
  assert.deepEqual(parseWindow('x'), DEFAULT_WINDOW);
  assert.deepEqual(parseWindow(undefined), DEFAULT_WINDOW);
  assert.equal(formatWindow({ from: CLOCK_MIN, to: 15 }), 'buy-15');
  assert.equal(formatWindow({ from: 60, to: CLOCK_MAX }), '60-end');
  assert.equal(formatWindow({ from: 2.25, to: 17.25 }), '2.3-17.3');
});

test('scopeFromParams validates every field and falls back to the defaults', () => {
  const s = scopeFromParams({ map: 'nowhere', side: 'x', era: 'old', buy: 'all', patch: '12.02-12.11', opp: 'abc' }, D);
  assert.equal(s.map, 'haven');
  assert.equal(s.side, 'def');
  assert.equal(s.era, 'current');
  assert.equal(s.patch, '12.02-12.11');
  assert.equal(scopeFromParams({ patch: '12.08-' }, D).patch, '12.08-');
  assert.equal(scopeFromParams({ patch: '12.08' }, D).patch, 'all');
  assert.equal(s.opp, '52324');
  const t = scopeFromParams({ home: '79', opp: '96', map: 'lotus', side: 'atk', era: 'exact', buy: 'ecoforce', t: '0-30' }, D);
  assert.deepEqual(paramsFromScope(t), { home: '79', opp: '96', map: 'lotus', side: 'atk', era: 'exact', buy: 'ecoforce', patch: 'all', t: '0-30' });
});

test('the Board opens short unless the link asks for something only the full view has', () => {
  assert.equal(boardView({}), 'short');
  assert.equal(boardView({ pin: 'collision:collision' }), 'short');
  assert.equal(boardView({ view: 'full' }), 'full');
  for (const [k, v] of [['self', '1'], ['layers', 'util,op'], ['player', 'edith']]) assert.equal(boardView({ [k!]: v! }), 'full');
  assert.deepEqual([eraCaption('current'), eraCaption('all'), buyCaption('all'), buyCaption('full')], ['', ' · all rosters', '', ' · full buys only']);
  const plain = scopeFromParams({}, D);
  const featured = [{ home: D.home, opp: D.opp, map: 'haven' }, { home: D.home, opp: '9', map: 'split', side: 'atk' as const }];
  assert.equal(matchesReadyPdf(plain, featured), true, 'no side in the list = their defense');
  for (const d of [{ side: 'atk' }, { era: 'all' }, { buy: 'full' }, { patch: '12.08-' }, { opp: '7' }] as const) assert.equal(matchesReadyPdf({ ...plain, ...d }, featured), false);
  const attack = { ...plain, opp: '9', map: 'split' as const };
  assert.equal(matchesReadyPdf({ ...attack, side: 'atk' }, featured), true, 'a matchup featured on their attack');
  assert.equal(matchesReadyPdf({ ...attack, side: 'def' }, featured), false);
  assert.equal(patchCaption('all'), '');
  assert.equal(patchCaption('12.08-'), ' · since patch 12.08');
  assert.equal(patchCaption('12.02-12.05'), ' · patches 12.02–12.05');
});
