// Hash routes carry the whole view state, so every view is a shareable link (SPEC §2):
//   #/board?home=3429&opp=52324&map=haven&side=def&era=current&buy=all&patch=all&t=buy-15
// Pure parsing and formatting (no DOM); the live state is in store.ts. Tested in route.test.ts.
import { isMapId, type MapId, type Side } from '../../shared/contract/index.ts';

export const TABS = [
  { id: 'board', label: 'Board' },
  { id: 'counters', label: 'Counters' },
  { id: 'backtest', label: 'Backtest' },
  { id: 'brief', label: 'Brief · PDF' },
] as const;

export type TabId = (typeof TABS)[number]['id'];
/** The four tabs, the Method page and the component sheet (`#/kit`, for design review and QA). */
export type ScreenId = TabId | 'method' | 'kit';

const SCREENS: readonly string[] = [...TABS.map((t) => t.id), 'method', 'kit'];

export interface Route {
  screen: ScreenId;
  /** Every query parameter as a string, core and screen-specific alike. */
  params: Record<string, string>;
}

export function parseHash(hash: string): Route {
  const body = hash.replace(/^#\/?/, '');
  const q = body.indexOf('?');
  const path = q < 0 ? body : body.slice(0, q);
  const query = q < 0 ? '' : body.slice(q + 1);
  const screen = (SCREENS.includes(path) ? path : 'board') as ScreenId;
  return { screen, params: Object.fromEntries(new URLSearchParams(query)) };
}

/** Core parameters first in a fixed order (stable, readable links), then the rest alphabetically. */
const ORDER = ['home', 'opp', 'map', 'side', 'era', 'buy', 'patch', 't'];

export function formatHash(route: Route): string {
  const keys = Object.keys(route.params).filter((k) => route.params[k] !== undefined && route.params[k] !== '');
  keys.sort((a, b) => {
    const ia = ORDER.indexOf(a);
    const ib = ORDER.indexOf(b);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    return a < b ? -1 : a > b ? 1 : 0;
  });
  const query = new URLSearchParams(keys.map((k): [string, string] => [k, route.params[k]!])).toString();
  return `#/${route.screen}${query ? `?${query}` : ''}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Scope: the typed core of the route

/** Roster-era option (SPEC §3): current five (≥ 4 of 5, default), exact five, all maps. */
export type EraOption = 'current' | 'exact' | 'all';
/** Round filter on the team's own buy at the barrier drop (SPEC §2.2 "Rounds"). */
export type BuyFilter = 'all' | 'full' | 'ecoforce' | 'pistol';

export const ERA_OPTIONS: readonly EraOption[] = ['current', 'exact', 'all'];
export const BUY_FILTERS: readonly BuyFilter[] = ['all', 'full', 'ecoforce', 'pistol'];

/** Round-clock window in seconds since the barrier drop; buy phase starts at CLOCK_MIN, CLOCK_MAX is open ("1:40+"). */
export interface ClockWindow { from: number; to: number }
export const CLOCK_MIN = -30;
export const CLOCK_MAX = 100;
/** Default window: buy phase to 0:15 (SPEC §2.2). */
export const DEFAULT_WINDOW: ClockWindow = { from: CLOCK_MIN, to: 15 };

export interface Scope {
  /** Home team id (Cloud9 GC 3429 by default). */
  home: string;
  /** Opponent team id. */
  opp: string;
  map: MapId;
  /** The opponent's side ("They defend" = 'def'); the home team plays the other side. */
  side: Side;
  era: EraOption;
  buy: BuyFilter;
  /** 'all', an inclusive patch range "12.02-12.11" or an open one "12.08-" (since 12.08). */
  patch: string;
  t: ClockWindow;
}

export interface ScopeDefaults {
  home: string;
  opp: string;
  map: MapId;
  side?: Side;
}

function bound(v: string): number | undefined {
  if (v === 'buy') return CLOCK_MIN;
  if (v === 'end') return CLOCK_MAX;
  if (v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(CLOCK_MAX, Math.max(CLOCK_MIN, n)) : undefined;
}

/** "buy-15" → {−30, 15}; "0-15"; "15-end"; "-12-30" (negative start) also parses. */
export function parseWindow(value: string | undefined): ClockWindow {
  if (!value) return { ...DEFAULT_WINDOW };
  const m = /^(buy|end|-?\d+(?:\.\d+)?)-(buy|end|-?\d+(?:\.\d+)?)$/.exec(value);
  if (!m) return { ...DEFAULT_WINDOW };
  const from = bound(m[1]!);
  const to = bound(m[2]!);
  if (from === undefined || to === undefined || to <= from) return { ...DEFAULT_WINDOW };
  return { from, to };
}

export function formatWindow(w: ClockWindow): string {
  const f = (v: number) => (v <= CLOCK_MIN ? 'buy' : v >= CLOCK_MAX ? 'end' : String(Math.round(v * 10) / 10));
  return `${f(w.from)}-${f(w.to)}`;
}

/** Does the ready-made PDF (tools/pdf.mjs: one per featured matchup, on its featured side, no filters) show this scope? */
export function matchesReadyPdf(s: Scope, featured: readonly { home: string; opp: string; map: string; side?: Side }[]): boolean {
  const f = featured.find((x) => x.home === s.home && x.opp === s.opp && x.map === s.map);
  return !!f && s.side === (f.side ?? 'def') && s.era === 'current' && s.buy === 'all' && s.patch === 'all';
}

/** " · exact five only" for a caption; empty for the default (current roster, one substitute allowed). */
export function eraCaption(era: EraOption): string {
  return { current: '', exact: ' · exact five only', all: ' · all rosters' }[era];
}

/** " · full buys only" for a caption; empty without a buy filter. */
export function buyCaption(buy: BuyFilter): string {
  return { all: '', full: ' · full buys only', ecoforce: ' · eco and force buys only', pistol: ' · pistol rounds only' }[buy];
}

/** " · since patch 12.08" or " · patches 12.02–12.05" for a caption; empty without a patch filter. */
export function patchCaption(patch: string): string {
  if (patch === 'all') return '';
  const [lo, hi] = patch.split('-');
  return hi ? ` · patches ${lo}–${hi}` : ` · since patch ${lo}`;
}

/**
 * The Board opens short: one sentence, one place on the map, one call. `view=full` shows every panel; so does a link
 * that asks for something only the full board has (own layers, one player, "Scout yourself").
 */
export function boardView(p: Record<string, string>): 'short' | 'full' {
  return p['view'] === 'full' || (p['view'] !== 'short' && (p['self'] === '1' || !!p['layers'] || !!p['player'])) ? 'full' : 'short';
}

/** Typed scope from route params, falling back to the defaults (featured matchup) for anything missing or bad. */
export function scopeFromParams(p: Record<string, string>, d: ScopeDefaults): Scope {
  const map = p['map'] && isMapId(p['map']) ? p['map'] : d.map;
  const side: Side = p['side'] === 'atk' || p['side'] === 'def' ? p['side'] : (d.side ?? 'def');
  const era = (ERA_OPTIONS as readonly string[]).includes(p['era'] ?? '') ? (p['era'] as EraOption) : 'current';
  const buy = (BUY_FILTERS as readonly string[]).includes(p['buy'] ?? '') ? (p['buy'] as BuyFilter) : 'all';
  const patch = p['patch'] && /^(all|\d+\.\d+-(\d+\.\d+)?)$/.test(p['patch']) ? p['patch'] : 'all';
  return {
    home: p['home'] && /^\d+$/.test(p['home']) ? p['home'] : d.home,
    opp: p['opp'] && /^\d+$/.test(p['opp']) ? p['opp'] : d.opp,
    map,
    side,
    era,
    buy,
    patch,
    t: parseWindow(p['t']),
  };
}

/** Core params of a scope (always written in full, so a copied link reproduces the view exactly). */
export function paramsFromScope(s: Scope): Record<string, string> {
  return {
    home: s.home,
    opp: s.opp,
    map: s.map,
    side: s.side,
    era: s.era,
    buy: s.buy,
    patch: s.patch,
    t: formatWindow(s.t),
  };
}
