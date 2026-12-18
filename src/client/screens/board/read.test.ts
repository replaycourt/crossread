import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentName, readView, setupLine, type Rich } from './read.ts';
import type { ReadCounts, Setup } from './model.ts';
import { SELF_VIEW } from './self.ts';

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

test('Scout yourself: the same templates in the second person, the map result from your side', () => {
  const v = readView(DEF, { date: '2026-07-20T21:02:45Z', score: [13, 9], rounds: 12, firstKills: 2, noPlant: 3 }, 'Rival Red', SELF_VIEW);
  assert.equal(text(v.headline), 'You live on the opening pick: 31 of 32 rounds won without a plant, only 23 of 68 once the spike is down.');
  // lastMeeting's score is [other team, scouted team]: the rival won 13–9, so you lost 9–13
  assert.equal(v.meeting, 'vs Rival Red, 20 Jul: you took the first kill in 2 of 12 rounds; 3 rounds ended with no plant. Map lost 9–13.');
  assert.equal(text(readView({ ...DEF, noPlantWon: 20 }, undefined, 'Rival Red', SELF_VIEW).headline), 'You take the first duel: 63 of 100 defense rounds start with your kill.');
  assert.equal(text(readView({ ...DEF, side: 'atk', firstKills: 40 }, undefined, 'Rival Red', SELF_VIEW).headline), 'You play for the plant: 68 of 100 attack rounds plant, and 23 of 68 of those are won.');
});

test('setup chip line', () => {
  const s = { n: 80, N: 88, tMed: -16.7, method: 'wall' } as Setup;
  assert.equal(setupLine(s), '80/88 rounds · buy phase · wall line');
  assert.equal(setupLine({ ...s, tMed: 1.4, method: 'borrowed' } as Setup), '80/88 rounds · 0:01 · est. landing');
});
