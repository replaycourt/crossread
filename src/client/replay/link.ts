// The round replay's route params (SPEC §2.8): `replay=<team>.<map>.<seriesId>.<gameNumber>.<round>` names one round
// of one team's shard, `at=<s>` the replay time it opens at. Any screen can carry them, so a replay is a shareable link
// ("#/counters?…&replay=52324.haven.2972883.1.7&at=28"). Pure parsing; the writers go through the store.
import { isMapId, type MapId } from '../../shared/contract/index.ts';
import { formatHash, parseHash } from '../app/route.ts';

export interface ReplayRef {
  /** Team whose shard holds the round (its own casts and first contact, every kill of the round). */
  team: string;
  map: MapId;
  /** Game key `<seriesId>:<gameNumber>`. */
  key: string;
  /** Round number within the map, 1-based. */
  r: number;
}

export function formatReplay(ref: ReplayRef): string {
  return `${ref.team}.${ref.map}.${ref.key.replace(':', '.')}.${ref.r}`;
}

export function parseReplay(value: string | undefined): ReplayRef | undefined {
  const m = /^(\d+)\.([a-z]+)\.(\d+)\.(\d+)\.(\d+)$/.exec(value ?? '');
  if (!m || !isMapId(m[2]!)) return undefined;
  const r = Number(m[5]);
  return r >= 1 ? { team: m[1]!, map: m[2]!, key: `${m[3]}:${m[4]}`, r } : undefined;
}

/** `at` param → seconds (buy phase is negative); undefined when absent or not a number. */
export function parseAt(value: string | undefined): number | undefined {
  if (value === undefined || value === '') return undefined;
  const t = Number(value);
  return Number.isFinite(t) ? Math.max(-60, Math.min(300, t)) : undefined;
}

/** The view under the replay (the hash without `replay` and `at`): what Back returns to when the replay closes. */
export function viewUnder(hash: string): string {
  const r = parseHash(hash);
  const params = { ...r.params };
  delete params['replay'];
  delete params['at'];
  return formatHash({ screen: r.screen, params });
}

export function formatAt(t: number): string {
  return String(Math.round(t * 10) / 10);
}
