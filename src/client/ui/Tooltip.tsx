// One tooltip layer for the whole app. HTML elements wrap themselves in <Tip>; canvas and SVG code (the map) calls
// tooltip.show(x, y, content) / tooltip.hide() from pointer handlers (one signal write: well inside 16 ms).
import { signal } from '@preact/signals';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

interface TipState {
  x: number;
  y: number;
  content: ComponentChildren;
  /** Keep clear of this rectangle (the hovered element), prefer above it. */
  anchor?: DOMRect;
}

const state = signal<TipState | null>(null);

export const tooltip = {
  /** Show at client coordinates (pointer position), offset so it never covers the pointer. */
  show(x: number, y: number, content: ComponentChildren): void {
    state.value = { x, y, content };
  },
  /** Show next to an element. */
  showAt(el: Element, content: ComponentChildren): void {
    const r = el.getBoundingClientRect();
    state.value = { x: r.left + r.width / 2, y: r.top, content, anchor: r };
  },
  hide(): void {
    if (state.value) state.value = null;
  },
  get visible(): boolean {
    return state.value !== null;
  },
};

/** Mounted once by App. */
export function TooltipLayer() {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const s = state.value;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!s || !el) { setPos(null); return; }
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 12;
    let left: number;
    let top: number;
    if (s.anchor) {
      left = s.anchor.left + s.anchor.width / 2 - w / 2;
      top = s.anchor.top - h - 8;
      if (top < 8) top = s.anchor.bottom + 8;
    } else {
      left = s.x + gap;
      top = s.y + gap;
      if (left + w > vw - 8) left = s.x - gap - w;
      if (top + h > vh - 8) top = s.y - gap - h;
    }
    setPos({ left: Math.max(8, Math.min(vw - w - 8, left)), top: Math.max(8, Math.min(vh - h - 8, top)) });
  }, [s]);
  if (!s) return null;
  return (
    <div
      ref={ref}
      class="tooltip"
      role="tooltip"
      style={pos ? { left: `${pos.left}px`, top: `${pos.top}px` } : { left: '-9999px', top: '0' }}
    >
      {s.content}
    </div>
  );
}

/** Hover / focus tooltip for an HTML element. The child should be focusable when the tip carries information. */
export function Tip({ content, children }: { content: ComponentChildren; children: ComponentChildren }) {
  const ref = useRef<HTMLSpanElement>(null);
  const show = () => {
    const el = ref.current?.firstElementChild ?? ref.current;
    if (el) tooltip.showAt(el, content);
  };
  return (
    <span ref={ref} class="tip-anchor" onMouseEnter={show} onMouseLeave={tooltip.hide} onFocusIn={show} onFocusOut={tooltip.hide}>
      {children}
    </span>
  );
}

/** Standard tooltip body: a bold first line, then muted detail lines. */
export function TipBody({ title, lines }: { title: ComponentChildren; lines?: ComponentChildren[] }) {
  return (
    <div class="tip-body">
      <div class="tip-title">{title}</div>
      {lines?.map((l, i) => <div key={i} class="muted">{l}</div>)}
    </div>
  );
}
