// Receipts drawer (SPEC §2.2): the rounds behind a pinned marker, dot or the collision box, in D's Drawer and
// DataTable. Rows against the home team are marked; GRID-flagged sessions carry their tag. Esc or × closes it.
// Every row's ▶ time opens the round replay at that moment (src/client/replay/).
import type { TeamMapShard } from '../../../shared/contract/index.ts';
import { DataTable, Drawer, Glyph, Result, Tag, VodTime, fmtDate, fmtRoundTime, type Column, type TagKind } from '../../ui/index.ts';
import { openReplay } from '../../replay/open.ts';

export interface ReceiptRow {
  shard: TeamMapShard;
  /** Index into shard.rounds. */
  round: number;
  t: number;
  what: string;
  /** Whose round the row is: the result badge is blue when the round went our way. */
  team: 'us' | 'them';
  hot?: boolean;
}

export interface ReceiptGroup {
  title: string;
  rows: ReceiptRow[];
}

export interface ReceiptsView {
  title: string;
  sub: string;
  /** The league rate and the backtest verdict of a pinned setup, each a short block under `sub` (`cap` overrides its heading). */
  notes?: { kind: 'league' | 'held' | 'miss'; lines: string[]; cap?: string }[];
  colour?: string | undefined;
  groups: ReceiptGroup[];
}

export function sortRows<T extends ReceiptRow>(rows: T[]): T[] {
  return rows.sort((a, b) => {
    const ra = a.shard.rounds[a.round]!;
    const rb = b.shard.rounds[b.round]!;
    const da = a.shard.games[ra.g]!.date;
    const db = b.shard.games[rb.g]!.date;
    return da !== db ? (da < db ? 1 : -1) : ra.r - rb.r;
  });
}

export interface ReceiptsProps {
  view: ReceiptsView | undefined;
  /** The other team of the matchup: rows of the scouted team against it are marked ("vs C9 GC"). */
  vsId: string;
  vsShort: string;
  /** Which row team is the scouted one ('them' normally, 'us' in "Scout yourself") and the tag colour of the mark. */
  scouted?: 'us' | 'them';
  vsKind?: TagKind;
  onClose: () => void;
}

export function Receipts({ view, vsId, vsShort, scouted = 'them', vsKind = 'c9', onClose }: ReceiptsProps) {
  const vsUs = (r: ReceiptRow) => r.team === scouted && game(r).opp === vsId;
  const columns: Column<ReceiptRow>[] = [
    { key: 'date', label: 'Date', width: '62px', render: (r) => fmtDate(game(r).date, { year: false }) },
    {
      key: 'opp', label: 'Opponent', render: (r) => (
        <>
          <span class="rc-opp">{game(r).oppName}</span>
          {vsUs(r) && <> <Tag kind={vsKind}>vs {vsShort}</Tag></>}
          {game(r).flagged && <> <Tag kind="flagged" title="GRID marked this session invalid; it passes our usable-map checks">flagged</Tag></>}
        </>
      ),
    },
    { key: 'round', label: 'Round', num: true, width: '52px', render: (r) => `R${round(r).r}` },
    { key: 'what', label: 'What happened', render: (r) => <span class="rc-what">{r.what}</span> },
    { key: 'res', label: 'Result', width: '58px', align: 'center', render: (r) => <Result good={round(r).won === (r.team === 'us')}>{round(r).won ? 'WON' : 'LOST'}</Result> },
    {
      key: 't', label: 'Replay', width: '68px', align: 'right',
      render: (r) => <VodTime t={r.t} text={fmtRoundTime(r.t)} qa="replay-open" label={`Replay R${round(r).r} vs ${game(r).oppName} from ${r.t < 0 ? 'the buy phase' : 'this moment'}`} onClick={() => openReplay({ team: r.shard.team, map: r.shard.map, key: game(r).key, r: round(r).r }, r.t)} />,
    },
  ];
  return (
    <Drawer
      open={!!view}
      onClose={onClose}
      cap="Receipts"
      width={640}
      title={view ? <span class="rc-title">{view.colour && <Glyph kind="dot" color={view.colour} size={12} />}{view.title}</span> : ''}
    >
      {view && (
        <div class="rc-body">
          <p class="note rc-sub">{view.sub}</p>
          {view.notes?.map((n, i) => (
            <div key={i} class={`rc-note rc-note-${n.kind}`} data-qa={n.kind === 'league' ? 'receipts-league' : 'receipts-track'}>
              <div class="cap">{n.cap ?? (n.kind === 'league' ? 'Against the league' : 'Track record · frozen-brief backtest')}</div>
              {n.lines.map((l, k) => <p key={k} class="note">{l}</p>)}
            </div>
          ))}
          {view.groups.map((g) => (
            <DataTable
              key={g.title}
              caption={`${g.title} · ${g.rows.length}`}
              columns={columns}
              rows={g.rows}
              rowKey={(r, i) => `${r.round}-${i}`}
              initial={12}
              maxHeight={560}
              mark={(r) => !!r.hot || vsUs(r)}
              markLabel={`Against ${vsShort}`}
            />
          ))}
        </div>
      )}
    </Drawer>
  );
}

function round(r: ReceiptRow) {
  return r.shard.rounds[r.round]!;
}

function game(r: ReceiptRow) {
  return r.shard.games[round(r).g]!;
}
