// Board sentences (SPEC §5.2): every sentence is a template filled from counts, no free prose. Interim home until C's
// src/shared/calls/ takes them over (proposals/B.md, B-6). Inputs are plain numbers so the templates are testable.
import type { Site } from '../../../shared/contract/index.ts';
import { ABILITIES, abilityInfo } from '../../../shared/abilities/catalogue.ts';
import { ciText, fmtClock, fmtDate, sideWord, wilson } from '../../ui/format.ts';
import type { Collision, LastMeeting, ReadCounts, Scoped, Setup } from './model.ts';

const SITES: readonly Site[] = ['A', 'B', 'C'];
const RIFLES: ReadonlySet<string> = new Set(['vandal', 'phantom', 'bulldog', 'guardian']);
const AGENTS = new Map<string, string>(Object.values(ABILITIES).map((a) => [a.agent.toLowerCase().replace('/', ''), a.agent]));

/** GRID agent id (lower case) → official display name from the ability catalogue ("kayo" → "KAY/O"). */
export function agentName(grid: string): string {
  return AGENTS.get(grid.toLowerCase().replace('/', '')) ?? (grid ? grid[0]!.toUpperCase() + grid.slice(1) : grid);
}

/** "buy phase" before the barrier drop, else the clock ("0:10"). */
export function when(t: number): string {
  return t < 0 ? 'buy phase' : fmtClock(t);
}

/** A headline split in plain text and emphasised runs (rendered as <em>). */
export type Rich = (string | { em: string })[];

export interface Tile {
  /** Which rate this is (its league counterpart and backtest forecast, league.ts / track.ts). */
  metric: 'firstKill' | 'noPlantWins' | 'planted' | 'plantWins';
  n: number;
  N: number;
  label: string;
  /** Second line instead of the interval (per-site breakdown); undefined = the 95 % interval. */
  sub?: string;
}

export interface ReadView {
  headline: Rich;
  tiles: Tile[];
  meeting: string | undefined;
}

export function readView(rc: ReadCounts, meeting: LastMeeting | undefined, homeName: string): ReadView {
  const def = rc.side === 'def';
  const siteLine = SITES.filter((s) => rc.bySite[s][1] > 0).map((s) => `${s} ${rc.bySite[s][0]}/${rc.bySite[s][1]}`).join(' · ');
  const rate = (n: number, N: number) => (N ? n / N : 0);
  let headline: Rich;
  if (def && rc.noPlant >= 10 && rate(rc.noPlantWon, rc.noPlant) >= 0.8 && rate(rc.plantedWon, rc.planted) <= 0.45) {
    headline = [
      'They live on the opening pick: ', { em: `${rc.noPlantWon} of ${rc.noPlant}` }, ' rounds won without a plant, only ',
      { em: `${rc.plantedWon} of ${rc.planted}` }, ' once the spike is down.',
    ];
  } else if (rate(rc.firstKills, rc.rounds) >= 0.55) {
    headline = ['They take the first duel: ', { em: `${rc.firstKills} of ${rc.rounds}` }, ` ${sideWord(rc.side)} rounds start with their kill.`];
  } else if (def) {
    headline = [
      'Their defense wins ', { em: `${rc.noPlantWon + rc.plantedWon} of ${rc.rounds}` }, ' rounds, ',
      { em: `${rc.plantedWon} of ${rc.planted}` }, ' of them after a plant.',
    ];
  } else {
    headline = [
      'They play for the plant: ', { em: `${rc.planted} of ${rc.rounds}` }, ' attack rounds plant, and ',
      { em: `${rc.plantedWon} of ${rc.planted}` }, ' of those are won.',
    ];
  }
  const tiles: Tile[] = def
    ? [
        { metric: 'firstKill', n: rc.firstKills, N: rc.rounds, label: 'first kills on defense' },
        { metric: 'noPlantWins', n: rc.noPlantWon, N: rc.noPlant, label: 'rounds won with no plant' },
        { metric: 'plantWins', n: rc.plantedWon, N: rc.planted, label: 'rounds won after a plant', ...(siteLine ? { sub: siteLine } : {}) },
      ]
    : [
        { metric: 'firstKill', n: rc.firstKills, N: rc.rounds, label: 'first kills on attack' },
        { metric: 'planted', n: rc.planted, N: rc.rounds, label: 'rounds with a plant' },
        { metric: 'plantWins', n: rc.plantedWon, N: rc.planted, label: 'rounds won after a plant', ...(siteLine ? { sub: siteLine } : {}) },
      ];
  let line: string | undefined;
  if (meeting && meeting.rounds > 0) {
    const res = meeting.score[0] > meeting.score[1] ? 'won' : 'lost';
    line = `vs ${homeName}, ${fmtDate(meeting.date, { year: false })}: they took the first kill in ${meeting.firstKills} of ${meeting.rounds} rounds; `
      + `${meeting.noPlant} ${meeting.noPlant === 1 ? 'round' : 'rounds'} ended with no plant. Map ${res} ${meeting.score[0]}–${meeting.score[1]}.`;
  }
  return { headline, tiles, meeting: line };
}

// -------------------------------------------------------------------------------------------------------------------
// Three calls (SPEC §5.3): the Board shows C's calls engine (src/shared/calls/). The templates below are the collision-duel
// and buy-phase-setup call types offered to C (proposals/B.md, B-6); tested, not rendered.

export interface BoardCall {
  title: string;
  detail: string;
  /** The two counts shown top right: [n, N] · [n, N]. */
  a: [number, number];
  b: [number, number];
  score: number;
}

export interface CallInputs {
  home: Scoped;
  opp: Scoped;
  collision: Collision | undefined;
  /** The utility the collision call names (see collisionSetup). */
  collisionSetup: Setup | undefined;
  setups: readonly Setup[];
  homeRead: ReadCounts;
  oppRead: ReadCounts;
  /** Our first contacts (t ≥ 0) by region, for the buy-phase setup call. */
  contacts: readonly { region: string | undefined; t: number }[];
  /** Region of a setup's zone (A, B, C, Mid, …). */
  regionOf: (s: Setup) => string | undefined;
}

const lo = (n: number, N: number) => wilson(n, N)[0];

/** SPEC §5.1: a call needs both of its counts ranked (N ≥ 10, Wilson lower bound ≥ 20 %). */
export function rankedPair(a: readonly [number, number], b: readonly [number, number]): boolean {
  return [a, b].every(([n, N]) => n >= 3 && N >= 10 && lo(n, N) >= 0.2);
}

/** "is up at 0:01" / "goes down in the buy phase". */
function upAt(t: number): string {
  return t < 0 ? 'goes down in the buy phase' : `is up at ${fmtClock(t)}`;
}

/** Their setup in the collision region that is up last before our median contact (else the strongest there). */
export function collisionSetup(c: Collision | undefined, setups: readonly Setup[], regionOf: (s: Setup) => string | undefined): Setup | undefined {
  if (!c) return undefined;
  const inRegion = setups.filter((s) => regionOf(s) === c.region);
  return inRegion.filter((s) => s.tMed <= c.ourMed).sort((a, b) => b.tMed - a.tMed)[0] ?? inRegion[0];
}

export function buildCalls(x: CallInputs): BoardCall[] {
  const calls: BoardCall[] = [];
  const weAttack = x.home.side === 'atk';
  const ourSide = sideWord(x.home.side);

  const score = (a: readonly [number, number], b: readonly [number, number]) => Math.min(lo(...a), lo(...b)) * Math.sqrt(Math.min(a[1], b[1]));
  const push = (call: Omit<BoardCall, 'score'>) => {
    if (rankedPair(call.a, call.b)) calls.push({ ...call, score: score(call.a, call.b) });
  };

  // 1 · the collision duel (M4 × the utility up before it)
  const c = x.collision;
  if (c) {
    const s = x.collisionSetup;
    const util = s
      ? `Their ${agentName(s.agent)} ${s.name} ${upAt(s.tMed)} in ${s.n} of ${s.N} rounds.`
      : `Their first kill there comes at ${fmtClock(c.theirMed)} (${c.theirShare[0]} of ${c.theirShare[1]} opening kills).`;
    push({
      title: `Don't take ${c.region} contact at ${fmtClock(c.ourMed)}`,
      detail: `Your first contact is at ${c.region} in ${c.ourShare[0]} of ${c.ourShare[1]} ${ourSide} rounds (median ${fmtClock(c.ourMed)}). ${util}`,
      a: c.ourShare, b: s ? [s.n, s.N] : c.theirShare,
    });
  }

  // 2 · the plant site (M5–M7): attacking, play for the site where our post-plant holds and theirs falls; defending,
  // stop the site where their post-plant wins and our retakes fail
  let site: Omit<BoardCall, 'score'> | undefined;
  let best = -1;
  for (const s of SITES) {
    if (weAttack) {
      const [aw, ap] = x.homeRead.bySite[s];
      const [dw, dp] = x.oppRead.bySite[s];
      const cand = { title: `Play for the ${s} plant`, detail: `You won ${aw} of ${ap} rounds after planting ${s}. Their ${s} falls in ${dp - dw} of ${dp} post-plants.`, a: [aw, ap] as [number, number], b: [dp - dw, dp] as [number, number] };
      if (rankedPair(cand.a, cand.b) && score(cand.a, cand.b) > best) { best = score(cand.a, cand.b); site = cand; }
    } else {
      const [aw, ap] = x.oppRead.bySite[s];
      const [dw, dp] = x.homeRead.bySite[s];
      const cand = { title: `Stop the ${s} plant before it lands`, detail: `They win ${aw} of ${ap} rounds after planting ${s}; your retakes of ${s} failed in ${dp - dw} of ${dp}.`, a: [dp - dw, dp] as [number, number], b: [aw, ap] as [number, number] };
      if (rankedPair(cand.a, cand.b) && score(cand.a, cand.b) > best) { best = score(cand.a, cand.b); site = cand; }
    }
  }
  if (site) push(site);

  // 3 · the Operator (M10–M12)
  const op = operatorCounts(x.opp);
  push({
    title: `Trade into ${op.holder}'s Operator`,
    detail: `Operator in ${op.rounds} of ${op.N} rounds, ${op.openingKills} opening ${op.openingKills === 1 ? 'kill' : 'kills'}. `
      + `When the Operator player dies, a rifle did it: ${op.rifleDeaths} of ${op.deaths}.`,
    a: [op.rounds, op.N], b: [op.rifleDeaths, op.deaths],
  });

  // 4 · a buy-phase setup where our first contact goes (M8/M9 timing × our contact timing)
  const contacts = x.contacts.filter((k) => k.t >= 0);
  for (const s of x.setups) {
    if (calls.length >= 3) break;
    if (s.tMed >= 0 || s === x.collisionSetup) continue;
    const region = x.regionOf(s);
    const here = contacts.filter((k) => k.region === region);
    if (!region || here.length === 0) continue;
    const t = here.map((k) => k.t).sort((p, q) => p - q)[here.length >> 1]!;
    push({
      title: `Clear ${s.player}'s ${s.name} before you hit ${region}`,
      detail: `${s.player}'s ${agentName(s.agent)} ${s.name} goes down in the buy phase in ${s.n} of ${s.N} rounds (${s.zone}). `
        + `Your first contact is at ${region} in ${here.length} of ${contacts.length} rounds, around ${fmtClock(t)}.`,
      a: [here.length, contacts.length], b: [s.n, s.N],
    });
  }
  return calls.sort((p, q) => q.score - p.score).slice(0, 3);
}

export interface OperatorCounts {
  /** Rounds with an Operator at the barrier drop, of N rounds; the most frequent holder. */
  rounds: number;
  N: number;
  holder: string;
  openingKills: number;
  /** Operator holders killed in those rounds, and those killed by a rifle. */
  deaths: number;
  rifleDeaths: number;
}

export function operatorCounts(scope: Scoped): OperatorCounts {
  const holders = new Map<string, number>();
  const holderRounds = new Map<number, Set<string>>();
  let openingKills = 0;
  for (const ri of scope.rounds) {
    const r = scope.shard.rounds[ri]!;
    if (r.opHolders.length) {
      holderRounds.set(ri, new Set(r.opHolders));
      for (const h of r.opHolders) holders.set(h, (holders.get(h) ?? 0) + 1);
    }
    if (r.fk?.by === 'us' && r.fk.weapon === 'operator') openingKills++;
  }
  const k = scope.shard.kills;
  let deaths = 0;
  let rifleDeaths = 0;
  for (let i = 0; i < k.round.length; i++) {
    const set = holderRounds.get(k.round[i]!);
    if (!set || k.killerTeam[i] !== 'them' || !set.has(k.victim[i]!)) continue;
    deaths++;
    if (RIFLES.has(k.weapon[i]!)) rifleDeaths++;
  }
  const holder = [...holders.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return { rounds: holderRounds.size, N: scope.rounds.length, holder, openingKills, deaths, rifleDeaths };
}

/**
 * The chip line of a setup: "80/88 rounds · buy phase · wall line". With a league rate (drawn after it by the map) the
 * line stops after the phase; how the point was placed stays in the tooltip and the halo.
 */
export function setupLine(s: Setup, withLeague = false): string {
  if (withLeague) return `${s.n}/${s.N} rounds · ${when(s.tMed)}`;
  const how = s.method === 'wall' ? 'wall line' : s.method === 'placed' ? 'placed' : 'est. landing';
  return `${s.n}/${s.N} rounds · ${when(s.tMed)} · ${how}`;
}

/** Tooltip lines of a setup. */
export function setupDetail(s: Setup): string[] {
  const info = abilityInfo(s.ability);
  const how = s.method === 'wall'
    ? 'Wall drawn at nominal length along the aim'
    : s.method === 'placed'
      ? 'Placed: a fixed distance along the aim'
      : `Estimated landing; halo = P80 error ${((s.r80 ?? 0) / 100).toFixed(1)} m${s.method === 'borrowed' ? ', borrowed calibration (not validated)' : ''}`;
  const [l, h] = wilson(s.n, s.N);
  return [
    setupLine(s),
    `${agentName(s.agent)}${info ? ` ${info.slot}` : ''} · ${s.zone} · ${s.maps} maps · ${ciText(l, h)}`,
    how,
  ];
}
