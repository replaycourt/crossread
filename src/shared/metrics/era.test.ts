import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rosterEra, type EraMap } from './era.ts';

const map = (key: string, date: string, players: string[]): EraMap => ({ key, date, players });
// Old five (a b c d e) -> one substitute (f for e) -> new core (f g h i j), with a returning old player.
const maps: EraMap[] = [
  map('m1', '2025-03-01', ['a', 'b', 'c', 'd', 'e']),
  map('m2', '2025-04-01', ['a', 'b', 'c', 'd', 'f']),
  map('m3', '2026-02-21', ['f', 'g', 'h', 'i', 'j']),
  map('m4', '2026-03-01', ['f', 'g', 'h', 'i', 'a']),
  map('m5', '2026-05-14', ['f', 'g', 'h', 'i', 'j', 'a']), // mid-map substitution: 6 active players
  map('m6', '2026-07-20', ['f', 'g', 'h', 'i', 'j']),
];

test('current era: at least 4 of the latest lineup, one substitute allowed', () => {
  const era = rosterEra(maps);
  assert.deepEqual(era.lineup, ['f', 'g', 'h', 'i', 'j']);
  assert.deepEqual(era.inEra, ['m3', 'm4', 'm5', 'm6']);
  assert.deepEqual(era.excluded, ['m1', 'm2']);
  assert.equal(era.eraStart, '2026-02-21');
});

test('exact five drops substitutes and six-player maps', () => {
  const era = rosterEra(maps, 'exact');
  assert.deepEqual(era.inEra, ['m3', 'm6']);
  assert.equal(era.eraStart, '2026-07-20');
});

test('reference time: lineup of the latest map strictly before it', () => {
  const era = rosterEra(maps, 'current', '2026-02-21');
  assert.deepEqual(era.lineup, ['a', 'b', 'c', 'd', 'f']);
  assert.deepEqual(era.inEra, ['m1', 'm2']);
  assert.equal(era.eraStart, '2025-03-01');
});

test('an old map that matches again after a break is in era, but era start stays at the unbroken run', () => {
  const back: EraMap[] = [
    map('x1', '2025-01-01', ['a', 'b', 'c', 'd', 'e']),
    map('x2', '2025-06-01', ['v', 'w', 'x', 'y', 'z']),
    map('x3', '2026-01-01', ['a', 'b', 'c', 'd', 'q']),
  ];
  const era = rosterEra(back);
  assert.deepEqual(era.inEra, ['x1', 'x3']);
  assert.equal(era.eraStart, '2026-01-01');
});

test('all mode and empty input', () => {
  assert.equal(rosterEra(maps, 'all').inEra.length, 6);
  assert.deepEqual(rosterEra([]), { lineup: [], inEra: [], excluded: [], eraStart: undefined });
});
