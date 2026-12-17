// The synthetic fixture corpus (SPEC §10): three series in the GRID schema plus matching `meta/` tables.
//   9000001 clean map (haven 13–7)
//   9000002 round restart (round 5 unwound and replayed with the other winner), an isolated `!` kill (round 7) and a
//           `!` cast without `revertedEventId` (round 9, fallback match); GRID-flagged session; lotus 13–11
//   9000003 restarted map (split unwound after 3 rounds, `series-!started-game`), replay won in overtime 14–12, then
//           ascent 13–4 with a mid-map substitution (6 active players)
// Plus meta-only rows that the usable-map rule must reject (not finished, 13–12).
import { FeedBuilder, plannedRound, rng, type FxMap, type FxPlayer, type FxRoundPlan, type FxTeam } from './grid-builder.ts';

const player = (id: string, name: string, agent: string): FxPlayer => ({ id, name, agent });

export const TEAMS: Record<'alpha' | 'bravo' | 'charlie', FxTeam> = {
  alpha: { id: '9101', name: 'FX Alpha', players: [player('91011', 'ace', 'jett'), player('91012', 'bolt', 'sova'), player('91013', 'cairn', 'omen'), player('91014', 'dune', 'killjoy'), player('91015', 'echo', 'kayo')] },
  bravo: { id: '9102', name: 'FX Bravo', players: [player('91021', 'fern', 'raze'), player('91022', 'gale', 'fade'), player('91023', 'haze', 'viper'), player('91024', 'iris', 'cypher'), player('91025', 'jade', 'breach')] },
  charlie: { id: '9103', name: 'FX Charlie', players: [player('91031', 'kite', 'neon'), player('91032', 'lark', 'skye'), player('91033', 'moss', 'astra'), player('91034', 'nova', 'sage'), player('91035', 'opal', 'chamber')] },
};

export const SUB = player('91036', 'pike', 'sage');

const MAPS: Record<string, FxMap> = {
  haven: { name: 'haven', bounds: { min: { x: -3700, y: -14100 }, max: { x: 7450, y: -1800 } }, patch: '12.06' },
  lotus: { name: 'lotus', bounds: { min: { x: 300, y: -5500 }, max: { x: 11000, y: 6550 } }, patch: '12.08' },
  split: { name: 'split', bounds: { min: { x: -3450, y: -10050 }, max: { x: 8300, y: 950 } }, patch: '13.02' },
  ascent: { name: 'ascent', bounds: { min: { x: -4850, y: -11100 }, max: { x: 7550, y: 2200 } }, patch: '13.02' },
};

/** Winner of each round from a score script: 'A' = team 0, 'B' = team 1. */
function winners(script: string): (0 | 1)[] {
  return [...script].map((c) => (c === 'A' ? 0 : 1));
}

/** Attacking team of a round: sides swap after round 12 and before every odd overtime round (as the builder does). */
function attackerOf(round: number, team0StartsAttack: boolean): 0 | 1 {
  let t0Attacks = team0StartsAttack;
  if (round >= 13) t0Attacks = !t0Attacks;
  for (let r = 25; r <= round; r += 2) t0Attacks = !t0Attacks;
  return t0Attacks ? 0 : 1;
}

/** Events of a round attempt the pipeline reads: round start, barrier drop, round won, casts, damage, kills, plant, defuse. */
function neededEvents(p: FxRoundPlan): number {
  return 3 + (p.casts?.length ?? 0) + (p.damage?.length ?? 0) + 2 * (p.throws?.length ?? 0) + (p.kills?.length ?? 0) + (p.plant ? 1 : 0) + (p.defuse ? 1 : 0);
}

export interface FixtureGame {
  gameId: string;
  gameNumber: number;
  map: string;
  startedAt: string;
  teams: [FxTeam, FxTeam];
  team0StartSide: 'attacker' | 'defender';
  /** Final score [team 0, team 1] as meta records it. */
  score: [number, number];
  /** Active players per team on the map (roster rows). */
  active: [FxPlayer[], FxPlayer[]];
  sessionValid: boolean;
  /** In the feed and expected to pass every check. */
  inFeed: boolean;
  finished: boolean;
}

export interface FixtureSeries {
  seriesId: string;
  event: string;
  stage: string;
  scheduledStart: string;
  games: FixtureGame[];
  /** Envelope lines (compact JSON), empty for meta-only series. */
  lines: string[];
  /** Ability supplement lines (JSON objects), empty for meta-only series. */
  supplement: string[];
  expect: {
    /** Round wins per team id per surviving game id. */
    wins: Record<string, Record<string, number>>;
    revertedById: number;
    revertedByMatch: number;
    attemptsDropped: number;
    gamesDropped: number;
    /** Per game id and round number: number of kills that must survive. */
    kills?: Record<string, Record<number, number>>;
    /** Per game id and round number: number of casts that must survive. */
    casts?: Record<string, Record<number, number>>;
    /** Per game id and round number: winner team id. */
    roundWinners?: Record<string, Record<number, string>>;
    /** Per game id: feed round numbers of attempts that are never won (dropped, rounds renumbered). */
    abandoned?: Record<string, number[]>;
  };
}

function plans(seed: number, script: string, team0StartsAttack: boolean): FxRoundPlan[] {
  const rand = rng(seed);
  return winners(script).map((w, i) => plannedRound(rand, w, attackerOf(i + 1, team0StartsAttack)));
}

function cleanSeries(): FixtureSeries {
  const seriesId = '9000001';
  const b = new FeedBuilder(seriesId, '2026-04-15T21:00:00.000Z', 1).feedStart();
  const game = 'fxgame-9000001-1';
  const ps = plans(11, 'AABABAAABAABABAABBAA', true);
  b.startGame(game, MAPS['haven']!, [TEAMS.alpha, TEAMS.bravo], 'attacker');
  for (const p of ps) b.round(p);
  const score = b.scores();
  b.endGame().feedEnd();
  return {
    seriesId, event: 'FX League - Split 1 2026', stage: 'Regular Season', scheduledStart: '2026-04-15T21:00:00Z',
    games: [{ gameId: game, gameNumber: 1, map: 'haven', startedAt: '2026-04-15T21:01:00.000Z', teams: [TEAMS.alpha, TEAMS.bravo], team0StartSide: 'attacker', score, active: [TEAMS.alpha.players, TEAMS.bravo.players], sessionValid: true, inFeed: true, finished: true }],
    lines: b.toLines(),
    supplement: b.toSupplementLines(),
    expect: {
      wins: { [game]: { '9101': score[0], '9102': score[1] } },
      revertedById: 0, revertedByMatch: 0, attemptsDropped: 0, gamesDropped: 0,
      kills: { [game]: Object.fromEntries(ps.map((p, i) => [i + 1, p.kills?.length ?? 0])) },
    },
  };
}

function restartSeries(): FixtureSeries {
  const seriesId = '9000002';
  const b = new FeedBuilder(seriesId, '2026-05-13T22:00:00.000Z', 2).feedStart();
  const game = 'fxgame-9000002-1';
  // 13–11 for team 0 (Bravo).
  const script = 'ABBABAABBAABBABABAABABAA';
  const ps = plans(22, script, false);
  b.startGame(game, MAPS['lotus']!, [TEAMS.bravo, TEAMS.charlie], 'defender');
  const kills: Record<number, number> = {};
  const casts: Record<number, number> = {};
  const roundWinners: Record<number, string> = {};
  ps.forEach((p, i) => {
    const r = i + 1;
    if (r === 5) {
      // First attempt: the other team wins, then a technical restart unwinds it event by event.
      b.round({ ...p, winner: (1 - p.winner) as 0 | 1 }).unwindRound();
    }
    b.round(p);
    kills[r] = p.kills?.length ?? 0;
    casts[r] = (p.casts?.length ?? 0) + (p.throws?.length ?? 0);
    roundWinners[r] = (p.winner === 0 ? TEAMS.bravo : TEAMS.charlie).id;
    if (r === 7) {
      b.revertOne('player-killed-player', 1);
      kills[r]!--;
    }
    if (r === 9) {
      b.revertOne('player-used-ability', 2, false);
      casts[r]!--;
    }
    if (r === 15) {
      // A restart GRID left without rollback events: an attempt that is never won; the feed numbers the replay 17.
      b.round(plannedRound(rng(99), 0, 0), { abandon: true });
    }
  });
  const score = b.scores();
  b.endGame().feedEnd();
  const unwound = neededEvents(ps[4]!);
  return {
    seriesId, event: 'FX League - Split 1 2026', stage: 'Regular Season', scheduledStart: '2026-05-13T22:00:00Z',
    games: [{ gameId: game, gameNumber: 1, map: 'lotus', startedAt: '2026-05-13T22:01:00.000Z', teams: [TEAMS.bravo, TEAMS.charlie], team0StartSide: 'defender', score, active: [TEAMS.bravo.players, TEAMS.charlie.players], sessionValid: false, inFeed: true, finished: true }],
    lines: b.toLines(),
    supplement: b.toSupplementLines(),
    expect: {
      wins: { [game]: { '9102': score[0], '9103': score[1] } },
      // Needed reverts only (casts, damage, kills, plant, defuse, round won, barrier drop, round start) + the round-7 kill.
      revertedById: unwound + 1,
      revertedByMatch: 1,
      attemptsDropped: 1,
      gamesDropped: 0,
      kills: { [game]: kills },
      casts: { [game]: casts },
      roundWinners: { [game]: roundWinners },
      abandoned: { [game]: [16] },
    },
  };
}

function remakeSeries(): FixtureSeries {
  const seriesId = '9000003';
  const b = new FeedBuilder(seriesId, '2026-08-17T18:00:00.000Z', 3).feedStart();
  const lost = 'fxgame-9000003-0';
  const game1 = 'fxgame-9000003-1';
  const game2 = 'fxgame-9000003-2';
  b.startGame(lost, MAPS['split']!, [TEAMS.alpha, TEAMS.charlie], 'attacker');
  const lostPlans = plans(30, 'ABA', true);
  for (const p of lostPlans) b.round(p);
  b.unwindGame();
  // Replay of the map, won in overtime 14–12 by Charlie (team 1).
  const ps1 = plans(31, 'ABABABABABABBABABABABABABB', true);
  b.startGame(game1, MAPS['split']!, [TEAMS.alpha, TEAMS.charlie], 'attacker');
  for (const p of ps1) b.round(p);
  const score1 = b.scores();
  b.endGame();
  // Ascent 13–4 for Alpha; Charlie substitutes nova (index 3) for pike from round 10.
  const ps2 = plans(32, 'AABAAABAAAABAABAA', false);
  b.startGame(game2, MAPS['ascent']!, [TEAMS.alpha, { ...TEAMS.charlie, players: [...TEAMS.charlie.players] }], 'defender');
  ps2.forEach((p, i) => {
    if (i + 1 === 10) b.substitute(1, 3, SUB);
    b.round(p);
  });
  const score2 = b.scores();
  b.endGame().feedEnd();
  const charlieWithSub = [...TEAMS.charlie.players, SUB];
  return {
    seriesId, event: 'Game Changers NA - Fixture Cup 2026', stage: 'Playoffs', scheduledStart: '2026-08-17T18:00:00Z',
    games: [
      { gameId: game1, gameNumber: 1, map: 'split', startedAt: '2026-08-17T18:13:00.000Z', teams: [TEAMS.alpha, TEAMS.charlie], team0StartSide: 'attacker', score: score1, active: [TEAMS.alpha.players, TEAMS.charlie.players], sessionValid: true, inFeed: true, finished: true },
      { gameId: game2, gameNumber: 2, map: 'ascent', startedAt: '2026-08-17T19:30:00.000Z', teams: [TEAMS.alpha, TEAMS.charlie], team0StartSide: 'defender', score: score2, active: [TEAMS.alpha.players, charlieWithSub], sessionValid: true, inFeed: true, finished: true },
    ],
    lines: b.toLines(),
    supplement: b.toSupplementLines(),
    expect: {
      wins: { [game1]: { '9101': score1[0], '9103': score1[1] }, [game2]: { '9101': score2[0], '9103': score2[1] } },
      // The lost game's start and every needed event of its three rounds.
      revertedById: 1 + lostPlans.reduce((n, p) => n + neededEvents(p), 0),
      revertedByMatch: 0,
      attemptsDropped: 3,
      gamesDropped: 1,
    },
  };
}

/** Meta-only maps the usable-map rule must reject. */
function metaOnlySeries(): FixtureSeries {
  const base = (gameNumber: number, score: [number, number], finished: boolean): FixtureGame => ({
    gameId: `fxgame-9000004-${gameNumber}`, gameNumber, map: 'pearl', startedAt: `2026-09-01T1${gameNumber}:00:00.000Z`,
    teams: [TEAMS.alpha, TEAMS.bravo], team0StartSide: 'attacker', score, active: [TEAMS.alpha.players, TEAMS.bravo.players],
    sessionValid: true, inFeed: false, finished,
  });
  return {
    seriesId: '9000004', event: 'FX League - Split 1 2026', stage: 'Regular Season', scheduledStart: '2026-09-01T10:00:00Z',
    games: [base(1, [7, 5], false), base(2, [13, 12], true)],
    lines: [],
    supplement: [],
    expect: { wins: {}, revertedById: 0, revertedByMatch: 0, attemptsDropped: 0, gamesDropped: 0 },
  };
}

export function buildFixtureCorpus(): FixtureSeries[] {
  return [cleanSeries(), restartSeries(), remakeSeries(), metaOnlySeries()];
}

// ------------------------------------------------------------------------------------------------------------------
// meta/ tables in the starter's CSV format

function csv(rows: (string | number)[][]): string {
  return `${rows.map((r) => r.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(',')).join('\n')}\n`;
}

export function metaCsvFiles(corpus: readonly FixtureSeries[]): Record<string, string> {
  const series: (string | number)[][] = [['series_id', 'event', 'stage', 'scheduled_start', 'teams', 'file', 'ability_supplement']];
  const games: (string | number)[][] = [['title', 'series_id', 'game_id', 'game_number', 'map', 'patch', 'started_at', 'finished', 'winner_team_id', 'team1_id', 'team1_name', 'team1_side', 'team1_score', 'team2_id', 'team2_name', 'team2_side', 'team2_score', 'session', 'session_valid']];
  const rosters: (string | number)[][] = [['title', 'series_id', 'game_id', 'game_number', 'team_id', 'team_name', 'side', 'player_id', 'player_name', 'character_id', 'character_name', 'participation_status', 'session']];
  const teams = new Map<string, FxTeam>();
  const players = new Map<string, FxPlayer>();
  for (const s of corpus) {
    const [t1, t2] = s.games[0]!.teams;
    series.push([s.seriesId, s.event, s.stage, s.scheduledStart, `${t1.name} vs ${t2.name}`, `val/events_${s.seriesId}_grid.jsonl.zst`, s.lines.length ? `val-ability-supplements/${s.seriesId}.jsonl.zst` : '']);
    for (const g of s.games) {
      const other = g.team0StartSide === 'attacker' ? 'defender' : 'attacker';
      const winner = g.score[0] > g.score[1] ? g.teams[0].id : g.teams[1].id;
      const patch = Object.values(MAPS).find((m) => m.name === g.map)?.patch ?? '12.00';
      games.push(['val', s.seriesId, g.gameId, g.gameNumber, g.map, patch, g.startedAt, g.finished ? 'True' : 'False', g.finished ? winner : '', g.teams[0].id, g.teams[0].name, g.team0StartSide, g.score[0], g.teams[1].id, g.teams[1].name, other, g.score[1], 1, g.sessionValid ? 'True' : 'False']);
      g.teams.forEach((t, ti) => {
        teams.set(t.id, t);
        for (const p of g.active[ti]!) {
          players.set(p.id, p);
          rosters.push(['val', s.seriesId, g.gameId, g.gameNumber, t.id, t.name, ti === 0 ? g.team0StartSide : other, p.id, p.name, `fxagent-${p.agent}`, p.agent[0]!.toUpperCase() + p.agent.slice(1), 'active', 1]);
        }
      });
    }
  }
  const teamRows: (string | number)[][] = [['title', 'team_id', 'name', 'other_names', 'series_count', 'events', 'first_seen', 'last_seen']];
  for (const t of teams.values()) teamRows.push(['val', t.id, t.name, '', 1, 'FX League - Split 1 2026', '2026-04-15T21:00:00Z', '2026-09-01T10:00:00Z']);
  const playerRows: (string | number)[][] = [['title', 'player_id', 'name', 'other_names', 'latest_team_id', 'latest_team_name', 'team_ids', 'series_count', 'first_seen', 'last_seen']];
  for (const p of players.values()) {
    const team = [...teams.values()].find((t) => t.players.includes(p) || (p === SUB && t.id === TEAMS.charlie.id))!;
    playerRows.push(['val', p.id, p.name, '', team.id, team.name, team.id, 1, '2026-04-15T21:00:00Z', '2026-09-01T10:00:00Z']);
  }
  return {
    'val/series.csv': csv(series),
    'meta/games.csv': csv(games),
    'meta/rosters.csv': csv(rosters),
    'meta/teams.csv': csv(teamRows),
    'meta/players.csv': csv(playerRows),
  };
}

/** A feed as a JSON array with one compact envelope per line (valid JSON, diffable, never `.jsonl`). */
export function feedFileText(lines: readonly string[]): string {
  return `[\n${lines.join(',\n')}\n]\n`;
}

export function linesFromFeedFile(text: string): string[] {
  return (JSON.parse(text) as unknown[]).map((e) => JSON.stringify(e));
}
