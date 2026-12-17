// Design tokens for code that cannot read CSS variables cheaply (Canvas 2D on the map, SVG attributes, the PDF tool).
// Mirrors src/client/styles/tokens.css; tokens.test.ts fails when the two drift apart.

export const COLOR = {
  bg: '#0a0f15',
  bg2: '#0d131b',
  panel: '#111821',
  panel2: '#151e29',
  raised: '#18222e',
  mapBg: '#0d141c',
  line: '#213042',
  line2: '#2b3d52',
  line3: '#3a5068',
  ink: '#eef2f6',
  ink2: '#b7c2cf',
  ink3: '#8f9cad',
  ink4: '#7d8b9c',
  ink5: '#566273',
  c9: '#3987e5',
  c9Ink: '#7fb6f2',
  opp: '#d95926',
  oppInk: '#f08a5d',
  oppInk2: '#f0a07c',
  good: '#3bb862',
  warn: '#fab219',
  crit: '#e8595a',
} as const;

/** The opponent's current five in lineup order (CSS --p1 … --p5), then the colour for anyone else. */
export const PLAYER_COLORS = ['#d95926', '#199e70', '#c98500', '#d55181', '#9085e9'] as const;
export const PLAYER_OTHER = '#7d8a99';

/** Font stacks (CSS --display, --text, --mono). */
export const FONT = {
  display: "'Barlow Semi Condensed', 'Bahnschrift', 'Segoe UI', system-ui, sans-serif",
  text: "'Inter', 'Segoe UI Variable Text', 'Segoe UI', system-ui, -apple-system, sans-serif",
  mono: "'JetBrains Mono', 'Cascadia Mono', 'Consolas', ui-monospace, monospace",
} as const;

/** `rgba()` of a #rrggbb token with an alpha, for canvas fills and halos. */
export function alpha(hex: string, a: number): string {
  const v = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${a})`;
}
