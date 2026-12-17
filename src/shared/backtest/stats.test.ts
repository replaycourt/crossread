import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  betaBinomialPmf, binomialPmf, centralBand, jeffreys, lnGamma, pitCoverage, pitInterval, predictive, tailProbability,
} from './betabinom.ts';
import { anova, icc, newMapBeta, pooledIcc } from './dispersion.ts';
import { canonicalJson, sha256Hex } from './sha256.ts';
import { evidence, overlaps, wilson } from './wilson.ts';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('lnGamma matches factorials and Γ(½) = √π', () => {
  close(lnGamma(1), 0);
  close(lnGamma(5), Math.log(24));
  close(lnGamma(11), Math.log(3628800));
  close(lnGamma(0.5), Math.log(Math.sqrt(Math.PI)));
});

test('Beta-Binomial: uniform case, exact small case, moments', () => {
  for (const p of betaBinomialPmf(10, 1, 1)) close(p, 1 / 11, 1e-12);
  // BB(5, 2, 3): pmf(0) = B(2, 8)/B(2, 3) = (1/72)/(1/12) = 1/6.
  const pmf = betaBinomialPmf(5, 2, 3);
  close(pmf[0]!, 1 / 6, 1e-12);
  close(pmf.reduce((s, p) => s + p, 0), 1, 1e-12);
  const N = 12, a = 54.5, b = 22.5;
  const q = betaBinomialPmf(N, a, b);
  const mean = q.reduce((s, p, x) => s + p * x, 0);
  const variance = q.reduce((s, p, x) => s + p * (x - mean) ** 2, 0);
  close(mean, (N * a) / (a + b), 1e-9);
  close(variance, (N * a * b * (a + b + N)) / ((a + b) ** 2 * (a + b + 1)), 1e-9);
});

test('Jeffreys predictive: expected = N·(k + ½)/(n + 1)', () => {
  const { a, b } = jeffreys(53, 88);
  close(predictive(12, a, b).expected, (12 * 53.5) / 89);
});

test('bands: nearest rule holds the median, cover rule holds at least the level', () => {
  for (const [k, n, N] of [[0, 40, 12], [40, 40, 12], [33, 88, 12], [71, 76, 12], [5, 60, 3]] as const) {
    const { a, b } = jeffreys(k, n);
    const pred = predictive(N, a, b);
    const median = pred.cdf.findIndex((F) => F >= 0.5);
    const near = centralBand(pred, 0.8);
    assert.ok(near.lo <= median && median <= near.hi);
    const cover = centralBand(pred, 0.8, 'cover');
    assert.ok(cover.mass >= 0.8 - 1e-12);
    assert.ok(cover.lo <= near.lo && near.hi <= cover.hi);
  }
});

test('tail probability: on the side of the observation', () => {
  const pred = predictive(12, ...(Object.values(jeffreys(54, 76)) as [number, number]));
  close(tailProbability(pred, 0), pred.cdf[0]!);
  close(tailProbability(pred, 12), pred.pmf[12]!);
});

test('PIT coverage averages exactly to the level under the forecast itself', () => {
  for (const [N, a, b] of [[12, 3.5, 9.5], [6, 0.5, 40.5], [24, 20, 20]] as const) {
    const pred = predictive(N, a, b);
    for (const level of [0.5, 0.8, 0.9]) {
      const mean = pred.pmf.reduce((s, p, x) => s + p * pitCoverage(pitInterval(pred, x), level), 0);
      close(mean, level, 1e-9);
    }
  }
});

test('binomial pmf sums to one', () => {
  close(binomialPmf(12, 0.37).reduce((s, p) => s + p, 0), 1, 1e-12);
});

test('dispersion: equal maps give ρ = 0, split maps a large ρ, ρ = 0 is the Jeffreys posterior', () => {
  assert.equal(icc([[6, 12], [6, 12], [6, 12], [6, 12]]), 0);
  assert.ok(icc([[12, 12], [0, 12], [12, 12], [0, 12]]) > 0.4);
  assert.equal(anova([[3, 12]]), undefined);
  assert.ok(pooledIcc([[[12, 12], [0, 12]], [[6, 12], [6, 12]]]) > 0);
  assert.deepEqual(newMapBeta(53, 88, 0), { a: 53.5, b: 35.5 });
  const wide = newMapBeta(53, 88, 0.2);
  close(wide.a / (wide.a + wide.b), 53.5 / 89);
  assert.ok(wide.a + wide.b < 89);
});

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

test('Wilson 95 % against published values; ranked rule', () => {
  const w = wilson(5, 10);
  close(w.lo, 0.2366, 1e-4);
  close(w.hi, 0.7634, 1e-4);
  close(wilson(0, 10).hi, 0.2775, 1e-4);
  assert.equal(wilson(0, 10).lo, 0);
  assert.equal(evidence(2, 50, 5), 'hidden');
  assert.equal(evidence(9, 9, 3), 'thin'); // N < 10
  assert.equal(evidence(10, 12, 1), 'thin'); // one map
  assert.equal(evidence(22, 88, 7), 'thin'); // lower bound under 20 %
  assert.equal(evidence(36, 88, 7), 'ranked');
  assert.ok(overlaps(wilson(15, 25), wilson(10, 14)));
  assert.ok(!overlaps(wilson(31, 32), wilson(23, 68)));
});
