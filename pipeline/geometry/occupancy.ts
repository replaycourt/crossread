// Occupancy of recorded positions per map (SPEC §6.4): 0.5 m cells over the game's `map.bounds`. Each series reports
// the set of cells it touched (positions of players at the barrier drop, kills, damage, casts, plants); the main
// thread counts series per cell and draws the outline from cells seen in enough series.
import type { Pos } from '../replay/events.ts';
import type { GameModel } from '../round/model.ts';

export const CELL_CM = 50;

export interface OccupancyFrame {
  minX: number;
  minY: number;
  w: number;
  h: number;
}

export interface SeriesOccupancy extends OccupancyFrame {
  /** Unique touched cell indices (x + y·w). */
  cells: Uint32Array;
  /** In-bounds positions behind the cells. */
  positions?: number;
}

export function frameOf(bounds: { min: Pos; max: Pos }): OccupancyFrame {
  return {
    minX: bounds.min.x,
    minY: bounds.min.y,
    w: Math.floor((bounds.max.x - bounds.min.x) / CELL_CM) + 1,
    h: Math.floor((bounds.max.y - bounds.min.y) / CELL_CM) + 1,
  };
}

export function cellIndex(f: OccupancyFrame, p: Pos): number {
  const cx = Math.floor((p.x - f.minX) / CELL_CM);
  const cy = Math.floor((p.y - f.minY) / CELL_CM);
  if (cx < 0 || cy < 0 || cx >= f.w || cy >= f.h) return -1;
  return cx + cy * f.w;
}

function* positions(g: GameModel): Generator<Pos> {
  for (const r of g.rounds) {
    for (const p of r.players) if (p.pos) yield p.pos;
    for (const k of r.kills) {
      if (k.killerPos) yield k.killerPos;
      if (k.victimPos) yield k.victimPos;
    }
    for (const c of r.casts) {
      if (c.sup) yield { x: c.sup.x, y: c.sup.y };
      else if (c.pos) yield c.pos;
    }
    if (r.plant?.pos) yield r.plant.pos;
    yield* r.damagePositions;
  }
}

/** Touched cells per map of one series. */
export function seriesOccupancy(games: readonly GameModel[]): Record<string, SeriesOccupancy> {
  const sets = new Map<string, { frame: OccupancyFrame; cells: Set<number>; positions: number }>();
  for (const g of games) {
    if (!g.bounds || !g.map) continue;
    let entry = sets.get(g.map);
    if (!entry) {
      entry = { frame: frameOf(g.bounds), cells: new Set(), positions: 0 };
      sets.set(g.map, entry);
    }
    for (const p of positions(g)) {
      const i = cellIndex(entry.frame, p);
      if (i < 0) continue;
      entry.cells.add(i);
      entry.positions++;
    }
  }
  const out: Record<string, SeriesOccupancy> = {};
  for (const [map, { frame, cells, positions }] of sets) out[map] = { ...frame, cells: Uint32Array.from(cells), positions };
  return out;
}

/** Series counts per cell for one map, merged over series. */
export class OccupancyCounter {
  readonly frame: OccupancyFrame;
  readonly counts: Uint16Array;
  series = 0;
  positions = 0;

  constructor(frame: OccupancyFrame) {
    this.frame = frame;
    this.counts = new Uint16Array(frame.w * frame.h);
  }

  add(o: SeriesOccupancy): void {
    this.series++;
    this.positions += o.positions ?? 0;
    // A different frame (should not happen: one bounds box per map) is mapped cell by cell through world positions.
    const same = o.minX === this.frame.minX && o.minY === this.frame.minY && o.w === this.frame.w;
    for (const i of o.cells) {
      let j = i;
      if (!same) {
        j = cellIndex(this.frame, { x: o.minX + ((i % o.w) + 0.5) * CELL_CM, y: o.minY + (Math.floor(i / o.w) + 0.5) * CELL_CM });
        if (j < 0) continue;
      }
      if (this.counts[j]! < 65535) this.counts[j]!++;
    }
  }

  /** Binary grid of cells seen in at least `minSeries` series. */
  binary(minSeries: number): Uint8Array {
    const out = new Uint8Array(this.counts.length);
    for (let i = 0; i < out.length; i++) out[i] = this.counts[i]! >= minSeries ? 1 : 0;
    return out;
  }
}
