// The league next to a habit (gap close, COMPETITION-2026-12-17 §4.2): for every habit rate the Board, Counters and
// the Brief show (The Read tiles, numbered setups), the same rate for the OTHER teams on the same map and side, in the
// same circuit and patch major (SPEC §5 M14 groups), from data/baselines/<map>.json minus the team's own rounds
// (src/shared/metrics/league.ts). Every note carries both n/N; "clear" only when the 95 % intervals do not overlap.
// Pure (no DOM): text templates in, numbers out, unit-tested in league.test.ts.
import type { Baselines, Count, Phase, Side, TeamMapShard } from '../../../shared/contract/index.ts';
import { compareToLeague, groupKey, leagueOf, LEAGUE_MIN, ratioText, type League } from '../../../shared/metrics/league.ts';
import { phaseOf } from '../../../shared/metrics/phase.ts';
import { abilityInfo } from '../../../shared/abilities/catalogue.ts';
import { abilityLabel, agentLabel, mapLabel, phaseLabel, sideLabel, zonePreposition } from '../../../shared/calls/text.ts';
import { pct } from '../../ui/format.ts';
import { readCounts, type Scoped, type Setup } from './model.ts';

/** Team-level rates with a league counterpart. */
export type LeagueMetric = 'firstKill' | 'noPlantWins' | 'planted' | 'plantWins' | 'operator';

export interface LeagueNote {
  /** Inline text next to the team's number: "league 6%" (or "no league rate"). */
  text: string;
  /** 'above' / 'below': the team's and the league's 95 % intervals do not overlap; 'level': they do; 'none': no rate. */
  clear: 'above' | 'below' | 'level' | 'none';
  /** Tooltip / receipts lines: the league n/N, the comparison, who the league is. */
  lines: string[];
  league?: Count;
  own?: Count;
}

export interface LeagueView {
  league: League;
  map: string;
  side: Side;
  /** "11 other Game Changers NA teams · Haven defense · patch 12". */
  who: string;
  /** Why no rate is shown, when the sample is too small. */
  why: string | undefined;
}

/** The scouted team's league on its map and side: groups = circuit and patch major of the games in scope. */
export function leagueView(base: Baselines, scope: Scoped, teamCircuit: string): LeagueView {
  const shard = scope.shard;
  const groupOf = (g: TeamMapShard['games'][number]) => groupKey(g.circuit ?? teamCircuit, g.patch);
  const groups = new Set<string>();
  const seen = new Set<number>();
  for (const ri of scope.rounds) {
    const gi = shard.rounds[ri]!.g;
    if (seen.has(gi)) continue;
    seen.add(gi);
    groups.add(groupOf(shard.games[gi]!));
  }
  const league = leagueOf(base, shard, { side: scope.side, groups, groupOf });
  const circuits = [...new Set(league.groups.map((g) => g.split('|')[0]!))];
  const majors = [...new Set(league.groups.map((g) => g.split('|')[1]!))].sort((a, b) => Number(a) - Number(b));
  const teams = league.teams === undefined ? 'other' : `${league.teams} other`;
  const where = `${mapLabel(shard.map)} ${sideLabel(scope.side)}`;
  const patch = majors.length ? ` · patch ${majors.join(' and ')}` : '';
  const who = `${teams} ${circuits.join(' and ') || 'league'} ${league.teams === 1 ? 'team' : 'teams'} · ${where}${patch}`;
  let why: string | undefined;
  if (!league.usable) {
    why = league.teams !== undefined && league.teams < LEAGUE_MIN.teams
      ? `No league rate: ${league.teams === 0 ? 'no other team' : 'only 1 other team'} played ${where} in this circuit and patch.`
      : `No league rate: other teams played only ${league.rounds} ${where} rounds in this circuit and patch (under ${LEAGUE_MIN.rounds}).`;
  }
  return { league, map: mapLabel(shard.map), side: scope.side, who, why };
}

function compareLine(own: Count, league: Count): { clear: LeagueNote['clear']; line: string } {
  const c = compareToLeague(own, league);
  if (!c) return { clear: 'level', line: '' };
  if (c.clear === 'level') return { clear: 'level', line: 'No clear difference from the league: the 95% intervals overlap.' };
  const ratio = c.ratio === undefined ? 'far above the league rate' : `${ratioText(c.ratio)} the league rate`;
  return { clear: c.clear, line: c.clear === 'above' ? `${cap(ratio)}; the 95% intervals do not overlap.` : `Below the league rate (${c.ratio === undefined ? '–' : ratioText(c.ratio)}); the 95% intervals do not overlap.` };
}

function cap(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

function none(v: LeagueView): LeagueNote {
  return { text: 'no league rate', clear: 'none', lines: [v.why ?? 'No league rate for this number.'] };
}

/** "took the first kill in 53% of rounds": what the other teams did, with the rate filled in. */
const METRIC_WORDS: Record<LeagueMetric, (p: string) => string> = {
  firstKill: (p) => `took the first kill in ${p} of rounds`,
  noPlantWins: (p) => `won ${p} of their rounds without a plant`,
  planted: (p) => `planted in ${p} of rounds`,
  plantWins: (p) => `won ${p} of their rounds after a plant`,
  operator: (p) => `had an Operator in ${p} of rounds`,
};

/** League note for a team-level rate (The Read tiles, Counters evidence). */
export function metricNote(v: LeagueView | undefined, metric: LeagueMetric, own: Count): LeagueNote | undefined {
  if (!v) return undefined;
  if (v.why) return none(v);
  const l = v.league;
  const league = metric === 'firstKill' ? l.firstKill : metric === 'operator' ? l.operator : metric === 'noPlantWins' ? l.noPlantWins : metric === 'planted' ? l.planted : l.plantWins;
  if (!league || league[1] === 0) return none({ ...v, why: v.why ?? 'No league rate: the baselines of this build do not count this number.' });
  const cmp = compareLine(own, league);
  return {
    text: `league ${pct(league[0] / league[1])}`,
    clear: cmp.clear,
    lines: [`League: other teams ${METRIC_WORDS[metric](pct(league[0] / league[1]))} · ${league[0]} of ${league[1]}`, cmp.line, `Other teams: ${v.who}`].filter(Boolean),
    league, own,
  };
}

/** The M8 key a setup is compared on: the zone and phase most of its casts share (cast zone column, round phase). */
export function setupKey(s: Setup, shard: TeamMapShard): { zone: string; phase: Phase } {
  const counts = new Map<string, number>();
  for (const c of s.casts) {
    const key = `${shard.casts.zone[c.i] ?? s.zone}|${phaseOf(c.t)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? `${s.zone}|${phaseOf(s.tMed)}`;
  const [zone, phase] = best.split('|') as [string, Phase];
  return { zone, phase };
}

/** The team's own M8 count of a habit in scope: rounds the player cast it (zone, phase) of rounds on that agent. */
export function ownHabit(scope: Scoped, player: string, agent: string, ability: string, zone: string, phase: Phase): Count {
  const shard = scope.shard;
  const c = shard.casts;
  const inScope = new Uint8Array(shard.rounds.length);
  let N = 0;
  for (const ri of scope.rounds) {
    const g = shard.games[shard.rounds[ri]!.g]!;
    if (!g.lineup.some((p, k) => p === player && g.agents[k] === agent)) continue;
    inScope[ri] = 1;
    N++;
  }
  const hit = new Set<number>();
  for (let i = 0; i < c.round.length; i++) {
    const r = c.round[i]!;
    if (!inScope[r] || hit.has(r)) continue;
    if (c.player[i] === player && c.agent[i] === agent && c.ability[i] === ability && c.zone[i] === zone && phaseOf(c.t[i]!) === phase) hit.add(r);
  }
  return [hit.size, N];
}

/** League note for a numbered setup: same agent, ability, zone and phase on the other teams. */
export function setupNote(v: LeagueView | undefined, s: Setup, scope: Scoped): LeagueNote | undefined {
  if (!v) return undefined;
  if (v.why) return none(v);
  const { zone, phase } = setupKey(s, scope.shard);
  const league = v.league.habit(s.agent, s.ability, zone, phase);
  const agent = agentLabel(s.agent);
  if (league[1] < LEAGUE_MIN.rounds) {
    return { text: 'no league rate', clear: 'none', lines: [`No league rate: other teams played ${agent} on ${v.map} ${sideLabel(v.side)} in only ${league[1]} rounds here.`] };
  }
  const own = ownHabit(scope, s.player, s.agent, s.ability, zone, phase);
  const habit = `${abilityLabel(s.ability)} ${zonePreposition(abilityInfo(s.ability)?.kind)} ${zone}, ${phaseLabel(phase)}`;
  const cmp = compareLine(own, league);
  return {
    text: `league ${pct(league[0] / league[1])}`,
    clear: cmp.clear,
    lines: [
      `League: other teams' ${agent} players did it in ${pct(league[0] / league[1])} of their rounds · ${league[0]} of ${league[1]}`,
      `Same habit (${habit}): ${s.player} ${own[0]} of ${own[1]} rounds. ${cmp.line}`.trim(),
      `Other teams: ${v.who}`,
    ],
    league, own,
  };
}

/** League notes of a counter card's evidence line (Counters, Brief page 2): label + note per team-level rate. */
export function counterNotes(v: LeagueView | undefined, card: 'duel' | 'plant' | 'operator', scope: Scoped): { label: string; note: LeagueNote }[] {
  if (!v) return [];
  const rc = readCounts(scope);
  const out: { label: string; note: LeagueNote | undefined }[] = [];
  if (card === 'duel') out.push({ label: 'first kill', note: metricNote(v, 'firstKill', [rc.firstKills, rc.rounds]) });
  if (card === 'plant') {
    if (scope.side === 'def') out.push({ label: 'won with no plant', note: metricNote(v, 'noPlantWins', [rc.noPlantWon, rc.noPlant]) });
    else out.push({ label: 'planted', note: metricNote(v, 'planted', [rc.planted, rc.rounds]) });
    out.push({ label: 'won after a plant', note: metricNote(v, 'plantWins', [rc.plantedWon, rc.planted]) });
  }
  if (card === 'operator') {
    const op = scope.rounds.filter((ri) => scope.shard.rounds[ri]!.opHolders.length > 0).length;
    out.push({ label: 'Operator', note: metricNote(v, 'operator', [op, scope.rounds.length]) });
  }
  return out.flatMap((x) => (x.note ? [{ label: x.label, note: x.note }] : []));
}

/** "first kill 55%" for a counter's league line ("no league rate" without one). */
export function labelled(label: string, note: LeagueNote): LeagueNote {
  if (note.clear === 'none' || !note.league) return note;
  return { ...note, text: `${label} ${pct(note.league[0] / note.league[1])}` };
}
