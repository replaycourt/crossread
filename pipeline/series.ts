// One series feed (+ its ability supplement) → replayed games → round models. Runs inside a pool worker
// (pipeline/worker.ts) or directly in tests.
import { existsSync } from 'node:fs';
import type { Readable } from 'node:stream';
import { extractLine, newExtractStats, type ExtractOptions, type ExtractStats } from './replay/events.ts';
import { Replay, type ReplayStats } from './replay/replay.ts';
import { buildGame, type GameModel } from './round/model.ts';
import { forEachLine, openZstdFile, type LineStats } from './stream/lines.ts';
import { emptySupplement, readSupplement, type Supplement } from './stream/supplement.ts';

export interface SeriesRun {
  seriesId: string;
  games: GameModel[];
  replay: ReplayStats;
  extract: ExtractStats;
  lines: LineStats;
  supplement: { lines: number; joined: number; notInGrid: number; medianFrameMs: number | null; hz: 1 | 5 | null };
  ms: number;
}

export async function processSeriesStream(
  seriesId: string,
  source: Readable | AsyncIterable<Uint8Array>,
  options: ExtractOptions = {},
  supplementSource?: Readable | AsyncIterable<Uint8Array>,
): Promise<SeriesRun> {
  const started = performance.now();
  const sup: Supplement = supplementSource ? await readSupplement(supplementSource) : emptySupplement();
  const replay = new Replay();
  const extract = newExtractStats();
  const lines = await forEachLine(source, (line) => {
    for (const ev of extractLine(line, extract, options)) replay.push(ev);
  });
  const games = replay.finish().map((g) => buildGame(g, sup.byEventId));
  let joined = 0;
  for (const g of games) for (const r of g.rounds) for (const c of r.casts) if (c.sup) joined++;
  return {
    seriesId, games, replay: replay.stats, extract, lines,
    supplement: { lines: sup.lines, joined, notInGrid: sup.notInGrid, medianFrameMs: sup.medianFrameMs, hz: sup.hz },
    ms: performance.now() - started,
  };
}

export function processSeriesFile(seriesId: string, feedPath: string, options: ExtractOptions = {}, supplementPath?: string): Promise<SeriesRun> {
  const sup = supplementPath && existsSync(supplementPath) ? openZstdFile(supplementPath) : undefined;
  return processSeriesStream(seriesId, openZstdFile(feedPath), options, sup);
}
