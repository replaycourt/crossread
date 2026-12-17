// Hatching for thin samples (SPEC §2.7) in all three media: CSS (`.hatch` / `.thin` classes, --hatch token),
// SVG (`fill="url(#cr-hatch)"`, defs mounted once by the app) and Canvas 2D (`canvasHatch`).

export const HATCH_ID = 'cr-hatch';
export const HATCH_ID_STRONG = 'cr-hatch-strong';

/** Global SVG pattern defs; App mounts this once. */
export function HatchDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={HATCH_ID} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="2" height="6" fill="rgba(238,242,246,.22)" />
        </pattern>
        <pattern id={HATCH_ID_STRONG} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="2" height="6" fill="rgba(238,242,246,.38)" />
        </pattern>
      </defs>
    </svg>
  );
}

/** Canvas pattern with the same stripes (cache it per context). */
export function canvasHatch(ctx: CanvasRenderingContext2D, color = 'rgba(238,242,246,.22)', dpr = 1): CanvasPattern | null {
  const s = Math.round(6 * dpr);
  const tile = document.createElement('canvas');
  tile.width = s;
  tile.height = s;
  const t = tile.getContext('2d');
  if (!t) return null;
  t.strokeStyle = color;
  t.lineWidth = 2 * dpr;
  t.beginPath();
  t.moveTo(-1, s + 1);
  t.lineTo(s + 1, -1);
  t.moveTo(s - 1, s * 2 + 1);
  t.lineTo(s * 2 + 1, s - 1);
  t.moveTo(-s - 1, s + 1);
  t.lineTo(1, -1);
  t.stroke();
  return ctx.createPattern(tile, 'repeat');
}
