// Team buy type at the barrier drop (SPEC §4.3): sum of the active players' `loadoutValue` in the freeze-end full
// state. Pistol = first round of each regulation half. Thresholds are checked against the corpus in phase 1 and may
// move (documented on the Method page).
import type { BuyType } from '../contract/index.ts';

export const BUY_THRESHOLDS = {
  /** Below this team loadout value: eco. */
  ecoBelow: 5_000,
  /** From this team loadout value: full buy. Between: force / half buy. */
  fullFrom: 20_000,
} as const;

/** Rounds per regulation half; overtime starts after 2 × this. */
export const HALF_ROUNDS = 12;

export function isPistolRound(round: number): boolean {
  return round === 1 || round === HALF_ROUNDS + 1;
}

export function buyType(teamLoadoutValue: number, round: number): BuyType {
  if (isPistolRound(round)) return 'pistol';
  if (teamLoadoutValue < BUY_THRESHOLDS.ecoBelow) return 'eco';
  if (teamLoadoutValue < BUY_THRESHOLDS.fullFrom) return 'force';
  return 'full';
}
