// Glyphs drawn as inline SVG so they look the same on every OS and in the PDF (the text fonts lack ● ✕ ▶ ✓ ▲ ▼).
// Shape always carries the meaning together with colour (SPEC §11): ● our contact, ✕ their kill.

export type GlyphKind = 'contact' | 'kill' | 'dot' | 'ring' | 'play' | 'pause' | 'held' | 'more' | 'less' | 'plant' | 'close' | 'search' | 'chevron' | 'swap' | 'help' | 'download' | 'print';

export interface GlyphProps {
  kind: GlyphKind;
  /** CSS colour; default currentColor. */
  color?: string;
  /** Size in px (default 1em). */
  size?: number;
  /** Accessible name; without it the glyph is decorative (aria-hidden). */
  title?: string;
  class?: string;
}

function shape(kind: GlyphKind, c: string) {
  switch (kind) {
    case 'contact': return <><circle cx="8" cy="8" r="4.2" fill={c} /><circle cx="8" cy="8" r="6.6" fill="none" stroke={c} stroke-width="1.2" opacity=".55" /></>;
    case 'dot': return <circle cx="8" cy="8" r="4.5" fill={c} />;
    case 'ring': return <circle cx="8" cy="8" r="5.2" fill="none" stroke={c} stroke-width="1.8" />;
    case 'kill': return <path d="M4 4 L12 12 M12 4 L4 12" stroke={c} stroke-width="2.2" stroke-linecap="round" />;
    case 'play': return <path d="M5 3.2 L13 8 L5 12.8 Z" fill={c} />;
    case 'pause': return <path d="M4.5 3.5 h2.6 v9 h-2.6z M8.9 3.5 h2.6 v9 h-2.6z" fill={c} />;
    case 'held': return <path d="M3 8.6 L6.4 12 L13 4.6" fill="none" stroke={c} stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />;
    case 'more': return <path d="M8 3.5 L13.2 12 H2.8 Z" fill={c} />;
    case 'less': return <path d="M8 12.5 L13.2 4 H2.8 Z" fill={c} />;
    case 'plant': return <path d="M8 2.5 L13.5 8 L8 13.5 L2.5 8 Z" fill="none" stroke={c} stroke-width="1.8" stroke-linejoin="round" />;
    case 'close': return <path d="M4 4 L12 12 M12 4 L4 12" stroke={c} stroke-width="1.7" stroke-linecap="round" />;
    case 'search': return <><circle cx="7" cy="7" r="4.4" fill="none" stroke={c} stroke-width="1.7" /><path d="M10.3 10.3 L13.6 13.6" stroke={c} stroke-width="1.8" stroke-linecap="round" /></>;
    case 'chevron': return <path d="M4 6 L8 10 L12 6" fill="none" stroke={c} stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />;
    case 'swap': return <path d="M3 5.5 H12 M9.5 3 L12 5.5 L9.5 8 M13 10.5 H4 M6.5 8 L4 10.5 L6.5 13" fill="none" stroke={c} stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />;
    case 'help': return <><circle cx="8" cy="8" r="6.4" fill="none" stroke={c} stroke-width="1.3" /><path d="M6.2 6.3 C6.2 4.2 9.9 4.2 9.9 6.3 C9.9 7.7 8 7.7 8 9.4" fill="none" stroke={c} stroke-width="1.4" stroke-linecap="round" /><circle cx="8" cy="11.6" r=".95" fill={c} /></>;
    case 'download': return <path d="M8 2.5 V10 M4.8 7 L8 10.2 L11.2 7 M3 13.2 H13" fill="none" stroke={c} stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />;
    case 'print': return <path d="M4.5 6 V2.8 H11.5 V6 M4.5 11.5 H2.8 V6 H13.2 V11.5 H11.5 M4.5 9.2 H11.5 V13.4 H4.5 Z" fill="none" stroke={c} stroke-width="1.4" stroke-linejoin="round" />;
  }
}

export function Glyph({ kind, color = 'currentColor', size, title, class: cls }: GlyphProps) {
  const s = size ? `${size}px` : '1em';
  return (
    <svg
      class={['glyph', cls ?? ''].filter(Boolean).join(' ')}
      width={s}
      height={s}
      viewBox="0 0 16 16"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : 'true'}
      focusable="false"
    >
      {shape(kind, color)}
    </svg>
  );
}
