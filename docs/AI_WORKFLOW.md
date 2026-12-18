# How CROSSREAD was built: an agent team, JetBrains tools and a ledger

CROSSREAD was built by one person directing a team of AI agents. **Claude Code agents wrote almost all of the code**
(about 22,000 lines). **Junie and Air took measured, bounded jobs**: tests, audits, a clean-clone run, a red-team of
our data guard and code reviews. Their results were reviewed before anything was kept. **WebStorm** supplied the
project settings and the inspection gate. Every JetBrains run is in the ledger,
[`docs/jetbrains/SESSIONS.md`](jetbrains/SESSIONS.md), with its brief, log, minutes and credits.

```mermaid
flowchart TB
  U["Human user<br/>product decisions, sign-ins, publishing"]
  L["Lead: Claude Code session<br/>SPEC, contract, merges, review of every result"]
  subgraph CC["Claude Code sub-agents (strict file ownership)"]
    A["A pipeline, metrics"]
    B["B map, Board"]
    C["C counters, calls, backtest"]
    D["D app shell, brief, PDF"]
    E["E QA: leak guard, e2e, shots"]
  end
  subgraph JB["JetBrains"]
    AIR["Air CLI gateway<br/>JetBrains AI credits"]
    J["Junie CLI<br/>J1–J6 bounded tasks"]
    R["Claude agent via Air<br/>A1–A3 read-only reviews"]
    W["WebStorm 2026.3.1<br/>.idea, .run, inspector"]
  end
  U -- "sign-ins, approvals" --> L
  L -- "brief + file ownership" --> CC
  CC -- "proposals/*.md" --> L
  L -- "brief Jn.md" --> AIR
  AIR --> J
  AIR --> R
  J -- "JSON log + report" --> L
  R -- "review" --> L
  W -- "603 → 497 findings" --> L
```

## The ledger in numbers (17–18 Dec 2026)

| | Runs | Minutes | JetBrains AI credits | What came back |
|---|---|---|---|---|
| Junie through Air | 7 (smoke + J1–J6) | 16.7 | 2.22 | 10 tests, 5 leak-guard holes closed (4 by Junie, 1 found in review), 2 audits (111 and 26 items), 5 a11y fixes proposed, 1 Windows-only failure found |
| Claude agent through Air | 3 reviews | 5.6 | 1.14 | 27 findings, each checked in the source: 4 fixed in the leak guard, 3 latent replay bugs, the rest sent to their owners |
| Junie in Air inside WebStorm | 1 (I1) | 5.5 | separate workspace (JetBrains AI Ultimate) | 2 boundary tests; 1 fixed in review |
| WebStorm inspector | 2 (+1 discarded) | ≈ 8 | — | 603 → 497 findings |
| **Total** | **11 AI runs** | **27.8** | **3.36 of 10.00** on the Air CLI quota | |

Of the ~22,000 lines, about 200 come from Junie and were kept: the stats reference tests, the leak-guard fix and the two boundary tests of run I1.
That is under 1 %. We state it here rather than inflate it.

## How we split the work between agents

- **Claude Code builds, under strict ownership.** The lead wrote the specification (`SPEC.md`), the verified data
  facts (`DATA.md`) and the client contract. Five agents (A–E) each own a set of files (SPEC §12). A change in someone
  else's file is a written proposal in `proposals/<agent>.md`; the lead merges or answers it. By 17 Dec: 32 proposals
  from B, C, D and E.
- **Junie gets bounded jobs where a second agent adds the most:** work that needs a fresh pair of eyes or no
  knowledge of how the code came about.
  - J1: reference tests from published values.
  - J2: an audit of 111 ability names against the official list.
  - J3: an accessibility pass.
  - J4: a judge's clean clone on Windows.
  - J5: attacking our own data guard.
  - J6: checking the Method page against the spec.
  Each job is capped: 30–60 steps, Claude Sonnet 5.5 at medium effort, 30 minutes, 4 GB.
- **Air carries the runs.** Every Junie run and every review goes through `air agents run`, so it is billed to
  JetBrains AI credits and appears in the Air gateway log. Junie has no login of its own.
- **WebStorm holds the project settings and the gate.** The shared `.idea` sets up one module that excludes
  `public/data/`, the `CROSSREAD` inspection profile and 10 run configurations. The command-line inspector is the
  milestone gate.
- **The human does what only a human can:** product decisions, the JetBrains sign-ins, the repository and
  publication. He wrote no code.

## How we provided context

- **One brief per run, committed.** Junie's task text is always the same line: "Read
  `docs/jetbrains/junie/briefs/Jn.md` and carry out that task exactly." Each brief names the goal, the files Junie
  may touch, what "done" means (`npm run check`, tests, `git status`) and the report format. Project-wide rules sit in
  [`.junie/AGENTS.md`](../.junie/AGENTS.md): no GRID data, stack, commands, layout.
- **Reference data instead of web calls.** For J2 we fetched the official agent list once and reduced it to name,
  slot and description. Junie read that file and made no network calls.
- **A clean, data-free workspace.** Each run started in a fresh copy of the source tree with a git baseline commit,
  so its diff was exact. The copy had no `public/data/`, no build output and no starter data.
- **No personal config.** Claude reviews ran with an empty Claude config directory and read-only tools.

## How we reviewed and improved their changes

Every result went through four steps: re-derive, test, decide, record. Nothing a JetBrains agent wrote was merged
unread. Changes to files the lead does not own went to their owners as proposals.

### Worked example 1: J1, the statistics tests (0.19 credits, 1.7 min)

Junie wrote 9 tests in one file and said, in its own log:

> I recalled the Newcombe values from memory and did not look them up. I cross-checked them with a separate quadratic
> solve in a scratch command, not with the library. All 7 rows matched to 4 decimals.

The review recomputed all 11 Wilson bounds independently: all correct. Then it checked the citation. Newcombe's
Table I has four of the seven rows (81/263, 15/148, 0/20, 1/29); the other three were real Wilson values with the
wrong source. The fix:

```diff
-test('Wilson 95 %: Newcombe (1998), Table I, method 3', () => {   // 7 rows
+test('Wilson 95 %: Newcombe (1998), Table I, method 3', () => {   // the 4 published rows
+// Not in Newcombe's table: closed-form score bounds … solved as a quadratic in p outside this library
+test('Wilson 95 %: closed-form score bounds', () => {               // 0/29, 56/70, 9/10
```

To see whether the tests were worth keeping, we injected six bugs into the library, one at a time. Junie's tests
caught **6 of 6**; the old tests caught 4. The two bugs only Junie's tests catch: a sign error in lnGamma's reflection
branch and an off-by-one in the quantile.

### Worked example 2: J5, Junie attacks our leak guard (0.60 credits, 4.4 min)

The GRID licence forbids committing match data, and `tools/check-no-data.mjs` enforces that. We asked Junie to get
data-like files past it with made-up decoys. From its report:

> 23 synthetic decoy attempts … 13 of them got past it with 0 errors, and I fixed four holes in the guard.

The holes: feed lines in `.jsonl.txt`, `.md` or `.ts` files; gzip or zstd bytes under `.bin` or `.dat`; a base64
archive in code; `docs/Meta/` in another case. Junie wrote one test and a 33-line fix. The review applied it and
reused an existing regex instead of a copy. Then the reviewer tried a 24th decoy: feed lines renamed to `.png`.
**It passed**, because media files were never opened. So the next step was a failing test first:

```ts
test('red-team J5 review: data disguised under an image, font or PDF extension fails; real media pass', …
  ['archive-content feed.png', 'disguised-binary brief.pdf', 'disguised-binary lines.woff2']
```

The fix checks every media file against its file signature. Leak-guard tests now pass 12 of 12, and the real tree
gives 0 errors with the real-name fingerprints on.

### Worked example 3: I1, Junie in Air inside WebStorm (5.5 min)

The user opened WebStorm, signed in to Air and sent our brief for an open review item: two boundary tests for the
backtest (a training map at exactly t₀ must be left out; the alert needs six applicable rounds, not five). Junie wrote
both (+29 lines, no production code) but could not run them: the IDE had no Node on its PATH, and it said so. In
review, the first test passed and the second failed. The cause was in the test, not the product: the synthetic games
share one `agents` array, and the test changed it in place to make one round inapplicable, which moved the player off
Viper in every game. We replaced the array for that one game (one line), and both tests pass. Lesson: an agent that
cannot run its own tests hands over a draft, not a result; the review has to run them.

![Junie's summary in the Air tool window](jetbrains/air-ide/2026-12-18-2-junie-result.png)

### The other runs, in one line each

- **J2:** a script comparison reproduced Junie's audit exactly (3 raw mismatches, 11 gaps).
- **J3:** 5 a11y fixes were proposed; 2 were changed in review.
- **J4:** Junie's clean clone found that `npm test` fails on a default Windows git setup (CRLF fixtures). We
  reproduced it with a control clone. The macOS test could not have seen it.
- **J6:** 26 wording issues, 4 spot-checked, all valid.
- **Air reviews (Claude through Air, read-only):** A1 confirmed the backtest maths line by line and found 7 smaller spec
  drifts. A2 read the leak guard as it was before J5 and independently found most of the same holes, including
  the media-file one; 4 of its points led to further fixes. A3 found 3 latent robustness bugs in the rollback replay. None of them changes a published number,
  because all 2,047 maps pass the meta check.

## What went wrong

- **The inspector analysed stale files.** A rerun on the old IDE caches reported results for file contents that no
  longer existed. We discarded it and re-ran with an empty IDE system directory: 603 → 497.
- **Map labels raced the web font.** Labels were measured on a canvas before the font loaded, so they landed in the
  wrong place on first paint. The map now lays out again once the measured font faces arrive, and the PDF brief
  waits for them.
- **A false alarm on the Linux PDFs.** The first briefs rendered by the Pages workflow (Chrome on Ubuntu) looked
  letter-spaced after "l" in a zoomed check with headless Chromium's PDF viewer. The same files were clean in Firefox's
  pdf.js and embedded the same Barlow and Inter subsets as the Windows build, so it was the viewer, not the PDF.
  Lesson: check a rendering doubt in a second engine before changing the build.
- **Junie cited from memory.** The values were right but 3 sources were wrong. Since then, every reference value is
  re-derived in review.
- **A scratch copy caught another agent mid-change.** J3 reported a failing test that came from that half-finished
  change, not from Junie's work. Junie left the file alone, which was right; the test passes in the current build.
- **Our own mistakes:** two briefs asked for `node --test <folder>`, which Node 24 rejects. And one Air launch put
  the prompt after a list option, so it never started (0 credits).
- **Tooling on a window-less machine:** the WebStorm installer hangs there (we unpacked the official ZIP), and Junie
  needs a piped empty stdin.

## The data rule

GRID data never goes into a prompt or an output.

- Junie and Air only ever saw scratch copies without `public/data/` or starter files.
- The WebStorm module excludes `public/data/`, so the IDE index never holds it either.
- Every committed log and report passes the leak guard, with the real player-name and series-id fingerprints
  switched on.
- And the guard itself was red-teamed by Junie (example 2).
