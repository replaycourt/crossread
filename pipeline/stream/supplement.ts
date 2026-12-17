// VALORANT ability supplement (DATA §5): per cast the caster's 3D position and unit aim vector, joined to the feed on
// `grid_event_id` = the `player-used-ability` event id. Lines with `in_grid: false` (casts GRID never reported) are
// counted but not used yet. The sampling rate (5 Hz or 1 Hz) is measured from the median frame interval.
import type { Readable } from 'node:stream';
import { forEachLine } from './lines.ts';

export interface SupCast {
  x: number;
  y: number;
  z: number;
  /** Unit aim vector (GRID frame, z up). */
  vx: number;
  vy: number;
  vz: number;
  quality: string;
  slot: string;
}

export interface Supplement {
  byEventId: Map<string, SupCast>;
  lines: number;
  notInGrid: number;
  /** Median interval between the frames around a cast, ms (null without frames). */
  medianFrameMs: number | null;
  hz: 1 | 5 | null;
}

type Obj = Record<string, unknown>;
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

function vec(v: unknown): { x: number; y: number; z: number } | undefined {
  const o = v as Obj | null | undefined;
  const x = num(o?.['x']);
  const y = num(o?.['y']);
  const z = num(o?.['z']);
  return x === undefined || y === undefined || z === undefined ? undefined : { x, y, z };
}

export async function readSupplement(source: AsyncIterable<Uint8Array>): Promise<Supplement> {
  const byEventId = new Map<string, SupCast>();
  const intervals: number[] = [];
  let lines = 0;
  let notInGrid = 0;
  await forEachLine(source, (buf) => {
    lines++;
    const c = JSON.parse(buf.toString('utf8')) as Obj;
    const before = c['frame_before'] as Obj | undefined;
    const after = c['frame_after'] as Obj | undefined;
    const ob = num(before?.['offset_ms']);
    const oa = num(after?.['offset_ms']);
    if (ob !== undefined && oa !== undefined) intervals.push(oa - ob);
    if (c['in_grid'] !== true) {
      notInGrid++;
      return;
    }
    const id = c['grid_event_id'];
    if (typeof id !== 'string') return;
    const ip = c['interpolated'] as Obj | undefined;
    const p = vec(ip?.['position']) ?? vec(before?.['position']) ?? vec(after?.['position']);
    const v = vec(ip?.['view']) ?? vec(before?.['view']) ?? vec(after?.['view']);
    if (!p || !v) return;
    byEventId.set(id, { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, quality: String(c['quality'] ?? ''), slot: String(c['slot'] ?? '') });
  });
  intervals.sort((a, b) => a - b);
  const medianFrameMs = intervals.length > 0 ? intervals[intervals.length >> 1]! : null;
  const hz = medianFrameMs === null ? null : medianFrameMs >= 700 ? 1 : 5;
  return { byEventId, lines, notInGrid, medianFrameMs, hz };
}

export function emptySupplement(): Supplement {
  return { byEventId: new Map(), lines: 0, notInGrid: 0, medianFrameMs: null, hz: null };
}

export type SupplementSource = Readable | AsyncIterable<Uint8Array>;
