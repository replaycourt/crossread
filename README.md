# CROSSREAD

**VALORANT scouting for Cloud9.** CROSSREAD lays the opponent's defaults and Cloud9's own habits on one map and one
clock, shows where the two collide, and proves every call on real rounds.

Built for the Cloud9 × JetBrains hackathon "Sky's The Limit" 2026, Category 1 (VALORANT / Game Changers).

**Hosted demo:** <https://replaycourt.github.io/crossread/> (GitHub Pages; opens on Cloud9 GC vs FlyQuest Red, Haven, no login).

| Board | Counters | Backtest |
|---|---|---|
| ![Board](shots/latest/1920x1080/board.png) | ![Counters](shots/latest/1920x1080/counters.png) | ![Backtest](shots/latest/1920x1080/backtest.png) |

## What it does

- **Board:** their utility with estimated landing points and honest error halos, your first contacts, plants and
  their Operator angles on a map drawn from recorded positions, filtered by a round clock; "The Read" and three calls
  for the rematch, every number with n/N and a 95 % interval.
- **Counters:** how their side has lost, with the receipts (date, opponent, round, round time) behind every bar.
- **Backtest:** would the brief have called the match? The brief is frozen and hashed from the training data only,
  then scored on the real rounds. Cloud9 GC vs FlyQuest Red, Haven, 20 Jul 2026: **9 of 12 forecasts held**; the 3
  misses are exactly what FlyQuest Red changed against Cloud9 GC. Over the whole corpus, 81.2 % of 10,030 forecasts
  land inside their 80 % band.
- **Brief · PDF:** a two-page print brief from the same numbers.
- **Method:** every definition, the landing model card and the calibration figure.

Thin samples are hatched and never ranked; Game Changers teams are first-class; only the current roster era counts.

## Run it locally on all 857 series

Requirements: Node 24 and git. The data stays in its own clone next to this repository and is never copied into it.

```bash
# 1. the official starter data, next to this repository (about 1 GB of VALORANT files)
git clone --filter=blob:none --sparse https://github.com/cloud9esports/stl-hackathon-2026-grid-starter.git
cd stl-hackathon-2026-grid-starter && git sparse-checkout set val val-ability-supplements meta && cd ..

# 2. this repository
cd crossread
npm ci
npm run prep -- --data ../stl-hackathon-2026-grid-starter --scope all    # about 4 min with 4 threads
npm run dev                                                             # http://127.0.0.1:5180/
```

`prep` streams every feed (zstd, built into Node 24), applies GRID's rollbacks, rebuilds every round, checks all
2,047 usable maps against the starter's `meta/` tables (rounds, scores, winners, agents: all pass), calibrates the
landing model and writes the app's data to `public/data/` (git-ignored). `--scope cloud9` builds the smaller hosted
scope (Game Changers NA, VCT Americas 2025, Masters Toronto).

## Checks

```bash
npm run check        # TypeScript project references
npm test             # unit, contract and backtest tests on synthetic fixtures (real-data checks run with STL_DATA_DIR)
npm run check:data   # leak guard: no GRID file, extract or per-event record in the tree or the build
```

CI runs the same on every push (`.github/workflows/ci.yml`); the Pages workflow (`pages.yml`) builds the hosted demo
from a sparse clone of the starter at a pinned commit and publishes it only as a Pages artifact.

## Data and disclosure

Match data: GRID esports data from the Sky's The Limit 2026 hackathon starter (feeds © GRID eSports GmbH and Riot
Games; supplements © Cloud9), used under the hackathon data licence; aggregated. Map outlines drawn from recorded
positions (no game art). Callout names and map coordinates: valorant-api.com community data. VALORANT is a trademark of
Riot Games, Inc. Not endorsed by Riot Games.

This repository contains code, synthetic test fixtures (made-up teams and players), documentation, screenshots and
aggregate numbers only. No GRID file, extract or derived per-round data is committed; the leak guard enforces it.

## JetBrains tools

- **WebStorm 2026.3** is the project IDE: shared inspection profile (`.idea/inspectionProfiles/CROSSREAD.xml`), run
  configurations for every task (`.run/`), the command-line inspector as a gate, and its MCP server for our agents.
- **JetBrains Air** (CLI) routes agent runs through JetBrains AI.
- **Junie** runs bounded, reviewable tasks through Air with the project brief in `.junie/AGENTS.md`; transcripts in
  `docs/jetbrains/junie/`.

Setup and evidence: [`docs/jetbrains/SETUP.md`](docs/jetbrains/SETUP.md); how the work was split between our agents
and the JetBrains tools: [`docs/AI_WORKFLOW.md`](docs/AI_WORKFLOW.md).

## Layout

| Path | Contents |
|---|---|
| `pipeline/` | data pipeline: streaming, rollback replay, round model, supplement join, landing calibration, outlines, shards, checks |
| `src/shared/` | client contract, metrics, statistics, ability catalogue, backtest, calls |
| `src/client/` | the app (Preact + Vite): map renderer, Board, Counters, Backtest, Brief, Method |
| `tests/fixtures/` | synthetic GRID-schema feeds and meta tables (generated by `tools/make-fixtures.ts`) |
| `tools/` | fixtures, QA tools (leak guard, e2e, screenshots, performance) |
| `docs/` | QA reports, JetBrains evidence, AI workflow |
| `SPEC.md`, `DATA.md`, `JETBRAINS.md`, `PLAN.md` | specification, verified data facts, tooling plan, schedule |

## License

Code: MIT (see `LICENSE`). The match data is not part of this repository and is licensed separately by its owners.
