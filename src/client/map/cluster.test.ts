import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clusters, dbscan, EPS_THROWN_CM, type ClusterPoint } from './cluster.ts';

const P = (x: number, y: number, round: number): ClusterPoint => ({ x, y, round });

test('dbscan finds a dense group and marks far points as noise', () => {
  const pts = [P(0, 0, 1), P(100, 0, 2), P(0, 100, 3), P(50, 50, 4), P(5000, 5000, 5)];
  const labels = dbscan(pts, 300, 3);
  assert.deepEqual(labels, [0, 0, 0, 0, -1]);
});

test('minPts counts rounds, not casts', () => {
  // five casts in two rounds: never a setup
  const pts = [P(0, 0, 1), P(10, 0, 1), P(20, 0, 1), P(0, 10, 2), P(10, 10, 2)];
  assert.deepEqual(dbscan(pts, 300, 3), [-1, -1, -1, -1, -1]);
  assert.equal(clusters(pts, 300).length, 0);
});

test('chains through core points and keeps two separate setups apart', () => {
  const a = [P(0, 0, 1), P(400, 0, 2), P(800, 0, 3), P(1200, 0, 4)];
  const b = [P(10000, 0, 5), P(10100, 0, 6), P(10000, 100, 7)];
  const cs = clusters([...a, ...b], EPS_THROWN_CM);
  assert.equal(cs.length, 2);
  assert.equal(cs[0]!.rounds.length, 4, 'larger setup first');
  assert.equal(cs[0]!.x, 600);
  assert.equal(cs[1]!.rounds.length, 3);
});

test('border points join the cluster of their core point', () => {
  // the last point has only one neighbour round itself but lies within eps of a core point
  const pts = [P(0, 0, 1), P(50, 0, 2), P(0, 50, 3), P(330, 0, 4)];
  assert.deepEqual(dbscan(pts, 300, 3), [0, 0, 0, 0]);
});
