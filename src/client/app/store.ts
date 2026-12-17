// Live view state. The hash is the single source of truth (SPEC §2): every change goes through the URL, so back /
// forward, reload and shared links all reproduce the view. Screens read `scope.value` and `useParam()`; they write
// with `setScope()`, `setParam()` and `go()`.
import { computed, signal } from '@preact/signals';
import {
  CLOCK_MAX, CLOCK_MIN, formatHash, paramsFromScope, parseHash, scopeFromParams,
  type ClockWindow, type Route, type Scope, type ScopeDefaults, type ScreenId,
} from './route.ts';

export const route = signal<Route>(parseHash(location.hash));

function syncFromLocation(): void {
  if (formatHash(route.value) === location.hash) return;
  route.value = parseHash(location.hash);
}
window.addEventListener('hashchange', syncFromLocation);
window.addEventListener('popstate', syncFromLocation);

/** Defaults for a bare URL: the first featured matchup of the index (set by data.ts once the index is in). */
export const scopeDefaults = signal<ScopeDefaults>({ home: '3429', opp: '52324', map: 'haven', side: 'def' });

/** The typed core of the route: home, opponent, map, their side, era, buy, patch, round-clock window. */
export const scope = computed<Scope>(() => scopeFromParams(route.value.params, scopeDefaults.value));

export const screen = computed<ScreenId>(() => route.value.screen);

/** `#/brief?…&print=1`: the print layout without the app frame (SPEC §2.5). */
export const printMode = computed(() => route.value.params['print'] === '1');

/** Round-clock playback (Space toggles it anywhere on the Board; the clock component sweeps the window). */
export const clockPlaying = signal(false);

export interface WriteOptions {
  /** Replace the history entry instead of adding one (continuous changes: dragging, playback). */
  replace?: boolean;
}

/**
 * The route as the address bar has it now. A navigation whose hashchange event is still queued (or a hash written
 * around the store) makes the signal stale; every writer starts from this, so it never writes an old screen back.
 */
function current(): Route {
  syncFromLocation();
  return route.value;
}

function write(next: Route, opts: WriteOptions = {}): void {
  const hash = formatHash(next);
  if (hash === location.hash && formatHash(route.value) === hash) return;
  if (opts.replace) history.replaceState(history.state, '', hash);
  else history.pushState(history.state, '', hash);
  route.value = next;
}

function withScope(params: Record<string, string>, s: Scope): Record<string, string> {
  return { ...params, ...paramsFromScope(s) };
}

/** Change part of the scope; the other params stay. */
export function setScope(patch: Partial<Scope>, opts?: WriteOptions): void {
  const r = current();
  write({ screen: r.screen, params: withScope(r.params, { ...scope.value, ...patch }) }, opts);
}

/** Switch screen, optionally changing scope and screen params at the same time. */
export function go(to: ScreenId, patch: Partial<Scope> = {}, params: Record<string, string | null> = {}): void {
  const r = current();
  write({ screen: to, params: mergeParams(withScope(r.params, { ...scope.value, ...patch }), params) });
}

/** href for a link to a screen with the current scope (plus changes): `<a href={linkTo('method')}>`. */
export function linkTo(to: ScreenId, patch: Partial<Scope> = {}, params: Record<string, string | null> = {}): string {
  return formatHash({ screen: to, params: mergeParams(withScope(route.value.params, { ...scope.value, ...patch }), params) });
}

function mergeParams(base: Record<string, string>, extra: Record<string, string | null>): Record<string, string> {
  const out = { ...base };
  for (const [k, v] of Object.entries(extra)) {
    if (v === null) delete out[k];
    else out[k] = v;
  }
  return out;
}

/** Read a screen-specific param (e.g. C's `band`, B's `layers`); reading inside a component subscribes it. */
export function useParam(name: string, fallback = ''): string {
  return route.value.params[name] ?? fallback;
}

/** Write a screen-specific param; `null` removes it. */
export function setParam(name: string, value: string | null, opts?: WriteOptions): void {
  setParams({ [name]: value }, opts);
}

export function setParams(values: Record<string, string | null>, opts?: WriteOptions): void {
  const r = current();
  write({ screen: r.screen, params: withScope(mergeParams(r.params, values), scope.value) }, opts);
}

/** Make a bare or partial URL explicit (all core params), without a new history entry. */
export function normalizeUrl(): void {
  const r = current();
  write({ screen: r.screen, params: withScope(r.params, scope.value) }, { replace: true });
}

/** Shift the round-clock window by `seconds`, keeping its width, inside buy phase … 1:40+. */
export function nudgeWindow(seconds: number, opts: WriteOptions = { replace: true }): void {
  const w = scope.value.t;
  const width = w.to - w.from;
  let from = w.from + seconds;
  from = Math.max(CLOCK_MIN, Math.min(CLOCK_MAX - width, from));
  setScope({ t: { from, to: from + width } satisfies ClockWindow }, opts);
}
