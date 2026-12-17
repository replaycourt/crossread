# A1: backtest scoring against SPEC §7

| | |
|---|---|
| Tool | JetBrains Air CLI 3.2.0 → Claude Code 2.1.329 (`air agents run claude -- -p …`), read-only tools (Read, Grep, Glob) |
| Brief | [A1-backtest-scoring.md](briefs/A1-backtest-scoring.md) |
| Run | 17 Dec 2026, 18:42–18:44 CET, 1.8 min, 20 turns, model claude-sonnet-5-5 (12899 output tokens, 437638 cached input tokens) |
| AI credits | 2.22 → 2.65 (0.43) by `air limit`; Claude's own cost figure 0.44; 11 requests in `air gateway log` |
| Workspace | data-free scratch copy of the build folder (no `public/data/`, no starter data) |

## Review (Claude via Air, verbatim)

### F1: Alert needs 6 applicable rounds per pattern, not 6 rounds of the half
**Severity:** spec drift
**Where:** src/shared/backtest/deviation.ts:67
**SPEC:** §7.4 "after each round r ≥ 6 of the half: for every pattern, compare the count so far with the Beta-Binomial predictive band for r rounds"
**Evidence:** `if (n < minRounds) return;`, where `n` counts only the rounds in which the pattern applies.
**Fix:** The code is only half-reasonable here. Habits count only rounds where the player is on that agent, so a habit pattern has n = r in a normal half. Either document that n (applicable rounds) is meant, or drop the extra `n < minRounds` guard. Not sure which the spec author intends. As written, a pattern with n < 6 never alerts.

### F2: League baseline for the log score is not cut at t₀
**Severity:** spec drift (not sure)
**Where:** src/shared/backtest/calibration.ts:28-40, 127
**SPEC:** §7.3 "log score against a league-baseline forecaster (same patterns, league rates)"
**Evidence:** `/** League rates per map, side and pattern (all teams, all dates) */`; `LeagueRates.add` loops over every round of every shard, and `rate()` takes no cut-off.
**Fix:** The baseline sees the target round itself and later maps, while the model is strictly pre-t₀. This is a leak in the baseline and makes it look better than a real forecaster, which understates the model's gain. Either state that "league rates" means a static corpus-wide rate, or build the baseline from maps before t₀.

### F3: ρ is clamped at 0.5, which the spec doesn't mention
**Severity:** spec drift
**Where:** src/shared/stats/dispersion.ts:39, 48
**SPEC:** §7.2 "widened by the pattern's map-to-map spread ρ (intra-class correlation …, one-way ANOVA)"
**Evidence:** `icc(groups, maxRho = 0.5)` returns `Math.min(maxRho, …)`.
**Fix:** Document the cap in §7.2, or remove it. It affects every pattern with strong map-to-map variation, and the spec says "nothing tuned on the corpus".

### F4: Without `history`, the era is judged from this map's games only
**Severity:** spec drift (default argument)
**Where:** src/shared/backtest/training.ts:67; src/shared/backtest/brief.ts:105-108
**SPEC:** §7.1.1 "lineup = O's latest map before t₀"
**Evidence:** `const history = opts.history ?? shard.games.map(...)`
**Fix:** The lineup then comes from the latest map on that map name, not O's latest map on any map. `eraFromThisMapOnly` flags this and both real callers pass `history` (model.ts:102, calibration.ts:113), so there is no live bug. Consider making `history` required in `BacktestOptions`, or having `runBacktest` throw without it.

### F5: Cut-off says t₀ − 1 s, but the filter is `date < t₀`
**Severity:** doc only
**Where:** src/shared/backtest/training.ts:74 and :59-61
**SPEC:** §7.1.3 "data cut-off t₀ − 1 s"
**Evidence:** `if (g.date >= target.date) return;` while `cutoff: cutoffOf(target.date)`.
**Fix:** A map starting in (t₀ − 1 s, t₀) is trained on but the brief says it wasn't. This is practically irrelevant. Filter on `< cutoff`, or define the cut-off as t₀ exclusive.

### F6: Tail probability picks its side by the mean, not by the miss direction
**Severity:** spec drift (not sure; rare)
**Where:** src/shared/stats/betabinom.ts:122
**SPEC:** §7.2 "ranks the misses by predictive tail probability"
**Evidence:** `return x >= pred.expected ? above : below;`
**Fix:** For a skewed predictive, a "less" miss (actual < lo) can still have actual ≥ mean. It then gets the upper tail, which is large, and drops to the bottom of the ranking. Pick the side from `status` (more → upper, less → lower), as deviation.ts:71 does.

### F7: Test gaps
**Severity:** test gap
**Where:** src/shared/backtest/backtest.test.ts
**SPEC:** §7.1.1 and §7.4
**Evidence:** Tests cover `cutoff`, `same-series`, the hash being independent of the target rounds, and void habits. I found no boundary test for a training map with `date == t₀`. I also found no unit test of the alert's r ≥ 6 gate, the 90 % cover band or the tail < 5 % rule, apart from the hero replay (I didn't verify its assertions).
**Fix:** Add a boundary test for `date == t₀`. Add one alert test where a count falls just outside the cover band with tail ≥ 5 %, and one at r = 5 vs r = 6.

### Checked and fine
1. Training data (§7.1.1): same-series maps are excluded and the cut-off is strictly before t₀ (`g.date >= target.date` returns, training.ts:74-76). The lineup comes from `rosterEra(history, era, target.date)`, which filters `m.date < before` (era.ts:53), so the target's own lineup is not used. `freezeBrief` also filters `history` to `< target.date` (brief.ts:105).
2. Brief and hash (§7.1.3): `freezeBrief` builds the brief from `shardBefore`, a re-indexed copy cut before t₀. The target stub has an empty lineup, empty agents and a zeroed result (brief.ts:100-104). The hash is computed in `freezeBrief` (brief.ts:132). `runBacktest` reads the target rounds only afterwards (backtest.ts:35-37). The patterns are freshly built, so nothing is shared with the target.
3. Scoring (§7.2):
   - Jeffreys is `k+½, n−k+½` (betabinom.ts:62).
   - The widening is correct: variance is Jeffreys posterior variance plus ρ·v, moment-matched via `conc = v/(varPost+ρv) − 1` (dispersion.ts:64-72).
   - The Beta-Binomial pmf recursion is correct (betabinom.ts:33-35).
   - The "nearest" mid-cumulative band is correct (betabinom.ts:107-112).
   - Expected is `N·a/(a+b)`, which equals N(k+½)/(n+1) (betabinom.ts:77).
   - held, more and less are set at score.ts:50-52.
   - Misses are sorted by ascending tail (score.ts:73).
4. Calibration (§7.3): the ≥ 40 training rounds on the side in era check is at backtest.ts:73. The 80 % share is `status === 'held'` at level 0.8 (calibration.ts:113, 119). The log score is model vs baseline on the same subset (calibration.ts:208). The 75–85 % target range is at calibration.ts:21.
5. Alert (§7.4): `ALERT = {0.9, 6, 0.05}` with the cover band (deviation.ts:10, 69). It fires only when the count is outside the band and `tail < maxTail` (deviation.ts:70-72). See F1 for the per-pattern n.

## Triage (lead, 17 Dec 2026)

Each code fact was checked against the source before the verdict.

| # | Verdict | Why | Goes to |
|---|---|---|---|
| F1 | **valid, doc** | Confirmed: `deviation.ts` counts only the rounds in which the pattern applies (`n`), not the rounds of the half (`r`). For habits that is the rounds the player is on that agent, so in a normal half n = r. The code's reading is the better one; SPEC §7.4 should say "after r ≥ 6 applicable rounds". | lead (SPEC §7.4) |
| F2 | **valid, doc** | Confirmed: `LeagueRates` is built from all teams and all dates (`calibration.ts:28`). This makes the baseline stronger than a real forecaster, so it can only understate the model's gain; the published calibration share (81.2 %) does not use the baseline. The Method page and SPEC §7.3 should say "corpus-wide league rate". | lead (SPEC §7.3), D (Method page) |
| F3 | **valid, doc** | Confirmed: `icc(groups, maxRho = 0.5)` clamps ρ. The cap is a fixed safety bound, not fitted on the corpus, but SPEC §7.2 does not mention it. | lead (SPEC §7.2) |
| F4 | **valid, low** | No live bug: both real callers pass `history`, as the review says. Making `history` required removes the trap. | C |
| F5 | **valid, negligible** | Maps in the last second before t₀ would be trained on. A map that starts less than one second before another map of the same team does not happen. Note only. | — |
| F6 | **valid, low** | Confirmed: `tailProbability` picks the side by the mean (`betabinom.ts`), while `deviation.ts` picks it by the miss direction. They differ only when the mean lies outside the band, which the "nearest" band around the median makes rare. Using the status for the side makes the two consistent. | C |
| F7 | **accepted** | Two small tests: a training map at exactly t₀, and the alert at r = 5 against r = 6 with a tail just above 5 %. | C |

Summary: 7 findings, 0 bugs that change a published number, 3 SPEC wording fixes, 3 small code proposals, 1 test-gap
proposal. Questions 1–5 were confirmed correct with file and line references. Nothing was applied in this run: the
code belongs to agent C and SPEC to the lead.
