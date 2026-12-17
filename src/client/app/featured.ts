// Featured matchups (index.featured) as one-click presets for the picker and the help sheet: who plays whom on which
// map, their side, and a one-line hook made only from index data (the home team's result on that map against them,
// and whether a frozen-brief backtest exists). Pure (no DOM); tested in featured.test.ts.
import type { Index, MapId, Side } from '../../shared/contract/index.ts';
import { fmtDate, mapName } from '../ui/format.ts';

export interface FeaturedItem {
  /** "<home>-<opp>-<map>" (stable key). */
  id: string;
  home: string;
  opp: string;
  map: MapId;
  /** The opponent's side the view opens on. */
  side: Side;
  homeName: string;
  oppName: string;
  /** "Haven". */
  mapLabel: string;
  /** "They defend · lost 9–13 on 20 Jul 2026 · frozen-brief backtest" ("(rematch)" after the date when they had met on this map before). */
  hook: string;
  /** Game key of the backtest target, when the matchup has one. */
  backtest?: string;
}

/** "They defend" / "They attack". */
export function theirSideText(side: Side): string {
  return side === 'def' ? 'They defend' : 'They attack';
}

/** The hook of one featured matchup, from the index only (no numbers the index does not hold). */
export function featuredHook(index: Pick<Index, 'meetings'>, f: Index['featured'][number]): string {
  const side = f.side ?? 'def';
  const parts = [theirSideText(side)];
  const met = (index.meetings ?? [])
    .filter((m) => m.home === f.home && m.opp === f.opp && m.map === f.map)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  // the map the backtest scores, else the latest meeting on this map
  const shown = (f.backtest ? met.find((m) => m.key === f.backtest) : undefined) ?? met[0];
  if (shown) {
    const [us, them] = shown.result;
    const verb = us > them ? 'won' : us < them ? 'lost' : 'drew';
    // an earlier meeting on this map makes it a rematch
    const rematch = met.some((m) => m.date < shown.date);
    parts.push(`${verb} ${us}–${them} on ${fmtDate(shown.date)}${rematch ? ' (rematch)' : ''}`);
  } else {
    parts.push(`first meeting on ${mapName(f.map)}`);
  }
  if (f.backtest) parts.push('frozen-brief backtest');
  return parts.join(' · ');
}

/** Every featured matchup whose two teams are in the index, in index order. */
export function featuredItems(index: Pick<Index, 'featured' | 'meetings' | 'teams'>): FeaturedItem[] {
  const names = new Map(index.teams.map((t) => [t.id, t.name]));
  const out: FeaturedItem[] = [];
  for (const f of index.featured ?? []) {
    const homeName = names.get(f.home);
    const oppName = names.get(f.opp);
    if (!homeName || !oppName) continue;
    out.push({
      id: `${f.home}-${f.opp}-${f.map}`,
      home: f.home, opp: f.opp, map: f.map, side: f.side ?? 'def',
      homeName, oppName, mapLabel: mapName(f.map),
      hook: featuredHook(index, f),
      ...(f.backtest ? { backtest: f.backtest } : {}),
    });
  }
  return out;
}

/** Is this featured matchup the one in view (home, opponent, map and side)? */
export function isCurrent(item: FeaturedItem, s: { home: string; opp: string; map: string; side: Side }): boolean {
  return item.home === s.home && item.opp === s.opp && item.map === s.map && item.side === s.side;
}
