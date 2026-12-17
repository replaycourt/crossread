// Setups (SPEC §5 M9): DBSCAN on landing or cast points of one player's casts of one ability. eps 3 m for placed
// utility (and walls, clustered on their midpoint), 6 m for thrown; a cluster is a setup when its points come from at
// least 3 different rounds. Interim home until A's src/shared/stats/ carries the DBSCAN (proposals/B.md, B-9).

export interface ClusterPoint {
  x: number;
  y: number;
  /** Round key; a setup counts rounds, not casts. */
  round: number;
}

export const EPS_PLACED_CM = 300;
export const EPS_THROWN_CM = 600;
export const MIN_ROUNDS = 3;

/**
 * DBSCAN with minPts counted in distinct rounds (a player who throws two mollies in one round does not make a core point
 * alone). Returns cluster labels per point: −1 = noise, else 0..k−1 ordered by first appearance. O(n²), fine for the
 * few hundred casts one player makes of one ability.
 */
export function dbscan(points: readonly ClusterPoint[], eps: number, minRounds = MIN_ROUNDS): number[] {
  const n = points.length;
  const labels = new Array<number>(n).fill(-2); // −2 unvisited
  const eps2 = eps * eps;
  const neighbours = (i: number): number[] => {
    const p = points[i]!;
    const out: number[] = [];
    for (let j = 0; j < n; j++) {
      const q = points[j]!;
      const dx = p.x - q.x;
      const dy = p.y - q.y;
      if (dx * dx + dy * dy <= eps2) out.push(j);
    }
    return out;
  };
  const roundsOf = (idx: readonly number[]) => new Set(idx.map((j) => points[j]!.round)).size;
  let next = 0;
  for (let i = 0; i < n; i++) {
    if (labels[i] !== -2) continue;
    const nb = neighbours(i);
    if (roundsOf(nb) < minRounds) {
      labels[i] = -1;
      continue;
    }
    const c = next++;
    labels[i] = c;
    const queue = nb.filter((j) => j !== i);
    for (let q = 0; q < queue.length; q++) {
      const j = queue[q]!;
      if (labels[j] === -1) labels[j] = c; // border point
      if (labels[j] !== -2) continue;
      labels[j] = c;
      const nb2 = neighbours(j);
      if (roundsOf(nb2) >= minRounds) for (const k of nb2) if (labels[k] === -2 || labels[k] === -1) queue.push(k);
    }
  }
  return labels;
}

export interface Cluster {
  /** Indices into the input points. */
  members: number[];
  /** Distinct rounds with a member. */
  rounds: number[];
  /** Medoid-free centre: the mean of the members. */
  x: number;
  y: number;
}

/** Clusters with at least `minRounds` distinct rounds, largest (by rounds) first. */
export function clusters(points: readonly ClusterPoint[], eps: number, minRounds = MIN_ROUNDS): Cluster[] {
  const labels = dbscan(points, eps, minRounds);
  const byLabel = new Map<number, number[]>();
  labels.forEach((l, i) => {
    if (l < 0) return;
    const list = byLabel.get(l);
    if (list) list.push(i);
    else byLabel.set(l, [i]);
  });
  const out: Cluster[] = [];
  for (const members of byLabel.values()) {
    const rounds = [...new Set(members.map((i) => points[i]!.round))];
    if (rounds.length < minRounds) continue;
    let sx = 0;
    let sy = 0;
    for (const i of members) {
      sx += points[i]!.x;
      sy += points[i]!.y;
    }
    out.push({ members, rounds, x: sx / members.length, y: sy / members.length });
  }
  return out.sort((a, b) => b.rounds.length - a.rounds.length || a.members[0]! - b.members[0]!);
}
