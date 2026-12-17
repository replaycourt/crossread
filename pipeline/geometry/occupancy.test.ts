import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CELL_CM, OccupancyCounter, cellIndex, frameOf } from './occupancy.ts';

test('cells of 0.5 m over the map bounds, counted once per series', () => {
  const frame = frameOf({ min: { x: -100, y: -100 }, max: { x: 900, y: 400 } });
  assert.deepEqual(frame, { minX: -100, minY: -100, w: 21, h: 11 });
  assert.equal(cellIndex(frame, { x: -100, y: -100 }), 0);
  assert.equal(cellIndex(frame, { x: -100 + CELL_CM * 2.5, y: -100 + CELL_CM }), 2 + 21);
  assert.equal(cellIndex(frame, { x: 2000, y: 0 }), -1);
  const counter = new OccupancyCounter(frame);
  counter.add({ ...frame, cells: Uint32Array.from([0, 5]) });
  counter.add({ ...frame, cells: Uint32Array.from([5]) });
  assert.equal(counter.series, 2);
  assert.deepEqual([...counter.binary(2)].map((v, i) => (v ? i : -1)).filter((i) => i >= 0), [5]);
  // A shifted frame is mapped through world positions.
  counter.add({ minX: -50, minY: -100, w: 20, h: 11, cells: Uint32Array.from([0]) });
  assert.equal(counter.counts[1], 1);
});
