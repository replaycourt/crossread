// Douglas–Peucker simplification of closed rings that never introduces self-intersections, flipped orientation or
// crossings between rings: when a result is invalid the tolerance is halved for that ring, and after a few halvings
// the original ring is kept. Points are [x, y]; the output vertices are a subset of the input vertices, in order.

import { ringArea } from './contours.ts';

const MAX_HALVINGS = 6;

function copyRing(ring: number[][]): number[][] {
  return ring.map((p) => [p[0]!, p[1]!]);
}

function segDist2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const ex = ax + t * dx - px;
  const ey = ay + t * dy - py;
  return ex * ex + ey * ey;
}

/** Douglas–Peucker on a closed ring: anchors are vertex 0 and the vertex farthest from it. Returns keep flags. */
function keepFlags(xs: Float64Array, ys: Float64Array, tol: number): Uint8Array {
  const n = xs.length;
  const keep = new Uint8Array(n);
  const x0 = xs[0]!;
  const y0 = ys[0]!;
  let b = 1;
  let best = -1;
  for (let i = 1; i < n; i++) {
    const d = (xs[i]! - x0) ** 2 + (ys[i]! - y0) ** 2;
    if (d > best) {
      best = d;
      b = i;
    }
  }
  keep[0] = 1;
  keep[b] = 1;
  const tol2 = tol * tol;
  const stack = [0, b, b, n]; // index n stands for vertex 0 again (wrap-around)
  while (stack.length > 0) {
    const e = stack.pop()!;
    const s = stack.pop()!;
    if (e - s < 2) continue;
    const ax = xs[s]!;
    const ay = ys[s]!;
    const bx = xs[e % n]!;
    const by = ys[e % n]!;
    let far = -1;
    let farD = tol2;
    for (let i = s + 1; i < e; i++) {
      const d = segDist2(xs[i]!, ys[i]!, ax, ay, bx, by);
      if (d > farD) {
        farD = d;
        far = i;
      }
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push(s, far, far, e);
    }
  }
  let kept = 0;
  for (let i = 0; i < n; i++) kept += keep[i]!;
  if (kept < 3) {
    // Everything lay within tolerance of the anchor chord: keep the vertex farthest from it as the third point.
    let far = -1;
    let farD = -1;
    for (let i = 1; i < n; i++) {
      if (i === b) continue;
      const d = segDist2(xs[i]!, ys[i]!, x0, y0, xs[b]!, ys[b]!);
      if (d > farD) {
        farD = d;
        far = i;
      }
    }
    if (far >= 0) keep[far] = 1;
  }
  return keep;
}

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

/** For c collinear with a–b: whether c lies within the segment's bounding box (so on the closed segment). */
function within(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  return Math.min(ax, bx) <= cx && cx <= Math.max(ax, bx) && Math.min(ay, by) <= cy && cy <= Math.max(ay, by);
}

/** Whether the closed segments a–b and c–d share a point. */
function segmentsMeet(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): boolean {
  const d1 = orient(cx, cy, dx, dy, ax, ay);
  const d2 = orient(cx, cy, dx, dy, bx, by);
  const d3 = orient(ax, ay, bx, by, cx, cy);
  const d4 = orient(ax, ay, bx, by, dx, dy);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  if (d1 === 0 && within(cx, cy, dx, dy, ax, ay)) return true;
  if (d2 === 0 && within(cx, cy, dx, dy, bx, by)) return true;
  if (d3 === 0 && within(ax, ay, bx, by, cx, cy)) return true;
  if (d4 === 0 && within(ax, ay, bx, by, dx, dy)) return true;
  return false;
}

/** Whether the neighbouring edges o–q and q–p overlap (p turns back along o–q). */
function foldsBack(ox: number, oy: number, qx: number, qy: number, px: number, py: number): boolean {
  return orient(ox, oy, qx, qy, px, py) === 0 && (ox - qx) * (px - qx) + (oy - qy) * (py - qy) > 0;
}

/** Whether two edges of the ring meet anywhere other than at the shared vertex of neighbouring edges. */
export function ringSelfIntersects(ring: number[][]): boolean {
  const n = ring.length;
  if (n < 3) return false;
  const xs = ring.map((p) => p[0]!);
  const ys = ring.map((p) => p[1]!);
  for (let i = 0; i < n; i++) {
    const i2 = (i + 1) % n;
    const ax = xs[i]!;
    const ay = ys[i]!;
    const bx = xs[i2]!;
    const by = ys[i2]!;
    const loX = Math.min(ax, bx);
    const hiX = Math.max(ax, bx);
    const loY = Math.min(ay, by);
    const hiY = Math.max(ay, by);
    for (let j = i + 1; j < n; j++) {
      const j2 = (j + 1) % n;
      const cx = xs[j]!;
      const cy = ys[j]!;
      const dx = xs[j2]!;
      const dy = ys[j2]!;
      if (Math.max(cx, dx) < loX || Math.min(cx, dx) > hiX || Math.max(cy, dy) < loY || Math.min(cy, dy) > hiY) continue;
      if (j === i + 1) {
        if (foldsBack(ax, ay, bx, by, dx, dy)) return true; // shared vertex b = c
      } else if (i === 0 && j === n - 1) {
        if (foldsBack(bx, by, ax, ay, cx, cy)) return true; // shared vertex a = d
      } else if (segmentsMeet(ax, ay, bx, by, cx, cy, dx, dy)) return true;
    }
  }
  return false;
}

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function ringBox(ring: number[][]): Box {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const p of ring) {
    const x = p[0]!;
    const y = p[1]!;
    if (x < box.minX) box.minX = x;
    if (x > box.maxX) box.maxX = x;
    if (y < box.minY) box.minY = y;
    if (y > box.maxY) box.maxY = y;
  }
  return box;
}

function boxesOverlap(a: Box, b: Box): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY;
}

/** Indices i of the edges ring[i]–ring[i + 1] whose bounding box overlaps `box`. */
function edgesIn(ring: number[][], box: Box): number[] {
  const out: number[] = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    if (
      Math.max(a[0]!, b[0]!) >= box.minX && Math.min(a[0]!, b[0]!) <= box.maxX &&
      Math.max(a[1]!, b[1]!) >= box.minY && Math.min(a[1]!, b[1]!) <= box.maxY
    ) out.push(i);
  }
  return out;
}

/** Whether any edge of ring a meets any edge of ring b. */
export function ringsIntersect(a: number[][], b: number[][]): boolean {
  const ba = ringBox(a);
  const bb = ringBox(b);
  if (!boxesOverlap(ba, bb)) return false;
  const box = {
    minX: Math.max(ba.minX, bb.minX),
    minY: Math.max(ba.minY, bb.minY),
    maxX: Math.min(ba.maxX, bb.maxX),
    maxY: Math.min(ba.maxY, bb.maxY),
  };
  const ea = edgesIn(a, box);
  const eb = edgesIn(b, box);
  for (const i of ea) {
    const p = a[i]!;
    const q = a[(i + 1) % a.length]!;
    for (const j of eb) {
      const r = b[j]!;
      const s = b[(j + 1) % b.length]!;
      if (segmentsMeet(p[0]!, p[1]!, q[0]!, q[1]!, r[0]!, r[1]!, s[0]!, s[1]!)) return true;
    }
  }
  return false;
}

/**
 * Douglas–Peucker for a closed ring (first point not repeated). Every dropped vertex lies within `tolerance` of the
 * kept edge that spans it; at least 3 vertices are kept; the result never self-intersects and keeps the sign of the
 * ring's area (otherwise the tolerance is halved, and finally the ring is returned unchanged).
 */
export function simplifyRing(ring: number[][], tolerance: number): number[][] {
  const n = ring.length;
  if (n <= 3 || !(tolerance > 0)) return copyRing(ring);
  const xs = Float64Array.from(ring, (p) => p[0]!);
  const ys = Float64Array.from(ring, (p) => p[1]!);
  const sign = Math.sign(ringArea(ring));
  let tol = tolerance;
  for (let attempt = 0; attempt <= MAX_HALVINGS; attempt++, tol /= 2) {
    const keep = keepFlags(xs, ys, tol);
    const out: number[][] = [];
    for (let i = 0; i < n; i++) if (keep[i] === 1) out.push([xs[i]!, ys[i]!]);
    if (out.length === n) return out;
    if (sign !== 0 && Math.sign(ringArea(out)) === sign && !ringSelfIntersects(out)) return out;
  }
  return copyRing(ring);
}

/**
 * simplifyRing for a set of rings that do not cross each other (as traceContours returns them); rings whose
 * simplified versions would meet are simplified again with a halved tolerance, down to their original vertices.
 * Output order matches the input.
 */
export function simplifyRings(rings: number[][][], tolerance: number): number[][][] {
  const tol = rings.map(() => tolerance);
  const out = rings.map((r) => simplifyRing(r, tolerance));
  const original = out.map((r, i) => r.length === rings[i]!.length);
  for (let pass = 0; ; pass++) {
    const boxes = out.map(ringBox);
    const bad = new Set<number>();
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        if (original[i] && original[j]) continue; // the input itself; nothing to fix
        if (!boxesOverlap(boxes[i]!, boxes[j]!) || !ringsIntersect(out[i]!, out[j]!)) continue;
        bad.add(i);
        bad.add(j);
      }
    }
    if (bad.size === 0) return out;
    for (const i of bad) {
      if (original[i]) continue;
      tol[i] = tol[i]! / 2;
      out[i] = pass < MAX_HALVINGS ? simplifyRing(rings[i]!, tol[i]!) : copyRing(rings[i]!);
      original[i] = out[i]!.length === rings[i]!.length;
    }
  }
}
