// League baselines per map, side, circuit and patch major (SPEC §5 M14): ranking, and the league rate the screens show
// next to a habit (other teams only). Built from the finished team-map shards with the shared counting rule
// (src/shared/metrics/league.ts), so the client can subtract a team's own rounds exactly. Habit keys follow M8:
// "agent|ability|zone|phase", n = rounds with such a cast by a player of that agent, N = rounds that agent played on
// that side (`agents`). Every habit is kept (n ≥ 1) so the subtraction never meets a dropped key.
import type { Baselines, MapId, TeamMapShard } from '../src/shared/contract/index.ts';
import { addShard, finishBaselines, groupKey } from '../src/shared/metrics/league.ts';

export class BaselineBuilder {
  private readonly maps = new Map<MapId, Baselines>();

  /** `circuitOf(gameKey)` names the circuit of a game ("Game Changers NA"). */
  add(shard: TeamMapShard, circuitOf: (key: string) => string): void {
    let b = this.maps.get(shard.map);
    if (!b) {
      b = { map: shard.map, groups: {} };
      this.maps.set(shard.map, b);
    }
    addShard(b, shard, (game) => groupKey(circuitOf(game.key), game.patch));
  }

  /** Finished baselines: habit denominators filled from the per-agent round counts. */
  *done(): Generator<Baselines> {
    for (const b of this.maps.values()) yield finishBaselines(b, 1);
  }
}
