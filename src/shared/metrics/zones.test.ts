import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearestCallout, plantSite, regionOf, zoneName, zoneOf, type Callout } from './zones.ts';

const callouts: Callout[] = [
  { name: zoneName('A', 'Site'), region: 'A', x: 0, y: 0 },
  { name: zoneName('A', 'Long'), region: 'A', x: 2000, y: 0 },
  { name: zoneName('B', 'Site'), region: 'B', x: 0, y: 3000 },
  { name: zoneName('Mid', 'Courtyard'), region: 'Mid', x: 1000, y: 1500 },
  { name: zoneName('Attacker Side', 'Spawn'), region: 'Atk', x: 4000, y: 4000 },
];

test('regions and zone names', () => {
  assert.equal(regionOf('Attacker Side'), 'Atk');
  assert.equal(regionOf('Defender Side'), 'Def');
  assert.equal(regionOf('Mid'), 'Mid');
  assert.equal(regionOf('Upper'), undefined);
  assert.equal(zoneOf(callouts, 1900, 100), 'A Long');
  assert.equal(nearestCallout(callouts, 3900, 3900)?.callout.region, 'Atk');
  assert.equal(nearestCallout([], 0, 0), undefined);
});

test('plant site: nearest A/B/C callout, ambiguous within 5 m', () => {
  assert.equal(plantSite(callouts, 100, 200), 'A');
  assert.equal(plantSite(callouts, 0, 2900), 'B');
  // Equidistant between A Site (0,0) and B Site (0,3000): ambiguous.
  assert.equal(plantSite(callouts, 0, 1500), '?');
  // Mid is never a site, even when nearest.
  assert.equal(plantSite(callouts, 1000, 1000), 'A');
  assert.equal(plantSite([], 0, 0), '?');
});
