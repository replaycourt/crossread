// The client contract (SPEC §4.2): the shapes of every file `npm run prep` writes to public/data/ and the app reads.
// Owned by the lead; other agents propose changes in proposals/<agent>.md. Status: draft (M0), frozen at M1.
//
// Rules that hold for every shard:
// - Positions are GRID world centimetres (x, y; the supplement adds z), rounded to 0.5 m (50 cm) in shards.
// - Round time t = seconds since the barrier drop (`round-ended-freezetime`); buy-phase events have t < 0.
// - No GRID event ids, envelope ids or full states (FORBIDDEN_KEYS); game keys are `<seriesId>:<gameNumber>`.
// - Player names are in-game nicknames from `meta/`; nothing else about a person.

/** The 13 VALORANT maps of the corpus (DATA §1), lower case as in GRID `map.name` and `meta/games.csv`. */
export const MAP_IDS = [
  'abyss', 'ascent', 'bind', 'breeze', 'corrode', 'fracture', 'haven', 'icebox', 'lotus', 'pearl', 'split', 'summit', 'sunset',
] as const;
export type MapId = (typeof MAP_IDS)[number];

export function isMapId(value: string): value is MapId {
  return (MAP_IDS as readonly string[]).includes(value);
}

/** Attack or defence, from the barrier-drop full state (`attacker` → 'atk', `defender` → 'def'). */
export type Side = 'atk' | 'def';

/** How a round ended. GRID `winType`: opponentEliminated → 'elim', bombDefused → 'defuse', bombExploded → 'boom', timeExpired → 'time'. */
export type WinType = 'elim' | 'defuse' | 'boom' | 'time';

/** Team buy at the barrier drop (thresholds in src/shared/metrics/buy.ts, SPEC §4.3). */
export type BuyType = 'pistol' | 'eco' | 'force' | 'full';

/** Bomb site. '?' = the plant is within 5 m of equal distance to two sites (DATA §7). */
export type Site = 'A' | 'B' | 'C';

/**
 * Map zone = a valorant-api callout as "<superRegionName> <regionName>", e.g. "A Long", "Mid Courtyard",
 * "Attacker Side Spawn"; unique per map. Its super-region is `MapGeometry.callouts[].region`.
 */
export type Zone = string;

/** Ability key as players say it: C (GRENADE), Q (ABILITY_1), E (ABILITY_2), X (ULTIMATE), P (PASSIVE, Astra's stars). */
export type Slot = 'C' | 'Q' | 'E' | 'X' | 'P';

/**
 * Where a cast's landing point comes from (SPEC §6.2): 'calibrated' and 'borrowed' thrown/bolt estimates, 'placed'
 * (short fixed distance along the aim), 'wall' (line along the heading), 'none' (map-targeted, self, travelling:
 * cast spot only, never a fake point).
 */
export type LandingMethod = 'calibrated' | 'borrowed' | 'placed' | 'wall' | 'none';

export interface Point2 { x: number; y: number }

/** GRID `map.bounds` in world cm. Positions outside are dropped (DATA §4). */
export interface Box { min: Point2; max: Point2 }

export interface PlayerRef {
  /** GRID player id (string, as in `meta/players.csv`). */
  id: string;
  /** In-game nickname (most recent, `meta/players.csv`). */
  name: string;
}

/**
 * Column-oriented table: one array per field, all of equal length. Optional fields become nullable columns.
 * Row count = length of any required column.
 */
export type Columns<T extends object> = {
  [K in keyof T]-?: undefined extends T[K] ? Array<Exclude<T[K], undefined> | null> : Array<T[K]>;
};

// ---------------------------------------------------------------------------------------------------------------
// data/index.json

export interface TeamMapDepth {
  /** Usable maps of the team on this map (all eras). */
  all: number;
  /** Usable maps in the current roster era (SPEC §3). */
  era: number;
  /** Usable rounds on this map (all eras). */
  rounds: number;
}

export interface IndexTeam {
  id: string;
  name: string;
  /** Circuit of the team's latest map, from the event name before " - " (e.g. "Game Changers NA", "VCT Americas"). */
  circuit: string;
  /** Active players of the team's latest map (the current lineup, SPEC §3). */
  lineup: PlayerRef[];
  /** Date (ISO, UTC) of the earliest in-era map in the unbroken run back from the latest map. */
  eraStart: string;
  maps: Partial<Record<MapId, TeamMapDepth>>;
}

export interface FeaturedMatchup {
  home: string;
  opp: string;
  map: MapId;
  /** Game key `<seriesId>:<gameNumber>` of the backtest target, if this matchup has one. */
  backtest?: string;
  /** The opponent's side the view opens on and the backtest scores: its round-1 side in the target map (B-2, D-1). */
  side?: Side;
}

/** One map of a home team (Cloud9 79, Cloud9 GC 3429) against an opponent (D-2: picker sort by last meeting). */
export interface Meeting {
  home: string;
  opp: string;
  map: MapId;
  /** Map start, ISO UTC. */
  date: string;
  key: string;
  /** [home, opponent] final score. */
  result: [number, number];
}

export interface Index {
  builtAt: string;
  starterSha: string;
  scope: 'cloud9' | 'all';
  teams: IndexTeam[];
  featured: FeaturedMatchup[];
  /** Every usable map of the home teams in scope, newest first. */
  meetings: Meeting[];
}

// ---------------------------------------------------------------------------------------------------------------
// data/maps/<map>.json

export interface MapGeometry {
  map: MapId;
  bounds: Box;
  /** valorant-api minimap transform: u = y·xMul + xAdd, v = x·(−xMul) + yAdd (DATA §4). */
  transform: { xMul: number; xAdd: number; yAdd: number };
  /**
   * Rings in world cm, simplified to 0.3 m: outer rings counter-clockwise (y up), each followed by its holes
   * (clockwise). Drawn from recorded positions, no game art.
   */
  outline: number[][][];
  /** Series whose recorded positions drew the outline; under 10 the outline is thin (wider smoothing): label it. */
  outlineSeries: number;
  /** In-bounds recorded positions that filled the occupancy raster (B-3: "drawn from N recorded positions"). */
  outlinePositions: number;
  callouts: { name: Zone; region: 'A' | 'B' | 'C' | 'Mid' | 'Atk' | 'Def'; x: number; y: number }[];
  sites: { site: Site; x: number; y: number }[];
}

// ---------------------------------------------------------------------------------------------------------------
// data/t/<teamId>/<map>.json

export interface ShardGame {
  /** `<seriesId>:<gameNumber>`. */
  key: string;
  /** Map start, ISO UTC. */
  date: string;
  opp: string;
  oppName: string;
  patch: string;
  /** Nicknames of this team's active players on the map. */
  lineup: string[];
  /** Agent of each lineup entry on this map (official agent name, lower case as GRID writes it). */
  agents: string[];
  /** [this team, opponent] final score. */
  result: [number, number];
  startSide: Side;
  /** GRID marked the session invalid (`session_valid = False`); usable, never a backtest target. */
  flagged: boolean;
  /** Ability supplement sampling rate: 5 Hz (GC, Masters) or 1 Hz (VCT Americas 2025). */
  supplementHz: 1 | 5;
  /**
   * Circuit of the map's event (same rule as `IndexTeam.circuit`: event name before " - "), the group key of the
   * league baselines together with the patch major. Added in 0.3.1; absent in older shards (fall back to the team's
   * circuit).
   */
  circuit?: string;
}

export interface ShardFirstKill {
  t: number; by: 'us' | 'them'; killer: string; victim: string; weapon: string;
  /** Killer and victim positions (absent in the rare events without one); zone of the victim. */
  kx?: number; ky?: number; vx?: number; vy?: number; zone?: Zone;
}

export interface ShardRound {
  /** Index into `games`. */
  g: number;
  /** Round number within the map, 1-based. */
  r: number;
  side: Side;
  won: boolean;
  winType: WinType;
  buy: BuyType;
  oppBuy: BuyType;
  fk?: ShardFirstKill;
  /** This team's first enemy contact (SPEC §4.3). */
  contact?: { t: number; x: number; y: number; zone: Zone };
  plant?: { t: number; site: Site | '?'; x: number; y: number; by: string };
  /** Nicknames holding an Operator at the barrier drop. */
  opHolders: string[];
}

export interface ShardCast {
  /** Index into `rounds`. */
  round: number;
  t: number; player: string; agent: string; ability: string; slot: Slot;
  /** Cast position: supplement 3D position when joined, else the GRID event position (no z). */
  cx: number; cy: number; cz?: number;
  /** Degrees; heading = atan2(view.y, view.x) in the GRID frame, pitch = asin(view.z); absent without supplement. */
  heading?: number; pitch?: number;
  /** For 'wall', (lx, ly) is the far end of the wall line from (cx, cy). */
  lx?: number; ly?: number;
  /** Landing error radii in cm (hold-out P50 / P80 of the ability's calibration). */
  r50?: number; r80?: number;
  method: LandingMethod;
  /**
   * Zone of the point the cast acts on (B-1, C-4): the landing estimate ('calibrated', 'borrowed', 'placed'), the
   * midpoint of the wall line ('wall'), else the cast spot ('none'). Computed before rounding to 0.5 m.
   */
  zone: Zone;
}

export interface ShardKill {
  /** Index into `rounds`. */
  round: number;
  t: number; killer: string; victim: string; weapon: string;
  kx?: number; ky?: number; vx?: number; vy?: number;
  killerTeam: 'us' | 'them';
}

export interface TeamMapShard {
  team: string;
  map: MapId;
  games: ShardGame[];
  rounds: ShardRound[];
  casts: Columns<ShardCast>;
  kills: Columns<ShardKill>;
}

// ---------------------------------------------------------------------------------------------------------------
// data/model-card.json (SPEC §6.3)

export interface ModelCardEntry {
  ability: string;
  name: string;
  agent: string;
  kind: string;
  /** Supplement sampling rate the entry was measured on. */
  hz: 1 | 5;
  /** Cast–victim pairs and series behind the numbers. */
  pairs: number;
  series: number;
  /** Held-out landing error, cm (series-grouped folds). */
  p50: number;
  p80: number;
  /** "At the caster" error, cm. */
  baselineP50: number;
  /** What the shards use for this ability at this rate. */
  method: LandingMethod;
  /** Ability whose calibration is borrowed (method 'borrowed'). */
  borrowFrom?: string;
}

export interface ModelCard {
  builtAt: string;
  entries: ModelCardEntry[];
}

// ---------------------------------------------------------------------------------------------------------------
// data/baselines/<map>.json: league rates (SPEC §5 M14): ranking, and since 0.3.1 the league rate shown next to a habit
// (other teams only: the client subtracts the team's own rounds, src/shared/metrics/league.ts)

/** [n, N]. */
export type Count = [number, number];

/** Round phases (SPEC §5): buy phase (t < 0), 0–15 s, 15–30 s, 30–60 s, 60 s+. */
export type Phase = 'buy' | '0-15' | '15-30' | '30-60' | '60+';

export interface BaselineSide {
  rounds: number;
  /** M1: the side made the round's first kill. */
  firstKill: Count;
  /** M10: any player had an Operator at the barrier drop. */
  operator: Count;
  /** M5 (attack): plants per site over attack rounds. */
  plants?: Partial<Record<Site, Count>>;
  /** M7 (defence): won without a plant over defence rounds without a plant. */
  noPlantWins?: Count;
  /** M8: key "agent|ability|zone|phase" → rounds with such a cast over rounds that agent played on this side. */
  habits: Record<string, Count>;
  // Added in 0.3.1 (league rate next to a habit, other teams only); absent in older baselines.
  /** Rounds with a plant (either side's view: the attackers planted) over rounds on this side. */
  planted?: Count;
  /** Rounds this side won after a plant over rounds with a plant. */
  plantWins?: Count;
  /** Rounds each agent (GRID name) played on this side: the N of every habit of that agent. */
  agents?: Record<string, number>;
  /** Ids of the teams with rounds in this group on this side. */
  teams?: string[];
}

export interface Baselines {
  map: MapId;
  /** Key "<circuit>|<patch major>", e.g. "Game Changers NA|12". */
  groups: Record<string, Record<Side, BaselineSide>>;
}

// ---------------------------------------------------------------------------------------------------------------
// data/t/<teamId>/history.json (C-3): every usable map of the team in scope, for the roster era at t₀ on any map

export interface TeamHistory {
  team: string;
  /** Oldest first. `lineup` = nicknames of the team's active players, as in `ShardGame.lineup`. */
  maps: { key: string; date: string; map: MapId; lineup: string[] }[];
}

// ---------------------------------------------------------------------------------------------------------------
// data/calibration.json (SPEC §7.3) and data/backtests/<seriesId>-<gameNumber>.json (C-1, D-3)
// The shapes are defined next to the code that computes them (agent C, src/shared/backtest/) and re-exported here.

export type { CalibrationSummary, CoveragePoint, CalibrationGroup } from '../backtest/calibration.ts';
export type { FrozenBrief } from '../backtest/brief.ts';

// ---------------------------------------------------------------------------------------------------------------
// data/readability.json and data/t/<teamId>/readability.json (SPEC §5 M16, §7.6; added in 0.3.2, optional): the
// self-scout readability of every team (the frozen-brief backtest run over the team's own maps) and the corpus
// stability check. Defined next to the code that computes them (src/shared/backtest/readability.ts). A build without
// them still works: the app requests a file only when manifest.json lists it.

export type {
  ReadabilityIndex, ReadabilitySummary, TeamReadability, SideReadability, SelfTarget, SelfRow, PatternRef, StabilityCheck,
  TrainingBucket,
} from '../backtest/readability.ts';

/** A featured frozen brief built at prep time; the Backtest screen re-computes it and compares the hash. */
export interface FeaturedBacktest {
  key: string;
  side: Side;
  /** SHA-256 (hex) of the canonical brief. */
  hash: string;
  brief: import('../backtest/brief.ts').FrozenBrief;
}

// ---------------------------------------------------------------------------------------------------------------
// data/manifest.json

export interface Manifest {
  scope: 'cloud9' | 'all';
  starterSha: string;
  builtAt: string;
  /** Pipeline version (package.json version + contract version). */
  generator: string;
  counts: Record<string, number>;
  /** SHA-256 (hex) of every file written, keyed by path relative to public/data/. */
  hashes: Record<string, string>;
}

export const CONTRACT_VERSION = '0.3.2-m1';

/** Size budget per team-map shard, gzip bytes (SPEC §4.2). */
export const SHARD_BUDGET_GZIP_BYTES = 400 * 1024;

/**
 * Keys that must never appear anywhere in a written file: GRID event/envelope ids, raw states, supplement join keys
 * (SPEC §4.2, §8.2, §10 contract tests).
 */
export const FORBIDDEN_KEYS: readonly string[] = [
  'grid_event_id', 'revertedEventId', 'correlationId', 'envelope', 'events', 'seriesState', 'seriesStateDelta',
  'stateDelta', 'includesFullState', 'sequenceNumber', 'occurredAt', 'frame_before', 'frame_after', 'interpolated',
];
