// Method (SPEC §2.6): data source and build, every metric with its n and N, the display thresholds, the roster era,
// buy types, the landing model card (§6.3), the backtest method and the corpus calibration (§7), the self-scout
// readability and its corpus check (§7.6), the disclosure and licences (§8.4). Judges with a data background read this
// page; every figure on it comes from the build's files.
import { useEffect } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { ModelCardEntry } from '../../../shared/contract/index.ts';
import { BUY_THRESHOLDS } from '../../../shared/metrics/buy.ts';
import { ERA_MIN_SHARED } from '../../../shared/metrics/era.ts';
import { SITE_GAP_CM } from '../../../shared/metrics/zones.ts';
import { MAX_DUELS, MAX_HABITS, MAX_PATTERNS } from '../../../shared/backtest/patterns.ts';
import { MIN_TRAINING_ROUNDS } from '../../../shared/backtest/backtest.ts';
import { ALERT } from '../../../shared/backtest/deviation.ts';
import { DEFAULT_LEVEL } from '../../../shared/backtest/score.ts';
import { TARGET_RANGE } from '../../../shared/backtest/calibration.ts';
import { RESAMPLES, SELF_MIN_TRAINING, STABILITY_MIN_MAPS_PER_HALF, type RankCheck } from '../../../shared/backtest/readability.ts';
import { manifest, modelCard, index, readabilityIndex, teamById } from '../../app/data.ts';
import { scope } from '../../app/store.ts';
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
  ['readability', 'Self-scout readability'],
  ['disclosure', 'Disclosure and licences'],
] as const;

/** SPEC §5, word for word: id, metric, n, N, where it is shown. */
const METRICS: [string, string, string, string, string][] = [
  ['M1', 'Opening-kill rate', "rounds where the team made the round's first kill", 'rounds on side', 'Read tiles, Backtest'],
  ['M2', 'Opening-kill zone', 'first kills by the team whose victim stood in zone z', 'first kills by the team', 'Collision clock (✕), Counters'],
  ['M3', 'First-contact zone and time', 'rounds whose first contact of the team is in zone z (median t per zone)', 'rounds on side with a contact', 'Collision clock (●), Board layer'],
  ['M4', 'Collision', 'region R (A, B, C or Mid) where M3 share (us) ≥ 30 % and M2 share (them) ≥ 30 %; gap = their median opening-kill t − our median contact t', '—', 'Board callout, The Read'],
  ['M5', 'Plant rate by site', 'attack rounds with a plant on site S', 'attack rounds', 'Board layer, Counters'],
  ['M6', 'Post-plant win (by site)', 'rounds won by the attackers after a plant on S', 'plants on S', 'Counters, calls'],
  ['M7', 'No-plant defence', 'defence rounds won with no plant', 'defence rounds without a plant', 'Read tiles'],
  ['M8', 'Utility habit', 'rounds in which player p cast ability a with zone z (landing zone if estimated, else cast zone) in phase φ', 'rounds p played on that side with that agent', 'Board setups, Backtest'],
  ['M9', 'Setup', "rounds with a cast in a cluster of p's casts of a (DBSCAN, density clustering on landing or cast points: casts within 3 m for placed, 6 m for thrown chain into one cluster; ≥ 3 rounds)", 'as M8', 'Board numbered markers'],
  ['M10', 'Operator presence', 'rounds where any (or a given) player of the team had the Operator at barrier drop', 'rounds on side', 'Read, Counters, Backtest'],
  ['M11', 'Operator opening kills', 'first kills with the Operator', 'rounds with an Operator holder', 'Counters'],
  ['M12', 'Answer to the Operator', 'Operator holders (at barrier drop) killed by weapon class c', 'Operator holders killed', 'Counters'],
  ['M13', 'Conditional round win', 'rounds won by the team given a condition (e.g. "won the A duel", "planted A")', 'rounds meeting the condition', 'Counters bars, calls'],
  ['M14', 'Distinctiveness', "lift of a habit over the league rate on the same map, side, circuit and patch window: z = (p − p₀)/√(p₀(1−p₀)/N), p = the team's rate, p₀ = the league rate, N = the team's rounds", '—', 'not computed in this build: setups rank by level, then Wilson lower bound; the league rate is shown as M15'],
  ['M15', 'League rate', "the same count as M1, M5–M8 or M10 for the OTHER teams on the same map and side, in the circuit and patch major of the scouted maps (the league baselines minus the team's own rounds); setups are compared on the M8 key most of their casts share", "the other teams' rounds (M8: rounds they played that agent)", 'Read tiles, setup chips, Counters, Brief: "league x %", both n/N in the tooltip; called apart only when the two 95 % intervals do not overlap'],
  ['M17', 'Operator profile', "rounds in which the player who holds the Operator most has their first duel (first Operator kill or own death, whichever is earlier) in a clock window: 0–20 s, 20–40 s, later. On defense each duel is forward when the holder stands at least 5 m nearer to the attackers' spawn than the nearest site does (straight line), else on the site or behind it; not split on Fracture, where attackers come from two ends", "that player's rounds with the Operator at the barrier drop; per buy type: the team's rounds with that buy", 'Counters, Operator card'],
  ['M16', 'Readability (self-scout)', "forecasts of the team's own frozen briefs (section 7) whose count landed inside the 80 % band (\"called\"), over the team's maps in its current roster era that had a brief: at least 10 earlier rounds on the side from at least 2 maps", 'scored forecasts of those briefs; the target maps behind them', 'Board "Scout yourself" (readability tile, setup records, three habits a scout would call), Counters "Break your own habit", section 8'],
];

/** Terms the metric table uses (SPEC §4.3, §5). */
const TERMS: [string, ComponentChildren][] = [
  ['n and N', 'n = rounds (or events) with the pattern; N = rounds (or events) it could have happened in. In the backtest (section 7) the letters differ: k of n training rounds, N target rounds.'],
  ['Zone', 'The nearest callout of the map to a position (valorant-api names, e.g. "A Long"). Its region is the callout\'s super-region: A, B, C, Mid, Attacker side or Defender side. The collision clock and M4 group by the regions A, B, C and Mid.'],
  ['Opening kill', "The round's first kill. \"First kill\" means the same."],
  ['First contact', 'Of team X: the earliest damage or kill with t ≥ 0 between the two teams in which a player of X deals or takes it. Its position and zone are that X player\'s.'],
  ['Weapon class', 'Rifle (Vandal, Phantom, Bulldog, Guardian), sniper (Operator, Outlaw, Marshal), SMG (Stinger, Spectre), shotgun (Bucky, Judge), heavy (Odin, Ares), sidearm (Classic, Shorty, Frenzy, Ghost, Sheriff, Bandit), melee. Any other kill weapon is an ability.'],
  ['Phase φ', 'Buy phase (t < 0), 0–15 s, 15–30 s, 30–60 s, 60 s+; "post-plant" is a flag on any time after the plant.'],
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
  const W = 660;
  const L = 190;
  const R = 120;
  const row = 22;
  const max = 3000;
  const x = (cm: number) => L + (Math.min(cm, max) / max) * (W - L - R);
  const H = entries.length * row + 30;
  const pairsX = W - R + 62;
  const seriesX = W - 4;
  return (
    <svg class="m-plot" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Landing error of ${entries.length} calibrated abilities: held-out median and P80 against the caster position, with the cast–victim pairs and series behind each.`}>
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
            <text x={pairsX} y={y + 4} text-anchor="end" class="m-n">{fmtInt(e.pairs)}</text>
            <text x={seriesX} y={y + 4} text-anchor="end" class="m-n">{fmtInt(e.series)}</text>
          </g>
        );
      })}
      <text x={pairsX} y="-2" text-anchor="end" class="m-axis">pairs</text>
      <text x={seriesX} y="-2" text-anchor="end" class="m-axis">series</text>
    </svg>
  );
}

/** Borrowed entries grouped by the calibration they use: source ability (with its rates) → borrowers. */
function borrowGroups(all: readonly ModelCardEntry[]): { source: string; rates: string; who: string[] }[] {
  const nameOf = new Map(all.map((e) => [e.ability, e.name]));
  const groups = new Map<string, { rates: Set<number>; who: Set<string> }>();
  for (const e of all) {
    if (e.method !== 'borrowed') continue;
    const m = /^(.+) \((\d) Hz\)$/.exec(e.borrowFrom ?? '');
    const id = m?.[1] ?? '';
    const source = nameOf.get(id) ?? (id || 'unknown');
    const g = groups.get(source) ?? { rates: new Set<number>(), who: new Set<string>() };
    if (m) g.rates.add(Number(m[2]));
    g.who.add(id === e.ability ? `${e.name} at ${e.hz} Hz` : e.name);
    groups.set(source, g);
  }
  return [...groups]
    .map(([source, g]) => ({ source, rates: [...g.rates].sort((a, b) => b - a).join(' and '), who: [...g.who].sort() }))
    .sort((a, b) => b.who.length - a.who.length || a.source.localeCompare(b.source));
}

function ModelCardSection() {
  const mc = modelCard.value;
  if (mc.state === 'loading') return <SkeletonLines lines={6} />;
  if (mc.state !== 'ready') return <p class="note">The model card is written by <code>npm run prep</code>; it is not in this build.</p>;
  const all = mc.data.entries;
  const calibrated = all.filter((e) => e.method === 'calibrated' && e.pairs > 0).sort((a, b) => a.p50 - b.p50 || b.hz - a.hz);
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
        times a distance learned per 5° pitch bucket: the median distance along the heading in that bucket, or the
        ability's overall median when the bucket has fewer than 5 pairs. Abilities that deal damage under their own id
        are <b>calibrated</b> on their damage events, per sampling rate (the damaged player stands at most an effect radius
        from the true landing spot, so the errors below are an upper bound). An ability counts as calibrated at a rate with
        at least 30 pairs from at least 5 series and a held-out median error below the "at the caster" error. The others
        {' '}<b>borrow</b> the calibration of the same trajectory class; at 1 Hz they take the source's 1 Hz calibration
        where it has one, else its 5 Hz one.
      </p>
      <p class="m-p">
        Errors are held out by series (up to 10 folds; no series is in its own training set). P50 and P80 = the error that
        50 % and 80 % of the held-out landings stay under; Hz = position samples per second in the supplement. Halos of
        borrowed calibrations and of every cast from a 1 Hz series are drawn dashed. Built {fmtDate(mc.data.builtAt)}:
        {' '}{fmtInt(pairs5)} cast–victim pairs at 5 Hz (Game Changers, Masters Toronto, a few VCT Americas 2025 series) and
        {' '}{fmtInt(pairs1)} at 1 Hz (most VCT Americas 2025 series; the rate is measured per series).
      </p>
      <div class="m-legend">
        <span><svg width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.6" class="m-p50" /></svg> held-out median error (P50)</span>
        <span><svg width="12" height="12" viewBox="0 0 12 12"><circle cx="6" cy="6" r="4.2" class="m-p80" /></svg> P80 = the halo radius on the map</span>
        <span><Glyph kind="close" size={12} /> error of "it landed at the caster"</span>
      </div>
      <LandingPlot entries={calibrated} />
      <div class="m-borrow">
        <div class="cap">Borrowed, not validated <Tag kind="borrowed">dashed</Tag></div>
        <p class="note">Each uses the landing distances and the P80 halo of the calibration it borrows (that ability's row above).</p>
        <ul class="m-borrow-list">
          {borrowGroups(all).map((g) => (
            <li key={g.source}><b>{g.source}</b>{g.rates ? ` (${g.rates} Hz)` : ''}: {g.who.join(', ')}</li>
          ))}
        </ul>
      </div>
      <div class="m-grid2 m-fixed">
        <div>
          <div class="cap">Placed and walls · abilities with ≥ 30 damage pairs</div>
          <p class="note">{names(fixed)}: a fixed distance along the aim, or a line of nominal length along the heading. Every other placed ability and wall is drawn the same way; this list names only those with at least 30 cast–victim pairs in the build.</p>
        </div>
        <div>
          <div class="cap">Never a fake point · abilities with ≥ 30 damage pairs</div>
          <p class="note">{names(none)}: map-targeted, self or travelling (or thrown with no calibration to use); drawn at the cast spot with "aimed on the map, not estimated". The same holds for every other ability of these kinds; this list names only those with at least 30 cast–victim pairs.</p>
        </div>
      </div>
    </>
  );
}

const lvl = (l: number) => pct(l).replace('%', ' %');
/** "78.7%": the calibration curve's randomised coverage at one level. */
const coverageAt = (cov: readonly { level: number; observed: number }[], level: number) => {
  const p = cov.find((x) => Math.abs(x.level - level) < 1e-9);
  return p ? `${Math.round(p.observed * 1000) / 10}%` : '–';
};
/** "ρ = 0.07 (95 % CI −0.48 to 0.57)". */
const rhoText = (r: RankCheck) => (r.rho === null ? 'not computable: fewer than 3 teams, or no spread' : `ρ = ${signed2(r.rho)}${r.ci ? ` (95 % CI ${signed2(r.ci[0])} to ${signed2(r.ci[1])})` : ''}`);
const signed2 = (v: number) => v.toFixed(2).replace('-', '−');
/** "+0.88" / "−0.04" nats with a real minus sign. */
const nats = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`;
/** "−2.003": a real minus sign for the log scores. */
const signed = (v: number) => v.toFixed(3).replace('-', '−');

function CalibrationSection() {
  const c = calibration.value;
  const tailLo = lvl((1 - ALERT.level) / 2);
  const tailHi = lvl((1 + ALERT.level) / 2);
  const range = `${pct(TARGET_RANGE[0]).replace('%', '')}–${lvl(TARGET_RANGE[1])}`;
  return (
    <>
      <p class="m-p">
        <b>The frozen brief.</b> Take a target map: team O, map m, start t₀, O's side s in the half being scored. The brief
        generator (the same code that builds the Board) reads only O's usable maps on m that started before t₀, GRID-flagged
        sessions included and the target's own series left out, and keeps those in O's roster era at t₀ (lineup = O's latest
        map before t₀ on any map; the lineup that played the target is not used). Of those maps it counts O's rounds on side s.
        With fewer than {RANK_MIN_N} such rounds or {RANK_MIN_MAPS} maps the brief stays empty. Otherwise it selects up
        to {MAX_PATTERNS} forecast patterns: up to {MAX_HABITS} utility habits (M8 keys that pass the ranked rule and occurred
        on at least two maps; one per player and ability, highest Wilson lower bound first; self buffs never), always the four
        base rates (Operator at the barrier drop, they make the round's first kill, the round ends without a plant, they win
        the round; no minimum rate, a low rate is a forecast too), and up to {MAX_DUELS} duel regions (the round's first kill,
        by either team, has its victim in A, B, C or Mid; ranked rule) while there is room under {MAX_PATTERNS}.
      </p>
      <p class="m-p">
        The brief (the patterns with their training k/n, per-map counts and ρ, the training maps, the era lineup, the
        generator version and the cut-off) is serialised and hashed (SHA-256) before a single target round is read; the
        Backtest screen shows the hash and the cut-off. Training takes the maps with start &lt; t₀; the cut-off written into
        the brief is t₀ − 1 s.
      </p>
      <p class="m-p">
        <b>Scoring.</b> A pattern seen in k of n training rounds gets the Jeffreys posterior Beta(k + ½, n − k + ½) for its
        rate (the standard neutral prior for a proportion). Rounds of one map are not independent: a team changes its plan
        per map. So the variance is widened by ρ·p(1 − p), with p = (k + ½)/(n + 1) and ρ = the intra-class correlation of
        the pattern's per-map training counts (one-way ANOVA: how much its rate moves from map to map beyond chance). ρ comes
        from the brief's own training maps only, is 0 with fewer than two maps and is capped at 0.5, a fixed safety bound
        not fitted on the corpus. The count in the N target rounds (O's regulation rounds on side s in which the pattern can
        happen) then follows the Beta-Binomial with that mean and variance: the distribution of a count when the rate itself
        is uncertain. Expected = N·(k + ½)/(n + 1).
      </p>
      <p class="m-p">
        <b>Band and status.</b> The {lvl(DEFAULT_LEVEL)} band is the range of counts we expected in the N target rounds: the
        counts around the median whose mid cumulative probability lies in the central {lvl(DEFAULT_LEVEL)} (90 % is an option
        on the Backtest screen). Held = the count is inside the band, more = above it, less = below it; neither is good or
        bad, only different from the training maps. A habit whose player is not on that agent in the target map is void, not
        a miss. The summary "k of K held" comes with the number expected if nothing had changed: the sum of the probabilities
        the K bands carry, about {DEFAULT_LEVEL}·K. Misses rank by tail probability, most surprising first: P(X ≥ count) when the count is
        at or above the expected value, else P(X ≤ count). One change of plan moves several rows, so the misses are read
        together.
      </p>
      <p class="m-p">
        <b>Between-maps alert.</b> After each round r ≥ {ALERT.minRounds} of the half, every pattern with at
        least {ALERT.minRounds} applicable rounds so far (n; for a habit, the rounds its player is on that agent) compares its
        count in those n rounds with the covering {lvl(ALERT.level)} band of the same widened forecast (from its {tailLo} to
        its {tailHi} quantile). It fires when the count is outside that band and its tail probability on the side of the miss
        (P(X ≥ count) above the band, P(X ≤ count) below) is under {lvl(ALERT.maxTail)}. The Backtest screen replays it round
        by round; in use it runs after each map, and between maps where a feed is available.
      </p>
      <p class="m-p">
        <b>Over the corpus.</b> The same code backtests every usable map of every team that GRID did not flag, each side
        on its own, where the team has at least {MIN_TRAINING_ROUNDS} training rounds on that side in era; every forecast
        that is not void counts once. The log score of a forecast is the natural log of the probability it gave the observed count
        (never above 0; closer to 0 is better). The league baseline forecasts the same patterns as Binomial(N, p₀), p₀ = the
        pattern's league rate on that map and side (habits without the player: agent, ability, zone and phase). That rate is
        static and corpus-wide: all teams and all dates of the build, the target itself included, not cut at t₀. It has
        seen the outcome, so it can only look better than a real forecaster would.
      </p>
      {c.state === 'ready' ? (
        <div class="m-calib">
          <CalibrationFigure summary={c.data} width={320} height={200} />
          <div>
            <div class="cap">Corpus calibration</div>
            <p class="m-big num">{pct(c.data.share80)}</p>
            <p class="note">
              of {fmtInt(c.data.forecasts)} forecasts on {fmtInt(c.data.maps)} maps ({fmtInt(c.data.targets)} targets, {fmtInt(c.data.teams)} teams)
              landed inside their 80 % band ({fmtInt(c.data.inside80)} of {fmtInt(c.data.forecasts)}; about {pct(c.data.expected80)} expected,
              the mean probability the model itself puts inside its bands).
              {c.data.withinTarget ? ` Inside the ${range} target.` : ` Outside the ${range} target: the bands are miscalibrated on this build.`}
            </p>
            <p class="note">Mean log score per forecast: model {signed(c.data.logScore.model)} vs league baseline {signed(c.data.logScore.baseline)} on {fmtInt(c.data.logScore.forecasts)} forecasts (closer to 0 is better).</p>
            <p class="note">The figure plots randomised coverage at each band level: a count on the edge of its band counts as inside only with the probability that edge carries, so the discrete bands cannot flatter the model. Its 80 % point is {coverageAt(c.data.coverage, 0.8)}; the {pct(c.data.share80)} above counts every forecast whose count fell inside its band, and those bands carry {pct(c.data.expected80)} on average. Both are right; they answer different questions.</p>
          </div>
        </div>
      ) : (
        <p class="note">
          {c.state === 'loading' ? 'Loading the calibration…' : 'The corpus calibration is written by npm run prep; it is not in this build. The Backtest screen scores single matches in the browser.'}
        </p>
      )}
    </>
  );
}

function ReadabilitySection() {
  const r = readabilityIndex.value;
  const home = scope.value.home;
  const homeName = teamById(home)?.name ?? 'the home team';
  return (
    <>
      <p class="m-p">
        <b>Definition (M16).</b> The frozen-brief backtest of section 7, run with a team as the forecast team over its own
        maps: for each map of the team in its current roster era that has a brief (at least {SELF_MIN_TRAINING} earlier rounds on
        the side from at least 2 earlier maps, the brief's own sample rule), freeze the brief from the earlier maps only, then
        score that map. "An opponent with this tool would have called k of K of your patterns on your last M maps": K = the
        scored forecasts, k = those whose count landed inside the 80 % band, M = the target maps. The Board's "Scout yourself"
        shows it per map and side, with the record of each numbered setup; Counters shows the most forecastable habit with
        its rounds.
      </p>
      <p class="m-p">
        <b>Interval.</b> Rounds of one map are not independent (section 7.2), so the 95 % interval comes from a cluster
        bootstrap: {fmtInt(RESAMPLES)} resamples of the target maps with replacement, each summing its maps' k and K; the
        interval is the 2.5 % and 97.5 % percentile of k/K. The resampling is seeded per team, map and side, so every build
        gives the same interval. Thin (hatched, never ranked) and hidden follow section 3 on k, K and M.
      </p>
      <p class="m-p">
        <b>Second number: the league gain.</b> The mean, per forecast, of the brief's log score minus the league baseline's
        (the same static league rates as in section 7.3), with the same bootstrap. Above 0: the team's own earlier maps
        predicted it better than the league did, which is what an opponent's scouting can exploit. The share called
        cannot say that alone: a calibrated forecaster lands about 80 % of its forecasts inside its 80 % bands for every
        team, readable or not, because a less predictable team simply gets wider bands.
      </p>
      {r.state === 'ready' ? <ReadabilityFigures data={r.data} home={home} homeName={homeName} /> : (
        <p class="note">{r.state === 'loading' ? 'Loading the readability check…' : 'The readability files are written by npm run prep (data/readability.json); this build does not have them.'}</p>
      )}
    </>
  );
}

function ReadabilityFigures({ data, home, homeName }: { data: import('../../../shared/contract/index.ts').ReadabilityIndex; home: string; homeName: string }) {
  const st = data.stability;
  const t = data.teams[home];
  const holds = (x: RankCheck) => x.ci !== null && x.ci[0] > 0;
  const verdict = st.teams < 3 || (st.share.ci === null && st.gain.ci === null)
    ? 'Too few teams have maps in both halves on this build for the check.'
    : holds(st.share) || holds(st.gain)
      ? 'The ranking holds between the halves for at least one of the two numbers: there is a team trait in it.'
      : 'Neither ranking holds between the halves (both intervals include 0): read a team\'s readability as the record of its past maps, not as a fixed trait of the team.';
  return (
    <>
      <div class="m-grid2 m-read">
        <Panel variant="inset">
          <div class="cap">Corpus check · is it a team trait?</div>
          <p class="m-p">
            Each team's targets with at least {st.minTraining} training rounds on the side (section 7.3), in date order, split at
            the middle map into an earlier and a later half of its season; {fmtInt(st.teams)} teams have at least {STABILITY_MIN_MAPS_PER_HALF} maps
            in each half. Spearman's ρ of the team scores between the halves (teams resampled for the interval):
          </p>
          <KV rows={[
            ['share called', rhoText(st.share)],
            ['league gain', rhoText(st.gain)],
            ['mean share · earlier, later half', `${pct(st.halves.share[0])} · ${pct(st.halves.share[1])}`],
          ]} />
          <p class="note">{verdict}</p>
        </Panel>
        <Panel variant="inset">
          <div class="cap">Briefs from few rounds · calibration by training size</div>
          <p class="m-p">Self-scout briefs may train on as few as {SELF_MIN_TRAINING} rounds; section 7.3 needs {MIN_TRAINING_ROUNDS}. All teams' self-scout forecasts, by the training rounds behind them:</p>
          <KV rows={data.byTraining.map((b) => [
            `${b.from}${b.to === null ? '+' : `–${b.to - 1}`} rounds`,
            `${pct(b.share80)} inside · the bands carry ${pct(b.expected80)} · ${fmtInt(b.forecasts)} forecasts`,
          ] as [string, string])} />
          {t && (
            <p class="note">
              {homeName}: {fmtInt(t.called)} of {fmtInt(t.forecasts)} forecasts called on {fmtInt(t.maps)} maps ({pct(t.share)}, 95 % CI {pct(t.ci[0]).replace('%', '')}–{pct(t.ci[1])}; the bands expected {pct(t.expected)}){t.gain !== null ? `, league gain ${nats(t.gain)} nats a forecast${t.gainCi ? ` (${nats(t.gainCi[0])} to ${nats(t.gainCi[1])})` : ''}` : ''}.
            </p>
          )}
        </Panel>
      </div>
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
          <p class="sub">No LLM text and no free prose about the game: every sentence is filled from counts by a template, and every proportion carries its n/N and a 95 % Wilson interval (medians and time gaps are not proportions).</p>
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
              <p class="m-p">Source: the GRID esports feeds and the Cloud9 ability supplements of the Sky's The Limit 2026 hackathon starter repository (VALORANT: 857 series). A map is <b>usable</b> when it finished with a regular score (13 with a two-round margin, or overtime won by two), the reconstructed rounds equal the score sum and the winner matches the metadata. Sessions GRID flags as invalid (<code>session_valid = False</code>) are used when they pass these checks, carry <Tag kind="flagged" /> in the receipts and are never a backtest target.</p>
              <p class="m-p">Rollbacks in the feed are applied event by event; round time is seconds since the barriers drop (buy phase is negative); positions outside the map's bounds are dropped and stored rounded to 0.5 m. {idx.state === 'ready' ? `This build carries ${fmtInt(idx.data.teams.length)} teams.` : ''}</p>
              <p class="m-p">Not in the data, and what we do instead: landing points of utility (estimated, below), movement tracks (none: only event positions), plant sites (the site of the nearest A, B or C callout; "?" when the nearest callout of another site is less than {SITE_GAP_CM / 100} m farther away), buys (loadout value at the barrier drop).</p>
            </div>
          </div>
        </Section>

        <Section id="metrics" cap="2 · Definitions" title="Metrics, with their n and N">
          <p class="m-p">"Rounds on side s" = usable rounds of the team on side s under the active filters (roster era, buy, patch).</p>
          <dl class="m-defs">
            {TERMS.map(([term, text]) => (
              <div key={term}><dt>{term}</dt><dd>{text}</dd></div>
            ))}
          </dl>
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
              <p class="note">Ranked (headline, numbered setup, call, forecast): at least {RANK_MIN_N} rounds behind it (N) from at least {RANK_MIN_MAPS} maps, and the lower end of its 95 % Wilson interval is {lvl(RANK_MIN_LOWER)} or more.</p>
            </div>
            <div>
              <StatTile n={5} N={8} label="thin example" maps={1} />
              <p class="note">Thin: the pattern occurred in at least {SHOW_MIN_n} rounds (n), but the ranked rule fails. Shown hatched with "thin: k maps", never in a headline.</p>
            </div>
            <div>
              <StatTile n={2} N={14} label="hidden example" maps={3} />
              <p class="note">Hidden: the pattern occurred in fewer than {SHOW_MIN_n} rounds (n).</p>
            </div>
          </div>
          <p class="m-p">Intervals are 95 % Wilson score intervals: the standard interval for a proportion n/N, which stays inside 0–100 % and holds up for small N. A comparison of two round-win rates (M13 pairs, on Counters and in calls) whose intervals overlap carries the tag <Tag kind="lead" />. The retake and Operator calls always carry it. A league rate (M15) is called different only when the two intervals do not overlap.</p>
          <p class="m-p">Calls rank by the lower end of the 95 % Newcombe interval (the hybrid Wilson interval for a difference of two rates) of their two rates, in whichever direction it is larger and 0 when it does not exceed 0, times √N of the smaller sample. Calls marked "lead, not proof" come after the others; the top three are shown with both n/N.</p>
        </Section>

        <Section id="era" cap="4 · Who counts" title="Roster era">
          <p class="m-p">For a team and a reference time (the brief date, or the latest map in the data), the lineup is every active player of the team's latest map before it. A map counts as <b>in era</b> when at least {ERA_MIN_SHARED} of its active players are in that lineup (one substitute allowed). A map with 6–7 active players after a mid-map substitution is judged on all of them. Options: current five (≥ {ERA_MIN_SHARED} of 5, default), exact five (the same set of players), all maps. Every earlier map that passes counts, also one before a break; the era start shown is the earliest in-era map of the unbroken run back from the reference time. Excluded maps are counted and named on the Board.</p>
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

        <Section id="readability" cap="8 · Self-scout" title="Self-scout readability">
          <ReadabilitySection />
        </Section>

        <Section id="disclosure" cap="9 · Sources" title="Disclosure and licences">
          <Panel variant="inset"><p class="m-p m-disc">{DISCLOSURE}</p></Panel>
          <p class="m-p">Agent and ability names: official names via valorant-api.com (community data); ability kinds are ours. No Cloud9, JetBrains, GRID or Riot logos; team names appear as data. Player names are in-game nicknames from the starter's metadata only.</p>
          <p class="m-p">Fonts (SIL Open Font License 1.1): Barlow Semi Condensed (<a href="./fonts/OFL-BarlowSemiCondensed.txt">licence</a>), Inter (<a href="./fonts/OFL-Inter.txt">licence</a>), JetBrains Mono (<a href="./fonts/OFL-JetBrainsMono.txt">licence</a>). Code: MIT. No analytics and no requests to other sites at runtime.</p>
        </Section>
      </div>
    </section>
  );
}
