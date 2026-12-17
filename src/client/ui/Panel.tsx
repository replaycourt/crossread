// Panels, captions and section heads (mockup: .panel, .cap).
import type { ComponentChildren, HTMLAttributes } from 'preact';

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, 'title' | 'ref'> {
  /** Upper-case caption at the top ("THE READ · FLYQUEST RED, HAVEN DEFENSE"). */
  cap?: ComponentChildren;
  /** Panel title in display type ("Their default × your first contact"). */
  title?: ComponentChildren;
  /** Right-aligned controls or legend in the head row. */
  actions?: ComponentChildren;
  /** 'hero' adds the opponent glow of The Read; 'inset' is the darker card inside a panel (era, landing model). */
  variant?: 'plain' | 'hero' | 'inset';
  /** Element to render (section by default). */
  as?: 'section' | 'div' | 'aside' | 'article';
  /** Content scrolls inside the panel (1366×768 never clips). */
  scroll?: boolean;
  children?: ComponentChildren;
}

export function Panel({ cap, title, actions, variant = 'plain', as = 'section', scroll, class: cls, children, ...rest }: PanelProps) {
  const Tag = as;
  const classes = ['panel', variant !== 'plain' ? `panel-${variant}` : '', scroll ? 'panel-scroll' : '', cls ?? ''].filter(Boolean).join(' ');
  return (
    <Tag class={classes} {...rest}>
      {(cap || title || actions) && (
        <header class="panel-head">
          <div class="panel-head-text">
            {cap && <div class="cap strong">{cap}</div>}
            {title && <h2 class="panel-title">{title}</h2>}
          </div>
          {actions && <div class="panel-actions">{actions}</div>}
        </header>
      )}
      {children}
    </Tag>
  );
}

/** Section caption: small, upper case, tracked (mockup .cap). */
export function Cap({ children, strong, class: cls }: { children: ComponentChildren; strong?: boolean; class?: string }) {
  return <div class={['cap', strong ? 'strong' : '', cls ?? ''].filter(Boolean).join(' ')}>{children}</div>;
}

/** Caption plus a muted note on one baseline ("COLLISION CLOCK  your first contact (●) against …"). */
export function SectionHead({ cap, note, actions }: { cap: ComponentChildren; note?: ComponentChildren; actions?: ComponentChildren }) {
  return (
    <div class="section-head">
      <Cap strong>{cap}</Cap>
      {note && <span class="note">{note}</span>}
      {actions && <span class="section-actions">{actions}</span>}
    </div>
  );
}

/** Key-value grid (Evidence card): label left, figure right. */
export function KV({ rows }: { rows: [ComponentChildren, ComponentChildren, string?][] }) {
  return (
    <dl class="kv">
      {rows.map(([k, v, cls], i) => (
        <div class={['kv-row', cls ?? ''].filter(Boolean).join(' ')} key={i}>
          <dt>{k}</dt>
          <dd class="num">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
