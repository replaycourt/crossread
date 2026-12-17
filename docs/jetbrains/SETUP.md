# JetBrains tools on the dev node: what is set up and how (17 Dec 2026)

No secret values, tokens or account details in this file. Secrets reached the session as Control secrets
(`JB_ACTIVATION_CODE`, `AIR_LOGIN_TRANSFER`) and were only read from the environment by the commands below.

## Installed (per user, no admin, no window)

| Tool | Version | Where | Source and check |
|---|---|---|---|
| WebStorm | 2026.3.1 (WS-263.8311.213) | `%LOCALAPPDATA%\Programs\WebStorm`, Start menu "JetBrains › WebStorm 2026.3.1" | official `WebStorm-2026.3.1.win.zip` (download.jetbrains.com), SHA-256 checked, launcher signed by JetBrains s.r.o. The NSIS installer with `/S` hung in Control's window-less service session (its UAC plugin), so the ZIP was unpacked instead. |
| Junie CLI | 26.12.2 (4327.4) | `%USERPROFILE%\.local\bin\junie.bat` → `%USERPROFILE%\.local\share\junie` | official installer `junie.jetbrains.com/install.ps1`; binary from JetBrains' GitHub releases, SHA-256 checked by the installer, signed by JetBrains s.r.o. |
| Air CLI | 3.2.0 | `%USERPROFILE%\.local\bin\air.exe` | official installer `download.jetbrains.com/air-cli/stable/install.ps1`, signed by JetBrains s.r.o. |

`%USERPROFILE%\.local\bin` is on the user PATH (new shells); Control's shells add it with
`export PATH="$HOME/.local/bin:$PATH"`.

## Configured before the first IDE start

- `%APPDATA%\JetBrains\consentOptions\accepted`: usage statistics, JetBrains AI detailed data collection and automatic
  error reports declined (format `id:version:0:time;…`, versions from the IDE's bundled `consents.json`). "Send detailed
  code-related data" (`ai.trace.data.collection…`) is off by default in 2026.3.
- `%APPDATA%\JetBrains\WebStorm2026.3\options\mcpServer.xml`: `McpServerSettings.enableMcpServer = true` (the IDE then
  records consent as granted); Auto-Configure never used.
- `…\options\trusted-paths.xml`: the `build` folder trusted.
- `…\WebStorm2026.3\webstorm.key`: the offline activation code in the IDE's own file format: bytes `FF FF`, then
  UTF-16LE `<certificate-key>\n` and the code (whitespace removed), written by a Node one-liner that reads the
  environment variable. The code covers WebStorm (All Products Pack, paid up to 13 Feb 2027, after judging ends).
- Air: `air config set google-analytics off`.
- Shared project files: `.idea/inspectionProfiles/CROSSREAD.xml` (default inspections), `.run/*.run.xml`,
  `.junie/AGENTS.md`.

## Verified headlessly

- **Command-line inspector:** `bin\inspect.bat <build> <build>\.idea\inspectionProfiles\CROSSREAD.xml <out> -format json
  -v1 -d <build>\src\shared\metrics` runs in about 2 minutes and writes results. It also runs without `webstorm.key`
  (control run): in 2026.3 the headless inspector does not check the licence, so it cannot prove the licence. The first
  GUI start shows whether the key is accepted (no licence dialog = accepted). No user-agreement prompt blocks headless
  runs.
- **Air:** `printf '%s' "$AIR_LOGIN_TRANSFER" | air login import` (stdin, never an argument) → "Tokens imported
  successfully"; `air status` shows the account signed in; `air limit`: 10.00 AI credits for 14 Dec 2026 – 13 Jan 2027.
- **Junie through Air, no own login:** from `build/`,
  `printf '' | air agents run junie -- --trust-project --share-anonymous-statistics=false --skip-update-check
  --max-steps=15 --output-format=json --json-output-file=docs/jetbrains/junie/<name>.json "<task>"`.
  The smoke task (list the test files, read only) succeeded in about a minute for 0.19 credits; transcript:
  `docs/jetbrains/junie/2026-12-17-smoke.json`. The empty piped stdin is required: in a window-less session Junie's
  stdin check fails with "Incorrect function" otherwise.

## Budget note

10 credits per 30 days; a small Junie task costs about 0.2. Plan the six Junie tasks (J1–J6) and the Air review runs
(JETBRAINS.md §3) within that, short and bounded.

## Still with the user

- One WebStorm GUI start (Remote Desktop): accept the user agreement, check that no licence dialog appears, then
  Settings › AI › Air › Accounts › "Log in" for Air inside the IDE (the CLI login does not sign in the IDE).
