// Method (SPEC §2.6): data source and build, every metric with its n and N, the display thresholds, the roster era,
// buy types, the landing model card (§6.3), the backtest method and the corpus calibration (§7), the disclosure and
// licences (§8.4). Judges with a data background read this page; every figure on it comes from the build's files.
import { useEffect } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { ModelCardEntry } from '../../../shared/contract/index.ts';
import { BUY_THRESHOLDS } from '../../../shared/metrics/buy.ts';
import { manifest, modelCard, index } from '../../app/data.ts';
import { DISCLOSURE } from '../../app/disclosure.ts';
import { linkTo, useParam } from '../../app/store.ts';
import { calibration } from '../backtest/model.ts';
import { CalibrationFigure } from '../backtest/CalibrationFigure.tsx';
import { RANK_MIN_LOWER, RANK_MIN_MAPS, RANK_MIN_N, SHOW_MIN_n } from '../../ui/evidence.ts';
import { Glyph, KV, Panel, SkeletonLines, StatTile, Tag, fmtDate, fmtInt, pct } from '../../ui/index.ts';
import './method.css';

const SECTIONS = [
  ['sources', 'Data and build'],
  ['metrics', 'Metrics'],
  ['thresholds', 'Thresholds'],
  ['era', 'Roster era'],
  ['buy', 'Buy types'],
  ['landing', 'Landing model'],
  ['calibration', 'Backtest and calibration'],
  ['disclosure', 'Disclosure and licences'],
] as const;

/** SPEC §5, word for word: id, metric, n, N, where it is shown. */
const METRICS: [string, string, string, string, string][] = [
  ['M1', 'Opening-kill rate', "rounds where the team made the round's first kill", 'rounds on side', 'Read tiles, Backtest'],
  ['M2', 'Opening-kill zone', 'first kills by the team whose victim stood in zone z', 'first kills by the team', 'Collision clock (✕), Counters'],
  ['M3', 'First-contact zone and time', 'rounds whose first contact of the team is in zone z (median t per zone)', 'rounds on side with a contact', 'Collision clock (●), Board layer'],
  ['M4', 'Collision', 'zone z where M3 share (us) ≥ 30 % and M2 share (them) ≥ 30 %; gap = their median opening-kill t − our median contact t', '—', 'Board callout, The Read'],
  ['M5', 'Plant rate by site', 'attack rounds with a plant on site S', 'attack rounds', 'Board layer, Counters'],
  ['M6', 'Post-plant win (by site)', 'rounds won by the attackers after a plant on S', 'plants on S', 'Counters, calls'],
  ['M7', 'No-plant defence', 'defence rounds won with no plant', 'defence rounds without a plant', 'Read tiles'],
  ['M8', 'Utility habit', 'rounds in which player p cast ability a with zone z (landing zone if estimated, else cast zone) in phase φ', 'rounds p played on that side with that agent', 'Board setups, Backtest'],
  ['M9', 'Setup', "rounds with a cast in a cluster of p's casts of a (DBSCAN on landing or cast points: 3 m for placed, 6 m for thrown, ≥ 3 rounds)", 'as M8', 'Board numbered markers'],
  ['M10', 'Operator presence', 'rounds where any (or a given) player of the team had the Operator at barrier drop', 'rounds on side', 'Read, Counters, Backtest'],
  ['M11', 'Operator opening kills', 'first kills with the Operator', 'rounds with an Operator holder', 'Counters'],
  ['M12', 'Answer to the Operator', 'Operator holders (at barrier drop) killed by weapon class c', 'Operator holders killed', 'Counters'],
  ['M13', 'Conditional round win', 'rounds won by the team given a condition (e.g. "won the A duel", "planted A")', 'rounds meeting the condition', 'Counters bars, calls'],
  ['M14', 'Distinctiveness', 'lift of a habit over the league rate on the same map, side, circuit and patch window: z = (p − p₀)/√(p₀(1−p₀)/N)', '—', 'ranking only (never displayed as a claim)'],
  ['M15', 'League rate', "the same count as M1, M5–M8 or M10 for the OTHER teams on the same map and side, in the circuit and patch major of the scouted maps (the league baselines minus the team's own rounds); setups are compared on the M8 key most of their casts share", "the other teams' rounds (M8: rounds they played that agent)", 'Read tiles, setup chips, Counters, Brief: "league x %", both n/N in the tooltip; called apart only when the two 95 % intervals do not overlap'],
];

function Section({ id, cap, title, children }: { id: string; cap: string; title: string; children: ComponentChildren }) {
  return (
    <section class="m-section" id={`m-${id}`} aria-labelledby={`m-${id}-h`}>
      <div class="cap">{cap}</div>
      <h2 class="m-h2" id={`m-${id}-h`}>{title}</h2>
      {children}
    </section>
  );
}


/** Landing error per calibrated ability: held-out P50 (●) and P80 (○) against "at the caster" (✕), 0–30 m. */
function LandingPlot({ entries }: { entries: ModelCardEntry[] }) {
  const W = 620;
  const L = 190;
  const R = 70;
  const row = 22;
  const max = 3000;
  const x = (cm: number) => L + (Math.min(cm, max) / max) * (W - L - R);
  const H = entries.length * row + 30;
  return (
    <svg class="m-plot" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Landing error of ${entries.length} calibrated abilities: held-out median and P80 against the caster position.`}>
      {[0, 500, 1000, 1500, 2000, 2500, 3000].map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1="4" y2={H - 22} class="m-grid" />
          <text x={x(v)} y={H - 6} text-anchor="middle" class="m-axis">{v / 100} m</text>
        </g>
      ))}
      {entries.map((e, i) => {
        const y = 14 + i * row;
        return (
          <g key={`${e.ability}-${e.hz}`}>
            <text x="0" y={y + 4} class="m-lab">{e.name}<tspan class="m-sub"> · {e.agent} · {e.hz} Hz</tspan></text>
            <line x1={x(e.p50)} x2={x(e.baselineP50)} y1={y} y2={y} class="m-gain" />
            <line x1={x(e.p50)} x2={x(e.p80)} y1={y} y2={y} class="m-spread" />
            <circle cx={x(e.p80)} cy={y} r="4.2" class="m-p80" />
            <circle cx={x(e.p50)} cy={y} r="4.6" class="m-p50" />
            <path d={`M${x(e.baselineP50) - 4} ${y - 4} L${x(e.baselineP50) + 4} ${y + 4} M${x(e.baselineP50) + 4} ${y - 4} L${x(e.baselineP50) - 4} ${y + 4}`} class="m-base" />
            <text x={W - R + 10} y={y + 4} class="m-n">{fmtInt(e.pairs)}</text>
          </g>
        );
      })}
      <text x={W - R + 10} y="-2" class="m-axis">pairs</text>
    </svg>
  );
}

function ModelCardSection() {
  const mc = modelCard.value;
  if (mc.state === 'loading') return <SkeletonLines lines={6} />;
  if (mc.state !== 'ready') return <p class="note">The model card is written by <code>npm run prep</code>; it is not in this build.</p>;
  const all = mc.data.entries;
  const calibrated = all.filter((e) => e.method === 'calibrated' && e.pairs > 0).sort((a, b) => a.p50 - b.p50 || b.hz - a.hz);
  const borrowed = all.filter((e) => e.method === 'borrowed');
  const fixed = all.filter((e) => e.method === 'placed' || e.method === 'wall');
  const none = all.filter((e) => e.method === 'none');
  const names = (list: ModelCardEntry[]) => [...new Set(list.map((e) => e.name))].sort().join(', ');
  const pairs5 = calibrated.filter((e) => e.hz === 5).reduce((a, e) => a + e.pairs, 0);
  const pairs1 = calibrated.filter((e) => e.hz === 1).reduce((a, e) => a + e.pairs, 0);
  return (
    <>
      <p class="m-p">
        GRID gives the caster's position and, through the Cloud9 supplement, the aim (view vector) at each cast, but never
        where the utility landed. For thrown abilities and bolts the landing point is the cast position plus the aim heading
        times a distance learned per 5° pitch bucket. Abilities that deal damage under their own id are <b>calibrated</b> on
        their damage events (the damaged player stands at most an effect radius from the true landing spot, so the errors
        below are an upper bound); the others <b>borrow</b> the calibration of the same trajectory class and are drawn
        dashed. Errors are held out by series (no series is in its own training set). Built {fmtDate(mc.data.builtAt)}:
        {' '}{fmtInt(pairs5)} cast–victim pairs at 5 Hz and {fmtInt(pairs1)} at 1 Hz (VCT Americas 2025).
      </p>
      <div class="m-legend">
        <span><svg width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.6" class="m-p50" /></svg> held-out median error (P50)</span>
        <span><svg width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.2" class="m-p80" /></svg> P80 = the halo radius on the map</span>
        <span><Glyph kind="close" size={12} /> error of "it landed at the caster"</span>
      </div>
      <LandingPlot entries={calibrated} />
      <div class="m-grid2">
        <div>
          <div class="cap">Borrowed, not validated <Tag kind="borrowed">dashed</Tag></div>
          <p class="note">{names(borrowed)}.</p>
        </div>
        <div>
          <div class="cap">Placed and walls</div>
          <p class="note">{names(fixed)}: a fixed distance along the aim, or a line of nominal length along the heading.</p>
        </div>
        <div>
          <div class="cap">Never a fake point</div>
          <p class="note">{names(none)}: map-targeted, self or travelling; drawn at the cast spot with "aimed on the map, not estimated".</p>
        </div>
      </div>
    </>
  );
}

function CalibrationSection() {
  const c = calibration.value;
  return (
    <>
      <p class="m-p">
        <b>The frozen brief.</b> For a target map, the brief generator (the same code that builds the Board) reads only the
        opponent's maps on that map before the match, in the roster era of that date, and selects up to 12 forecast patterns:
        utility habits that pass the ranked rule, Operator bought, they take the first kill, the round ends without a plant,
        they win the round, and collision patterns. The brief is serialised and hashed (SHA-256) before a single target
        round is read; the Backtest screen shows the hash and the cut-off.
      </p>
      <p class="m-p">
        <b>Scoring.</b> A pattern seen in k of n training rounds gets the Jeffreys posterior Beta(k + ½, n − k + ½); the
        count in the N target rounds is Beta-Binomial(N, k + ½, n − k + ½), widened by the map-to-map spread. The central
        80 % of that distribution is the band; inside = held, above = more, below = less. Rounds are not independent (one
        change of plan moves several rows), so the misses are read together.
      </p>
      {c.state === 'ready' ? (
        <div class="m-calib">
          <CalibrationFigure summary={c.data} width={320} height={200} />
          <div>
            <div class="cap">Corpus calibration</div>
            <p class="m-big num">{pct(c.data.share80)}</p>
            <p class="note">
              of {fmtInt(c.data.forecasts)} forecasts on {fmtInt(c.data.maps)} maps ({fmtInt(c.data.targets)} targets, {fmtInt(c.data.teams)} teams)
              landed inside their 80 % band ({fmtInt(c.data.inside80)} of {fmtInt(c.data.forecasts)}; about {pct(c.data.expected80)} expected).
              {c.data.withinTarget ? ' Inside the 75–85 % target.' : ' Outside the 75–85 % target: the model is being fixed.'}
            </p>
            <p class="note">Mean log score per forecast: model {c.data.logScore.model.toFixed(3)} vs league baseline {c.data.logScore.baseline.toFixed(3)} on {fmtInt(c.data.logScore.forecasts)} forecasts (higher is better).</p>
          </div>
        </div>
      ) : (
        <p class="note">
          {c.state === 'loading' ? 'Loading the calibration…' : 'The corpus calibration (every eligible team, map and side with ≥ 40 training rounds) is written by npm run prep; it is not in this build. The Backtest screen scores single matches in the browser.'}
        </p>
      )}
    </>
  );
}

export function MethodScreen() {
  const sec = useParam('sec');
  useEffect(() => {
    if (!sec) return;
    const el = document.getElementById(`m-${sec}`);
    el?.scrollIntoView({ block: 'start' });
  }, [sec]);
  const man = manifest.value;
  const idx = index.value;
  return (
    <section class="method" data-screen="method" data-qa="method" data-state={man.state === 'loading' || modelCard.value.state === 'loading' ? 'loading' : 'ready'}>
      <nav class="m-nav" aria-label="Method sections">
        <div class="cap">Method</div>
        {SECTIONS.map(([id, label]) => (
          <a key={id} href={linkTo('method', {}, { sec: id })} class={sec === id ? 'on' : ''} aria-current={sec === id ? 'location' : undefined}>{label}</a>
        ))}
        <a class="m-back" href={linkTo('board', {}, { sec: null })}><Glyph kind="chevron" size={10} class="rot90" /> Back to the Board</a>
      </nav>

      <div class="m-body">
        <header class="m-head">
          <div class="cap">Method · sources · definitions</div>
          <h1 class="h1">Every number on these screens, <em>defined exactly</em>.</h1>
          <p class="sub">No LLM text and no free prose about the game: every sentence is filled from counts by a template, and every proportion carries its n/N and a 95 % interval.</p>
        </header>

        <Section id="sources" cap="1 · Data" title="Data and build">
          <div class="m-grid2">
            <Panel variant="inset">
              {man.state === 'ready' ? (
                <KV
                  rows={[
                    ['scope', man.data.scope === 'cloud9' ? 'Cloud9 scope (hosted)' : 'all series (local)'],
                    ['series read · errors', `${fmtInt(man.data.counts['series'] ?? 0)} · ${fmtInt(man.data.counts['seriesErrors'] ?? 0)}`],
                    ['usable maps · passed checks', `${fmtInt(man.data.counts['usableMaps'] ?? 0)} · ${fmtInt(man.data.counts['mapsPassed'] ?? 0)}`],
                    ['teams · team-map files', `${fmtInt(man.data.counts['teams'] ?? 0)} · ${fmtInt(man.data.counts['shards'] ?? 0)}`],
                    ['ability casts', fmtInt(man.data.counts['castsWritten'] ?? 0)],
                    ['built', `${fmtDate(man.data.builtAt)} · ${man.data.generator}`, 'gap'],
                    ['starter repository commit', <span class="mono">{man.data.starterSha.slice(0, 12)}</span>],
                  ]}
                />
              ) : <SkeletonLines lines={6} />}
            </Panel>
            <div class="m-p-list">
              <p class="m-p">Source: the GRID esports feeds and the Cloud9 ability supplements of the Sky's The Limit 2026 hackathon starter repository (VALORANT: 857 series). A map is <b>usable</b> when it finished with a regular score (13 with a two-round margin, or overtime won by two), the reconstructed rounds equal the score sum and the winner matches the metadata.</p>
              <p class="m-p">Rollbacks in the feed are applied event by event; round time is seconds since the barriers drop (buy phase is negative); positions outside the map's bounds are dropped and stored rounded to 0.5 m. {idx.state === 'ready' ? `This build carries ${fmtInt(idx.data.teams.length)} teams.` : ''}</p>
              <p class="m-p">Not in the data, and what we do instead: landing points of utility (estimated, below), movement tracks (none: only event positions), plant sites (nearest site callout, "?" within 5 m), buys (loadout value at the barrier drop).</p>
            </div>
          </div>
        </Section>

        <Section id="metrics" cap="2 · Definitions" title="Metrics, with their n and N">
          <p class="m-p">"Rounds on side s" = usable rounds of the team on side s under the active filters (roster era, buy, patch). Phases: buy phase (t &lt; 0), 0–15 s, 15–30 s, 30–60 s, 60 s+; "post-plant" is a flag on any time after the plant.</p>
          <div class="m-table-wrap">
            <table class="rc m-table">
              <thead><tr><th>Id</th><th>Metric</th><th class="m-nn">n (counted)</th><th class="m-nn">N (out of)</th><th>Shown on</th></tr></thead>
              <tbody>
                {METRICS.map(([id, name, n, N, where]) => (
                  <tr key={id}><td class="num"><b>{id}</b></td><td><b>{name}</b></td><td>{n}</td><td>{N}</td><td class="dimcell">{where}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="thresholds" cap="3 · Display rules" title="Ranked, thin or hidden">
          <div class="m-grid3">
            <div>
              <StatTile n={63} N={100} label="ranked example" maps={8} />
              <p class="note">Ranked (headline, numbered setup, call, forecast): N ≥ {RANK_MIN_N} rounds from ≥ {RANK_MIN_MAPS} maps and a Wilson lower bound ≥ {pct(RANK_MIN_LOWER)}.</p>
            </div>
            <div>
              <StatTile n={5} N={8} label="thin example" maps={1} />
              <p class="note">Thin: n ≥ {SHOW_MIN_n} and the ranked rule fails. Shown hatched with "thin: k maps", never in a headline.</p>
            </div>
            <div>
              <StatTile n={2} N={14} label="hidden example" maps={3} />
              <p class="note">Hidden: n &lt; {SHOW_MIN_n}. Two compared intervals that overlap carry <Tag kind="lead" />.</p>
            </div>
          </div>
          <p class="m-p">Intervals are 95 % Wilson score intervals. The calls rank by the Newcombe lower bound of the effect times √N of the weaker side; the top three are shown with both n/N.</p>
        </Section>

        <Section id="era" cap="4 · Who counts" title="Roster era">
          <p class="m-p">For a team and a reference time (the brief date, or the latest map in the data), the lineup is the active players of the team's latest map before it. A map counts as <b>in era</b> when at least 4 of its active players are in that lineup (one substitute; mid-map substitutions with 6–7 active players count their whole set). Options: current five (≥ 4 of 5, default), exact five, all maps. The era starts at the earliest in-era map of the unbroken run back from the reference time; excluded maps are counted and named on the Board.</p>
        </Section>

        <Section id="buy" cap="5 · Economy" title="Buy types">
          <p class="m-p">From the sum of the five players' loadout value at the barrier drop: pistol = the first round of each half; eco below {fmtInt(BUY_THRESHOLDS.ecoBelow)}; force / half buy {fmtInt(BUY_THRESHOLDS.ecoBelow)}–{fmtInt(BUY_THRESHOLDS.fullFrom - 1)}; full buy from {fmtInt(BUY_THRESHOLDS.fullFrom)}. There is no purchase event in VALORANT feeds; an Operator bought after the barrier drop shows as a pick-up.</p>
        </Section>

        <Section id="landing" cap="6 · Estimated" title="Landing model card">
          <ModelCardSection />
        </Section>

        <Section id="calibration" cap="7 · Proof" title="Backtest and calibration">
          <CalibrationSection />
        </Section>

        <Section id="disclosure" cap="8 · Sources" title="Disclosure and licences">
          <Panel variant="inset"><p class="m-p m-disc">{DISCLOSURE}</p></Panel>
          <p class="m-p">Agent and ability names: official names via valorant-api.com (community data); ability kinds are ours. No Cloud9, JetBrains, GRID or Riot logos; team names appear as data. Player names are in-game nicknames from the starter's metadata only.</p>
          <p class="m-p">Fonts (SIL Open Font License 1.1): Barlow Semi Condensed (<a href="./fonts/OFL-BarlowSemiCondensed.txt">licence</a>), Inter (<a href="./fonts/OFL-Inter.txt">licence</a>), JetBrains Mono (<a href="./fonts/OFL-JetBrainsMono.txt">licence</a>). Code: MIT. No analytics and no requests to other sites at runtime.</p>
        </Section>
      </div>
    </section>
  );
}
