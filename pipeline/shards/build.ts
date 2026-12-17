// Team-map shards (SPEC §4.2): for every usable map in scope, both teams get its games entry, rounds, their own casts
// and all kills of the map, appended to data/t/<team>/<map>.json. Names are the in-game nicknames from
// `meta/rosters.csv`; positions are rounded to 0.5 m, times to 0.1 s, angles to 1°. No GRID ids leave this module.
import type {
  Columns, MapId, ShardCast, ShardGame, ShardKill, ShardRound, Side, Slot, TeamMapShard, Zone,
} from '../../src/shared/contract/index.ts';
import { buyType } from '../../src/shared/metrics/buy.ts';
import { plantSite, zoneOf, type Callout } from '../../src/shared/metrics/zones.ts';
import { headingDeg, pitchDeg } from '../calibration/landing.ts';
import type { LandingEstimator } from '../calibration/estimator.ts';
import type { GameRow, RosterRow } from '../index/meta.ts';
import { gameKey } from '../index/usable.ts';
import type { Pos } from '../replay/events.ts';
import type { GameModel, RoundModel } from '../round/model.ts';

export const POS_STEP_CM = 50;

export function roundPos(v: number): number {
  return Math.round(v / POS_STEP_CM) * POS_STEP_CM;
}

export function roundT(t: number): number {
  return Math.round(t * 10) / 10;
}

/** Column-oriented table from rows; absent optional values become null. */
export function toColumns<T extends object>(rows: readonly T[], keys: readonly (keyof T)[]): Columns<T> {
  const out: Record<string, unknown[]> = {};
  for (const k of keys) out[k as string] = rows.map((r) => (r[k] === undefined ? null : r[k]));
  return out as Columns<T>;
}

export const CAST_KEYS: readonly (keyof ShardCast)[] = [
  'round', 't', 'player', 'agent', 'ability', 'slot', 'cx', 'cy', 'cz', 'heading', 'pitch', 'lx', 'ly', 'r50', 'r80', 'method', 'zone',
];
export const KILL_KEYS: readonly (keyof ShardKill)[] = ['round', 't', 'killer', 'victim', 'weapon', 'kx', 'ky', 'vx', 'vy', 'killerTeam'];

export interface ShardContext {
  callouts: readonly Callout[];
  estimator: LandingEstimator;
  /** Supplement slot (GRENADE, ABILITY_1, …) or ability id → contract slot. */
  slotOf: (ability: string, supplementSlot: string | undefined) => Slot | undefined;
  hz: 1 | 5;
  /** Circuit of the series' event (league baselines group by it, SPEC §5 M14); omitted → no `circuit` on the game. */
  circuit?: string;
}

interface Block {
  game: ShardGame;
  rounds: Omit<ShardRound, 'g'>[];
  casts: Omit<ShardCast, 'round'>[];
  castRounds: number[];
  kills: Omit<ShardKill, 'round'>[];
  killRounds: number[];
}

export interface ShardStats {
  castsWithoutPosition: number;
  castsWithoutSlot: number;
  roundsWithoutSide: number;
  fkWithoutPosition: number;
}

export class ShardBuilder {
  private readonly blocks = new Map<string, { team: string; map: MapId; list: Block[] }>();
  readonly stats: ShardStats = { castsWithoutPosition: 0, castsWithoutSlot: 0, roundsWithoutSide: 0, fkWithoutPosition: 0 };

  addGame(row: GameRow, model: GameModel, roster: readonly RosterRow[], map: MapId, ctx: ShardContext): void {
    const names = new Map(roster.map((r) => [r.playerId, r.playerName]));
    const agents = new Map<string, string>();
    for (const r of model.rounds) for (const p of r.players) if (p.agent && !agents.has(p.id)) agents.set(p.id, p.agent);
    for (const [us, them] of [[row.team1, row.team2], [row.team2, row.team1]] as const) {
      const block = this.teamBlock(row, model, roster, us.id, them, names, agents, ctx);
      const key = `${us.id}/${map}`;
      let entry = this.blocks.get(key);
      if (!entry) {
        entry = { team: us.id, map, list: [] };
        this.blocks.set(key, entry);
      }
      entry.list.push(block);
    }
  }

  private name(names: ReadonlyMap<string, string>, id: string, r?: RoundModel): string {
    return names.get(id) ?? r?.players.find((p) => p.id === id)?.name ?? id;
  }

  private teamBlock(
    row: GameRow, model: GameModel, roster: readonly RosterRow[], us: string, them: GameRow['team1'],
    names: ReadonlyMap<string, string>, agents: ReadonlyMap<string, string>, ctx: ShardContext,
  ): Block {
    const lineupRows = roster.filter((r) => r.teamId === us && r.active);
    // Round 1 of the model; meta `teamN_side` is the side at the end of the map (regulation: the other one).
    const endSide = sideOfRaw(row.team1.id === us ? row.team1.side : row.team2.side);
    const startSide: Side = model.rounds[0]?.sides[us] ?? (endSide === 'atk' ? 'def' : 'atk');
    const game: ShardGame = {
      key: gameKey(row),
      date: row.startedAt,
      opp: them.id,
      oppName: them.name,
      patch: row.patch,
      lineup: lineupRows.map((r) => r.playerName),
      agents: lineupRows.map((r) => agents.get(r.playerId) ?? r.characterName.toLowerCase()),
      result: [row.team1.id === us ? row.team1.score : row.team2.score, them.score],
      startSide,
      flagged: !row.sessionValid,
      supplementHz: ctx.hz,
      ...(ctx.circuit ? { circuit: ctx.circuit } : {}),
    };
    const block: Block = { game, rounds: [], casts: [], castRounds: [], kills: [], killRounds: [] };
    const zone = (p: Pos): Zone => zoneOf(ctx.callouts, p.x, p.y);
    for (const r of model.rounds) {
      const side = r.sides[us];
      if (!side || r.winner === null || r.winType === null) {
        this.stats.roundsWithoutSide++;
        continue;
      }
      const oppId = them.id;
      const shardRound: Omit<ShardRound, 'g'> = {
        r: r.round,
        side,
        won: r.winner === us,
        winType: r.winType,
        buy: buyType(r.teamLoadout[us] ?? 0, r.round),
        oppBuy: buyType(r.teamLoadout[oppId] ?? 0, r.round),
        opHolders: r.players.filter((p) => p.team === us && p.active && p.operator).map((p) => this.name(names, p.id, r)),
      };
      const fk = r.firstKill;
      if (fk && fk.t !== null) {
        shardRound.fk = {
          t: roundT(fk.t), by: fk.killerTeam === us ? 'us' : 'them', killer: this.name(names, fk.killer, r),
          victim: this.name(names, fk.victim, r), weapon: fk.weapon,
        };
        if (fk.killerPos && fk.victimPos) {
          Object.assign(shardRound.fk, {
            kx: roundPos(fk.killerPos.x), ky: roundPos(fk.killerPos.y), vx: roundPos(fk.victimPos.x), vy: roundPos(fk.victimPos.y),
            zone: zone(fk.victimPos),
          });
        } else this.stats.fkWithoutPosition++;
      }
      const contact = r.contact[us];
      if (contact?.pos) shardRound.contact = { t: roundT(contact.t), x: roundPos(contact.pos.x), y: roundPos(contact.pos.y), zone: zone(contact.pos) };
      if (r.plant?.pos && r.plant.t !== null) {
        shardRound.plant = {
          t: roundT(r.plant.t), site: plantSite(ctx.callouts, r.plant.pos.x, r.plant.pos.y),
          x: roundPos(r.plant.pos.x), y: roundPos(r.plant.pos.y), by: this.name(names, r.plant.by, r),
        };
      }
      const local = block.rounds.length;
      block.rounds.push(shardRound);
      for (const c of r.casts) {
        if (c.team !== us || c.t === null) continue;
        const x = c.sup?.x ?? c.pos?.x;
        const y = c.sup?.y ?? c.pos?.y;
        if (x === undefined || y === undefined) {
          this.stats.castsWithoutPosition++;
          continue;
        }
        const slot = ctx.slotOf(c.ability, c.sup?.slot);
        if (!slot) {
          this.stats.castsWithoutSlot++;
          continue;
        }
        const aim = c.sup ? { x: c.sup.x, y: c.sup.y, vx: c.sup.vx, vy: c.sup.vy, vz: c.sup.vz } : undefined;
        const landing = ctx.estimator.estimate(c.ability, ctx.hz, aim);
        const cast: Omit<ShardCast, 'round'> = {
          t: roundT(c.t), player: this.name(names, c.player, r), agent: agents.get(c.player) ?? '', ability: c.ability, slot,
          cx: roundPos(x), cy: roundPos(y), method: landing.method, zone: '',
        };
        if (c.sup) {
          cast.cz = roundPos(c.sup.z);
          cast.heading = Math.round(headingDeg(c.sup.vx, c.sup.vy));
          cast.pitch = Math.round(pitchDeg(c.sup.vz));
        }
        let zx = x;
        let zy = y;
        if (landing.lx !== undefined && landing.ly !== undefined) {
          cast.lx = roundPos(landing.lx);
          cast.ly = roundPos(landing.ly);
          if (landing.method === 'wall') {
            zx = (x + landing.lx) / 2;
            zy = (y + landing.ly) / 2;
          } else {
            zx = landing.lx;
            zy = landing.ly;
          }
        }
        if (landing.r50 !== undefined) cast.r50 = landing.r50;
        if (landing.r80 !== undefined) cast.r80 = landing.r80;
        cast.zone = zoneOf(ctx.callouts, zx, zy);
        block.casts.push(cast);
        block.castRounds.push(local);
      }
      for (const k of r.kills) {
        if (k.post || k.t === null) continue;
        const kill: Omit<ShardKill, 'round'> = {
          t: roundT(k.t), killer: this.name(names, k.killer, r), victim: this.name(names, k.victim, r), weapon: k.weapon,
          killerTeam: k.killerTeam === us ? 'us' : 'them',
        };
        if (k.killerPos) {
          kill.kx = roundPos(k.killerPos.x);
          kill.ky = roundPos(k.killerPos.y);
        }
        if (k.victimPos) {
          kill.vx = roundPos(k.victimPos.x);
          kill.vy = roundPos(k.victimPos.y);
        }
        block.kills.push(kill);
        block.killRounds.push(local);
      }
    }
    return block;
  }

  /** Finished shards, games in date order. */
  *shards(): Generator<TeamMapShard> {
    for (const { team, map, list } of this.blocks.values()) {
      list.sort((a, b) => (a.game.date < b.game.date ? -1 : a.game.date > b.game.date ? 1 : a.game.key.localeCompare(b.game.key)));
      const games: ShardGame[] = [];
      const rounds: ShardRound[] = [];
      const casts: ShardCast[] = [];
      const kills: ShardKill[] = [];
      list.forEach((b, g) => {
        games.push(b.game);
        const offset = rounds.length;
        for (const r of b.rounds) rounds.push({ g, ...r });
        b.casts.forEach((c, i) => casts.push({ round: offset + b.castRounds[i]!, ...c }));
        b.kills.forEach((k, i) => kills.push({ round: offset + b.killRounds[i]!, ...k }));
      });
      yield { team, map, games, rounds, casts: toColumns(casts, CAST_KEYS), kills: toColumns(kills, KILL_KEYS) };
    }
  }
}

function sideOfRaw(raw: string): Side {
  return raw === 'attacker' ? 'atk' : 'def';
}
