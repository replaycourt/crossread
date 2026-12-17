#!/usr/bin/env node
// Leak guard (owner: E; SPEC §8.2, §10): fails when GRID raw files, extracts or per-round records beyond §8.2 are in
// the files a commit would contain, or when a built dist/ holds anything the hosted demo must not publish.
//
//   node tools/check-no-data.mjs                 tree + dist/ (when it exists)
//   node tools/check-no-data.mjs --dist <dir>    scan another build (e.g. a fixture build in ideas/.tmp)
//   node tools/check-no-data.mjs --no-dist       tree only (pre-commit hook)
//   node tools/check-no-data.mjs --publish       dist must exist and be the Cloud9 scope, warnings fail (CI before
//                                                the Pages upload)
//   node tools/check-no-data.mjs --data <dir>    starter clone for real-name/id fingerprints (default $STL_DATA_DIR,
//                                                then ../stl-hackathon-2026-grid-starter next to the repository as in
//                                                the README; CI runs without)
//   node tools/check-no-data.mjs --json <file>   also write the findings as JSON
//
// Exit 1 on any error; warnings print but pass, except under --publish, where every warning (tree or dist) fails too.
// Exit 2 when there is nothing to check (--dist missing, or --publish without a build). The output names files and
// rules, never the matched content. Rules and the allow list: tools/qa/leak-guard.ts.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { BUILD_ROOT, defaultDataDir, loadFingerprints, scanDist, scanTree, sortFindings } from './qa/leak-guard.ts';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined; };

const root = resolve(value('root') ?? BUILD_ROOT);
const distArg = value('dist');
const dist = flag('no-dist') ? null : resolve(distArg ?? join(root, 'dist'));
const dataDir = defaultDataDir(value('data'));
const fingerprints = dataDir ? loadFingerprints(dataDir) : null;

const t0 = Date.now();
const tree = flag('no-tree') ? null : scanTree(root, fingerprints);
let distResult = null;
if (dist && existsSync(dist)) distResult = scanDist(dist, fingerprints, { publish: flag('publish') });
else if (distArg) { console.error(`check-no-data: --dist ${distArg} does not exist`); process.exit(2); }
// --publish guards an upload: without a build there is nothing it could have checked (Air review A2, F6)
else if (flag('publish')) { console.error('check-no-data: --publish needs a build, but there is no dist/'); process.exit(2); }

// an upload has no second look: under --publish a warning is a failure (Air review A2, F6)
const strict = (f) => (flag('publish') && f.severity === 'warning' ? { ...f, severity: 'error', detail: `${f.detail} [a warning; --publish fails on warnings]` } : f);
const findings = sortFindings([
  ...(tree?.findings ?? []).map((f) => strict({ ...f, where: 'tree' })),
  ...(distResult?.findings ?? []).map((f) => strict({ ...f, where: 'dist' })),
]);
const errors = findings.filter((f) => f.severity === 'error');
const warnings = findings.filter((f) => f.severity === 'warning');

const fpText = fingerprints ? `fingerprints ${fingerprints.nicknames.size + fingerprints.phraseNicknames.length} players / ${fingerprints.seriesIds.size} series / ${fingerprints.gameKeys.size} games` : 'no starter data on this machine: name and id rules skipped';
console.log(`check-no-data: tree ${tree ? `${tree.scanned} files${tree.ignoredRaw ? `, ${tree.ignoredRaw} ignored raw` : ''}` : 'skipped'}; dist ${distResult ? `${distResult.scanned} files (data/ ${distResult.dataFiles}, scope ${distResult.scope ?? '-'})` : 'none'}; ${fpText}; ${Date.now() - t0} ms`);
// group repeated findings of one rule in one folder so a bad build does not print thousands of lines
const shown = new Map();
for (const f of findings) {
  const folder = f.file.includes('/') ? f.file.slice(0, f.file.lastIndexOf('/')) : '.';
  const key = `${f.where}|${f.severity}|${f.rule}|${folder}`;
  const n = (shown.get(key) ?? 0) + 1;
  shown.set(key, n);
  if (n <= 5) console.log(`${f.severity === 'error' ? 'ERROR' : 'WARN '} ${f.where.padEnd(4)} ${f.rule.padEnd(16)} ${f.file}${f.line ? `:${f.line}` : ''}  ${f.detail}`);
  else if (n === 6) console.log(`      … more ${f.rule} in ${f.where} ${folder}/ (see --json)`);
}
console.log(`check-no-data: ${errors.length} error(s), ${warnings.length} warning(s)`);
const jsonOut = value('json');
if (jsonOut) {
  mkdirSync(dirname(resolve(jsonOut)), { recursive: true });
  writeFileSync(resolve(jsonOut), JSON.stringify({ when: new Date().toISOString(), root, dist: distResult ? dist : null, scope: distResult?.scope ?? null, fingerprints: !!fingerprints, findings }, null, 1));
}
process.exitCode = errors.length ? 1 : 0;
