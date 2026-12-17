# CROSSREAD: day plan 15 Dec 2026 → 12 Jan 2027

Written 2026-12-14 (phase 0). Read with `SPEC.md` (product, §12 agents and ownership), `DATA.md`, `JETBRAINS.md`.

**Hard dates:** submission deadline **Tue 12 Jan 2027, 20:00 CET** (11:00 PT). **We submit Mon 11 Jan by 20:00 CET**;
Tue 12 Jan is buffer only. Hosted demo must stay up until at least Wed 3 Feb 2027 (end of judging).
**Other work on the same agents:** OpenGame (Floodkeep) last deploy Wed 17 Dec, entries close 19 Dec; Codegeist
Tue 22 Dec. Until 22 Dec CROSSREAD runs with one or two agents (pipeline, tooling); the full five-agent build starts
Wed 23 Dec. Heavy runs: dev node 2 slots (16 cores), office-pc 4 slots (32 cores).

## Milestones

| # | Date (20:00 CET) | Milestone | Done when (measured, not claimed) |
|---|---|---|---|
| M0 | Tue 15 Dec | Phase 0 accepted, project scaffolded | SPEC/DATA/JETBRAINS/PLAN reviewed by the lead; `build/` has package.json, tsconfig, Vite, empty screens, `npm run check` and `npm test` green; VALORANT part of the starter repo cloned to `ideas/.tmp/stl-hackathon-2026-grid-starter` (sparse, ≈ 1.03 GB) |
| M1 | Mon 21 Dec | **Data pipeline done** | `prep --scope all` runs on the whole corpus; 2,047/2,047 usable maps pass the meta checks; shards for the Cloud9 scope within budget; outlines for 13 maps; landing model card for 5 Hz and 1 Hz; FlyQuest Red / Cloud9 GC hero numbers re-computed; contract frozen |
| M2 | Mon 28 Dec | **Board v1** | Board renders the featured matchup from real shards with all layers, round clock, collision clock, Read and three calls; screenshots at 1920×1080 and 1366×768 side by side with the mockup; picker and routes work |
| M3 | Sat 2 Jan | **Counters + Backtest** | Counter cards with receipts and calls; frozen-brief backtest for the five featured matches; corpus calibration figure inside 75–85 % (or the model fixed); deviation replay on 20 Jul |
| M4 | Tue 5 Jan | **Feature freeze + hosted demo live** | Brief preview, print and pre-rendered PDFs; Method page; public repo created and Pages workflow deployed (user approval); demo opens in < 2 s on the Mac nodes; leak guard green |
| M5 | Fri 8 Jan | **Release candidate** | QA pass (bugs list closed or deferred), perf and a11y targets met, VALORANT wording review done, JetBrains evidence complete, README + AI_WORKFLOW.md written |
| M6 | Sat 10 Jan | **Video final** | < 3:00 MP4 approved by the user; uploaded to YouTube (public) by the user |
| M7 | Mon 11 Jan | **Submitted** | Devpost form submitted (user), confirmation screenshot; demo and repo links re-checked from a Mac node |

## Day by day

| Day | Work (agent) | User |
|---|---|---|
| Tue 15 Dec | Lead: review phase 0, scaffold (package.json, tsconfig, Vite, Preact, `.gitignore`, `.idea` shared files, `.run/`, `.junie/AGENTS.md`), clone the starter (VAL sparse). A: index + usable-map rule + streaming pool skeleton | JetBrains one-time steps 1–7 (JETBRAINS.md §5, ≈ 15 min) |
| Wed 16 Dec | A: rollback replay + round model, tests on synthetic fixtures; lead: first Junie CLI run (J1 stats test vectors) to prove headless login | — |
| Thu 17 Dec | A: meta checks over all maps, fix outliers; first full-corpus run on office-pc (timing) | — (OpenGame deploy day) |
| Fri 18 Dec | A: geometry (outlines, callouts, sites), plant-site and zone inference, buy types (check thresholds) | — |
| Sat 19 Dec | A: supplement join, ability catalogue (J2 audit by Junie), landing calibration 5 Hz | — (OpenGame closes) |
| Sun 20 Dec | A: landing calibration 1 Hz on VCT 2025, model card; baselines; first shards | — |
| Mon 21 Dec | **M1.** A: shard writer + contract tests + hero numbers; lead freezes `src/shared/contract/` | — |
| Tue 22 Dec | Buffer for M1 (Codegeist day). D: tokens, fonts, shell skeleton on fixtures | — (Codegeist) |
| Wed 23 Dec | Full build starts. B: transform + outline + callouts + scale bar. C: pattern selection + frozen brief. D: shell, routes, picker, scope panel. E: leak guard, e2e harness, screenshot loop | — |
| Thu 24 Dec | B: layers, setups, halos, tooltips. C: Beta-Binomial scoring + calibration runner (A runs it in prep). D: shared components (tiles, bars, tables). E: fixture e2e green | — |
| Fri 25 Dec | B: round clock + playback, collision box. C: calls engine + templates. D: Board side panels (Read, collision clock, calls) with B | — |
| Sat 26 Dec | B+D: Board layout at three sizes, mockup comparison round 1. C: Counters cards (bars, mini-map via B's API). A: calibration run over the corpus | — |
| Sun 27 Dec | B: receipts drawer, pins, pan/zoom. C: receipts tables. E: first visual review vs mockups, bug list | — |
| Mon 28 Dec | **M2.** Fix list from E; lead review of Board copy and numbers | Glance at Board screenshots (optional) |
| Tue 29 Dec | C: Backtest screen (forecast table, bands). D: Brief preview + print CSS. E: perf budget checks | — |
| Wed 30 Dec | C: "what changed", rounds strip, deviation replay. D: `pdf.mjs`, A4/Letter. Lead: dry run of the Pages workflow steps on the dev node (sparse clone, prep, build; no repo, no publish) | — |
| Thu 31 Dec | C: featured backtests ×5 + model-check line. D: Method page. E: a11y pass (Junie J3 proposal) | — |
| Fri 1 Jan | B/C/D: fixes from review; A: hero numbers reconciled with concept phase, documented | — |
| Sat 2 Jan | **M3.** Lead review of every number on screen against `docs/qa/` counts | **Approve public repo `replaycourt/crossread` + GitHub Pages via Actions** (we create it) |
| Sun 3 Jan | Lead: publish repo (leak guard first), first Pages deploy; E: clean-clone test on a Mac node (Junie J4) | — |
| Mon 4 Jan | All: polish round (motion, empty states, thin-data hatching), JetBrains: Air CLI review runs on backtest and pipeline | — |
| Tue 5 Jan | **M4 feature freeze 20:00.** Hosted demo re-deployed; E: full QA run | — |
| Wed 6 Jan | E: bug bash; owners fix. Lead: video script v1, storyboard from real screens | Read the video script (10 min) |
| Thu 7 Jan | Fixes; VALORANT wording review (ability names, callouts, call phrasing); README, AI_WORKFLOW.md, Devpost text drafts | Air-in-WebStorm session for the workflow story (20 min, recorded; JETBRAINS.md §3.4) |
| Fri 8 Jan | **M5 release candidate.** Final deploy; video capture from the RC (headless Edge, OpenGame media tools) | — |
| Sat 9 Jan | Video edit v1 (captions, end card), screenshots for Devpost; buffer for late bugs | Review video v1; choose voice (own voice or text-to-speech) |
| Sun 10 Jan | **M6.** Video v2 with the chosen voice; bonus video/case study final | Approve video; **upload to YouTube (public)** and send the link |
| Mon 11 Jan | **M7.** Final link check from macOS; Devpost texts final | **Fill and submit the Devpost form** (we prepare every field; ≈ 20 min) |
| Tue 12 Jan | Buffer until 20:00 CET (only fixes the user approves; the submission cannot change after the deadline) | — |

## Buffer and cut list

- Buffers: Tue 22 Dec (pipeline), Fri 1 Jan (features), Sat 9 Jan afternoon (polish), Tue 12 Jan (submission).
- If late, cut in this order: geometry-aware landing (stretch) → pre-rendered PDFs (print route stays) → VCT mode in
  the hosted demo (stays in local mode) → deviation replay (static alert card) → pan/zoom. Never cut: the hero
  backtest, n/N everywhere, the calibration line, the hosted demo, the JetBrains evidence.

## What the user must do, and when

| When | What | Time |
|---|---|---|
| Tue 15 Dec | JetBrains one-time steps (WebStorm install and sign-in, data-sharing off, MCP server on, Junie and Air login in the browser) | ≈ 15 min |
| by Sat 2 Jan | Approve the public repo `replaycourt/crossread` (MIT) and GitHub Pages via Actions; we create and push it | 2 min |
| Wed 6 Jan | Read the video script | 10 min |
| Thu 7 Jan | One recorded Air session in WebStorm for the workflow story (we guide) | 20 min |
| Sat 9 Jan | Review video v1, pick the voice | 15 min |
| Sun 10 Jan | Approve the final video and upload it to YouTube as public | 10 min |
| Mon 11 Jan | Submit on Devpost (texts, links, category 1, the JetBrains question "Yes") | 20 min |
| after 3 Feb | Decide whether the demo stays online | — |

## Video (< 3:00, Presentation is 20 %)

0:00 the problem (Cloud9 GC lost Haven 9–13 to FlyQuest Red; 3–9 on attack) → 0:20 Board: their defaults × your first
contact, the collision at A → 0:55 Counters with receipts → 1:25 Backtest: "would it have called 20 July?" (9 of 12
forecasts held; the 3 misses are the read) and the calibration line (81 % of 10,030 forecasts inside their 80 % band) → 2:05 Brief PDF in one click → 2:25 how it is built (GRID data, landing model with honest halos,
WebStorm + Air + Junie) → 2:45 end card with demo URL. Real screens only, captured from the release candidate.

---

## Deutsche Zusammenfassung

- **Termine:** Abgabe spätestens Di 12.01.2027, 20:00 Uhr; wir reichen Mo 11.01. ein. Bis 22.12. läuft CROSSREAD
  nur mit ein bis zwei Agenten (Datenstrecke, Werkzeuge), weil OpenGame und Codegeist noch laufen; ab 23.12. bauen
  fünf Agenten.
- **Meilensteine:** Datenstrecke fertig 21.12. · Board 28.12. · Counters und Backtest 2.01. · Funktionsstopp und
  öffentliche Demo 5.01. · Release-Kandidat 8.01. · Video 10.01. · Einreichung 11.01.
- **Von dir gebraucht:** am 15.12. etwa 15 Minuten für die JetBrains-Einrichtung (WebStorm installieren und anmelden,
  Datenweitergabe aus, MCP-Server an, Junie und Air einmal im Browser anmelden); bis 2.01. die Freigabe für das
  öffentliche Repo und GitHub Pages; am 7.01. eine kurze aufgezeichnete Air-Sitzung; am 9./10.01. Video ansehen,
  Stimme wählen und auf YouTube hochladen; am 11.01. das Devpost-Formular absenden (alle Texte bereiten wir vor).
