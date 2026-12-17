// Prints the starter-repo paths a scope needs, one per line, for `git sparse-checkout add --stdin` (SPEC §8.2):
// the feeds and ability supplements of every series in the scope. Needs only `val/series.csv` of a sparse clone.
//   node tools/starter-scope-files.ts --data <starter clone> [--scope cloud9|all]
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inScope, type Scope } from '../pipeline/index/build-index.ts';
import { parseCsv, field } from '../pipeline/lib/csv.ts';
import { parseArgs, stringArg } from '../pipeline/lib/args.ts';

/** Paths (relative to the starter root, with a leading slash for non-cone sparse patterns) of a scope's files. */
export function scopeFiles(seriesCsv: string, scope: Scope): string[] {
  const out: string[] = [];
  for (const row of parseCsv(seriesCsv).rows) {
    if (!inScope(scope, field(row, 'event'))) continue;
    out.push(`/${field(row, 'file')}`);
    const sup = field(row, 'ability_supplement');
    if (sup) out.push(`/${sup}`);
  }
  return out;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const data = resolve(stringArg(args, 'data') ?? process.env['STL_DATA_DIR'] ?? '../stl-hackathon-2026-grid-starter');
  const scope = (stringArg(args, 'scope') ?? 'cloud9') as Scope;
  const files = scopeFiles(readFileSync(join(data, 'val', 'series.csv'), 'utf8'), scope);
  process.stdout.write(`${files.join('\n')}\n`);
  console.error(`starter-scope-files: ${files.length} paths for scope ${scope}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
