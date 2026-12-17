// World → screen for the map renderer (SPEC §6.4). Three steps, all uniform (true to scale):
//   world cm (GRID x/y) → valorant-api minimap uv (u = y·xMul + xAdd, v = −x·xMul + yAdd, DATA §4; this is the
//   in-game minimap orientation) → "fit" (uniform scale + offset that centres the map's uv box in the panel) →
//   "view" (user pan/zoom on top of the fit).
// Pure functions, no DOM: tested by node --test (transform.test.ts).

export interface MinimapTransform {
  xMul: number;
  xAdd: number;
  yAdd: number;
}

/** Axis-aligned box. */
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** uv → panel pixels: px = u·scale + ox, py = v·scale + oy. */
export interface Fit {
  scale: number;
  ox: number;
  oy: number;
}

/** User pan/zoom applied after the fit: sx = px·k + tx, sy = py·k + ty. Identity = { k: 1, tx: 0, ty: 0 }. */
export interface View {
  k: number;
  tx: number;
  ty: number;
}

export const IDENTITY_VIEW: View = Object.freeze({ k: 1, tx: 0, ty: 0 });

export function worldToUv(t: MinimapTransform, x: number, y: number): [number, number] {
  return [y * t.xMul + t.xAdd, x * -t.xMul + t.yAdd];
}

export function uvToWorld(t: MinimapTransform, u: number, v: number): [number, number] {
  return [(t.yAdd - v) / t.xMul, (u - t.xAdd) / t.xMul];
}

/** Bounding box in uv of rings given in world cm (outline polygons). Empty input → undefined. */
export function ringsUvBox(t: MinimapTransform, rings: readonly (readonly (readonly number[])[])[]): Rect | undefined {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const ring of rings) {
    for (const p of ring) {
      const [u, v] = worldToUv(t, p[0] ?? 0, p[1] ?? 0);
      if (u < x0) x0 = u;
      if (u > x1) x1 = u;
      if (v < y0) y0 = v;
      if (v > y1) y1 = v;
    }
  }
  return x0 <= x1 && y0 <= y1 ? { x0, y0, x1, y1 } : undefined;
}

/**
 * Uniform fit of a uv box into a panel of `width` × `height` px with `pad` px on every side (or per side), centred.
 * The scale is the same on both axes, so distances stay true to scale.
 */
export function fitBox(box: Rect, width: number, height: number, pad: number | { top: number; right: number; bottom: number; left: number } = 0): Fit {
  const p = typeof pad === 'number' ? { top: pad, right: pad, bottom: pad, left: pad } : pad;
  const aw = Math.max(1, width - p.left - p.right);
  const ah = Math.max(1, height - p.top - p.bottom);
  const bw = Math.max(1e-9, box.x1 - box.x0);
  const bh = Math.max(1e-9, box.y1 - box.y0);
  const scale = Math.min(aw / bw, ah / bh);
  const ox = p.left + (aw - bw * scale) / 2 - box.x0 * scale;
  const oy = p.top + (ah - bh * scale) / 2 - box.y0 * scale;
  return { scale, ox, oy };
}

/** The full chain world cm → screen px for one map, fit and view. */
export interface Projection {
  readonly t: MinimapTransform;
  readonly fit: Fit;
  readonly view: View;
}

export function worldToScreen(p: Projection, x: number, y: number): [number, number] {
  const u = y * p.t.xMul + p.t.xAdd;
  const v = x * -p.t.xMul + p.t.yAdd;
  const k = p.view.k * p.fit.scale;
  return [u * k + p.fit.ox * p.view.k + p.view.tx, v * k + p.fit.oy * p.view.k + p.view.ty];
}

export function screenToWorld(p: Projection, sx: number, sy: number): [number, number] {
  const k = p.view.k * p.fit.scale;
  const u = (sx - p.view.tx - p.fit.ox * p.view.k) / k;
  const v = (sy - p.view.ty - p.fit.oy * p.view.k) / k;
  return uvToWorld(p.t, u, v);
}

/** Screen pixels per world centimetre (the same on both axes). */
export function pxPerCm(p: Projection): number {
  return Math.abs(p.t.xMul) * p.fit.scale * p.view.k;
}

/** A world length in cm as screen pixels. */
export function cmToPx(p: Projection, cm: number): number {
  return cm * pxPerCm(p);
}

/**
 * Scale bar: the largest "nice" length (1, 2, 5, 10, 20, 25, 50, 100 m) whose bar is at most `maxPx` wide; never less
 * than 1 m. Returns metres and the bar width in px.
 */
export function scaleBar(p: Projection, maxPx = 120): { meters: number; px: number } {
  const perM = pxPerCm(p) * 100;
  const nice = [1, 2, 5, 10, 20, 25, 50, 100];
  let meters = 1;
  for (const m of nice) if (m * perM <= maxPx) meters = m;
  return { meters, px: meters * perM };
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;

/** Zoom by `factor` around the screen point (sx, sy), clamped to [MIN_ZOOM, MAX_ZOOM]. */
export function zoomAt(view: View, factor: number, sx: number, sy: number): View {
  const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.k * factor));
  const f = k / view.k;
  return { k, tx: sx - (sx - view.tx) * f, ty: sy - (sy - view.ty) * f };
}

/**
 * Keeps a zoomed view from drifting the map out of the panel: at k = 1 the view is the identity; above, the panel
 * must stay inside the zoomed panel rectangle [tx, tx + k·w] × [ty, ty + k·h].
 */
export function clampView(view: View, width: number, height: number): View {
  if (view.k <= MIN_ZOOM) return IDENTITY_VIEW;
  const tx = Math.min(0, Math.max(width - width * view.k, view.tx));
  const ty = Math.min(0, Math.max(height - height * view.k, view.ty));
  return { k: view.k, tx, ty };
}
