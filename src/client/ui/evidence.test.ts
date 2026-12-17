import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evidenceLevel, overlaps } from './evidence.ts';

test('SPEC §5.1: ranked needs N ≥ 10 from ≥ 2 maps and a Wilson lower bound ≥ 20 %', () => {
  assert.equal(evidenceLevel({ n: 63, N: 100, maps: 8 }), 'ranked');
  assert.equal(evidenceLevel({ n: 9, N: 9, maps: 3 }), 'thin');        // N < 10
  assert.equal(evidenceLevel({ n: 20, N: 30, maps: 1 }), 'thin');      // one map
  assert.equal(evidenceLevel({ n: 3, N: 40, maps: 5 }), 'thin');       // lower bound < 20 %
  assert.equal(evidenceLevel({ n: 2, N: 40, maps: 5 }), 'hidden');     // n < 3
  assert.equal(evidenceLevel({ n: 10, N: 12, lo: 0.1 }), 'thin');      // caller's interval wins
});

test('overlapping intervals are a lead, not proof', () => {
  assert.equal(overlaps([0.4, 0.7], [0.65, 0.9]), true);
  assert.equal(overlaps([0.1, 0.3], [0.35, 0.6]), false);
});
