import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepFree, overlap, placeChips, type Box } from './place.ts';

const panel: Box = { x: 0, y: 0, w: 800, h: 600 };

test('overlap is the intersection area', () => {
  assert.equal(overlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }), 25);
  assert.equal(overlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), 0);
});

test('chips stay inside the panel and do not overlap each other', () => {
  const reqs = [
    { ax: 400, ay: 300, w: 200, h: 44 },
    { ax: 410, ay: 310, w: 200, h: 44 },
    { ax: 790, ay: 10, w: 200, h: 44 },
  ];
  const chips = placeChips(reqs, [], panel);
  assert.equal(chips.length, 3);
  for (const c of chips) {
    assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 800 && c.y + c.h <= 600, `inside: ${JSON.stringify(c)}`);
  }
  assert.equal(overlap(chips[0]!, chips[1]!), 0);
  assert.equal(overlap(chips[1]!, chips[2]!), 0);
});

test('chips avoid obstacles (markers) when there is room', () => {
  const marker: Box = { x: 420, y: 260, w: 300, h: 80 };
  const [c] = placeChips([{ ax: 400, ay: 300, w: 200, h: 44 }], [marker], panel);
  assert.ok(c);
  assert.equal(overlap(c, marker), 0);
  // the leader line ends on the chip's edge
  assert.ok(c.lx >= c.x && c.lx <= c.x + c.w && c.ly >= c.y && c.ly <= c.y + c.h);
});

test('keepFree drops labels that collide, in priority order', () => {
  const labels = [
    { id: 'a', box: { x: 0, y: 0, w: 50, h: 10 } },
    { id: 'b', box: { x: 20, y: 2, w: 50, h: 10 } },
    { id: 'c', box: { x: 200, y: 0, w: 50, h: 10 } },
    { id: 'd', box: { x: 400, y: 0, w: 50, h: 10 } },
  ];
  const kept = keepFree(labels, [{ x: 390, y: 0, w: 20, h: 20 }]);
  assert.deepEqual(kept.map((l) => l.id), ['a', 'c']);
});
