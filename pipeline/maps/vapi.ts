// Map facts from the committed valorant-api subset (pipeline/maps/vapi-maps.json, refreshed by
// tools/fetch-vapi-maps.ts): minimap transform, callouts as contract zones, and one point per bomb site.
import { readFileSync } from 'node:fs';
import type { MapGeometry, MapId, Site } from '../../src/shared/contract/index.ts';
import { regionOf, zoneName, type Callout } from '../../src/shared/metrics/zones.ts';

interface RawCallout {
  regionName: string;
  superRegionName: string;
  x: number;
  y: number;
}
interface RawMap {
  uuid: string;
  xMultiplier: number;
  yMultiplier: number;
  xScalarToAdd: number;
  yScalarToAdd: number;
  callouts: RawCallout[];
}

let cache: Record<string, RawMap> | undefined;

function raw(): Record<string, RawMap> {
  cache ??= (JSON.parse(readFileSync(new URL('./vapi-maps.json', import.meta.url), 'utf8')) as { maps: Record<string, RawMap> }).maps;
  return cache;
}

export interface MapFacts {
  transform: MapGeometry['transform'];
  callouts: Callout[];
  sites: MapGeometry['sites'];
}

export function mapFacts(map: MapId): MapFacts {
  const m = raw()[map];
  if (!m) throw new Error(`no valorant-api data for ${map}`);
  const callouts: Callout[] = [];
  for (const c of m.callouts) {
    const region = regionOf(c.superRegionName);
    if (region) callouts.push({ name: zoneName(c.superRegionName, c.regionName), region, x: c.x, y: c.y });
  }
  const sites: MapGeometry['sites'] = [];
  for (const site of ['A', 'B', 'C'] as Site[]) {
    const inSite = m.callouts.filter((c) => c.superRegionName === site);
    if (inSite.length === 0) continue;
    const named = inSite.find((c) => c.regionName === 'Site');
    const x = named ? named.x : inSite.reduce((a, c) => a + c.x, 0) / inSite.length;
    const y = named ? named.y : inSite.reduce((a, c) => a + c.y, 0) / inSite.length;
    sites.push({ site, x: Math.round(x), y: Math.round(y) });
  }
  return { transform: { xMul: m.xMultiplier, xAdd: m.xScalarToAdd, yAdd: m.yScalarToAdd }, callouts, sites };
}
