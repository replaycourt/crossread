// Synthetic GRID-schema feeds for tests (SPEC §10): made-up teams, players and positions, no real GRID rows.
// Mirrors the verified envelope and event layout (DATA §2, pipeline/stream/envelope.ts): key order
// id, includesFullState, type, actor, action, target, seriesStateDelta, seriesState[, revertedEventId], full states at
// series/round/freeze/plant/round-end moments, `!` events that name the reverted event, partial states elsewhere.
// Ids are "fx…" strings (never UUID-shaped), so fixtures cannot be mistaken for GRID data by the leak guard.

export interface FxPlayer {
  id: string;
  name: string;
  agent: string;
}

export interface FxTeam {
  id: string;
  name: string;
  players: FxPlayer[];
}

/** [team index, player index] */
export type Who = readonly [0 | 1, number];

export interface FxRoundPlan {
  winner: 0 | 1;
  winType: 'opponentEliminated' | 'bombDefused' | 'bombExploded' | 'timeExpired';
  /** Seconds after the barrier drop; negative = buy phase. */
  casts?: { who: Who; t: number; ability: string }[];
  damage?: { who: Who; victim: Who; t: number; source?: string }[];
  /**
   * Utility that hurts: a cast at t from a central spot aimed at heading/pitch (degrees), and 1.5 s later damage under
   * the ability's name to a victim standing `dist` cm along the heading (landing calibration pairs).
   */
  throws?: { who: Who; victim: Who; t: number; ability: string; heading: number; pitch: number; dist: number }[];
  kills?: { who: Who; victim: Who; t: number; weapon: string }[];
  plant?: { who: Who; t: number };
  defuse?: { who: Who; t: number };
  /** Players with an Operator at the barrier drop. */
  operators?: Who[];
  /** Seconds from the barrier drop to the round win (default: after the last event + 5 s). */
  end?: number;
  /** Player index replaced in this round and after: team index → [out, in player]. */
}

export interface FxMap {
  name: string;
  bounds: { min: { x: number; y: number }; max: { x: number; y: number } };
  patch: string;
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JObj = { [key: string]: Json };

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Emitted {
  id: string;
  type: string;
  actor: { type: string; id: string };
  target: { type: string; id: string };
}

interface GameState {
  id: string;
  map: FxMap;
  teams: [FxTeam, FxTeam];
  /** Side of team 0 in round 1. */
  startSide: 'attacker' | 'defender';
  /** Side of team 0 in the current round. */
  team0Side: 'attacker' | 'defender';
  scores: [number, number];
  /** Round number as the feed writes it. */
  round: number;
  /** Players currently active per team (substitutions change this). */
  active: [FxPlayer[], FxPlayer[]];
}

export class FeedBuilder {
  private readonly lines: string[] = [];
  private readonly supLines: string[] = [];
  private seq = 0;
  private nextId = 0;
  private clock: number;
  private game: GameState | undefined;
  private readonly games: { id: string; map: FxMap }[] = [];
  /** Events emitted since the current round started (for unwinding). */
  private roundLog: Emitted[] = [];
  private readonly gameLog: Emitted[] = [];
  private readonly rand: () => number;

  readonly seriesId: string;

  constructor(seriesId: string, startIso: string, seed: number) {
    this.seriesId = seriesId;
    this.clock = Date.parse(startIso);
    this.rand = rng(seed);
  }

  private id(kind: string): string {
    this.nextId++;
    return `fx${kind}-${this.seriesId}-${String(this.nextId).padStart(5, '0')}`;
  }

  private iso(ms: number): string {
    return new Date(ms).toISOString();
  }

  private pos(): { x: number; y: number } {
    const m = this.game!.map.bounds;
    const x = m.min.x + (m.max.x - m.min.x) * (0.1 + 0.8 * this.rand());
    const y = m.min.y + (m.max.y - m.min.y) * (0.1 + 0.8 * this.rand());
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
  }

  private envelope(events: JObj[]): void {
    this.seq++;
    const env: JObj = {
      id: this.id('env'),
      correlationId: this.id('cor'),
      occurredAt: this.iso(this.clock),
      seriesId: this.seriesId,
      sequenceNumber: this.seq,
      events,
    };
    this.lines.push(JSON.stringify(env));
  }

  private event(type: string, full: boolean, actor: JObj, action: string, target: JObj, extra: { revertedEventId?: string } = {}): JObj {
    const id = this.id('ev');
    const ev: JObj = {
      id,
      includesFullState: full,
      type,
      actor,
      action,
      target,
      seriesStateDelta: { id: this.seriesId, games: this.game ? [{ id: this.game.id }] : [] },
      // Only the barrier-drop state is read in full by the pipeline; other full states stay small to keep fixtures lean.
      seriesState: full && type === 'round-ended-freezetime' ? this.fullState() : { id: this.seriesId, games: this.game ? [{ id: this.game.id }] : [] },
    };
    if (extra.revertedEventId !== undefined) ev['revertedEventId'] = extra.revertedEventId;
    if (!type.includes('-!')) {
      const logged: Emitted = {
        id, type,
        actor: { type: String(actor['type']), id: String(actor['id']) },
        target: { type: String(target['type']), id: String(target['id']) },
      };
      this.roundLog.push(logged);
      this.gameLog.push(logged);
    }
    return ev;
  }

  private sideOf(team: 0 | 1): 'attacker' | 'defender' {
    const s0 = this.game!.team0Side;
    return team === 0 ? s0 : s0 === 'attacker' ? 'defender' : 'attacker';
  }

  private operators: Set<string> = new Set();

  private fullState(): JObj {
    const g = this.game;
    const games: Json[] = this.games.map((x) => ({ id: x.id, map: { name: x.map.name } }));
    if (g) {
      games[games.length - 1] = {
        id: g.id,
        sequenceNumber: this.games.length,
        map: { id: `fxmap-${g.map.name}`, name: g.map.name, bounds: g.map.bounds },
        titleVersion: { name: g.map.patch },
        started: true,
        finished: false,
        clock: { id: `fxclock-${g.id}`, type: 'gameClock', ticking: true, ticksBackwards: true, currentSeconds: 100 },
        teams: g.teams.map((t, ti) => ({
          id: t.id,
          name: t.name,
          side: this.sideOf(ti as 0 | 1),
          score: g.scores[ti]!,
          loadoutValue: 0,
          players: t.players.map((p) => {
            const active = g.active[ti as 0 | 1].includes(p);
            const items: Json[] = active ? [{ id: this.operators.has(p.id) ? 'operator' : 'vandal', name: 'weapon', quantity: 1 }, { id: 'heavyshield', name: 'heavyShield', quantity: 1 }] : [];
            return {
              id: p.id,
              name: p.name,
              participationStatus: active ? 'active' : 'inactive',
              character: { name: p.agent, id: p.agent },
              money: 800,
              loadoutValue: active ? (this.operators.has(p.id) ? 5700 : 3900) : 0,
              inventory: { items },
              position: this.pos(),
              currentArmor: active ? 50 : 0,
              alive: true,
            };
          }),
        })),
        segments: [{ id: `round-${g.round}`, type: 'round', sequenceNumber: g.round }],
      };
    }
    return { id: this.seriesId, title: { nameShortened: 'val' }, format: 'best-of-3', valid: true, games };
  }

  private playerEntity(who: Who, extraDelta: JObj = {}, position?: { x: number; y: number }): JObj {
    const g = this.game!;
    const p = g.active[who[0]][who[1]]!;
    return {
      type: 'player',
      id: p.id,
      stateDelta: { id: p.id, ...extraDelta },
      state: { id: p.id, name: p.name, teamId: g.teams[who[0]]!.id, side: this.sideOf(who[0]), game: { id: p.id, name: p.name, position: position ?? this.pos() } },
    };
  }

  /** A central position (30–70 % of the bounds), so throws land inside the map. */
  private centralPos(): { x: number; y: number } {
    const m = this.game!.map.bounds;
    const x = m.min.x + (m.max.x - m.min.x) * (0.3 + 0.4 * this.rand());
    const y = m.min.y + (m.max.y - m.min.y) * (0.3 + 0.4 * this.rand());
    return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
  }

  /** Emits a cast and its supplement line (5 Hz frames around the cast, interpolated position and aim). */
  private cast(who: Who, ability: string, position: { x: number; y: number }, headingDeg: number, pitchDeg: number): void {
    const g = this.game!;
    const ev = this.event('player-used-ability', false, this.playerEntity(who, {}, position), 'used', { type: 'ability', id: ability, stateDelta: { id: ability }, state: { id: ability, name: ability } });
    this.envelope([ev]);
    const h = (headingDeg * Math.PI) / 180;
    const p = (pitchDeg * Math.PI) / 180;
    const view = { x: Math.round(Math.cos(h) * Math.cos(p) * 1e6) / 1e6, y: Math.round(Math.sin(h) * Math.cos(p) * 1e6) / 1e6, z: Math.round(Math.sin(p) * 1e6) / 1e6 };
    const pos3 = { ...position, z: 100 };
    const player = g.active[who[0]][who[1]]!;
    this.supLines.push(JSON.stringify({
      series_id: this.seriesId, game_id: g.id, grid_event_id: String(ev['id']), in_grid: true, occurred_at: this.iso(this.clock),
      player_id: player.id, ability, slot: SUPPLEMENT_SLOTS[ability] ?? 'ABILITY_1', charges_consumed: 1,
      frame_before: { offset_ms: -80, position: pos3, view, velocity: { x: 0, y: 0, z: 0 } },
      frame_after: { offset_ms: 120, position: pos3, view, velocity: { x: 0, y: 0, z: 0 } },
      interpolated: { weight: 0.4, position: pos3, view, velocity: { x: 0, y: 0, z: 0 } },
      quality: 'ok',
    }));
  }

  private damageEvent(who: Who, victim: Who, source: string, attackerPos?: { x: number; y: number }, victimPos?: { x: number; y: number }): JObj {
    const delta = { round: { id: 'r', damageDealtSources: [{ id: `damageDealtSource-${source}`, source: { name: source }, damageAmount: 25, occurrenceCount: 1 }], damageDealt: 25 } };
    return this.event('player-damaged-player', false, this.playerEntity(who, delta, attackerPos), 'damaged', this.playerEntity(victim, {}, victimPos));
  }

  private gameClock(): JObj {
    return this.event('game-set-gameClock', false, { type: 'game', id: this.game!.id, stateDelta: {}, state: {} }, 'set', { type: 'gameClock', id: `fxclock-${this.game!.id}`, stateDelta: {}, state: {} });
  }

  // ----------------------------------------------------------------------------------------------------------------

  feedStart(): this {
    this.envelope([this.event('grid-started-feed', true, { type: 'grid', id: 'grid', stateDelta: {}, state: {} }, 'started', { type: 'feed', id: 'feed', stateDelta: {}, state: {} })]);
    return this;
  }

  startGame(gameId: string, map: FxMap, teams: [FxTeam, FxTeam], team0Side: 'attacker' | 'defender'): this {
    this.clock += 60_000;
    this.game = {
      id: gameId, map, teams, startSide: team0Side, team0Side, scores: [0, 0], round: 0,
      active: [teams[0].players.slice(0, 5), teams[1].players.slice(0, 5)],
    };
    this.games.push({ id: gameId, map });
    this.roundLog = [];
    const ev = this.event(
      'series-started-game', true,
      { type: 'series', id: this.seriesId, stateDelta: { id: this.seriesId, games: [{ id: gameId, started: true }] }, state: { id: this.seriesId } },
      'started', { type: 'game', id: gameId, stateDelta: { id: gameId }, state: { id: gameId } },
    );
    this.envelope([ev]);
    return this;
  }

  /** Replace an active player from the next round on (mid-map substitution: 6 active players on the map). */
  substitute(team: 0 | 1, outIndex: number, inPlayer: FxPlayer): this {
    const g = this.game!;
    if (!g.teams[team].players.includes(inPlayer)) g.teams[team].players.push(inPlayer);
    g.active[team] = g.active[team].map((p, i) => (i === outIndex ? inPlayer : p));
    return this;
  }

  /**
   * Plays one round attempt (it can be unwound with `unwindRound`). Options reproduce restarts GRID left without
   * rollback events: `abandon` stops before the round is won (the next attempt takes the next number),
   * `repeatNumber` reuses the previous round number.
   */
  round(plan: FxRoundPlan, options: { abandon?: boolean; repeatNumber?: boolean } = {}): this {
    const g = this.game!;
    if (!options.repeatNumber) g.round++;
    // Sides follow the in-game round (rounds won so far + 1): swap after 12, then before every odd overtime round.
    const inGame = g.scores[0] + g.scores[1] + 1;
    let t0Attacks = g.startSide === 'attacker';
    if (inGame >= 13) t0Attacks = !t0Attacks;
    for (let n = 25; n <= inGame; n += 2) t0Attacks = !t0Attacks;
    g.team0Side = t0Attacks ? 'attacker' : 'defender';
    this.roundLog = [];
    this.operators = new Set((plan.operators ?? []).map((w) => g.active[w[0]][w[1]]!.id));
    const r = g.round;
    const roundEntity = { type: 'round', id: `round-${r}`, stateDelta: { id: `round-${r}`, sequenceNumber: r }, state: { id: `round-${r}`, sequenceNumber: r } };
    this.clock += 1_000;
    this.envelope([
      this.event('game-started-round', true,
        { type: 'game', id: g.id, stateDelta: { id: g.id, segments: [{ id: `round-${r}`, type: 'round', sequenceNumber: r, started: true }] }, state: { id: g.id, sequenceNumber: this.games.length } },
        'started', { type: 'round', id: `round-${r}`, stateDelta: { id: `round-${r}` }, state: { id: `round-${r}`, sequenceNumber: r } }),
    ]);
    this.envelope([this.event('round-started-freezetime', true, roundEntity, 'started', { type: 'freezetime', id: 'freezetime-1', stateDelta: {}, state: {} })]);
    const barrier = this.clock + 30_000;
    type Step = { t: number; emit: () => void };
    const steps: Step[] = [];
    for (const c of plan.casts ?? []) {
      steps.push({ t: c.t, emit: () => this.cast(c.who, c.ability, this.pos(), Math.round(this.rand() * 360), Math.round(this.rand() * 20 - 5)) });
    }
    for (const d of plan.damage ?? []) {
      steps.push({ t: d.t, emit: () => this.envelope([this.damageEvent(d.who, d.victim, d.source ?? 'fx-rifle')]) });
    }
    for (const th of plan.throws ?? []) {
      let from = { x: 0, y: 0 };
      steps.push({
        t: th.t,
        emit: () => {
          from = this.centralPos();
          this.cast(th.who, th.ability, from, th.heading, th.pitch);
        },
      });
      steps.push({
        t: th.t + 1.5,
        emit: () => {
          const h = (th.heading * Math.PI) / 180;
          const to = { x: Math.round((from.x + Math.cos(h) * th.dist) * 100) / 100, y: Math.round((from.y + Math.sin(h) * th.dist) * 100) / 100 };
          this.envelope([this.damageEvent(th.who, th.victim, th.ability, from, to)]);
        },
      });
    }
    (plan.kills ?? []).forEach((k, i) => {
      steps.push({
        t: k.t,
        emit: () => this.envelope([this.event('player-killed-player', false,
          this.playerEntity(k.who, { round: { id: 'r', kills: 1, weaponKills: { [k.weapon]: 1 }, firstKill: i === 0 } }), 'killed', this.playerEntity(k.victim))]),
      });
    });
    if (plan.plant) {
      const p = plan.plant;
      steps.push({ t: p.t, emit: () => this.envelope([this.event('player-completed-plantBomb', true, this.playerEntity(p.who), 'completed', { type: 'plantBomb', id: 'plantBomb', stateDelta: {}, state: {} }), this.gameClock()]) });
    }
    steps.push({ t: 0, emit: () => this.envelope([this.event('round-ended-freezetime', true, roundEntity, 'ended', { type: 'freezetime', id: 'freezetime-1', stateDelta: {}, state: {} }), this.gameClock()]) });
    steps.sort((a, b) => a.t - b.t);
    const lastT = Math.max(0, ...steps.map((s) => s.t));
    for (const s of steps) {
      this.clock = barrier + Math.round(s.t * 1000);
      s.emit();
    }
    this.clock = barrier + Math.round((plan.end ?? lastT + 5) * 1000);
    if (options.abandon) return this;
    g.scores[plan.winner]++;
    const winTeam = g.teams[plan.winner];
    const won = this.event('team-won-round', false,
      { type: 'team', id: winTeam.id, stateDelta: { id: winTeam.id, game: { id: winTeam.id, score: g.scores[plan.winner] }, round: { id: winTeam.id, won: true, winType: plan.winType } }, state: { id: winTeam.id, name: winTeam.name, side: this.sideOf(plan.winner), game: { id: winTeam.id, score: g.scores[plan.winner] } } },
      'won', { type: 'round', id: `round-${r}`, stateDelta: { id: `round-${r}` }, state: { id: `round-${r}`, type: 'round', sequenceNumber: r } });
    if (plan.defuse) {
      const d = plan.defuse;
      this.envelope([this.event('player-completed-defuseBomb', false, this.playerEntity(d.who), 'completed', { type: 'defuseBomb', id: 'defuseBomb', stateDelta: {}, state: {} }), won]);
    } else this.envelope([won]);
    this.clock += 7_000;
    this.envelope([this.event('game-ended-round', true, { type: 'game', id: g.id, stateDelta: { id: g.id, segments: [{ id: `round-${r}`, finished: true }] }, state: { id: g.id } }, 'ended', { type: 'round', id: `round-${r}`, stateDelta: {}, state: {} })]);
    return this;
  }

  private revertOf(e: Emitted, withId: boolean): JObj {
    const [actorType, action, targetType] = splitType(e.type);
    return this.event(`${actorType}-!${action}-${targetType}`, false,
      { type: e.actor.type, id: e.actor.id, stateDelta: { id: e.actor.id }, state: { id: e.actor.id } },
      `!${action}`, { type: e.target.type, id: e.target.id, stateDelta: {}, state: {} },
      withId ? { revertedEventId: e.id } : {});
  }

  /**
   * Technical restart of the current round: GRID unwinds every event of the attempt in reverse order (each `!`
   * event names the event it reverts), ending with `game-!started-round`. The round number is reused.
   */
  unwindRound(): this {
    const g = this.game!;
    const won = this.roundLog.find((e) => e.type === 'team-won-round');
    if (won) g.scores[g.teams[0].id === won.actor.id ? 0 : 1]--;
    this.clock += 60_000;
    for (const e of [...this.roundLog].reverse()) this.envelope([this.revertOf(e, true)]);
    this.roundLog = [];
    g.round--;
    return this;
  }

  /** Reverts one earlier event of the current round (by type and occurrence), optionally without `revertedEventId`. */
  revertOne(type: string, occurrence: number, withId = true): this {
    const e = this.roundLog.filter((x) => x.type === type)[occurrence];
    if (!e) throw new Error(`no ${type} #${occurrence} in this round`);
    this.envelope([this.revertOf(e, withId)]);
    return this;
  }

  /** Restarted map: unwind the whole game event by event, then `series-!started-game`. */
  unwindGame(): this {
    const g = this.game!;
    this.clock += 120_000;
    for (const e of [...this.gameLog].reverse()) {
      if (!this.events(g.id).has(e.id)) continue;
      this.envelope([this.revertOf(e, true)]);
    }
    this.games.pop();
    this.game = undefined;
    return this;
  }

  private events(gameId: string): Set<string> {
    // Every logged event since this game's series-started-game belongs to it.
    const start = this.gameLog.findIndex((e) => e.type === 'series-started-game' && e.target.id === gameId);
    return new Set(this.gameLog.slice(start).map((e) => e.id));
  }

  endGame(): this {
    const g = this.game!;
    this.clock += 2_000;
    this.envelope([this.event('series-ended-game', true, { type: 'series', id: this.seriesId, stateDelta: { id: this.seriesId, games: [{ id: g.id, finished: true }] }, state: { id: this.seriesId } }, 'ended', { type: 'game', id: g.id, stateDelta: {}, state: {} })]);
    this.game = undefined;
    return this;
  }

  feedEnd(): this {
    this.clock += 1_000;
    this.envelope([this.event('grid-ended-feed', true, { type: 'grid', id: 'grid', stateDelta: {}, state: {} }, 'ended', { type: 'feed', id: 'feed', stateDelta: {}, state: {} })]);
    return this;
  }

  scores(): [number, number] {
    return [...this.game!.scores] as [number, number];
  }

  /** One compact JSON envelope per line, as in the GRID files. */
  toLines(): string[] {
    return [...this.lines];
  }

  /** Ability supplement lines (one JSON object per cast, joined on grid_event_id). */
  toSupplementLines(): string[] {
    return [...this.supLines];
  }
}

/** Supplement slot names of the abilities the fixtures use (anything else: ABILITY_1). */
export const SUPPLEMENT_SLOTS: Record<string, string> = {
  'snake-bite': 'GRENADE', 'toxic-screen': 'ABILITY_2', trapwire: 'GRENADE', 'dark-cover': 'ABILITY_2', 'fx-flash': 'ABILITY_1',
};

function splitType(type: string): [string, string, string] {
  const parts = type.split('-');
  if (parts.length !== 3) throw new Error(`unexpected type ${type}`);
  return parts as [string, string, string];
}

/** A plausible round from a seed: damage, kills (first flagged), casts incl. buy phase, an optional plant. */
export function plannedRound(rand: () => number, winner: 0 | 1, attacker: 0 | 1): FxRoundPlan {
  const loser = (1 - winner) as 0 | 1;
  const pick = (team: 0 | 1): Who => [team, Math.floor(rand() * 5)];
  const casts = Array.from({ length: 6 + Math.floor(rand() * 4) }, (_, i) => ({
    who: pick((i % 2) as 0 | 1),
    t: Math.round((i < 2 ? -20 + rand() * 15 : rand() * 60) * 10) / 10,
    ability: ['dark-cover', 'fx-flash', 'toxic-screen', 'trapwire'][i % 4]!,
  }));
  const pitch = Math.round(-5 + rand() * 25);
  const throws: NonNullable<FxRoundPlan['throws']> = [{
    who: [attacker, 1], victim: [(1 - attacker) as 0 | 1, 2], t: Math.round((2 + rand() * 20) * 10) / 10, ability: 'snake-bite',
    heading: Math.round(rand() * 360), pitch, dist: Math.round(900 + 40 * pitch + (rand() - 0.5) * 200),
  }];
  const firstT = Math.round((4 + rand() * 30) * 10) / 10;
  const opener = rand() < 0.5 ? winner : loser;
  const victimTeam = (1 - opener) as 0 | 1;
  const killCount = 3 + Math.floor(rand() * 3);
  const kills: NonNullable<FxRoundPlan['kills']> = [];
  for (let i = 0; i < killCount; i++) {
    const by = i === 0 ? opener : i % 2 === 1 ? winner : loser;
    kills.push({ who: [by, i % 5], victim: [(1 - by) as 0 | 1, (i + 1) % 5], t: Math.round((firstT + i * 6) * 10) / 10, weapon: i === 0 ? 'fx-rifle' : 'fx-smg' });
  }
  const damage = [{ who: [opener, 0] as Who, victim: [victimTeam, 1] as Who, t: Math.max(0.5, firstT - 1.5) }];
  const plan: FxRoundPlan = { winner, winType: 'opponentEliminated', casts, damage, throws, kills, operators: rand() < 0.3 ? [[attacker, 4]] : [] };
  if (rand() < 0.6) {
    plan.plant = { who: [attacker, 2], t: Math.round((firstT + 10) * 10) / 10 };
    if (winner === attacker) plan.winType = 'bombExploded';
    else {
      plan.winType = 'bombDefused';
      plan.defuse = { who: [winner, 3], t: (plan.plant.t ?? 0) + 30 };
      plan.end = plan.defuse.t;
    }
  }
  return plan;
}
