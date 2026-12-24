# QA tools and how to use them

Owner: E (QA). Everything here runs headless; nothing opens a window. Run every command through the cap, heavy runs
(builds, browser runs, test suites) with `--heavy` after checking the load (SPEC §12). Temp files go to `<project>/.tmp/`
only. A's pipeline reports (`pipeline-m0.md`, `pipeline-m1.md`) live in this folder too.

| Command | What | Output |
|---|---|---|
| `node tools/check-no-data.mjs` | leak guard: tree + `dist/` (SPEC §8.2) | console; exit 1 on errors |
| `node tests/e2e/run.mjs` | e2e on synthetic fixtures (build → fixture prep → every screen at 1920×1080 and 1366×768) | `docs/qa/e2e.md`, shots in `<project>/.tmp/shots-crossread/e2e-fixture/` |
| `node tests/e2e/run.mjs --data real` | the same on the local real build (`public/data/`) | `docs/qa/e2e-real.md` |
| `node tools/qa/shoot.mjs` | screenshot review loop vs the mockups (real data) | `shots/latest/<size>/<screen>.png`, `shots/latest/compare/*.png`, `metrics.json` |
| `node tools/qa/perf.mjs` | SPEC §11 budgets (JS, shards, first view at 50 Mbit/s, tab/filter latency, hover, fps, PDF) | `docs/qa/perf.md` |

npm scripts: `npm run check:data`, `npm run e2e`, `npm run e2e:real`, `npm run qa:shots`, `npm run qa:perf` (pass
options after `--`). Typical calls:

```bash
"$CONTROL_CAP" --limit 4G --timeout 5m -- node tools/check-no-data.mjs
"$CONTROL_CAP" --heavy --limit 4G --timeout 15m -- node tests/e2e/run.mjs
"$CONTROL_CAP" --heavy --limit 4G --timeout 15m -- node tests/e2e/run.mjs --dev 5181      # against B's running dev server
"$CONTROL_CAP" --heavy --limit 4G --timeout 15m -- node tools/qa/shoot.mjs --screens board --sizes 1920x1080
```

Options common to the browser runs: `--no-build` (reuse the last build in `<project>/.tmp/cr-dist-E`), `--data real|fixture`,
`--sizes 1920x1080,1366x768,2560x1440`, `--screens board,counters,…`. Fixture data comes from `tests/fixtures/` through
A's real pipeline (`make-fixtures --data-dir` → `prep --scope all --out <project>/.tmp/cr-E/fx-data`); the matchup is the
index's first featured one, else two teams that share a map (fixtures: FX Alpha vs FX Bravo on haven).

## Using `tools/lib/browser.mjs` (B, C, D)

One headless Edge per project folder on the fixed profile `<project>/.tmp/browser-profile-opengame`, guarded by the lock
`<project>/.tmp/browser-opengame.lock` (one per project folder, like the profile; a fresh profile per start can lock the Windows
account). Never start Edge yourself; always go through this module and always close it (`withBrowser` does).

```js
import { join } from 'node:path';
import { IDEAS_TMP, serveDir, startDevServer, withBrowser } from '../../tools/lib/browser.mjs';

// a) your own dev server on your own port (B 5181, C 5182, D 5183, E 5184), stopped in finally
const dev = await startDevServer({ port: 5181 });
try {
  await withBrowser({ owner: 'B board shots', width: 1920, height: 1080 }, async (b) => {
    await b.goto(dev.base + '#/board?home=3429&opp=52324&map=haven&side=def');
    await b.waitFor(`document.querySelector('[data-screen=board]')?.dataset.state === 'ready'`, 20000);
    await b.screenshot(join(IDEAS_TMP, 'shots-crossread', 'B', 'board-1920.png'));
    await b.setSize(1366, 768);
    await b.screenshot(join(IDEAS_TMP, 'shots-crossread', 'B', 'board-1366.png'));
    if (b.errors().length) throw new Error(b.errors().join('\n'));   // console errors, exceptions, 4xx/5xx
  });
} finally { await dev.stop(); }

// b) a build folder: serveDir(dir, { mounts: { '/data/': otherDataDir }, gzip: true }) → { base, requests, close }
```

`startDevServer` passes `--bypass-lock`: Vite 8 refuses a second dev server in the same project without it. Starting
your own by hand: `npm run dev -- --port 518x --strictPort --bypass-lock`.

Handle API: `goto(url)`, `waitFor(jsExpr, ms)`, `js(jsExpr)` (awaits promises, returns JSON values), `setSize(w, h, dpr)`,
`screenshot(file, { fullPage })`, `click(x, y)`, `clickSelector(css)`, `mouse(type, x, y, …)`, `key('ArrowRight')`,
`errors()`, `clearLogs()`, `logs`, `send(cdpMethod, params)`, `on(cdpEvent, fn)`, `treeMemoryMB()`, `close()`.
`gl: 'gpu'` for fps numbers, default `'sw'`. If another run holds the lock, the call waits (up to 40 min) and says so.

## QA hooks (please add them; the e2e and perf runs read them)

Attributes only, no behaviour change. Until a screen has any `data-qa`, its region checks show "pending"; once it has
some, a missing one fails.

- **Screen roots** (`<section>` of each screen): `data-screen="board|counters|backtest|brief|method"` and
  `data-state="loading|ready|thin|empty|missing|error"` (`ready` once the data has loaded and the first paint is done;
  `missing` for a team outside the hosted scope, SPEC §2.7).
- **Shell (D):** `topbar`, `matchup` (the button that opens the picker), `picker` (the open drawer), `picker-team`
  (each team row), `map-chip`, `mode-chip`.
- **Board:** D: `scope`, `roster-era`, `evidence`; B: `layers`, `round-filter` (chips are `button`s inside), `landing-model`,
  `map` (the element holding canvas + SVG), `scale-bar`, `setup-marker` (each numbered marker), `round-clock`,
  `round-clock-play` (with `aria-pressed`), `the-read`, `kpi-tile` (×3), `collision-clock`; C: `calls`, `call` (each).
  "Scout yourself" (18 Dec): `self-switch` (the root then carries `data-self="1"`), `readability` (the tile in The Read).
  Short view (24 Dec, `data-view="short"` on the root): `short-panel`, `short-read`, `short-place`, `short-call`, `show-all`;
  full view: `short-view` (back), `player-filter` (×5), `patch-filter`. `hashFor('board', m)` asks for the full view.
- **Counters (C):** `operator-profile`, `operator-window` (×3), `operator-buys`, `counter-card`, `outcome-bar`, `receipts`, `your-call`, `own-habit` ("Break your own habit"), `replay-open`
  (every receipt's ▶).
- **Backtest (C):** `forecast-table`, `forecast-row`, `what-changed`, `rounds-strip`, `model-check`, `frozen-hash`, `replay-open`.
- **Round replay (B, any screen):** `replay` (the drawer), `replay-map`, `replay-play` (with `aria-pressed`), `replay-feed`,
  `replay-score`, `replay-speed`, `replay-honest` (the "events only" note).
- **Brief (D):** `brief-page` (×2), `download-pdf`. **Method (D):** `method`.
- Tooltips: `role="tooltip"` (or `data-qa="tooltip"`).
- Optional perf hook (B): `window.__crMap = { points }` (points drawn) so the pan/zoom fps number names its load.

## What the e2e run checks

Per screen and size: `data-state` reached, renders (height, text), **0 console errors / exceptions / failed or 4xx
requests**, no `NaN`/`undefined`/`null`/`[object Object]` in visible text, no sideways page overflow, no clipped text
(overflow hidden without an ellipsis), WCAG AA contrast of every visible text node, the title and the disclosure footer,
the four tabs with the current one marked, the SPEC regions above; KPI tiles carry n/N and an interval; calls carry two
n/N; map canvases painted. Once (first size): keys 1–4, tab clicks, hash keeps home/opp/map, picker opens and Esc
closes it, ←/→ moves the round-clock window (`t` in the hash), Space plays without layout shift, tooltip on a setup
marker, Tab stops have a visible focus style, "Scout yourself" switches the Board and back, a receipt's ▶ opens the round replay
(in the hash; Space plays, Esc closes), a team outside the data shows an explanation instead of a crash, unnamed
controls / images without alt / unlabeled inputs / `lang`.
