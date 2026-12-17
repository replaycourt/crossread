// Shared metric (C-5): moved here unchanged from src/shared/calls/weapons.ts (agent C).
// Weapon class of a GRID weapon id (SPEC §4.3), for M12 "Answer to the Operator" ("a rifle did it"). Kill weapons
// that are not guns are ability ids (snake-bite, …) and count as 'ability'. Proposed for src/shared/metrics/ (A).

export type WeaponClass = 'rifle' | 'sniper' | 'smg' | 'shotgun' | 'heavy' | 'sidearm' | 'melee' | 'ability';

const CLASSES: Readonly<Record<string, WeaponClass>> = {
  vandal: 'rifle', phantom: 'rifle', bulldog: 'rifle', guardian: 'rifle',
  operator: 'sniper', outlaw: 'sniper', marshal: 'sniper',
  stinger: 'smg', spectre: 'smg',
  bucky: 'shotgun', judge: 'shotgun',
  odin: 'heavy', ares: 'heavy',
  classic: 'sidearm', shorty: 'sidearm', frenzy: 'sidearm', ghost: 'sidearm', sheriff: 'sidearm', bandit: 'sidearm',
  melee: 'melee', knife: 'melee',
};

export function weaponClass(weapon: string): WeaponClass {
  return CLASSES[weapon] ?? 'ability';
}

/** Display name of a weapon id ("operator" → "Operator"). */
export function weaponLabel(weapon: string): string {
  return weapon ? weapon[0]!.toUpperCase() + weapon.slice(1) : weapon;
}
