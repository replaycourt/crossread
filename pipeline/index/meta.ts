// Loads the starter's index tables (`val/series.csv`, `meta/*.csv`, VALORANT rows only) into typed rows.
// Reads only from the data directory (STL_DATA_DIR); nothing is copied (SPEC §8).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { field, parseCsv, type CsvRow } from '../lib/csv.ts';

export interface SeriesRow {
  seriesId: string;
  event: string;
  stage: string;
  scheduledStart: string;
  teams: string;
  /** Feed path relative to the data dir. */
  file: string;
  /** Supplement path relative to the data dir, '' when there is none. */
  supplement: string;
}

export interface GameTeam {
  id: string;
  name: string;
  side: string;
  score: number;
}

export interface GameRow {
  seriesId: string;
  gameId: string;
  gameNumber: number;
  map: string;
  patch: string;
  startedAt: string;
  finished: boolean;
  winnerTeamId: string;
  team1: GameTeam;
  team2: GameTeam;
  session: number;
  sessionValid: boolean;
}

export interface RosterRow {
  seriesId: string;
  gameId: string;
  gameNumber: number;
  teamId: string;
  teamName: string;
  side: string;
  playerId: string;
  playerName: string;
  characterName: string;
  active: boolean;
  session: number;
}

export interface TeamRow {
  teamId: string;
  name: string;
  otherNames: string;
  events: string;
  firstSeen: string;
  lastSeen: string;
}

export interface PlayerRow {
  playerId: string;
  name: string;
}

export interface MetaTables {
  series: SeriesRow[];
  games: GameRow[];
  rosters: RosterRow[];
  teams: TeamRow[];
  players: PlayerRow[];
  /** Rows with a wrong field count, per file (should be 0). */
  badRows: Record<string, number>;
}

function readTable(dataDir: string, rel: string, badRows: Record<string, number>): CsvRow[] {
  const { rows, bad } = parseCsv(readFileSync(join(dataDir, rel), 'utf8'));
  badRows[rel] = bad;
  return rows;
}

const isVal = (r: CsvRow) => r['title'] === undefined || r['title'] === 'val';
const bool = (v: string) => v === 'True' || v === 'true';

export function loadMeta(dataDir: string): MetaTables {
  const badRows: Record<string, number> = {};
  const series = readTable(dataDir, 'val/series.csv', badRows).map((r) => ({
    seriesId: field(r, 'series_id'),
    event: field(r, 'event'),
    stage: field(r, 'stage'),
    scheduledStart: field(r, 'scheduled_start'),
    teams: field(r, 'teams'),
    file: field(r, 'file'),
    supplement: field(r, 'ability_supplement'),
  }));
  const team = (r: CsvRow, n: 1 | 2): GameTeam => ({
    id: field(r, `team${n}_id`),
    name: field(r, `team${n}_name`),
    side: field(r, `team${n}_side`),
    score: Number(field(r, `team${n}_score`)),
  });
  const games = readTable(dataDir, 'meta/games.csv', badRows).filter(isVal).map((r) => ({
    seriesId: field(r, 'series_id'),
    gameId: field(r, 'game_id'),
    gameNumber: Number(field(r, 'game_number')),
    map: field(r, 'map'),
    patch: field(r, 'patch'),
    startedAt: field(r, 'started_at'),
    finished: bool(field(r, 'finished')),
    winnerTeamId: field(r, 'winner_team_id'),
    team1: team(r, 1),
    team2: team(r, 2),
    session: Number(field(r, 'session')),
    sessionValid: bool(field(r, 'session_valid')),
  }));
  const rosters = readTable(dataDir, 'meta/rosters.csv', badRows).filter(isVal).map((r) => ({
    seriesId: field(r, 'series_id'),
    gameId: field(r, 'game_id'),
    gameNumber: Number(field(r, 'game_number')),
    teamId: field(r, 'team_id'),
    teamName: field(r, 'team_name'),
    side: field(r, 'side'),
    playerId: field(r, 'player_id'),
    playerName: field(r, 'player_name'),
    characterName: field(r, 'character_name'),
    active: field(r, 'participation_status') === 'active',
    session: Number(field(r, 'session')),
  }));
  const teams = readTable(dataDir, 'meta/teams.csv', badRows).filter(isVal).map((r) => ({
    teamId: field(r, 'team_id'),
    name: field(r, 'name'),
    otherNames: field(r, 'other_names'),
    events: field(r, 'events'),
    firstSeen: field(r, 'first_seen'),
    lastSeen: field(r, 'last_seen'),
  }));
  const players = readTable(dataDir, 'meta/players.csv', badRows).filter(isVal).map((r) => ({
    playerId: field(r, 'player_id'),
    name: field(r, 'name'),
  }));
  return { series, games, rosters, teams, players, badRows };
}
