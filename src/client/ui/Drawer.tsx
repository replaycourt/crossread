// Drawers: the matchup picker (from the top bar) and the receipts drawer (from the right). Esc closes the top-most
// open drawer (SPEC §2 keyboard), the scrim closes on click, focus moves in, Tab stays inside, focus returns on close.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { Glyph } from './Glyph.tsx';

const stack: (() => void)[] = [];

/** True while any drawer is open (the app's key handler leaves Esc to the drawer). */
export function drawerOpen(): boolean {
  return stack.length > 0;
}

/** Close the top-most drawer; returns whether one was open. */
export function closeTopDrawer(): boolean {
  const close = stack.at(-1);
  if (!close) return false;
  close();
  return true;
}

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  /** Heading (also the dialog's accessible name). */
  title: ComponentChildren;
  /** Caption above the title. */
  cap?: ComponentChildren;
  /** 'right': full-height side drawer; 'top': drops down under the top bar, centred (picker). */
  side?: 'right' | 'top';
  /** Width in px (right drawer) or max width (top drawer). */
  width?: number;
  /** Controls in the head row (left of the close button). */
  actions?: ComponentChildren;
  /** Test hook (data-qa). */
  qa?: string;
  children: ComponentChildren;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

let ids = 0;

export function Drawer({ open, onClose, title, cap, side = 'right', width, actions, qa, children }: DrawerProps) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useRef(`drawer-title-${++ids}`);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const close = () => closeRef.current();
    stack.push(close);
    const before = document.activeElement as HTMLElement | null;
    queueMicrotask(() => {
      // an explicit [data-autofocus] wins over document order; disabled buttons cannot take focus
      const first = panel.current?.querySelector<HTMLElement>('[data-autofocus]')
        ?? panel.current?.querySelector<HTMLElement>('input, button:not(.drawer-close):not(:disabled), [href], [tabindex="0"]');
      (first ?? panel.current)?.focus();
    });
    return () => {
      const i = stack.lastIndexOf(close);
      if (i >= 0) stack.splice(i, 1);
      before?.focus?.();
    };
  }, [open]);

  // Keep Tab inside the modal dialog (WCAG 2.1.2 / 2.4.3): wrap from the last focusable to the first and back.
  const trapTab = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !panel.current) return;
    const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
    if (items.length === 0) { e.preventDefault(); panel.current.focus(); return; }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panel.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
  };

  if (!open) return null;
  return (
    <div class={`drawer-root drawer-${side}`}>
      <div class="drawer-scrim" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        class="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId.current}
        data-qa={qa}
        tabIndex={-1}
        onKeyDown={trapTab}
        style={width ? (side === 'right' ? { width: `${width}px` } : { maxWidth: `${width}px` }) : undefined}
      >
        <header class="drawer-head">
          <div>
            {cap && <div class="cap">{cap}</div>}
            <h2 id={titleId.current} class="drawer-title">{title}</h2>
          </div>
          <div class="drawer-actions">
            {actions}
            <button type="button" class="icon-btn drawer-close" onClick={onClose} aria-label="Close (Esc)" title="Close (Esc)">
              <Glyph kind="close" size={16} />
            </button>
          </div>
        </header>
        <div class="drawer-body">{children}</div>
      </div>
    </div>
  );
}
