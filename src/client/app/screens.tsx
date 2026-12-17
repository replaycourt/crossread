// Screens load as separate chunks: the first view only fetches what it shows (SPEC §11: JS ≤ 180 KB gzip), and a
// screen that fails to load (or is mid-edit in dev) shows an error panel instead of taking the whole app down.
import { signal, type Signal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { EmptyState } from '../ui/index.ts';
import { DefaultSkeleton } from './MatchupState.tsx';
import type { ScreenId } from './route.ts';

type Loaded = { status: 'idle' | 'loading' } | { status: 'ready'; View: ComponentType } | { status: 'error'; message: string };

const LOADERS: Record<ScreenId, () => Promise<ComponentType>> = {
  board: () => import('../screens/board/BoardScreen.tsx').then((m) => m.BoardScreen),
  counters: () => import('../screens/counters/CountersScreen.tsx').then((m) => m.CountersScreen),
  backtest: () => import('../screens/backtest/BacktestScreen.tsx').then((m) => m.BacktestScreen),
  brief: () => import('../screens/brief/BriefScreen.tsx').then((m) => m.BriefScreen),
  method: () => import('../screens/method/MethodScreen.tsx').then((m) => m.MethodScreen),
  kit: () => import('./Kit.tsx').then((m) => m.Kit),
};

const state = new Map<ScreenId, Signal<Loaded>>();

function entry(id: ScreenId): Signal<Loaded> {
  let s = state.get(id);
  if (!s) {
    s = signal<Loaded>({ status: 'idle' });
    state.set(id, s);
  }
  return s;
}

/** Start loading a screen's chunk (on hover over its tab, or right after the first view). */
export function preloadScreen(id: ScreenId): void {
  const s = entry(id);
  if (s.value.status !== 'idle') return;
  s.value = { status: 'loading' };
  LOADERS[id]().then(
    (View) => { s.value = { status: 'ready', View }; },
    (e: unknown) => { s.value = { status: 'error', message: e instanceof Error ? e.message : String(e) }; },
  );
}

export function ScreenView({ id }: { id: ScreenId }) {
  const s = entry(id);
  if (s.value.status === 'idle') queueMicrotask(() => preloadScreen(id));
  const v = s.value;
  if (v.status === 'ready') return <v.View />;
  if (v.status === 'error') {
    return (
      <EmptyState title="This screen could not be loaded" actions={<button type="button" class="btn" onClick={() => location.reload()}>Reload</button>}>
        {v.message}
      </EmptyState>
    );
  }
  return id === 'board' ? <DefaultSkeleton /> : null;
}
