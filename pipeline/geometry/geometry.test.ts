import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type Grid, close, dilate, erode, fillSmallHoles, makeGrid, removeSmallComponents } from './raster.ts';
import { groupRings, ringArea, traceContours } from './contours.ts';
import { ringSelfIntersects, ringsIntersect, simplifyRing, simplifyRings } from './simplify.ts';
import { OUTLINE_DEFAULTS, flattenPolygons, outlineFromGrid } from './outline.ts';

/** Grid from text rows; rows[0] is y = 0, '#' is occupied. */
function gridFrom(rows: string[]): Grid {
  const g = makeGrid(rows[0]!.length, rows.length);
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '#') g.data[x + y * g.w] = 1;
  });
  return g;
}

/** Sets the cells x0..x1, y0..y1 (inclusive) to v. */
function fill(g: Grid, x0: number, y0: number, x1: number, y1: number, v = 1): Grid {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g.data[x + y * g.w] = v;
  return g;
}

function count(g: Grid): number {
  let n = 0;
  for (const v of g.data) n += v === 0 ? 0 : 1;
  return n;
}

function bbox(ring: number[][]): number[] {
  const xs = ring.map((p) => p[0]!);
  const ys = ring.map((p) => p[1]!);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** No ring crosses itself or another ring. */
function assertClean(rings: number[][][]): void {
  rings.forEach((r, i) => {
    assert.ok(!ringSelfIntersects(r), `ring ${i} self-intersects`);
    for (let j = i + 1; j < rings.length; j++) assert.ok(!ringsIntersect(r, rings[j]!), `rings ${i} and ${j} meet`);
  });
}

/** Distance from a point to the nearest edge of a closed ring. */
function distToRing(px: number, py: number, ring: number[][]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const dx = b[0]! - a[0]!;
    const dy = b[1]! - a[1]!;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]!) * dx + (py - a[1]!) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(a[0]! + t * dx - px, a[1]! + t * dy - py));
  }
  return best;
}

/** The ring rotated to start at its lexicographically smallest point. */
function rotateToMin(ring: number[][]): number[][] {
  let k = 0;
  ring.forEach((p, i) => {
    const m = ring[k]!;
    if (p[0]! < m[0]! || (p[0] === m[0] && p[1]! < m[1]!)) k = i;
  });
  return [...ring.slice(k), ...ring.slice(0, k)];
}

test('ringArea is the signed shoelace area, positive counter-clockwise', () => {
  const square = [[0, 0], [2, 0], [2, 2], [0, 2]];
  assert.equal(ringArea(square), 4);
  assert.equal(ringArea([...square].reverse()), -4);
});

test('a filled rectangle gives one counter-clockwise ring with the area of its cells', () => {
  const g = fill(makeGrid(8, 6), 1, 1, 5, 3); // 5 × 3 = 15 cells
  const rings = traceContours(g);
  assert.equal(rings.length, 1);
  const ring = rings[0]!;
  assert.equal(ringArea(ring), 15 - 0.5); // midpoint corners cut 4 × 1/8
  assert.equal(ring.length, 8); // collinear midpoints dropped
  assert.deepEqual(bbox(ring), [0.5, 0.5, 5.5, 3.5]);
  for (const p of ring) for (const c of p) assert.equal(c * 2, Math.round(c * 2));
});

test('a rectangle with a hole gives an outer ring and a hole of opposite orientation', () => {
  const g = fill(fill(makeGrid(8, 8), 1, 1, 6, 6), 3, 3, 4, 4, 0); // 36 − 4 cells
  const rings = traceContours(g);
  assert.equal(rings.length, 2);
  const polys = groupRings(rings);
  assert.equal(polys.length, 1);
  const [outer, hole] = polys[0]!;
  assert.equal(ringArea(outer!), 35.5);
  assert.equal(ringArea(hole!), -3.5);
  assert.equal(ringArea(outer!) + ringArea(hole!), 32);
  assert.deepEqual(bbox(hole!), [2.5, 2.5, 4.5, 4.5]);
  assertClean(rings);
});

test('two separate blobs give two polygons, largest first', () => {
  const g = fill(fill(makeGrid(12, 6), 0, 0, 2, 2), 6, 1, 10, 4);
  const polys = groupRings(traceContours(g));
  assert.equal(polys.length, 2);
  assert.equal(polys[0]!.length, 1);
  assert.equal(polys[1]!.length, 1);
  assert.equal(ringArea(polys[0]![0]!), 20 - 0.5);
  assert.equal(ringArea(polys[1]![0]!), 9 - 0.5);
});

test('occupied cells on the grid border are closed half a cell outside the grid', () => {
  const g = fill(fill(makeGrid(6, 6), 0, 0, 5, 5), 2, 2, 3, 3, 0); // a ring of cells touching all four borders
  const polys = groupRings(traceContours(g));
  assert.equal(polys.length, 1);
  assert.equal(polys[0]!.length, 2);
  assert.deepEqual(bbox(polys[0]![0]!), [-0.5, -0.5, 5.5, 5.5]);
  assert.ok(ringArea(polys[0]![0]!) > 0);
  assert.ok(ringArea(polys[0]![1]!) < 0);

  const single = traceContours(gridFrom(['#']));
  assert.equal(single.length, 1);
  assert.equal(ringArea(single[0]!), 0.5);
  assert.deepEqual(bbox(single[0]!), [-0.5, -0.5, 0.5, 0.5]);
});

test('diagonal saddles give separate rings that never touch', () => {
  const pair = traceContours(gridFrom(['#.', '.#']));
  assert.equal(pair.length, 2);
  for (const r of pair) assert.equal(ringArea(r), 0.5);
  assertClean(pair);

  const checker = makeGrid(6, 6);
  for (let i = 0; i < 36; i++) checker.data[i] = ((i % 6) + Math.floor(i / 6)) % 2;
  const rings = traceContours(checker);
  assert.equal(rings.length, 18);
  assertClean(rings);
  assert.equal(groupRings(rings).length, 18);

  // Two empty cells touching diagonally inside a block: the empty side joins into one hole.
  const g = fill(fill(fill(makeGrid(4, 4), 0, 0, 3, 3), 1, 1, 1, 1, 0), 2, 2, 2, 2, 0);
  const inner = traceContours(g);
  assert.equal(inner.length, 2);
  assertClean(inner);
  const polys = groupRings(inner);
  assert.equal(polys.length, 1);
  assert.equal(polys[0]!.length, 2);
  assert.ok(ringArea(polys[0]![1]!) < 0);
});

test('dilate uses a disc and erode treats cells outside the grid as empty', () => {
  const one = fill(makeGrid(9, 9), 4, 4, 4, 4);
  assert.equal(count(dilate(one, 0)), 1);
  assert.equal(count(dilate(one, 1)), 5);
  assert.equal(count(dilate(one, 1.5)), 9);
  assert.equal(count(dilate(one, 2)), 13);
  assert.equal(count(dilate(one, 3)), 29);
  assert.deepEqual(erode(dilate(one, 2), 2).data, one.data);

  const full = fill(makeGrid(5, 5), 0, 0, 4, 4);
  assert.deepEqual(erode(full, 1).data, fill(makeGrid(5, 5), 1, 1, 3, 3).data);
  assert.equal(count(erode(full, 3)), 0);
});

test('close fills a one-cell gap, keeps a big square and never loses border cells', () => {
  const twoBlocks = fill(fill(makeGrid(11, 6), 1, 1, 4, 4), 6, 1, 9, 4);
  assert.deepEqual(close(twoBlocks, 1.5).data, fill(makeGrid(11, 6), 1, 1, 9, 4).data); // 3 × 3 square element
  const round = close(twoBlocks, 2); // disc of 13 cells: the gap fills, its open ends stay notched like a true disc
  for (let y = 2; y <= 3; y++) assert.equal(round.data[5 + y * 11], 1);
  assert.equal(count(round), 32 + 2);

  const square = fill(makeGrid(30, 30), 8, 8, 21, 21);
  assert.deepEqual(close(square, 3).data, square.data);
  assert.deepEqual(erode(dilate(square, 3), 3).data, square.data);

  const atBorder = fill(makeGrid(10, 10), 0, 0, 3, 9);
  assert.deepEqual(close(atBorder, 2).data, atBorder.data);
});

test('removeSmallComponents drops small 4-connected components', () => {
  const g = fill(fill(makeGrid(20, 12), 0, 0, 2, 2), 10, 2, 14, 6); // 9 and 25 cells
  g.data[18 + 10 * 20] = 1; // two cells touching only diagonally
  g.data[19 + 11 * 20] = 1;
  assert.equal(count(removeSmallComponents(g, 10)), 25);
  assert.equal(count(removeSmallComponents(g, 2)), 34);
  assert.equal(count(removeSmallComponents(g, 1)), 36);
});

test('fillSmallHoles fills enclosed holes up to the size limit only', () => {
  const g = fill(makeGrid(16, 12), 0, 0, 15, 11);
  fill(g, 2, 2, 2, 2, 0); // 1-cell hole
  fill(g, 6, 3, 8, 5, 0); // 9-cell hole
  fill(g, 12, 0, 13, 1, 0); // 4-cell notch on the border, not a hole
  const out = fillSmallHoles(g, 4);
  assert.equal(out.data[2 + 2 * 16], 1);
  assert.equal(count(out), 16 * 12 - 9 - 4);
  assert.equal(count(fillSmallHoles(g, 9)), 16 * 12 - 4);
});

test('simplifyRing reduces a staircase diagonal to a few points within tolerance', () => {
  // Hand-made unit staircase from (10, 0) to (0, 10), closed along the axes.
  const stairs: number[][] = [[0, 0], [10, 0]];
  for (let k = 10; k > 0; k--) stairs.push([k, 11 - k], [k - 1, 11 - k]);
  const s1 = simplifyRing(stairs, 1);
  assert.ok(s1.length <= 4, `kept ${s1.length} points`);
  for (const p of stairs) assert.ok(distToRing(p[0]!, p[1]!, s1) <= 1 + 1e-9);

  // Traced staircase of slope 1/3 (steps of three cells): its vertices zigzag between two lines 0.63 apart.
  const g = makeGrid(40, 14);
  for (let y = 0; y < 13; y++) for (let x = 0; x <= 3 * y && x < 40; x++) g.data[x + y * 40] = 1;
  const ring = traceContours(g)[0]!;
  assert.ok(ring.length > 20, `traced ${ring.length} points`);
  const simple = simplifyRing(ring, 0.7);
  assert.ok(simple.length <= 6, `kept ${simple.length} of ${ring.length} points`);
  for (const p of ring) assert.ok(distToRing(p[0]!, p[1]!, simple) <= 0.7 + 1e-9);
  assert.ok(ringArea(simple) > 0);
  assert.ok(!ringSelfIntersects(simple));
});

test('simplifyRing keeps three points, the orientation and simplicity on concave shapes', () => {
  const shapes = {
    L: gridFrom(['#####.....', '#####.....', '##........', '##........', '##........']),
    U: gridFrom(['##########', '##......##', '##......##', '##......##', '##......##']),
    comb: gridFrom(['###########', '#.#.#.#.#.#', '#.#.#.#.#.#', '#.#.#.#.#.#', '#.#.#.#.#.#', '#.#.#.#.#.#']),
  };
  for (const [name, g] of Object.entries(shapes)) {
    const rings = traceContours(g);
    for (const ring of rings) {
      for (const tol of [0.3, 0.6, 1, 2, 5, 100]) {
        const s = simplifyRing(ring, tol);
        assert.ok(s.length >= 3, `${name} tol ${tol}: ${s.length} points`);
        assert.ok(!ringSelfIntersects(s), `${name} tol ${tol}: self-intersects`);
        assert.equal(Math.sign(ringArea(s)), Math.sign(ringArea(ring)), `${name} tol ${tol}: flipped`);
      }
    }
  }
  const tri = [[0, 0], [1, 0], [0, 1]];
  assert.deepEqual(simplifyRing(tri, 10), tri);
});

test('ringSelfIntersects and ringsIntersect detect crossings', () => {
  assert.ok(ringSelfIntersects([[0, 0], [2, 2], [2, 0], [0, 2]])); // bow tie
  assert.ok(!ringSelfIntersects([[0, 0], [2, 0], [2, 2], [0, 2]]));
  assert.ok(ringSelfIntersects([[0, 0], [2, 0], [1, 0]])); // folds back
  assert.ok(ringsIntersect([[0, 0], [2, 0], [2, 2], [0, 2]], [[1, 1], [3, 1], [3, 3], [1, 3]]));
  assert.ok(!ringsIntersect([[0, 0], [4, 0], [4, 4], [0, 4]], [[1, 1], [1, 2], [2, 2], [2, 1]]));
});

test('simplifyRings keeps a thin wall between a hole and the outside', () => {
  // A one-cell wall separates a large hole from the outer boundary; a coarse tolerance must not let them cross.
  const g = fill(fill(makeGrid(30, 30), 0, 0, 29, 29), 1, 1, 28, 28, 0);
  fill(g, 10, 10, 19, 19); // island inside the hole
  const rings = traceContours(g);
  assert.equal(rings.length, 3);
  for (const tol of [0.6, 1, 3]) {
    const s = simplifyRings(rings, tol);
    assert.equal(s.length, 3);
    assertClean(s);
    s.forEach((r, i) => assert.equal(Math.sign(ringArea(r)), Math.sign(ringArea(rings[i]!))));
  }
});

test('outlineFromGrid maps grid coordinates to world centimetres', () => {
  const g = fill(makeGrid(10, 6), 2, 1, 7, 4); // 6 × 4 cells
  const exact = outlineFromGrid(g, 1000, -2000, {
    dilateCm: 0, closeCm: 0, simplifyCm: 0, minComponentCells: 1, minHoleCells: 1,
  });
  assert.equal(exact.length, 1);
  assert.equal(exact[0]!.length, 1);
  const ring = exact[0]![0]!;
  assert.deepEqual(rotateToMin(ring), [
    [1075, -1950], [1100, -1975], [1350, -1975], [1375, -1950],
    [1375, -1800], [1350, -1775], [1100, -1775], [1075, -1800],
  ]);
  assert.equal(ringArea(ring), (24 - 0.5) * 50 * 50);

  // Cell size scales everything; origin shifts it.
  const big = outlineFromGrid(g, 0, 0, {
    cellCm: 100, dilateCm: 0, closeCm: 0, simplifyCm: 0, minComponentCells: 1, minHoleCells: 1,
  });
  assert.deepEqual(bbox(big[0]![0]!), [150, 50, 750, 450]);
  assert.deepEqual(outlineFromGrid(makeGrid(5, 5), 0, 0), []);
});

test('outlineFromGrid with the defaults dilates, keeps large holes and drops specks', () => {
  const g = fill(makeGrid(100, 100), 10, 10, 69, 69); // 30 m × 30 m area
  fill(g, 33, 33, 46, 46, 0); // 7 m × 7 m wall block
  g.data[90 + 90 * 100] = 1; // a lone position far away
  const ox = -5000;
  const oy = 2000;
  const polys = outlineFromGrid(g, ox, oy);
  assert.equal(polys.length, 1);
  assert.equal(polys[0]!.length, 2);
  const [outer, hole] = polys[0]!;
  const tol = OUTLINE_DEFAULTS.simplifyCm;
  const near = (actual: number[], expected: number[]): void =>
    actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]!) <= tol, `${actual} vs ${expected}`));
  // Dilation by 150 cm = 3 cells grows the area and shrinks the hole; contours sit half a cell past the cells.
  near(bbox(outer!), [ox + 6.5 * 50, oy + 6.5 * 50, ox + 72.5 * 50, oy + 72.5 * 50]);
  near(bbox(hole!), [ox + 35.5 * 50, oy + 35.5 * 50, ox + 43.5 * 50, oy + 43.5 * 50]);
  assert.ok(ringArea(outer!) > 0);
  assert.ok(ringArea(hole!) < 0);
  for (const r of [outer!, hole!]) for (const p of r) for (const c of p) assert.ok(Number.isInteger(c));
  assertClean(flattenPolygons(polys));
});

test('flattenPolygons lists every outer ring followed by its holes', () => {
  const a = [[0, 0], [9, 0], [9, 9]];
  const h1 = [[1, 1], [1, 2], [2, 1]];
  const h2 = [[5, 5], [5, 6], [6, 5]];
  const b = [[20, 20], [21, 20], [20, 21]];
  assert.deepEqual(flattenPolygons([[a, h1, h2], [b]]), [a, h1, h2, b]);
});
