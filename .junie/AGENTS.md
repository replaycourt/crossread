# CROSSREAD: brief for Junie

CROSSREAD is a VALORANT scouting app for Cloud9 (Sky's The Limit 2026 hackathon, Category 1). It lays an opponent's
defaults and Cloud9's own habits on one map and one clock and proves every call on real rounds. Read `SPEC.md` (product,
contract §4.2, metrics §5, tests §10, file ownership §12) before changing anything; `DATA.md` holds the verified data
facts.

## Hard rules

- **No GRID data in this repository, in prompts or in outputs.** The match data lives outside the project
  (`STL_DATA_DIR`). Never copy, print or commit `.zst`, `.jsonl`, `meta/` CSVs, `public/data/` or any per-round or
  per-event record. Tests use only the synthetic fixtures in `tests/fixtures/` (made-up teams and players).
- Work only on the files your task names. Anything else is a proposal in `proposals/junie.md` (file, change, reason).
- No new dependencies, no network calls at runtime, no sign-ins, no deploys.
- English for code, comments, identifiers and program output.

## Stack and commands

- Node 24, TypeScript 7 (strict, erasable syntax only: no enums, namespaces or parameter properties; `.ts` imports
  with extension), Vite 8, Preact 10 + @preact/signals.
- `npm run check` (tsc --build), `npm test` (node --test, concurrency 4), `npm run fixtures` (regenerate fixtures),
  `npm run dev -- --port <port from the task> --strictPort --bypass-lock` (Vite 8 refuses a second dev server in the same project without `--bypass-lock`), `npm run build`.
- Both `npm run check` and `npm test` must pass before you finish.
- Single test files run by name (`node --test src/shared/stats/stats.test.ts`); Node 24 does not take a folder.
- Task briefs live in `docs/jetbrains/junie/briefs/`; reports go where the brief says. Your run is logged in
  `docs/jetbrains/SESSIONS.md` and reviewed before anything is kept.

## Layout

- `src/shared/contract/` client contract (lead only), `src/shared/{metrics,stats,abilities}/` pure logic with tests.
- `pipeline/` data pipeline (stream, rollback replay, round model, checks), `tools/` scripts, `tests/fixtures/`
  synthetic GRID-schema feeds and meta tables.
- `src/client/` the app (screens: board, counters, backtest, brief, method).
