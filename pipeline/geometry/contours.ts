// Marching squares on a binary grid (iso 0.5, linear midpoints) and grouping of the resulting rings into polygons.
//
// Conventions:
// - Coordinates are grid units with the centre of cell (x, y) at (x, y). Contour vertices lie halfway between an
//   occupied and an empty neighbour cell, i.e. at (x + 0.5, y) or (x, y + 0.5). Cells outside the grid are empty,
//   so occupied border cells are closed off half a cell outside the grid.
// - Orientation: every ring keeps the occupied side on its left when the y axis points up. Outer rings are
//   therefore counter-clockwise (ringArea > 0) and holes clockwise (ringArea < 0). Any mapping that scales both
//   axes by the same positive factor (as outline.ts does) keeps this.
// - Saddles (a 2 × 2 block with only one diagonal occupied) are separated, so occupied cells connect 4-wise like
//   removeSmallComponents: each 4-connected component yields exactly one outer ring. Every vertex belongs to
//   exactly one ring, so rings never cross or touch.
// - Rings are closed implicitly (the first point is not repeated); collinear intermediate vertices are dropped.

import type { Grid } from './raster.ts';

/** Signed shoelace area; positive for counter-clockwise rings in a y-up frame. */
export function ringArea(ring: number[][]): number {
  let s = 0;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = ring[j]!;
    const b = ring[i]!;
    s += a[0]! * b[1]! - b[0]! * a[1]!;
  }
  return s / 2;
}

/** Even-odd test; the point must not lie on the ring. */
export function pointInRing(px: number, py: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    const ax = a[0]!;
    const ay = a[1]!;
    const by = b[1]!;
    if (ay > py !== by > py && px < ax + ((py - ay) * (b[0]! - ax)) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function traceContours(g: Grid): number[][][] {
  const { w, h, data } = g;
  // Vertex ids on a grid padded by one empty cell: the horizontal edge whose left corner is cell (x, y) has id
  // (x + 1) + (y + 1) * P, the vertical edge whose bottom corner is cell (x, y) has id HN + (x + 1) + (y + 1) * P.
  const P = w + 2;
  const HN = P * (h + 2);
  const next = new Int32Array(2 * HN).fill(-1);
  const occ = (x: number, y: number): number => (x >= 0 && y >= 0 && x < w && y < h && data[x + y * w] !== 0 ? 1 : 0);

  // Marching cell (i, j) has corners BL = (i, j), BR = (i + 1, j), TR = (i + 1, j + 1), TL = (i, j + 1) and edge
  // vertices B, R, T, L. Each case links its vertices so that occupied corners stay on the left.
  for (let j = -1; j < h; j++) {
    for (let i = -1; i < w; i++) {
      const c = occ(i, j) | (occ(i + 1, j) << 1) | (occ(i + 1, j + 1) << 2) | (occ(i, j + 1) << 3);
      if (c === 0 || c === 15) continue;
      const B = i + 1 + (j + 1) * P;
      const T = B + P;
      const L = HN + B;
      const R = L + 1;
      switch (c) {
        case 1: next[B] = L; break;
        case 2: next[R] = B; break;
        case 3: next[R] = L; break;
        case 4: next[T] = R; break;
        case 5: next[B] = L; next[T] = R; break; // saddle BL + TR, kept apart
        case 6: next[T] = B; break;
        case 7: next[T] = L; break;
        case 8: next[L] = T; break;
        case 9: next[B] = T; break;
        case 10: next[R] = B; next[L] = T; break; // saddle BR + TL, kept apart
        case 11: next[R] = T; break;
        case 12: next[L] = R; break;
        case 13: next[B] = R; break;
        case 14: next[L] = B; break;
      }
    }
  }

  const rings: number[][][] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  for (let s = 0; s < next.length; s++) {
    if (next[s] === -1) continue;
    xs.length = 0;
    ys.length = 0;
    let v = s;
    do {
      const id = v < HN ? v : v - HN;
      const px = id % P;
      const py = (id - px) / P;
      xs.push(v < HN ? px - 0.5 : px - 1);
      ys.push(v < HN ? py - 1 : py - 0.5);
      const n = next[v]!;
      if (n === -1) throw new Error('open contour'); // unreachable: every vertex has one predecessor and successor
      next[v] = -1;
      v = n;
    } while (v !== s);
    rings.push(dropCollinear(xs, ys));
  }
  return rings;
}

/** The ring without vertices whose incoming and outgoing steps are equal (exact on half-integer coordinates). */
function dropCollinear(xs: number[], ys: number[]): number[][] {
  const n = xs.length;
  const out: number[][] = [];
  for (let k = 0; k < n; k++) {
    const p = (k + n - 1) % n;
    const q = (k + 1) % n;
    const x = xs[k]!;
    const y = ys[k]!;
    if (x - xs[p]! !== xs[q]! - x || y - ys[p]! !== ys[q]! - y) out.push([x, y]);
  }
  return out;
}

interface RingInfo {
  ring: number[][];
  area: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function ringInfo(ring: number[][]): RingInfo {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of ring) {
    const x = p[0]!;
    const y = p[1]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { ring, area: ringArea(ring), minX, minY, maxX, maxY };
}

/**
 * Polygons [outer, ...holes] from non-crossing rings oriented as traceContours returns them. Each hole (negative
 * area) goes to the smallest outer ring (positive area) that contains it. Polygons are ordered by decreasing outer
 * area, holes by decreasing size. Holes inside no outer ring and zero-area rings are dropped.
 */
export function groupRings(rings: number[][][]): number[][][][] {
  const outers: RingInfo[] = [];
  const holes: RingInfo[] = [];
  for (const ring of rings) {
    if (ring.length < 3) continue;
    const info = ringInfo(ring);
    if (info.area > 0) outers.push(info);
    else if (info.area < 0) holes.push(info);
  }
  outers.sort((a, b) => a.area - b.area); // smallest first, so the first container found is the tightest
  holes.sort((a, b) => a.area - b.area); // most negative (largest) first
  const children: number[][][][] = outers.map(() => []);
  for (const hole of holes) {
    const p = hole.ring[0]!;
    const px = p[0]!;
    const py = p[1]!;
    for (let k = 0; k < outers.length; k++) {
      const o = outers[k]!;
      if (px < o.minX || px > o.maxX || py < o.minY || py > o.maxY || o.area < -hole.area) continue;
      if (pointInRing(px, py, o.ring)) {
        children[k]!.push(hole.ring);
        break;
      }
    }
  }
  const polygons: number[][][][] = [];
  for (let k = outers.length - 1; k >= 0; k--) polygons.push([outers[k]!.ring, ...children[k]!]);
  return polygons;
}
