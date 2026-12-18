// Board sentences (SPEC §5.2): every sentence is a template filled from counts, no free prose. The calls themselves come
// from C's src/shared/calls/ (counters.ts); this file keeps The Read, the setup lines and the collision setup. Inputs
// are plain numbers so the templates are testable. The Voice says who "they" and "you" are ("Scout yourself": self.ts).
import type { Site } from '../../../shared/contract/index.ts';
import { ABILITIES, abilityInfo } from '../../../shared/abilities/catalogue.ts';
import { ciText, fmtClock, fmtDate, sideWord, wilson } from '../../ui/format.ts';
import type { Collision, LastMeeting, ReadCounts, Setup } from './model.ts';
import { THEM_VIEW, type Voice } from './self.ts';

const SITES: readonly Site[] = ['A', 'B', 'C'];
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

/** The Read of the scouted team; `homeName` is the other team (the last meeting's opponent). */
export function readView(rc: ReadCounts, meeting: LastMeeting | undefined, homeName: string, v: Voice = THEM_VIEW): ReadView {
  const def = rc.side === 'def';
  const siteLine = SITES.filter((s) => rc.bySite[s][1] > 0).map((s) => `${s} ${rc.bySite[s][0]}/${rc.bySite[s][1]}`).join(' · ');
  const rate = (n: number, N: number) => (N ? n / N : 0);
  let headline: Rich;
  if (def && rc.noPlant >= 10 && rate(rc.noPlantWon, rc.noPlant) >= 0.8 && rate(rc.plantedWon, rc.planted) <= 0.45) {
    headline = [
      `${v.s.Subj} live on the opening pick: `, { em: `${rc.noPlantWon} of ${rc.noPlant}` }, ' rounds won without a plant, only ',
      { em: `${rc.plantedWon} of ${rc.planted}` }, ' once the spike is down.',
    ];
  } else if (rate(rc.firstKills, rc.rounds) >= 0.55) {
    headline = [`${v.s.Subj} take the first duel: `, { em: `${rc.firstKills} of ${rc.rounds}` }, ` ${sideWord(rc.side)} rounds start with ${v.s.poss} kill.`];
  } else if (def) {
    headline = [
      `${v.s.Poss} defense wins `, { em: `${rc.noPlantWon + rc.plantedWon} of ${rc.rounds}` }, ' rounds, ',
      { em: `${rc.plantedWon} of ${rc.planted}` }, ' of them after a plant.',
    ];
  } else {
    headline = [
      `${v.s.Subj} play for the plant: `, { em: `${rc.planted} of ${rc.rounds}` }, ' attack rounds plant, and ',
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
    // "Map won / lost" is always said from "your" side: the home team's normally, the scouted team's when it is you
    const [a, b] = v.self ? [meeting.score[1], meeting.score[0]] : meeting.score;
    const res = a > b ? 'won' : 'lost';
    line = `vs ${homeName}, ${fmtDate(meeting.date, { year: false })}: ${v.s.subj} took the first kill in ${meeting.firstKills} of ${meeting.rounds} rounds; `
      + `${meeting.noPlant} ${meeting.noPlant === 1 ? 'round' : 'rounds'} ended with no plant. Map ${res} ${a}–${b}.`;
  }
  return { headline, tiles, meeting: line };
}

// -------------------------------------------------------------------------------------------------------------------
// The utility the collision box names (the Board's three calls come from src/shared/calls/counters.ts)

/** Their setup in the collision region that is up last before our median contact (else the strongest there). */
export function collisionSetup(c: Collision | undefined, setups: readonly Setup[], regionOf: (s: Setup) => string | undefined): Setup | undefined {
  if (!c) return undefined;
  const inRegion = setups.filter((s) => regionOf(s) === c.region);
  return inRegion.filter((s) => s.tMed <= c.ourMed).sort((a, b) => b.tMed - a.tMed)[0] ?? inRegion[0];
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
