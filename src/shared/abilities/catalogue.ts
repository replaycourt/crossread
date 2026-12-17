// Ability catalogue (SPEC §6.1): every GRID ability id of the corpus (111) with its official name, agent, key slot and
// the landing kind that decides how a cast is drawn (SPEC §6.2). Names and agents are the official display names
// (valorant-api.com agents endpoint); kinds are ours, judged from the official ability descriptions.
//
// - slot: the majority supplement slot of the id in the corpus (Harbor's kit was reworked mid-corpus, see notes).
// - lengthCm (walls) and placeCm (placed) are rounded nominal values for drawing, not measurements.
// - calibration (thrown / bolt only): 'self' when the ability deals damage under its own id (its damage events are the
//   ground truth for the landing calibration); otherwise the id of a self-calibrated ability with a similar
//   trajectory to borrow from (drawn dashed, "borrowed, not validated").

import type { Slot } from '../contract/index.ts';

/**
 * How the landing point of a cast is estimated (SPEC §6.2):
 * - 'thrown': projectile landing somewhere along the aim (calibrated or borrowed distance by pitch)
 * - 'bolt': Sova-style bolt with bounces (calibrated or borrowed)
 * - 'placed': put down near the caster, a short fixed distance along the aim
 * - 'wall': a line of nominal length along the heading from the cast point
 * - 'map-targeted': aimed on the (tactical) map or at a chosen spot; cast spot only
 * - 'self': affects the caster or the caster's surroundings; cast spot only
 * - 'travelling': drones, bots, decoys and projectiles that are steered or chase; cast spot only
 */
export type AbilityKind = 'thrown' | 'bolt' | 'placed' | 'wall' | 'map-targeted' | 'self' | 'travelling';

export interface AbilityInfo {
  /** GRID ability id (kebab case, e.g. `toxic-screen`, `hunter's-fury`). */
  id: string;
  /** Official ability display name. */
  name: string;
  /** Official agent display name, e.g. 'KAY/O'. */
  agent: string;
  slot: Slot;
  kind: AbilityKind;
  /** Walls: nominal length in cm along the heading. */
  lengthCm?: number;
  /** Placed: fixed distance in cm along the aim. */
  placeCm?: number;
  /**
   * Thrown / bolt only: 'self' = calibrated on its own damage events; { borrow } = the id of a self-calibrated
   * thrown / bolt ability with a similar trajectory.
   */
  calibration?: 'self' | { borrow: string };
  /** One short line when the kind is a judgement call. */
  note?: string;
  /**
   * The patch that removed the ability from the agent's official kit. The name stays the official name it had while it
   * existed (the corpus has casts of it); a list of current official names must skip these entries.
   */
  retired?: string;
}

const e = (id: string, info: Omit<AbilityInfo, 'id'>): [string, AbilityInfo] => [id, Object.freeze({ id, ...info })];

export const ABILITIES: Readonly<Record<string, AbilityInfo>> = Object.freeze(Object.fromEntries([
  // Astra
  e('gravity-well', { name: 'Gravity Well', agent: 'Astra', slot: 'C', kind: 'map-targeted',
    note: 'activates a Star placed earlier; the effect is at the Star' }),
  e('nova-pulse', { name: 'Nova Pulse', agent: 'Astra', slot: 'Q', kind: 'map-targeted',
    note: 'activates a Star placed earlier; the effect is at the Star' }),
  e('nebula-dissipate', { name: 'Nebula', agent: 'Astra', slot: 'E', kind: 'map-targeted',
    note: 'activates a Star placed earlier; the effect is at the Star' }),
  e('stars', { name: 'Stars', agent: 'Astra', slot: 'P', kind: 'map-targeted',
    note: 'Star placed from Astral Form (official ability: Astral Form)' }),
  // Breach
  e('aftershock', { name: 'Aftershock', agent: 'Breach', slot: 'C', kind: 'thrown',
    calibration: 'self', note: 'charge sent to the wall in front, bursts on the far side; not a lob' }),
  e('flashpoint', { name: 'Flashpoint', agent: 'Breach', slot: 'Q', kind: 'thrown',
    calibration: { borrow: 'aftershock' }, note: 'same delivery as Aftershock: through the wall in front' }),
  e('fault-line', { name: 'Fault Line', agent: 'Breach', slot: 'E', kind: 'wall',
    lengthCm: 2500, note: 'zone strip along the aim; its length is set by the charge time' }),
  e('rolling-thunder', { name: 'Rolling Thunder', agent: 'Breach', slot: 'X', kind: 'wall',
    lengthCm: 3200, note: 'forward wave, drawn as its reach along the heading' }),
  // Brimstone
  e('stim-beacon', { name: 'Stim Beacon', agent: 'Brimstone', slot: 'C', kind: 'thrown',
    calibration: { borrow: 'hot-hands' }, note: 'short instant toss' }),
  e('incendiary', { name: 'Incendiary', agent: 'Brimstone', slot: 'Q', kind: 'thrown', calibration: 'self' }),
  e('sky-smoke', { name: 'Sky Smoke', agent: 'Brimstone', slot: 'E', kind: 'map-targeted' }),
  e('orbital-strike', { name: 'Orbital Strike', agent: 'Brimstone', slot: 'X', kind: 'map-targeted' }),
  // Chamber
  e('trademark', { name: 'Trademark', agent: 'Chamber', slot: 'C', kind: 'placed', placeCm: 200 }),
  e('headhunter', { name: 'Headhunter', agent: 'Chamber', slot: 'Q', kind: 'self', note: 'weapon (heavy pistol)' }),
  e('rendezvous', { name: 'Rendezvous', agent: 'Chamber', slot: 'E', kind: 'placed', placeCm: 150 }),
  e('tour-de-force', { name: 'Tour De Force', agent: 'Chamber', slot: 'X', kind: 'self',
    note: 'weapon (sniper rifle)' }),
  // Clove
  e('pick-me-up', { name: 'Pick-me-up', agent: 'Clove', slot: 'C', kind: 'self',
    note: 'cast on a nearby dead enemy; buffs the caster' }),
  e('meddle', { name: 'Meddle', agent: 'Clove', slot: 'Q', kind: 'thrown', calibration: { borrow: 'hot-hands' } }),
  e('ruse', { name: 'Ruse', agent: 'Clove', slot: 'E', kind: 'map-targeted' }),
  e('not-dead-yet', { name: 'Not Dead Yet', agent: 'Clove', slot: 'X', kind: 'self' }),
  // Cypher
  e('trapwire', { name: 'Trapwire', agent: 'Cypher', slot: 'C', kind: 'placed',
    placeCm: 200, note: 'anchor on the surface in front; the wire spans to the opposite surface' }),
  e('cyber-cage', { name: 'Cyber Cage', agent: 'Cypher', slot: 'Q', kind: 'placed',
    placeCm: 300, note: 'short instant toss; often activated remotely later' }),
  e('spycam', { name: 'Spycam', agent: 'Cypher', slot: 'E', kind: 'placed', placeCm: 200 }),
  e('neural-theft', { name: 'Neural Theft', agent: 'Cypher', slot: 'X', kind: 'self',
    note: 'cast on a nearby dead enemy; the reveal is map-wide' }),
  // Deadlock
  e('barrier-mesh', { name: 'Barrier Mesh', agent: 'Deadlock', slot: 'C', kind: 'thrown',
    calibration: { borrow: 'hot-hands' }, note: 'barriers form around the landing point, not along the aim' }),
  e('sonic-sensor', { name: 'Sonic Sensor', agent: 'Deadlock', slot: 'Q', kind: 'placed', placeCm: 200 }),
  e('gravnet', { name: 'GravNet', agent: 'Deadlock', slot: 'E', kind: 'thrown', calibration: { borrow: 'hot-hands' } }),
  e('annihilation', { name: 'Annihilation', agent: 'Deadlock', slot: 'X', kind: 'wall',
    lengthCm: 4000, note: 'forward zone that cocoons the first enemy; drawn as its path' }),
  // Fade
  e('prowler', { name: 'Prowler', agent: 'Fade', slot: 'C', kind: 'travelling' }),
  e('seize', { name: 'Seize', agent: 'Fade', slot: 'Q', kind: 'thrown',
    calibration: { borrow: 'hot-hands' },
    note: 'flies straight until dropped (reactivation or max range); borrowed arc is a weak fit' }),
  e('haunt', { name: 'Haunt', agent: 'Fade', slot: 'E', kind: 'thrown',
    calibration: { borrow: 'hot-hands' },
    note: 'flies straight until dropped (reactivation or max range); borrowed arc is a weak fit' }),
  e('nightfall', { name: 'Nightfall', agent: 'Fade', slot: 'X', kind: 'wall',
    lengthCm: 4000, note: 'forward wave, drawn as its reach along the heading' }),
  // Gekko
  e('mosh-pit', { name: 'Mosh Pit', agent: 'Gekko', slot: 'C', kind: 'thrown', calibration: 'self' }),
  e('wingman', { name: 'Wingman', agent: 'Gekko', slot: 'Q', kind: 'travelling' }),
  e('dizzy', { name: 'Dizzy', agent: 'Gekko', slot: 'E', kind: 'thrown',
    calibration: { borrow: 'hot-hands' }, note: 'flies forward, then rises and fires; borrowed arc is a weak fit' }),
  e('thrash', { name: 'Thrash', agent: 'Gekko', slot: 'X', kind: 'travelling' }),
  // Harbor
  e('cascade', { name: 'Cascade', agent: 'Harbor', slot: 'C', kind: 'wall', lengthCm: 3000, retired: '11.10',
    note: 'forward wave; removed in patch 11.10 (11 Nov 2025), Storm Surge took slot C; no current equivalent' }),
  e('storm-surge', { name: 'Storm Surge', agent: 'Harbor', slot: 'C', kind: 'thrown',
    calibration: { borrow: 'hot-hands' } }),
  e('cove', { name: 'Cove', agent: 'Harbor', slot: 'E', kind: 'map-targeted',
    note: 'aimed at a chosen distance like Dark Cover; pre-rework Cove (slot Q) was thrown' }),
  e('high-tide', { name: 'High Tide', agent: 'Harbor', slot: 'E', kind: 'wall',
    lengthCm: 5000, note: 'majority slot E is the pre-rework kit; the current kit has it on Q' }),
  e('reckoning', { name: 'Reckoning', agent: 'Harbor', slot: 'X', kind: 'wall',
    lengthCm: 3000, note: 'forward wall (current kit) / zone ahead (pre-rework); drawn as its reach' }),
  // Iso
  e('contingency', { name: 'Contingency', agent: 'Iso', slot: 'C', kind: 'wall',
    lengthCm: 3000, note: 'wall pushed forward across the aim; drawn as its path' }),
  e('undercut', { name: 'Undercut', agent: 'Iso', slot: 'Q', kind: 'wall',
    lengthCm: 3000, note: 'straight bolt through walls; drawn as its path' }),
  e('double-tap', { name: 'Double Tap', agent: 'Iso', slot: 'E', kind: 'self' }),
  e('kill-contract', { name: 'Kill Contract', agent: 'Iso', slot: 'X', kind: 'wall',
    lengthCm: 3000, note: 'forward zone that pulls in the first enemy hit; drawn as its path' }),
  // Jett
  e('cloudburst', { name: 'Cloudburst', agent: 'Jett', slot: 'C', kind: 'thrown',
    calibration: { borrow: 'hot-hands' }, note: 'instant throw that can be curved while held' }),
  e('updraft', { name: 'Updraft', agent: 'Jett', slot: 'Q', kind: 'self' }),
  e('tailwind', { name: 'Tailwind', agent: 'Jett', slot: 'E', kind: 'self' }),
  // KAY/O
  e('frag-ment', { name: 'FRAG/ment', agent: 'KAY/O', slot: 'C', kind: 'thrown', calibration: 'self' }),
  e('flash-drive', { name: 'FLASH/drive', agent: 'KAY/O', slot: 'Q', kind: 'thrown',
    calibration: { borrow: 'frag-ment' }, note: 'same throw/lob as FRAG/ment' }),
  e('zero-point', { name: 'ZERO/point', agent: 'KAY/O', slot: 'E', kind: 'thrown',
    calibration: { borrow: 'shock-bolt' },
    note: 'fast knife that sticks to the first surface; borrows the straightest calibrated path' }),
  e('null-cmd', { name: 'NULL/cmd', agent: 'KAY/O', slot: 'X', kind: 'self' }),
  // Killjoy
  e('nanoswarm', { name: 'Nanoswarm', agent: 'Killjoy', slot: 'C', kind: 'thrown', calibration: 'self' }),
  e('alarmbot', { name: 'ALARMBOT', agent: 'Killjoy', slot: 'Q', kind: 'placed', placeCm: 150 }),
  e('turret', { name: 'TURRET', agent: 'Killjoy', slot: 'E', kind: 'placed',
    placeCm: 150, note: 'deals damage, but at its targets, not where it stands (DATA §10)' }),
  e('lockdown', { name: 'Lockdown', agent: 'Killjoy', slot: 'X', kind: 'placed', placeCm: 150 }),
  // Miks
  e('m-pulse', { name: 'M-pulse', agent: 'Miks', slot: 'C', kind: 'thrown', calibration: { borrow: 'hot-hands' } }),
  e('harmonize', { name: 'Harmonize', agent: 'Miks', slot: 'Q', kind: 'self',
    note: 'cast on a nearby ally or on the caster' }),
  e('waveform', { name: 'Waveform', agent: 'Miks', slot: 'E', kind: 'map-targeted' }),
  e('bassquake', { name: 'Bassquake', agent: 'Miks', slot: 'X', kind: 'wall',
    lengthCm: 2500, note: 'forward zone, drawn as its reach along the heading' }),
  // Neon
  e('fast-lane', { name: 'Fast Lane', agent: 'Neon', slot: 'C', kind: 'wall',
    lengthCm: 5000, note: 'two parallel walls along the aim; they stop at the first surface' }),
  e('relay-bolt', { name: 'Relay Bolt', agent: 'Neon', slot: 'Q', kind: 'bolt',
    calibration: { borrow: 'shock-bolt' }, note: 'one bounce' }),
  e('high-gear', { name: 'High Gear', agent: 'Neon', slot: 'E', kind: 'self' }),
  // Omen
  e('shrouded-step', { name: 'Shrouded Step', agent: 'Omen', slot: 'C', kind: 'self',
    note: 'teleports the caster to an aimed spot a short way off' }),
  e('paranoia', { name: 'Paranoia', agent: 'Omen', slot: 'Q', kind: 'wall',
    lengthCm: 3000, note: 'straight projectile through walls; drawn as its path' }),
  e('dark-cover', { name: 'Dark Cover', agent: 'Omen', slot: 'E', kind: 'map-targeted',
    note: 'aimed in Shadow Vision at a chosen distance, not a projectile' }),
  e('from-the-shadows', { name: 'From the Shadows', agent: 'Omen', slot: 'X', kind: 'map-targeted' }),
  // Phoenix
  e('blaze', { name: 'Blaze', agent: 'Phoenix', slot: 'C', kind: 'wall',
    lengthCm: 1800, note: 'can be curved while held' }),
  e('hot-hands', { name: 'Hot Hands', agent: 'Phoenix', slot: 'Q', kind: 'thrown', calibration: 'self' }),
  e('curveball', { name: 'Curveball', agent: 'Phoenix', slot: 'E', kind: 'thrown',
    calibration: { borrow: 'hot-hands' }, note: 'curves left or right; a heading-only estimate misses the curve' }),
  // Raze
  e('boom-bot', { name: 'Boom Bot', agent: 'Raze', slot: 'C', kind: 'travelling' }),
  e('blast-pack', { name: 'Blast Pack', agent: 'Raze', slot: 'Q', kind: 'self',
    note: 'thrown and sticks, but mostly used to launch the caster' }),
  e('paint-shells', { name: 'Paint Shells', agent: 'Raze', slot: 'E', kind: 'thrown', calibration: 'self' }),
  e('showstopper', { name: 'Showstopper', agent: 'Raze', slot: 'X', kind: 'thrown',
    calibration: 'self', note: 'straight rocket, not an arc' }),
  // Reyna
  e('leer', { name: 'Leer', agent: 'Reyna', slot: 'C', kind: 'thrown',
    calibration: { borrow: 'hot-hands' },
    note: 'flies straight through walls and forms after a delay; borrowed arc is a weak fit' }),
  e('devour', { name: 'Devour', agent: 'Reyna', slot: 'Q', kind: 'self' }),
  // Sage
  e('barrier-orb', { name: 'Barrier Orb', agent: 'Sage', slot: 'C', kind: 'placed',
    placeCm: 300, note: 'a wall, but across the aim by default (pivotable); drawn as its centre' }),
  e('slow-orb', { name: 'Slow Orb', agent: 'Sage', slot: 'Q', kind: 'thrown', calibration: { borrow: 'hot-hands' } }),
  e('healing-orb', { name: 'Healing Orb', agent: 'Sage', slot: 'E', kind: 'self',
    note: 'cast on a nearby ally or on the caster' }),
  e('resurrection', { name: 'Resurrection', agent: 'Sage', slot: 'X', kind: 'self',
    note: 'cast on a nearby dead ally' }),
  // Skye
  e('regrowth', { name: 'Regrowth', agent: 'Skye', slot: 'C', kind: 'self', note: 'heals allies around the caster' }),
  e('trailblazer', { name: 'Trailblazer', agent: 'Skye', slot: 'Q', kind: 'travelling' }),
  e('guiding-light', { name: 'Guiding Light', agent: 'Skye', slot: 'E', kind: 'travelling' }),
  e('seekers', { name: 'Seekers', agent: 'Skye', slot: 'X', kind: 'travelling' }),
  // Sova
  e('owl-drone', { name: 'Owl Drone', agent: 'Sova', slot: 'C', kind: 'travelling' }),
  e('shock-bolt', { name: 'Shock Bolt', agent: 'Sova', slot: 'Q', kind: 'bolt', calibration: 'self' }),
  e('recon-bolt', { name: 'Recon Bolt', agent: 'Sova', slot: 'E', kind: 'bolt',
    calibration: { borrow: 'shock-bolt' } }),
  e('hunter\'s-fury', { name: 'Hunter\'s Fury', agent: 'Sova', slot: 'X', kind: 'wall',
    lengthCm: 6600, note: 'beam through walls along the aim (DATA §10 measures it as a line)' }),
  // Tejo
  e('stealth-drone', { name: 'Stealth Drone', agent: 'Tejo', slot: 'C', kind: 'travelling' }),
  e('special-delivery', { name: 'Special Delivery', agent: 'Tejo', slot: 'Q', kind: 'thrown', calibration: 'self' }),
  e('guided-salvo', { name: 'Guided Salvo', agent: 'Tejo', slot: 'E', kind: 'map-targeted' }),
  e('armageddon', { name: 'Armageddon', agent: 'Tejo', slot: 'X', kind: 'map-targeted' }),
  // Veto
  e('crosscut', { name: 'Crosscut', agent: 'Veto', slot: 'C', kind: 'placed', placeCm: 150 }),
  e('chokehold', { name: 'Chokehold', agent: 'Veto', slot: 'Q', kind: 'thrown', calibration: { borrow: 'hot-hands' } }),
  e('interceptor', { name: 'Interceptor', agent: 'Veto', slot: 'E', kind: 'placed', placeCm: 150 }),
  // Viper
  e('snake-bite', { name: 'Snake Bite', agent: 'Viper', slot: 'C', kind: 'thrown', calibration: 'self' }),
  e('poison-cloud', { name: 'Poison Cloud', agent: 'Viper', slot: 'Q', kind: 'thrown',
    calibration: { borrow: 'hot-hands' }, note: 'throw/lob like Hot Hands' }),
  e('toxic-screen', { name: 'Toxic Screen', agent: 'Viper', slot: 'E', kind: 'wall', lengthCm: 5000 }),
  e('viper\'s-pit', { name: 'Viper\'s Pit', agent: 'Viper', slot: 'X', kind: 'self',
    note: 'cloud forms around the caster' }),
  // Vyse
  e('razorvine', { name: 'Razorvine', agent: 'Vyse', slot: 'C', kind: 'thrown',
    calibration: 'self', note: 'damage is spread over the zone; small gain over the cast spot (DATA §10)' }),
  e('shear', { name: 'Shear', agent: 'Vyse', slot: 'Q', kind: 'placed', placeCm: 200 }),
  e('arc-rose', { name: 'Arc Rose', agent: 'Vyse', slot: 'E', kind: 'placed', placeCm: 200 }),
  e('steel-garden', { name: 'Steel Garden', agent: 'Vyse', slot: 'X', kind: 'self', note: 'zone around the caster' }),
  // Waylay
  e('saturate', { name: 'Saturate', agent: 'Waylay', slot: 'C', kind: 'thrown', calibration: { borrow: 'hot-hands' } }),
  e('light-speed', { name: 'Lightspeed', agent: 'Waylay', slot: 'Q', kind: 'self' }),
  e('refract', { name: 'Refract', agent: 'Waylay', slot: 'E', kind: 'self', note: 'marker at the caster position' }),
  e('convergent-paths', { name: 'Convergent Paths', agent: 'Waylay', slot: 'X', kind: 'wall',
    lengthCm: 3000, note: 'forward zone, drawn as its reach along the heading' }),
  // Yoru
  e('fakeout', { name: 'FAKEOUT', agent: 'Yoru', slot: 'C', kind: 'travelling', note: 'decoy that walks forward' }),
  e('blindside', { name: 'BLINDSIDE', agent: 'Yoru', slot: 'Q', kind: 'thrown',
    calibration: { borrow: 'hot-hands' }, note: 'explodes after its first bounce' }),
  e('gatecrash', { name: 'GATECRASH', agent: 'Yoru', slot: 'E', kind: 'travelling',
    note: 'tether that travels forward (or is placed); the teleport spot is unknown' }),
  e('dimensional-drift', { name: 'DIMENSIONAL DRIFT', agent: 'Yoru', slot: 'X', kind: 'self' }),
]));

export function abilityInfo(id: string): AbilityInfo | undefined {
  return Object.hasOwn(ABILITIES, id) ? ABILITIES[id] : undefined;
}

const SLOT_KEYS: Readonly<Record<string, Slot>> = Object.freeze({
  GRENADE: 'C', ABILITY_1: 'Q', ABILITY_2: 'E', ULTIMATE: 'X', PASSIVE: 'P',
});

/** Supplement slot (GRENADE, ABILITY_1, ABILITY_2, ULTIMATE, PASSIVE) → key as players say it. */
export function slotKey(supplementSlot: string): Slot | undefined {
  return Object.hasOwn(SLOT_KEYS, supplementSlot) ? SLOT_KEYS[supplementSlot] : undefined;
}
