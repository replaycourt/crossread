// The map (SPEC §6.4): Canvas 2D (device-pixel-ratio aware) for floor, grid, density, dots and halos; an SVG overlay
// for site letters, callout names, numbered markers, chips, the collision box and the scale bar (crisp text).
// World → screen goes through transform.ts (true to scale, in-game minimap orientation). Wheel zoom, drag to pan,
// double-click or ⟲ to reset. Hover = tooltip (D's tooltip layer), click = pin (the screen opens the receipts).
// `print` renders a still map at a fixed size (D's Brief): no interaction, no zoom controls.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { MapGeometry } from '../../shared/contract/index.ts';
import { Glyph, TipBody, tooltip } from '../ui/index.ts';
import {
  IDENTITY_VIEW, clampView, cmToPx, fitBox, ringsUvBox, scaleBar, worldToScreen, zoomAt, type Projection, type View,
} from './transform.ts';
import { MAP, alpha } from './palette.ts';
import { JITTER, hitKey, inSceneWindow, jitterIndex, type Hit, type Scene, type SceneRound } from './scene.ts';
import { keepFree, placeChips, type Box } from './place.ts';
import '../styles/map.css';

export interface TipContent {
  title: string;
  lines: string[];
  colour?: string;
}

export interface MapViewProps {
  geo: MapGeometry;
  scene: Scene;
  pinned?: Hit | undefined;
  onPick?: (hit: Hit | undefined) => void;
  tip?: (hit: Hit) => TipContent | undefined;
  /** Accessible summary of what the map shows. */
  label: string;
  /** Fixed size (print); default: fill the parent. */
  width?: number;
  height?: number;
  print?: boolean;
}

const PAD = { top: 22, right: 22, bottom: 40, left: 22 };
const MARKER_R = 15;
const CHIP_H = 44;

let measureCtx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string): number {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * 8;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

// Canvas text never makes the browser fetch a web font, so the faces the overlay measures (chip titles, chip subs,
// callout names) are requested explicitly; until they arrive, widths come from a fallback and labels land elsewhere.
const MEASURED_FACES = [600, 400, 500].map((weight) => `${weight} 16px ${MAP.display}`);
let measuredFaces: Promise<void> | undefined;

/** Resolves once every face the map measures has loaded (or failed: then the fallback widths are final). */
export function mapFontsReady(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return Promise.resolve();
  measuredFaces ??= Promise.all(MEASURED_FACES.map((f) => document.fonts.load(f).catch(() => []))).then(() => undefined);
  return measuredFaces;
}

/** True when the measured faces are already loaded (no extra layout pass needed). */
export function mapFontsLoaded(): boolean {
  return typeof document === 'undefined' || !document.fonts || MEASURED_FACES.every((f) => document.fonts.check(f));
}

function calloutText(name: string): string {
  return name.replace(' Side Spawn', ' spawn');
}

export function MapView({ geo, scene, pinned, onPick, tip, label, width, height, print }: MapViewProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fixed = width !== undefined && height !== undefined;
  const [measured, setMeasured] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const size = fixed ? { w: width, h: height } : measured;
  const [view, setView] = useState<View>(IDENTITY_VIEW);
  const [hover, setHover] = useState<Hit | undefined>(undefined);
  const drag = useRef<{ x: number; y: number; view: View; moved: boolean; id: number } | null>(null);

  useLayoutEffect(() => {
    if (fixed) return;
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setMeasured({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setMeasured({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [fixed]);

  // a new map or panel size starts from the whole map
  useEffect(() => setView(IDENTITY_VIEW), [geo.map, size.w, size.h]);
  useEffect(() => () => tooltip.hide(), []);

  const box = useMemo(() => ringsUvBox(geo.transform, geo.outline), [geo]);
  const proj: Projection | undefined = useMemo(() => {
    if (!box || size.w < 10 || size.h < 10) return undefined;
    return { t: geo.transform, fit: fitBox(box, size.w, size.h, PAD), view };
  }, [box, size.w, size.h, view, geo.transform]);

  // label widths are measured in the real web font: lay out again once its faces have loaded
  const [facesReady, setFacesReady] = useState(mapFontsLoaded);
  useEffect(() => {
    if (facesReady) return;
    let alive = true;
    void mapFontsReady().then(() => alive && setFacesReady(true));
    return () => { alive = false; };
  }, [facesReady]);

  // the overlay (markers, chips, names) changes with the setups, not with every playback frame
  const overlay = useMemo(() => (proj ? layoutOverlay(geo, scene, proj, size.w, size.h) : undefined), [geo, scene.setups, scene.collision, scene.layers, scene.chipIds, proj, size.w, size.h, facesReady]);
  const activeKey = hitKey(pinned) || hitKey(hover);

  // ---------------------------------------------------------------- canvas
  const floor = useRef<{ key: string; bmp: HTMLCanvasElement } | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !proj) return;
    const dpr = Math.min(3, Math.max(print ? 2 : 1, window.devicePixelRatio || 1));
    const w = Math.round(size.w * dpr);
    const h = Math.round(size.h * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const key = `${geo.map}|${size.w}|${size.h}|${dpr}|${view.k}|${view.tx}|${view.ty}`;
    if (floor.current?.key !== key) floor.current = { key, bmp: renderFloor(geo, proj, size.w, size.h, dpr) };
    const bmp = floor.current.bmp;
    const draw = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(bmp, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const points = drawData(ctx, scene, proj, activeKey);
      if (!print) (window as unknown as { __crMap?: { points: number } }).__crMap = { points };
    };
    if (print) {
      draw();
      return;
    }
    const raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [geo, scene, proj, size.w, size.h, activeKey, print]);

  // ---------------------------------------------------------------- interaction
  const hitTest = (x: number, y: number): Hit | undefined => {
    if (!proj || !overlay) return undefined;
    const best: { hit: Hit | undefined; d: number } = { hit: undefined, d: Infinity };
    const consider = (hit: Hit, sx: number, sy: number, r: number) => {
      const d = Math.hypot(sx - x, sy - y);
      if (d <= r && d < best.d) {
        best.d = d;
        best.hit = hit;
      }
    };
    if (scene.round) {
      // the replayed round: crosses, the plant and contacts win over the casts under them
      const q = projOf(proj);
      const rd = scene.round;
      const at = (wx: number, wy: number): [number, number] => [q.X(wy), q.Y(wx)];
      for (const k of rd.kills) if (k.t <= rd.t && k.vx !== undefined && k.vy !== undefined) consider({ kind: 'event', id: k.id }, ...at(k.vx, k.vy), 9);
      if (rd.plant && rd.plant.t <= rd.t) consider({ kind: 'event', id: rd.plant.id }, ...at(rd.plant.x, rd.plant.y), 10);
      for (const c of rd.contacts) if (c.t <= rd.t) consider({ kind: 'event', id: c.id }, ...at(c.x, c.y), 9);
      if (best.hit) return best.hit;
      for (const c of rd.casts) if (c.t <= rd.t) consider({ kind: 'event', id: c.id }, ...at(c.lx ?? c.cx, c.ly ?? c.cy), 7);
      return best.hit;
    }
    for (const c of overlay.chips) {
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) return c.kind === 'collision' ? { kind: 'collision', id: 'collision' } : { kind: 'setup', id: c.id };
    }
    for (const m of overlay.markers) consider({ kind: 'setup', id: m.id }, m.x, m.y, overlay.ui.markerR + 4);
    if (best.hit) return best.hit;
    // contacts outside the clock window are ghosted: the ones inside win a tie
    if (scene.layers.contacts) scene.contacts.forEach((c, k) => { const [sx, sy] = pointAt(proj, c.x, c.y, k, 17); consider({ kind: 'contact', id: c.id }, sx, sy, inSceneWindow(c.t, scene.window) ? 8 : 6); });
    if (scene.layers.plants) scene.plants.forEach((c, k) => { const [sx, sy] = pointAt(proj, c.x, c.y, k, 13); consider({ kind: 'plant', id: c.id }, sx, sy, 9); });
    if (scene.layers.operator) scene.opKills.forEach((c, k) => { const [sx, sy] = pointAt(proj, c.x0, c.y0, k, 11); consider({ kind: 'op', id: c.id }, sx, sy, 8); });
    if (best.hit) return best.hit;
    if (overlay.collision) {
      const e = overlay.collision;
      const dx = (x - e.x) / e.rx;
      const dy = (y - e.y) / e.ry;
      if (dx * dx + dy * dy <= 1) return { kind: 'collision', id: 'collision' };
    }
    return undefined;
  };

  const local = (ev: { clientX: number; clientY: number }) => {
    const r = stageRef.current!.getBoundingClientRect();
    return [ev.clientX - r.left, ev.clientY - r.top] as const;
  };

  const showTip = (hit: Hit | undefined, ev: PointerEvent) => {
    setHover(hit);
    const c = hit && tip?.(hit);
    if (!c) {
      tooltip.hide();
      return;
    }
    tooltip.show(ev.clientX, ev.clientY, (
      <TipBody
        title={<span class="map-tip-title">{c.colour && <Glyph kind="dot" color={c.colour} size={11} />}{c.title}</span>}
        lines={c.lines}
      />
    ));
  };

  const onPointerDown = (ev: PointerEvent) => {
    if (ev.button !== 0) return;
    const [x, y] = local(ev);
    drag.current = { x, y, view, moved: false, id: ev.pointerId };
  };
  const onPointerMove = (ev: PointerEvent) => {
    const [x, y] = local(ev);
    const d = drag.current;
    if (d && ev.pointerId === d.id && (ev.buttons & 1) === 1) {
      if (!d.moved && Math.hypot(x - d.x, y - d.y) > 4) {
        d.moved = true;
        (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
      }
      if (d.moved && d.view.k > 1) {
        setView(clampView({ k: d.view.k, tx: d.view.tx + x - d.x, ty: d.view.ty + y - d.y }, size.w, size.h));
        showTip(undefined, ev);
        return;
      }
    }
    const hit = hitTest(x, y);
    if (hitKey(hit) !== hitKey(hover) || hit) showTip(hit, ev);
  };
  const onPointerUp = (ev: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
    const [x, y] = local(ev);
    const hit = hitTest(x, y);
    onPick?.(hit && hitKey(hit) === hitKey(pinned) ? undefined : hit);
  };
  useEffect(() => {
    const el = stageRef.current;
    if (!el || print) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const [x, y] = local(ev);
      const factor = Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0018));
      setView((v) => clampView(zoomAt(v, factor, x, y), size.w, size.h));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [size.w, size.h, print]);

  const zoomBy = (f: number) => setView((v) => clampView(zoomAt(v, f, size.w / 2, size.h / 2), size.w, size.h));
  const pinnedKey = hitKey(pinned);
  const on = (key: string) => pinnedKey === key || hitKey(hover) === key;

  return (
    <div
      ref={stageRef}
      class={`map-stage${view.k > 1 ? ' zoomed' : ''}${hover ? ' hot' : ''}${print ? ' print' : ''}`}
      style={fixed ? { width: `${width}px`, height: `${height}px` } : undefined}
      onPointerDown={print ? undefined : onPointerDown}
      onPointerMove={print ? undefined : onPointerMove}
      onPointerUp={print ? undefined : onPointerUp}
      onPointerLeave={print ? undefined : () => { setHover(undefined); tooltip.hide(); }}
      onDblClick={print ? undefined : () => setView(IDENTITY_VIEW)}
      role="img"
      aria-label={label}
    >
      <canvas ref={canvasRef} class="map-canvas" style={{ width: `${size.w}px`, height: `${size.h}px` }} />
      {overlay && proj && (
        <svg class="map-svg" width={size.w} height={size.h} viewBox={`0 0 ${size.w} ${size.h}`} aria-hidden="true">
          <g class="map-sites">
            {overlay.sites.map((s) => (
              <g key={s.site}>
                <circle cx={s.x} cy={s.y} r={s.r} class="map-site-ring" />
                <text x={s.x} y={s.y + s.fs * 0.36} class="map-site-letter" style={{ fontSize: `${s.fs}px` }} text-anchor="middle">{s.site}</text>
              </g>
            ))}
          </g>
          <g class="map-labels" style={{ fontSize: `${overlay.ui.fsLabel}px` }}>
            {overlay.labels.map((l) => (
              <text key={l.name} x={l.x} y={l.y} class="map-label" text-anchor="middle">{l.text}</text>
            ))}
          </g>
          {overlay.collision && (
            <g class={`map-collision${on('collision:collision') ? ' on' : ''}`}>
              <ellipse cx={overlay.collision.x} cy={overlay.collision.y} rx={overlay.collision.rx} ry={overlay.collision.ry} />
            </g>
          )}
          <g class="map-leaders">
            {overlay.chips.map((c) => (
              <line key={c.id} x1={c.ax} y1={c.ay} x2={c.lx} y2={c.ly} stroke={c.kind === 'collision' ? undefined : c.colour} class={c.kind === 'collision' ? 'leader collision' : 'leader'} />
            ))}
          </g>
          <g class="map-chips">
            {overlay.chips.map((c) => {
              const active = on(c.kind === 'collision' ? 'collision:collision' : `setup:${c.id}`);
              return (
                <g key={c.id} class={`chip-${c.kind}${active ? ' on' : ''}`} transform={`translate(${c.x} ${c.y})`}>
                  <rect width={c.w} height={c.h} rx={9 * overlay.ui.scale} stroke={c.kind === 'collision' ? undefined : alpha(c.colour, active ? 0.95 : 0.55)} class="chip-box" />
                  <text x={overlay.ui.padX} y={c.h * 0.43} class="chip-title" style={{ fontSize: `${overlay.ui.fsTitle}px` }}>{c.title}</text>
                  {c.badge && <ChipBadge badge={c.badge} x={c.w - overlay.ui.padX * 0.7 - c.badge.w} y={c.h * 0.43} ui={overlay.ui} />}
                  <text x={overlay.ui.padX} y={c.h * 0.82} class="chip-sub" style={{ fontSize: `${overlay.ui.fsSub}px` }}>
                    {c.sub}
                    {c.league && <tspan class={c.leagueClear ? 'chip-league clear' : 'chip-league'}> · {c.league}</tspan>}
                  </text>
                </g>
              );
            })}
          </g>
          <g class="map-markers">
            {overlay.markers.map((m) => {
              const active = on(`setup:${m.id}`);
              return (
                <g key={m.id} class={`marker${active ? ' on' : ''}`} transform={`translate(${m.x} ${m.y})`} data-qa="setup-marker">
                  {active && <circle r={overlay.ui.markerR + 6} class="marker-glow" stroke={m.colour} />}
                  <circle r={overlay.ui.markerR} class="marker-disc" stroke={m.colour} style={{ strokeWidth: `${Math.max(2.2, 3 * overlay.ui.scale)}px` }} />
                  <text y={overlay.ui.markerR * 0.38} text-anchor="middle" class="marker-num" style={{ fontSize: `${overlay.ui.markerR * 1.1}px` }}>{m.num}</text>
                </g>
              );
            })}
          </g>
          <g class="map-scale" transform={`translate(${PAD.left + 4} ${size.h - 17})`} data-qa="scale-bar">
            <line x1="0" y1="0" x2={overlay.scale.px} y2="0" />
            <line x1="0" y1="-5" x2="0" y2="5" />
            <line x1={overlay.scale.px} y1="-5" x2={overlay.scale.px} y2="5" />
            <text x={overlay.scale.px + 10} y="4.5" class="map-scale-text">{overlay.scale.meters} m · true to scale</text>
          </g>
          {geo.outlineSeries < 10 && (
            <text x={size.w - PAD.right - (print ? 0 : 92)} y={size.h - 13} text-anchor="end" class="map-thin">outline from {geo.outlineSeries} series · thin</text>
          )}
          {scene.layers.utility && scene.setups.length === 0 && (
            // No marker is a finding too: say why the map has none (SPEC §5.1 ranked rule), instead of an empty-looking map.
            <text x={size.w - PAD.right - (print ? 0 : 92)} y={size.h - (geo.outlineSeries < 10 ? 31 : 13)} text-anchor="end" class="map-thin" data-qa="setup-none">
              no setup passes the ranked rule · Method §3
            </text>
          )}
        </svg>
      )}
      {!print && (
        <div class="map-zoom" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
          <button type="button" aria-label="Zoom in" title="Zoom in (wheel)" onClick={() => zoomBy(1.5)}>+</button>
          <button type="button" aria-label="Zoom out" title="Zoom out (wheel)" onClick={() => zoomBy(1 / 1.5)}>−</button>
          <button type="button" aria-label="Reset view" title="Whole map (double-click)" class={view.k > 1 ? '' : 'idle'} onClick={() => setView(IDENTITY_VIEW)}>⟲</button>
        </div>
      )}
    </div>
  );
}

// =====================================================================================================================
// Overlay layout (screen space)

interface Overlay {
  sites: { site: string; x: number; y: number; r: number; fs: number }[];
  labels: { name: string; text: string; x: number; y: number }[];
  markers: { id: string; num: number; x: number; y: number; colour: string }[];
  chips: (ChipReq & { x: number; y: number; w: number; h: number; lx: number; ly: number })[];
  collision?: { x: number; y: number; rx: number; ry: number };
  scale: { meters: number; px: number };
  ui: { scale: number; markerR: number; fsTitle: number; fsSub: number; fsLabel: number; padX: number; chipH: number };
}

interface ChipReq {
  id: string; kind: 'setup' | 'collision'; ax: number; ay: number; w: number; h: number; title: string; sub: string; colour: string;
  league?: string; leagueClear?: boolean;
  /** Track-record pill on the title line; `w` measured. */
  badge?: { status: 'held' | 'more' | 'less'; text: string; w: number };
}

/** Badge type size relative to the chip's second line. */
const BADGE_FS = 0.86;
/** The pill's inner layout in em of its type: side inset, glyph, gap to the text, and the tracking set in map.css. */
const BADGE = { pad: 0.55, glyph: 0.62, gap: 0.4, tracking: 0.02 };

/** Pill width with the same inset on both sides of its content. */
function badgeWidth(text: string, font: string, fs: number): number {
  return textWidth(text, font) + fs * (2 * BADGE.pad + BADGE.glyph + BADGE.gap + BADGE.tracking * text.length);
}

/** The track-record pill on a setup chip: glyph (✓ held, ▲▼ missed) and "held 20 Jul". */
function ChipBadge({ badge, x, y, ui }: { badge: NonNullable<ChipReq['badge']>; x: number; y: number; ui: Overlay['ui'] }) {
  const fs = ui.fsSub * BADGE_FS;
  const h = fs * 1.45;
  const g = fs * BADGE.glyph;
  const gx = fs * BADGE.pad;
  const cy = h / 2;
  const path = badge.status === 'held'
    ? `M${gx} ${cy} l${g * 0.36} ${g * 0.36} l${g * 0.64} ${-g * 0.72}`
    : badge.status === 'more'
      ? `M${gx + g / 2} ${cy - g * 0.45} L${gx + g} ${cy + g * 0.4} L${gx} ${cy + g * 0.4} Z`
      : `M${gx + g / 2} ${cy + g * 0.45} L${gx + g} ${cy - g * 0.4} L${gx} ${cy - g * 0.4} Z`;
  return (
    <g class={`chip-badge ${badge.status === 'held' ? 'held' : 'miss'}`} transform={`translate(${x} ${y - h * 0.78})`}>
      <rect width={badge.w} height={h} rx={4 * ui.scale} />
      <path d={path} class={badge.status === 'held' ? 'tick' : 'tri'} />
      <text x={gx + g + fs * BADGE.gap} y={h * 0.72} style={{ fontSize: `${fs}px` }}>{badge.text}</text>
    </g>
  );
}

function layoutOverlay(geo: MapGeometry, scene: Scene, p: Projection, w: number, h: number): Overlay {
  // one size factor for markers, chips and names: 1 at the mockup's 900 × 760 map, smaller on 1366 × 768, larger on 2560
  const ui = Math.min(1.3, Math.max(0.8, Math.min(w / 880, h / 700)));
  const compact = ui < 0.92;
  const fsTitle = 15 * ui;
  const fsSub = (compact ? 12.5 : 13) * ui;
  const fsLabel = Math.max(12, 14 * ui);
  const fontTitle = `600 ${fsTitle}px ${MAP.display}`;
  const fontSub = `400 ${fsSub}px ${MAP.display}`;
  const fontLabel = `500 ${fsLabel}px ${MAP.display}`;
  const markerR = Math.max(12, MARKER_R * ui);
  const chipH = CHIP_H * ui;
  const padX = 12 * ui;
  const siteR = Math.max(24, cmToPx(p, 600));
  const sites = geo.sites.map((s) => {
    const [x, y] = worldToScreen(p, s.x, s.y);
    return { site: s.site, x, y, r: siteR, fs: Math.min(70, Math.max(34, siteR * 1.15)) };
  });
  const markers = scene.layers.utility
    ? scene.setups.map((s) => {
        const [x, y] = worldToScreen(p, s.x, s.y);
        return { id: s.id, num: s.num, x, y, colour: s.colour };
      })
    : [];
  const obstacles: Box[] = markers.map((m) => ({ x: m.x - markerR - 2, y: m.y - markerR - 2, w: 2 * markerR + 4, h: 2 * markerR + 4 }));
  let collision: Overlay['collision'];
  const reqs: ChipReq[] = [];
  const fontBadge = `600 ${fsSub * BADGE_FS}px ${MAP.display}`;
  if (scene.collision && scene.layers.contacts) {
    const c = scene.collision;
    const [x, y] = worldToScreen(p, c.x, c.y);
    // u comes from world y and v from world x: the world y-radius is horizontal on screen
    collision = { x, y, rx: cmToPx(p, c.ry), ry: cmToPx(p, c.rx) };
    const cw = Math.max(textWidth(c.title, fontTitle), textWidth(c.sub, fontSub)) + 2 * padX + 2;
    const ax = x + collision.rx * Math.SQRT1_2;
    const ay = y - collision.ry * Math.SQRT1_2;
    reqs.push({ id: 'collision', kind: 'collision', ax, ay, w: cw, h: chipH, title: c.title, sub: c.sub, colour: MAP.c9 });
  }
  for (const s of scene.layers.utility ? scene.setups : []) {
    if (scene.chipIds && !scene.chipIds.includes(s.id)) continue;
    const m = markers.find((k) => k.id === s.id)!;
    const sub = compact ? s.subShort : s.sub;
    const subText = s.league ? `${sub} · ${s.league}` : sub;
    // small maps (the Brief's print map) carry the date only; the glyph (✓ held, ▲▼ missed) and the tooltip say the rest
    const badgeText = s.badge ? (w < 540 ? s.badge.short : s.badge.text) : '';
    const badge = s.badge ? { status: s.badge.status, text: badgeText, w: badgeWidth(badgeText, fontBadge, fsSub * BADGE_FS) } : undefined;
    const titleW = textWidth(s.title, fontTitle) + (badge ? badge.w + 10 * ui : 0);
    const cw = Math.max(titleW, textWidth(subText, fontSub)) + 2 * padX + 2;
    reqs.push({
      id: s.id, kind: 'setup', ax: m.x, ay: m.y, w: cw, h: chipH, title: s.title, sub, colour: s.colour,
      ...(s.league ? { league: s.league, leagueClear: !!s.leagueClear } : {}), ...(badge ? { badge } : {}),
    });
  }
  const panel: Box = { x: 6, y: 6, w: w - 12, h: h - 44 };
  const placed = placeChips(reqs, obstacles, panel, 24 * ui);
  const chips = placed.map((b, i) => ({ ...reqs[i]!, x: b.x, y: b.y, w: b.w, h: b.h, lx: b.lx, ly: b.ly }));
  // callout names: spawns first, then the rest; dropped where they would sit on markers, chips or site letters
  const taken: Box[] = [
    ...obstacles,
    ...chips.map((c) => ({ x: c.x, y: c.y, w: c.w, h: c.h })),
    ...sites.map((s) => ({ x: s.x - s.fs * 0.4, y: s.y - s.fs * 0.45, w: s.fs * 0.8, h: s.fs * 0.8 })),
  ];
  // each name may move one line down or up to clear a chip before it is dropped
  const lh = fsLabel * 1.15;
  const cands = geo.callouts
    .filter((c) => !/ Site$/.test(c.name))
    .sort((a, b) => Number(b.region === 'Atk' || b.region === 'Def') - Number(a.region === 'Atk' || a.region === 'Def'))
    .flatMap((c) => {
      const [x, y0] = worldToScreen(p, c.x, c.y);
      const text = calloutText(c.name);
      const tw = textWidth(text, fontLabel);
      return [0, lh, -lh].map((dy) => ({ name: c.name, text, x, y: y0 + dy, box: { x: x - tw / 2, y: y0 + dy - fsLabel * 0.85, w: tw, h: fsLabel * 1.1 } }));
    })
    .filter((l) => l.box.x > 4 && l.box.x + l.box.w < w - 4 && l.box.y > 4 && l.box.y + l.box.h < h - 34);
  const labels: typeof cands = [];
  const named = new Set<string>();
  for (const l of cands) {
    if (named.has(l.name)) continue;
    if (keepFree([l], [...taken, ...labels.map((k) => k.box)], 5).length) {
      labels.push(l);
      named.add(l.name);
    }
  }
  return { sites, labels, markers, chips, ...(collision ? { collision } : {}), scale: scaleBar(p, 110 * ui), ui: { scale: ui, markerR, fsTitle, fsSub, fsLabel, padX, chipH } };
}

// =====================================================================================================================
// Canvas. The floor (shadow, gradient, grid, rim, walls) depends only on map, size and view: it is drawn once into an
// offscreen bitmap and blitted. The data layers are drawn per frame without allocations: projection inlined
// (screen x depends on world y only, screen y on world x only), jitter from a table, one path per colour and layer,
// alpha through globalAlpha instead of new colour strings.

interface Proj {
  /** screen x of world y */
  X: (y: number) => number;
  /** screen y of world x */
  Y: (x: number) => number;
  /** px per cm */
  s: number;
}

function projOf(p: Projection): Proj {
  const K = p.fit.scale * p.view.k;
  const M = p.t.xMul;
  const XA = p.t.xAdd * K + p.fit.ox * p.view.k + p.view.tx;
  const YA = p.t.yAdd * K + p.fit.oy * p.view.k + p.view.ty;
  const MK = M * K;
  return { X: (y) => y * MK + XA, Y: (x) => YA - x * MK, s: Math.abs(MK) };
}

function tracePath(ctx: CanvasRenderingContext2D, geo: MapGeometry, q: Proj): void {
  ctx.beginPath();
  for (const ring of geo.outline) {
    for (let i = 0; i < ring.length; i++) {
      const pt = ring[i]!;
      const x = q.X(pt[1] ?? 0);
      const y = q.Y(pt[0] ?? 0);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
}

/** The static floor into its own bitmap (device pixels). */
export function renderFloor(geo: MapGeometry, p: Projection, w: number, h: number, dpr: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const q = projOf(p);
  const box = ringsUvBox(geo.transform, geo.outline);
  if (!box) return c;
  const k = p.fit.scale * p.view.k;
  const x0 = box.x0 * k + p.fit.ox * p.view.k + p.view.tx;
  const y0 = box.y0 * k + p.fit.oy * p.view.k + p.view.ty;
  const x1 = box.x1 * k + p.fit.ox * p.view.k + p.view.tx;
  const y1 = box.y1 * k + p.fit.oy * p.view.k + p.view.ty;

  // floor with a drop shadow
  tracePath(ctx, geo, q);
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, .55)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 6;
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  grad.addColorStop(0, MAP.floorA);
  grad.addColorStop(1, MAP.floorB);
  ctx.fillStyle = grad;
  ctx.fill('evenodd');
  ctx.restore();

  // inside the floor: a world-aligned dot grid (2 m) and 10 m lines, a soft rim light along the walls
  ctx.save();
  tracePath(ctx, geo, q);
  ctx.clip('evenodd');
  const m = q.s * 100;
  const step = m * (m * 2 >= 9 ? 2 : m * 4 >= 9 ? 4 : 8);
  const ox = q.X(0);
  const oy = q.Y(0);
  const sx0 = ox - Math.ceil((ox - x0) / step) * step;
  const sy0 = oy - Math.ceil((oy - y0) / step) * step;
  ctx.fillStyle = MAP.grain;
  for (let x = sx0; x <= x1; x += step) {
    for (let y = sy0; y <= y1; y += step) ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
  }
  const ten = m * 10;
  ctx.strokeStyle = MAP.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = ox - Math.ceil((ox - x0) / ten) * ten; x <= x1; x += ten) {
    ctx.moveTo(Math.round(x) + 0.5, y0);
    ctx.lineTo(Math.round(x) + 0.5, y1);
  }
  for (let y = oy - Math.ceil((oy - y0) / ten) * ten; y <= y1; y += ten) {
    ctx.moveTo(x0, Math.round(y) + 0.5);
    ctx.lineTo(x1, Math.round(y) + 0.5);
  }
  ctx.stroke();
  tracePath(ctx, geo, q);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(110, 160, 215, .07)';
  ctx.lineWidth = 16;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(110, 160, 215, .08)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.restore();

  // walls
  tracePath(ctx, geo, q);
  ctx.strokeStyle = MAP.rim;
  ctx.lineWidth = 1.7;
  ctx.lineJoin = 'round';
  ctx.stroke();
  return c;
}

const TAU = Math.PI * 2;
const jx = (i: number, salt: number) => JITTER[jitterIndex(i, salt)]!;
const jy = (i: number, salt: number) => JITTER[jitterIndex(i, salt) + 1]!;

/** Screen position of the i-th point of a jittered layer (same in drawing and hit testing). */
export function pointAt(p: Projection, x: number, y: number, i: number, salt: number): [number, number] {
  const q = projOf(p);
  return [q.X(y + jy(i, salt)), q.Y(x + jx(i, salt))];
}

/** Data layers over the floor; returns the number of points drawn (perf hook). */
export function drawData(ctx: CanvasRenderingContext2D, scene: Scene, p: Projection, activeKey: string): number {
  const q = projOf(p);
  const w = scene.window;
  const dotR = Math.max(1, Math.min(2.4, q.s * 60));
  let points = 0;
  if (scene.layers.utility) points += drawUtility(ctx, scene, q, dotR, activeKey);
  if (scene.round) points += drawRound(ctx, scene.round, q, activeKey);

  // their Operator: kill lines from the holder's spot to the victim, dimmed outside the window
  if (scene.layers.operator && scene.opKills.length) {
    ctx.strokeStyle = MAP.operator;
    ctx.lineWidth = 1.7;
    for (const pass of [false, true]) {
      ctx.globalAlpha = pass ? 0.8 : 0.38;
      ctx.beginPath();
      for (let i = 0; i < scene.opKills.length; i++) {
        const l = scene.opKills[i]!;
        if (inSceneWindow(l.t, w) !== pass) continue;
        ctx.moveTo(q.X(l.y0 + jy(i, 11)), q.Y(l.x0 + jx(i, 11)));
        ctx.lineTo(q.X(l.y1 + jx(i, 11)), q.Y(l.x1 + jy(i, 11)));
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = MAP.operator;
    ctx.strokeStyle = MAP.bg;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < scene.opKills.length; i++) {
      const l = scene.opKills[i]!;
      const x = q.X(l.y0 + jy(i, 11));
      const y = q.Y(l.x0 + jx(i, 11));
      const r = activeKey === `op:${l.id}` ? 4.8 : 3.4;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, TAU);
    }
    ctx.fill();
    ctx.stroke();
    points += scene.opKills.length;
  }

  // plants: diamonds in the attacking side's colour
  if (scene.layers.plants && scene.plants.length) {
    const r = 6.5;
    ctx.strokeStyle = scene.plantColour ?? MAP.plant;
    ctx.fillStyle = MAP.bg;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    for (let i = 0; i < scene.plants.length; i++) {
      const c = scene.plants[i]!;
      const x = q.X(c.y + jy(i, 13));
      const y = q.Y(c.x + jx(i, 13));
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
    }
    ctx.globalAlpha = 0.7;
    ctx.fill();
    ctx.globalAlpha = 0.95;
    ctx.stroke();
    ctx.globalAlpha = 1;
    points += scene.plants.length;
  }

  // our first contacts: blue dots with a dark ring; outside the clock window ghosted and drawn first
  if (scene.layers.contacts && scene.contacts.length) {
    const r = Math.max(4.2, Math.min(6.5, q.s * 85));
    for (const pass of [false, true]) {
      ctx.beginPath();
      for (let i = 0; i < scene.contacts.length; i++) {
        const c = scene.contacts[i]!;
        if (inSceneWindow(c.t, w) !== pass) continue;
        const x = q.X(c.y + jy(i, 17));
        const y = q.Y(c.x + jx(i, 17));
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, TAU);
      }
      ctx.globalAlpha = pass ? 1 : 0.3;
      ctx.fillStyle = scene.contactColour ?? MAP.c9;
      ctx.fill();
      ctx.globalAlpha = pass ? 1 : 0.5;
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = MAP.bg;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < scene.contacts.length; i++) {
      const c = scene.contacts[i]!;
      if (activeKey !== `contact:${c.id}`) continue;
      ctx.beginPath();
      ctx.arc(q.X(c.y + jy(i, 17)), q.Y(c.x + jx(i, 17)), r + 5, 0, TAU);
      ctx.strokeStyle = scene.contactColour ?? MAP.c9;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    points += scene.contacts.length;
  }
  return points;
}

// One pre-rendered radial glow per colour: a sprite per landing point instead of a gradient object per point.
const sprites = new Map<string, HTMLCanvasElement | null>();
function glowSprite(colour: string): HTMLCanvasElement | null {
  let s = sprites.get(colour);
  if (s !== undefined) return s;
  s = document.createElement('canvas');
  s.width = s.height = 64;
  const g2 = s.getContext('2d');
  if (g2) {
    const g = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, alpha(colour, 0.15));
    g.addColorStop(1, alpha(colour, 0));
    g2.fillStyle = g;
    g2.fillRect(0, 0, 64, 64);
  } else {
    s = null;
  }
  sprites.set(colour, s);
  return s;
}

function drawUtility(ctx: CanvasRenderingContext2D, scene: Scene, q: Proj, dotR: number, activeKey: string): number {
  // context: every other cast of the window, faint, at its landing (or cast) point; one path per colour run
  const casts = scene.casts;
  ctx.globalAlpha = 0.22;
  let i = 0;
  while (i < casts.length) {
    const colour = casts[i]!.colour;
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (; i < casts.length && casts[i]!.colour === colour; i++) {
      const c = casts[i]!;
      const x = q.X(c.ly ?? c.cy);
      const y = q.Y(c.lx ?? c.cx);
      ctx.moveTo(x + dotR * 0.8, y);
      ctx.arc(x, y, dotR * 0.8, 0, TAU);
    }
    ctx.fill();
  }
  let points = casts.length;
  let anyActive = false;
  for (const s of scene.setups) if (activeKey === `setup:${s.id}`) anyActive = true;
  for (const s of scene.setups) {
    const active = activeKey === `setup:${s.id}`;
    const dim = anyActive && !active ? 0.45 : 1;
    const thrown = s.method === 'calibrated' || s.method === 'borrowed';
    // halo (P80) for estimated landings
    if (s.halo) {
      const x = q.X(s.y);
      const y = q.Y(s.x);
      const r = q.s * s.halo.r;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, alpha(s.colour, 0.15));
      g.addColorStop(0.75, alpha(s.colour, 0.06));
      g.addColorStop(1, alpha(s.colour, 0.015));
      ctx.globalAlpha = dim;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.setLineDash(s.halo.dashed ? [3, 5] : []);
      ctx.strokeStyle = s.colour;
      ctx.globalAlpha = active ? 0.85 : 0.4 * dim;
      ctx.lineWidth = active ? 1.6 : 1.1;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // trajectories: thrown arcs, placed and wall lines (one path)
    ctx.strokeStyle = s.colour;
    ctx.lineWidth = s.method === 'wall' ? 2 : 1.2;
    ctx.globalAlpha = Math.min(0.6, (s.method === 'wall' ? 0.1 : 0.2) * (active ? 2.2 : 1) * dim);
    ctx.beginPath();
    for (let k = 0; k < s.casts.length; k++) {
      const c = s.casts[k]!;
      const ax = q.X(c.cy + jy(k, 7));
      const ay = q.Y(c.cx + jx(k, 7));
      const bx = q.X(c.ly + jx(k, 7));
      const by = q.Y(c.lx + jy(k, 7));
      ctx.moveTo(ax, ay);
      if (thrown) ctx.quadraticCurveTo((ax + bx) / 2 - (by - ay) * 0.12, (ay + by) / 2 + (bx - ax) * 0.12, bx, by);
      else ctx.lineTo(bx, by);
    }
    ctx.stroke();
    // density glow at the landing points (additive sprites)
    if (s.method !== 'wall') {
      const sprite = glowSprite(s.colour);
      if (sprite) {
        const gr = Math.max(5, q.s * 220);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = dim;
        for (let k = 0; k < s.casts.length; k++) {
          const c = s.casts[k]!;
          ctx.drawImage(sprite, q.X(c.ly + jy(k, 3)) - gr, q.Y(c.lx + jx(k, 3)) - gr, gr * 2, gr * 2);
        }
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    // cast spots, then landing points
    ctx.fillStyle = s.colour;
    ctx.globalAlpha = 0.5 * dim;
    ctx.beginPath();
    for (let k = 0; k < s.casts.length; k++) {
      const c = s.casts[k]!;
      const x = q.X(c.cy + jy(k, 7));
      const y = q.Y(c.cx + jx(k, 7));
      ctx.moveTo(x + dotR * 0.8, y);
      ctx.arc(x, y, dotR * 0.8, 0, TAU);
    }
    ctx.fill();
    if (s.method !== 'wall') {
      ctx.globalAlpha = 0.75 * dim;
      ctx.beginPath();
      for (let k = 0; k < s.casts.length; k++) {
        const c = s.casts[k]!;
        const x = q.X(c.ly + jx(k, 7));
        const y = q.Y(c.lx + jy(k, 7));
        ctx.moveTo(x + dotR, y);
        ctx.arc(x, y, dotR, 0, TAU);
      }
      ctx.fill();
    }
    if (s.wall) {
      const ax = q.X(s.wall.y0);
      const ay = q.Y(s.wall.x0);
      const bx = q.X(s.wall.y1);
      const by = q.Y(s.wall.x1);
      const g = ctx.createLinearGradient(ax, ay, bx, by);
      g.addColorStop(0, alpha(s.colour, 0.95));
      g.addColorStop(1, alpha(s.colour, 0.2));
      ctx.globalAlpha = dim;
      ctx.strokeStyle = g;
      ctx.lineWidth = active ? 4 : 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
    points += s.casts.length * 2;
  }
  ctx.globalAlpha = 1;
  return points;
}

// =====================================================================================================================
// The replayed round (src/client/replay/): only events at or before the replay time, the newest emphasised. Glyphs as
// on the Board: estimated landings with their P80 halo (dashed when borrowed or 1 Hz), walls as lines, placed points,
// map-targeted and self abilities as a ring at the cast spot only; kills as killer → victim lines with ✕ at the victim;
// first contacts as ● and the plant as ◆, in the team colours.

/** Seconds an event stays emphasised after it happens. */
const FRESH_S = 2.2;
/** Opacity of an event `age` seconds old: 1 when new, easing to `settle` over `span` seconds. */
const fade = (age: number, settle: number, span: number) => (age < 0 ? 0 : 1 - (1 - settle) * Math.min(1, age / span));

function cross(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.moveTo(x - r, y - r);
  ctx.lineTo(x + r, y + r);
  ctx.moveTo(x + r, y - r);
  ctx.lineTo(x - r, y + r);
}

function drawRound(ctx: CanvasRenderingContext2D, rd: SceneRound, q: Proj, activeKey: string): number {
  const t = rd.t;
  const focus = (id: string) => rd.focus === id || activeKey === `event:${id}`;
  let points = 0;
  ctx.lineCap = 'round';
  // halos of estimated landings first, under everything else
  for (const c of rd.casts) {
    const age = t - c.t;
    if (age < 0 || c.r80 === undefined || c.lx === undefined || c.ly === undefined) continue;
    const a = fade(age, 0.55, 6);
    const x = q.X(c.ly);
    const y = q.Y(c.lx);
    ctx.globalAlpha = a;
    ctx.fillStyle = alpha(c.colour, 0.09);
    ctx.beginPath();
    ctx.arc(x, y, q.s * c.r80, 0, TAU);
    ctx.fill();
    ctx.setLineDash(c.dashed ? [3, 5] : []);
    ctx.strokeStyle = c.colour;
    ctx.globalAlpha = a * 0.55;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const c of rd.casts) {
    const age = t - c.t;
    if (age < 0) continue;
    const a = fade(age, 0.55, 6);
    const ax = q.X(c.cy);
    const ay = q.Y(c.cx);
    let px = ax;
    let py = ay;
    ctx.strokeStyle = c.colour;
    ctx.fillStyle = c.colour;
    if (c.lx !== undefined && c.ly !== undefined) {
      const bx = q.X(c.ly);
      const by = q.Y(c.lx);
      px = bx;
      py = by;
      if (c.method === 'wall') {
        const g = ctx.createLinearGradient(ax, ay, bx, by);
        g.addColorStop(0, alpha(c.colour, 0.95));
        g.addColorStop(1, alpha(c.colour, 0.25));
        ctx.globalAlpha = a;
        ctx.strokeStyle = g;
        ctx.lineWidth = focus(c.id) ? 4.5 : 3.2;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.strokeStyle = c.colour;
      } else {
        ctx.globalAlpha = a * 0.7;
        ctx.lineWidth = 1.3;
        ctx.setLineDash(c.method === 'placed' ? [] : [4, 3]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        if (c.method === 'placed') ctx.lineTo(bx, by);
        else ctx.quadraticCurveTo((ax + bx) / 2 - (by - ay) * 0.12, (ay + by) / 2 + (bx - ax) * 0.12, bx, by);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(bx, by, focus(c.id) ? 5 : 3.6, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = a * 0.75;
      ctx.beginPath();
      ctx.arc(ax, ay, 2.4, 0, TAU);
      ctx.fill();
    } else {
      // cast spot only (map-targeted, self, travelling, or thrown without a calibration): a ring, never a fake point
      ctx.globalAlpha = a;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(ax, ay, focus(c.id) ? 6 : 4.4, 0, TAU);
      ctx.stroke();
    }
    if (age < FRESH_S) {
      const k = age / FRESH_S;
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 5 + k * 12, 0, TAU);
      ctx.stroke();
    }
    points++;
  }
  // kills: killer → victim lines with the killer's spot, the crosses come last (on top)
  ctx.lineWidth = 1.6;
  for (const k of rd.kills) {
    const age = t - k.t;
    if (age < 0 || k.kx === undefined || k.ky === undefined || k.vx === undefined || k.vy === undefined) continue;
    const a = fade(age, 0.3, 8);
    ctx.globalAlpha = a * (focus(k.id) ? 1 : 0.85);
    ctx.strokeStyle = k.colour;
    ctx.lineWidth = focus(k.id) ? 2.4 : 1.6;
    ctx.beginPath();
    ctx.moveTo(q.X(k.ky), q.Y(k.kx));
    ctx.lineTo(q.X(k.vy), q.Y(k.vx));
    ctx.stroke();
    ctx.globalAlpha = a * 0.9;
    ctx.fillStyle = k.colour;
    ctx.beginPath();
    ctx.arc(q.X(k.ky), q.Y(k.kx), 2.6, 0, TAU);
    ctx.fill();
  }
  // first contacts (●) and the plant (◆)
  for (const c of rd.contacts) {
    if (t < c.t) continue;
    const x = q.X(c.y);
    const y = q.Y(c.x);
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.colour;
    ctx.strokeStyle = MAP.bg;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(x, y, 6.2, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = c.colour;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(x, y, 9.5, 0, TAU);
    ctx.stroke();
    points++;
  }
  if (rd.plant && t >= rd.plant.t) {
    const x = q.X(rd.plant.y);
    const y = q.Y(rd.plant.x);
    const r = 8.5;
    ctx.globalAlpha = 1;
    ctx.fillStyle = MAP.bg;
    ctx.strokeStyle = rd.plant.colour;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    points++;
  }
  for (const k of rd.kills) {
    const age = t - k.t;
    if (age < 0 || k.vx === undefined || k.vy === undefined) continue;
    const x = q.X(k.vy);
    const y = q.Y(k.vx);
    const r = k.first ? 6.5 : 5;
    ctx.globalAlpha = 1;
    ctx.beginPath();
    cross(ctx, x, y, r);
    ctx.strokeStyle = MAP.bg;
    ctx.lineWidth = 5.2;
    ctx.stroke();
    ctx.strokeStyle = k.colour;
    ctx.lineWidth = k.first ? 2.8 : 2.3;
    ctx.stroke();
    if (age < FRESH_S || focus(k.id)) {
      const f = focus(k.id) ? 0 : age / FRESH_S;
      ctx.globalAlpha = (1 - f) * 0.85;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y, 9 + f * 12, 0, TAU);
      ctx.stroke();
    }
    points++;
  }
  // the focused contact, plant or cast gets a ring
  const ring = (x: number, y: number, colour: string, r: number) => {
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
  };
  for (const c of rd.contacts) if (t >= c.t && focus(c.id)) ring(q.X(c.y), q.Y(c.x), c.colour, 13);
  if (rd.plant && t >= rd.plant.t && focus(rd.plant.id)) ring(q.X(rd.plant.y), q.Y(rd.plant.x), rd.plant.colour, 14);
  for (const c of rd.casts) if (t >= c.t && focus(c.id)) ring(q.X(c.ly ?? c.cy), q.Y(c.lx ?? c.cx), c.colour, 10);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'butt';
  return points;
}
