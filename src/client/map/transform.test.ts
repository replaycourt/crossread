import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  IDENTITY_VIEW, clampView, cmToPx, fitBox, ringsUvBox, scaleBar, screenToWorld, uvToWorld, worldToScreen, worldToUv, zoomAt,
  type Projection,
} from './transform.ts';

// Haven's valorant-api transform (DATA §4).
const HAVEN = { xMul: 0.000075, xAdd: 1.09345, yAdd: 0.642728 };
const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

test('world → uv follows the valorant-api minimap transform (u from y, v from −x)', () => {
  // A Long callout (DATA: top right on the minimap), Attacker Side Spawn (right), Defender Side Spawn (left).
  const [u, v] = worldToUv(HAVEN, 6210, -6901);
  close(u, -6901 * 0.000075 + 1.09345);
  close(v, 6210 * -0.000075 + 0.642728);
  assert.ok(v < 0.25, 'A Long sits at the top');
  const atk = worldToUv(HAVEN, 1742, -2643);
  const def = worldToUv(HAVEN, 2946, -12715);
  assert.ok(atk[0] > 0.8 && def[0] < 0.2, 'attackers right, defenders left');
});

test('uv → world inverts world → uv', () => {
  for (const [x, y] of [[0, 0], [6210, -6901], [-3700, -14100], [7450, -1800]] as const) {
    const [u, v] = worldToUv(HAVEN, x, y);
    const [x2, y2] = uvToWorld(HAVEN, u, v);
    close(x2, x, 1e-6);
    close(y2, y, 1e-6);
  }
});

test('ringsUvBox spans all ring points', () => {
  const box = ringsUvBox(HAVEN, [[[0, 0], [1000, 0], [1000, -2000]], [[500, -500]]]);
  assert.ok(box);
  const a = worldToUv(HAVEN, 0, 0);
  const b = worldToUv(HAVEN, 1000, -2000);
  close(box.x0, Math.min(a[0], b[0]));
  close(box.x1, Math.max(a[0], b[0]));
  close(box.y0, Math.min(a[1], b[1]));
  close(box.y1, Math.max(a[1], b[1]));
  assert.equal(ringsUvBox(HAVEN, []), undefined);
});

test('fitBox keeps one scale for both axes and centres the box', () => {
  const fit = fitBox({ x0: 0, y0: 0, x1: 2, y1: 1 }, 800, 600, 20);
  // width-limited: (800 − 40) / 2 = 380 px per uv unit
  close(fit.scale, 380);
  // centred vertically: box height 380 px in 560 px of room → top margin 20 + 90
  close(fit.oy, 110);
  close(fit.ox, 20);
  const tall = fitBox({ x0: 0, y0: 0, x1: 1, y1: 2 }, 800, 600, { top: 10, right: 0, bottom: 10, left: 0 });
  close(tall.scale, 290);
  close(tall.ox, (800 - 290) / 2);
});

test('world → screen → world round-trips through fit and view', () => {
  const fit = fitBox(ringsUvBox(HAVEN, [[[-3700, -14100], [7450, -1800]]])!, 900, 760, 26);
  const view = zoomAt(IDENTITY_VIEW, 2.5, 300, 200);
  const p: Projection = { t: HAVEN, fit, view };
  for (const [x, y] of [[0, -8000], [6309, -9226], [-2378, -9011]] as const) {
    const [sx, sy] = worldToScreen(p, x, y);
    const [x2, y2] = screenToWorld(p, sx, sy);
    close(x2, x, 1e-6);
    close(y2, y, 1e-6);
  }
});

test('true to scale: 10 m is the same number of pixels in every direction', () => {
  const fit = fitBox({ x0: 0.1, y0: 0.1, x1: 0.9, y1: 0.9 }, 900, 760, 26);
  const p: Projection = { t: HAVEN, fit, view: IDENTITY_VIEW };
  const [ax, ay] = worldToScreen(p, 0, -8000);
  const [bx, by] = worldToScreen(p, 1000, -8000);
  const [cx, cy] = worldToScreen(p, 0, -7000);
  close(Math.hypot(bx - ax, by - ay), cmToPx(p, 1000), 1e-9);
  close(Math.hypot(cx - ax, cy - ay), cmToPx(p, 1000), 1e-9);
  close(cmToPx(p, 1000), 1000 * HAVEN.xMul * fit.scale);
});

test('scaleBar picks the largest nice length that fits', () => {
  // 1 m = 10 px → 10 m = 100 px fits 120, 20 m = 200 px does not
  const p: Projection = { t: { xMul: 0.01, xAdd: 0, yAdd: 0 }, fit: { scale: 10, ox: 0, oy: 0 }, view: IDENTITY_VIEW };
  assert.deepEqual(scaleBar(p, 120), { meters: 10, px: 100 });
  const zoomed: Projection = { ...p, view: { k: 4, tx: 0, ty: 0 } };
  assert.deepEqual(scaleBar(zoomed, 120), { meters: 2, px: 80 });
});

test('zoomAt keeps the point under the cursor fixed and clamps the zoom', () => {
  const v = zoomAt(IDENTITY_VIEW, 2, 100, 50);
  // the screen point (100, 50) maps to itself
  close(100 * v.k + v.tx, 200 + v.tx);
  close(v.tx, -100);
  close(v.ty, -50);
  assert.equal(zoomAt(IDENTITY_VIEW, 0.5, 0, 0).k, 1);
  assert.equal(zoomAt({ k: 7, tx: 0, ty: 0 }, 4, 0, 0).k, 8);
});

test('clampView resets at k = 1 and keeps a zoomed map covering the panel', () => {
  assert.deepEqual(clampView({ k: 1, tx: 30, ty: -5 }, 900, 700), IDENTITY_VIEW);
  const v = clampView({ k: 2, tx: 50, ty: -2000 }, 900, 700);
  assert.deepEqual(v, { k: 2, tx: 0, ty: -700 });
});
