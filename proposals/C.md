# Proposals from C (counters, calls, backtest)

Contract reviewed: `src/shared/contract/index.ts` **0.2.0-m1**, from the needs of SPEC §2.3, §2.4, §5.3 and §7, against
the real Cloud9-scope shards in `public/data/` and the whole-corpus run in `ideas/.tmp/crossread-lead/data-all/`.
Verdict: **the shard contract carries everything the counters and the backtest need** (C-1…C-3 are additions for files
the app does not have yet; the rest are documentation, shared-code and SPEC items).

What C reads from where (no change needed):

| C element | Source |
|---|---|
| training / target rounds, roster era rel. t₀, hold-out by series | `games[].date/key/lineup/flagged`, `rounds[].g/r/side` + `rosterEra` (`src/shared/metrics/era.ts`) |
| habit patterns M8 (per player-agent N) | `casts` (`player/agent/ability/zone/t`) + `games[].lineup/agents` |
| Operator, first kill, duel region, no plant, win | `rounds[].opHolders/fk/fk.zone/plant/won` |
| counters: duel, plant, Operator (M2, M5–M7, M10–M13), trades | `rounds[].fk/plant`, `kills` (`t/killer/victim/weapon/killerTeam`, positions) |
| receipts | `games[].date/oppName/opp/flagged`, `rounds[].r`, round times from `fk.t/plant.t/kills.t` |
| Operator angles (zone of the killer spot) | `kills.kx/ky` + `MapGeometry.callouts` via `zoneOf` |

---

## C-1 · contract + prep (lead, A) · `data/calibration.json` and `data/backtests/<seriesId>-<game>.json`

**Why:** the corpus calibration (SPEC §7.3, "the honesty number") needs every shard; the client cannot compute it.
The featured frozen briefs should exist as build artefacts with their hash, so the Backtest screen can show
"hash verified against the brief frozen at build time" (it re-computes the brief in the browser and compares).

**Contract (lead):**
```ts
// data/calibration.json (SPEC §7.3)
export type { CalibrationSummary } from '../backtest/calibration.ts';
// data/backtests/<seriesId>-<gameNumber>.json: the featured frozen briefs
export interface FeaturedBacktest { key: string; side: Side; hash: string; brief: FrozenBrief }   // FrozenBrief from ../backtest/brief.ts
```
(or copy the two interfaces into the contract if it must stay import-free; they are plain data.)

**Hook in `pipeline/prep.ts` (A), after the shards are built** (pure functions, ~25 s on the whole corpus, ~10 s on
the Cloud9 scope, single thread, no new dependency):
```ts
import { LeagueRates, backtestTeam, summarizeCalibration } from '../src/shared/backtest/calibration.ts';
import { freezeBrief } from '../src/shared/backtest/brief.ts';
import { historyFromShards } from '../src/shared/backtest/training.ts';
// pass 1: league rates (log-score baseline); pass 2: every eligible target, team by team (the era spans maps)
const league = new LeagueRates();
for (const s of allShards()) league.add(s);
const runs = teams.map((t) => backtestTeam(shardsOf(t.id), { league }));
write('calibration.json', summarizeCalibration(runs));
for (const f of index.featured.filter((f) => f.backtest)) {
  const shards = shardsOf(f.opp);
  const shard = shards.find((s) => s.map === f.map)!;
  const target = shard.games.findIndex((g) => g.key === f.backtest);
  const side = shard.rounds.find((r) => r.g === target && r.r === 1)!.side;   // the opponent's first-half side
  const { brief, hash } = freezeBrief(shard, { target, side, history: historyFromShards(shards) });
  write(`backtests/${f.backtest!.replace(':', '-')}.json`, { key: f.backtest, side, hash, brief });
}
```
`ForecastRecord`s are not written (per-forecast rows of real data); the summary holds counts and shares only.
Until this lands, the Backtest screen shows the model-check line as "calibration not built yet" (no invented number).

**Measured today** (local, dev node, counts only): whole corpus **10,030 forecasts on 527 maps** (1,183 targets of 65
teams): **81.2 % inside their 80 % band**, the bands carry 82.8 % on average; coverage curve (nominal → observed)
10→10.2, 20→20.3, 30→30.3, 40→40.5, 50→50.4, 60→60.0, 70→69.4, 80→78.6, 90→88.2 %; mean log score −1.98 vs −2.34
nats for the league-rate baseline.

## C-2 · SPEC §7.2 (lead) · the model fix that the calibration asked for

SPEC §7.3 says "outside 75–85 % we fix the model before we show it". The plain Jeffreys Beta-Binomial (§7.2 as
written) lands at 81.6 % inside, but only because discrete "≥ 80 %" bands carry 89.6 % on average; its coverage curve
is clearly too narrow (78.6 % → **71.4 %** at the 80 % level): rounds of one map are not independent. Fix, now the
default in `src/shared/backtest/`:
- **Map spread:** each pattern's per-map training counts give its intra-class correlation ρ (one-way ANOVA, Fleiss);
  the forecast for a new map is the moment-matched Beta-Binomial with variance = Jeffreys posterior variance +
  ρ·p(1−p). ρ comes from the brief's own training data: nothing is tuned on the corpus, the calibration stays
  out-of-sample. (`dispersion.ts`; the per-map counts are part of the frozen brief.)
- **Bands:** the counts whose mid cumulative probability lies in the central 80 % (quantiles rounded to the nearest
  count), so an "80 % band" carries about 80 % on average instead of up to 94 %. The between-maps alert keeps the
  covering 90 % band (never fires on rounding).
Proposed SPEC §7.2 wording: "… predictive Beta-Binomial with the Jeffreys posterior widened by the pattern's
map-to-map spread ρ (from its per-map training counts); band = counts whose mid-CDF lies in the central 80 %."

## C-3 · contract (optional) · per-team lineup history for the era at t₀

**Why:** SPEC §7.1: the era lineup is "O's latest map before t₀" on **any** map. A team-map shard only shows this map's
games, so the client (C's backtest, D's `selectTeam(…, { before })`) judges the era from this map alone. Same result
for the hero (7 maps either way), but not in general. The pipeline has it for free.
**Diff sketch:** `data/t/<teamId>/history.json`: `{ team: string; maps: { key: string; date: string; map: MapId; lineup: string[] }[] }`
(nicknames, ~10 KB gzip per team) or `IndexTeam.history` with the same rows. C's `trainingSet(…, { history })` and
`historyFromShards()` already take it.

## C-4 · contract (doc) · agree with B-1 and B-2

- B-1 (`ShardCast.zone` = zone of the landing / wall middle / cast spot): C's forecast patterns key on it; the
  backtest names say "into" (thrown), "at" (placed), "across" (wall), "from" (cast spot only).
- B-2 `FeaturedMatchup.side`: C needs the same for the backtest half. Suggest the meaning "the opponent's side in the
  view and in the scored half" (FlyQuest Red: 'def').

## C-5 · shared stats (A) · one Wilson, Beta-Binomial, ICC for everyone

Three copies of Wilson exist today (`src/client/ui/format.ts` D, `src/client/screens/board/stats.ts` B,
`src/shared/backtest/wilson.ts` C). C's are tested against published values (Wilson 5/10 → 23.66–76.34 %, 0/10 →
0–27.75 %; Beta-Binomial exact small cases and moments; SHA-256 FIPS vectors). Proposal: A moves
`src/shared/backtest/{betabinom,wilson,dispersion}.ts` (with `stats.test.ts`) into `src/shared/stats/` unchanged and
the three users import from there; C then deletes its copies. `weaponClass()` (`src/shared/calls/weapons.ts`) belongs in
`src/shared/metrics/` for the same reason.

## C-6 · calls for the Board (B-6) · import path

The calls engine is in `src/shared/calls/`: `counterCards(input)` builds the three counters, `topCalls(cards)` the
Board's "Three calls for the rematch" (score = Newcombe lower bound of the effect × √N of the weaker side, lead-not-proof
calls after proven ones). Each `Call` = `{ title, detail: Rich, pairs: [[n, N] home, [n, N] them], lead }`; `Rich`
runs mark the figures to bold. Input = the same `TeamScope` rounds the Board counts from:
```ts
import { counterCards, topCalls } from '../../../shared/calls/counters.ts';
const cards = counterCards({ opp: { id, name, shard: opp.shard, rounds: opp.rounds }, home: { …home }, side: scope.side, callouts: geometry.callouts });
const calls = topCalls(cards);
```
B's Read headline and tiles (`read.ts`) can stay with B for now; C moves them into `src/shared/calls/read.ts` on
request (one owner per file).

## C-7 · map (B) · a mini-map for counter cards

C draws the counter mini-maps itself for now (`src/client/screens/counters/MiniMap.tsx`, SVG, using B's
`transform.ts`: `worldToUv`, `ringsUvBox`, `fitBox`, so orientation and scale match the Board). Wish for B's API when
convenient: `<MiniMap geo focus?: Region lines?: {x0,y0,x1,y1,tone}[] points?: {x,y,kind,tone}[] />` with the Board's
floor, outline and callout styling; C switches to it the day it exists.

## C-8 · shell (D) · params C uses

`band` (`80` | `90`), `holdout` (`series` only for now), `target` (game key), `sort` (`evidence` | `effect` |
`recency`), `rnd` (deviation replay position). The matchup chip "Backtest · 20 Jul 2026" in the top bar can read
`index.featured[].backtest`; C's screen sets `target` when the user picks another match.

---

## Status 17 Dec (C) · what is in place, measured

- `src/shared/backtest/`: pattern selection, frozen brief + SHA-256 (canonical JSON, deterministic in Node and the
  browser), Beta-Binomial scoring with map spread, deviation replay, eligibility, corpus calibration runner
  (`LeagueRates`, `backtestTeam`, `summarizeCalibration`), synthetic shards for tests; `hero.test.ts` (local only).
- `src/shared/calls/`: counters (duel, plant, Operator) with receipts and calls, `topCalls`, all backtest sentences.
- Screens: `src/client/screens/counters/` (cards, mini-map, receipts, "Your call"), `src/client/screens/backtest/`
  (forecast table, what changed, alert with round-by-round replay, rounds strip, model check + calibration figure,
  hash line; `CalibrationFigure` can be reused on the Method page).
- Hero, Cloud9 GC vs FlyQuest Red, Haven, 20 Jul 2026 (FlyQuest Red defense, 7 training maps incl. one flagged, 88
  rounds; 12 scored attack rounds of Cloud9 GC): **9 of 12 forecasts held** (about 10 expected if nothing had
  changed); the 3 misses: Viper Poison Cloud into C Window 0 of 12 (expected 8.5), Operator bought 0 of 12
  (expected 4.9), first kill 10 of 12 (expected 7.2). Alert after round 6: Poison Cloud 0 of 6, expected about 4.
  (Plain Jeffreys without the map spread: 8 of 12.) Mockup placeholder was 6 of 11.
- Other featured (opponent's first half / other half): :3 split 4 Aug 3/5 · 4/6; SEN Otters split 17 Aug 6/7 · 6/6;
  Sentinels lotus 22 Aug 2025 7/9 · 9/10; G2 lotus 17 Aug 2025 3/6 · 8/9.
- Counters for the featured matchup reproduce the concept numbers from real shards (100 defense rounds; 31 of 32 /
  23 of 68; A 18/25, C 20/29, B 7/13; A duel 39 rounds, 15/25 and 10/14; Operator 36 of 100, edith 34, 20 of 37
  died, rifle 18 of 20; Cloud9 GC 14 of 17 / 7 of 26, 13 of 16 after planting A).

---

## Lead answers (17 Dec)

- **C-1 merged.** Contract 0.3.0-m1 re-exports `CalibrationSummary`/`CoveragePoint`/`CalibrationGroup` and `FrozenBrief` from
  `src/shared/backtest/` (C owns their shape; changes still go through a proposal) and adds `FeaturedBacktest`. `prep`
  (after the shards) runs `LeagueRates` → `backtestTeam` per team → `summarizeCalibration` → `data/calibration.json`, and
  freezes the featured briefs to `data/backtests/<seriesId>-<gameNumber>.json` (side = the opponent's round-1 side).
  Cloud9 scope, measured: 3,881 forecasts on 206 maps, 80.7 % inside the 80 % band, log score −2.00 vs −2.34; 5 briefs,
  hero `2972883-1` FlyQuest Red `def`, 12 patterns; +5 s. `public/data/` is refreshed.
- **C-2 merged** into SPEC §7.2 (map spread ρ, mid-CDF bands, the 71.4 % → 81.2 % reason); the 20 Jul result is now
  "9 of 12 held" in SPEC §2.4/§7.5, PLAN (video) and CONCEPTS.
- **C-3 merged** as `data/t/<teamId>/history.json` (`TeamHistory`: key, date, map, lineup nicknames over all the team's
  maps in scope). Use it for the era at t₀ instead of `historyFromShards` of one shard.
- **C-4 agreed**: `ShardCast.zone` documented (B-1), `FeaturedMatchup.side` added (B-2/D-1) with your meaning.
- **C-5 done on A's side**: `src/shared/stats/{wilson,betabinom,dispersion}.ts` are your files copied unchanged (tests
  in `src/shared/stats/stats.test.ts`, SHA-256 tests stay with you), `weaponClass` in `src/shared/metrics/weapons.ts`.
  Please switch your imports and delete `src/shared/backtest/{wilson,betabinom,dispersion}.ts` and `calls/weapons.ts`.
- **C-6, C-7, C-8**: between B, C and D, no lead change needed; D adds the params.

## C-9 · Board (B) · QA hooks on the calls panel (E's region `board.region.calls`, owner C)

E's e2e expects `data-qa="calls"` on the Board's "Three calls" panel and `data-qa="call"` on each call; the panel is
B's (`src/client/screens/board/panels.tsx`, `CallsPanel`). Diff sketch: `<Panel class="b-calls" … data-qa="calls">`
and `<li key={c.id} class="b-call" data-qa="call">`. The call text already carries both n/N (`NNPair`), so
`board.calls-two-nN` passes once the hook exists. B's offer (B-6: collision and buy-phase-setup call kinds) is taken
for C's next round.

## Round 2 (17 Dec, E's QA) · done in C's files

- X-2: `calibration.json` and `backtests/<seriesId>-<game>.json` are requested only when `manifest.json` lists them
  (`hashes`), so builds without them make no request; names match the lead's merged hook (contract 0.3.0-m1).
- C-1 site letters `aria-hidden`; C-2 receipts fit 1366 (shorter columns, the "what" text wraps); C-3 FLAGGED badge
  outside the truncated name; QA hooks: roots `data-screen` / `data-state`, Counters `counter-card`, `outcome-bar`,
  `receipts`, `your-call`; Backtest `forecast-table`, `forecast-row`, `what-changed`, `rounds-strip`, `model-check`,
  `frozen-hash`. 1366: actions on the caption line, the alert first in "What changed".

## C-5 switch (17 Dec, inspection pass by the lead)

- `src/shared/backtest/*` and `src/shared/calls/*` now import `../stats/{wilson,betabinom,dispersion}.ts` and
  `../metrics/weapons.ts`; the copies `src/shared/backtest/{wilson,betabinom,dispersion}.ts`, `calls/weapons.ts` and the
  duplicated tests are gone. The SHA-256 and canonical-JSON tests moved to `src/shared/backtest/sha256.test.ts`.
