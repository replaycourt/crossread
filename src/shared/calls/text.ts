// Words and figures for every generated sentence (SPEC §5.2): in-game agent and ability names from the catalogue,
// community callout names, round clock as the game shows it. Same formats as the UI kit (src/client/ui/format.ts),
// kept here because sentences are built in shared code (no DOM, testable in node).
import type { MapId, Phase, Side } from '../contract/index.ts';
import { ABILITIES, abilityInfo, type AbilityKind } from '../abilities/catalogue.ts';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

/** "0:28" from round time (s since the barrier drop); "buy" for the buy phase. */
export function clock(t: number): string {
  if (!Number.isFinite(t)) return '–';
  if (t < 0) return 'buy';
  const s = Math.floor(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** "20 Jul 2026" (UTC); `year: false` → "20 Jul". */
export function day(iso: string, opts: { year?: boolean } = {}): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  const base = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return opts.year === false ? base : `${base} ${d.getUTCFullYear()}`;
}

/** "20 July" for headlines. */
export function dayLong(iso: string): string {
  const d = new Date(iso);
  const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return Number.isNaN(d.getTime()) ? '–' : `${d.getUTCDate()} ${names[d.getUTCMonth()]}`;
}

export function mapLabel(map: MapId | string): string {
  return map ? map[0]!.toUpperCase() + map.slice(1) : '';
}

export function sideLabel(side: Side): 'attack' | 'defense' {
  return side === 'atk' ? 'attack' : 'defense';
}

/** Who plays a side, as a plural noun: "attackers" / "defenders". */
export function sideTeam(side: Side): 'attackers' | 'defenders' {
  return side === 'atk' ? 'attackers' : 'defenders';
}

export function flip(side: Side): Side {
  return side === 'atk' ? 'def' : 'atk';
}

const AGENTS = new Map<string, string>(Object.values(ABILITIES).map((a) => [a.agent.toLowerCase(), a.agent]));

/** GRID agent name (lower case) → official display name ("kay/o" → "KAY/O"). */
export function agentLabel(grid: string): string {
  return AGENTS.get(grid.toLowerCase()) ?? (grid ? grid[0]!.toUpperCase() + grid.slice(1) : grid);
}

/** Official ability name; all-caps ultimate names in title case ("GATECRASH" → "Gatecrash"). */
export function abilityLabel(id: string): string {
  const name = abilityInfo(id)?.name ?? id.replace(/-/g, ' ');
  if (name !== name.toUpperCase()) return name;
  return name.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
}

/** How a cast relates to its zone, by landing kind (the zone is the landing estimate, wall middle or cast spot). */
export function zonePreposition(kind: AbilityKind | undefined): string {
  switch (kind) {
    case 'thrown':
    case 'bolt':
      return 'into';
    case 'placed':
      return 'at';
    case 'wall':
      return 'across';
    default:
      return 'from';
  }
}

export function phaseLabel(phase: Phase): string {
  switch (phase) {
    case 'buy': return 'buy phase';
    case '0-15': return '0:00–0:15';
    case '15-30': return '0:15–0:30';
    case '30-60': return '0:30–1:00';
    case '60+': return 'after 1:00';
  }
}

/** "1 round" / "12 rounds". */
export function count(n: number, word: string, many = `${word}s`): string {
  return `${n} ${n === 1 ? word : many}`;
}

/** "14 of 17". */
export function of(n: number, N: number): string {
  return `${n} of ${N}`;
}

/** Small numbers as words in sentences ("the 3 that broke" stays a figure; "one", "two" read better alone). */
export function numberWord(n: number): string {
  return ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] ?? String(n);
}

/** Proportion → "63%". */
export function percent(p: number): string {
  if (!Number.isFinite(p)) return '–';
  const v = Math.round(p * 100);
  if (v === 0 && p > 0) return '<1%';
  if (v === 100 && p < 1) return '>99%';
  return `${v}%`;
}
