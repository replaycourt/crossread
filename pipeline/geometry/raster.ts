// Binary occupancy rasters and the morphology that turns recorded positions into a map outline (SPEC §6.4).
// A grid is row-major: cell (x, y) is data[x + y * w]; any non-zero value counts as occupied. Cells outside the
// grid are empty. Structuring elements are discs: the offsets (dx, dy) with dx² + dy² ≤ r², r in cells (it may be
// fractional; r = 0 is the identity). Every operation returns a new grid and leaves its input untouched.

export interface Grid {
  w: number;
  h: number;
  /** Row-major cells, index x + y * w; 1 = occupied, 0 = empty. */
  data: Uint8Array;
}

export function makeGrid(w: number, h: number): Grid {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 0 || h < 0) throw new Error(`invalid grid size ${w}x${h}`);
  return { w, h, data: new Uint8Array(w * h) };
}

export function copyGrid(g: Grid): Grid {
  return { w: g.w, h: g.h, data: g.data.slice() };
}

/** g grown by `pad` empty cells on every side: cell (x, y) of g becomes cell (x + pad, y + pad). */
export function padGrid(g: Grid, pad: number): Grid {
  const out = makeGrid(g.w + 2 * pad, g.h + 2 * pad);
  for (let y = 0; y < g.h; y++) out.data.set(g.data.subarray(y * g.w, (y + 1) * g.w), pad + (y + pad) * out.w);
  return out;
}

/** The w × h window of g whose cell (0, 0) is cell (x0, y0) of g; the window must lie inside g. */
export function cropGrid(g: Grid, x0: number, y0: number, w: number, h: number): Grid {
  if (x0 < 0 || y0 < 0 || x0 + w > g.w || y0 + h > g.h) throw new Error('crop window outside the grid');
  const out = makeGrid(w, h);
  for (let y = 0; y < h; y++) {
    const start = x0 + (y0 + y) * g.w;
    out.data.set(g.data.subarray(start, start + w), y * w);
  }
  return out;
}

/** Largest integer offset of a disc of radius r (cells). */
function discRadius(r: number): number {
  return r > 0 ? Math.floor(r + 1e-9) : 0;
}

/** Half-widths of the disc rows dy = -R..R (index dy + R): row dy covers dx in [-hw, hw]. */
function discRows(r: number): Int32Array {
  const R = discRadius(r);
  const r2 = r > 0 ? r * r : 0;
  const hw = new Int32Array(2 * R + 1);
  for (let dy = -R; dy <= R; dy++) hw[dy + R] = Math.floor(Math.sqrt(Math.max(0, r2 - dy * dy)) + 1e-9);
  return hw;
}

/** Per-row prefix counts of occupied cells: pre[y * (w + 1) + x] = occupied cells of row y in columns [0, x). */
function rowPrefix(g: Grid): Int32Array {
  const { w, h, data } = g;
  const W = w + 1;
  const pre = new Int32Array(W * h);
  for (let y = 0; y < h; y++) {
    let s = 0;
    const row = y * w;
    const prow = y * W;
    for (let x = 0; x < w; x++) {
      if (data[row + x] !== 0) s++;
      pre[prow + x + 1] = s;
    }
  }
  return pre;
}

/** Cells within distance r of an occupied cell. Cost O(w · h · (2r + 1)). */
export function dilate(g: Grid, r: number): Grid {
  const { w, h } = g;
  const hw = discRows(r);
  const R = (hw.length - 1) >> 1;
  const pre = rowPrefix(g);
  const W = w + 1;
  const out = makeGrid(w, h);
  const od = out.data;
  for (let y = 0; y < h; y++) {
    const k0 = Math.max(0, R - y);
    const k1 = Math.min(2 * R, R + h - 1 - y);
    for (let x = 0; x < w; x++) {
      for (let k = k0; k <= k1; k++) {
        const half = hw[k]!;
        const p = (y + k - R) * W;
        const a = x - half < 0 ? 0 : x - half;
        const b = x + half + 1 > w ? w : x + half + 1;
        if (pre[p + b]! > pre[p + a]!) {
          od[x + y * w] = 1;
          break;
        }
      }
    }
  }
  return out;
}

/** Cells whose whole disc of radius r is occupied; cells outside the grid count as empty. */
export function erode(g: Grid, r: number): Grid {
  const { w, h } = g;
  const hw = discRows(r);
  const R = (hw.length - 1) >> 1;
  const reach = hw[R]!; // widest row (dy = 0)
  const pre = rowPrefix(g);
  const W = w + 1;
  const out = makeGrid(w, h);
  const od = out.data;
  for (let y = R; y < h - R; y++) {
    for (let x = reach; x < w - reach; x++) {
      let full = true;
      for (let k = 0; k <= 2 * R; k++) {
        const half = hw[k]!;
        const p = (y + k - R) * W;
        if (pre[p + x + half + 1]! - pre[p + x - half]! !== 2 * half + 1) {
          full = false;
          break;
        }
      }
      if (full) od[x + y * w] = 1;
    }
  }
  return out;
}

/**
 * Morphological closing (dilate, then erode) with a disc of radius r. It is computed on a copy padded by the disc
 * radius, so shapes at the grid border are not eaten by the erosion: the result always contains g.
 */
export function close(g: Grid, r: number): Grid {
  const R = discRadius(r);
  if (R === 0) return copyGrid(g);
  return cropGrid(erode(dilate(padGrid(g, R), r), r), R, R, g.w, g.h);
}

/**
 * Calls visit(cells, n, touchesBorder) for every 4-connected component of occupied (occupied = true) or empty
 * cells; cells[0..n) are the component's cell indices (the buffer is reused between calls).
 */
function forEachComponent(
  g: Grid,
  occupied: boolean,
  visit: (cells: Int32Array, n: number, touchesBorder: boolean) => void,
): void {
  const { w, h, data } = g;
  const n = w * h;
  const seen = new Uint8Array(n);
  const queue = new Int32Array(n);
  const want = (i: number): boolean => seen[i] === 0 && (data[i] !== 0) === occupied;
  for (let start = 0; start < n; start++) {
    if (!want(start)) continue;
    let head = 0;
    let tail = 0;
    let border = false;
    queue[tail++] = start;
    seen[start] = 1;
    while (head < tail) {
      const i = queue[head++]!;
      const x = i % w;
      const y = (i - x) / w;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) border = true;
      if (x > 0 && want(i - 1)) {
        seen[i - 1] = 1;
        queue[tail++] = i - 1;
      }
      if (x < w - 1 && want(i + 1)) {
        seen[i + 1] = 1;
        queue[tail++] = i + 1;
      }
      if (y > 0 && want(i - w)) {
        seen[i - w] = 1;
        queue[tail++] = i - w;
      }
      if (y < h - 1 && want(i + w)) {
        seen[i + w] = 1;
        queue[tail++] = i + w;
      }
    }
    visit(queue, tail, border);
  }
}

/** Removes 4-connected occupied components with fewer than minCells cells. */
export function removeSmallComponents(g: Grid, minCells: number): Grid {
  const out = copyGrid(g);
  forEachComponent(g, true, (cells, n) => {
    if (n < minCells) for (let k = 0; k < n; k++) out.data[cells[k]!] = 0;
  });
  return out;
}

/** Fills holes (4-connected empty components not touching the grid border) with at most maxCells cells. */
export function fillSmallHoles(g: Grid, maxCells: number): Grid {
  const out = copyGrid(g);
  forEachComponent(g, false, (cells, n, touchesBorder) => {
    if (!touchesBorder && n <= maxCells) for (let k = 0; k < n; k++) out.data[cells[k]!] = 1;
  });
  return out;
}
