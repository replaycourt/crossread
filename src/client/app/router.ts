// Compatibility shim for code written against the M0 scaffold router. New code: route.ts (pure codec) and
// store.ts (live state: scope, setScope, setParam, go, linkTo). Note: writing the hash with history.replaceState
// directly bypasses the store; use setScope(..., { replace: true }) or setParams(..., { replace: true }) instead.
import { go, route } from './store.ts';
import type { ScreenId } from './route.ts';

export { TABS, parseHash, formatHash, type Route, type ScreenId } from './route.ts';
export { route };

export function navigate(screen: ScreenId): void {
  go(screen);
}
