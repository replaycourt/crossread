// Worker pool for per-series work (SPEC §4.1): `min(4, cores / 4)` threads by default, one series per message,
// largest feeds first for an even finish. Workers are terminated when the pool ends or fails.
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { SeriesTask, WorkerReply } from './worker.ts';

export function defaultThreads(): number {
  return Math.max(1, Math.min(4, Math.floor(availableParallelism() / 4)));
}

export interface PoolOptions {
  threads?: number;
  /** Called after every finished task (progress output). */
  onDone?: (done: number, total: number) => void;
}

export interface PoolResult<R> {
  results: R[];
  errors: { task: SeriesTask; error: string }[];
}

const WORKER_URL = new URL('./worker.ts', import.meta.url);

export async function runSeriesPool<R>(tasks: readonly SeriesTask[], options: PoolOptions = {}): Promise<PoolResult<R>> {
  const threads = Math.max(1, Math.min(options.threads ?? defaultThreads(), tasks.length || 1));
  const results: R[] = [];
  const errors: PoolResult<R>['errors'] = [];
  let next = 0;
  let done = 0;
  const workers: Worker[] = [];
  try {
    await Promise.all(
      Array.from({ length: threads }, () =>
        new Promise<void>((resolve, reject) => {
          const worker = new Worker(WORKER_URL);
          workers.push(worker);
          const feed = () => {
            const task = tasks[next++];
            if (!task) {
              resolve();
              return;
            }
            worker.postMessage(task);
          };
          worker.on('message', (reply: WorkerReply<R>) => {
            if (reply.ok) results.push(reply.result);
            else errors.push({ task: reply.task, error: reply.error });
            done++;
            options.onDone?.(done, tasks.length);
            feed();
          });
          worker.on('error', reject);
          worker.on('exit', (code) => {
            if (code !== 0) reject(new Error(`worker exited with code ${code}`));
          });
          feed();
        }),
      ),
    );
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  return { results, errors };
}
