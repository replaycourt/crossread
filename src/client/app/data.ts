// Loading the static files `npm run prep` writes to public/data/ (SPEC §4.2). Each file is one cached signal of a
// Load state; components read `.value` and re-render when it arrives. No other requests are made at runtime.
import { computed, effect, signal, type ReadonlySignal, type Signal } from '@preact/signals';
import type { Baselines, Index, IndexTeam, Manifest, MapGeometry, MapId, ModelCard, ReadabilityIndex, TeamMapShard, TeamReadability } from '../../shared/contract/index.ts';
import { scopeDefaults } from './store.ts';

export type Load<T> =
  | { state: 'loading' }
  | { state: 'ready'; data: T }
  /** 404 (or the dev server's HTML fallback): the file is not in this build, e.g. a team outside the hosted scope. */
  | { state: 'missing'; path: string }
  | { state: 'error'; path: string; message: string };

/** Base URL of the data folder, relative to index.html (works on any static host and sub-path). */
export const DATA_BASE = './data/';

export const paths = {
  index: 'index.json',
  manifest: 'manifest.json',
  modelCard: 'model-card.json',
  geometry: (map: MapId) => `maps/${map}.json`,
  shard: (team: string, map: MapId) => `t/${team}/${map}.json`,
  baselines: (map: MapId) => `baselines/${map}.json`,
  readability: 'readability.json',
  teamReadability: (team: string) => `t/${team}/readability.json`,
} as const;

const cache = new Map<string, Signal<Load<unknown>>>();

class MissingFile extends Error {}

async function get(path: string): Promise<unknown> {
  const res = await fetch(DATA_BASE + path);
  if (res.status === 404) throw new MissingFile(path);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const type = res.headers.get('content-type') ?? '';
  if (type.includes('text/html')) throw new MissingFile(path);
  return res.json();
}

/** The Load signal of a data file (relative to data/); the first call starts the request. */
export function resource<T>(path: string): ReadonlySignal<Load<T>> {
  let s = cache.get(path);
  if (!s) {
    const created = signal<Load<unknown>>({ state: 'loading' });
    cache.set(path, created);
    s = created;
    get(path).then(
      (data) => { created.value = { state: 'ready', data }; },
      (err: unknown) => {
        created.value = err instanceof MissingFile
          ? { state: 'missing', path }
          : { state: 'error', path, message: err instanceof Error ? err.message : String(err) };
      },
    );
  }
  return s as ReadonlySignal<Load<T>>;
}

export const index = computed(() => resource<Index>(paths.index).value);
export const manifest = computed(() => resource<Manifest>(paths.manifest).value);
export const modelCard = computed(() => resource<ModelCard>(paths.modelCard).value);

export function geometry(map: MapId): Load<MapGeometry> {
  return resource<MapGeometry>(paths.geometry(map)).value;
}

export function shard(team: string, map: MapId): Load<TeamMapShard> {
  return resource<TeamMapShard>(paths.shard(team, map)).value;
}

/** A prep output this build may not have: 'absent' when manifest.json does not list it (then it is never requested). */
export type Optional<T> = Load<T> | { state: 'absent'; path: string };

export function optional<T>(path: string): Optional<T> {
  const m = manifest.value;
  if (m.state === 'loading') return { state: 'loading' };
  if (m.state !== 'ready' || !Object.hasOwn(m.data.hashes ?? {}, path)) return { state: 'absent', path };
  return resource<T>(path).value;
}

/** League baselines of a map (SPEC §5 M14; the league rate next to a habit), when the build has them. */
export function baselines(map: MapId): Optional<Baselines> {
  return optional<Baselines>(paths.baselines(map));
}

/** Self-scout readability of every team and the corpus stability check (SPEC §7.6), when the build has it. */
export const readabilityIndex = computed(() => optional<ReadabilityIndex>(paths.readability));

/** A team's own frozen briefs scored on its own maps (SPEC §7.6): "Scout yourself" and "Break your own habit". */
export function teamReadability(team: string): Optional<TeamReadability> {
  return optional<TeamReadability>(paths.teamReadability(team));
}

const teamsById = computed(() => {
  const i = index.value;
  return new Map<string, IndexTeam>(i.state === 'ready' ? i.data.teams.map((t) => [t.id, t]) : []);
});

export function teamById(id: string): IndexTeam | undefined {
  return teamsById.value.get(id);
}

/** Home teams offered in the picker (SPEC §2.1); in local mode (scope 'all') any team can be home. */
export const HOME_TEAMS: readonly { id: string; label: string }[] = [
  { id: '3429', label: 'Cloud9 GC' },
  { id: '79', label: 'Cloud9 (VCT 2025)' },
];

// The first featured matchup is the default view of a bare URL.
effect(() => {
  const i = index.value;
  if (i.state !== 'ready') return;
  const f = i.data.featured[0];
  if (f) scopeDefaults.value = { home: f.home, opp: f.opp, map: f.map, side: f.side ?? 'def' };
});
