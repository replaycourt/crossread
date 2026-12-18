// "Break your own habit" (SPEC §2.3, §7.6): the one habit of the home team on this map and side that a scout's brief
// would forecast most reliably (the brief an opponent would freeze from your maps today, its record on your earlier
// maps: briefs frozen before each map, scored on it), with the receipts of the rounds in scope where it repeated. Every
// receipt's ▶ opens the round replay. Next to the three counters on wide screens; below 1800 px a strip under them,
// folded to one line until opened (`own=1`), so the counters keep their height at 1366 × 768.
import { useMemo } from 'preact/hooks';
import type { MapGeometry, Side, TeamMapShard } from '../../../shared/contract/index.ts';
import { regionOfZone } from '../../../shared/backtest/patterns.ts';
import { habitRounds, recordSentence, type OwnRound } from './own.ts';
import { forecastableHabits, type SideReadability } from '../../../shared/backtest/readability.ts';
import { patternLabel } from '../../../shared/calls/backtest.ts';
import { agentLabel, day, mapLabel, phaseLabel, sideLabel } from '../../../shared/calls/text.ts';
import type { MiniSpec } from '../../../shared/calls/counters.ts';
import { BarRow, DataTable, Glyph, Panel, Result, Tag, ThinTag, TrackTag, VodTime, fmtDateShort, fmtRoundTime as clockOf, plural, type Column } from '../../ui/index.ts';
import { openReplay } from '../../replay/open.ts';
import { recordMark } from '../board/self.ts';
import { MiniMap } from './MiniMap.tsx';

export function OwnHabitCard({ side, state, shard, rounds, ownSide, geo, homeName, vsId, open, onOpen }: {
  side: SideReadability | undefined;
  state: 'ready' | 'loading' | 'absent';
  shard: TeamMapShard;
  /** The home team's rounds in scope (its side, era, buy, patch): the receipts come from these. */
  rounds: readonly number[];
  ownSide: Side;
  geo: MapGeometry;
  homeName: string;
  /** The opponent in view: rounds against it are marked. */
  vsId: string;
  /** Unfolded below 1800 px (the route's `own=1`); wide screens always show the whole card. */
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  const top = forecastableHabits(side)[0];
  const where = `${mapLabel(geo.map)} ${sideLabel(ownSide)}`;
  const data = useMemo(() => (top ? habitRounds(top.pattern, shard, rounds) : undefined), [top?.pattern.id, shard, rounds]);
  if (!top || !data) {
    const why = state === 'loading' ? 'Loading your own backtests…'
      : state === 'absent' ? 'This build has no self-scout file (npm run prep writes it).'
        : `No habit of yours on ${where} passes the ranked rule on 2 maps: a scout's brief has nothing to bank on here.`;
    return (
      <Panel as="article" class="ct-own ct-own-empty" data-qa="own-habit" data-empty="true" aria-label="Break your own habit">
        <div class="cap ct-own-k">Break your own habit · {homeName}, {where}</div>
        <p class="note">{why}</p>
      </Panel>
    );
  }
  const { pattern: p, record } = top;
  const label = patternLabel(p, ownSide);
  const mark = recordMark(record, `${label.short}, ${phaseLabel(p.phase!)}`);
  const thinRecord = record.forecasts < 2;
  const c = shard.casts;
  const mini: MiniSpec = {
    lines: data.casts.filter((i) => c.lx[i] != null && c.ly[i] != null).map((i) => ({ x0: c.cx[i]!, y0: c.cy[i]!, x1: c.lx[i]!, y1: c.ly[i]!, tone: 'c9' as const })),
    points: data.casts.map((i) => ({ x: c.lx[i] ?? c.cx[i]!, y: c.ly[i] ?? c.cy[i]!, kind: 'killer' as const, tone: 'c9' as const })),
  };
  const region = regionOfZone(p.zone);
  if (region === 'A' || region === 'B' || region === 'C' || region === 'Mid') mini.focus = region;
  const columns: Column<OwnRound>[] = [
    { key: 'date', label: 'Date', width: '50px', render: (r) => <span class="dim">{fmtDateShort(r.date)}</span> },
    {
      key: 'opp', label: 'Opponent', render: (r) => (
        <span class="opp-cell"><span class="opp-name" title={r.oppName}>{r.oppName}</span>{r.flagged && <Tag kind="flagged" title="GRID flagged this session; the map passed every check">flagged</Tag>}</span>
      ),
    },
    { key: 'r', label: 'Rd', num: true, width: '30px', render: (r) => r.r },
    { key: 'res', label: 'Result', width: '62px', render: (r) => <Result good={r.won}>{r.won ? 'WON' : 'LOST'}</Result> },
    {
      key: 'vod', label: 'Cast · replay', width: '84px', align: 'right',
      render: (r) => <VodTime t={r.t} text={clockOf(r.t)} qa="replay-open" label={`Replay R${r.r} vs ${r.oppName}, ${label.short} at ${clockOf(r.t)}`} onClick={() => openReplay({ team: shard.team, map: shard.map, key: shard.games[shard.rounds[r.ri]!.g]!.key, r: r.r }, r.t)} />,
    },
  ];
  return (
    <Panel as="article" scroll class={['ct-own', thinRecord ? 'thin' : '', open ? 'open' : 'folded'].filter(Boolean).join(' ')} data-qa="own-habit" aria-labelledby="ct-own-t">
      <div class="ct-own-text">
        <div class="ct-own-head">
          <div class="cap ct-own-k"><Glyph kind="swap" size={11} /> Break your own habit · {homeName}, {where}</div>
          <button type="button" class="ct-own-toggle" aria-expanded={open} onClick={() => onOpen(!open)}>
            {open ? 'Fold' : `Receipts · ${data.rows.length}`}<Glyph kind="chevron" size={11} class={open ? 'flip' : ''} />
          </button>
        </div>
        <h2 class="t" id="ct-own-t">
          {label.title}
          <span class="ct-own-sum"> · {p.player} · <b class="fig">{p.k}/{p.n}</b> rounds{mark && <> <TrackTag mark={mark} compact={false} /></>}</span>
        </h2>
        <p class="p">
          {p.player} ({agentLabel(p.agent!)}), {phaseLabel(p.phase!)}: in <b class="fig">{p.k} of {p.n}</b> of your {where} rounds on {plural(p.maps, 'map')}.
          {' '}{recordSentence(record, mapLabel(geo.map))}
          {mark && <> <TrackTag mark={mark} /></>}
          {thinRecord && <> <ThinTag maps={record.forecasts} /></>}
        </p>
        <div class="ct-own-bar" data-qa="outcome-bar"><BarRow label="you, in the brief a scout would freeze today" n={p.k} N={p.n} tone="c9" maps={p.maps} /></div>
        {record.marks.length > 0 && (
          <p class="ct-own-marks note">
            {record.marks.map((m) => (
              <span key={m.key} class={m.row.status === 'held' ? 'ok' : 'miss'} title={`${m.row.actual} of ${m.row.N}, 80% band ${m.row.lo}–${m.row.hi}`}>
                <Glyph kind={m.row.status === 'held' ? 'held' : m.row.status} size={10} /> {day(m.date, { year: false })} vs {m.oppName}
              </span>
            ))}
          </p>
        )}
      </div>
      <div class="ct-own-map"><MiniMap geo={geo} spec={mini} label={`${label.title}: ${data.casts.length} casts in ${data.rows.length} rounds`} {...(region ? {} : { labels: [p.zone!] })} /></div>
      <div class="ct-own-rc" data-qa="receipts">
        <DataTable
          caption={`Receipts · the rounds it repeated · ${data.rows.length} of ${data.applicable} in scope`}
          columns={columns}
          rows={data.rows}
          rowKey={(r) => r.id}
          initial={4}
          mark={(r) => shard.games[shard.rounds[r.ri]!.g]!.opp === vsId}
          markLabel="Against this opponent"
          maxHeight={220}
          dense
          empty="No round in scope."
        />
      </div>
    </Panel>
  );
}
