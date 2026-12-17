# A1: review the backtest scoring against SPEC §7 (Air CLI, Claude agent, read-only)

You review code you did not write. Tools: read and search only. Do not edit anything.

## Scope

- Specification: `SPEC.md` §7.1 (frozen brief), §7.2 (scoring), §7.3 (calibration), §7.4 (between-maps alert).
- Code: `src/shared/backtest/` (`training.ts`, `patterns.ts`, `brief.ts`, `score.ts`, `deviation.ts`,
  `calibration.ts`, `backtest.ts`) and the statistics it uses in `src/shared/stats/` (`betabinom.ts`,
  `dispersion.ts`, `wilson.ts`). Tests next to them show the intended behaviour.

## Questions

1. Training data (§7.1.1): are maps of the target's own series excluded, is the cut-off strictly before t₀, is the
   lineup taken from O's latest map before t₀ (not the lineup that played the target)?
2. Is the brief serialised and hashed before any target round is read (§7.1.3)? Could target data reach the brief
   through a shared object, cache or default argument?
3. Scoring (§7.2): Jeffreys posterior, widening by ρ with variance = Jeffreys posterior variance + ρ·p(1−p),
   moment-matched Beta-Binomial, the "nearest" central band at 80 %, expected = N·(k + ½)/(n + 1),
   held / more / less, misses ranked by tail probability. Any formula or off-by-one that differs?
4. Calibration (§7.3): eligibility (≥ 40 training rounds on the side, in era), share inside the 80 % band, log score
   against the league baseline: computed as specified?
5. Alert (§7.4): after each round r ≥ 6 of the half, 90 % band for r rounds, fires only when outside and the tail
   probability < 5 %?

## Answer format

Markdown, no preamble. At most 10 findings, most important first. For each:
`### Fn: <title>` then **Severity** (bug / spec drift / test gap / doc only), **Where** (file:line), **SPEC**
(section and short quote), **Evidence** (a short code quote), **Fix** (one or two sentences).
End with `### Checked and fine`: one line per question 1–5 that you found correct, with the file:line that shows it.
Do not report style or naming. Say "not sure" where you are not sure.
