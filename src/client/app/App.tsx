// Global frame (SPEC §2): top bar, the active screen, the one-line disclosure footer (§8.4), picker, tooltip layer.
// Keyboard: 1–4 tabs, ←/→ move the round-clock window, Space plays it (Board), ? opens the help, Esc closes the top-most
// drawer (the round replay too: it handles its own Space and ←/→ while open), else the help sheet.
import { effect } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { HatchDefs, TooltipLayer, closeTopDrawer, drawerOpen, tooltip } from '../ui/index.ts';
import { index } from './data.ts';
import { DISCLOSURE } from './disclosure.ts';
import { Help, closeHelp, helpOpen, toggleHelp } from './Help.tsx';
import { MatchupPicker, pickerOpen } from './MatchupPicker.tsx';
import { TABS, type ScreenId } from './route.ts';
import { clockPlaying, go, linkTo, normalizeUrl, nudgeWindow, printMode, route, screen } from './store.ts';
import { TopBar } from './TopBar.tsx';
import { ScreenView, preloadScreen } from './screens.tsx';
import { ReplayHost } from '../replay/host.tsx';

/** Screens that read as a document and scroll as a page (the others fill the viewport and scroll per panel). */
const PAGE_SCREENS: ReadonlySet<ScreenId> = new Set(['brief', 'method', 'kit']);

// Once the index is in, write the full scope into a bare URL so it is shareable as is.
effect(() => {
  if (index.value.state !== 'ready') return;
  const p = route.value.params;
  if (!p['home'] || !p['opp'] || !p['map'] || !p['side']) queueMicrotask(normalizeUrl);
});

function typing(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

function ownsArrows(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  const role = el.getAttribute('role');
  return role === 'slider' || role === 'radio' || role === 'tab' || role === 'option';
}

function activatesOnSpace(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return el.tagName === 'BUTTON' || el.tagName === 'A' || el.tagName === 'SUMMARY' || el.getAttribute('role') === 'switch';
}

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    if (closeTopDrawer()) e.preventDefault();
    else if (helpOpen.value) {
      e.preventDefault();
      closeHelp();
    } else tooltip.hide();
    return;
  }
  if (e.altKey || e.ctrlKey || e.metaKey || typing(e.target) || drawerOpen() || printMode.value) return;
  if (e.key === '?') {
    e.preventDefault();
    toggleHelp();
    return;
  }
  const tab = /^[1-4]$/.test(e.key) ? TABS[Number(e.key) - 1] : undefined;
  if (tab) {
    e.preventDefault();
    go(tab.id);
    return;
  }
  if (screen.value !== 'board') return;
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !ownsArrows(e.target)) {
    e.preventDefault();
    nudgeWindow(e.key === 'ArrowLeft' ? -5 : 5);
  } else if (e.key === ' ' && !activatesOnSpace(e.target)) {
    e.preventDefault();
    clockPlaying.value = !clockPlaying.value;
  }
}

export function App() {
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const current = screen.value;
  // Leaving the Board stops playback; the picker closes on navigation.
  useEffect(() => {
    if (current !== 'board') clockPlaying.value = false;
    pickerOpen.value = false;
    tooltip.hide();
  }, [current]);

  // After the first view, fetch the other tabs' chunks in the background.
  useEffect(() => {
    const t = setTimeout(() => TABS.forEach((tab) => preloadScreen(tab.id)), 1500);
    return () => clearTimeout(t);
  }, []);
  if (printMode.value && current === 'brief') {
    return (
      <div class="print-root">
        <HatchDefs />
        <ScreenView id={current} />
      </div>
    );
  }
  return (
    <div class="frame">
      <HatchDefs />
      <TopBar />
      <main class={['screen', `screen-${current}`, PAGE_SCREENS.has(current) ? 'page' : ''].filter(Boolean).join(' ')} id="main">
        <ScreenView id={current} />
      </main>
      <footer class="footer" data-qa="footer">
        <p class="disc">{DISCLOSURE} <a href={linkTo('method', {}, { sec: 'sources' })}>Method and sources</a></p>
      </footer>
      <Help />
      <MatchupPicker />
      <ReplayHost />
      <TooltipLayer />
    </div>
  );
}
