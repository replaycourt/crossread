// Counters with receipts (SPEC §2.3) and their calls (§5.3): how the opponent's side has lost on this map, proved by
// the rounds where it happened, joined with the home team's own numbers. Pure: inputs are the two shards and the
// round indices in scope (the same `TeamScope.rounds` the Board counts from); outputs are counts, receipts and
// template sentences. Three cards:
// - duel (M2 × M13): the region where their rounds start with a duel, and what winning or losing it meant
// - plant (M5–M7, M6): rounds with and without a plant, per site
// - operator (M10–M12): who holds it, what it won, what killed it
import type { MapGeometry, ShardRound, Side, Site, TeamMapShard } from '../contract/index.ts';
import { zoneOf } from '../metrics/zones.ts';
import { regionOfZone, type Region } from '../backtest/patterns.ts';
import { evidence, overlaps, wilson } from '../stats/wilson.ts';
import { em, rich, type Rich } from './rich.ts';
import { clock, count, flip, mapLabel, of, sideLabel, sideTeam } from './text.ts';
import { weaponClass, weaponLabel } from '../metrics/weapons.ts';
import { operatorProfile, type OperatorProfile } from '../metrics/operator.ts';

export type Count = [number, number];

export interface TeamRounds {
  id: string;
  name: string;
  shard: TeamMapShard;
  /** Round indices in scope on the side this team plays in the view. */
  rounds: readonly number[];
}

export interface CountersInput {
  opp: TeamRounds;
  home: TeamRounds;
  /** The opponent's side ("they defend" = 'def'); the home team plays the other side. */
  side: Side;
  /** Callouts, to name the zone of a killer's spot (Operator angles). */
  callouts?: MapGeometry['callouts'];
  /** Plant sites, for the Operator's forward / back split. */
  sites?: MapGeometry['sites'];
}

export interface Bar {
  label: string;
  n: number;
  N: number;
  tone: 'c9' | 'opp';
  maps: number;
}

export interface Receipt {
  /** Game key and round number (stable row key). */
  id: string;
  /** The shard the round comes from (team, map) and its game key: what the round replay opens. */
  team: string;
  map: MapGeometry['map'];
  key: string;
  date: string;
  oppName: string;
  /** Round number in the map. */
  r: number;
  /** Round time to jump to in the VOD. */
  t: number;
  what: string;
  /** Did the side the home team plays win this round? (the badge colour) */
  homeSideWon: boolean;
  /** "ATK WIN" / "DEF WIN". */
  result: string;
  /** A round of the home team against this opponent (marked in the table). */
  ours: boolean;
  flagged: boolean;
}

export interface MiniLine { x0: number; y0: number; x1: number; y1: number; tone: 'c9' | 'opp' | 'op' }
export interface MiniPoint { x: number; y: number; kind: 'kill' | 'killer' | 'plant'; tone: 'c9' | 'opp' | 'op' }

/** What a counter card's mini-map draws (world cm); `focus` = region to frame. */
export interface MiniSpec {
  focus?: Region;
  lines: MiniLine[];
  points: MiniPoint[];
}

export interface Call {
  id: string;
  kind: 'duel' | 'plant' | 'operator';
  title: string;
  detail: Rich;
  /** The two n/N the call stands on: [home team's number, the opponent's number]. */
  pairs: [Count, Count];
  lead: boolean;
  /** SPEC §5.3: Newcombe lower bound of the effect × √N of the weaker side (0 when the effect is not clear). */
  score: number;
}

export type CounterId = 'duel' | 'plant' | 'operator';

export interface CounterCard {
  id: CounterId;
  title: string;
  evidence: Rich;
  bars: Bar[];
  /** The two proportions the card compares; intervals overlap → "lead, not proof". */
  compare: { a: Count; b: Count; lead: boolean };
  receiptsCaption: string;
  receipts: Receipt[];
  mini: MiniSpec;
  call?: Call;
  /** Operator card: when, from where and on which buys (M17). */
  profile?: OperatorProfile;
  /** Ranked rule on the card's main bar fails: hatched, never first (SPEC §5.1). */
  thin: boolean;
  sort: { evidence: number; effect: number; recency: string };
}

/** A filter can leave the home team without rounds: no call when its own number would read "0 of 0". */
function withCall(call: Call): { call?: Call } {
  return call.pairs[0][1] > 0 ? { call } : {};
}

/** Why a card has no call: the home team's number it would stand on has no rounds behind it (SPEC §2.7). */
export function noCallReason(id: CounterId, home: string): string {
  const missing = { duel: 'no round with the opening kill', plant: 'no round with a plant on that site', operator: 'no opening death' }[id];
  return `No call: ${home} has ${missing} in this selection.`;
}

export const TRADE_WINDOW_S = 5;
/** SPEC §5.1: a counter is shown (hatched when thin) from 3 rounds behind it; under 3 it is hidden. */
export const MIN_SHOWN = 3;
export const EARLY_OP_DEATH_S = 25;

// ---------------------------------------------------------------------------------------------------------------

interface Ctx {
  shard: TeamMapShard;
  rounds: readonly number[];
  kills: Map<number, number[]>;
}

function ctx(t: TeamRounds): Ctx {
  const kills = new Map<number, number[]>();
  t.shard.kills.round.forEach((r, i) => {
    const list = kills.get(r);
    if (list) list.push(i);
    else kills.set(r, [i]);
  });
  for (const list of kills.values()) list.sort((a, b) => t.shard.kills.t[a]! - t.shard.kills.t[b]!);
  return { shard: t.shard, rounds: t.rounds, kills };
}

const round = (c: Ctx, ri: number): ShardRound => c.shard.rounds[ri]!;
const mapsOf = (c: Ctx, rs: readonly number[]) => new Set(rs.map((ri) => round(c, ri).g)).size;
const cnt = (rs: readonly number[], pred: (ri: number) => boolean): Count => [rs.filter(pred).length, rs.length];

/** Newcombe (hybrid Wilson) lower bound of p1 − p2, 95 %. */
export function effectLower(a: Count, b: Count): number {
  if (a[1] === 0 || b[1] === 0) return 0;
  const p1 = a[0] / a[1];
  const p2 = b[0] / b[1];
  const w1 = wilson(a[0], a[1]);
  const w2 = wilson(b[0], b[1]);
  return p1 - p2 - Math.sqrt((p1 - w1.lo) ** 2 + (w2.hi - p2) ** 2);
}

export function callScore(a: Count, b: Count): number {
  const lo = Math.max(effectLower(a, b), effectLower(b, a));
  return Math.max(0, lo) * Math.sqrt(Math.min(a[1], b[1]));
}

function receipt(c: Ctx, ri: number, homeId: string, oppSide: Side, t: number, what: string): Receipt {
  const r = round(c, ri);
  const g = c.shard.games[r.g]!;
  const homeSideWon = !r.won;
  const homeSide = flip(oppSide);
  const winner = homeSideWon ? homeSide : oppSide;
  return {
    id: `${g.key}#${r.r}`, team: c.shard.team, map: c.shard.map, key: g.key, date: g.date, oppName: g.oppName, r: r.r, t, what, homeSideWon,
    result: `${winner === 'atk' ? 'ATK' : 'DEF'} WIN`, ours: g.opp === homeId, flagged: g.flagged,
  };
}

/** Ours first (the home team's rounds against them), then newest first. */
function byReceiptOrder(a: Receipt, b: Receipt): number {
  if (a.ours !== b.ours) return a.ours ? -1 : 1;
  return a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.r - b.r;
}

/** Home rounds where the home team died first, and whether that death was traded within 5 s. */
function openingTrades(c: Ctx): Count {
  let traded = 0;
  let deaths = 0;
  for (const ri of c.rounds) {
    const fk = round(c, ri).fk;
    if (!fk || fk.by !== 'them') continue;
    deaths++;
    const k = c.shard.kills;
    for (const i of c.kills.get(ri) ?? []) {
      if (k.killerTeam[i] === 'us' && k.victim[i] === fk.killer && k.t[i]! >= fk.t && k.t[i]! <= fk.t + TRADE_WINDOW_S) {
        traded++;
        break;
      }
    }
  }
  return [traded, deaths];
}

function latest(receipts: readonly Receipt[]): string {
  return receipts.reduce((m, r) => (r.date > m ? r.date : m), '');
}

// ---------------------------------------------------------------------------------------------------------------
// Card 1: the opening duel

export function duelCard(input: CountersInput): CounterCard | undefined {
  const opp = ctx(input.opp);
  const home = ctx(input.home);
  const s = input.side;
  const homeSide = flip(s);
  const N = opp.rounds.length;
  let best: { region: Region; rs: number[] } | undefined;
  for (const region of ['A', 'B', 'C', 'Mid'] as Region[]) {
    const rs = opp.rounds.filter((ri) => regionOfZone(round(opp, ri).fk?.zone) === region);
    if (!best || rs.length > best.rs.length) best = { region, rs };
  }
  if (!best || best.rs.length < MIN_SHOWN) return undefined;
  const { region, rs } = best;
  const theyWonDuel = rs.filter((ri) => round(opp, ri).fk!.by === 'us');
  const weWonDuel = rs.filter((ri) => round(opp, ri).fk!.by === 'them');
  const a = cnt(theyWonDuel, (ri) => round(opp, ri).won);
  const b = cnt(weWonDuel, (ri) => !round(opp, ri).won);
  const fk = cnt(opp.rounds, (ri) => round(opp, ri).fk?.by === 'us');
  const where = region === 'Mid' ? 'in Mid' : `on ${region}`;
  const lostWhenLost: Count = [b[1] - b[0], b[1]];
  const lead = overlaps(wilson(a[0], a[1]), wilson(lostWhenLost[0], lostWhenLost[1]));
  const receipts = weWonDuel.filter((ri) => !round(opp, ri).won).map((ri) => {
    const f = round(opp, ri).fk!;
    return receipt(opp, ri, input.home.id, s, f.t, `opening kill ${where} (${weaponLabel(f.weapon).toLowerCase()})`);
  }).sort(byReceiptOrder);
  const lines: MiniLine[] = [];
  const points: MiniPoint[] = [];
  for (const ri of rs) {
    const f = round(opp, ri).fk!;
    if (f.kx === undefined || f.ky === undefined || f.vx === undefined || f.vy === undefined) continue;
    const tone = f.by === 'us' ? 'opp' : 'c9';
    lines.push({ x0: f.kx, y0: f.ky, x1: f.vx, y1: f.vy, tone });
    points.push({ x: f.kx, y: f.ky, kind: 'killer', tone }, { x: f.vx, y: f.vy, kind: 'kill', tone });
  }
  // The call: the home team's own opening duels on this map and side, and against this opponent.
  const gotFk = home.rounds.filter((ri) => round(home, ri).fk?.by === 'us');
  const lostFk = home.rounds.filter((ri) => round(home, ri).fk?.by === 'them');
  const k1 = cnt(gotFk, (ri) => round(home, ri).won);
  const k2 = cnt(lostFk, (ri) => round(home, ri).won);
  const trades = openingTrades(home);
  const vs = opp.rounds.filter((ri) => opp.shard.games[round(opp, ri).g]!.opp === input.home.id && round(opp, ri).fk);
  const vsLost = cnt(vs, (ri) => round(opp, ri).fk!.by === 'us');
  const map = mapLabel(input.opp.shard.map);
  const detail: Rich = rich`On ${map} ${sideLabel(homeSide)} you won ${em(of(k1[0], k1[1]))} rounds when you got the opening kill`;
  if (k2[1] > 0) detail.push(...rich` and ${em(of(k2[0], k2[1]))} when you lost it`);
  if (trades[1] > 0) detail.push(...rich`; you traded your opening death within ${TRADE_WINDOW_S} s in ${em(of(trades[0], trades[1]))}`);
  detail.push('.');
  if (vsLost[1] > 0) detail.push(...rich` Against them you lost the opening duel in ${em(of(vsLost[0], vsLost[1]))}.`);
  const call: Call = {
    id: `duel:${region}`, kind: 'duel',
    title: `Take ${region === 'Mid' ? 'Mid' : region} with a trade partner or not at all`,
    detail, pairs: [k1, a], lead: overlaps(wilson(k1[0], k1[1]), wilson(k2[0], k2[1])), score: callScore(k1, k2),
  };
  const level = evidence(rs.length, N, mapsOf(opp, opp.rounds));
  return {
    id: 'duel',
    title: `Win the first duel ${region === 'Mid' ? 'in Mid' : `at ${region}`}, or don’t take it`,
    evidence: rich`They take the round’s first kill in ${em(of(fk[0], fk[1]))} ${sideLabel(s)} rounds, and ${em(rs.length)} of the ${N} start with a duel ${where}.`,
    bars: [
      { label: `They win the ${region} duel → they win`, n: a[0], N: a[1], tone: 'opp', maps: mapsOf(opp, theyWonDuel) },
      { label: `${cap(sideTeam(homeSide))} win the ${region} duel → ${sideTeam(homeSide)} win`, n: b[0], N: b[1], tone: 'c9', maps: mapsOf(opp, weWonDuel) },
    ],
    compare: { a, b: lostWhenLost, lead },
    receiptsCaption: `Receipts · ${sideTeam(homeSide)} won the ${region} duel and the round`,
    receipts,
    mini: { focus: region, lines, points },
    ...withCall(call),
    thin: level !== 'ranked',
    sort: { evidence: rs.length, effect: Math.max(0, effectLower(a, lostWhenLost)), recency: latest(receipts) },
  };
}

function cap(s: string): string {
  return s ? s[0]!.toUpperCase() + s.slice(1) : s;
}

// ---------------------------------------------------------------------------------------------------------------
// Card 2: the plant

export function plantCard(input: CountersInput): CounterCard | undefined {
  const opp = ctx(input.opp);
  const home = ctx(input.home);
  const s = input.side;
  const homeSide = flip(s);
  const attackersWon = (ri: number) => (s === 'atk' ? round(opp, ri).won : !round(opp, ri).won);
  const planted = opp.rounds.filter((ri) => round(opp, ri).plant);
  const notPlanted = opp.rounds.filter((ri) => !round(opp, ri).plant);
  if (planted.length < MIN_SHOWN || notPlanted.length < 1) return undefined;
  const sites: Site[] = (['A', 'B', 'C'] as Site[]).filter((site) => planted.some((ri) => round(opp, ri).plant!.site === site));
  const onSite = (site: Site) => planted.filter((ri) => round(opp, ri).plant!.site === site);
  // Attack side (they defend): the site where a plant most often won it for the attackers. Defense side (they
  // attack): the site the home team retakes best.
  const homeWins = (ri: number) => (homeSide === 'atk' ? attackersWon(ri) : !attackersWon(ri));
  const ranked = sites
    .map((site) => ({ site, c: cnt(onSite(site), homeWins) }))
    .filter((x) => x.c[1] >= 3)
    .sort((x, y) => wilson(y.c[0], y.c[1]).lo - wilson(x.c[0], x.c[1]).lo);
  const top = ranked[0];
  if (!top) return undefined;
  const S = top.site;
  const noPlantOppWon = cnt(notPlanted, (ri) => round(opp, ri).won);
  const plantOppWon = cnt(planted, (ri) => round(opp, ri).won);
  const lead = overlaps(wilson(noPlantOppWon[0], noPlantOppWon[1]), wilson(plantOppWon[0], plantOppWon[1]));
  const bars: Bar[] = ranked.map(({ site, c }) => ({
    label: homeSide === 'atk' ? `${site} planted → attackers win` : `${site} planted → defenders win`,
    n: c[0], N: c[1], tone: 'c9', maps: mapsOf(opp, onSite(site)),
  }));
  const receipts = onSite(S).filter(homeWins).map((ri) => {
    const p = round(opp, ri).plant!;
    return receipt(opp, ri, input.home.id, s, p.t, homeSide === 'atk' ? `${S} planted at ${clock(p.t)}` : `${S} planted at ${clock(p.t)}, retaken`);
  }).sort(byReceiptOrder);
  const points: MiniPoint[] = planted.map((ri) => {
    const p = round(opp, ri).plant!;
    return { x: p.x, y: p.y, kind: 'plant', tone: homeWins(ri) ? 'c9' : 'opp' };
  });
  // The call: the home team's own post-plant record on S, and plants against them.
  const homePlantS = home.rounds.filter((ri) => round(home, ri).plant?.site === S);
  const homeOnS = cnt(homePlantS, (ri) => round(home, ri).won);
  const vs = opp.rounds.filter((ri) => opp.shard.games[round(opp, ri).g]!.opp === input.home.id);
  const vsNoPlant = cnt(vs, (ri) => !round(opp, ri).plant);
  const map = mapLabel(input.opp.shard.map);
  let call: Call;
  if (homeSide === 'atk') {
    const vsS = vs.filter((ri) => round(opp, ri).plant?.site === S);
    const vsSWon = cnt(vsS, (ri) => !round(opp, ri).won);
    const detail = rich`You won ${em(of(homeOnS[0], homeOnS[1]))} ${map} rounds after planting ${S}`;
    if (vsSWon[1] > 0) detail.push(...rich`, ${vsSWon[0] === vsSWon[1] ? `including all ${vsSWon[1]}` : `${of(vsSWon[0], vsSWon[1])}`} against them`);
    detail.push('.');
    if (vsNoPlant[1] > 0) detail.push(...rich` In ${em(of(vsNoPlant[0], vsNoPlant[1]))} rounds against them you never planted.`);
    call = {
      id: `plant:${S}`, kind: 'plant', title: `Default toward the ${S} plant`, detail,
      pairs: [homeOnS, [plantOppWon[1] - plantOppWon[0], plantOppWon[1]]],
      lead: overlaps(wilson(homeOnS[0], homeOnS[1]), wilson(noPlantOppWon[1] - noPlantOppWon[0], noPlantOppWon[1])),
      score: callScore(homeOnS, [noPlantOppWon[1] - noPlantOppWon[0], noPlantOppWon[1]]),
    };
  } else {
    const homeRetake = home.rounds.filter((ri) => round(home, ri).plant?.site === S);
    const retake = cnt(homeRetake, (ri) => round(home, ri).won);
    const detail = rich`You won ${em(of(retake[0], retake[1]))} ${map} defense rounds after they planted ${S}.`;
    if (vsNoPlant[1] > 0) detail.push(...rich` Against you they did not plant in ${em(of(vsNoPlant[0], vsNoPlant[1]))} rounds.`);
    call = {
      id: `retake:${S}`, kind: 'plant', title: `Give up ${S} early, retake it together`, detail,
      pairs: [retake, top.c], lead: true, score: callScore(retake, [plantOppWon[0], plantOppWon[1]]),
    };
  }
  const level = evidence(top.c[0], top.c[1], mapsOf(opp, onSite(S)));
  const evidenceText = s === 'def'
    ? rich`With no plant they won ${em(of(noPlantOppWon[0], noPlantOppWon[1]))}. Once the spike is down they won ${plantOppWon[0] / Math.max(1, plantOppWon[1]) < noPlantOppWon[0] / Math.max(1, noPlantOppWon[1]) ? 'only ' : ''}${em(of(plantOppWon[0], plantOppWon[1]))}.`
    : rich`Without a plant they won ${em(of(noPlantOppWon[0], noPlantOppWon[1]))}. After planting they won ${em(of(plantOppWon[0], plantOppWon[1]))}.`;
  return {
    id: 'plant',
    title: homeSide === 'atk' ? `Get the spike down, ${S} first` : `Let them plant ${S}, then retake`,
    evidence: evidenceText,
    bars,
    compare: { a: noPlantOppWon, b: plantOppWon, lead },
    receiptsCaption: homeSide === 'atk' ? `Receipts · ${S} planted, attackers won` : `Receipts · ${S} planted, defenders won`,
    receipts,
    mini: { lines: [], points },
    ...withCall(call),
    thin: level !== 'ranked',
    sort: { evidence: planted.length, effect: Math.max(0, effectLower(noPlantOppWon, plantOppWon)), recency: latest(receipts) },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Card 3: the Operator

export function operatorCard(input: CountersInput): CounterCard | undefined {
  const opp = ctx(input.opp);
  const home = ctx(input.home);
  const s = input.side;
  const homeSide = flip(s);
  const opRounds = opp.rounds.filter((ri) => round(opp, ri).opHolders.length > 0);
  if (opRounds.length < MIN_SHOWN) return undefined;
  const profile = operatorProfile({ shard: opp.shard, rounds: opp.rounds, side: s, callouts: input.callouts, sites: input.sites })!;
  const { player: main, rounds: mainN } = profile;
  const k = opp.shard.kills;
  let holders = 0;
  let died = 0;
  let rifle = 0;
  const early: Receipt[] = [];
  const lines: MiniLine[] = [];
  const points: MiniPoint[] = [];
  const opFkZones = new Map<string, number>();
  let opFk = 0;
  for (const ri of opRounds) {
    const r = round(opp, ri);
    holders += r.opHolders.length;
    const kills = opp.kills.get(ri) ?? [];
    for (const h of r.opHolders) {
      const death = kills.find((i) => k.killerTeam[i] === 'them' && k.victim[i] === h);
      if (death === undefined) continue;
      died++;
      if (weaponClass(k.weapon[death]!) === 'rifle') rifle++;
      if (k.t[death]! < EARLY_OP_DEATH_S) {
        early.push(receipt(opp, ri, input.home.id, s, k.t[death]!, `${h} (Operator) dies at ${clock(k.t[death]!)}`));
      }
    }
    if (r.fk?.by === 'us' && r.fk.weapon === 'operator') {
      opFk++;
      if (r.fk.kx !== undefined && r.fk.ky !== undefined && input.callouts && r.fk.killer === main) {
        const z = zoneOf(input.callouts, r.fk.kx, r.fk.ky);
        opFkZones.set(z, (opFkZones.get(z) ?? 0) + 1);
      }
    }
    for (const i of kills) {
      if (k.killerTeam[i] !== 'us' || k.weapon[i] !== 'operator') continue;
      const kx = k.kx[i], ky = k.ky[i], vx = k.vx[i], vy = k.vy[i];
      if (kx == null || ky == null || vx == null || vy == null) continue;
      lines.push({ x0: kx, y0: ky, x1: vx, y1: vy, tone: 'op' });
      points.push({ x: kx, y: ky, kind: 'killer', tone: 'op' });
    }
  }
  early.sort(byReceiptOrder);
  const opWon = cnt(opRounds, (ri) => round(opp, ri).won);
  const noOp = opp.rounds.filter((ri) => round(opp, ri).opHolders.length === 0);
  const noOpWon = cnt(noOp, (ri) => round(opp, ri).won);
  const lead = overlaps(wilson(opWon[0], opWon[1]), wilson(noOpWon[0], noOpWon[1]));
  const N = opp.rounds.length;
  const earlyHome = early.filter((r) => r.homeSideWon).length;
  const trades = openingTrades(home);
  const spots = [...opFkZones].sort((a, b) => b[1] - a[1]).filter(([, c]) => c >= 2).slice(0, 2);
  const detail: Rich = spots.length
    ? rich`${main}’s Operator opening kills repeat from ${spots.map(([z, c], i) => `${i ? ' and ' : ''}${z} (${c})`).join('')}. `
    : rich`${main} took ${em(of(opFk, opRounds.length))} opening kills with the Operator. `;
  detail.push(...rich`You traded your opening death within ${TRADE_WINDOW_S} s in ${em(of(trades[0], trades[1]))} rounds.`);
  if (early.length < 10) detail.push(` Only ${count(early.length, 'early Operator death')} in the sample: a lead, check the rounds.`);
  const call: Call = {
    id: 'operator', kind: 'operator', title: 'Swing the Operator angle in pairs', detail,
    pairs: [trades, [rifle, died]], lead: true, score: 0,
  };
  const level = evidence(opRounds.length, N, mapsOf(opp, opp.rounds));
  return {
    profile,
    id: 'operator',
    title: mainN * 2 >= opRounds.length ? `Trade into ${main}’s Operator` : 'Trade into their Operator',
    evidence: rich`Operator in ${em(of(opRounds.length, N))} ${sideLabel(s)} rounds (${main} in ${mainN}), ${count(opFk, 'opening kill')} with it. ${em(of(died, holders))} Operators bought died in the round.`,
    bars: [
      { label: 'Operator player killed by a rifle', n: rifle, N: died, tone: 'c9', maps: mapsOf(opp, opRounds) },
      { label: 'They win the round with an Operator', n: opWon[0], N: opWon[1], tone: 'opp', maps: mapsOf(opp, opRounds) },
    ].filter((b) => b.N > 0) as Bar[],
    compare: { a: opWon, b: noOpWon, lead },
    receiptsCaption: `Receipts · Operator down before 0:${EARLY_OP_DEATH_S} (${of(earlyHome, early.length)} won by ${sideTeam(homeSide)})`,
    receipts: early,
    mini: { lines, points },
    ...withCall(call),
    thin: level !== 'ranked',
    sort: { evidence: opRounds.length, effect: Math.max(0, effectLower(noOpWon, opWon), effectLower(opWon, noOpWon)), recency: latest(early) },
  };
}

// ---------------------------------------------------------------------------------------------------------------

export type CounterSort = 'evidence' | 'effect' | 'recency';

/** All counter cards with enough rounds, sorted; thin cards never lead (SPEC §5.1). */
export function counterCards(input: CountersInput, sort: CounterSort = 'evidence'): CounterCard[] {
  const cards = [duelCard(input), plantCard(input), operatorCard(input)].filter((c): c is CounterCard => !!c);
  const key = (c: CounterCard): number | string => (sort === 'evidence' ? c.sort.evidence : sort === 'effect' ? c.sort.effect : c.sort.recency);
  return cards.sort((a, b) => {
    if (a.thin !== b.thin) return a.thin ? 1 : -1;
    const ka = key(a);
    const kb = key(b);
    return ka === kb ? 0 : ka < kb ? 1 : -1;
  });
}

/** Why a counter is not on the screen (SPEC §2.7: no data = an explanation, never a silent gap). */
export interface AbsentCounter {
  id: CounterId;
  title: string;
  reason: string;
}

export function absentCounters(input: CountersInput, present: readonly CounterCard[]): AbsentCounter[] {
  const have = new Set(present.map((c) => c.id));
  const rs = input.opp.rounds.map((ri) => input.opp.shard.rounds[ri]!);
  const N = rs.length;
  const side = sideLabel(input.side);
  const out: AbsentCounter[] = [];
  if (!have.has('duel')) {
    out.push({ id: 'duel', title: 'No opening-duel counter', reason: `Fewer than ${MIN_SHOWN} of their ${N} ${side} rounds open with a duel in any one region.` });
  }
  if (!have.has('plant')) {
    const planted = rs.filter((r) => r.plant).length;
    out.push({
      id: 'plant', title: 'No plant counter',
      reason: planted < MIN_SHOWN
        ? `The spike went down in ${planted} of their ${N} ${side} rounds: under ${MIN_SHOWN}, nothing to read.`
        : planted === N
          ? `The spike went down in all ${N} of their ${side} rounds: no round without a plant to compare.`
          : `No site saw ${MIN_SHOWN} or more plants in their ${N} ${side} rounds.`,
    });
  }
  if (!have.has('operator')) {
    const op = rs.filter((r) => r.opHolders.length > 0).length;
    out.push({
      id: 'operator', title: 'No Operator counter',
      reason: op === 0
        ? `Nobody on their side had an Operator at the barrier drop in their ${N} ${side} rounds.`
        : `Operator in only ${op} of their ${N} ${side} rounds: under ${MIN_SHOWN}, not shown.`,
    });
  }
  return out;
}

/** The Board's "Three calls" (SPEC §5.3): the cards' calls by score, lead-not-proof calls after proven ones. */
export function topCalls(cards: readonly CounterCard[], n = 3): Call[] {
  return cards
    .map((c) => c.call)
    // and the opponent's number too: no "0/0" next to a call (e.g. nobody with an Operator died)
    .filter((c): c is Call => !!c && c.pairs[1][1] > 0)
    .sort((a, b) => (a.lead !== b.lead ? (a.lead ? 1 : -1) : b.score - a.score))
    .slice(0, n);
}
