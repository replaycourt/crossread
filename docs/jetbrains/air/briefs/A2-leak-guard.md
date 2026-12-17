# A2: review the leak guard against SPEC §8.2 (Air CLI, Claude agent, read-only)

You review code you did not write. Tools: read and search only. Do not edit anything.

## Scope

- Specification: `SPEC.md` §8.1 (what the data licence allows) and §8.2 (what the repository, the hosted demo and the
  local mode may and may not contain), plus §10 if it names leak-guard tests.
- Code: `tools/check-no-data.mjs`, `tools/qa/leak-guard.ts`, `tools/qa/gitignore.ts`, their tests
  `tools/qa/leak-guard.test.ts`, the root `.gitignore`, and the workflows `.github/workflows/ci.yml` and
  `.github/workflows/pages.yml`.

## Questions

1. For every row of the §8.2 table, column "Never contains": which rule of the guard enforces it, for the tree and
   for `dist/`? List any item that no rule enforces.
2. The Pages workflow: does it only publish `dist/` as a Pages artifact, run the guard with `--publish` before the
   upload, avoid printing records in logs, and pin the starter commit?
3. CI: does the guard run on the committed tree before anything else, and on the fixture build?
4. False negatives you can see by reading: path or content shapes of GRID raw data or per-round extracts that the
   rules would let through (case of extensions, compressed payloads under other names, allow-list prefixes, the
   custom `.gitignore` parser versus git's own rules).
5. False positives that would block normal work (for example on docs or screenshots).

## Answer format

Markdown, no preamble. At most 10 findings, most important first. For each:
`### Fn: <title>` then **Severity** (leak risk / spec drift / test gap / doc only), **Where** (file:line), **SPEC**
(section and short quote), **Evidence** (a short code quote), **Fix** (one or two sentences).
End with `### Checked and fine`: one line per question 1–5 that you found correct, with the file:line that shows it.
Do not report style or naming. Say "not sure" where you are not sure.
