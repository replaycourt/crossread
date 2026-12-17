// Tests of the frozen-brief hash: SHA-256 and canonical JSON (the statistics tests live in src/shared/stats/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { canonicalJson, sha256Hex } from './sha256.ts';

test('SHA-256 against FIPS vectors and node:crypto', () => {
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  for (const s of ['x'.repeat(55), 'y'.repeat(56), 'z'.repeat(1000), 'Jazzyk1ns · Killjoy Alarmbot · B Site · ½ ✓ 🎯']) {
    assert.equal(sha256Hex(s), createHash('sha256').update(s, 'utf8').digest('hex'));
  }
});

test('canonical JSON ignores key order and undefined members', () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 3, c: undefined }] }), canonicalJson({ a: [2, { d: 3 }], b: 1 }));
  assert.equal(canonicalJson({ b: 1, a: 2 }), '{"a":2,"b":1}');
});
