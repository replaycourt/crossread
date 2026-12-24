// The landing model in one line, for the Board's card and the Brief. Pure; tested in landing.test.ts.
import type { ModelCard } from '../../shared/contract/index.ts';

/** Summary of the landing calibration for the card: thrown/bolt abilities calibrated on their own damage events. */
export function landingSummary(card: ModelCard, hz: 1 | 5 = 5): { pairs: number; abilities: number; p50: [number, number]; p80: [number, number]; outlier?: { name: string; agent: string; p50: number } } | null {
  const own = card.entries.filter((e) => e.hz === hz && e.method === 'calibrated' && e.pairs > 0);
  if (own.length === 0) return null;
  // one ability far off the rest (Raze's rocket) is named instead of stretching the range of all the others
  const sorted = [...own].sort((a, b) => a.p50 - b.p50);
  const last = sorted.at(-1)!;
  const outlier = sorted.length > 2 && last.p50 > 1.5 * sorted.at(-2)!.p50 ? last : undefined;
  const p50 = (outlier ? sorted.slice(0, -1) : sorted).map((e) => e.p50);
  const p80 = own.map((e) => e.p80);
  return {
    pairs: own.reduce((a, e) => a + e.pairs, 0),
    abilities: own.length,
    p50: [Math.min(...p50), Math.max(...p50)],
    p80: [Math.min(...p80), Math.max(...p80)],
    ...(outlier ? { outlier: { name: outlier.name, agent: outlier.agent, p50: outlier.p50 } } : {}),
  };
}
