import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, parseCsvRows } from '../lib/csv.ts';
import { loadMeta, type GameRow } from './meta.ts';
import { isRegularScore, unusableReason } from './usable.ts';
import { buildContractIndex, buildCorpus, circuitOf, inScope, meetingsOf, resolveFeatured, seriesWithFeeds } from './build-index.ts';
import { FIXTURE_DATA_DIR } from '../../tests/fixtures/lib/load.ts';
import { findForbiddenContent } from '../../src/shared/contract/validate.ts';

test('CSV: quotes, doubled quotes, commas and newlines in fields, CRLF, BOM', () => {
  assert.deepEqual(parseCsvRows('a,b\r\n"x,1","say ""hi""\nthere"\n'), [['a', 'b'], ['x,1', 'say "hi"\nthere']]);
  const { rows, bad } = parseCsv(String.fromCharCode(0xfeff) + 'k,v\n1,2\n3\n');
  assert.deepEqual(rows, [{ k: '1', v: '2' }]);
  assert.equal(bad, 1);
});

test('regular final scores: 13 with a 2-round margin, or overtime won by 2', () => {
  const cases: [number, number, boolean][] = [[13, 0, true], [13, 11, true], [13, 12, false], [14, 12, true], [15, 13, true], [15, 12, false], [12, 10, false], [8, 4, false]];
  for (const [a, b, ok] of cases) {
    assert.equal(isRegularScore(a, b), ok, `${a}-${b}`);
    assert.equal(isRegularScore(b, a), ok, `${b}-${a}`);
  }
});

test('usable-map rule reasons', () => {
  const base: GameRow = {
    seriesId: '1', gameId: 'g', gameNumber: 1, map: 'haven', patch: '12.00', startedAt: '2026-01-01T00:00:00Z', finished: true,
    winnerTeamId: 'a', team1: { id: 'a', name: 'A', side: 'attacker', score: 13 }, team2: { id: 'b', name: 'B', side: 'defender', score: 9 },
    session: 1, sessionValid: false,
  };
  assert.equal(unusableReason(base), null, 'flagged sessions stay usable');
  assert.equal(unusableReason({ ...base, finished: false }), 'not-finished');
  assert.equal(unusableReason({ ...base, team2: { ...base.team2, score: 12 } }), 'irregular-score');
  assert.equal(unusableReason({ ...base, winnerTeamId: 'b' }), 'winner-mismatch');
});

test('circuits and the hosted-demo scope', () => {
  assert.equal(circuitOf('Game Changers NA - Split 2 2026'), 'Game Changers NA');
  assert.equal(circuitOf('VALORANT Masters - Masters Toronto'), 'VALORANT Masters');
  assert.ok(inScope('cloud9', 'VCT Americas - Stage 2 2025'));
  assert.ok(inScope('cloud9', 'VALORANT Masters - Masters Toronto'));
  assert.ok(!inScope('cloud9', 'Game Changers EMEA - Split 2 2026'));
  assert.ok(inScope('all', 'Game Changers EMEA - Split 2 2026'));
});

test('fixture meta tables: usable maps, flagged sessions, rosters', () => {
  const meta = loadMeta(FIXTURE_DATA_DIR);
  assert.deepEqual(Object.values(meta.badRows), [0, 0, 0, 0, 0]);
  const corpus = buildCorpus(meta);
  assert.equal(corpus.usable.length, 4);
  assert.deepEqual(corpus.unusable.map((u) => u.reason).sort(), ['irregular-score', 'not-finished']);
  assert.equal(corpus.usable.filter((g) => !g.sessionValid).length, 1);
  assert.equal(corpus.rostersByGame.get('fxgame-9000003-2')!.filter((r) => r.teamId === '9103').length, 6);
});

test('contract index from the fixtures: lineups, eras, depth per map, no forbidden content', () => {
  const corpus = buildCorpus(loadMeta(FIXTURE_DATA_DIR));
  const index = buildContractIndex(corpus, { scope: 'all', builtAt: '2026-12-14T00:00:00Z', starterSha: 'fixture' });
  assert.deepEqual(index.teams.map((t) => t.name), ['FX Alpha', 'FX Bravo', 'FX Charlie']);
  const charlie = index.teams.find((t) => t.id === '9103')!;
  assert.equal(charlie.lineup.length, 6, 'latest map had a mid-map substitution');
  assert.deepEqual(charlie.maps, { lotus: { all: 1, era: 1, rounds: 24 }, split: { all: 1, era: 1, rounds: 26 }, ascent: { all: 1, era: 1, rounds: 17 } });
  assert.equal(charlie.circuit, 'Game Changers NA');
  assert.deepEqual(findForbiddenContent(index), []);
  const scoped = buildContractIndex(corpus, { scope: 'cloud9', builtAt: 'x', starterSha: 'x' });
  assert.deepEqual(scoped.teams.map((t) => t.id), ['9101', '9103']);
});

test('featured matchups resolve to a backtest key by home team, map and date (UTC day +-1)', () => {
  const corpus = buildCorpus(loadMeta(FIXTURE_DATA_DIR));
  assert.deepEqual(resolveFeatured(corpus.usable), []);
  const shifted = corpus.usable.map((g) => (g.seriesId === '9000003' && g.gameNumber === 1 ? { ...g, team1: { ...g.team1, id: '3429' }, map: 'split', startedAt: '2026-08-18T01:00:00Z' } : g));
  assert.deepEqual(resolveFeatured(shifted), [{ home: '3429', opp: '9103', map: 'split', backtest: '9000003:1' }]);
  const meetings = meetingsOf(shifted);
  assert.deepEqual(meetings, [{ home: '3429', opp: '9103', map: 'split', date: '2026-08-18T01:00:00Z', key: '9000003:1', result: [12, 14] }]);
});

test('series without a feed file are skipped and counted, not fatal (A-1)', () => {
  const meta = loadMeta(FIXTURE_DATA_DIR);
  const { series, skipped } = seriesWithFeeds(meta.series, 'all', (rel) => !rel.includes('9000004'));
  assert.deepEqual(series.map((s) => s.seriesId), ['9000001', '9000002', '9000003']);
  assert.deepEqual(skipped.map((s) => s.seriesId), ['9000004']);
  assert.equal(seriesWithFeeds(meta.series, 'cloud9', () => true).series.length, 1, 'only the Game Changers NA fixture series');
});
