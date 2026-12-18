# JetBrains session ledger

This ledger lists every Junie, Air and WebStorm-inspector run on CROSSREAD, in order. All times are CET, 17 Dec 2026.

- **Minutes:** wall-clock time of the run.
- **Credits:** JetBrains AI credits from `air limit --json`, read right before and right after each run. Only the
  quota numbers are read. The quota is 10.00 credits for 14 Dec 2026 – 13 Jan 2027.
- **Runs went one after another,** so each before/after pair belongs to exactly one run.
- **Requests:** the change in `air gateway log` request count; for Junie it equals the model calls in its own log.
- **Log cost:** Junie's own `llmUsage` cost, or Claude's `total_cost_usd`. It agrees with the `air limit` difference
  to within 0.01.

## Totals

| | Runs | Minutes | Credits spent | Result |
|---|---|---|---|---|
| Junie through Air (smoke + J1–J6) | 7 | 16.7 | 2.22 | 10 tests added, 4 + 1 leak-guard holes closed, 2 reports of 111 and 26 items, 5 a11y fixes proposed, 1 Windows-only test failure found |
| Air CLI, Claude review (A1–A3) | 3 (+1 launch that failed on argument order, 0 credits) | 5.6 | 1.14 | 27 findings, each checked in the source; 4 fixed in the leak guard; the rest (3 latent replay bugs, SPEC wording, test gaps) sent to their owners; none changes a published number |
| WebStorm command-line inspector | 2 counted (+1 discarded, stale caches) | ≈ 8 | 0 (not AI) | 603 → 497 findings |
| **AI total** | **10** | **22.3** | **3.36 of 10.00** (3.17 in this batch, target ≤ 6; 6.64 left) | |

## Runs

| # | Start | Tool · model | Brief | Log | Min | Credits before → after (spent) | Result in numbers | Files touched | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| S0 | 14:47 | Junie 26.12.2 via Air · Claude Opus 5.5 | smoke: list the test files, read only | [log](junie/2026-12-17-smoke.json) | ≈ 1 | 0.00 → 0.19 (0.19) | 33 test files listed in 4 folders, matching `package.json`; 10 requests | none | accepted: the headless setup works (SETUP.md) |
| W1 | 16:00 | WebStorm 2026.3.1 `inspect.bat` · profile CROSSREAD | milestone gate (a first start at 15:50 also inspected the installed dependencies, 1,281 findings; not counted) | [json](inspections/2026-12-17-lead.json) | ≈ 4 | — (not AI) | **603** findings in 20 classes | — | baseline |
| W2 | ≈ 16:31 | same, on the old IDE caches | rerun after the fixes | — | ≈ 1 | — | discarded: it skipped the startup scan and analysed stale file contents | — | **rejected** (stale index) |
| W3 | ≈ 16:45 | same, with an empty IDE system directory | rerun after the fixes | [json](inspections/2026-12-17-lead.json) | ≈ 4 | — | **497** findings; 13 classes fixed (e.g. unused exports 27 → 8, duplicated code 18 → 5), 12 accepted with a reason | the fixes are listed per class in the JSON (lead and agents C, D, E) | accepted |
| J1 | 18:22 | Junie via Air · Claude Sonnet 5.5, medium, ≤ 30 steps | [J1](junie/briefs/J1.md) stats test vectors | [log](junie/2026-12-17-J1.json) | 1.7 | 0.19 → 0.38 (0.19) | 9 tests, 25 reference values (Wilson, Beta-Binomial, lnGamma, CDF/quantile); all re-derived independently; **3 of 7 Wilson rows mis-cited**; mutation check: new tests catch **6 of 6** injected bugs, the old tests 4 of 6 | `src/shared/stats/reference.test.ts` (new) | **accepted with a fix:** citation split into 4 published rows + 3 closed-form rows; applied |
| J2 | 18:25 | same | [J2](junie/briefs/J2.md) ability catalogue audit | [log](junie/2026-12-17-J2.json) · [report](junie/reports/J2.md) | 1.4 | 0.38 → 0.65 (0.27) | 111 entries checked, 2 problems (1 name, 1 slot explained by a note), 11 official abilities not in the data | report only | **accepted:** a script comparison gave the same 3 raw mismatches and the same 11 gaps; the `cascade` note goes to the catalogue owner |
| J3 | 18:27 | same, ≤ 40 steps | [J3](junie/briefs/J3.md) a11y pass on `src/client/ui` | [log](junie/2026-12-17-J3.json) · [patch](junie/J3-a11y.patch.md) | 3.4 | 0.65 → 1.07 (0.42) | 5 findings, +42 / −6 lines in 4 files; `tsc` clean; 183 / 186 tests in the snapshot (1 failure already in the baseline) | scratch only; patch proposal | **accepted as a proposal** (3 as is, 2 with changes); not applied: the files belong to another agent |
| J4 | 18:31 | same, ≤ 50 steps | [J4](junie/briefs/J4.md) clean clone of the public repo | [log](junie/2026-12-17-J4.json) · [report](junie/reports/J4.md) | 2.1 | 1.07 → 1.24 (0.17) | 7 steps: 5 ok, **`npm test` fails on Windows** (CRLF fixtures), `prep` without `--data` gives a raw stack trace; 0 broken README links; 8 trip-ups | report only | **accepted:** the CRLF failure was reproduced (control clone with LF: 2 / 2 pass); README fixed; 2 proposals |
| J5 | 18:34 | same, ≤ 60 steps | [J5](junie/briefs/J5.md) leak-guard red-team | [log](junie/2026-12-17-J5.json) · [report](junie/reports/J5.md) | 4.4 | 1.24 → 1.84 (0.60) | 23 synthetic decoys, **13 got past the guard**; 4 holes fixed (+57 / −2 lines, 1 test); 3 accepted limits | `tools/qa/leak-guard.ts`, `tools/qa/leak-guard.test.ts` | **accepted, applied, improved:** review found decoy 24 (data under `.png` / `.woff2` / `.pdf`), fixed with a failing test first; 12 / 12 tests (13 / 13 after A2) |
| J6 | 18:38 | same, ≤ 30 steps | [J6](junie/briefs/J6.md) Method page vs SPEC §5, §7 | [log](junie/2026-12-17-J6.json) · [report](junie/reports/J6.md) | 2.7 | 1.84 → 2.22 (0.38) | M1–M14 and thresholds match; 14 disagreements, 7 missing definitions, 5 misreadable wordings; 1 inconsistency inside SPEC (12 vs 13 patterns) | report only | **accepted** (4 of 26 spot-checked, all hold); goes to the page owner and to the lead as SPEC questions |
| A1-0 | 18:41 | Air CLI → Claude Code | A1 | — | 0 | 2.22 → 2.22 (0.00) | did not start: the prompt was read as a value of `--disallowedTools` | none | our error; rerun as A1 with the prompt first |
| A1 | 18:42 | Air CLI 3.2.0 → Claude Code · Claude Sonnet 5.5, read-only tools | [A1](air/briefs/A1-backtest-scoring.md) backtest scoring vs SPEC §7 | [review + triage](air/2026-12-17-backtest-scoring.md) · [json](air/2026-12-17-backtest-scoring.json) | 1.8 | 2.22 → 2.65 (0.43) | 7 findings, 20 turns; questions 1–5 confirmed with file:line; 0 change a published number; 3 SPEC wording fixes, 3 small code proposals, 1 test gap | none (read-only) | **accepted** (all 7 checked in the source); proposals to C and SPEC notes for the lead |
| A2 | 18:44 | same | [A2](air/briefs/A2-leak-guard.md) leak guard vs SPEC §8.2 | [review + triage](air/2026-12-17-leak-guard.md) · [json](air/2026-12-17-leak-guard.json) | 2.4 | 2.65 → 3.11 (0.46) | 10 findings on the pre-J5 guard; it independently found 4 of Junie's holes; **4 fixed in the build** (unparseable/BOM JSON, unknown binaries now errors, > 3 UUIDs in text, `--publish` without dist), 1 more test | `tools/qa/leak-guard.ts`, `tools/qa/leak-guard.test.ts`, `tools/check-no-data.mjs` (by the lead) | **accepted, partly applied**; 6 proposals to E |
| A3 | 18:48 | same | [A3](air/briefs/A3-replay.md) rollback-aware replay | [review + triage](air/2026-12-17-replay.md) · [json](air/2026-12-17-replay.json) | 1.4 | 3.11 → 3.36 (0.25) | 10 findings: 3 latent robustness bugs (unknown revert id falls back to fuzzy match, re-used game id, late round win), 1 case the M1 report already knew, 4 test gaps; 0 change a published number (2,047 / 2,047 maps pass the meta check) | none (read-only) | **accepted**; proposals with tests to A |
| I1 | 18 Dec 13:21 | **Air in WebStorm 2026.3.1 (GUI)** → Junie · GPT-6.1 Terra, workspace JetBrains AI Ultimate, auto step limit | [I1](air-ide/PROMPT.md) open item A1 → C: two backtest boundary tests | [screenshots](air-ide/) | 5.5 | not on the Air CLI quota (3.36 → 3.36); billed to the Ultimate workspace | 2 tests, +29 lines, no production code; Junie could not run them (no Node on the IDE's PATH). In review 1 of 2 passed; the other mutated the `agents` array that all synthetic games share, so the player left Viper everywhere and no round applied. 1-line fix (replace the array for that game); both pass, suite 246 pass, 1 skipped | `src/shared/backtest/backtest.test.ts` | accepted with a fix (lead) |

## Review notes

- **J1.** Junie said it recalled the Newcombe (1998) rows "from memory" and checked them with its own quadratic
  solve. The review recomputed all 11 Wilson bounds outside the library (all correct to 4 decimals). It then checked
  the citation: Newcombe's Table I has 81/263, 15/148, 0/20 and 1/29 (also reproduced in the R DescTools
  documentation), not 0/29, 56/70 or 9/10. Those three rows moved to a separate test labelled "closed-form score
  bounds". The Beta-Binomial cases were re-derived by hand from rising factorials (arcsine law, Beta(3/2, 1/2),
  BB(3, 2, 2)); Γ(1/4) and ln 99! were checked against known constants. The mutation check injected 6 bugs into
  `wilson.ts` and `betabinom.ts`, one at a time. Two of them, the lnGamma reflection branch and the quantile boundary,
  pass the old tests and fail the new ones.
- **J2.** The independent script (`ABILITIES` against the reduced valorant-api file) found `stars`, `cascade` and the
  `high-tide` slot. Junie had correctly treated `stars` as explained (its note names Astral Form, as the brief allows).
  The kind check was spot-checked on the 17 walls and 14 placed abilities: no contradiction.
- **J3.** The one failing test (`league.test.ts`) also fails on the untouched baseline copy and passes in the current
  build. The scratch copy was taken while another agent was halfway through that change. Junie did not touch the file,
  which was right.
- **J4.** Junie ran in an empty folder with only the brief and played a judge. It used no GRID data: it skipped the
  starter clone and `prep --data`, as the brief said. The macOS clean-clone test by the lead (166 / 166 tests with
  data) could not see the CRLF problem, because it only appears on Windows' default git setting.
- **J5.** The decoys were synthetic ("Made Up Team", "zorblax"). The run had no starter data and no fingerprints, the
  same setting as CI. Every decoy was removed before the run ended (`git status` clean apart from the fix).
- **J6.** Report only. The page belongs to agent D; SPEC belongs to the lead.

## Proposals for other owners (from these runs)

| From | To | Proposal | Priority | Status (follow-up, 17 Dec evening) |
|---|---|---|---|---|
| J4 | lead / A | Add a root `.gitattributes` (`* text=auto eol=lf`) or make the fixture freshness check ignore line endings: `npm test` fails on a default Windows clone (1 of 2 tests in `tools/make-fixtures.test.ts`) | **high** (judges on Windows) | **applied** by the lead before the follow-up: [`.gitattributes`](../../.gitattributes) |
| J4 | A | `pipeline/prep.ts`: without `--data` and without a sibling starter, print a usage line instead of a raw ENOENT stack trace | medium | **applied:** `prepOptions` checks the five starter tables first; a missing or wrong folder, a partial clone and a bad `--scope` print one line plus `PREP_USAGE` and exit 2; `--help` prints the usage ([`prep.ts`](../../pipeline/prep.ts), test [`prep.test.ts`](../../pipeline/prep.test.ts), 3 tests) |
| J3 | D | Drawer Tab trap and `aria-hidden` scrim; tooltip `aria-describedby` and Escape; keyboard-operable clickable rows (consider a real button); "thin sample" in the IntervalBar label; held / more / less in the BandScale label | medium | **applied** per the verdicts: #1, #2, #4 as proposed ([`Drawer.tsx`](../../src/client/ui/Drawer.tsx), [`Tooltip.tsx`](../../src/client/ui/Tooltip.tsx), [`Bars.tsx`](../../src/client/ui/Bars.tsx)); #3 with the change: the first cell of a clickable row is a real `<button>` instead of a focusable `<tr>` ([`Table.tsx`](../../src/client/ui/Table.tsx)); #5 with the change: the label says held / more / less ([`format.ts`](../../src/client/ui/format.ts) `bandLabel`, test in `format.test.ts`). Checked headless on `#/kit` and the picker: Tab and Shift+Tab stay in the dialog (87 presses), Escape hides the tip first, then closes the drawer |
| J6 | D | Method page: 14 wording fixes for the backtest, alert and threshold text, 7 missing definitions, 5 glosses | medium | **in progress:** [`MethodScreen.tsx`](../../src/client/screens/method/MethodScreen.tsx), [`method.css`](../../src/client/screens/method/method.css) and [`SPEC.md`](../../SPEC.md) are being edited; the item-by-item verdicts (applied or rejected with a reason) follow when the page has passed its screenshot review |
| J6 | lead | SPEC §5.3: name the Newcombe bound the code uses; §7.1: 12 or 13 forecast patterns | low | **in progress:** [`SPEC.md`](../../SPEC.md) are being edited; the item-by-item verdicts (applied or rejected with a reason) follow when the page has passed its screenshot review |
| J2 | A / lead | `catalogue.ts`: the `cascade` note should say "retired pre-rework ability, no current official equivalent" | low | **applied with a correction:** "Cascade" was Harbor's official C ability until patch 11.10 (11 Nov 2025), so the name stays. The entry now has `retired: '11.10'` and its note says Storm Surge took slot C and nothing current is equivalent. A list of current names must skip `retired` entries ([`catalogue.ts`](../../src/shared/abilities/catalogue.ts), test "retired abilities keep their official name…") |
| A1 | C | `tailProbability` side by miss direction; make `history` required in `BacktestOptions`; tests for a training map at exactly t₀ and for the alert at r = 5 / 6 | low | **partly applied:** the two boundary tests (training map at exactly t₀; alert at 5 vs 6 applicable rounds) came from run I1 (Junie in Air inside WebStorm) with a 1-line review fix, [`backtest.test.ts`](../../src/shared/backtest/backtest.test.ts). Still open: tail side by miss direction and `history` required in `BacktestOptions`. |
| A1 | lead | SPEC §7.2 name the ρ cap 0.5; §7.3 "corpus-wide league rate"; §7.4 "r ≥ 6 applicable rounds" | low | **in progress:** [`SPEC.md`](../../SPEC.md) are being edited; the item-by-item verdicts (applied or rejected with a reason) follow when the page has passed its screenshot review |
| A2 | E | key-signature rule for per-round arrays and CSVs; starter-CSV header rule without data; real names in fixtures; fixture-data `dist` in CI; pre-commit hook; `git check-ignore` comparison test; CLI `--publish` test | medium | **applied except the CI step and the hook** ([`leak-guard.ts`](../../tools/qa/leak-guard.ts), [`gitignore.ts`](../../tools/qa/gitignore.ts), [`check-no-data.mjs`](../../tools/check-no-data.mjs); 5 new tests in `leak-guard.test.ts`, 18 / 18, each failed on the old guard): rule `round-records` (shard key signatures in JSON at any depth, JSON lines, CSV and Markdown tables, no starter data needed); rule `starter-csv` (starter headers); `fixture-real-name`; any UUID in a built non-JSON asset and an archive outside `data/` under `--publish` are errors; `--publish` fails on any warning. The `git check-ignore` comparison found 8 cases where the guard skipped a file git would commit (`**` inside a name, negated classes, an unclosed `[`, a trailing tab, a BOM in a nested `.gitignore`) and a crash on `[z-a]`; `gitignore.ts` now follows git's wildmatch (0 mismatches). The fixture-`dist` check runs as a CLI test (exit codes with and without `--publish`, and without a `dist/`). **Open:** the `.github/workflows` step and the pre-commit hook (files outside this follow-up). Real tree: 0 errors, 0 warnings before and after |
| A2 | lead | `findForbiddenContent` paths: print `[key]` instead of a UUID-shaped key | low | **open:** `src/shared/contract/validate.ts` is the lead's contract and was outside this follow-up |
| A3 | A | replay: fuzzy fallback only without an id; fresh buffer for a re-used game id; match `round-won` on its own round; renumber only when explained, else flag the map; 4 synthetic tests (one fails today) | medium | **applied** ([`replay.ts`](../../pipeline/replay/replay.ts), [`replay.test.ts`](../../pipeline/replay/replay.test.ts): 9 → 24 tests, a failing test first for each fix): F1 an unknown id removes nothing (`revertsUnmatched`); F2 a re-used dropped game id opens a fresh game (`gamesReopened`); F3 `team-won-round` and `round-ended-freezetime` go to the attempt of their own round (`roundEventsReattached`); F5 `revertsRedundant`; F6–F9 tests. F4 as a flag only (`renumberUnexplained`, `gamesRenumberedUnexplained`): changing the numbering is not needed, all 34 renumbered games of the corpus are explained by abandoned attempts. F10 partly: the game start id is stored (no scan); the look-alike loop stays, as id-less reverts do not occur. Old and new replay give byte-identical output on all 857 feeds; the full Cloud9 `prep` before and after gives identical shards, backtests, brief hashes and calibration (only `builtAt` and the run time differ). The meta-check stat `revertedById` drops from 12,690 to 11,823: 867 GRID re-reverts of already rolled-back rounds in 6 series now count as `revertsRedundant`; all 12,690 still resolve by id |

## Notes

- **Qodana: not added.** Qodana for JavaScript/TypeScript (`jetbrains/qodana-js:2026.3`) is "Available under
  licenses: Ultimate and Ultimate Plus" and "requires a Qodana Cloud project token for identifying and verifying a
  license" (jetbrains.com/help/qodana/qodana-js.html). Getting a token means a Qodana Cloud account, organisation and
  project. The free Community linters are JVM, Android, .NET, C/C++ and Python only
  (jetbrains.com/help/qodana/linters.html), so none covers this TypeScript code. The 30-day trial also needs an
  account. The rule for this run was no accounts and no sign-ins, so no workflow was added; a workflow that would
  fail without a token would be a fake claim. If the user creates a Qodana Cloud project later, the workflow is the
  standard `JetBrains/qodana-action` with `QODANA_TOKEN` as a secret.
- **The WebStorm MCP gate was not used.** It needs the IDE running, and the IDE stayed closed during the build (it
  opens a window on the user's screen). The command-line inspector took the gate role instead (W1–W3).
- **No `.air/` folder.** Air in IDEs and the Air CLI do not create one. The Air evidence is the review files in
  `docs/jetbrains/air/` and the credit and request numbers in this ledger.
- **Budget rule:** check `air limit` before each run and stop below 3 credits left. The spend target was ≤ 6
  credits. Junie Lite (free) was not needed.
- **How the runs were made:** see [`JETBRAINS.md` §3](../../JETBRAINS.md#3-how-the-runs-were-made). Local paths in
  the committed logs are replaced by `<workspace>`, `<scratch>` or `<home>`; the logs are otherwise verbatim.
- **Brief errors on our side:** the briefs J1 and J5 asked for `node --test <folder>`, which Node 24 does not
  accept. Junie noticed both times and ran the files by name.
