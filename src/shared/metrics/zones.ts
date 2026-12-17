// Zones and plant sites (SPEC §4.3, DATA §7): the nearest valorant-api callout names the zone ("A Long"), its
// super-region groups it (A, B, C, Mid, Atk, Def). A plant's site = the site of the nearest A/B/C callout; when the
// nearest callout of another site is less than 5 m farther away, the site is '?' (2 % of plants in the sample).
import type { MapGeometry, Site, Zone } from '../contract/index.ts';

export type Callout = MapGeometry['callouts'][number];
export type Region = Callout['region'];

/** valorant-api `superRegionName` → contract region. */
export function regionOf(superRegionName: string): Region | undefined {
  switch (superRegionName) {
    case 'A':
    case 'B':
    case 'C':
    case 'Mid':
      return superRegionName;
    case 'Attacker Side':
      return 'Atk';
    case 'Defender Side':
      return 'Def';
    default:
      return undefined;
  }
}

/** Zone name as shown in the app: "<superRegionName> <regionName>", e.g. "A Long", "Attacker Side Spawn". */
export function zoneName(superRegionName: string, regionName: string): Zone {
  return `${superRegionName} ${regionName}`;
}

export const SITE_GAP_CM = 500;

export function nearestCallout(callouts: readonly Callout[], x: number, y: number): { callout: Callout; dist: number } | undefined {
  let best: Callout | undefined;
  let bestD = Number.POSITIVE_INFINITY;
  for (const c of callouts) {
    const d = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best ? { callout: best, dist: Math.sqrt(bestD) } : undefined;
}

export function zoneOf(callouts: readonly Callout[], x: number, y: number): Zone {
  return nearestCallout(callouts, x, y)?.callout.name ?? '';
}

export function regionAt(callouts: readonly Callout[], x: number, y: number): Region | undefined {
  return nearestCallout(callouts, x, y)?.callout.region;
}

/** Site of a plant at (x, y); '?' when two sites are within SITE_GAP_CM of equal distance. */
export function plantSite(callouts: readonly Callout[], x: number, y: number): Site | '?' {
  const best: Partial<Record<Site, number>> = {};
  for (const c of callouts) {
    if (c.region !== 'A' && c.region !== 'B' && c.region !== 'C') continue;
    const d = Math.hypot(c.x - x, c.y - y);
    const cur = best[c.region];
    if (cur === undefined || d < cur) best[c.region] = d;
  }
  const ranked = (Object.entries(best) as [Site, number][]).sort((a, b) => a[1] - b[1]);
  const first = ranked[0];
  if (!first) return '?';
  const second = ranked[1];
  if (second && second[1] - first[1] < SITE_GAP_CM) return '?';
  return first[0];
}
