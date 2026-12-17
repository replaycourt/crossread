// The matchup in view: index, map geometry and both teams' shards cut to the scope. Every screen starts here:
//   const m = matchup.value; if (m.state !== 'ready') return <MatchupState load={m} />;
//   const { home, opp, geometry } = m.data;
import { computed } from '@preact/signals';
import type { Index, IndexTeam, MapGeometry, MapId } from '../../shared/contract/index.ts';
import { geometry, index, shard, teamById, type Load } from './data.ts';
import type { Scope } from './route.ts';
import { selectTeam, type TeamScope } from './select.ts';
import { scope } from './store.ts';
import { otherSide } from '../ui/format.ts';

export interface Matchup {
  /** The scope without the round-clock window (read `scope.value.t` for that). */
  scope: Omit<Scope, 't'>;
  index: Index;
  geometry: MapGeometry;
  /** Home team (Cloud9 GC by default) on the other side of `scope.side`. */
  home: TeamScope;
  /** Opponent on `scope.side`. */
  opp: TeamScope;
}

/** Why a matchup cannot be shown, with what the UI needs to explain it (SPEC §2.7). */
export type MatchupProblem =
  | { state: 'unknown-team'; teamId: string }
  | { state: 'no-maps'; team: IndexTeam; map: MapId; nearest: MapId | null }
  | { state: 'out-of-scope'; team: IndexTeam | undefined; path: string };

export type MatchupLoad = Load<Matchup> | MatchupProblem;

/** Screen-root data-state for QA (docs/qa/README.md): loading | ready | empty | missing | error. */
export type QaState = 'loading' | 'ready' | 'thin' | 'empty' | 'missing' | 'error';

export function qaState(load: MatchupLoad): QaState {
  switch (load.state) {
    case 'ready': return 'ready';
    case 'loading': return 'loading';
    case 'no-maps':
    case 'unknown-team': return 'empty';
    case 'out-of-scope':
    case 'missing': return 'missing';
    case 'error': return 'error';
  }
}

/** The map where a team has the most in-era maps (the "nearest useful alternative"). */
export function deepestMap(team: IndexTeam, except?: MapId): MapId | null {
  let best: MapId | null = null;
  let bestN = 0;
  for (const [map, d] of Object.entries(team.maps) as [MapId, NonNullable<IndexTeam['maps'][MapId]>][]) {
    if (map === except) continue;
    const n = d.era * 1000 + d.all;
    if (n > bestN) { best = map; bestN = n; }
  }
  return best;
}

// The scope without the round-clock window: dragging or playing the clock must not rebuild the team scopes (and
// everything memoized on them), so this keeps its identity while only `t` changes.
let lastCore: Omit<Scope, 't'> | null = null;
const scopeCore = computed(() => {
  const { t: _t, ...core } = scope.value;
  if (lastCore && JSON.stringify(lastCore) === JSON.stringify(core)) return lastCore;
  lastCore = core;
  return core;
});

export const matchup = computed<MatchupLoad>(() => {
  const s = scopeCore.value;
  const i = index.value;
  if (i.state !== 'ready') return i;
  const homeTeam = teamById(s.home);
  const oppTeam = teamById(s.opp);
  if (!homeTeam) return { state: 'unknown-team', teamId: s.home };
  if (!oppTeam) return { state: 'unknown-team', teamId: s.opp };
  for (const t of [oppTeam, homeTeam]) {
    if (!t.maps[s.map]) return { state: 'no-maps', team: t, map: s.map, nearest: deepestMap(t, s.map) };
  }
  const g = geometry(s.map);
  const hs = shard(s.home, s.map);
  const os = shard(s.opp, s.map);
  for (const [load, team] of [[os, oppTeam], [hs, homeTeam]] as const) {
    if (load.state === 'missing') return { state: 'out-of-scope', team, path: load.path };
    if (load.state === 'error') return load;
  }
  if (g.state === 'missing' || g.state === 'error') return g.state === 'missing' ? { state: 'out-of-scope', team: undefined, path: g.path } : g;
  if (g.state !== 'ready' || hs.state !== 'ready' || os.state !== 'ready') return { state: 'loading' };
  const common = { era: s.era, buy: s.buy, patch: s.patch };
  return {
    state: 'ready',
    data: {
      scope: s,
      index: i.data,
      geometry: g.data,
      opp: selectTeam(oppTeam, os.data, { ...common, side: s.side, vsTeam: s.home }),
      home: selectTeam(homeTeam, hs.data, { ...common, side: otherSide(s.side), vsTeam: s.opp }),
    },
  };
});
