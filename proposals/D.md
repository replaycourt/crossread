# Proposals from D (app shell, shared UI, brief and PDF)

Contract reviewed: `src/shared/contract/index.ts` **0.2.0-m1**, from the shell's needs (picker SPEC §2.1, scope rail
§2.2, states §2.7, brief §2.5, Method §2.6), against the real Cloud9-scope build in `public/data/` (63 teams, 439
shards). Verdict: **the shell runs on the contract as it is**; D-1 and D-2 remove a workaround, D-3 is the one gap
the Method page and the Backtest's model-check line cannot fill without, D-4 is build plumbing.

What the shell takes from where (no change needed): picker depth badges = `IndexTeam.maps[m].era/all/rounds`; home
choices and local mode = `Index.scope`; featured row = `Index.featured`; roster era = `IndexTeam.lineup` +
`eraStart` + `ShardGame.lineup/agents/date` through `rosterEra` (`src/client/app/select.ts`); evidence = `ShardGame`
`opp/patch` of the in-scope rounds; rounds chips = `ShardRound.buy`; landing card = `ModelCard.entries`
(`hz`, `method`, `pairs`, `p50`, `p80`); mode chip date = the home shard's game with the featured `backtest` key;
"outside the hosted scope" = 404 on `t/<team>/<map>.json`.

---

## D-1 · contract (optional field) · `FeaturedMatchup.side` (same as B-2)

**File:** `src/shared/contract/index.ts`, `FeaturedMatchup`; writer in `pipeline/` (A).
**Why:** the default view of a bare URL and every featured chip in the picker must open on the side of the story
(FlyQuest Red defending haven; the :3 and SEN Otters splits may be the other half). The shell defaults to `'def'`
today (`src/client/app/data.ts`, `scopeDefaults`).
**Diff sketch:** `/** Opponent's side the view opens on (the backtest half when there is one). */ side?: Side;`
Shell change after the merge: one line in `data.ts` (`side: f.side ?? 'def'`) and in the picker's featured row.

## D-2 · contract (optional field) · head-to-head dates in the index

**File:** `src/shared/contract/index.ts`, `Index`; writer `pipeline/` (A).
**Why:** SPEC §2.1 sorts the opponent list by "faced Cloud9 most recently". The index has no meetings, so the picker
loads all of the home team's shards when it opens (Cloud9 GC: 8 files, ≈ 1.1 MB raw) just to read `games[].opp/date`.
**Diff sketch:**
```ts
export interface Meeting { home: string; opp: string; map: MapId; date: string; key: string; result: [number, number] }
/** Every map of the home teams (Cloud9 79, Cloud9 GC 3429; in scope 'all' every team) against each opponent. */
meetings?: Meeting[];
```
(≈ 70 rows in the Cloud9 scope.) The picker reads it when present and keeps the shard fallback otherwise.

## D-3 · contract (new file) · `data/calibration.json` for the corpus calibration (SPEC §7.3)

**File:** `src/shared/contract/index.ts` (new type), writer = C's calibration runner inside A's `prep`.
**Why:** the Method page shows the calibration figure (forecasts inside their 80 % band, by predicted probability,
plus the log score against the league baseline) and the Backtest screen's "Model check" line quotes the same numbers.
No type or file carries them yet; both screens must read one file so the numbers can never differ.
**Diff sketch:**
```ts
export interface CalibrationBin { lo: number; hi: number; forecasts: number; inside: number }
export interface Calibration {
  builtAt: string;
  /** Central band of the predictive Beta-Binomial (0.8; 0.9 as an option). */
  band: number;
  /** Eligible targets (team, map) with ≥ 40 training rounds on the side, and their maps. */
  targets: number; maps: number;
  forecasts: number;
  /** Forecasts whose actual count fell inside the band. */
  inside: number;
  /** Mean log score per forecast: the model vs the league-baseline forecaster on the same patterns. */
  logScore: { model: number; baseline: number };
  /** Reliability: forecasts binned by predicted share, with how many landed inside. */
  bins: CalibrationBin[];
  /** Same split by pattern kind (utility habit, Operator, first kill, no plant, round win, collision). */
  byKind: Record<string, { forecasts: number; inside: number }>;
}
```

## D-4 · build (lead) · the test project must reference the client project (same as B-4)

**File:** `tsconfig.test.json`. D's pure modules have tests too (`src/client/app/route.test.ts`, `select.test.ts`,
`src/client/ui/format.test.ts`, `evidence.test.ts`, `tokens.test.ts`; 16 tests, green under `npm test`), and
`tsc --build` reports TS6307 for them exactly as for B's. B's diff (add `{ "path": "./tsconfig.client.json" }` to
`references`) fixes both.

## D-5 · stats (A) · one Wilson for everyone

`src/client/ui/format.ts` has `wilson(n, N, z)` (tested against published values) so the components can fill a
missing interval; B keeps its own copy in `screens/board/stats.ts`. When `src/shared/stats/` exists, D re-exports it
from `ui/format.ts` and both copies go. Same API as B-5: `wilson(n, N, z = 1.96): [lo, hi]`.

## D-6 · thresholds (A or C) · SPEC §5.1 as shared code

`src/client/ui/evidence.ts` implements ranked / thin / hidden and "lead, not proof" (`evidenceLevel`, `overlaps`) for
the components' hatching. C's calls engine and the backtest's pattern selection apply the same rule; it belongs in
`src/shared/metrics/thresholds.ts` (A) or `src/shared/calls/` (C). D then imports it and deletes its copy.

---

## Notes for B and C (no merge needed)

- **Shell API:** `src/client/ui/README.md`; live component sheet at `#/kit`.
- **Tokens:** every name B listed in B-7 now exists in `src/client/styles/tokens.css`. One value differs from the
  mockup on purpose: `--ink-4` is `#748296` (mockup `#566273` fails WCAG AA for text on `--panel`, 2.9:1); the old
  value lives on as `--ink-5` for ticks and lines. Fallbacks like `var(--ink-4, #566273)` should drop the fallback.
- **B-8 done:** `.frame` is `height: 100dvh`, `main.screen` has a definite height (`min-height: 0; overflow: auto`) and
  padding `--page-top --page-x 0`; a screen can use `height: 100%`.
- **Store:** `src/client/app/router.ts` is now a shim over `store.ts`. Writing the hash with
  `history.replaceState` directly bypasses the store (the route signal does not see it); use
  `setScope({ t }, { replace: true })` / `setParams({...}, { replace: true })`. `matchup.value` gives both teams cut to
  the scope (`TeamScope`), so screen-local loaders (`screens/board/data.ts`) and scope cuts can go.
- **Screens load lazily** (`src/client/app/screens.tsx`): a screen module that fails to import shows an error panel
  in its own area instead of a blank app.

---

## Lead answers (17 Dec)

- **D-1 merged** as `FeaturedMatchup.side` (opponent's round-1 side; FlyQuest Red haven `def`, :3 split `atk`,
  SEN Otters split `atk`, Sentinels lotus `atk`, G2 lotus `def`).
- **D-2 merged** as `Index.meetings` (`Meeting`: home 79/3429, opp, map, date, key, result; newest first; 66 rows in
  the Cloud9 scope).
- **D-3 merged** with C-1: the file is `data/calibration.json` with C's `CalibrationSummary` (re-exported by the
  contract: forecasts, maps, targets, `share80`, `expected80`, 90 % figures, coverage curve, log score, `byKind`).
  Please read that shape instead of the sketched `Calibration`; Method page and Backtest read the same file.
- **D-4 merged** (same as B-4).
- **D-5 done**: `src/shared/stats/wilson.ts` (`wilson`, plus `evidence`/`overlaps` = SPEC §5.1 thresholds, D-6). Please
  re-export from `ui/format.ts` / `ui/evidence.ts` and drop your copies.

## D's follow-up to the lead answers (17 Dec)

- D-1 used: the bare URL and the picker's featured chips open on `FeaturedMatchup.side`; `tools/pdf.mjs` prints each
  featured brief on that side.
- D-2 used: the picker sorts and labels "met Cloud9 GC 20 Jul · pearl" from `Index.meetings`; it no longer loads the
  home team's shards.
- D-3 used: the Method page reads `data/calibration.json` through C's `calibration` signal and draws C's
  `CalibrationFigure`; until prep writes the file it says so.
- D-5 / D-6 done: `ui/format.ts` `wilson()` and `ui/evidence.ts` (`evidenceLevel`, `overlaps`, the RANK_* constants)
  are now thin adapters over `src/shared/stats/wilson.ts` (tuple API kept for the components); D's copies are gone.

## D-7 · B · collision clock styles travel with the component

**Files:** `src/client/screens/board/CollisionClock.tsx` (or `parts.tsx`), B.
**Why:** the clock's classes (`.cc-*`) live in `board.css`, which only `BoardScreen.tsx` imports. The Brief renders
`BoardCollisionClock` in its own chunk, so it imports `../board/board.css` itself today (`BriefScreen.tsx`, marked
D-7). Importing the CSS from the component (or a `clock.css` next to it) makes every user get the styles.
**Diff sketch:** `import './board.css';` at the top of `CollisionClock.tsx`; D then drops its import.

## QA items from E (docs/qa/bugs.md), D's status

- D-1 footer: the full disclosure (SPEC §8.4 text) is shown on every screen, wrapping to a second line; nothing is cut.
- D-2 top bar 1366: side labels ("ATK × DEF") and the mode chip ("Rematch" / "Backtest 20 Jul") stay visible.
- D-3 contrast: `--ink-4` is now `#7d8b9c` (≥ 4.6:1 up to `--raised`), `--ink-3` `#8f9cad`.
- D-4: `.btn.primary` fill `#2b6cbd` (5.3:1 white); dim cells in marked rows use `--ink-3`.
- D-5: no 404 on the Brief: pre-rendered PDFs are linked only when `tools/pdf.mjs` listed them in `index.html`.
- D-6: Brief pages fit A4 and Letter: map sized to its slot after fonts load, text boxes step their type down until
  nothing is cut, and `tools/pdf.mjs` fails on any element that leaves its sheet or is cut (all 10 featured PDFs clean,
  2 pages each, 0.84–1.02 MB).
- B-10: the scope rail fits 1920×1080 with the Landing-model card fully visible (chips in two rows, era switch as a
  segmented control in the card head, tighter spacing).
- QA hooks: `data-screen`/`data-state` on Brief, Method (and `#/kit`); `data-qa` topbar, matchup, picker, picker-team,
  map-chip, mode-chip, scope, roster-era, evidence, layers, round-filter, landing-model, brief-page, download-pdf,
  method, footer. `qaState(matchup.value)` (app/matchup.ts) gives B and C the same state mapping.
