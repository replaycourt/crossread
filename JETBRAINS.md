# CROSSREAD: using JetBrains tools for real, and proving it

Written 2026-12-14 (phase 0). Facts checked on 14 Dec 2026 against official JetBrains pages (URLs inline; raw copies
in `ideas/.tmp/crossread-p0/jb/`). Nothing was installed, no account was signed in. "(unverified)" marks what we could
not confirm.

## 1. Why it matters

- **Stage 1 is pass/fail:** the project must "reasonably apply the required JetBrains tools" (Rules §6). At least one
  of: a JetBrains IDE, JetBrains Air, or Junie. Any version counts (update "Build with JetBrains Air").
- **Criterion 1 (Tech, 20 %)** scores "how thoroughly and skillfully" they were used. The submission text must name
  every JetBrains tool and what it did; the form asks "Did you use JetBrains IDEs with JetBrains Air to build or
  orchestrate your project? Yes / Partially / No". Committing `.idea`, `.junie` or `.air` is "encouraged" as evidence.
- **Bonus $1,000 "Best AI-Powered Workflow Story":** a case study (`docs/AI_WORKFLOW.md`) or short video.
- Our build is done mostly by Claude Code agents in headless shells. The plan below makes WebStorm, Air and Junie real
  parts of that workflow (inspections, review, bounded tasks), not decoration.

## 2. The tools as of 14 Dec 2026

| Tool | Facts | Source |
|---|---|---|
| **WebStorm 2026.3** | The IDE for the TS/Vite app and the Node pipeline. Covered by the user's All Products Pack. Per-user install via Toolbox App or the silent installer (`WebStorm.exe /S /CONFIG=… /D=…`, per-user by default). | jetbrains.com/help/webstorm/installation-guide.html |
| **Air in IDEs** | **Bundled with every 2026.3 IDE** incl. WebStorm ("bundled with the IDE, so you do not need to install it"), GA since Nov 2026. Runs Junie, Claude Agent (chat), Claude Code (terminal), Codex, Gemini, Copilot and other ACP agents side by side. Auth per agent: the agent's own login, JetBrains AI (uses JetBrains AI credits), own API key, or free Junie Lite. | jetbrains.com/help/air/air-in-ides-quickstart.html · blog.jetbrains.com/ai/2026/11/air-in-jetbrains-ides-ga/ · …/air-in-ides-authorization.html |
| **Air standalone app** | No longer offered for new installs (air.dev/download redirects to jetbrains.com/air/). The project `.air/` folder (settings, worktree, review prompt) belonged to that app; Air in IDEs documents no project `.air` folder (worktrees in `~/.air/worktrees`, MCP config in `%USERPROFILE%\.jetbrains\mcp\mcp.json`). | jetbrains.com/help/air/air-in-ides-settings.html; X post of the Air account (seen only as a search snippet, unverified) |
| **Air CLI** | A local proxy that lets terminal agents run through JetBrains AI. Windows install: `irm https://download.jetbrains.com/air-cli/stable/install.ps1 \| iex`. `air login` (browser). **Headless one-off without touching any config: `air agents run claude -- -p "<task>"`** (everything after `--` goes to the agent); requests are "billed to your JetBrains AI subscription". `air agents add claude` would rewrite `~/.claude/settings.json`: **we never run it.** Tokens: `~/.jetbrains-central/tokens.enc`, key in Windows Credential Manager, "you stay logged in across sessions and reboots". Analytics off: `air config set google-analytics off`. | jetbrains.com/help/air/cli-setup.html · cli-commands.html · cli-supported-agents-and-features.html · cli-data-collection.html |
| **Junie (IDE plugin, legacy)** | "On IDE versions 2026.3 and 2026.2, the Junie Legacy plugin will stop working on **January 7, 2027**." Junie now runs inside Air; `.junie/` guidelines are read there. **We do not depend on the legacy plugin.** | plugins.jetbrains.com/plugin/26104 |
| **Junie CLI** | Official, Windows supported (sandbox mode not on Windows). Install: `powershell -NoProfile -Command "iex (irm 'https://junie.jetbrains.com/install.ps1')"` (current build "26.12.1"). **Headless:** `junie --trust-project --output-format json --json-output-file <f> "<task>"`, optionally `--auth=$JUNIE_API_KEY`. Sign-in options: JetBrains Account (browser, uses the subscription; "signing in with a JetBrains account includes Junie Lite"), a Junie API key (usage-based billing), or an own provider key. Statistics off: `--share-anonymous-statistics false`. Official GitHub Action `JetBrains/junie-github-action@v1`. | junie.jetbrains.com/docs/junie-cli.html · junie-headless.html · junie-lite.html |
| **Junie project files** | Guidelines read in order `.junie/AGENTS.md` → `AGENTS.md` (+ `.junie/playbook.md`, `.junie/rules/*.md`) → legacy `.junie/guidelines.md`; also `.junie/config.json`, `.junie/mcp/mcp.json`, `.junie/skills/`. Session history stays in `~/.junie`. A project must be trusted before `.junie` is loaded. | junie.jetbrains.com/docs/guidelines-and-memory.html |
| **WebStorm MCP server** | Built in since 2025.2: Settings › AI › MCP Server › Enable (2026.3 location; earlier versions: Settings › Tools). Lets external agents (Claude Code) call IDE tools such as `get_file_problems`, `lint_files`, `build_project`, `execute_run_configuration`, `rename_refactoring`. Needs the IDE running. | jetbrains.com/help/webstorm/mcp-server.html |
| **Command-line inspector** | `webstorm64.exe inspect <project> <profile.xml> <outdir> -format json -v2 [-d <dir>]`; "will not work if another instance of WebStorm is already running". Needs an activated licence. | jetbrains.com/help/webstorm/command-line-code-inspector.html |
| **HTTP Client** | `.http` files run in the IDE; CLI `ijhttp` needs JDK 25+ or Docker (neither is on the dev node): IDE only for us. | jetbrains.com/help/webstorm/http-client-cli.html |
| **Data and training** | JetBrains AI platform terms: inputs and outputs are not used to train models unless the user agrees. IDE: Settings › Appearance & Behavior › System Settings › Data Sharing › "Send detailed code-related data" must be **off** (licence §4(c) of the GRID data). No per-user "no retention" switch found for individual plans (zero retention is an Enterprise feature). Terms v3.1 take effect 15 Dec 2026 (not yet read). | jetbrains.com/help/ai-assistant/how-we-handle-your-code-and-data.html · jetbrains.com/legal/docs/terms/jetbrains-ai-platform/ |
| **AI credits** | JetBrains AI requests (Junie with JetBrains login, Air CLI, the JetBrains AI agent option) consume AI credits from the user's AI Ultimate. The monthly amount for AI Ultimate (reported as 35 credits per 30 days) is **unverified**: check with `air limit` or on the account page after sign-in. Junie Lite remains available when credits are used up. | jetbrains.com/help/air/plans-and-pricing.html · junie-lite.html |

## 3. Our workflow (what each tool does in CROSSREAD)

1. **WebStorm is the project IDE** (dev node, Windows 11). The `build/` folder is a WebStorm project with shared
   settings: TypeScript and Node interpreters, code style, an inspection profile (`.idea/inspectionProfiles/CROSSREAD.xml`
   with TypeScript, ESLint-equivalent and unused-code inspections), and shared run configurations (`.run/`):
   `prep (cloud9 scope)`, `prep (all)`, `dev`, `build`, `test`, `qa screenshots`, `check-no-data`. WebStorm's HTTP Client
   files in `http/` check the static data API (`index.json`, a shard, sizes and contract fields) against the dev server.
2. **WebStorm as the quality gate for our agents (MCP).** While WebStorm runs on the dev node, our Claude Code agents
   reach its MCP server through a project-level MCP entry (we never use "Auto-Configure", which edits the global Claude
   config). Before every hand-off an agent calls `get_file_problems` / `lint_files` for its files and
   `execute_run_configuration` for `test`; the result (counts per file) goes to `docs/jetbrains/inspections/<date>-<agent>.json`.
   When the IDE is closed, E runs the command-line inspector instead (same profile) at each milestone.
3. **Junie CLI for bounded, reviewable tasks** (headless, JetBrains Account login, `.junie/AGENTS.md` as the brief):
   - J1 stats test vectors: write `node --test` cases for Wilson and Beta-Binomial from published values (A reviews).
   - J2 ability catalogue audit: check every ability id against the official agent ability names and our kind table,
     list mismatches (A applies).
   - J3 accessibility pass on `src/client/ui/**` (labels, focus order, contrast) as a patch proposal (D reviews).
   - J4 clean-clone run: follow README on a fresh copy, report every step that fails (E reviews).
   - J5 leak-guard review: try to sneak a data-like file past `check-no-data.mjs` (E reviews).
   - J6 Method-page wording check against SPEC §5 definitions (lead reviews).
   Each run: `junie --trust-project --share-anonymous-statistics false --output-format json --json-output-file
   docs/jetbrains/junie/<task>.json "<task text>"`, capped with `"$CONTROL_CAP" --limit 4G --timeout 30m`. Junie's
   change is reviewed and merged by the owning agent; the JSON log, plan and review note are committed.
4. **Air for orchestration and review.**
   - *Air CLI (headless):* the QA agent's review passes run as `air agents run claude -- -p "<review brief>"` from the
     build folder, so those Claude runs go through JetBrains Air (billed to JetBrains AI credits, budget ≤ 10 runs).
     Output to `docs/jetbrains/air/<date>-<topic>.md`. No global config is written.
   - *Air in WebStorm (GUI, with the user):* one recorded session where Air runs Junie and Claude side by side on a
     real task (e.g. "review the backtest scoring against SPEC §7"), shown in the AI workflow video and as screenshots.
5. **Evidence committed** (public repo): `.idea/` (shared files only), `.run/`, `.junie/AGENTS.md`, `.junie/rules/*.md`,
   `.junie/config.json` if created, `docs/jetbrains/` (inspection summaries, Junie JSON logs, Air review notes, Air
   screenshots), `docs/AI_WORKFLOW.md` (the bonus case study: who did what, numbers, what went wrong). `.idea` excludes
   `workspace.xml`, `usage.statistics.xml`, `shelf/`, `dictionaries/`, `tasks.xml` (JetBrains guidance, support
   article 206544839). **No `.air/` folder**: Air in IDEs does not create one; `AI_WORKFLOW.md` says so rather than
   faking it. Logs are checked by `check-no-data.mjs` before commit (no data in prompts or outputs).
6. **Form answer:** "Yes" to "JetBrains IDEs with JetBrains Air" once steps 1, 2 and 4 have happened; the Tooling
   Explanation names WebStorm (IDE, inspections, run configurations, HTTP client, MCP gate), Air (CLI-orchestrated
   review runs, IDE session) and Junie (six bounded tasks with logs).

## 4. What runs where

| Node | JetBrains use | Notes |
|---|---|---|
| **dev** (this Windows 11 node) | WebStorm GUI + MCP server, Junie CLI, Air CLI, command-line inspector | the only node with the user's JetBrains sign-in; WebStorm opens a window on the user's screen, so the user starts it (or allows us to) |
| office-pc (Windows, 32 cores) | none | heavy `prep` runs on the full corpus |
| Big-Mac, imac (macOS) | none | macOS/Safari check of the hosted demo and a clean-clone test |
| vd12 | none (OS unverified) | — |

We do not export the Air login to other nodes (`air login export` carries "full account permissions").

## 5. One-time steps for the user (about 15 minutes, dev node)

1. Install **JetBrains Toolbox App** (per user) from jetbrains.com/toolbox-app and, in it, **WebStorm 2026.3**.
   (Alternatively we run the per-user silent installer after your OK.)
2. Start WebStorm → Help › Register → **Log in to JetBrains Account** (browser) → the All Products Pack licence
   activates; check that AI Ultimate shows as active.
3. Settings › Appearance & Behavior › System Settings › **Data Sharing**: "Send detailed code-related data" **off**;
   automatic error reports off.
4. Settings › AI › **MCP Server**: Enable (do not press Auto-Configure).
5. File › Open the `build` folder → **Trust project**.
   Check that the Air tool window is there (bundled).
6. PowerShell: install Junie CLI per user (`powershell -NoProfile -Command "iex (irm 'https://junie.jetbrains.com/install.ps1')"`),
   then in the build folder run `junie` once, choose **JetBrains Account**, confirm "trust project", exit.
7. PowerShell: install Air CLI per user (`irm https://download.jetbrains.com/air-cli/stable/install.ps1 | iex`), run
   `air login` (browser, accept terms), then `air config set google-analytics off` and `air limit` (tell us the credit
   number).

Steps 6–7 can also be done by us after the user's OK, except the two browser log-ins. After that, the agents use the
stored logins headlessly; if Junie or Air ask for a login again in a headless run, we stop and report (we never sign in).

## 6. Risks

- **Credits:** JetBrains AI credits are small compared to our agent volume. Mitigation: Junie and Air get bounded tasks
  (≈ 6 + 10), Junie Lite as fallback; the bulk of the build stays on Claude Code, described honestly.
- **Headless reuse of the logins** (Junie without `--auth`, Air CLI from Control's shells) is documented for Air
  ("logged in across sessions") but untried for Junie: first thing to test after step 6.
- **WebStorm GUI on the user's screen:** the MCP gate needs a running IDE; when the user prefers the screen free, the
  command-line inspector covers the gate at milestones (it cannot run while the GUI runs).
- **Legacy Junie plugin ends 7 Jan 2027**, inside our build window: irrelevant because we use Junie CLI and Air.
- **Terms v3.1 (15 Dec 2026):** the lead re-reads the training clause before the first Junie or Air run.
