// Structural guards for files written to public/data/ (contract tests, SPEC §10): forbidden keys anywhere in the
// value, GRID-shaped UUIDs in any string, and the per-shard gzip budget. Pure functions; callers pass sizes.
import { FORBIDDEN_KEYS, SHARD_BUDGET_GZIP_BYTES, isMapId, type TeamMapShard } from './index.ts';

export interface ContractProblem {
  /** JSON path, e.g. `$.rounds[3].fk`. */
  path: string;
  problem: string;
}

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

/** Walks a parsed JSON value and lists forbidden keys and UUID-shaped strings (GRID event, envelope or game ids). */
export function findForbiddenContent(value: unknown, path = '$', out: ContractProblem[] = []): ContractProblem[] {
  if (typeof value === 'string') {
    if (UUID.test(value)) out.push({ path, problem: 'UUID-shaped string (GRID id?)' });
    return out;
  }
  if (value === null || typeof value !== 'object') return out;
  if (Array.isArray(value)) {
    value.forEach((item, i) => findForbiddenContent(item, `${path}[${i}]`, out));
    return out;
  }
  for (const [key, child] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.includes(key)) out.push({ path: `${path}.${key}`, problem: `forbidden key "${key}"` });
    if (UUID.test(key)) out.push({ path: `${path}.${key}`, problem: 'UUID-shaped key (GRID id?)' });
    findForbiddenContent(child, `${path}.${key}`, out);
  }
  return out;
}

export function checkShardBudget(gzipBytes: number, budget = SHARD_BUDGET_GZIP_BYTES): ContractProblem[] {
  return gzipBytes > budget ? [{ path: '$', problem: `gzip size ${gzipBytes} B over budget ${budget} B` }] : [];
}

const SIDES = new Set(['atk', 'def']);
const WIN_TYPES = new Set(['elim', 'defuse', 'boom', 'time']);
const BUYS = new Set(['pistol', 'eco', 'force', 'full']);
const SLOTS = new Set(['C', 'Q', 'E', 'X', 'P']);
const METHODS = new Set(['calibrated', 'borrowed', 'placed', 'wall', 'none']);
const KEY = /^\d+:\d+$/;

/** Structural check of a team-map shard (SPEC §4.2): enums, index ranges, equal column lengths, sorted games. */
export function validateShard(shard: TeamMapShard): ContractProblem[] {
  const out: ContractProblem[] = [];
  const bad = (path: string, problem: string) => out.push({ path, problem });
  if (!isMapId(shard.map)) bad('$.map', `unknown map ${shard.map}`);
  shard.games.forEach((g, i) => {
    if (!KEY.test(g.key)) bad(`$.games[${i}].key`, 'not <seriesId>:<gameNumber>');
    if (g.lineup.length !== g.agents.length) bad(`$.games[${i}]`, 'lineup and agents differ in length');
    if (!SIDES.has(g.startSide)) bad(`$.games[${i}].startSide`, 'bad side');
    if (i > 0 && g.date < shard.games[i - 1]!.date) bad(`$.games[${i}].date`, 'games not in date order');
    if (g.circuit !== undefined && (typeof g.circuit !== 'string' || g.circuit === '')) bad(`$.games[${i}].circuit`, 'empty circuit');
  });
  shard.rounds.forEach((r, i) => {
    if (!shard.games[r.g]) bad(`$.rounds[${i}].g`, 'no such game');
    if (!SIDES.has(r.side)) bad(`$.rounds[${i}].side`, 'bad side');
    if (!WIN_TYPES.has(r.winType)) bad(`$.rounds[${i}].winType`, 'bad win type');
    if (!BUYS.has(r.buy) || !BUYS.has(r.oppBuy)) bad(`$.rounds[${i}].buy`, 'bad buy type');
  });
  const checkColumns = (name: string, cols: Record<string, unknown[]>) => {
    const lengths = new Set(Object.values(cols).map((c) => c.length));
    if (lengths.size > 1) bad(`$.${name}`, `columns differ in length (${[...lengths].join(', ')})`);
    (cols['round'] ?? []).forEach((r, i) => {
      if (typeof r !== 'number' || !shard.rounds[r]) bad(`$.${name}.round[${i}]`, 'no such round');
    });
  };
  checkColumns('casts', shard.casts as unknown as Record<string, unknown[]>);
  checkColumns('kills', shard.kills as unknown as Record<string, unknown[]>);
  shard.casts.slot.forEach((s, i) => {
    if (!SLOTS.has(s)) bad(`$.casts.slot[${i}]`, 'bad slot');
  });
  shard.casts.method.forEach((m, i) => {
    if (!METHODS.has(m)) bad(`$.casts.method[${i}]`, 'bad landing method');
    const hasPoint = shard.casts.lx[i] !== null && shard.casts.ly[i] !== null;
    if ((m === 'none') === hasPoint) bad(`$.casts.lx[${i}]`, `landing point ${hasPoint ? 'present' : 'missing'} for method ${m}`);
  });
  return out;
}
