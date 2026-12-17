// Refreshes pipeline/maps/vapi-maps.json, the community map data CROSSREAD uses (disclosed in the app, SPEC §8.4):
// the valorant-api.com minimap transform and callouts of the 13 corpus maps. No images, no game art.
//   node tools/fetch-vapi-maps.ts [--from <maps.json saved from https://valorant-api.com/v1/maps>]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MAP_IDS } from '../src/shared/contract/index.ts';

const URL_MAPS = 'https://valorant-api.com/v1/maps';
const OUT = fileURLToPath(new URL('../pipeline/maps/vapi-maps.json', import.meta.url));

interface VapiCallout {
  regionName: string;
  superRegionName: string;
  location: { x: number; y: number };
}
interface VapiMap {
  uuid: string;
  displayName: string;
  xMultiplier: number;
  yMultiplier: number;
  xScalarToAdd: number;
  yScalarToAdd: number;
  callouts: VapiCallout[] | null;
}

async function main(argv: readonly string[]): Promise<void> {
  const at = argv.indexOf('--from');
  const from = at >= 0 ? argv[at + 1] : undefined;
  const raw = from ? readFileSync(from, 'utf8') : await (await fetch(URL_MAPS)).text();
  const maps = (JSON.parse(raw) as { data: VapiMap[] }).data;
  const out: Record<string, unknown> = {};
  for (const id of MAP_IDS) {
    const m = maps.find((x) => x.displayName.toLowerCase() === id && x.callouts && x.callouts.length > 0);
    if (!m) throw new Error(`valorant-api has no map "${id}" with callouts`);
    out[id] = {
      uuid: m.uuid,
      xMultiplier: m.xMultiplier,
      yMultiplier: m.yMultiplier,
      xScalarToAdd: m.xScalarToAdd,
      yScalarToAdd: m.yScalarToAdd,
      callouts: (m.callouts ?? []).map((c) => ({
        regionName: c.regionName,
        superRegionName: c.superRegionName,
        x: Math.round(c.location.x),
        y: Math.round(c.location.y),
      })),
    };
  }
  writeFileSync(OUT, `${JSON.stringify({ source: URL_MAPS, fetched: new Date().toISOString().slice(0, 10), maps: out }, null, 1)}\n`);
  console.log(`wrote ${Object.keys(out).length} maps to ${OUT}`);
}

await main(process.argv.slice(2));
