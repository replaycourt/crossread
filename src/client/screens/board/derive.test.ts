import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MapGeometry } from '../../../shared/contract/index.ts';
import { synthCorpus } from '../../../shared/backtest/synthetic.ts';
import { buildShortScene, deriveBase, deriveWindow, onlyPlayer, shortSetup, type BoardBase } from './derive.ts';
import type { Collision } from './model.ts';

// The synthetic casts have no position: every zone gets one point, so a repeated habit clusters into a setup.
const raw = synthCorpus();
const zones = [...new Set(raw.casts.zone)];
const S = { ...raw, casts: { ...raw.casts, method: raw.casts.method.map(() => 'placed' as const), cx: raw.casts.zone.map((z) => zones.indexOf(z) * 5000), lx: raw.casts.zone.map((z) => zones.indexOf(z) * 5000), ly: raw.casts.zone.map(() => 0) } };
const on = (side: 'atk' | 'def') => S.rounds.flatMap((r, i) => (r.side === side ? [i] : []));
const geometry = { map: S.map, outline: [], sites: [{ site: 'A', x: 0, y: 0 }], callouts: zones.map((name, i) => ({ name, region: 'A', x: i * 5000, y: 0 })) } as unknown as MapGeometry;
const team = (id: string) => ({ id, name: id, lineup: S.games[0]!.lineup.map((name) => ({ name })) });
const base = deriveBase({ geometry, home: { shard: S, side: 'atk', rounds: on('atk'), team: team('home') }, opp: { shard: S, side: 'def', rounds: on('def'), team: team('opp') } });
const W = { from: -30, to: 15 };

test('one player: their casts on map and clock only, the team-level numbers stay', () => {
  const player = base.sorted[0]!.player;
  const one = onlyPlayer(base, player);
  const own = base.sorted.filter((c) => c.player === player).length;
  assert.ok(own > 0 && own < base.sorted.length);
  assert.equal(one.sorted.length, own);
  assert.equal(one.bins.reduce((a, b) => a + b, 0), own);
  const setups = deriveWindow(one, W).setups;
  assert.ok(setups.length > 0 && setups.every((s) => s.player === player));
  assert.ok(one.ops.every((k) => k.killer === player));
  assert.equal(one.stat.opKills.length, one.ops.length);
  assert.equal(one.read, base.read);
  assert.equal(one.calls, base.calls);
});

test('the short view names one place: the collision, else the same setup whatever the clock shows', () => {
  const meet = { ...base, collision: { region: 'A' } as Collision } as BoardBase;
  assert.equal(shortSetup(meet), undefined);
  assert.deepEqual(buildShortScene(meet, deriveWindow(base, W), W).chipIds, []);
  const apart = { ...base, collision: undefined } as BoardBase;
  const first = base.callSetups[0]!;
  assert.ok(first);
  const late = { from: 15, to: 60 };
  for (const w of [W, late]) assert.deepEqual(buildShortScene(apart, deriveWindow(base, w), w).chipIds, [first.id]);
  assert.equal(buildShortScene(apart, deriveWindow(base, late), late).chipIds, buildShortScene(apart, deriveWindow(base, W), W).chipIds, 'one array, so playback keeps the layout');
  const scene = buildShortScene(apart, deriveWindow(base, W), W);
  assert.ok(scene.setups.some((s) => s.id === first.id), 'its marker is on the map in the default window');
  assert.deepEqual(scene.casts, []);
  assert.deepEqual(scene.layers, { utility: true, contacts: true, plants: false, operator: false });
});
