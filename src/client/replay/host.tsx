// Mounts the round replay over whatever screen is open when the route carries `replay=` (link.ts). The drawer's code is
// its own chunk, fetched the first time a replay opens, so the first view stays inside the JS budget (SPEC §11).
import { signal } from '@preact/signals';
import type { ComponentType } from 'preact';
import { printMode, route } from '../app/store.ts';
import { parseAt, parseReplay, type ReplayRef } from './link.ts';

type Drawer = ComponentType<{ refr: ReplayRef; at: number | undefined }>;

const view = signal<Drawer | null>(null);
let requested = false;

function load(): void {
  if (requested) return;
  requested = true;
  import('./ReplayDrawer.tsx').then(
    (m) => { view.value = m.ReplayDrawer; },
    () => { requested = false; },
  );
}

export function ReplayHost() {
  const p = route.value.params;
  const ref = parseReplay(p['replay']);
  if (!ref || printMode.value) return null;
  const D = view.value;
  if (!D) {
    load();
    return null;
  }
  return <D refr={ref} at={parseAt(p['at'])} />;
}
