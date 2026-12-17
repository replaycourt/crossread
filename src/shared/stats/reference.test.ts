// Reference vectors for the shared statistics library: published tables, closed forms and identities. No expected value
// below was produced by running the functions under test.
// Written by Junie (task J1, docs/jetbrains/junie/briefs/J1.md); reviewed by the lead, who re-derived every number
// independently and corrected the Wilson citation (docs/jetbrains/SESSIONS.md, J1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { betaBinomialPmf, cumulative, lnGamma, predictive, quantile } from './betabinom.ts';
import { wilson } from './wilson.ts';

const close = (a: number, b: number, eps: number) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b} (±${eps})`);

// Wilson 95 % score interval, no continuity correction. Values are given to 4 decimals, hence the tolerance of 1e-4.
// Source: Newcombe RG (1998), "Two-sided confidence intervals for the single proportion: comparison of seven methods",
// Statistics in Medicine 17(8):857-872, Table I, method 3 (score method without continuity correction); the same four
// examples are reproduced in the documentation of R DescTools::BinomCI ("example Table I in Newcombe (1998)").
test('Wilson 95 %: Newcombe (1998), Table I, method 3', () => {
  const table: [number, number, number, number][] = [
    // k, n, lower, upper
    [81, 263, 0.2553, 0.3662],
    [15, 148, 0.0624, 0.1605],
    [0, 20, 0, 0.1611],
    [1, 29, 0.0061, 0.1718],
  ];
  for (const [k, n, lo, hi] of table) {
    const w = wilson(k, n);
    close(w.lo, lo, 1e-4);
    close(w.hi, hi, 1e-4);
  }
});

// Not in Newcombe's table: closed-form score bounds, i.e. the roots of (k/n − p)² = z²·p(1 − p)/n with z = 1.959964,
// solved as a quadratic in p outside this library (review of J1) and rounded to 4 decimals.
test('Wilson 95 %: closed-form score bounds', () => {
  const table: [number, number, number, number][] = [
    [0, 29, 0, 0.1170],
    [56, 70, 0.6918, 0.8770],
    [9, 10, 0.5958, 0.9821],
  ];
  for (const [k, n, lo, hi] of table) {
    const w = wilson(k, n);
    close(w.lo, lo, 1e-4);
    close(w.hi, hi, 1e-4);
  }
});

// Edge case k = n by the symmetry of the Wilson interval, W(n − k, n) = 1 − W(k, n) reversed:
// 20/20 = 1 − [0, 0.1611] (Newcombe's 0/20 row), 29/29 = 1 − [0, 0.1170] (the closed-form 0/29 row).
test('Wilson 95 %: k = n mirrors k = 0', () => {
  const a = wilson(20, 20);
  close(a.lo, 1 - 0.1611, 1e-4);
  assert.equal(a.hi, 1);
  const b = wilson(29, 29);
  close(b.lo, 1 - 0.1170, 1e-4);
  assert.equal(b.hi, 1);
});

test('Beta-Binomial: arcsine case α = β = ½ (Jeffreys prior, no data)', () => {
  // pmf(x) = C(N,x)·B(x + ½, N − x + ½)/B(½, ½) = C(2x, x)·C(2N − 2x, N − x) / 4^N (discrete arcsine law, Feller I, §III.4).
  // N = 2: [6, 4, 6]/16.  N = 4: [70, 40, 36, 40, 70]/256.
  const n2 = betaBinomialPmf(2, 0.5, 0.5);
  [6 / 16, 4 / 16, 6 / 16].forEach((p, x) => close(n2[x]!, p, 1e-12));
  const n4 = betaBinomialPmf(4, 0.5, 0.5);
  [70 / 256, 40 / 256, 36 / 256, 40 / 256, 70 / 256].forEach((p, x) => close(n4[x]!, p, 1e-12));
});

test('Beta-Binomial: Jeffreys posterior with half-integer parameters', () => {
  // 1 of 1 seen: Beta(3/2, 1/2), N = 2. With s = a + b = 2:
  // pmf(0) = b(b + 1)/(s(s + 1)) = (½·3/2)/6 = 1/8; pmf(1) = 2ab/(s(s + 1)) = 2·(3/4)/6 = 1/4;
  // pmf(2) = a(a + 1)/(s(s + 1)) = (3/2·5/2)/6 = 5/8.
  const p = betaBinomialPmf(2, 1.5, 0.5);
  [1 / 8, 1 / 4, 5 / 8].forEach((v, x) => close(p[x]!, v, 1e-12));
  // 3 of 5 seen: Beta(7/2, 5/2), N = 1: P(X = 1) = a/(a + b) = (7/2)/6 = 7/12.
  const q = betaBinomialPmf(1, 3.5, 2.5);
  close(q[1]!, 7 / 12, 1e-12);
  close(q[0]!, 5 / 12, 1e-12);
});

test('Beta-Binomial: integer parameters, B(α, β) = (α − 1)!(β − 1)!/(α + β − 1)!', () => {
  // N = 3, α = β = 2, B(2, 2) = 1!1!/3! = 1/6. pmf(x) = C(3, x)·B(x + 2, 5 − x)·6:
  // x = 0: B(2, 5) = 1!4!/6! = 1/30 → 1/5;  x = 1: 3·B(3, 4) = 3·2!3!/6! = 1/20 → 3/10; symmetric for x = 2, 3.
  const pmf = betaBinomialPmf(3, 2, 2);
  [1 / 5, 3 / 10, 3 / 10, 1 / 5].forEach((v, x) => close(pmf[x]!, v, 1e-12));
  // Uniform special case α = β = 1: pmf(x) = 1/(N + 1).
  for (const v of betaBinomialPmf(7, 1, 1)) close(v, 1 / 8, 1e-12);
});

test('Beta-Binomial: predictive mean N·α/(α + β) for the Jeffreys case', () => {
  // Beta(3/2, 1/2), N = 2: mean = 2·(3/2)/2 = 3/2 = 0·1/8 + 1·1/4 + 2·5/8.
  const pred = predictive(2, 1.5, 0.5);
  close(pred.expected, 1.5, 1e-12);
  close(pred.pmf.reduce((s, p, x) => s + p * x, 0), 1.5, 1e-12);
});

test('lnGamma: half-integers and Γ(¼)', () => {
  // Γ(3/2) = √π/2, Γ(5/2) = 3√π/4, Γ(7/2) = 15√π/8.
  close(lnGamma(1.5), Math.log(Math.sqrt(Math.PI) / 2), 1e-12);
  close(lnGamma(2.5), Math.log((3 * Math.sqrt(Math.PI)) / 4), 1e-12);
  close(lnGamma(3.5), Math.log((15 * Math.sqrt(Math.PI)) / 8), 1e-12);
  // Γ(1/4) = 3.6256099082219083 (Abramowitz & Stegun, Table 6.1; exercises the reflection branch x < ½).
  close(lnGamma(0.25), Math.log(3.6256099082219083), 1e-12);
});

test('lnGamma: large argument', () => {
  // ln Γ(100) = ln 99! = 359.13420536957540 (ln 100! = 363.73937555556347, minus ln 100).
  close(lnGamma(100), 359.1342053695754, 1e-9);
});

test('CDF and quantile of Beta-Binomial(3, 2, 2) by hand', () => {
  // pmf = [1/5, 3/10, 3/10, 1/5] (derivation above) → F = [1/5, 1/2, 4/5, 1].
  const cdf = cumulative(betaBinomialPmf(3, 2, 2));
  [0.2, 0.5, 0.8, 1].forEach((v, x) => close(cdf[x]!, v, 1e-12));
  // quantile(q) = smallest x with F(x) ≥ q.
  assert.equal(quantile(cdf, 0.1), 0);
  assert.equal(quantile(cdf, 0.2), 0);
  assert.equal(quantile(cdf, 0.5), 1);
  assert.equal(quantile(cdf, 0.51), 2);
  assert.equal(quantile(cdf, 0.81), 3);
});
