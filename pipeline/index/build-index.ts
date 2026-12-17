// Corpus index (DATA §13 step 1): usable maps, rosters per game, circuits, scopes, roster eras, and the client's
// `data/index.json` (SPEC §4.2). Pure functions over the loaded meta tables.
import { isMapId, type FeaturedMatchup, type Index, type IndexTeam, type MapId, type Meeting, type TeamMapDepth } from '../../src/shared/contract/index.ts';
import { rosterEra, type EraMap } from '../../src/shared/metrics/era.ts';
import type { GameRow, MetaTables, RosterRow, SeriesRow } from './meta.ts';
import { gameKey, unusableReason, type UnusableReason } from './usable.ts';

export type Scope = 'cloud9' | 'all';

/** Circuit = event name before " - " ("Game Changers NA - Split 2 2026" → "Game Changers NA"). */
export function circuitOf(event: string): string {
  const i = event.indexOf(' - ');
  return (i < 0 ? event : event.slice(0, i)).trim();
}

/**
 * Hosted-demo scope (SPEC §8.2): every team of Game Changers NA 2025–26, VCT Americas 2025 and Masters Toronto.
 * 'all' = the whole corpus (local mode).
 */
export function inScope(scope: Scope, event: string): boolean {
  if (scope === 'all') return true;
  const circuit = circuitOf(event);
  return circuit === 'Game Changers NA' || circuit === 'VCT Americas' || event === 'VALORANT Masters - Masters Toronto';
}

export interface CorpusIndex {
  meta: MetaTables;
  seriesById: Map<string, SeriesRow>;
  usable: GameRow[];
  unusable: { game: GameRow; reason: UnusableReason }[];
  rostersByGame: Map<string, RosterRow[]>;
}

export function buildCorpus(meta: MetaTables): CorpusIndex {
  const seriesById = new Map(meta.series.map((s) => [s.seriesId, s]));
  const usable: GameRow[] = [];
  const unusable: CorpusIndex['unusable'] = [];
  for (const g of meta.games) {
    const reason = unusableReason(g);
    if (reason) unusable.push({ game: g, reason });
    else usable.push(g);
  }
  const rostersByGame = new Map<string, RosterRow[]>();
  for (const r of meta.rosters) {
    const list = rostersByGame.get(r.gameId);
    if (list) list.push(r);
    else rostersByGame.set(r.gameId, [r]);
  }
  return { meta, seriesById, usable, unusable, rostersByGame };
}

export function activePlayers(corpus: CorpusIndex, gameId: string, teamId: string): RosterRow[] {
  return (corpus.rostersByGame.get(gameId) ?? []).filter((r) => r.teamId === teamId && r.active);
}

export function usableInScope(corpus: CorpusIndex, scope: Scope): GameRow[] {
  return corpus.usable.filter((g) => inScope(scope, corpus.seriesById.get(g.seriesId)?.event ?? ''));
}

function teamMaps(games: readonly GameRow[]): Map<string, GameRow[]> {
  const byTeam = new Map<string, GameRow[]>();
  for (const g of games) {
    for (const t of [g.team1, g.team2]) {
      const list = byTeam.get(t.id);
      if (list) list.push(g);
      else byTeam.set(t.id, [g]);
    }
  }
  return byTeam;
}

/** The featured matchups (SPEC §2.5, §7.5): home team, map and the date of the backtest target (UTC day ± 1). */
export const FEATURED: readonly { home: string; map: MapId; date: string }[] = [
  { home: '3429', map: 'haven', date: '2026-07-20' }, // Cloud9 GC vs FlyQuest Red (hero)
  { home: '3429', map: 'split', date: '2026-08-04' }, // Cloud9 GC vs :3
  { home: '3429', map: 'split', date: '2026-08-17' }, // Cloud9 GC vs SEN Otters
  { home: '79', map: 'lotus', date: '2025-08-22' }, // Cloud9 vs Sentinels
  { home: '79', map: 'lotus', date: '2025-08-17' }, // Cloud9 vs G2
];

const DAY_MS = 86_400_000;

export function resolveFeatured(games: readonly GameRow[]): FeaturedMatchup[] {
  const out: FeaturedMatchup[] = [];
  for (const f of FEATURED) {
    const day = Date.parse(`${f.date}T12:00:00Z`);
    const g = games
      .filter((x) => x.map === f.map && (x.team1.id === f.home || x.team2.id === f.home))
      .filter((x) => Math.abs(Date.parse(x.startedAt) - day) <= 1.5 * DAY_MS)
      .sort((a, b) => Math.abs(Date.parse(a.startedAt) - day) - Math.abs(Date.parse(b.startedAt) - day))[0];
    if (!g) continue;
    const opp = g.team1.id === f.home ? g.team2.id : g.team1.id;
    // `side` is filled by prep from the opponent's shard (round 1 of the target map); meta `teamN_side` is the side
    // at the end of the map, not the starting side.
    out.push({ home: f.home, opp, map: f.map, backtest: gameKey(g) });
  }
  return out;
}

/**
 * Series of the scope whose feed file exists (A-1/E-4): a partial clone or the fixture's meta-only series must not stop
 * the pipeline; the skipped ones are counted and their maps stay out of the usable set.
 */
export function seriesWithFeeds(
  series: readonly SeriesRow[], scope: Scope, exists: (relPath: string) => boolean,
): { series: SeriesRow[]; skipped: SeriesRow[] } {
  const inScopeSeries = series.filter((s) => inScope(scope, s.event));
  const kept: SeriesRow[] = [];
  const skipped: SeriesRow[] = [];
  for (const s of inScopeSeries) (exists(s.file) ? kept : skipped).push(s);
  return { series: kept, skipped };
}

/** Home teams of the app: Cloud9 (VCT 2025) and Cloud9 GC. */
export const HOME_TEAMS: readonly string[] = ['79', '3429'];

/** Every usable map of the home teams, newest first (D-2). */
export function meetingsOf(games: readonly GameRow[]): Meeting[] {
  const out: Meeting[] = [];
  for (const g of games) {
    if (!isMapId(g.map)) continue;
    for (const [home, opp] of [[g.team1, g.team2], [g.team2, g.team1]] as const) {
      if (!HOME_TEAMS.includes(home.id)) continue;
      out.push({ home: home.id, opp: opp.id, map: g.map, date: g.startedAt, key: gameKey(g), result: [home.score, opp.score] });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.key.localeCompare(b.key)));
}

export interface IndexOptions {
  scope: Scope;
  builtAt: string;
  starterSha: string;
}

export function buildContractIndex(corpus: CorpusIndex, options: IndexOptions): Index {
  const games = usableInScope(corpus, options.scope);
  const teamName = new Map(corpus.meta.teams.map((t) => [t.teamId, t.name]));
  const playerName = new Map(corpus.meta.players.map((p) => [p.playerId, p.name]));
  const teams: IndexTeam[] = [];
  for (const [teamId, maps] of teamMaps(games)) {
    const eraMaps: EraMap[] = maps.map((g) => ({
      key: gameKey(g),
      date: g.startedAt,
      players: activePlayers(corpus, g.gameId, teamId).map((r) => r.playerId),
    }));
    const era = rosterEra(eraMaps);
    const inEra = new Set(era.inEra);
    const latest = maps.reduce((a, b) => (b.startedAt > a.startedAt ? b : a));
    const depth: Partial<Record<MapId, TeamMapDepth>> = {};
    for (const g of maps) {
      if (!isMapId(g.map)) continue;
      const d = (depth[g.map] ??= { all: 0, era: 0, rounds: 0 });
      d.all++;
      if (inEra.has(gameKey(g))) d.era++;
      d.rounds += g.team1.score + g.team2.score;
    }
    teams.push({
      id: teamId,
      name: teamName.get(teamId) ?? (latest.team1.id === teamId ? latest.team1.name : latest.team2.name),
      circuit: circuitOf(corpus.seriesById.get(latest.seriesId)?.event ?? ''),
      lineup: era.lineup.map((id) => ({ id, name: playerName.get(id) ?? id })),
      eraStart: era.eraStart ?? latest.startedAt,
      maps: depth,
    });
  }
  teams.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return {
    builtAt: options.builtAt,
    starterSha: options.starterSha,
    scope: options.scope,
    teams,
    featured: resolveFeatured(games),
    meetings: meetingsOf(games),
  };
}
