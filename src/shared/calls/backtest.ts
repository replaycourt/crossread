// Sentences of the Backtest screen (SPEC §2.4, §7): pattern names, the headline generated from the score, the source
// line, band footers, the between-maps alert and the model-check line. Numbers in, text out; no free prose.
import type { ShardGame, Side } from '../contract/index.ts';
import { abilityInfo } from '../abilities/catalogue.ts';
import type { Alert } from '../backtest/deviation.ts';
import type { Pattern } from '../backtest/patterns.ts';
import type { CalibrationSummary } from '../backtest/calibration.ts';
import type { ForecastRow, Scorecard } from '../backtest/score.ts';
import { em, rich, type Rich } from './rich.ts';
import { abilityLabel, agentLabel, count, dayLong, flip, mapLabel, numberWord, of, percent, phaseLabel, sideLabel, zonePreposition } from './text.ts';

export interface PatternLabel {
  /** "Viper Poison Cloud into C Window". */
  title: string;
  /** "melya · buy phase". */
  sub: string;
  /** Short form for alerts and flags: "Poison Cloud into C Window". */
  short: string;
}

/** Name of a forecast pattern as players say it; `side` is the forecast team's side. */
export function patternLabel(p: Pattern, side: Side): PatternLabel {
  switch (p.kind) {
    case 'habit': {
      const ability = abilityLabel(p.ability!);
      const where = `${zonePreposition(abilityInfo(p.ability!)?.kind)} ${p.zone}`;
      return {
        title: `${agentLabel(p.agent!)} ${ability} ${where}`,
        sub: `${p.player} · ${phaseLabel(p.phase!)}`,
        short: `${ability} ${where}`,
      };
    }
    case 'operator':
      return { title: 'Operator bought', sub: 'any player, at the barrier drop', short: 'Operator bought' };
    case 'firstKill':
      return { title: 'They take the first kill', sub: 'any weapon', short: 'their first kill' };
    case 'duel':
      return {
        title: p.region === 'Mid' ? 'Opening duel in Mid' : `Opening duel on ${p.region}`,
        sub: 'first kill of the round, either team', short: `opening duel on ${p.region}`,
      };
    case 'noPlant':
      return side === 'def'
        ? { title: 'Round ends without a plant', sub: 'outcome', short: 'no plant' }
        : { title: 'They do not plant', sub: 'outcome', short: 'no plant' };
    case 'win':
      return { title: 'They win the round', sub: 'outcome', short: 'round won' };
  }
}

/** "Would it have called 20 July? 9 of 12 forecasts held, and the 3 that broke were the read." */
export function headline(score: Scorecard, targetDate: string): { lead: Rich; held: Rich; tail: Rich } {
  const day = dayLong(targetDate);
  const miss = score.scored - score.held;
  const lead = rich`Would it have called ${day}? `;
  if (score.scored === 0) return { lead, held: [{ em: 'No forecast could be scored' }], tail: ['.'] };
  if (miss === 0) return { lead, held: [{ em: `All ${score.scored} forecasts held` }], tail: [': they played as before.'] };
  return {
    lead,
    held: [{ em: `${of(score.held, score.scored)} forecasts held` }],
    tail: [miss === 1 ? ', and the one that broke was the read.' : `, and the ${miss} that broke were the read.`],
  };
}

export interface SourceInput {
  oppName: string;
  homeName: string;
  map: string;
  /** Forecast team's side. */
  side: Side;
  trainingMaps: number;
  trainingRounds: number;
  targetRounds: number;
  /** The target game from the forecast team's shard (result = [them, home]). */
  game: ShardGame;
  /** Rounds of the scored half the home team won. */
  homeHalfWon: number;
}

/** "Forecasts from FlyQuest Red's 7 earlier Haven maps (88 defense rounds), scored on the 12 rounds Cloud9 GC attacked. Map lost 9–13; attack half 3–9." */
export function sourceLine(s: SourceInput): string {
  const homeSide = flip(s.side);
  const verb = homeSide === 'atk' ? 'attacked' : 'defended';
  const [them, us] = s.game.result;
  const outcome = us > them ? 'won' : 'lost';
  return `Forecasts from ${s.oppName}’s ${s.trainingMaps} earlier ${mapLabel(s.map)} maps (${s.trainingRounds} ${sideLabel(s.side)} rounds), `
    + `scored on the ${s.targetRounds} rounds ${s.homeName} ${verb}. Map ${outcome} ${us}–${them}; ${sideLabel(homeSide)} half ${s.homeHalfWon}–${s.targetRounds - s.homeHalfWon}.`;
}

/** Footer of the forecast table: "9 of 12 inside the band · about 10 expected if nothing had changed". */
export function bandFooter(score: Scorecard): string {
  return `${of(score.held, score.scored)} inside the band · about ${Math.round(score.expectedHeld)} expected if nothing had changed`;
}

export function statusWord(row: ForecastRow): string {
  switch (row.status) {
    case 'held': return 'held';
    case 'more': return 'more';
    case 'less': return 'less';
    case 'void': return 'not scored';
  }
}

/** "expected 8.5 of 12 · band 6–10". */
export function expectationLine(row: ForecastRow): string {
  if (!row.band) return 'not scored';
  return `expected ${row.expected.toFixed(1)} of ${row.N} · band ${row.band.lo}–${row.band.hi}`;
}

/** Why a row is void: "melya not on Viper this map". */
export function voidReason(p: Pattern): string {
  return p.kind === 'habit' ? `${p.player} not on ${agentLabel(p.agent!)} this map` : 'no rounds to score';
}

export function alertCaption(a: Alert): string {
  return `Between-maps alert · after round ${a.after}`;
}

/** "Viper Poison Cloud into C Window: 0 of 6 (expected about 4)". */
export function alertTitle(a: Alert, side: Side): string {
  return `${patternLabel(a.pattern, side).title}: ${of(a.count, a.n)} (expected about ${Math.round(a.expected)})`;
}

export function alertBody(): string {
  return 'CROSSREAD re-scores the brief as soon as a half’s rounds are in: a pattern outside its 90 % band (under 5 % '
    + 'chance if nothing had changed) is flagged with its rounds before the next map. After each map, and between maps '
    + 'where a feed is available.';
}

export function noAlertText(): string {
  return 'No pattern left its 90 % band during the half: nothing would have been flagged between maps.';
}

export function independenceNote(): string {
  return 'Bands treat the rounds of a map as independent draws around a rate that varies from map to map; one change '
    + 'of plan moves several rows at once. Read the misses together, not one by one.';
}

/** "Across 10,030 forecasts on 527 maps in the data, 81% landed inside their 80% band (the bands carry 83% on average)." */
export function modelCheck(c: CalibrationSummary): Rich {
  const n = c.forecasts.toLocaleString('en-US');
  return rich`Across ${em(n)} forecasts on ${em(c.maps.toLocaleString('en-US'))} maps in the data, ${em(percent(c.share80))} landed inside their 80% band (the bands carry ${percent(c.expected80)} of the probability on average).`;
}

export function trainingNote(maps: number, flagged: number, excluded: number): string {
  const parts = [count(maps, 'map')];
  if (flagged) parts.push(`${numberWord(flagged)} from a GRID-flagged session`);
  if (excluded) parts.push(`${count(excluded, 'earlier map')} left out (other lineup or same series)`);
  return parts.join(' · ');
}
