# How CROSSREAD was built: AI agents and JetBrains tools (draft, 17 Dec 2026)

This is the honest split of the work. It will be completed with final numbers at the release candidate.

## The team

- **One human** decides product, scope and everything that touches accounts (repository, publication, sign-ins). He
  did not write code.
- **Claude Code agents** wrote the code, the documents and the tests:
  - a **lead** agent: specification (`SPEC.md`), verified data facts (`DATA.md`), plan, scaffold, the client contract
    (`src/shared/contract/`), merges and reviews;
  - five **role agents** with strict file ownership (SPEC §12): **A** data pipeline and metrics, **B** map renderer and
    Board, **C** counters, calls and backtest, **D** app shell, brief and PDF, **E** QA (leak guard, e2e, screenshots,
    performance);
  - short-lived helper agents for bounded research (JetBrains sign-in paths, the ability catalogue, the outline
    geometry), each with a written brief and its own files.
- **JetBrains tools** are part of the loop, not decoration: WebStorm is the project IDE and the quality gate, Air routes
  agent runs through JetBrains AI, Junie takes bounded tasks with reviewable transcripts.

## How the agents worked together

- **Ownership, then proposals.** Every file has one owner. A change in someone else's file is a proposal in
  `proposals/<agent>.md` (file, change, reason, diff sketch); the lead merges it or answers it in the same file. The
  contract changes only this way. By 17 Dec: proposals from B (12), C (8), D (6) and E (6) answered; contract 0.3.0.
- **Measured, not claimed.** Every milestone ends with counts in `docs/qa/` (pipeline M0/M1 reports, e2e, performance,
  visual review). Example: the first corpus run failed 14 of 2,047 maps; the cause (round restarts without rollback
  events) became a rule in the replay, and the next run passed all 2,047.
- **Synthetic fixtures only in the repository.** Tests run on made-up GRID-schema feeds; real-data checks run locally
  and skip in CI. The leak guard (`npm run check:data`) runs before every hand-off, in CI and before publication.
- **Heavy work under a cap.** Corpus runs, builds and test suites run with memory and time limits and a per-machine
  slot count, so parallel agents do not starve each other.

## What the JetBrains tools did

| Tool | Use in CROSSREAD | Evidence |
|---|---|---|
| WebStorm 2026.3 | project settings shared in `.idea/` (inspection profile `CROSSREAD`), run configurations for every task in `.run/`, command-line inspector as a milestone gate, MCP server for agents while the IDE runs | `.idea/`, `.run/`, `docs/jetbrains/SETUP.md` |
| Air (CLI) | signs agent runs in with JetBrains AI and launches Junie (`air agents run junie`); analytics off | `docs/jetbrains/SETUP.md` |
| Junie | bounded, read-heavy tasks with a project brief (`.junie/AGENTS.md`): test vectors, ability-catalogue audit, accessibility pass, clean-clone run, leak-guard review, Method wording check | `docs/jetbrains/junie/*.json` |

Budget reality: JetBrains AI gives 10 credits per 30 days on this account; a small Junie task costs about 0.2 credits.
So Junie gets small, high-value tasks with transcripts, and the bulk of the code stays with the Claude Code agents. We
say so here rather than inflate it.

## What went wrong and what we changed

- GRID's rollback events name the event they undo (`revertedEventId`); the phase-0 notes had matched by type, actor and
  target. The pipeline now uses the id and keeps the heuristic as a fallback (never needed on the corpus).
- 50 round attempts were restarted without any rollback event; rebuilt rounds then exceeded the score. Fixed by
  dropping winnerless attempts and renumbering.
- `meta/games.csv` gives each team's side at the *end* of a map, not the start; a featured view briefly opened on the
  wrong side. Sides now always come from round 1 of the rebuilt rounds.
- Three agents had written their own Wilson interval; one shared statistics library now serves all.
- The plain Jeffreys forecast was too narrow on the corpus (71 % inside the nominal 80 %); C added the map-to-map
  spread and the calibration moved to 81 %.
- Tooling: the WebStorm silent installer hangs in a window-less service session (we unpacked the official ZIP); Junie
  needs a piped stdin there; Vite 8 needs `--bypass-lock` for parallel dev servers.

## Numbers (to be updated at release)

- Corpus: 857 series, 2,047 usable maps, 41,893 rounds rebuilt; all pass the meta checks; full prep in about 4 minutes.
- Tests: 172 (unit, contract, backtest, fixtures), plus local real-data checks.
- Hero backtest: 9 of 12 forecasts held; corpus calibration 81.2 % inside the 80 % band.
