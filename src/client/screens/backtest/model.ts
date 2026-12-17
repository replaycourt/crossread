// What the Backtest screen shows, computed in the browser from the opponent's shards with the same shared code the
// prep's calibration runs (src/shared/backtest/): freeze the brief from rounds before the target, hash it, then score
// the target half. Build artefacts (data/calibration.json, data/backtests/<key>.json, proposals/C.md C-1) are read when
// present: the calibration line, and a check that the brief frozen at build time has the same hash. They are fetched
// only when manifest.json lists them, so a build without them makes no failing request.
import { computed } from '@preact/signals';
import type { CalibrationSummary, FeaturedBacktest, FeaturedMatchup, IndexTeam, MapId, Side, TeamMapShard } from '../../../shared/contract/index.ts';
import { eligibleTargets, runBacktest, type Backtest, type Eligible } from '../../../shared/backtest/backtest.ts';
import { historyFromShards, type LineupHistory } from '../../../shared/backtest/training.ts';
import { index, manifest, resource, shard, teamById, type Load } from '../../app/data.ts';

/** A prep output that this build may not have: 'absent' when manifest.json does not list it (never requested). */
export type Optional<T> = Load<T> | { state: 'absent'; path: string };

function optional<T>(path: string): Optional<T> {
  const m = manifest.value;
  if (m.state === 'loading') return { state: 'loading' };
  if (m.state !== 'ready' || !Object.hasOwn(m.data.hashes ?? {}, path)) return { state: 'absent', path };
  return resource<T>(path).value;
}

export const CALIBRATION_FILE = 'calibration.json';
export const calibration = computed(() => optional<CalibrationSummary>(CALIBRATION_FILE));

export function featuredFile(key: string): Optional<FeaturedBacktest> {
  return optional<FeaturedBacktest>(`backtests/${key.replace(':', '-')}.json`);
}

/** All of a team's shards (the roster era at t₀ spans maps); 'loading' until every listed map has answered. */
export function teamShards(team: IndexTeam): Load<TeamMapShard[]> {
  const out: TeamMapShard[] = [];
  for (const map of Object.keys(team.maps) as MapId[]) {
    const s = shard(team.id, map);
    if (s.state === 'loading') return { state: 'loading' };
    if (s.state === 'ready') out.push(s.data);
  }
  return { state: 'ready', data: out };
}

export interface BacktestInput {
  home: string;
  opp: string;
  map: MapId;
  /** The opponent's side in the scored half. */
  side: Side;
  /** Requested target game key (route param), if any. */
  target?: string;
  level: number;
}

export interface BacktestView {
  bt: Backtest;
  shard: TeamMapShard;
  oppTeam: IndexTeam;
  /** Index into shard.games of the target map. */
  target: number;
  side: Side;
  level: number;
  eligible: Eligible[];
  /** Rounds of the scored half the other team (the home side) won. */
  homeHalfWon: number;
  featured: boolean;
}

export type BacktestLoad =
  | { state: 'loading' }
  | { state: 'missing'; path: string }
  | { state: 'error'; message: string }
  | { state: 'none'; oppTeam: IndexTeam; side: Side; map: MapId; otherSide: boolean };

const cache = new Map<string, BacktestView>();

function pickTarget(list: readonly Eligible[], input: BacktestInput, featured: readonly FeaturedMatchup[]): Eligible | undefined {
  const bySide = list.filter((e) => e.side === input.side);
  const exact = input.target ? bySide.find((e) => e.key === input.target) : undefined;
  if (exact) return exact;
  const f = featured.find((x) => x.home === input.home && x.opp === input.opp && x.map === input.map && x.backtest);
  const feat = f ? bySide.find((e) => e.key === f.backtest) : undefined;
  if (feat) return feat;
  const vsHome = bySide.filter((e) => e.opp === input.home).sort((a, b) => (a.date < b.date ? 1 : -1));
  return vsHome[0] ?? [...bySide].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
}

export function loadBacktest(input: BacktestInput): BacktestLoad | { state: 'ready'; data: BacktestView } {
  const i = index.value;
  if (i.state !== 'ready') return i.state === 'loading' ? i : i.state === 'missing' ? i : { state: 'error', message: i.message };
  const oppTeam = teamById(input.opp);
  if (!oppTeam) return { state: 'error', message: `unknown team ${input.opp}` };
  const main = shard(input.opp, input.map);
  if (main.state === 'loading') return main;
  if (main.state === 'missing') return main;
  if (main.state === 'error') return { state: 'error', message: main.message };
  const all = teamShards(oppTeam);
  if (all.state !== 'ready') return { state: 'loading' };
  const history: LineupHistory = historyFromShards(all.data);
  const eligible = eligibleTargets(main.data, { history }).sort((a, b) => (a.date < b.date ? 1 : -1));
  const pick = pickTarget(eligible, input, i.data.featured);
  if (!pick) return { state: 'none', oppTeam, side: input.side, map: input.map, otherSide: eligible.some((e) => e.side !== input.side) };
  const key = `${input.opp}|${input.map}|${pick.key}|${input.side}|${input.level}`;
  let view = cache.get(key);
  if (!view) {
    const bt = runBacktest(main.data, { target: pick.game, side: input.side, history, level: input.level });
    const homeHalfWon = bt.score.targetRounds.filter((ri) => !main.data.rounds[ri]!.won).length;
    const featured = i.data.featured.some((f) => f.backtest === pick.key && f.opp === input.opp);
    view = { bt, shard: main.data, oppTeam, target: pick.game, side: input.side, level: input.level, eligible, homeHalfWon, featured };
    cache.set(key, view);
  }
  return { state: 'ready', data: view };
}
