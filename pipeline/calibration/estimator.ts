// Landing estimate of one cast (SPEC §6.2) from the ability's kind and the calibrations:
// thrown/bolt → calibrated (own damage pairs) or borrowed (same trajectory class) point with the source's held-out
// P50/P80 as halo; 1 Hz casts without their own calibration borrow the 5 Hz one (drawn dashed); placed → fixed
// distance along the aim; wall → line of nominal length along the heading (lx, ly = far end); everything else →
// cast spot only ('none'), never a fake point.
import type { LandingMethod } from '../../src/shared/contract/index.ts';
import { estimateLanding, type AbilityCalibration } from './landing.ts';

export interface AbilityKindInfo {
  kind: 'thrown' | 'bolt' | 'placed' | 'wall' | 'map-targeted' | 'self' | 'travelling';
  lengthCm?: number;
  placeCm?: number;
  calibration?: 'self' | { borrow: string };
}

export interface Landing {
  lx?: number;
  ly?: number;
  r50?: number;
  r80?: number;
  method: LandingMethod;
  /** Calibration used (ability id), for the model card. */
  source?: string;
}

export interface Aim {
  x: number;
  y: number;
  vx: number;
  vy: number;
  vz: number;
}

export class LandingEstimator {
  private readonly byKey: Map<string, AbilityCalibration>;
  private readonly info: (ability: string) => AbilityKindInfo | undefined;

  constructor(calibrations: readonly AbilityCalibration[], info: (ability: string) => AbilityKindInfo | undefined) {
    this.byKey = new Map(calibrations.map((c) => [`${c.ability}|${c.hz}`, c]));
    this.info = info;
  }

  /** The calibration a thrown/bolt ability uses at a rate, and whether it is its own. */
  calibrationFor(ability: string, hz: 1 | 5): { cal: AbilityCalibration; method: 'calibrated' | 'borrowed' } | undefined {
    const info = this.info(ability);
    if (!info || (info.kind !== 'thrown' && info.kind !== 'bolt') || !info.calibration) return undefined;
    const source = info.calibration === 'self' ? ability : info.calibration.borrow;
    const own = this.byKey.get(`${source}|${hz}`);
    if (own?.calibrated) return { cal: own, method: source === ability ? 'calibrated' : 'borrowed' };
    if (hz === 1) {
      const five = this.byKey.get(`${source}|5`);
      if (five?.calibrated) return { cal: five, method: 'borrowed' };
    }
    return undefined;
  }

  estimate(ability: string, hz: 1 | 5, aim: Aim | undefined): Landing {
    const info = this.info(ability);
    if (!info || !aim) return { method: 'none' };
    const n = Math.hypot(aim.vx, aim.vy);
    if (n < 1e-6) return { method: 'none' };
    const ux = aim.vx / n;
    const uy = aim.vy / n;
    switch (info.kind) {
      case 'thrown':
      case 'bolt': {
        const c = this.calibrationFor(ability, hz);
        if (!c) return { method: 'none' };
        const p = estimateLanding(c.cal.model, aim.x, aim.y, aim.vx, aim.vy, aim.vz);
        if (!p) return { method: 'none' };
        return { lx: p.x, ly: p.y, r50: c.cal.p50, r80: c.cal.p80, method: c.method, source: c.cal.ability };
      }
      case 'placed':
        return info.placeCm ? { lx: aim.x + ux * info.placeCm, ly: aim.y + uy * info.placeCm, method: 'placed' } : { method: 'none' };
      case 'wall':
        return info.lengthCm ? { lx: aim.x + ux * info.lengthCm, ly: aim.y + uy * info.lengthCm, method: 'wall' } : { method: 'none' };
      default:
        return { method: 'none' };
    }
  }
}
