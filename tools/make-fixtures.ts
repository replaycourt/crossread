// Generates the synthetic test fixtures (SPEC §10) from tests/fixtures/lib/scenarios.ts:
//   node tools/make-fixtures.ts                  write tests/fixtures/{feeds,meta,val}/**
//   node tools/make-fixtures.ts --check          exit 1 when the files on disk are stale
//   node tools/make-fixtures.ts --data-dir <d>   also write a starter-like data dir (zstd feeds + meta) for running
//                                                `npm run meta-check -- --data <d>` end to end (outside the repo)
// Fixtures hold made-up teams, players and positions only; feeds are JSON arrays (never .jsonl or .zst in the repo).
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zstdCompressSync } from 'node:zlib';
import { buildFixtureCorpus, feedFileText, metaCsvFiles } from '../tests/fixtures/lib/scenarios.ts';

export const FIXTURE_DIR = fileURLToPath(new URL('../tests/fixtures/', import.meta.url));

/** Every generated fixture file, keyed by path relative to tests/fixtures/. */
export function renderFixtureFiles(): Record<string, string> {
  const corpus = buildFixtureCorpus();
  const files: Record<string, string> = { ...metaCsvFiles(corpus) };
  for (const s of corpus) {
    if (s.lines.length > 0) files[`feeds/${s.seriesId}.feed.json`] = feedFileText(s.lines);
    if (s.supplement.length > 0) files[`feeds/${s.seriesId}.sup.json`] = feedFileText(s.supplement);
  }
  return files;
}

export function staleFixtureFiles(files = renderFixtureFiles()): string[] {
  return Object.entries(files)
    .filter(([rel, text]) => {
      const path = join(FIXTURE_DIR, rel);
      return !existsSync(path) || readFileSync(path, 'utf8') !== text;
    })
    .map(([rel]) => rel);
}

function write(path: string, data: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

function main(argv: readonly string[]): void {
  const files = renderFixtureFiles();
  if (argv.includes('--check')) {
    const stale = staleFixtureFiles(files);
    if (stale.length > 0) {
      console.error(`stale fixtures (run npm run fixtures): ${stale.join(', ')}`);
      process.exitCode = 1;
    } else console.log(`fixtures up to date (${Object.keys(files).length} files)`);
    return;
  }
  for (const [rel, text] of Object.entries(files)) write(join(FIXTURE_DIR, rel), text);
  console.log(`wrote ${Object.keys(files).length} fixture files to ${FIXTURE_DIR}`);
  const at = argv.indexOf('--data-dir');
  const dataDir = at >= 0 ? argv[at + 1] : undefined;
  if (dataDir) {
    const root = resolve(dataDir);
    for (const [rel, text] of Object.entries(files)) if (!rel.startsWith('feeds/')) write(join(root, rel), text);
    for (const s of buildFixtureCorpus()) {
      if (s.lines.length === 0) continue;
      write(join(root, `val/events_${s.seriesId}_grid.jsonl.zst`), zstdCompressSync(Buffer.from(`${s.lines.join('\n')}\n`)));
      write(join(root, `val-ability-supplements/${s.seriesId}.jsonl.zst`), zstdCompressSync(Buffer.from(`${s.supplement.join('\n')}\n`)));
    }
    console.log(`wrote a fixture data dir to ${root}`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
