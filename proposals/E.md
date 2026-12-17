# Proposals from E (QA)

Written 17 Dec 2026. Each item: file, change, reason, diff sketch. E's own tools are in place and documented in
`docs/qa/README.md`; these are the pieces in files E does not own.

## E-1 · `package.json` (lead) · npm scripts for the QA tools · **merged 17 Dec** (run configurations still open)

**Why:** SPEC §8.2/§10 want the leak guard as `npm run check:data` (pre-commit and CI); the e2e, screenshot and perf
runs need one obvious entry each for every agent and for WebStorm run configurations.
**Diff sketch:**
```json
"check:data": "node tools/check-no-data.mjs",
"e2e": "node tests/e2e/run.mjs",
"e2e:real": "node tests/e2e/run.mjs --data real",
"qa:shots": "node tools/qa/shoot.mjs",
"qa:perf": "node tools/qa/perf.mjs"
```
Matching `.run/check-data.run.xml` and `.run/e2e.run.xml` (npm run configurations) make them visible in WebStorm.
`npm test` already runs the guard's unit tests and one whole-tree scan (`tools/qa/leak-guard.test.ts`).

## E-2 · `.github/workflows/pages.yml`, `.githooks/pre-commit` (lead, at publication) · leak guard in CI and pre-commit

**Why:** SPEC §8.2 "a pre-commit hook and a CI step `tools/check-no-data.mjs`".
**Diff sketch:**
```yaml
# ci.yml (every push) and pages.yml (before the build):
- run: node tools/check-no-data.mjs --no-dist
# pages.yml, after `npm run build`, before actions/upload-pages-artifact:
- run: node tools/check-no-data.mjs --publish      # dist must be the Cloud9 scope and match the manifest
```
```sh
# .githooks/pre-commit  (enable once: git config core.hooksPath .githooks)
#!/bin/sh
exec node tools/check-no-data.mjs --no-dist
```
In a repository the guard also lists `git ls-files` (force-added files count); locally (no `.git` in `build/`) it walks
the folder with the `.gitignore` rules.

## E-3 · dev servers (lead: `.junie/AGENTS.md`, SPEC §12, `.run/dev.run.xml`) · Vite 8 needs `--bypass-lock`

**Why:** Vite 8.4 refuses a second dev server in the same project ("Found another Vite dev process for this project at
http://127.0.0.1:5183/ … Pass --bypass-lock"), so the per-agent ports of SPEC §12 do not work as written. Measured
17 Dec with D's server on 5183: E's start on 5184 failed until the flag was added (`startDevServer` in
`tools/lib/browser.mjs` passes it).
**Diff sketch:** every agent starts with `npm run dev -- --port 518x --strictPort --bypass-lock`.

## E-4 · `pipeline/prep.ts` (A) · prep crashes on a series without a feed file (bug A-1)

**Why:** `prep --data <fixture data dir>` throws `ENOENT … events_9000004_grid.jsonl.zst` at `statSync` (prep.ts
~line 162): the fixture corpus has a meta-only series on purpose (the usable-map rule must reject it), and a judge's
partial clone could have the same. The e2e harness works around it with an empty feed stub (`tools/qa/setup.mjs`).
**Diff sketch:** filter `series` to `existsSync(join(dataDir, s.file))`, count the skipped ones in the report
(`seriesWithoutFeed`), keep their maps out of `usable`.

## E-5 · `package.json` (lead) · `axe-core` for the accessibility run (SPEC §10)

**Why:** SPEC §10 asks for an axe-core run with no serious or critical issues. The e2e run has its own checks today
(WCAG AA contrast per text node, unnamed controls, images without alt, unlabeled inputs, `lang`, visible focus), but
axe covers far more (ARIA roles, landmarks, duplicate ids, table headers).
**Diff sketch:** `"devDependencies": { "axe-core": "4.11.0" }` (exact pin, MIT); E injects
`node_modules/axe-core/axe.min.js` into the page in `tests/e2e/run.mjs` and fails on `serious`/`critical`.

## E-6 · B, C, D · QA hooks in the DOM

**Why:** the e2e and perf runs find regions by `data-screen`, `data-state` and `data-qa` (list in `docs/qa/README.md`,
"QA hooks"). Without them, 75 region checks stay "pending" and the first-view time can only be taken from the last
network response. Attributes only, no behaviour change.
**Ask:** B, C, D add the hooks of their regions; D the screen-root attributes (or each screen owner on its root).

---

## Lead answers (17 Dec)

- **E-1 merged**: npm scripts `check:data`, `e2e`, `e2e:real`, `qa:shots`, `qa:perf`; run configurations
  `.run/check-data.run.xml`, `.run/e2e.run.xml`.
- **E-2 accepted for publication day** (`.github/workflows/*.yml`, `.githooks/pre-commit` come with the repository).
- **E-3 merged**: `--bypass-lock` in SPEC §12, `.junie/AGENTS.md` and `.run/dev.run.xml`.
- **E-4 / A-1 fixed**: `prep` and `meta-check` skip series without a feed file with a counted warning
  (`seriesWithFeeds`, test in `pipeline/index/index.test.ts`); manifest `seriesWithoutFeed`. The fixture data dir now
  runs end to end (3 series, 4 usable maps, 8 shards, 1 skipped); the empty-feed stub in `tools/qa/setup.mjs` can go.
- **E-5 merged**: `axe-core` 4.11.0 (exact) in devDependencies.
- **E-6**: for B, C, D.
