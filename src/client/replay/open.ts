// Opening and closing the round replay from any receipt (Board drawer, Counters, Backtest strip, own-habit card):
// the replay lives in the route (link.ts), so Back closes it and a copied link reopens it.
import { setParams } from '../app/store.ts';
import { formatAt, formatReplay, viewUnder, type ReplayRef } from './link.ts';

/** The view the last openReplay pushed the replay over, while that history entry is the current one. */
let pushedOver: string | null = null;

/** Open the replay of a round, positioned at `at` seconds (the receipt's round time). */
export function openReplay(ref: ReplayRef, at?: number): void {
  const before = location.hash;
  setParams({ replay: formatReplay(ref), at: at === undefined ? null : formatAt(at) });
  if (location.hash !== before) pushedOver = viewUnder(before);
}

export function closeReplay(): void {
  const over = pushedOver;
  pushedOver = null;
  // opened by a click here: step back to the entry under it; a shared link or a reload: drop the params in place
  if (over !== null && viewUnder(location.hash) === over) history.back();
  else setParams({ replay: null, at: null }, { replace: true });
}

/** Switch to another round of the same map without a new history entry (score strip, ‹ ›). */
export function switchReplay(ref: ReplayRef, at?: number): void {
  setParams({ replay: formatReplay(ref), at: at === undefined ? null : formatAt(at) }, { replace: true });
}
