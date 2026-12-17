// League baselines per map, side, circuit and patch major (SPEC §5 M14: ranking only, never shown as a claim).
// Built from the finished team-map shards: every round appears once per team, so each side is counted from the team
// that played it. Habit keys follow M8: "agent|ability|zone|phase", n = rounds with such a cast by a player of that
// agent, N = rounds that agent played on that side.
import type { Baselines, BaselineSide, Count, MapId, Side, Site, TeamMapShard } from '../src/shared/contract/index.ts';
import { phaseOf } from '../src/shared/metrics/phase.ts';

function patchMajor(patch: string): string {
  return patch.split('.')[0] ?? patch;
}

function emptySide(side: Side): BaselineSide {
  const s: BaselineSide = { rounds: 0, firstKill: [0, 0], operator: [0, 0], habits: {} };
  if (side === 'atk') s.plants = {};
  else s.noPlantWins = [0, 0];
  return s;
}

function inc(c: Count, hit: boolean): void {
  c[0] += hit ? 1 : 0;
  c[1] += 1;
}

export class BaselineBuilder {
  private readonly maps = new Map<MapId, Baselines>();

  /** `circuitOf(gameKey)` names the circuit of a game ("Game Changers NA"). */
  add(shard: TeamMapShard, circuitOf: (key: string) => string): void {
    let b = this.maps.get(shard.map);
    if (!b) {
      b = { map: shard.map, groups: {} };
      this.maps.set(shard.map, b);
    }
    const c = shard.casts;
    const castsByRound = new Map<number, number[]>();
    c.round.forEach((r, i) => {
      const list = castsByRound.get(r);
      if (list) list.push(i);
      else castsByRound.set(r, [i]);
    });
    shard.rounds.forEach((round, ri) => {
      const game = shard.games[round.g];
      if (!game) return;
      const group = `${circuitOf(game.key)}|${patchMajor(game.patch)}`;
      const sides = (b.groups[group] ??= { atk: emptySide('atk'), def: emptySide('def') });
      const s = sides[round.side];
      s.rounds++;
      inc(s.firstKill, round.fk?.by === 'us');
      inc(s.operator, round.opHolders.length > 0);
      if (round.side === 'atk' && s.plants) {
        for (const site of ['A', 'B', 'C'] as Site[]) {
          if (shard.map !== 'haven' && shard.map !== 'lotus' && site === 'C') continue;
          inc((s.plants[site] ??= [0, 0]), round.plant?.site === site);
        }
      }
      if (round.side === 'def' && s.noPlantWins && !round.plant) inc(s.noPlantWins, round.won);
      // Habits: denominators = rounds each agent of the lineup played; numerators = distinct habit keys cast.
      for (const agent of game.agents) {
        const keys = new Set<string>();
        for (const i of castsByRound.get(ri) ?? []) {
          if (c.agent[i] !== agent) continue;
          keys.add(`${agent}|${c.ability[i]}|${c.zone[i]}|${phaseOf(c.t[i]!)}`);
        }
        for (const key of keys) (s.habits[key] ??= [0, 0])[0]++;
        const prefix = `${agent}|`;
        s.habits[`${prefix}*`] = [0, ((s.habits[`${prefix}*`] ?? [0, 0])[1]) + 1];
      }
    });
  }

  /** Finished baselines: habit denominators filled from the per-agent round counts; habits with n < 3 dropped. */
  *done(): Generator<Baselines> {
    for (const b of this.maps.values()) {
      for (const sides of Object.values(b.groups)) {
        for (const s of Object.values(sides)) {
          const played = new Map<string, number>();
          for (const [k, v] of Object.entries(s.habits)) if (k.endsWith('|*')) played.set(k.slice(0, -2), v[1]);
          const habits: Record<string, Count> = {};
          for (const [k, v] of Object.entries(s.habits)) {
            if (k.endsWith('|*') || v[0] < 3) continue;
            habits[k] = [v[0], played.get(k.split('|')[0]!) ?? v[0]];
          }
          s.habits = habits;
        }
      }
      yield b;
    }
  }
}
