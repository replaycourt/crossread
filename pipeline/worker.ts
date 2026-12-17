// Pool worker: processes one series per message. 'check' replies with a compact digest (counts per game); 'prep'
// also returns the round models (without GRID event ids), the calibration pairs and the touched map cells.
import { parentPort } from 'node:worker_threads';
import { digestGame, type GameDigest } from './checks/digest.ts';
import { seriesOccupancy, type SeriesOccupancy } from './geometry/occupancy.ts';
import type { ExtractStats } from './replay/events.ts';
import type { ReplayStats } from './replay/replay.ts';
import type { CalibrationPair, GameModel } from './round/model.ts';
import { processSeriesFile, type SeriesRun } from './series.ts';
import type { LineStats } from './stream/lines.ts';

export interface SeriesTask {
  seriesId: string;
  feedPath: string;
  supplementPath?: string;
  /** Compressed feed size in bytes (scheduling: largest first). */
  bytes: number;
  mode?: 'check' | 'prep';
}

export interface SeriesDigest {
  seriesId: string;
  bytes: number;
  ms: number;
  lines: LineStats;
  extract: ExtractStats;
  replay: ReplayStats;
  supplement: SeriesRun['supplement'];
  games: GameDigest[];
  /** prep only */
  models?: GameModel[];
  pairs?: CalibrationPair[];
  occupancy?: Record<string, SeriesOccupancy>;
}

export type WorkerReply<R> = { ok: true; result: R } | { ok: false; task: SeriesTask; error: string };

/** Drops what never leaves the worker: GRID event ids, damage positions, per-round pairs. */
function strip(models: GameModel[]): { models: GameModel[]; pairs: CalibrationPair[] } {
  const pairs: CalibrationPair[] = [];
  for (const g of models) {
    for (const r of g.rounds) {
      pairs.push(...r.pairs);
      r.pairs = [];
      r.damagePositions = [];
      for (const c of r.casts) c.id = '';
    }
  }
  return { models, pairs };
}

export async function digestSeries(task: SeriesTask): Promise<SeriesDigest> {
  const run = await processSeriesFile(task.seriesId, task.feedPath, {}, task.supplementPath);
  const digest: SeriesDigest = {
    seriesId: task.seriesId, bytes: task.bytes, ms: run.ms, lines: run.lines, extract: run.extract,
    replay: run.replay, supplement: run.supplement, games: run.games.map(digestGame),
  };
  if (task.mode === 'prep') {
    digest.occupancy = seriesOccupancy(run.games);
    const { models, pairs } = strip(run.games);
    digest.models = models;
    digest.pairs = pairs;
  }
  return digest;
}

const port = parentPort;
if (port) {
  port.on('message', (task: SeriesTask) => {
    digestSeries(task).then(
      (result) => port.postMessage({ ok: true, result } satisfies WorkerReply<SeriesDigest>),
      (err: unknown) =>
        port.postMessage({ ok: false, task, error: err instanceof Error ? (err.stack ?? err.message) : String(err) } satisfies WorkerReply<SeriesDigest>),
    );
  });
}
