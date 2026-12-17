// Chips (mockup .chip): scope facts, filters and toggles. A chip with onClick is a button, with href a link.
import type { ComponentChildren } from 'preact';
import { fmtInt } from './format.ts';

export interface ChipProps {
  /** Muted lead word ("Opponent", "Map"). */
  label?: ComponentChildren;
  /** Bold value ("FlyQuest Red"). */
  value?: ComponentChildren;
  /** Count after the value, in figures ("All buys 100"). */
  count?: number;
  on?: boolean;
  /** Colour dot before the text (team or player colour). */
  dot?: string;
  /** Thin sample: hatched chip (SPEC §2.7). */
  thin?: boolean;
  disabled?: boolean;
  size?: 'md' | 'sm';
  title?: string;
  onClick?: (e: MouseEvent) => void;
  href?: string;
  class?: string;
  /** Test hook (data-qa, docs/qa/README.md). */
  qa?: string;
  children?: ComponentChildren;
  /** ARIA for chips used as toggles (aria-pressed) or radios (role="radio"). */
  role?: 'radio' | 'switch' | 'button' | 'option' | 'status';
  'aria-pressed'?: boolean;
  'aria-checked'?: boolean;
  'aria-haspopup'?: 'dialog' | 'listbox' | 'menu' | 'true';
  'aria-expanded'?: boolean;
}

export function Chip(p: ChipProps) {
  const cls = ['chip', p.on ? 'on' : '', p.thin ? 'thin' : '', p.size === 'sm' ? 'sm' : '', p.disabled ? 'disabled' : '', p.class ?? '']
    .filter(Boolean).join(' ');
  const body = (
    <>
      {p.dot && <span class="dot" style={{ background: p.dot }} aria-hidden="true" />}
      {p.label !== undefined && <span class="chip-label">{p.label}</span>}
      {p.value !== undefined && <b>{p.value}</b>}
      {p.children}
      {p.count !== undefined && <span class="chip-count num">{fmtInt(p.count)}</span>}
    </>
  );
  const aria = { role: p.role, 'aria-pressed': p['aria-pressed'], 'aria-checked': p['aria-checked'], 'aria-haspopup': p['aria-haspopup'], 'aria-expanded': p['aria-expanded'], 'data-qa': p.qa };
  if (p.href && !p.disabled) return <a class={cls} href={p.href} title={p.title} {...aria}>{body}</a>;
  if (p.onClick) {
    return <button type="button" class={cls} title={p.title} disabled={p.disabled} onClick={p.onClick} {...aria}>{body}</button>;
  }
  return <span class={cls} title={p.title} {...aria}>{body}</span>;
}

export interface ChipOption<V extends string> {
  value: V;
  label: ComponentChildren;
  count?: number;
  thin?: boolean;
  disabled?: boolean;
  title?: string;
  dot?: string;
}

/** One-of-many chips (radio semantics): Rounds filter, side toggle, era switch, band 80/90. */
export function ChipGroup<V extends string>(p: {
  label: string;
  value: V;
  options: readonly ChipOption<V>[];
  onChange: (value: V) => void;
  size?: 'md' | 'sm';
  /** 'segmented': one pill with joined segments (compact switches: era, band). */
  variant?: 'chips' | 'segmented';
  class?: string;
  qa?: string;
}) {
  const move = (e: KeyboardEvent, i: number) => {
    const dir = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    e.stopPropagation();
    const n = p.options.length;
    for (let k = 1; k <= n; k++) {
      const o = p.options[(i + dir * k + n * 2) % n]!;
      if (!o.disabled) {
        p.onChange(o.value);
        const group = (e.currentTarget as HTMLElement).parentElement;
        queueMicrotask(() => (group?.querySelector('[aria-checked="true"]') as HTMLElement | null)?.focus());
        return;
      }
    }
  };
  return (
    <div class={[p.variant === 'segmented' ? 'seg' : 'chip-row', p.class ?? ''].filter(Boolean).join(' ')} role="radiogroup" aria-label={p.label} data-qa={p.qa}>
      {p.options.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === p.value}
          tabIndex={o.value === p.value ? 0 : -1}
          class={['chip', o.value === p.value ? 'on' : '', o.thin ? 'thin' : '', p.size === 'sm' ? 'sm' : '', o.disabled ? 'disabled' : ''].filter(Boolean).join(' ')}
          disabled={o.disabled}
          title={o.title}
          onClick={() => p.onChange(o.value)}
          onKeyDown={(e) => move(e, i)}
        >
          {o.dot && <span class="dot" style={{ background: o.dot }} aria-hidden="true" />}
          <span class="chip-label">{o.label}</span>
          {o.count !== undefined && <span class="chip-count num">{fmtInt(o.count)}</span>}
        </button>
      ))}
    </div>
  );
}
