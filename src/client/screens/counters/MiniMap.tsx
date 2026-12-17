// Counter-card mini-map (SPEC §2.3): the data-drawn outline (no game art), site letters, a few callouts and the
// card's events. SVG, true to scale, in-game minimap orientation through B's transform (src/client/map/transform.ts),
// so it matches the Board. Interim until B's mini-map API exists (proposals/C.md C-7).
import { useMemo } from 'preact/hooks';
import type { MapGeometry } from '../../../shared/contract/index.ts';
import type { MiniSpec } from '../../../shared/calls/counters.ts';
import { ringsUvBox, worldToUv, type Rect } from '../../map/transform.ts';

const TONE: Record<'c9' | 'opp' | 'op', string> = { c9: '#3987e5', opp: '#e8743f', op: '#e3a23c' };
const S = 1000; // uv → drawing units

interface Props {
  geo: MapGeometry;
  spec: MiniSpec;
  label: string;
  /** Callout names to label; default = the callouts of the focus region, or the sites. */
  labels?: readonly string[];
}

function pad(r: Rect, m: number): Rect {
  return { x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m };
}

export function MiniMap({ geo, spec, label, labels }: Props) {
  const t = geo.transform;
  const uv = (x: number, y: number): [number, number] => {
    const [u, v] = worldToUv(t, x, y);
    return [u * S, v * S];
  };
  const { path, box } = useMemo(() => {
    const d = geo.outline.map((ring) => ring.map((p, i) => {
      const [u, v] = worldToUv(t, p[0] ?? 0, p[1] ?? 0);
      return `${i ? 'L' : 'M'}${(u * S).toFixed(1)} ${(v * S).toFixed(1)}`;
    }).join('') + 'Z').join('');
    const whole = ringsUvBox(t, geo.outline) ?? { x0: 0, y0: 0, x1: 1, y1: 1 };
    return { path: d, box: { x0: whole.x0 * S, y0: whole.y0 * S, x1: whole.x1 * S, y1: whole.y1 * S } };
  }, [geo]);

  // Frame: the focus region's callouts and the card's events, padded; else the whole map.
  let frame: Rect = pad(box, 14);
  if (spec.focus) {
    const pts: [number, number][] = geo.callouts.filter((c) => c.region === spec.focus).map((c) => uv(c.x, c.y));
    for (const l of spec.lines) pts.push(uv(l.x0, l.y0), uv(l.x1, l.y1));
    if (pts.length) {
      const xs = pts.map((p) => p[0]).sort((a, b) => a - b);
      const ys = pts.map((p) => p[1]).sort((a, b) => a - b);
      const q = (arr: number[], f: number) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(f * (arr.length - 1))))]!;
      frame = pad({ x0: q(xs, 0.04), y0: q(ys, 0.04), x1: q(xs, 0.96), y1: q(ys, 0.96) }, 40);
    }
  }
  // Keep the panel's aspect (≈ 1.87 : 1) so the map is not letter-boxed into a sliver.
  const aspect = 1.87;
  let w = frame.x1 - frame.x0;
  let h = frame.y1 - frame.y0;
  if (w / h < aspect) {
    const nw = h * aspect;
    frame = { ...frame, x0: frame.x0 - (nw - w) / 2, x1: frame.x1 + (nw - w) / 2 };
    w = nw;
  } else {
    const nh = w / aspect;
    frame = { ...frame, y0: frame.y0 - (nh - h) / 2, y1: frame.y1 + (nh - h) / 2 };
    h = nh;
  }
  const unit = w / 560; // ≈ one screen px at the 1920 layout
  const show = labels ?? (spec.focus
    ? geo.callouts.filter((c) => c.region === spec.focus).map((c) => c.name)
    : []);
  const inFrame = (x: number, y: number) => x > frame.x0 && x < frame.x1 && y > frame.y0 && y < frame.y1;
  const id = `mm-${label.replace(/[^a-z0-9]/gi, '').slice(0, 24)}`;
  return (
    <svg class="mini" viewBox={`${frame.x0} ${frame.y0} ${w} ${h}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label={label}>
      <title>{label}</title>
      <defs>
        <linearGradient id={`${id}-floor`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#18263a" />
          <stop offset="1" stop-color="#101a26" />
        </linearGradient>
        <pattern id={`${id}-grain`} width={12 * unit} height={12 * unit} patternUnits="userSpaceOnUse">
          <circle cx={2 * unit} cy={2 * unit} r={0.9 * unit} fill="rgba(150,190,230,.08)" />
        </pattern>
      </defs>
      <path d={path} fill={`url(#${id}-floor)`} fill-rule="evenodd" />
      <path d={path} fill={`url(#${id}-grain)`} fill-rule="evenodd" />
      <path d={path} fill="none" stroke="#46627f" stroke-width={2 * unit} stroke-linejoin="round" />
      {geo.sites.map((s) => {
        const [x, y] = uv(s.x, s.y);
        return (
          <text key={s.site} x={x} y={y + 15 * unit} text-anchor="middle" class="mini-site" font-size={44 * unit} aria-hidden="true">{s.site}</text>
        );
      })}
      {spec.lines.map((l, i) => {
        const [x0, y0] = uv(l.x0, l.y0);
        const [x1, y1] = uv(l.x1, l.y1);
        return <line key={`l${i}`} x1={x0} y1={y0} x2={x1} y2={y1} stroke={TONE[l.tone]} stroke-opacity=".55" stroke-width={2 * unit} />;
      })}
      {spec.points.map((p, i) => {
        const [x, y] = uv(p.x, p.y);
        const c = TONE[p.tone];
        if (p.kind === 'kill') {
          const r = 3.6 * unit;
          return <path key={`p${i}`} d={`M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`} stroke="#d4dde7" stroke-width={1.6 * unit} />;
        }
        if (p.kind === 'plant') {
          const r = 8 * unit;
          return <path key={`p${i}`} d={`M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`} fill={c} fill-opacity=".85" stroke="#0d131b" stroke-width={2 * unit} />;
        }
        return <circle key={`p${i}`} cx={x} cy={y} r={(p.tone === 'op' ? 5.5 : 4.5) * unit} fill={c} stroke="#0d131b" stroke-width={1.5 * unit} />;
      })}
      {geo.callouts.filter((c) => show.includes(c.name)).map((c) => {
        const [x, y] = uv(c.x, c.y);
        if (!inFrame(x, y)) return null;
        return <text key={c.name} x={x} y={y} text-anchor="middle" class="mini-label" font-size={14 * unit} stroke-width={4 * unit}>{c.name.replace(' Side Spawn', ' spawn')}</text>;
      })}
    </svg>
  );
}
