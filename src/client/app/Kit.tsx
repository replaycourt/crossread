// Component sheet (#/kit): every shared component in its real styling, filled with the live matchup where the
// component shows data. For design review against the mockups and for QA screenshots; not linked from the tabs.
import { useState } from 'preact/hooks';
import {
  BandScale, BarRow, Chip, ChipGroup, DataTable, Drawer, EmptyState, Glyph, KV, NN, NNPair, Panel, Result, SectionHead,
  Skeleton, SkeletonLines, StatTile, Switch, Tag, ThinTag, Tip, TipBody, VodTime, fmtDateShort, sideWord, type GlyphKind,
} from '../ui/index.ts';
import { matchup, qaState } from './matchup.ts';
import { MatchupState } from './MatchupState.tsx';
import { ScopePanel } from './ScopePanel.tsx';
import type { TeamScope } from './select.ts';

const SWATCHES: [string, string][] = [
  ['--bg', 'background'], ['--bg-2', 'inset'], ['--panel', 'panel'], ['--panel-2', 'hover'], ['--raised', 'raised'],
  ['--line', 'line'], ['--line-2', 'line 2'], ['--ink', 'ink'], ['--ink-2', 'ink 2'], ['--ink-3', 'ink 3'], ['--ink-4', 'ink 4'],
  ['--c9', 'Cloud9'], ['--opp', 'opponent'], ['--p1', 'p1'], ['--p2', 'p2'], ['--p3', 'p3'], ['--p4', 'p4'], ['--p5', 'p5'],
  ['--good', 'held'], ['--warn', 'alert'], ['--crit', 'error'],
];

const GLYPHS: GlyphKind[] = ['contact', 'kill', 'dot', 'ring', 'play', 'pause', 'held', 'more', 'less', 'plant', 'search', 'help', 'download', 'print'];

/** Counts for the sample Read: their first kills, wins without a plant, wins after a plant (on their side). */
function readCounts(o: TeamScope) {
  let fk = 0; let noPlant = 0; let noPlantWon = 0; let plant = 0; let plantWon = 0;
  for (const i of o.rounds) {
    const r = o.shard.rounds[i]!;
    if (r.fk?.by === 'us') fk++;
    if (r.plant) { plant++; if (r.won) plantWon++; } else { noPlant++; if (r.won) noPlantWon++; }
  }
  return { fk, N: o.rounds.length, noPlant, noPlantWon, plant, plantWon };
}

export function Kit() {
  const m = matchup.value;
  const [drawer, setDrawer] = useState(false);
  const [band, setBand] = useState<'80' | '90'>('80');
  const [layers, setLayers] = useState({ util: true, contact: true, plants: true, op: false });
  if (m.state !== 'ready') return <section data-screen="kit" data-state={qaState(m)}><MatchupState load={m} /></section>;
  const { opp, home } = m.data;
  const c = readCounts(opp);
  const receipts = opp.rounds.filter((i) => opp.shard.rounds[i]!.fk).slice(-12).reverse().map((i) => ({ i, r: opp.shard.rounds[i]!, g: opp.shard.games[opp.shard.rounds[i]!.g]! }));

  return (
    <div class="kit" data-screen="kit" data-state="ready">
      <div class="kit-head">
        <div class="cap">Component sheet · live data: {opp.team.name}, {m.data.scope.map} {sideWord(opp.side)}</div>
        <h1 class="h1">Every number shows its sample: <em>n/N</em> and an interval, <span class="us">thin samples hatched</span>.</h1>
        <p class="sub">The shared kit B and C build on (src/client/ui/README.md). Not part of the product navigation.</p>
      </div>

      <div class="kit-grid">
        <ScopePanel
          class="kit-rail"
          layers={
            <>
              <Switch on={layers.util} onChange={(v) => setLayers({ ...layers, util: v })} label="Their utility, estimated landing" />
              <Switch on={layers.contact} onChange={(v) => setLayers({ ...layers, contact: v })} label={`Your first contact (${home.rounds.length} rounds)`} icon={<Glyph kind="contact" color="var(--c9)" />} />
              <Switch on={layers.plants} onChange={(v) => setLayers({ ...layers, plants: v })} label="Your plants" icon={<Glyph kind="plant" color="var(--c9-ink)" />} />
              <Switch on={layers.op} onChange={(v) => setLayers({ ...layers, op: v })} label="Their Operator angles" />
            </>
          }
        />

        <div class="kit-col">
          <Panel variant="hero" cap={`The read · ${opp.team.name}, ${m.data.scope.map} ${sideWord(opp.side)}`}>
            <h2 class="h1 read-h">They live on the opening pick: <em>{c.noPlantWon} of {c.noPlant}</em> rounds won without a plant, only <em>{c.plantWon} of {c.plant}</em> once the spike is down.</h2>
            <div class="tiles">
              <StatTile n={c.fk} N={c.N} label={`first kills on ${sideWord(opp.side)}`} maps={opp.maps} opponents={opp.opponents} />
              <StatTile n={c.noPlantWon} N={c.noPlant} label="rounds won with no plant" maps={opp.maps} />
              <StatTile n={c.plantWon} N={c.plant} label="rounds won after a plant" maps={opp.maps} sub="sub line replaces the interval" />
            </div>
            <div class="kit-row" style={{ marginTop: '12px' }}>
              <StatTile n={4} N={7} label="thin example (1 map)" maps={1} />
              <StatTile n={2} N={9} label="hidden example (n < 3)" maps={2} />
              <StatTile n={9} N={12} label="Cloud9 tone" maps={3} tone="c9" />
            </div>
          </Panel>

          <Panel cap="Bars with intervals" title="Outcome bars (Counters)">
            <BarRow label="They win A duel → they win" n={15} N={25} tone="opp" maps={6} />
            <BarRow label="Attackers win A duel → attackers win" n={10} N={14} tone="c9" maps={5} />
            <BarRow label="Thin: B planted → attackers win" n={4} N={6} tone="c9" maps={1} />
            <div class="hair" style={{ margin: '14px 0' }} />
            <SectionHead cap="Band scale" note="80 % band, expected tick, actual dot (Backtest)" actions={<ChipGroup label="Band" size="sm" value={band} options={[{ value: '80', label: 'Band 80%' }, { value: '90', label: '90%' }]} onChange={setBand} />} />
            <div class="kit-bands">
              <span>Viper wall from C Garage</span><BandScale N={12} lo={5} hi={9} expected={7.9} actual={10} /><span class="st more"><Glyph kind="more" /> more</span>
              <span>Sova Recon Bolt at 0:01</span><BandScale N={12} lo={3} hi={7} expected={4.9} actual={4} /><span class="st held"><Glyph kind="held" /> held</span>
              <span>Operator bought</span><BandScale N={12} lo={3} hi={7} expected={4.9} actual={0} /><span class="st less"><Glyph kind="less" /> less</span>
            </div>
          </Panel>

          <Panel cap="Receipts" title="Table with marked rows (our rounds)">
            <DataTable
              caption={`Receipts · ${opp.team.name} first kills`}
              rows={receipts}
              rowKey={(x) => String(x.i)}
              mark={(x) => x.g.opp === home.team.id}
              markLabel={`${home.team.name} round`}
              columns={[
                { key: 'date', label: 'Date', width: '56px', render: (x) => <span class="dimcell">{fmtDateShort(x.g.date)}</span> },
                { key: 'opp', label: 'Opponent', render: (x) => x.g.oppName },
                { key: 'r', label: 'Rd', num: true, width: '36px', render: (x) => x.r.r },
                { key: 'what', label: 'What happened', render: (x) => `opening kill by ${x.r.fk!.killer} (${x.r.fk!.weapon})` },
                { key: 'res', label: 'Result', render: (x) => <Result good={!x.r.won}>{x.r.won ? `${x.r.side} win` : 'lost'}</Result> },
                { key: 'vod', label: 'VOD', render: (x) => <VodTime t={x.r.fk!.t} /> },
              ]}
            />
          </Panel>
        </div>

        <div class="kit-col">
          <Panel cap="Tokens" title="Colour">
            <div class="swatches">
              {SWATCHES.map(([v, name]) => (
                <div class="swatch" key={v}><span style={{ background: `var(${v})` }} /><code>{v}</code><small>{name}</small></div>
              ))}
            </div>
          </Panel>
          <Panel cap="Tokens" title="Type">
            <div class="type-specimen">
              <div class="h1">Display 30 · 6 of 11 forecasts held</div>
              <div class="panel-title">Title 19 · Their default × your first contact</div>
              <div style={{ fontFamily: 'var(--display)', fontSize: 'var(--fs-lead)', fontWeight: 600 }}>Lead 17 · Trade into edith's Operator</div>
              <div>Body 15 · Inter for running text, Barlow Semi Condensed for figures and labels.</div>
              <div class="note">Note 12.5 · Your first contact is at A in 27 of 43 attack rounds (median 0:10).</div>
              <div class="cap">Caption 12 · Collision clock</div>
              <div class="mono">Mono · sha256 4f1c…9a2e · 2972883:1</div>
            </div>
          </Panel>
          <Panel cap="Chips, tags, glyphs">
            <div class="chip-row">
              <Chip on label="Opponent" value={opp.team.name} />
              <Chip label="Map" value="Haven" onClick={() => undefined} />
              <Chip on label="All buys" count={opp.buyCounts.all} />
              <Chip label="Pistol" count={opp.buyCounts.pistol} thin />
              <Chip size="sm" dot="var(--opp)" value="FlyQuest Red · Haven" />
            </div>
            <div class="chip-row" style={{ marginTop: '12px' }}>
              <Tag kind="est" /><ThinTag maps={2} /><Tag kind="flagged" /><Tag kind="lead" /><Tag kind="borrowed" /><Tag kind="c9">your pick</Tag><Tag kind="opp">their pick</Tag><Tag kind="good">held</Tag>
            </div>
            <div class="glyph-row">
              {GLYPHS.map((g) => <span key={g} title={g}><Glyph kind={g} size={18} color={g === 'contact' ? 'var(--c9)' : g === 'kill' ? 'var(--opp)' : undefined} /></span>)}
            </div>
            <div class="kit-row" style={{ marginTop: '12px', alignItems: 'center' }}>
              <NN n={27} N={43} /> <NNPair a={[27, 43]} b={[56, 100]} /> <NNPair a={[3, 3]} b={[18, 25]} lead />
              <Result good>atk win</Result><Result good={false}>def win</Result><VodTime t={28} /><VodTime t={-4} />
            </div>
          </Panel>
          <Panel cap="Tooltips, drawers, states">
            <div class="kit-row">
              <Tip content={<TipBody title="melya · Toxic Screen" lines={['68/100 rounds · buy phase · wall line', 'from 8 maps · 8 opponents']} />}>
                <button type="button" class="btn">Hover for a tooltip</button>
              </Tip>
              <button type="button" class="btn primary" onClick={() => setDrawer(true)}>Open receipts drawer</button>
            </div>
            <KV rows={[['skeleton', <Skeleton w={120} h={12} />], ['lines', <span style={{ display: 'inline-block', width: '160px' }}><SkeletonLines lines={2} /></span>]]} />
            <EmptyState compact title="The Spiders have no earlier maps in the data">Nothing to read from before 27 Jul; nearest useful alternative: their opponents' maps.</EmptyState>
          </Panel>
        </div>
      </div>

      <Drawer open={drawer} onClose={() => setDrawer(false)} cap="Receipts · setup 1" title="melya · Toxic Screen · 68/100 rounds">
        <p class="note">Every round behind the dot, newest first; Cloud9 GC's own rounds are marked.</p>
        <DataTable
          rows={receipts}
          initial={0}
          rowKey={(x) => String(x.i)}
          mark={(x) => x.g.opp === home.team.id}
          columns={[
            { key: 'date', label: 'Date', render: (x) => fmtDateShort(x.g.date) },
            { key: 'opp', label: 'Opponent', render: (x) => x.g.oppName },
            { key: 'r', label: 'Rd', num: true, render: (x) => x.r.r },
            { key: 'vod', label: 'VOD', render: (x) => <VodTime t={x.r.fk!.t} /> },
          ]}
        />
      </Drawer>
    </div>
  );
}
