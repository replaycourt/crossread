// Canvas colours of the map, from D's design tokens (ui/tokens.ts mirrors styles/tokens.css) plus the few map-only
// tones (floor gradient, wall rim, grain) that exist nowhere else.
import { COLOR, FONT, PLAYER_COLORS, PLAYER_OTHER, alpha } from '../ui/tokens.ts';

export { alpha };

export const MAP = {
  c9: COLOR.c9,
  c9Ink: COLOR.c9Ink,
  opp: COLOR.opp,
  ink: COLOR.ink,
  bg: COLOR.mapBg,
  floorA: '#18263a',
  floorB: '#101a26',
  rim: '#4b6987',
  grain: 'rgba(150, 190, 230, .085)',
  grid: 'rgba(120, 160, 205, .045)',
  plant: COLOR.c9Ink,
  operator: '#f3c37a',
  display: FONT.display,
} as const;

/** Player colour: the opponent's current five by slot (index lineup order), anyone else neutral. */
export function playerColour(slot: number): string {
  return slot >= 0 && slot < PLAYER_COLORS.length ? PLAYER_COLORS[slot]! : PLAYER_OTHER;
}
