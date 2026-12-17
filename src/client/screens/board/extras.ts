// The files the Board needs besides the matchup (derive.ts BoardExtras): the map's league baselines and, for a featured
// matchup on its backtest side, the brief frozen at prep time. Both are optional prep outputs, requested only when
// manifest.json lists them. Reads signals: call it while rendering, so the component re-renders when they arrive.
import { baselines } from '../../app/data.ts';
import type { Matchup } from '../../app/matchup.ts';
import { featuredFile } from '../backtest/model.ts';
import type { BoardExtras } from './derive.ts';

export interface LoadedExtras extends BoardExtras {
  /** Nothing is loading any more (the Brief prints only then). */
  settled: boolean;
}

export function boardExtras(m: Matchup): LoadedExtras {
  const s = m.scope;
  const b = baselines(s.map);
  const f = m.index.featured.find((x) => x.home === s.home && x.opp === s.opp && x.map === s.map && x.backtest && (x.side ?? 'def') === s.side);
  const fb = f?.backtest ? featuredFile(f.backtest) : undefined;
  return {
    baselines: b.state === 'ready' ? b.data : undefined,
    featured: fb?.state === 'ready' && fb.data.side === s.side ? fb.data : undefined,
    settled: b.state !== 'loading' && fb?.state !== 'loading',
  };
}
