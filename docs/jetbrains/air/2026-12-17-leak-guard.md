# A2: leak guard against SPEC §8.2

| | |
|---|---|
| Tool | JetBrains Air CLI 3.2.0 → Claude Code 2.1.329 (`air agents run claude -- -p …`), read-only tools (Read, Grep, Glob) |
| Brief | [A2-leak-guard.md](briefs/A2-leak-guard.md) |
| Run | 17 Dec 2026, 18:44–18:46 CET, 2.4 min, 14 turns, model claude-sonnet-5-5 (17988 output tokens, 159160 cached input tokens) |
| AI credits | 2.65 → 3.11 (0.46) by `air limit`; Claude's own cost figure 0.45; 6 requests in `air gateway log` |
| Workspace | data-free scratch copy of the build folder (no `public/data/`, no starter data) |

## Review (Claude via Air, verbatim)

### F1: An unparseable `.json` file skips every JSON rule and the UUID scan
**Severity** leak risk
**Where** `tools/qa/leak-guard.ts:251-254` and `:286`
**SPEC** §8.2 repo "Never contains … any per-round or per-event record"; hosted demo "GRID event ids"
**Evidence** `try { value = JSON.parse(text); } catch { value = undefined; }` followed by `if (value !== undefined) {…}`. The UUID and raw-key text scan sits under `if (ext !== '.json')`.
A `.json` file that fails to parse gets neither check. That covers newline-delimited events saved as `events.json`, a file with a BOM (`readText` keeps U+FEFF, which `JSON.parse` rejects), or a trailing comma. The guard reports nothing.
**Fix** If a `.json` file fails to parse, run the text rules on it (UUID, raw keys, receipts), or report an error.

### F2: Files with a spoofed extension are never read, and unknown binaries only warn in the tree
**Severity** leak risk
**Where** `tools/qa/leak-guard.ts:325` and `:354` (BINARY_EXT `continue`), `:329` (`unreadable`)
**SPEC** §8.2 "`.zst` … decompressed files"; §4.1 "compressed payloads"
**Evidence** `if (BINARY_EXT.has(ext)) continue;` and `severity: statSync(abs).size > MAX_READ_BYTES ? 'error' : 'warning'`.
- A zstd or gzip payload named `x.png`, `.woff2`, `.ico`, `.mp3` or `.pdf` is skipped with no magic-byte check, in the tree and in `dist/`.
- Any other binary (`events.dat`, `.bin`, `.lz4`, `.lzma`, a name with no extension) gets only `warning:unreadable` in the tree, which exits 0. In `dist/` the same case is an error.
**Fix** Check the first bytes (zstd `28 B5 2F FD`, gzip `1F 8B`, `PK`) for every file, including BINARY_EXT. Make `unreadable` an error in the tree.

### F3: In the tree, raw GRID keys and UUIDs in non-JSON text pass or only warn
**Severity** leak risk
**Where** `tools/qa/leak-guard.ts:291-293`
**SPEC** §8.2 repo "per-event record"; §10 "Leak guard"
**Evidence** `if (uuidCount && ctx.mode === 'tree' && …) add('uuid-text', …, fixture ? 'error' : 'warning')`, and `RAW_KEY_IN_TEXT` is tested only `if (ctx.mode === 'dist' …)`.
Pasted event lines in `.txt`, `.md`, `.yml`, `.log` or `.csv` pass in the tree. Only the UUIDs raise a warning, and only when the file has fewer than 6 receipt-like lines or no fingerprints. Rules 1–2 of the guard's own brief J5 exercise this path.
**Fix** Apply `RAW_KEY_IN_TEXT` in the tree as an error. Make `uuid-text` an error above a small count (for example 3) outside the ALLOW list.

### F4: Per-round and golden-number files are not detected structurally
**Severity** leak risk
**Where** `tools/qa/leak-guard.ts:193-207` (`addJsonShape`), `:262-273`
**SPEC** §8.2 "any per-round or per-event record, golden-number files from real data"
**Evidence** `if (value === null || typeof value !== 'object' || Array.isArray(value)) return;`, and the shapes only test top-level key sets.
- A top-level array of round records (`[{g,r,side,won,fk:{…}}]`) is not checked.
- A shard wrapped in another object (`{ "haven": {games,rounds,casts} }`) is not checked.
- A CSV of rounds is not checked.
- A real golden-number file with no nicknames is not checked.
Without the starter data (all of CI, and Pages step 1) there is no rule at all for "golden-number files". Only the `docs/qa` convention keeps them out.
**Fix** Run the shape test recursively and on array elements. Add a CSV or array rule on column and key names (`kx`, `ky`, `winType`, `opHolders`, `fk`). Say plainly that golden files are not machine-enforceable.

### F5: Name and id rules need the starter data, and the path rules are case-sensitive
**Severity** leak risk
**Where** `tools/qa/leak-guard.ts:51`, `:186`, `:262`, `:266-268`, `:295`; `tools/check-no-data.mjs:27-28`
**SPEC** §8.2 "`meta/` copies"; §8.1 licence §3(a)
**Evidence** `STARTER_SEGMENTS.has(s)` (exact case), `if (fp) {…}`, and `if (fixture) { if (hits.seriesIds || …)`. Fixtures never get the `hits.names` test, and real team names only warn.
- CI and the first Pages step run without fingerprints. A copy of `players.csv` or `games.csv` under any folder not named `meta`, `val` or `lol`, or named `Meta/` or `VAL/`, passes. The `.gitignore` entries `/meta/` and `/val/` are case-sensitive too.
- Real nicknames inside `tests/fixtures/` are never flagged.
- Thresholds (`names >= 3`, `seriesIds >= 3`) let small excerpts through.
**Fix** Match segments case-insensitively. Add a header-signature rule for starter CSVs (`series_id,game_number`, `game_id`, `name`) that needs no fingerprints. Flag real names in fixtures.

### F6: A CI log can print a GRID id, and the dist checks are lenient
**Severity** leak risk
**Where** `src/shared/contract/validate.ts:26`, `tools/qa/leak-guard.ts:260`, `:292`, `:184`, `:349`
**SPEC** §8.2 "CI logs print counts only, never records"; hosted demo "GRID event ids"
**Evidence**
- `path: \`${path}.${key}\`` for UUID-shaped keys, printed via `e.g. at ${uuids[0]!.path}`. The id lands in the log.
- `uuidCount > 20` is needed before a `warning` in a built asset, so a few ids hidden in a JS or HTML file raise no signal.
- `.gz` and `.br` outside `data/` give only `warning:archive` in `dist/`, and `--publish` does not escalate warnings.
- PDFs, images and fonts in `dist/` are not scanned at all (see F2).
- `--publish` with no `dist/` prints `dist none` and exits 0 (`check-no-data.mjs:33-34`).
**Fix**
- Print `[key]` instead of the key.
- Make `uuid-text` an error above 0 hits in non-JSON dist assets, apart from an ALLOW list.
- Make `--publish` fail on any warning and on a missing `dist/`.

### F7: The fixture-build `dist/` check is missing and the pre-commit hook does not exist
**Severity** test gap / spec drift
**Where** `.github/workflows/ci.yml:31-34`; `proposals/E.md:21,76`
**SPEC** §8.2 "a pre-commit hook and a CI step"; §10 "also scans `dist/` of fixture builds"
**Evidence** `npm run build` ("Client build without data") then `--dist dist`. There is no `.githooks/pre-commit` in the tree.
- CI never has `dist/data/`, so the manifest, hash, scope and shard checks run only in the unit test.
- The hook is deferred to publication day.
- The first CI guard runs after `npm ci`. That is harmless, but it is not "before anything else".
**Fix** Build or copy a fixture `public/data` into a fixture `dist` in CI and scan it, with and without `--publish`. Add the hook before the first commit of real work.

### F8: False positives that can block normal work
**Severity** spec drift (usability)
**Where** `tools/qa/leak-guard.ts:186`, `:188`, `:259-260`, `:297`
**SPEC** §8.2 "`.idea`/`.junie` evidence", "screenshots, aggregate numbers in docs"; §8.3 excerpts
**Evidence**
- `segments.slice(0, -1).some((s) => STARTER_SEGMENTS.has(s))` fails any folder named `val`, `meta` or `lol` outside `tests/fixtures/`. A VALORANT app could plausibly have `src/val/` or `pipeline/meta/`.
- Tree `uuid` in JSON is an error for any `.json` file not on the ALLOW list. Junie or Air evidence JSON under `.junie/` or `docs/jetbrains/` may contain task or session UUIDs. I did not check whether it does, so I'm not sure.
- A committed sample brief `*.pdf` is an error (`:188`).
- More than 5 receipt-like lines with one real nickname, a round reference and a time is an error. A §8.3 excerpt table in a doc can hit this.
- `collectStrings` also adds JSON keys, so three nickname-like words among a config's keys and values could trigger `real-names`. Not sure.
**Fix** Restrict `starter-path` to the repo root or a CSV or JSONL payload. Add an ALLOW path for evidence folders. Allow a PDF explicitly listed in an allow-list.

### F9: The custom `.gitignore` parser is untested against git
**Severity** test gap
**Where** `tools/qa/gitignore.ts:14-54`, `tools/qa/leak-guard.test.ts:39-56`
**SPEC** §10 "Leak guard"
**Evidence** The tests cover basename, anchored, dir-only, negation and nested-base patterns. There is no test for `**`, `[...]`, escapes, trailing spaces, a negated nested `.gitignore`, `.git/info/exclude` or a global excludes file.
- Uncovered features have no test, and the guard relies on `git ls-files` only when `.git` exists (`leak-guard.ts:148`).
- A force-added ignored file is therefore tested nowhere.
- The failure direction is mostly safe, because the guard errs towards scanning more files. The unsafe case is a rule the guard thinks ignores a file that git does not, for example a `[...]` class edge or `a**b`.
**Fix** In a temp git repo, compare `isIgnored` with `git check-ignore` over a table of patterns. Add a test where an ignored raw file is `git add -f`'d.

### F10: The unit test of `scanDist` and the CLI never covers `--publish` end to end
**Severity** test gap
**Where** `tools/qa/leak-guard.test.ts:124-138`; `tools/check-no-data.mjs`
**SPEC** §8.2 "run the guard with `--publish` before the upload"
**Evidence** The test calls `scanDist(…, { publish: true })` directly. Nothing runs the CLI, so the exit code, the missing-`dist/` case and the warning behaviour (F6) are unchecked.
**Fix** Add a small CLI test that spawns `node tools/check-no-data.mjs --publish --dist <tmp>` and asserts the exit codes.

### Checked and fine
1. §8.2 "Never contains" rows with a rule:
   - `.zst` and `.jsonl` are enforced by `RAW_EXT` (`leak-guard.ts:47`, `:183`) and by `.gitignore:14-15`.
   - `public/data/` is enforced by `leak-guard.ts:187`, and the REQUIRED_IGNORES check covers `.gitignore` (`:58`, `:336`).
   - `meta/` copies are caught by path (`:186`) and, with fingerprints, by content (`:270-282`).
   - Raw envelopes and supplement lines in `dist/` are caught by `forbidden-key` (`:259`) and `dist-raw-key` (`:293`).
   - GRID event ids and decompressed files in `dist/` are caught by `uuid` (`:260`), `dist-unlisted` and `dist-hash` (`:373-375`), and `raw-format`.
   - Not enforced: "golden-number files" and structural per-round records (F4), and any content check for spoofed binaries (F2).
2. Pages workflow:
   - It publishes only `dist` (`pages.yml:57-60`, retention 1 day).
   - `--publish` runs before the upload (`:55-56`).
   - The starter commit is pinned and the clone is sparse, outside the repo (`:22`, `:39-42`).
   - The scope-file list is piped into `sparse-checkout add` rather than printed (`:43`).
   - Remaining log issue: F6, the UUID key in a finding path.
3. CI:
   - The tree guard is the first step after checkout, setup and `npm ci` (`ci.yml:23-24`).
   - Dist guard on the built client: `ci.yml:31-34` (but without data, F7).
4. False negatives: none verified as fine. See F1–F6 and F9.
5. False positives: none verified as fine. See F8.

## Triage (lead, 17 Dec 2026)

This review read the guard **as it was before Junie's red-team J5**: both started from copies made at the same time.
That makes it an independent second opinion. Claude found by reading most of the holes that Junie found by
attacking (F1, F2, F3, F5). Each point was checked against the source.

| # | Verdict | What was done | Owner |
|---|---|---|---|
| F1 | **valid, fixed** | Raw keys in an unparseable `.json`: J5's `raw-key-lines` already covered them. Still open after J5 were UUIDs and receipt lines in such a file, and a `.json` with a byte-order mark, which skipped every JSON rule. Now an unparseable `.json` gets all text rules, and the BOM is dropped before parsing. Test `Air review A2: …`. | lead (J5 follow-up) |
| F2 | **valid, fixed** | Media extensions: fixed in the J5 review (`disguised-binary`, `archive-content`). Unknown binaries in the tree were only a warning, so exit 0. They are now an **error**: a file the guard cannot read cannot be committed; real ones go on the allow list. The current tree has none. | lead |
| F3 | **valid, fixed** | Raw keys in tree text: J5's `raw-key-lines`. UUIDs in tree text were always a warning. Now more than 3 in one file is an error, and up to 3 (a short example) stay a warning. | lead |
| F4 | **valid, limit** | A per-round record without GRID keys or real names cannot be told apart from ordinary data in CI. Locally the fingerprint rules cover it. A key-signature rule (`kx`, `ky`, `winType`, `fk` …) on arrays and CSV is a good next step. | E (proposal) |
| F5 | **partly fixed** | Case-insensitive starter folders: fixed by J5. A header-signature rule for starter CSVs (`series_id,game_number`) that works without data: proposal. Real nicknames in fixtures: proposal. | E (proposal) |
| F6 | **partly fixed** | `--publish` without a `dist/` now exits 2 instead of 0. A finding path that can print a UUID key comes from `findForbiddenContent` in `src/shared/contract/validate.ts` (lead's contract): proposal to print `[key]`. Stricter dist UUID and archive levels: proposal. | lead, E |
| F7 | **valid** | CI scans a `dist/` without `data/`, and there is no pre-commit hook yet. A fixture-data `dist` in CI, and the hook before publication: proposal. | E |
| F8 | **partly valid** | Checked: the committed Junie and Air logs did hit the `uuid` rule (Claude run ids; the made-up test ids inside an embedded test file). We did not add an allow-list exception: the import masks UUIDs in the logs, so the guard stays strict. `starter-path` for `src/val/` stays: a strict rule is the point. A committed PDF stays an error by design (SPEC §8.2). | — |
| F9 | **valid** | Compare `isIgnored` with `git check-ignore` over a table of patterns, and test a force-added raw file: proposal. | E |
| F10 | **valid** | A CLI test of `--publish` exit codes: proposal. | E |

Result in the build: leak-guard tests 13 of 13; `node tools/check-no-data.mjs --no-dist` with the real-name
fingerprints: 0 errors, 0 warnings.
