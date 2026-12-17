// Round clock (SPEC §2.2): histogram of their casts in 5 s bins from the buy phase to 1:40+, a draggable window that
// filters the map, and a play button that sweeps the window at 4× speed. Our first contacts sit under the bars as
// blue ticks, so the timing story (their utility first, our contact after) reads on one axis.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import '../styles/map.css';

export const CLOCK_FROM = -30;
export const CLOCK_TO = 100;
const BIN = 5;
const PLAY_SPEED = 4; // round seconds per real second

export interface RoundClockProps {
  /** Bin counts, (CLOCK_TO − CLOCK_FROM) / 5 + 1 bins; the last one is "1:40+". */
  bins: number[];
  /** Our first-contact times (s). */
  ticks: number[];
  window: [number, number];
  onWindow: (w: [number, number], final: boolean) => void;
  playing: boolean;
  onPlaying: (playing: boolean) => void;
  caption: string;
  barColour: string;
  tickColour: string;
}

const LABELS: [number, string][] = [[CLOCK_FROM, 'buy phase'], [0, '0:00'], [15, '0:15'], [30, '0:30'], [45, '0:45'], [60, '1:00'], [75, '1:15'], [CLOCK_TO, '1:40+']];

export function fmtWindow(w: readonly [number, number]): string {
  const f = (t: number) => (t <= CLOCK_FROM ? 'buy phase' : t >= CLOCK_TO ? '1:40+' : t < 0 ? `buy ${t}s` : `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`);
  return `${f(w[0])}–${f(w[1])}`;
}

export function RoundClock(props: RoundClockProps) {
  const { bins, ticks, window: win, onWindow, playing, onPlaying, caption, barColour, tickColour } = props;
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const drag = useRef<{ mode: 'move' | 'lo' | 'hi'; x: number; w: [number, number] } | null>(null);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // playback: sweep the window (keeping its width) from the buy phase to 1:40+
  const winRef = useRef(win);
  winRef.current = win;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let raf = 0;
    const span = Math.max(BIN, winRef.current[1] - winRef.current[0]);
    if (winRef.current[1] >= CLOCK_TO + BIN) onWindow([CLOCK_FROM, CLOCK_FROM + span], false);
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const [a] = winRef.current;
      const na = a + dt * PLAY_SPEED;
      if (na + span >= CLOCK_TO + BIN) {
        onWindow([CLOCK_TO + BIN - span, CLOCK_TO + BIN], true);
        onPlaying(false);
        return;
      }
      onWindow([na, na + span], false);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const H = 64;
  const n = bins.length;
  const bw = width / n;
  const max = Math.max(1, ...bins);
  const x = (t: number) => ((Math.min(CLOCK_TO + BIN, Math.max(CLOCK_FROM, t)) - CLOCK_FROM) / BIN) * bw;
  const tOf = (px: number) => CLOCK_FROM + (px / bw) * BIN;
  const snap = (t: number) => Math.round(t / BIN) * BIN;
  const clampW = (a: number, b: number): [number, number] => {
    const span = b - a;
    if (a < CLOCK_FROM) return [CLOCK_FROM, CLOCK_FROM + span];
    if (b > CLOCK_TO + BIN) return [CLOCK_TO + BIN - span, CLOCK_TO + BIN];
    return [a, b];
  };

  const onDown = (ev: PointerEvent) => {
    const r = (ev.currentTarget as SVGElement).getBoundingClientRect();
    const px = ev.clientX - r.left;
    const x0 = x(win[0]);
    const x1 = x(win[1]);
    const mode = Math.abs(px - x1) < 9 ? 'hi' : Math.abs(px - x0) < 9 ? 'lo' : px > x0 && px < x1 ? 'move' : undefined;
    onPlaying(false);
    if (!mode) {
      // click outside the window: centre a window of the same width there
      const span = win[1] - win[0];
      const c = snap(tOf(px) - span / 2);
      onWindow(clampW(c, c + span), true);
      return;
    }
    drag.current = { mode, x: px, w: win };
    (ev.currentTarget as Element).setPointerCapture(ev.pointerId);
  };
  const onMove = (ev: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const r = (ev.currentTarget as SVGElement).getBoundingClientRect();
    const dt = ((ev.clientX - r.left - d.x) / bw) * BIN;
    if (d.mode === 'move') {
      const a = snap(d.w[0] + dt);
      onWindow(clampW(a, a + (d.w[1] - d.w[0])), false);
    } else if (d.mode === 'lo') {
      onWindow([Math.min(d.w[1] - BIN, Math.max(CLOCK_FROM, snap(d.w[0] + dt))), d.w[1]], false);
    } else {
      onWindow([d.w[0], Math.max(d.w[0] + BIN, Math.min(CLOCK_TO + BIN, snap(d.w[1] + dt)))], false);
    }
  };
  const onUp = () => {
    if (drag.current) onWindow(win, true);
    drag.current = null;
  };

  const x0 = x(win[0]);
  const x1 = x(win[1]);
  const inWin = (i: number) => {
    const a = CLOCK_FROM + i * BIN;
    return a + BIN > win[0] + 0.01 && a < win[1] - 0.01;
  };

  return (
    <div class="clock">
      <div class="clock-head">
        <button type="button" class="clock-play" data-qa="round-clock-play" aria-label={playing ? 'Pause the round clock' : 'Play the round clock'} aria-pressed={playing} onClick={() => onPlaying(!playing)}>
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
            <circle cx="13" cy="13" r="12" />
            {playing ? <path d="M9.5 8h2.6v10H9.5zM13.9 8h2.6v10h-2.6z" /> : <path d="M10 8 L18 13 L10 18Z" />}
          </svg>
        </button>
        <span class="cap">Round clock</span>
        <span class="clock-caption">{caption}</span>
      </div>
      <div ref={wrap} class="clock-body">
        <svg
          width={width}
          height={H + 34}
          class="clock-svg"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          role="slider"
          aria-label="Round clock window"
          aria-valuetext={fmtWindow(win)}
          aria-valuemin={CLOCK_FROM}
          aria-valuemax={CLOCK_TO}
          aria-valuenow={win[0]}
          tabIndex={0}
        >
          <rect x={x0} y="0" width={Math.max(0, x1 - x0)} height={H - 6} rx="6" class="clock-win" />
          {bins.map((v, i) => {
            const h = v ? Math.max(2, (v / max) * (H - 12)) : 0;
            const on = inWin(i);
            return <rect key={i} x={i * bw + 2} y={H - 6 - h} width={Math.max(1, bw - 4)} height={h} rx="3" class={on ? 'bar on' : 'bar'} style={on ? { fill: barColour } : undefined} />;
          })}
          <line x1={x(0)} y1="0" x2={x(0)} y2={H + 4} class="clock-barrier" />
          {ticks.map((t, i) => (
            <circle key={i} cx={x(t)} cy={H + 1 + (i % 3) * 2.2} r="1.9" fill={tickColour} class={t >= win[0] && t < win[1] ? 'tick on' : 'tick'} />
          ))}
          {LABELS.map(([t, s]) => (
            <text key={s} x={t === CLOCK_FROM ? 2 : t === CLOCK_TO ? x(t) + bw - 2 : x(t)} y={H + 24} class="clock-label" text-anchor={t === CLOCK_FROM ? 'start' : t === CLOCK_TO ? 'end' : 'middle'}>{s}</text>
          ))}
          <rect x={x1 - 2} y="-2" width="4" height={H - 2} rx="2" class="clock-handle" />
          <rect x={x0 - 1.5} y="6" width="3" height={H - 18} rx="1.5" class="clock-handle lo" />
        </svg>
      </div>
    </div>
  );
}
