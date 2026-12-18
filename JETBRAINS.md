# CROSSREAD and JetBrains tools: what we used, and where the evidence is

This is the index for judges. Each claim below links to a file in this repository. The plan was written on 14 Dec 2026
(phase 0); since 17 Dec every plan item is marked **done**, **partly done** or **not done**. Nothing below is
planned work presented as done.

## 1. Evidence at a glance

| Tool | What it did in CROSSREAD | Measured | Evidence |
|---|---|---|---|
| **WebStorm 2026.3.1** | The project IDE settings, shared in the repository: one module that excludes `public/data/` (derived data never enters the IDE index), the `CROSSREAD` inspection profile, 10 run configurations. The command-line inspector served as a quality gate. | Inspection pass: **603 → 497 findings**. 13 classes fixed, 12 accepted with a reason. | [`.idea/`](.idea/), [`.run/`](.run/), [`docs/jetbrains/inspections/2026-12-17-lead.json`](docs/jetbrains/inspections/2026-12-17-lead.json) |
| **Junie** (CLI 26.12.2, run through Air) | Six bounded tasks (J1–J6) plus a smoke test. Each task had a written brief, a JSON transcript and a review by the lead. | **7 runs, 16.7 min, 2.22 credits.** Results: 10 new stats tests (they catch 6 of 6 injected bugs; the old tests catch 4), a 111-entry catalogue audit, 5 a11y fixes proposed, a clean-clone run on Windows that found 1 real failure, a leak-guard red-team, a Method-page wording check | [`docs/jetbrains/junie/`](docs/jetbrains/junie/) (briefs, logs, reports) |
| **JetBrains Air** (CLI 3.2.0) | Every Junie run and three Claude review runs go through Air and its JetBrains AI gateway (`air agents run …`). | **3 reviews, 5.6 min, 1.14 credits**; 27 findings, each triaged against the source (4 fixed, the rest sent to their owners). In all, AI runs used **3.36 of 10.00 credits**. | [`docs/jetbrains/air/`](docs/jetbrains/air/) |
| **The ledger** | One row per run: brief, log, minutes, AI credits before and after, result in numbers, files touched, review verdict | | [`docs/jetbrains/SESSIONS.md`](docs/jetbrains/SESSIONS.md) |
| **Case study** | How the work was split between agents, the context they got, how their changes were reviewed | | [`docs/AI_WORKFLOW.md`](docs/AI_WORKFLOW.md) |
| **Setup** | Exact install, sign-in and run commands on the dev machine (no secrets) | | [`docs/jetbrains/SETUP.md`](docs/jetbrains/SETUP.md) |

## 2. Plan against what happened (status 17 Dec 2026)

| Plan item (14 Dec) | Status | What happened |
|---|---|---|
| WebStorm as the project IDE with shared settings (`.idea`, inspection profile, `.run/`) | **done** | Installed per user from the official ZIP (SETUP.md). The profile is the default inspection set. |
| HTTP Client files (`http/`) to check the static data API | **not done** | No `http/` folder exists. The data files are validated against the contract in the unit tests and loaded by the e2e suite (`tests/e2e/`). |
| WebStorm MCP server as the gate before every agent hand-off | **not done** | The MCP server is enabled in the IDE settings, but it only works while the WebStorm GUI runs. The GUI would open a window on the user's screen, so it stayed closed during the build. The command-line inspector took the gate role instead, with one before/after pass so far. No `get_file_problems` call has been logged. |
| Command-line inspector at milestones | **done once** | 17 Dec: 603 → 497. A rerun on the old IDE caches analysed stale file contents; the after-run therefore used an empty system directory (details in the JSON note). |
| Junie J1–J6, bounded tasks with logs | **done** | All six ran on 17 Dec through `air agents run junie` (JetBrains AI credits). Junie never got a login of its own. Each run worked on a data-free scratch copy, and the lead reviewed every result. See SESSIONS.md. |
| Air CLI review runs (`air agents run claude -- -p …`, ≤ 10) | **done (3)** | Backtest scoring against SPEC §7, leak guard against SPEC §8.2, rollback replay. Each output comes with the lead's triage, point by point. |
| Air in WebStorm: one session with Junie and Claude side by side, with screenshots | **done, with Junie only** (18 Dec) | Run I1 in [`docs/jetbrains/SESSIONS.md`](docs/jetbrains/SESSIONS.md): the user started WebStorm, signed in to Air (workspace JetBrains AI Ultimate) and sent our brief; Junie (GPT-6.1 Terra) wrote two tests in 5.5 min. Screenshots in [`docs/jetbrains/air-ide/`](docs/jetbrains/air-ide/). Claude did not run side by side in the IDE. |
| `.air/` folder | **none, on purpose** | Air in IDEs and the Air CLI create no project folder (worktrees live in `~/.air/worktrees`). We do not hand-make one. |
| `.junie/rules/*.md`, `.junie/config.json` | **not done** | One brief, [`.junie/AGENTS.md`](.junie/AGENTS.md), was enough. Each task got its own brief in `docs/jetbrains/junie/briefs/`. |
| Qodana in CI | **not done** | Qodana's JS/TS linter (`qodana-js`) is Ultimate-only and needs a Qodana Cloud project token, i.e. an account. No Community linter covers TypeScript. Details are in the SESSIONS.md notes. |
| Submission form: "JetBrains IDEs with JetBrains Air?" | — | **"Yes"** since run I1: Air ran Junie inside WebStorm on a real task, in addition to the Air CLI runs, the IDE settings and the inspector. |

## 3. How the runs were made

- **One brief per run, in the repository.** Junie's task text is always the same short line: "Read
  `docs/jetbrains/junie/briefs/Jn.md` and carry out that task exactly." Air review prompts work the same way
  (`docs/jetbrains/air/briefs/`). A judge can read exactly what each agent was asked.
- **Junie through Air, headless:** `air agents run junie -- --trust-project --share-anonymous-statistics=false
  --skip-update-check --max-steps=<30–60> --model=claude-sonnet-5-5 --effort=medium --output-format=json
  --json-output-file=<log> "<task line>"`, with an empty stdin and under a memory and time cap (4 GB, 30 min).
  Claude reviews ran as `air agents run claude -- -p "<task line>" --output-format json` with read-only tools and an
  empty Claude config directory (no personal settings or memory).
- **Credits are measured, not estimated:** `air limit --json` was read before and after every run (only the quota
  numbers; account fields are never printed). The runs went one after another, so each before/after pair belongs to
  one run. Junie's own log reports the model cost per run as well (`llmUsage`), and it matches the `air limit`
  difference to within 0.01.
- **Data rule:** each run got a fresh scratch copy of the source tree without `public/data/`, `dist/` or any starter
  data. The leak guard checks every committed log and report (no GRID data in prompts or outputs). J5 was Junie trying
  to break that guard.
- **Review:** the lead reads every diff and report, re-derives the numbers independently where possible, then
  accepts, rejects or forwards each point. Only accepted changes inside the lead's own files were applied; everything
  else went to the owning agent as a proposal. The verdicts are in SESSIONS.md, next to each report.

## 4. The tools as of 14 Dec 2026 (facts checked then; updates marked 17 Dec)

| Tool | Facts | Source |
|---|---|---|
| **WebStorm 2026.3** | The IDE for the TS/Vite app and the Node pipeline, covered by the user's All Products Pack. 17 Dec: 2026.3.1 installed per user from the official ZIP (the silent installer hangs in a window-less session). | jetbrains.com/help/webstorm/installation-guide.html |
| **Air in IDEs** | Bundled with every 2026.3 IDE, GA since Nov 2026. Runs Junie, Claude Agent, Codex and other ACP agents side by side. Each agent signs in separately: its own login, JetBrains AI credits, an own API key, or free Junie Lite. | jetbrains.com/help/air/air-in-ides-quickstart.html · blog.jetbrains.com/ai/2026/11/air-in-jetbrains-ides-ga/ |
| **Air standalone app** | No longer offered for new installs. The project `.air/` folder belonged to that app; Air in IDEs documents no project folder. | jetbrains.com/help/air/air-in-ides-settings.html |
| **Air CLI** | A local gateway that lets terminal agents run through JetBrains AI. `air agents run <agent> -- <args>` launches an agent for one run without changing its config. Agents on 17 Dec: junie, claude-code, codex, antigravity, pi, copilot, claude-desktop. `air agents add` would rewrite the agent's global config: we never run it. `air limit --json` shows the credit quota; `air gateway log` shows the requests. | jetbrains.com/help/air/cli-setup.html · cli-commands.html |
| **Junie CLI** | Official; Windows supported. Headless: `--output-format json --json-output-file <f>`; `--model`, `--effort` and `--max-steps` bound a run. 17 Dec: 26.12.2, run through Air (no own sign-in); `list-models` shows 42 models, including free `junie-lite`. | junie.jetbrains.com/docs/junie-cli.html · junie-headless.html |
| **Junie project files** | Guidelines are read in this order: `.junie/AGENTS.md` → `AGENTS.md` → legacy `.junie/guidelines.md`. The project must be trusted (`--trust-project` for one run). | junie.jetbrains.com/docs/guidelines-and-memory.html |
| **Junie (IDE plugin, legacy)** | Stops working on 7 Jan 2027 on 2026.3 and 2026.2. We do not depend on it. | plugins.jetbrains.com/plugin/26104 |
| **WebStorm MCP server** | Built in. Lets external agents call IDE tools (`get_file_problems`, `lint_files`, `execute_run_configuration`). Needs the IDE running. | jetbrains.com/help/webstorm/mcp-server.html |
| **Command-line inspector** | `inspect.bat <project> <profile.xml> <outdir> -format json`. It cannot run while the GUI runs, and it must be pointed at a clean system directory or it analyses stale cached contents (found 17 Dec). | jetbrains.com/help/webstorm/command-line-code-inspector.html |
| **Data and training** | JetBrains AI platform terms: inputs and outputs are not used for training unless the user agrees. Detailed code-related data collection is off (SETUP.md). | jetbrains.com/help/ai-assistant/how-we-handle-your-code-and-data.html |
| **AI credits** | 17 Dec: `air limit` shows **10.00 credits for 14 Dec 2026 – 13 Jan 2027** on this account. Junie Lite stays available when credits run out. | `air limit --json` (numbers only, in SESSIONS.md) |
| **Qodana** | 17 Dec: `qodana-js` is "Available under licenses: Ultimate and Ultimate Plus" and "requires a Qodana Cloud project token". The Community linters are JVM, Android, .NET, C/C++ and Python. | jetbrains.com/help/qodana/qodana-js.html · linters.html |

## 5. What runs where

| Machine | JetBrains use |
|---|---|
| dev (Windows 11) | WebStorm, the command-line inspector, the Air CLI, Junie through Air. This is the only machine with the user's JetBrains sign-in. The Air login is never exported to other machines. |
| other team machines | No JetBrains tools. They do heavy `prep` runs and the macOS clean-clone test. |

## 6. Still open

1. Air in WebStorm (GUI): one session where Air runs Junie and Claude side by side on a real task, with
   screenshots. The user starts the IDE and signs in to Air inside it.
2. A second inspector pass at the release candidate, with before/after numbers.
3. If the GUI runs during a work session: log the MCP `get_file_problems` gate as `docs/jetbrains/inspections/<date>-mcp.json`.
