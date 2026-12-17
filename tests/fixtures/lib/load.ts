// Test helpers: read the generated fixture feeds and supplements and stream them through the real zstd + line path
// in memory.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { zstdCompressSync } from 'node:zlib';
import type { Readable } from 'node:stream';
import { zstdStreamFrom } from '../../../pipeline/stream/lines.ts';
import { processSeriesStream, type SeriesRun } from '../../../pipeline/series.ts';
import type { ExtractOptions } from '../../../pipeline/replay/events.ts';
import { linesFromFeedFile } from './scenarios.ts';

export const FIXTURE_DATA_DIR = fileURLToPath(new URL('../', import.meta.url));

export type FixtureKind = 'feed' | 'sup';

export function fixtureLines(seriesId: string, kind: FixtureKind = 'feed'): string[] {
  return linesFromFeedFile(readFileSync(new URL(`../feeds/${seriesId}.${kind}.json`, import.meta.url), 'utf8'));
}

/**
 * A fixture feed or supplement as a zstd stream with a small output chunk size, so long lines span many chunks
 * (exercises the line joiner).
 */
export function fixtureZstdStream(seriesId: string, chunkSize = 4096, kind: FixtureKind = 'feed'): Readable {
  const text = `${fixtureLines(seriesId, kind).join('\n')}\n`;
  return zstdStreamFrom(zstdCompressSync(Buffer.from(text)), chunkSize);
}

/** Feed + supplement of a fixture series through the pipeline's series processor. */
export function runFixtureSeries(seriesId: string, options: ExtractOptions = {}): Promise<SeriesRun> {
  return processSeriesStream(seriesId, fixtureZstdStream(seriesId), options, fixtureZstdStream(seriesId, 4096, 'sup'));
}
