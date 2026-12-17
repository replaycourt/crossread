// Round phase of a round time t (seconds since the barrier drop), SPEC §5.
import type { Phase } from '../contract/index.ts';

export function phaseOf(t: number): Phase {
  if (t < 0) return 'buy';
  if (t < 15) return '0-15';
  if (t < 30) return '15-30';
  if (t < 60) return '30-60';
  return '60+';
}
