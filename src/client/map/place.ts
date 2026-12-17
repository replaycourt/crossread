// Greedy label placement for the map overlay: setup chips around their numbered markers, then callout names that
// do not collide with anything placed before. Pure (screen-space boxes in, boxes out), tested in place.test.ts.

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function overlap(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

export function inflate(b: Box, m: number): Box {
  return { x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m };
}

export interface ChipRequest {
  /** Anchor (the marker centre) in screen px. */
  ax: number;
  ay: number;
  w: number;
  h: number;
}

export interface PlacedChip extends Box {
  /** Point on the chip edge where the leader line ends. */
  lx: number;
  ly: number;
}

/**
 * Places each chip near its anchor: 16 candidate positions on two rings around the anchor, scored by overlap with
 * the obstacles and the chips already placed, by leaving the panel, and by distance. Chips are placed in the order
 * given (most important first).
 */
export function placeChips(reqs: readonly ChipRequest[], obstacles: readonly Box[], panel: Box, gap = 26): PlacedChip[] {
  const placed: PlacedChip[] = [];
  const dirs: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 4;
    dirs.push([Math.cos(a), Math.sin(a)]);
  }
  for (const r of reqs) {
    let best: PlacedChip | undefined;
    let bestScore = Infinity;
    for (const ring of [gap, gap * 2.2]) {
      for (const [dx, dy] of dirs) {
        // the chip's nearest corner/edge sits `ring` px from the anchor in direction (dx, dy)
        const cx = r.ax + dx * (ring + r.w / 2);
        const cy = r.ay + dy * (ring + r.h / 2);
        const box: Box = { x: cx - r.w / 2, y: cy - r.h / 2, w: r.w, h: r.h };
        let score = ring * 2 + Math.abs(dy) * 6; // prefer near and beside rather than above/below
        for (const o of obstacles) score += overlap(inflate(box, 4), o) * 25;
        for (const p of placed) score += overlap(inflate(box, 6), p) * 10;
        const out =
          Math.max(0, panel.x - box.x) + Math.max(0, box.x + box.w - (panel.x + panel.w)) +
          Math.max(0, panel.y - box.y) + Math.max(0, box.y + box.h - (panel.y + panel.h));
        score += out * 400;
        if (score < bestScore) {
          bestScore = score;
          const lx = Math.min(box.x + box.w, Math.max(box.x, r.ax));
          const ly = Math.min(box.y + box.h, Math.max(box.y, r.ay));
          best = { ...box, lx, ly };
        }
      }
    }
    if (best) {
      // never cut a chip at the map's edge: when no spot inside was free, slide the chosen one back in
      const x = Math.max(panel.x, Math.min(best.x, panel.x + panel.w - best.w));
      const y = Math.max(panel.y, Math.min(best.y, panel.y + panel.h - best.h));
      if (x !== best.x || y !== best.y) {
        best = { ...best, x, y, lx: Math.min(x + best.w, Math.max(x, r.ax)), ly: Math.min(y + best.h, Math.max(y, r.ay)) };
      }
      placed.push(best);
    }
  }
  return placed;
}

/** Keeps the labels (in priority order) whose boxes do not overlap the obstacles or each other. */
export function keepFree<T extends { box: Box }>(labels: readonly T[], obstacles: readonly Box[], margin = 3): T[] {
  const kept: T[] = [];
  for (const l of labels) {
    const b = inflate(l.box, margin);
    if (obstacles.some((o) => overlap(b, o) > 0)) continue;
    if (kept.some((k) => overlap(b, k.box) > 0)) continue;
    kept.push(l);
  }
  return kept;
}
