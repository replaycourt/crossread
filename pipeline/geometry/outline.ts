// Map outline from an occupancy raster of in-bounds positions (SPEC §6.4): dilate, close, drop specks and tiny
// holes, marching squares, simplify, map to world centimetres. Polygons are [outer, ...holes]; outer rings are
// counter-clockwise and holes clockwise with the y axis up (positive / negative ringArea), as in contours.ts.

import { type Grid, close, dilate, fillSmallHoles, padGrid, removeSmallComponents } from './raster.ts';
import { groupRings, traceContours } from './contours.ts';
import { simplifyRings } from './simplify.ts';

export interface OutlineOptions {
  /** Edge length of one raster cell. */
  cellCm: number;
  /** Radius of the dilation applied to the raw positions. */
  dilateCm: number;
  /** Radius of the closing applied after the dilation. */
  closeCm: number;
  /** Douglas–Peucker tolerance. */
  simplifyCm: number;
  /** Occupied components (after dilation and closing) with fewer cells are dropped. */
  minComponentCells: number;
  /** Holes with fewer cells are filled; larger ones are kept (boxes and walls). */
  minHoleCells: number;
}

export const OUTLINE_DEFAULTS: OutlineOptions = {
  cellCm: 50,
  dilateCm: 150,
  closeCm: 100,
  simplifyCm: 30,
  minComponentCells: 40,
  minHoleCells: 4,
};

function roundCm(v: number): number {
  const r = Math.round(v);
  return r === 0 ? 0 : r; // no -0
}

/** Grid-unit ring → world cm, rounded, without repeated consecutive points. */
function toWorld(ring: number[][], originX: number, originY: number, cellCm: number, pad: number): number[][] {
  const out: number[][] = [];
  for (const p of ring) {
    const x = roundCm(originX + (p[0]! - pad) * cellCm);
    const y = roundCm(originY + (p[1]! - pad) * cellCm);
    const last = out[out.length - 1];
    if (last === undefined || last[0] !== x || last[1] !== y) out.push([x, y]);
  }
  const first = out[0];
  const last = out[out.length - 1];
  if (out.length > 1 && first !== undefined && last !== undefined && first[0] === last[0] && first[1] === last[1]) {
    out.pop();
  }
  return out;
}

/** Raster origin is (originX, originY) world cm = centre of cell (0,0); returns polygons in world cm, [outer, ...holes], rounded to 1 cm. */
export function outlineFromGrid(
  g: Grid,
  originX: number,
  originY: number,
  o: Partial<OutlineOptions> = {},
): number[][][][] {
  const opt: OutlineOptions = { ...OUTLINE_DEFAULTS, ...o };
  if (!(opt.cellCm > 0)) throw new Error(`cellCm must be positive, got ${opt.cellCm}`);
  const dilateR = Math.max(0, opt.dilateCm) / opt.cellCm;
  const closeR = Math.max(0, opt.closeCm) / opt.cellCm;

  // Pad so the dilation is not clipped at the raster edge (the closing pads itself and stays inside the hull).
  const pad = Math.ceil(dilateR) + 1;
  let r = padGrid(g, pad);
  if (dilateR > 0) r = dilate(r, dilateR);
  if (closeR > 0) r = close(r, closeR);
  if (opt.minComponentCells > 1) r = removeSmallComponents(r, opt.minComponentCells);
  if (opt.minHoleCells > 1) r = fillSmallHoles(r, opt.minHoleCells - 1);

  const polygons = groupRings(traceContours(r));
  const simple = simplifyRings(flattenPolygons(polygons), Math.max(0, opt.simplifyCm) / opt.cellCm);

  const result: number[][][][] = [];
  let base = 0;
  for (const poly of polygons) {
    const rings: number[][][] = [];
    const first = base;
    base += poly.length;
    for (let i = 0; i < poly.length; i++) {
      const world = toWorld(simple[first + i]!, originX, originY, opt.cellCm, pad);
      if (world.length >= 3) rings.push(world);
      else if (i === 0) break; // degenerate outer ring: drop the whole polygon
    }
    if (rings.length > 0) result.push(rings);
  }
  return result;
}

/** Polygons as the contract's flat ring list: each outer ring followed by its holes. */
export function flattenPolygons(p: number[][][][]): number[][][] {
  return p.flat();
}
