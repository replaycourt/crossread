# CROSSREAD

**VALORANT scouting for Cloud9.** CROSSREAD lays the opponent's defaults and Cloud9's own habits on one map and one
clock, shows where the two collide, and proves every call on real rounds.

Built for the Cloud9 × JetBrains hackathon "Sky's The Limit" 2026, Category 1 (VALORANT / Game Changers).

**Hosted demo:** <https://replaycourt.github.io/crossread/> (GitHub Pages; opens on Cloud9 GC vs FlyQuest Red, Haven, no login).

**Demo video (2:53):** <https://www.youtube.com/watch?v=jWp-siZpb3E>

| Board | Counters | Backtest |
|---|---|---|
| ![Board](shots/latest/1920x1080/board.png) | ![Counters](shots/latest/1920x1080/counters.png) | ![Backtest](shots/latest/1920x1080/backtest.png) |

## Built with JetBrains

Index for judges: [`JETBRAINS.md`](JETBRAINS.md). Every run is in the ledger
[`docs/jetbrains/SESSIONS.md`](docs/jetbrains/SESSIONS.md) with brief, log, minutes, AI credits and a review verdict.
The case study is [`docs/AI_WORKFLOW.md`](docs/AI_WORKFLOW.md).

| Tool | What it did | Evidence |
|---|---|---|
| **WebStorm 2026.3.1** | Shared project settings: one module that keeps `public/data/` out of the IDE index, the `CROSSREAD` inspection profile and 10 run configurations. The command-line inspector serves as the quality gate: **603 → 497 findings** (13 classes fixed, 12 accepted with reasons). | [`.idea/`](.idea/), [`.run/`](.run/), [inspection before/after](docs/jetbrains/inspections/2026-12-17-lead.json) |
| **Junie** (CLI, run through Air) | **6 bounded tasks plus a smoke test**, each with a written brief, a JSON log and a review: stats reference tests (catch 6 of 6 injected bugs), an ability-name audit (111 entries), an a11y patch proposal, a Windows clean-clone run (found a real `npm test` failure), a leak-guard red-team (13 of 23 decoys got through; fixed) and a Method-page check against the spec. | [`docs/jetbrains/junie/`](docs/jetbrains/junie/) |
| **JetBrains Air** (CLI) | Routes every Junie run and **3 Claude code reviews** (backtest maths, leak guard, rollback replay) through JetBrains AI: 10 runs, 22 minutes, 3.36 of 10 credits. Plus one Junie session in Air inside WebStorm (18 Dec, [I1](docs/jetbrains/SESSIONS.md), [screenshots](docs/jetbrains/air-ide/)). | [`docs/jetbrains/air/`](docs/jetbrains/air/), [`air-ide/`](docs/jetbrains/air-ide/) |

Most of the code was written by Claude Code agents. Junie and Air did measured, reviewed jobs, and the documents say
so. There is no `.air/` folder, because Air in IDEs and the Air CLI do not create one.

## What it does

- **Board:** opens with one sentence, one place on the map and one call; "Show all the evidence" adds the rest: their utility with estimated landing points and honest error halos, your first contacts, plants and
  their Operator angles on a map drawn from recorded positions, filtered by a round clock; "The Read" and three calls
  for the rematch, every number with n/N and a 95 % interval.
- **Counters:** how their side has lost, with the receipts (date, opponent, round, round time) behind every bar. The
  Operator card says who holds it, on which buys, how early it duels (0–20 s, 20–40 s, later) and how often from a
  forward angle.
- **Backtest:** would the brief have called the match? The brief is frozen and hashed from the training data only,
  then scored on the real rounds. Cloud9 GC vs FlyQuest Red, Haven, 20 Jul 2026: **9 of 12 forecasts held**; the 3
  misses are exactly what FlyQuest Red changed against Cloud9 GC. Over the whole corpus, 81.2 % of 10,030 forecasts
  land inside their 80 % band.
- **Brief · PDF:** a two-page print brief from the same numbers.
- **Method:** every definition, the landing model card and the calibration figure.

Thin samples are hatched and never ranked; Game Changers teams are first-class; only the current roster era counts.

## Run it locally on all 857 series

Requirements: Node 24 (see `.nvmrc`) and git 2.25 or newer (for `--sparse`). The data stays in its own clone next
to this repository and is never copied into it. Run the commands from one parent folder:

```bash
# 1. the official starter data, next to this repository (VALORANT part only: about 1.2 GB download, 1.9 GB on disk)
git clone --filter=blob:none --sparse https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git
cd stl-hackathon-2026-grid-starter && git sparse-checkout set val val-ability-supplements meta && cd ..

# 2. this repository
git clone https://github.com/replaycourt/crossread.git
cd crossread
npm ci
npm run prep -- --data ../stl-hackathon-2026-grid-starter --scope all    # 2–4 min (4 threads; ~140 s on 16 cores)
npm run dev                                                             # http://127.0.0.1:5180/
```

`prep` streams every feed (zstd, built into Node 24), applies GRID's rollbacks, rebuilds every round, checks all
2,047 usable maps against the starter's `meta/` tables (rounds, scores, winners, agents: all pass), calibrates the
landing model and writes the app's data (about 200 MB) to `public/data/` (git-ignored). `--scope cloud9` builds the
smaller hosted scope (Game Changers NA, VCT Americas 2025, Masters Toronto).

## Checks

```bash
npm run check        # TypeScript project references
npm test             # unit, contract and backtest tests on synthetic fixtures
npm run check:data   # leak guard: no GRID file, extract or per-event record in the tree or the build
npm run build        # client build (CI builds it without data and runs the leak guard on dist/)

# the same tests plus the real-data checks, with the starter clone from step 1
STL_DATA_DIR=../stl-hackathon-2026-grid-starter npm test
# PowerShell: $env:STL_DATA_DIR = '../stl-hackathon-2026-grid-starter'; npm test
```

Without data, `npm test` runs in a few seconds and the leak guard prints "no starter data on this machine: name and
id rules skipped" (expected, as in CI). It finds the starter clone on its own when it sits next to this repository
(or via `STL_DATA_DIR`) and then also checks for real player names and series ids. `node tools/check-no-data.mjs
--dist dist` checks a build.

CI runs the same on every push (`.github/workflows/ci.yml`); the Pages workflow (`pages.yml`) builds the hosted demo
from a sparse clone of the starter at a pinned commit and publishes it only as a Pages artifact.

## Data and disclosure

Match data: GRID esports data from the Sky's The Limit 2026 hackathon starter (feeds © GRID eSports GmbH and Riot
Games; supplements © Cloud9), used under the hackathon data licence; aggregated. Map outlines drawn from recorded
positions (no game art). Callout names and map coordinates: valorant-api.com community data. VALORANT is a trademark of
Riot Games, Inc. Not endorsed by Riot Games.

This repository contains code, synthetic test fixtures (made-up teams and players), documentation, screenshots and
aggregate numbers only. No GRID file, extract or derived per-round data is committed; the leak guard enforces it.

## Layout

| Path | Contents |
|---|---|
| `pipeline/` | data pipeline: streaming, rollback replay, round model, supplement join, landing calibration, outlines, shards, checks |
| `src/shared/` | client contract, metrics, statistics, ability catalogue, backtest, calls |
| `src/client/` | the app (Preact + Vite): map renderer, Board, Counters, Backtest, Brief, Method |
| `tests/fixtures/` | synthetic GRID-schema feeds and meta tables (generated by `tools/make-fixtures.ts`) |
| `tools/` | fixtures, QA tools (leak guard, e2e, screenshots, performance) |
| `docs/` | QA reports, JetBrains evidence, AI workflow |
| `SPEC.md`, `DATA.md`, `JETBRAINS.md`, `PLAN.md` | specification, verified data facts, JetBrains evidence index, schedule |

## License

Code: MIT (see `LICENSE`). The match data is not part of this repository and is licensed separately by its owners.
