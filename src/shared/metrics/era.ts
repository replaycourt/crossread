// Roster era (SPEC §3). For team T and a reference time t_ref, the lineup L = active players of T's latest map before
// t_ref. A map before t_ref is "in era" when at least 4 of its active players are in L (one substitute allowed; maps
// with 6–7 active players after a mid-map substitution count their whole active set). Era start = the earliest
// in-era map of the unbroken run back from t_ref.

export interface EraMap {
  /** Any stable key of the map (e.g. `<seriesId>:<gameNumber>`). */
  key: string;
  /** Map start, ISO UTC (sortable). */
  date: string;
  /** Active player ids of T on this map. */
  players: readonly string[];
}

/** 'current' = at least 4 of the lineup (default), 'exact' = the same set of players, 'all' = every map. */
export type EraMode = 'current' | 'exact' | 'all';

export const ERA_MIN_SHARED = 4;

export interface Era {
  /** Active players of the latest map before t_ref (empty when there is none). */
  lineup: string[];
  /** Keys of the maps before t_ref that pass the mode, oldest first. */
  inEra: string[];
  /** Maps before t_ref that fail the mode, oldest first. */
  excluded: string[];
  /** Date of the earliest map of the unbroken in-era run back from t_ref (undefined without maps). */
  eraStart: string | undefined;
}

export function sharedCount(players: readonly string[], lineup: ReadonlySet<string>): number {
  let n = 0;
  for (const p of players) if (lineup.has(p)) n++;
  return n;
}

function passes(players: readonly string[], lineup: ReadonlySet<string>, mode: EraMode): boolean {
  if (mode === 'all') return true;
  if (mode === 'exact') return players.length === lineup.size && sharedCount(players, lineup) === lineup.size;
  return sharedCount(players, lineup) >= ERA_MIN_SHARED;
}

function byDateThenKey(a: EraMap, b: EraMap): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

/**
 * Roster era of a team's maps relative to `before` (exclusive, ISO UTC). Without `before`, every map counts and the
 * reference is the latest map ("now").
 */
export function rosterEra(maps: readonly EraMap[], mode: EraMode = 'current', before?: string): Era {
  const prior = maps.filter((m) => before === undefined || m.date < before).toSorted(byDateThenKey);
  const latest = prior.at(-1);
  if (!latest) return { lineup: [], inEra: [], excluded: [], eraStart: undefined };
  const lineup = new Set(latest.players);
  const inEra: string[] = [];
  const excluded: string[] = [];
  for (const m of prior) {
    if (passes(m.players, lineup, mode)) inEra.push(m.key);
    else excluded.push(m.key);
  }
  let eraStart = latest.date;
  for (let i = prior.length - 1; i >= 0; i--) {
    const m = prior[i]!;
    if (!passes(m.players, lineup, mode)) break;
    eraStart = m.date;
  }
  return { lineup: [...latest.players], inEra, excluded, eraStart };
}
