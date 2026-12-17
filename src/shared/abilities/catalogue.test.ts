import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ABILITIES, abilityInfo, slotKey, type AbilityKind } from './catalogue.ts';
import type { Slot } from '../contract/index.ts';

// Every ability id of the corpus inventory with its majority supplement slot (111 ids).
const INVENTORY: readonly (readonly [string, Slot])[] = [
  ['aftershock', 'C'], ['alarmbot', 'Q'], ['annihilation', 'X'], ['arc-rose', 'E'],
  ['armageddon', 'X'], ['barrier-mesh', 'C'], ['barrier-orb', 'C'], ['bassquake', 'X'],
  ['blast-pack', 'Q'], ['blaze', 'C'], ['blindside', 'Q'], ['boom-bot', 'C'],
  ['cascade', 'C'], ['chokehold', 'Q'], ['cloudburst', 'C'], ['contingency', 'C'],
  ['convergent-paths', 'X'], ['cove', 'E'], ['crosscut', 'C'], ['curveball', 'E'],
  ['cyber-cage', 'Q'], ['dark-cover', 'E'], ['devour', 'Q'], ['dimensional-drift', 'X'],
  ['dizzy', 'E'], ['double-tap', 'E'], ['fakeout', 'C'], ['fast-lane', 'C'],
  ['fault-line', 'E'], ['flash-drive', 'Q'], ['flashpoint', 'Q'], ['frag-ment', 'C'],
  ['from-the-shadows', 'X'], ['gatecrash', 'E'], ['gravity-well', 'C'], ['gravnet', 'E'],
  ['guided-salvo', 'E'], ['guiding-light', 'E'], ['harmonize', 'Q'], ['haunt', 'E'],
  ['headhunter', 'Q'], ['healing-orb', 'E'], ['high-gear', 'E'], ['high-tide', 'E'],
  ['hot-hands', 'Q'], ['hunter\'s-fury', 'X'], ['incendiary', 'Q'], ['interceptor', 'E'],
  ['kill-contract', 'X'], ['leer', 'C'], ['light-speed', 'Q'], ['lockdown', 'X'],
  ['m-pulse', 'C'], ['meddle', 'Q'], ['mosh-pit', 'C'], ['nanoswarm', 'C'],
  ['nebula-dissipate', 'E'], ['neural-theft', 'X'], ['nightfall', 'X'], ['not-dead-yet', 'X'],
  ['nova-pulse', 'Q'], ['null-cmd', 'X'], ['orbital-strike', 'X'], ['owl-drone', 'C'],
  ['paint-shells', 'E'], ['paranoia', 'Q'], ['pick-me-up', 'C'], ['poison-cloud', 'Q'],
  ['prowler', 'C'], ['razorvine', 'C'], ['reckoning', 'X'], ['recon-bolt', 'E'],
  ['refract', 'E'], ['regrowth', 'C'], ['relay-bolt', 'Q'], ['rendezvous', 'E'],
  ['resurrection', 'X'], ['rolling-thunder', 'X'], ['ruse', 'E'], ['saturate', 'C'],
  ['seekers', 'X'], ['seize', 'Q'], ['shear', 'Q'], ['shock-bolt', 'Q'],
  ['showstopper', 'X'], ['shrouded-step', 'C'], ['sky-smoke', 'E'], ['slow-orb', 'Q'],
  ['snake-bite', 'C'], ['sonic-sensor', 'Q'], ['special-delivery', 'Q'], ['spycam', 'E'],
  ['stars', 'P'], ['stealth-drone', 'C'], ['steel-garden', 'X'], ['stim-beacon', 'C'],
  ['storm-surge', 'C'], ['tailwind', 'E'], ['thrash', 'X'], ['tour-de-force', 'X'],
  ['toxic-screen', 'E'], ['trademark', 'C'], ['trailblazer', 'Q'], ['trapwire', 'C'],
  ['turret', 'E'], ['undercut', 'Q'], ['updraft', 'Q'], ['viper\'s-pit', 'X'],
  ['waveform', 'E'], ['wingman', 'Q'], ['zero-point', 'E'],
];

const KINDS: readonly AbilityKind[] = ['thrown', 'bolt', 'placed', 'wall', 'map-targeted', 'self', 'travelling'];

test('inventory list: 111 distinct ids', () => {
  assert.equal(INVENTORY.length, 111);
  assert.equal(new Set(INVENTORY.map(([id]) => id)).size, 111);
});

test('every inventory id has an entry with the majority slot', () => {
  for (const [id, slot] of INVENTORY) {
    const info = abilityInfo(id);
    assert.ok(info, `missing ${id}`);
    assert.equal(info.id, id);
    assert.equal(info.slot, slot, `slot of ${id}`);
  }
  assert.equal(Object.keys(ABILITIES).length, INVENTORY.length, 'no entries beyond the inventory');
});

test('names, agents and kinds are filled in', () => {
  for (const info of Object.values(ABILITIES)) {
    assert.ok(info.name.trim().length > 0, `name of ${info.id}`);
    assert.ok(info.agent.trim().length > 0, `agent of ${info.id}`);
    assert.ok(KINDS.includes(info.kind), `kind of ${info.id}`);
    if (info.note !== undefined) assert.ok(info.note.trim().length > 0, `note of ${info.id}`);
  }
});

test('walls have a length, placed abilities a distance, nothing else has either', () => {
  for (const info of Object.values(ABILITIES)) {
    if (info.kind === 'wall') assert.ok(info.lengthCm !== undefined && info.lengthCm > 0, `lengthCm of ${info.id}`);
    else assert.equal(info.lengthCm, undefined, `lengthCm of ${info.id}`);
    if (info.kind === 'placed') {
      assert.ok(info.placeCm !== undefined && info.placeCm > 0 && info.placeCm <= 500, `placeCm of ${info.id}`);
    } else assert.equal(info.placeCm, undefined, `placeCm of ${info.id}`);
  }
});

test('thrown and bolt abilities calibrate themselves or borrow from a self-calibrated thrown/bolt ability', () => {
  for (const info of Object.values(ABILITIES)) {
    const projectile = info.kind === 'thrown' || info.kind === 'bolt';
    if (!projectile) {
      assert.equal(info.calibration, undefined, `calibration of ${info.id}`);
      continue;
    }
    assert.ok(info.calibration !== undefined, `calibration of ${info.id}`);
    if (info.calibration === 'self') continue;
    const source = abilityInfo(info.calibration.borrow);
    assert.ok(source, `${info.id} borrows from unknown ${info.calibration.borrow}`);
    assert.ok(source.kind === 'thrown' || source.kind === 'bolt', `${info.id} borrows from a ${source.kind}`);
    assert.equal(source.calibration, 'self', `${info.id} borrows from ${source.id}, which is not self-calibrated`);
  }
});

test('spot checks', () => {
  const nullCmd = abilityInfo('null-cmd');
  assert.ok(nullCmd);
  assert.equal(nullCmd.name, 'NULL/cmd');
  assert.equal(nullCmd.agent, 'KAY/O');
  assert.equal(nullCmd.slot, 'X');
  assert.equal(abilityInfo("hunter's-fury")?.name, "Hunter's Fury");
  assert.equal(abilityInfo('stars')?.slot, 'P');
  assert.deepEqual(abilityInfo('recon-bolt')?.calibration, { borrow: 'shock-bolt' });
  assert.equal(abilityInfo('snake-bite')?.calibration, 'self');
  assert.equal(abilityInfo('sky-smoke')?.kind, 'map-targeted');
  assert.equal(abilityInfo('toxic-screen')?.kind, 'wall');
  assert.equal(abilityInfo('trapwire')?.kind, 'placed');
  assert.equal(abilityInfo('owl-drone')?.kind, 'travelling');
  assert.equal(abilityInfo('updraft')?.kind, 'self');
});

test('retired abilities keep their official name and say which patch removed them (J2)', () => {
  const retired = Object.values(ABILITIES).filter((a) => a.retired !== undefined);
  assert.deepEqual(retired.map((a) => a.id), ['cascade']);
  const cascade = abilityInfo('cascade')!;
  // Harbor's official C ability until the 11.10 rework (11 Nov 2025); the corpus still has casts of it.
  assert.equal(cascade.name, 'Cascade');
  assert.equal(cascade.agent, 'Harbor');
  assert.equal(cascade.retired, '11.10');
  assert.match(cascade.note ?? '', /removed in patch 11.10.*Storm Surge took slot C; no current equivalent/);
  // its slot went to Storm Surge, which is current
  const surge = abilityInfo('storm-surge')!;
  assert.equal(surge.retired, undefined);
  assert.equal(surge.slot, 'C');
  const currentHarbor = Object.values(ABILITIES).filter((a) => a.agent === 'Harbor' && !a.retired).map((a) => a.name).sort();
  assert.deepEqual(currentHarbor, ['Cove', 'High Tide', 'Reckoning', 'Storm Surge']);
});

test('unknown ids and prototype keys are not abilities', () => {
  assert.equal(abilityInfo('blade-storm'), undefined);
  assert.equal(abilityInfo('toString'), undefined);
  assert.equal(abilityInfo('__proto__'), undefined);
});

test('slotKey maps supplement slots to keys', () => {
  assert.equal(slotKey('GRENADE'), 'C');
  assert.equal(slotKey('ABILITY_1'), 'Q');
  assert.equal(slotKey('ABILITY_2'), 'E');
  assert.equal(slotKey('ULTIMATE'), 'X');
  assert.equal(slotKey('PASSIVE'), 'P');
  assert.equal(slotKey('ability_1'), undefined);
  assert.equal(slotKey('toString'), undefined);
});
