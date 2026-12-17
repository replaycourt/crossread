// Real-data check (SPEC §10, local only): the hero backtest, Cloud9 GC vs FlyQuest Red, Haven, 20 Jul 2026, from the
// shards `npm run prep` wrote to public/data/ (git-ignored). Skipped without them. Asserts counts and invariants only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Index, TeamMapShard } from '../contract/index.ts';
import { runBacktest } from './backtest.ts';
import { historyFromShards } from './training.ts';

const DATA = fileURLToPath(new URL('../../../public/data/', import.meta.url));
const FQR = '52324';
const HERO = '2972883:1';
const skip = !existsSync(`${DATA}t/${FQR}/haven.json`) ? 'no public/data (run npm run prep)' : false;

test('hero backtest: 7 training maps, 88 defense rounds, 12 scored attack rounds of Cloud9 GC', { skip }, () => {
  const index = JSON.parse(readFileSync(`${DATA}index.json`, 'utf8')) as Index;
  const team = index.teams.find((t) => t.id === FQR)!;
  const shards = Object.keys(team.maps).map((m) => JSON.parse(readFileSync(`${DATA}t/${FQR}/${m}.json`, 'utf8')) as TeamMapShard);
  const haven = shards.find((s) => s.map === 'haven')!;
  const target = haven.games.findIndex((g) => g.key === HERO);
  const history = historyFromShards(shards);
  const a = runBacktest(haven, { target, side: 'def', history });
  const b = runBacktest(haven, { target, side: 'def', history });
  assert.equal(a.hash, b.hash, 'the frozen brief is deterministic');
  assert.equal(a.brief.training.maps.length, 7);
  assert.equal(a.brief.training.maps.filter((m) => m.flagged).length, 1);
  assert.equal(a.brief.training.rounds, 88);
  assert.equal(a.score.targetRounds.length, 12);
  assert.equal(a.score.scored, a.brief.patterns.length);
  assert.ok(a.brief.patterns.length >= 10 && a.brief.patterns.length <= 12);
  assert.equal(a.score.targetRounds.filter((ri) => !haven.rounds[ri]!.won).length, 3, 'Cloud9 GC attack half 3–9');
  const fk = a.score.rows.find((r) => r.pattern.kind === 'firstKill')!;
  assert.equal(fk.pattern.k, 53);
  assert.equal(fk.actual, 10, 'FlyQuest Red first kill in 10 of 12 attack rounds of Cloud9 GC');
  assert.ok(a.replay.first && a.replay.first.after >= 6);
});
