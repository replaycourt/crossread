// First-visit help: "How to read this board", a side sheet docked over the Board's scope rail (the least important
// region while reading), five numbered points with matching numbered badges on their targets (map, The Read,
// collision clock, calls, receipts), and the featured matchups one click away. Not modal: the board stays usable.
// Opens by itself once (first Board visit, never in print mode or in automated headless runs); remembered in
// localStorage; "?" in the top bar (or the ? key) reopens it; Esc closes it (App's key handler) and returns focus to "?".
import { signal } from '@preact/signals';
import { Fragment } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { DEFAULT_WINDOW } from './route.ts';
import { index } from './data.ts';
import { featuredItems, isCurrent, type FeaturedItem } from './featured.ts';
import { boardView } from './route.ts';
import { go, linkTo, printMode, route, scope, screen } from './store.ts';
import { Glyph } from '../ui/index.ts';
import '../styles/help.css';

export const helpOpen = signal(false);

const SEEN_KEY = 'crossread.help.v1';
/** The first Board visit of this page load has been checked (auto-open happens at most once per load). */
let autoChecked = false;

function seen(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return true; // storage blocked: never nag
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    /* storage blocked */
  }
}

/** QA and screenshot runs drive a headless browser (navigator.webdriver stays false over plain CDP): no auto-open. */
function automated(): boolean {
  return navigator.webdriver === true || /\bHeadless/i.test(navigator.userAgent);
}

/** Open the help (from "?" or the ? key); on another tab, go to the Board first. */
export function openHelp(): void {
  // the numbered points sit on the full board
  if (screen.value !== 'board' || boardView(route.value.params) !== 'full') go('board', {}, { view: 'full' });
  helpOpen.value = true;
}

/** Close the help, remember it, and give focus back to the "?" button. */
export function closeHelp(returnFocus = true): void {
  if (!helpOpen.value) return;
  helpOpen.value = false;
  markSeen();
  if (returnFocus) queueMicrotask(() => document.querySelector<HTMLElement>('[data-qa="help-button"]')?.focus());
}

export function toggleHelp(): void {
  if (helpOpen.value) closeHelp();
  else openHelp();
}

/** Apply a featured matchup with the default filters (current five, all buys, all patches, buy phase–0:15). */
export function applyFeatured(item: FeaturedItem): void {
  go(screen.value, { home: item.home, opp: item.opp, map: item.map, side: item.side, era: 'current', buy: 'all', patch: 'all', t: { ...DEFAULT_WINDOW } }, { pin: null, target: null, player: null });
}

interface Point {
  n: number;
  target: string;
  /** Where the badge sits on the target: its top-right corner inside, or just above-left of a small target. */
  anchor: 'inside' | 'marker';
  title: string;
  text: string;
}

const POINTS: readonly Point[] = [
  {
    n: 1, target: '[data-qa="map"]', anchor: 'inside', title: 'The map',
    text: 'Their utility setups, numbered, with n/N rounds; halos show the landing-estimate error. Blue dots: your first contacts. Drag the round clock below, or press Space to play it.',
  },
  {
    n: 2, target: '[data-qa="the-read"]', anchor: 'inside', title: 'The read',
    text: 'Their strongest pattern, then three numbers with n/N and a 95 % interval. League = other teams on this map and side; featured matchups also show how the frozen forecasts held.',
  },
  {
    n: 3, target: '[data-qa="collision-clock"]', anchor: 'inside', title: 'Collision clock',
    text: 'Per site: your first contact (●) against their opening kills (✕) on one clock, with counts and medians.',
  },
  {
    n: 4, target: '[data-qa="calls"]', anchor: 'inside', title: 'Three calls',
    text: 'A pattern of theirs joined with your own numbers; both counts top right. “Lead, not proof”: the intervals overlap.',
  },
  {
    n: 5, target: '[data-qa="setup-marker"]', anchor: 'marker', title: 'Receipts',
    text: 'Click a marker, a dot or the collision box: a drawer lists every round behind it, with the time to find it in your VOD.',
  },
];

interface Box { left: number; top: number; width: number; height: number }
interface Layout {
  sheet: { left: number; top: number; width: number; height: number };
  badges: { n: number; x: number; y: number }[];
  rings: Map<number, Box & { round: boolean }>;
}

/** Is a client point inside the viewport and inside every clipping ancestor of `el` (scrolled-away panels)? */
function visibleAt(el: Element, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false;
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p);
    if (o.overflowX === 'visible' && o.overflowY === 'visible') continue;
    const r = p.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
  }
  return true;
}

const px = (v: string) => Number.parseFloat(v) || 0;

function measure(): Layout | null {
  const main = document.getElementById('main');
  if (!main) return null;
  const m = main.getBoundingClientRect();
  const cs = getComputedStyle(main);
  const left = m.left + px(cs.paddingLeft);
  const top = m.top + px(cs.paddingTop);
  const rail = document.querySelector('.b-rail')?.getBoundingClientRect();
  const title = document.querySelector('.b-maptitle')?.getBoundingClientRect();
  // as wide as the rail plus a little, never over the map's title
  let width = (rail?.width ?? 300) + 24;
  if (title) width = Math.min(width, title.left - 6 - left);
  width = Math.max(252, Math.min(380, width));
  const height = Math.max(240, m.bottom - 12 - top);
  const badges: Layout['badges'] = [];
  const rings: Layout['rings'] = new Map();
  for (const p of POINTS) {
    const el = document.querySelector(p.target);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const at = p.anchor === 'marker' ? { x: r.left - 9, y: r.top - 9 } : { x: r.right - 22, y: r.top + 22 };
    if (!visibleAt(el, at.x, at.y)) continue;
    badges.push({ n: p.n, ...at });
    const pad = p.anchor === 'marker' ? 6 : 3;
    rings.set(p.n, { left: r.left - pad, top: r.top - pad, width: r.width + 2 * pad, height: r.height + 2 * pad, round: p.anchor === 'marker' });
  }
  return { sheet: { left, top, width, height }, badges, rings };
}

function same(a: Layout | null, b: Layout | null): boolean {
  return JSON.stringify(a && { ...a, rings: [...a.rings] }) === JSON.stringify(b && { ...b, rings: [...b.rings] });
}

/** Mounted once by App (outside <main>): the sheet, the badges and the highlight ring. */
export function Help() {
  const open = helpOpen.value;
  const cur = screen.value;
  const print = printMode.value;
  const view = boardView(route.value.params);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const sheet = useRef<HTMLElement>(null);

  // the first visit to the full Board (the short view explains itself) opens it once, unless printing, automated or already seen; leaving the Board or its full
  // view closes it (it only explains that), which counts as seen
  useEffect(() => {
    if (cur === 'board' && !print && !autoChecked && view === 'full') {
      autoChecked = true;
      if (!seen() && !automated()) helpOpen.value = true;
    }
    if ((cur !== 'board' || view !== 'full') && helpOpen.peek()) closeHelp(false);
  }, [cur, print, view]);

  // focus moves into the sheet once it is on screen
  const shown = open && layout !== null;
  useEffect(() => {
    if (!open) setActive(null);
    if (shown) sheet.current?.querySelector<HTMLElement>('.help-close')?.focus();
  }, [shown]);

  // badges follow their targets: on resize, on any scroll, and while data and the map settle
  useLayoutEffect(() => {
    if (!open || cur !== 'board') {
      setLayout(null);
      return;
    }
    let last: Layout | null = null;
    const update = () => {
      const next = measure();
      if (!same(last, next)) {
        last = next;
        setLayout(next);
      }
    };
    update();
    const timer = setInterval(update, 400);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, cur]);

  if (!open || cur !== 'board' || print || !layout) return null;
  const idx = index.value;
  const items = idx.state === 'ready' ? featuredItems(idx.data) : [];
  const s = scope.value;
  const ring = active !== null ? layout.rings.get(active) : undefined;
  const reveal = (p: Point) => document.querySelector(p.target)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

  return (
    <>
      <aside
        ref={sheet}
        class="help-sheet"
        role="dialog"
        aria-modal="false"
        aria-labelledby="help-title"
        data-qa="help"
        style={{ left: `${layout.sheet.left}px`, top: `${layout.sheet.top}px`, width: `${layout.sheet.width}px`, height: `${layout.sheet.height}px` }}
      >
        <header class="help-head">
          <div>
            <div class="cap">Board guide · five points</div>
            <h2 id="help-title" class="help-title">How to read this board</h2>
          </div>
          <button type="button" class="icon-btn help-close" onClick={() => closeHelp()} aria-label="Close help (Esc)" title="Close (Esc)">
            <Glyph kind="close" size={16} />
          </button>
        </header>
        <div class="help-body">
          <ol class="help-points">
            {POINTS.map((p) => (
              <li
                key={p.n}
                class={['help-point', active === p.n ? 'on' : ''].filter(Boolean).join(' ')}
                tabIndex={0}
                onMouseEnter={() => setActive(p.n)}
                onMouseLeave={() => setActive((a) => (a === p.n ? null : a))}
                onFocus={() => { setActive(p.n); reveal(p); }}
                onBlur={() => setActive((a) => (a === p.n ? null : a))}
                onClick={() => reveal(p)}
              >
                <span class="help-n" aria-hidden="true">{p.n}</span>
                <div>
                  <h3 class="help-h">{p.title}</h3>
                  <p class="help-p">{p.text}</p>
                </div>
              </li>
            ))}
          </ol>
          {items.length > 0 && (
            <section class="help-featured" aria-labelledby="help-featured-title" data-qa="help-featured">
              <div class="cap" id="help-featured-title">Start with a featured matchup</div>
              <ul>
                {items.map((it) => {
                  const on = isCurrent(it, s);
                  return (
                    <li key={it.id}>
                      <button type="button" class={['help-fx', on ? 'on' : ''].filter(Boolean).join(' ')} aria-current={on ? 'true' : undefined}
                        onClick={() => { applyFeatured(it); closeHelp(); }} title={`${it.homeName} × ${it.oppName} on ${it.mapLabel}: ${it.hook}`}>
                        <span class="help-fx-t"><span class="help-fx-home">{it.homeName} ×</span> <b>{it.oppName}</b> <span class="help-fx-map">{it.mapLabel}</span></span>
                        <span class="help-fx-hook">
                          {on && <><span class="help-fx-now">In view</span>{' · '}</>}
                          {it.hook.split(' · ').map((part, i) => <Fragment key={i}>{i ? ' · ' : ''}<span class="help-seg">{part}</span></Fragment>)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
        <footer class="help-foot">
          <button type="button" class="btn primary" onClick={() => closeHelp()}>Got it</button>
          <span class="note">Reopen with <kbd>?</kbd> · definitions: <a href={linkTo('method')}>Method</a></span>
        </footer>
      </aside>
      <div class="help-layer" aria-hidden="true">
        {ring && <div class={['help-ring', ring.round ? 'round' : ''].filter(Boolean).join(' ')} style={{ left: `${ring.left}px`, top: `${ring.top}px`, width: `${ring.width}px`, height: `${ring.height}px` }} />}
        {layout.badges.map((b) => (
          <div key={b.n} class={['help-badge', active === b.n ? 'on' : ''].filter(Boolean).join(' ')} style={{ left: `${b.x}px`, top: `${b.y}px` }}>{b.n}</div>
        ))}
      </div>
    </>
  );
}

