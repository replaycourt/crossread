# CROSSREAD: product specification (phase 0)

Written 2026-12-14 by the phase-0 agent for the lead. Read with `DATA.md` (verified data facts), `JETBRAINS.md`
(tooling), `PLAN.md` (dates), and `../RULES.md`, `../COMPETITION.md`, `../CONCEPTS.md` §3 and the decision at its end.
Mockups: `../mockup/concept-1-board.png`, `concept-1-counters.png`, `concept-1-backtest.png`, `00-comparison.png`;
their HTML/CSS sources are in `<project>/.tmp/c9c-mock/` (`base.css`, `c1.css`, `c1-*.html`, `mapkit.js`).

**Entry:** Cloud9 x JetBrains "Sky's The Limit" 2026, **Category 1 (VAL/GC)**. Deadline **Tue 12 Jan 2027, 20:00 CET**
(we submit Mon 11 Jan). Goal: win the category. Stage 1 is pass/fail on JetBrains use; stage 2 scores Tech, Design,
Impact, Idea and Presentation at 20 % each.

**Pitch:** "CROSSREAD lays the opponent's defaults and Cloud9's own habits on one map and one clock, shows where the two
collide, and proves every call on real rounds."

**What must be true on submission day**
1. A hosted demo a judge opens with one click (no login, no data download), plus a local mode on all 857 series.
2. The category's mandatory element: a data-backed tactical insight for Cloud9, shown visually with n/N (not chat).
3. Every number shows its sample (n/N, maps, patches) and an interval; thin samples are visibly thin, never ranked.
4. A scored backtest on a real Cloud9 GC loss (FlyQuest Red, Haven, 20 Jul 2026) and a corpus-wide calibration figure.
5. Visible, real JetBrains use (WebStorm + Air + Junie) with committed evidence (`JETBRAINS.md`).
6. No GRID file, extract or derived per-round data in any repository (§8).

---

## 1. Users and the job

- **Primary:** Cloud9 GC's coach and analyst preparing a match (rematch prep or first meeting), and Cloud9's VALORANT
  staff for VCT opponents. Job: in 10 minutes, know the opponent's defaults on the map, where they meet our own habits,
  three calls for the team, and the rounds to show in the VOD session.
- **Secondary:** players (the printed brief), the judges (Cloud9 staff + JetBrains): they must understand the value in
  the first 20 seconds of the video and in the first screen of the demo.
- **Not a goal:** live in-match tooling, betting, player rating, chat. The "between maps" alert runs on a replayed
  historical feed in the demo and is sold as "after each map day, and between maps where a feed exists".

## 2. Screens

Global frame (all screens, from the mockups): top bar with the CROSSREAD mark, the matchup line
("● Cloud9 GC ATTACK × DEFENSE FlyQuest Red ●"), a map chip, a mode chip ("Rematch prep" or "Backtest · 20 Jul 2026")
and the tabs **Board · Counters · Backtest · Brief·PDF**; a one-line disclosure footer (§8.4). Hash routes carry the
whole state so any view is a shareable link:
`#/board?home=3429&opp=52324&map=haven&side=def&era=current&buy=all&patch=all&t=0-15`.
Keyboard: 1–4 switch tabs, ←/→ move the round-clock window, Space plays it, Esc closes drawers (in the round replay,
§2.8, Space plays and ←/→ step from event to event).

### 2.1 Matchup picker (drawer from the matchup line)

- Home team: Cloud9 GC (default) or Cloud9 (VCT 2025); in local mode any team.
- Opponent list grouped by circuit (Game Changers NA, other GC regions, VCT Americas, Masters), sorted by "faced Cloud9
  most recently", each row with a data-depth badge: maps in the current era on each map ("haven 7 · split 9 · …"),
  hatched when < 3 maps. Search by name; team ids disambiguate equal names.
- Side toggle ("They defend / We attack" or the reverse), map chips with era map counts.

### 2.2 Board (mockup `concept-1-board.png`)

**Short view (default since 24 Dec, `ShortPanel.tsx`):** the Board opens with one sentence (The Read's headline), one named
place on the map (the collision, else their first setup) and one call; the other setups keep their numbers, hover and
click work as below. "Show all the evidence" (`view=full`) opens everything described in this section; links with own
layers, one player or "Scout yourself" open it directly. **Filters in the full view:** a player of the Roster era card
(`player=`, map and round clock only) and "since patch" in the Evidence card (`patch=12.08-`, both teams, every number).

- **Left column, Scope:** opponent, map, sides; **Roster era** card (current five with agent on this map, era start
  date, the sentence "The 2025 lineup (3 of 5 different) is kept out of every number: 5 Haven maps excluded", with a
  switch current / ≥ 4 of 5 / all); **Evidence** card (their rounds on this side, maps · opponents, patch range; our
  rounds, maps, patches); **Layers** toggles (their utility with estimated landing, our first contact, our plants, their
  Operator angles); **Rounds** filter chips (All buys / Full buy / Eco·force / Pistol) with round counts; **Landing model**
  card (tag ESTIMATED, the measured errors, "map-targeted abilities never get a fake point", link to the model card).
- **Centre, the map** (§6): data-drawn outline, callout names, 10 m scale bar, their numbered setups (1–6) with
  per-player colours, halos for estimated landings, our first-contact dots (blue), plant markers, Operator hold spots
  with kill lines (layer), one "Collision" callout box where both teams' events meet. Hover = tooltip with
  "melya · Toxic Screen · 68/100 rounds · buy phase · wall line"; click = pin + receipts drawer (rounds behind the dot).
- **Below the map, Round clock:** histogram of their casts (or the selected layer) in 5 s bins from buy phase to 1:40+,
  a draggable window (default buy phase–0:15) that filters the map, a play button that sweeps the window (4× speed).
- **Right column:** **The Read** (one headline sentence generated from the strongest finding, 3 KPI tiles each with
  n/N and a 95 % interval, one line about the last meeting with Cloud9); **Collision clock** (per site: our first
  contacts ● vs their opening kills ✕ on a 0:00–1:40 axis, with counts and medians per row); **Three calls for the
  rematch** (from §5.3, each with its two n/N numbers top right).
- **Scout yourself** (a switch next to the map title, screen param `self=1`; added 18 Dec): the roles swap without
  changing the matchup. The numbered setups, The Read, the round clock and the rail's roster and rounds become the
  home team's own ("Your default × their first contact"); the dots are the opponent's first contacts (orange; blue stays
  Cloud9's, so the home team's first player takes blue instead of the first player colour). Every setup keeps its league
  rate (M15) and gets its record over the home team's own frozen briefs (M16, §7.6: "called 2/3" with one line per map
  in the tooltip and the receipts; matched as in the featured track record: same player, agent and ability, a quarter
  of the setup's casts in the forecast's zone and phase). The Read gets a **readability tile**: "k/K of your patterns
  called on your last M <map side> maps", the cluster-bootstrap interval, the band mass, the league gain and the
  team-wide number; thin per §5.1. In place of the three calls: **Three habits a scout would call** (the brief an
  opponent would freeze from these maps today, most forecastable first, each with its training n/N and its record n/N),
  linking to Counters.
- **Receipts drawer:** every row's ▶ time opens the round replay (§2.8) at that moment.

### 2.3 Counters (mockup `concept-1-counters.png`)

- Header: "How their <map> <side> has lost, and the rounds that prove it" + sort (evidence / effect / recency) +
  "Export to brief".
- Three to five **counter cards**, each: title (a counter in plain words), one-line evidence, a mini-map of the
  relevant events, 2–3 outcome bars with Wilson intervals and n/N, a **receipts table** (date, opponent, round,
  what happened, result, round time "▶ 0:28"), and a **"Your call · Cloud9 GC"** box that joins the counter with Cloud9's
  own numbers. A card whose two compared intervals overlap is labelled "lead, not proof".
- Receipts list every supporting round (scroll), the first five shown; Cloud9's own rounds against this opponent are
  marked. The ▶ time of every receipt opens the round replay (§2.8).
- **Break your own habit** (added 18 Dec): one card for the home team's most forecastable habit on this map and side
  (§7.6: the habit of the brief an opponent would freeze today whose forecasts held on the most of the team's earlier
  maps; ties: fewer misses, then the brief's own order), with its n/N, its record (✓/▲/▼ per map), a mini-map of its
  casts and the receipts of the rounds in scope where it repeated (▶ opens the replay). From 1,800 px wide it is a fourth
  card next to the counters; below, a strip under them, folded to one line until opened (screen param `own=1`). No
  habit that passes the ranked rule on 2 maps: the card says so.

### 2.4 Backtest (mockup `concept-1-backtest.png`)

- Header sentence generated from the score ("Would it have called 20 July? 9 of 12 forecasts held, and the 3 that
  broke were the read."), source line (training maps and rounds, target map and half).
- **Forecast table:** pattern, "before" n/N, an 80 % band on a 0–N axis with the expected value and the actual count,
  status ✓ held / ▲ more / ▼ less; footer "k of K inside the band · about 0.8K expected if nothing had changed".
- **What changed against Cloud9 GC:** the patterns outside their bands, biggest surprise first.
- **Between-maps alert** card (§7.4) replayed at the round where it would have fired.
- **The rounds strip:** each target round as a card (round, result, first kill by whom and where, plant, flags
  "dart 0:01", "their pick", "your pick"); its ▶ opens the round replay (§2.8) at the first kill.
- **Model check** line: "Across N forecasts on M maps in the data, x % landed inside their 80 % band" (§7.3).
- Controls: band 80 % / 90 %, hold-out by series, choose target match (list of eligible matches with depth).

### 2.5 Brief · PDF

- A 2-page print layout (A4 and US Letter via `@page`), same data as the screens: page 1 = The Read, the map with their
  defaults and our first contact, collision clock, three calls; page 2 = top three counters with five receipts each,
  backtest summary (when a past meeting exists), evidence and disclosure footer.
- Preview in the app; "Download PDF" opens the print route (`#/brief?…&print=1`) and the browser's print dialog.
  Featured briefs (FlyQuest Red haven, :3 split, SEN Otters split, and two VCT matchups) are also pre-rendered to PDF
  at build time (headless Chromium/Edge, `tools/pdf.mjs`) and linked as files.

### 2.6 Method (linked from the footer and from every "?")

Definitions of every metric (§5) with n/N, the landing model card (§6.3), the backtest method and the calibration
figure (§7), data sources and licences (§8.4). Judges with a data background read this page; it must be exact.

### 2.7 States

Loading skeletons in the final layout; thin data = hatched fill + "thin: 2 maps" tag + not ranked; no data = an
explanation ("The Spiders have no earlier maps in the data") with the nearest useful alternative; missing shard in
the hosted demo = "this team is outside the hosted scope; run locally" with the two commands.

### 2.8 Round replay (added 18 Dec, level 1 of proposals/P2)

- Opened from any receipt's ▶ (Board receipts drawer, Counters receipts and the own-habit card, Backtest rounds strip):
  a wide right drawer over the current screen, deep-linkable (`replay=<team>.<map>.<seriesId>.<gameNumber>.<round>`
  and `at=<s>` in the hash of any screen; the position is written when the replay rests).
- **Events only, no movement:** GRID has no movement track (DATA §4), so players are never drawn between events and the
  panel says "Events only · positions between events are not shown". On the same true-to-scale map renderer: casts
  appear at their time with the Board's glyphs (cast spot → estimated landing with its P80 halo, dashed when borrowed
  or 1 Hz; wall lines; placed points; a ring at the cast spot for map-targeted, self and travelling abilities, never a
  fake point), kills as killer → victim lines with ✕ at the victim (the first kill larger), each team's first contact
  ●, the plant ◆; new events are ringed and fade into the picture over a few seconds. Hover = the event's player,
  ability or weapon, time, zone and method; click = jump to it.
- Data: the round from the receipt's team shard (its casts and first contact, the plant, every kill) plus, when the
  build lists the other team on that map, the other team's shard (its casts and first contact); otherwise the panel
  says that team's utility is not in the build. Positions as published (0.5 m); no new data.
- Panel: the map's round strip (one cell per round in the winner's colour, the score after the round, "won by … ·
  elimination / spike detonated / defused / time ran out", flagged and 1 Hz tags; cells and ‹ › switch rounds), the
  clock and players alive (5 minus the deaths so far), the kill feed (kills, contacts, plant; the latest highlighted,
  click to jump), and the transport: play / pause, the time, a track with every event as a tick (casts above or below
  by team, ✕, ●, ◆; the buy phase compressed to at most a fifth), speed 1× / 2× / 4×. Keys: Space, ←/→ previous /
  next event, Home / End, Esc closes. Colours: blue = Cloud9 (the matchup's home team), orange = the other team of the
  round; a round between two other teams shows the receipt's team orange and the other neutral.
- Code: `src/client/replay/` (pure model and route param with tests, the drawer as its own chunk).

## 3. Game Changers handling and the roster-era filter

- **GC is first-class.** The default home team is Cloud9 GC; the default opponent list is Game Changers NA 2025–26.
  The circuits are labelled as such everywhere (no "VCT" assumptions such as team tags or VCT-only maps).
- Sample sizes in GC are small (FlyQuest Red: 63 maps in two years, 29 with the current five); thresholds (§5.1)
  are tuned for that and every view shows maps and opponents behind its numbers.
- GC series have 5 Hz supplements (precise casts); VCT Americas 2025 is 1 Hz (DATA §5; the rate is measured per
  series). Landing halos come from the calibration of the matching rate, or the 5 Hz one where the 1 Hz calibration
  is missing (§6.2). The Board draws every 1 Hz estimate dashed, also where its own 1 Hz calibration exists
  (`src/client/screens/board/model.ts`, `dashed`).
- **Roster era.** For team T and a reference time t_ref (the brief date, or "now" = the latest map in the data):
  the lineup L = all active players of T's latest map before t_ref. A map of T before t_ref is **in era** when at
  least 4 of its active players are in L (handles one substitute). A map with 6–7 active players after a mid-map
  substitution (65 maps) is judged on all of them, and so is L when the latest map had one. UI options:
  "current five (≥ 4 of 5)" (default), "exact five" (the same set of players), "all maps". Every map before t_ref
  that passes counts, also one before a break in the run; era start (shown) = the earliest in-era map in the unbroken
  run back from t_ref. Excluded maps are counted and named in the Roster era card.
- Player names are in-game nicknames from `meta/` only; no real names, no other profiling (licence §3(e)).

## 4. Data model

### 4.1 Pipeline (Node 24, `pipeline/`, run by `npm run prep -- --data <STL_DATA_DIR> [--scope cloud9|all]`)

Stages as in DATA §13. Key rules:
- **Usable map:** `finished`, final score 13 with a 2-round margin or overtime won by 2, rounds reconstructed from the
  feed = score sum, winner = meta winner. Sessions flagged `session_valid = False` are used when they pass these checks
  and carry a "flagged by GRID" badge in receipts; they are never a backtest *target*.
- **Rollbacks** (DATA §2): buffer per round attempt; `game-!started-round` drops the attempt; other `!` events remove
  the event named by their `revertedEventId` (fallback without it: the latest earlier event with the same base type,
  actor id and target id); `series-!started-game` drops the game id. Attempts that never get a `team-won-round`
  (restarts GRID left without `!` events) are dropped and the rounds renumbered 1..N (M0 run, `docs/qa/pipeline-m0.md`).
- **Round time** t = seconds since `round-ended-freezetime`; buy-phase events get t < 0 (t = −(seconds before the
  barrier drop)).
- **Positions** outside `map.bounds` are dropped. Positions written to shards are rounded to 0.5 m.
- **Sides** from the freeze-end full state; **agents** from `character.name`.
- Worker pool `min(4, cores/4)`; line pre-filter: only parse full states of `series-started-game`,
  `round-ended-freezetime`, `player-completed-plantBomb`, `game-ended-round`; every other line is parsed only when its
  type (found by a substring test on `"type":"`) is needed.
- Output to `public/data/` (git-ignored), with `manifest.json` (scope, starter-repo commit SHA, build time, counts,
  content hashes). Run time targets in §11.

### 4.2 Shards (the client contract, `src/shared/contract/`, owned by the lead)

```ts
interface Index {                       // data/index.json
  builtAt: string; starterSha: string; scope: 'cloud9' | 'all';
  teams: { id: string; name: string; circuit: string; lineup: PlayerRef[]; eraStart: string;
           maps: Record<MapId, { all: number; era: number; rounds: number }> }[];
  featured: { home: string; opp: string; map: MapId; backtest?: string }[];
}
interface MapGeometry {                 // data/maps/<map>.json
  map: MapId; bounds: Box; transform: { xMul: number; xAdd: number; yAdd: number };
  outline: number[][][];                // polygons in world cm (outer rings + holes), simplified to 0.3 m
  callouts: { name: string; region: 'A' | 'B' | 'C' | 'Mid' | 'Atk' | 'Def'; x: number; y: number }[];
  sites: { site: 'A' | 'B' | 'C'; x: number; y: number }[];
}
interface TeamMapShard {                // data/t/<teamId>/<map>.json, columnar where it pays off
  team: string; map: MapId;
  games: { key: string; date: string; opp: string; oppName: string; patch: string; lineup: string[];
           result: [number, number]; startSide: Side; flagged: boolean; supplementHz: 1 | 5 }[];
  rounds: { g: number; r: number; side: Side; won: boolean; winType: WinType; buy: BuyType; oppBuy: BuyType;
            fk?: { t: number; by: 'us' | 'them'; killer: string; victim: string; weapon: string; kx: number; ky: number; vx: number; vy: number; zone: Zone };
            contact?: { t: number; x: number; y: number; zone: Zone };      // this team's first enemy contact
            plant?: { t: number; site: Site | '?'; x: number; y: number; by: string };
            opHolders: string[];                                           // Operator in inventory at barrier drop
          }[];
  casts: Columns<{ round: number; t: number; player: string; agent: string; ability: string; slot: Slot;
                   cx: number; cy: number; cz: number; heading: number; pitch: number;
                   lx?: number; ly?: number; r50?: number; r80?: number; method: LandingMethod; zone: Zone }>;
  kills: Columns<{ round: number; t: number; killer: string; victim: string; weapon: string; kx: number; ky: number; vx: number; vy: number; killerTeam: 'us' | 'them' }>;
}
```
`key` = `<seriesId>:<gameNumber>` (series ids are public in the index CSV); GRID event ids, envelope ids and full
states never appear in a shard. Budget: ≤ 400 KB gzip per team-map shard.
**Authoritative contract: `src/shared/contract/index.ts`, version 0.2.0-m1 (14 Dec).** Added at M1: `games[].agents`;
optional aim fields for casts without supplement (`cz`, `heading`, `pitch`) and kills/first kills without positions;
`MapGeometry.outlineSeries`; `data/model-card.json` (`ModelCard`) and `data/baselines/<map>.json` (`Baselines`).
Structural check: `validateShard` in `src/shared/contract/validate.ts`.
**0.3.2-m1 (18 Dec), optional, backwards compatible:** `data/readability.json` (`ReadabilityIndex`: every team's
in-era readability summary, the corpus stability check and the calibration by training size, ≈ 3 KB gzip) and
`data/t/<teamId>/readability.json` (`TeamReadability`: per map and side the summary, the in-era self-scout targets with
their scored forecasts, the patterns they used and the brief an opponent would freeze today; ≤ 25 KB gzip on the Cloud9
scope). Shapes in `src/shared/backtest/readability.ts`, re-exported by the contract; no shard changed. The app requests
them only when `manifest.json` lists them.

### 4.3 Derived fields

- **Zone:** nearest callout of the map (valorant-api) → its super-region (A, B, C, Mid, Attacker side, Defender side)
  and its region name ("A Long"). The collision clock and M4 group by the super-regions A, B, C and Mid. Site of a
  plant = the site (A/B/C) of the nearest callout in an A, B or C super-region; when the nearest callout of another
  site is less than 5 m farther away → `?` (2 % of plants, DATA §7; `SITE_GAP_CM` in `src/shared/metrics/zones.ts`).
- **Buy type** (team, round) from the sum of the five players' `loadoutValue` at barrier drop: pistol = first round
  of each half; eco < 5,000; force/half 5,000–19,999; full ≥ 20,000. Thresholds are constants in
  `src/shared/metrics/buy.ts`; phase 1 checks the distribution and may move them (documented on Method).
- **Weapon class** (`src/shared/metrics/weapons.ts`): rifle (vandal, phantom, bulldog, guardian), sniper (operator,
  outlaw, marshal), SMG (stinger, spectre), shotgun (bucky, judge), heavy (odin, ares), sidearm (classic, shorty,
  frenzy, ghost, sheriff, bandit), melee (melee, knife); any other kill weapon id is an ability.
- **First contact** (team X, round): the earliest `player-damaged-player` or `player-killed-player` with t ≥ 0 between
  the two teams where a player of X is actor or target; position and zone = that X player's position. Opening kill =
  first kill = the round's first kill.

## 5. Metrics (exact definitions, all with n/N)

All proportions show **n/N** and a **95 % Wilson interval** (medians and time gaps are not proportions); counts of
maps, opponents and patches behind each number are one hover away. n = rounds (or events) with the pattern, N = rounds
(or events) it could have happened in; in §7 the letters differ (k of n training rounds, N target rounds). "Rounds on
side s" = usable rounds of the team on side s under the active filters (era, buy, patch).

| Id | Metric | n | N | Shown on |
|---|---|---|---|---|
| M1 | Opening-kill rate | rounds where the team made the round's first kill | rounds on side | Read tiles, Backtest |
| M2 | Opening-kill zone | first kills by the team whose victim stood in zone z | first kills by the team | Collision clock (✕), Counters |
| M3 | First-contact zone and time | rounds whose first contact of the team is in zone z (median t per zone) | rounds on side with a contact | Collision clock (●), Board layer |
| M4 | Collision | region R (A, B, C or Mid) where M3 share (us) ≥ 30 % and M2 share (them) ≥ 30 %; gap = their median opening-kill t − our median contact t | — | Board callout, The Read |
| M5 | Plant rate by site | attack rounds with a plant on site S | attack rounds | Board layer, Counters |
| M6 | Post-plant win (by site) | rounds won by the attackers after a plant on S | plants on S | Counters, calls |
| M7 | No-plant defence | defence rounds won with no plant | defence rounds without a plant | Read tiles |
| M8 | Utility habit | rounds in which player p cast ability a with zone z (landing zone if estimated, else cast zone) in phase φ | rounds p played on that side with that agent | Board setups, Backtest |
| M9 | Setup | rounds with a cast in a cluster of p's casts of a (DBSCAN on landing or cast points: 3 m for placed, 6 m for thrown, ≥ 3 rounds) | as M8 | Board numbered markers |
| M10 | Operator presence | rounds where any (or a given) player of the team had `operator` at barrier drop | rounds on side | Read, Counters, Backtest |
| M11 | Operator opening kills | first kills with weapon `operator` | rounds with an Operator holder | Counters |
| M12 | Answer to the Operator | Operator holders (at barrier drop) killed by weapon class c | Operator holders killed | Counters ("a rifle did it: 18 of 20") |
| M17 | Operator profile (`src/shared/metrics/operator.ts`) | rounds in which the main holder's first duel (first Operator kill or own death) falls in 0–20 s, 20–40 s or later; on defence split into forward (≥ 5 m nearer to the attackers' spawn than the nearest site, straight line) and site or behind; not split on Fracture | the main holder's Operator rounds; per buy type: the team's rounds with that buy | Counters, Operator card |
| M13 | Conditional round win | rounds won by the team given a condition (e.g. "won the A duel", "planted A") | rounds meeting the condition | Counters bars, calls |
| M14 | Distinctiveness | lift of a habit over the league rate on the same map, side, circuit and patch window: z = (p − p₀)/√(p₀(1−p₀)/N), p = the team's rate, p₀ = the league rate, N = the team's rounds | — | not computed in this build (no code computes z): setups rank by level, then Wilson lower bound, then n (`src/client/screens/board/model.ts`); the league rate is shown as M15 |
| M15 | League rate | the same count as M1, M5–M8 or M10 for the OTHER teams on the same map and side, in the circuit and patch major of the scouted maps (league baselines minus the team's own rounds); setups compared on the M8 key most of their casts share; added in contract 0.3.1 (optional `ShardGame.circuit`, `BaselineSide.planted/plantWins/agents/teams`) | the other teams' rounds (M8: rounds they played that agent) | Read tiles, setup chips, Counters, Brief ("league x %", both n/N in the tooltip; "clearly different" only when the two 95 % intervals do not overlap; "no league rate" under 2 other teams or 30 rounds) |
| M16 | Readability (self-scout, §7.6) | forecasts of the team's own frozen briefs whose count landed inside the 80 % band ("called"), over its maps in the current roster era that had a brief (≥ 10 earlier rounds on the side from ≥ 2 maps) | scored forecasts of those briefs (K); the target maps behind them (M) | Board "Scout yourself" (readability tile, setup records, three habits), Counters "Break your own habit", Method §8; added in contract 0.3.2 |

Phases φ: buy phase (t < 0), 0–15 s, 15–30 s, 30–60 s, 60 s+; "post-plant" is a flag on any t after the plant.

### 5.1 Display thresholds

- **Ranked** (headline, numbered setup, call, forecast): N ≥ 10 rounds from ≥ 2 maps and Wilson lower bound ≥ 20 %.
- **Shown but thin** (hatched, tag "thin", never in a headline): 3 ≤ n and the ranked rule fails.
- **Hidden:** n < 3. (n = rounds with the pattern, N = rounds behind it; constants `RANKED` in
  `src/shared/stats/wilson.ts`.)
- Comparisons of two round-win rates (M13 pairs: Counters cards and calls) whose intervals overlap carry "lead, not
  proof"; the retake and Operator calls always carry it (`src/shared/calls/counters.ts`). League rates (M15) are
  called different only when the intervals do not overlap.

### 5.2 Sentences

Every sentence on screen is filled from numbers by templates in `src/shared/calls/` (no LLM text anywhere, no free
prose about the game). Templates use the in-game ability and agent names (catalogue §6.1) and community callout names.

### 5.3 Calls (Board "Three calls", Counters "Your call")

A call joins an opponent pattern with Cloud9's own numbers on the same map and side. Call types (phase 1 freezes
the list): *avoid / take a duel in zone z at time t* (M2 × M3 × M13), *default toward the plant on S* (M5–M7 × our
post-plant M6; on defence: give up S early and retake it), *trade into the Operator* (M10–M12 × our trade rate),
*punish a buy-phase setup* (M8/M9 timing × our contact timing; not built: `counterCards` in
`src/shared/calls/counters.ts` makes the duel, plant and Operator calls only). Score (`callScore`) = the lower end
of the 95 % Newcombe (hybrid Wilson score) interval for the difference of the call's two rates, in whichever direction
it is larger, 0 when it does not exceed 0, × √N of the smaller sample. Calls marked "lead, not proof" rank after the
others; top three shown, each with both n/N.
Calls stay at the level "timing, trade, plant, where to fight"; no lineup instructions, no claims about intent.

## 6. Map renderer and the landing model

### 6.1 Ability catalogue (`src/shared/abilities/`)

Every ability id in the data (99 in the sample) gets: display name, agent, slot, **kind** ∈ {thrown, bolt, placed,
wall, map-targeted, self, travelling (drones, dart cameras)}, nominal length for walls, and a calibration source.
Names come from the official agent ability names (valorant-api.com agents endpoint, disclosed); kinds are ours, checked
against the official ability descriptions.

### 6.2 Landing estimate

- **thrown / bolt** (snake-bite, poison-cloud, nanoswarm, hot-hands, paint-shells, shock-bolt, recon-bolt, incendiary,
  frag-ment, …): point = cast position + heading × d(pitch), d = median along-heading distance in the 5° pitch bucket
  of the ability's calibration (fallback when the bucket has fewer than 5 pairs: the ability's overall median).
  Abilities with their own damage events are **calibrated**, per sampling rate, when they have ≥ 30 pairs from ≥ 5
  series and a held-out P50 below the "at the caster" baseline (`pipeline/calibration/landing.ts`); others **borrow**
  the calibration of the same trajectory class (recon-bolt ← shock-bolt) and draw a dashed halo with "borrowed, not
  validated". A thrown or bolt ability with no calibration to use gets no point (method none).
- **placed** (alarmbot, turret, trapwire, cyber-cage, …): short fixed distance along the aim (from the catalogue),
  small halo; **wall**: a line of nominal length along the heading from the cast point; **map-targeted** (sky-smoke,
  stars, orbital-strike, …): cast spot only, tag "aimed on the map, not estimated"; **self / travelling**: cast spot.
- Halo radius = the ability's hold-out **P80** error, the legend shows P50 and P80 (DATA §10: 10.7–13.5 m P80 for the
  five calibrated thrown abilities; nanoswarm 18.3 m). 1 Hz (VCT 2025) casts use the 1 Hz calibration of their source
  where it passes the rule above, else the source's 5 Hz one (method borrowed; `pipeline/calibration/estimator.ts`).
  The Board draws every 1 Hz cast's halo dashed, also with its own 1 Hz calibration (§3).
- Stretch (headline only if it wins): geometry-aware stop (the ray hits the outline raster), floor from supplement z.
  It replaces the simple model only if held-out P50 improves by ≥ 1 m.

### 6.3 Model card (Method page)

Per ability and sampling rate: cast–victim pairs, series, hold-out P50/P80, "at the caster" baseline, method
(calibrated / borrowed / not estimated) and, for borrowed entries, the calibration used (`borrowFrom`, e.g.
"shock-bolt (1 Hz)"). Hold-out = series-grouped folds (up to 10; no series in its own training set). The Method page
plots the calibrated entries with their pairs and series and lists the borrowed ones by source. Regenerated by every
`prep` run.

### 6.4 Rendering

- **World → screen:** world cm → valorant-api minimap uv (DATA §4) → fit to the panel with a uniform scale (true to
  scale; the 10 m bar = 1,000 units × scale). Orientation = the in-game minimap orientation.
- **Outline:** occupancy raster of all in-bounds positions of the map in the scope (0.5 m cells), dilate 1.5 m, close,
  marching squares, simplify 0.3 m; holes kept (boxes and walls appear). Built by the pipeline, stored as polygons.
  No game art, no minimap images.
- **Layers:** Canvas 2D (device-pixel-ratio aware) for fill, grid texture, density, dots and halos; an SVG overlay for
  labels, numbered markers, lines, the collision box and hit targets (crisp text, accessible titles).
- Interaction: hover tooltips within 16 ms; pan/zoom (wheel, pinch, double-click reset); the round-clock window
  filters layers without re-fetching.

## 7. Backtest method

### 7.1 The frozen brief

For a target map M (opponent O, map m, start time t₀, O's side s in the half being scored):
1. Training data = O's usable maps on m with start < t₀ (GRID-flagged sessions included), excluding M's series, in
   the roster era relative to t₀ (lineup = O's latest map before t₀ on any map; the lineup that actually played M is
   not used); of those maps, O's rounds on side s. Fewer than 10 such rounds or 2 maps (`enoughSample`) → no patterns.
   Target rounds = O's regulation rounds (1–24) on side s in M; overtime is never scored.
2. The brief generator (the same code that builds the Board) selects up to 12 **forecast patterns** from the training
   data only (`selectPatterns` in `src/shared/backtest/patterns.ts`, `MAX_PATTERNS` 12): up to 7 utility habits (M8
   keys that pass the ranked rule §5.1 and occurred on ≥ 2 maps; one per player-ability, highest Wilson lower bound
   first; `self` abilities never), always the four base rates – Operator at the barrier drop (M10), they take the
   first kill (M1), round ends without a plant (M7 or its attack mirror), they win the round – which need no minimum
   rate, plus up to 2 duel-region (collision) patterns (the round's first kill, by either team, has its victim in A, B,
   C or Mid; ranked rule) as long as the total stays ≤ 12 (with 7 habits only 1).
3. The brief is serialized (`frozen-brief.json`: generator version, team, map, side, target key and opponent,
   cut-off, era mode and lineup, training maps and round counts, dispersion mode, and the patterns with their training
   k/n, maps, per-map counts and ρ) and hashed (SHA-256) **before** the target rounds are read. The Backtest screen
   shows the hash and cut-off. The training filter is start < t₀; the cut-off written into the brief is t₀ − 1 s
   (`src/shared/backtest/training.ts`), so a map starting within the last second before t₀ would be trained on
   although it lies after the stated cut-off (none in the hosted-scope data, checked 17 Dec).

### 7.2 Scoring

- For pattern p with k of n training rounds: Jeffreys posterior Beta(k + ½, n − k + ½), **widened by the pattern's
  map-to-map spread** ρ (intra-class correlation of its per-map training counts, one-way ANOVA): the predictive
  distribution of the count in the N target rounds (the target rounds the pattern applies to; a habit whose player is
  not on that agent is void) is the moment-matched **Beta-Binomial** whose rate has mean p = (k + ½)/(n + 1) and
  variance = Jeffreys posterior variance + ρ·p(1−p). ρ comes from the brief's own training data (nothing tuned on the
  corpus): 0 with fewer than 2 training maps, and clamped to [0, 0.5]; the cap is a fixed safety bound
  (`icc(groups, maxRho = 0.5)` in `src/shared/stats/dispersion.ts`), not fitted. Band = the counts around the median
  whose mid cumulative probability lies in the central 80 % (option 90 %), so an "80 % band" carries about 80 % on
  average. Expected = N·(k + ½)/(n + 1). Why (C-2, 17 Dec): plain Jeffreys was too narrow on the corpus (71.4 % of
  forecasts inside the nominal 80 % level, rounds of one map are not independent); with the spread 81.2 % of 10,030
  forecasts on 527 maps land inside their 80 % band. The between-maps alert keeps the covering 90 % band.
- Status: inside the band = held; above = more; below = less. Summary "k of K held"; reference "about x expected if
  nothing had changed", x = the sum of the probabilities the K bands carry (`expectedHeld`, about 0.8K), with the note
  that rounds are not independent (one plan change moves several rows).
- "What changed" ranks the misses by predictive tail probability, smallest first. The tail side follows the expected
  value, not the miss direction: P(X ≥ x) when the count x ≥ the expected value, else P(X ≤ x) (`tailProbability` in
  `src/shared/stats/betabinom.ts`). The two differ only when the expected value lies outside the band.

### 7.3 Calibration over the corpus (the honesty number)

Run 7.1–7.2 for every eligible target: every usable map of every team that GRID did not flag, each side separately,
where the team has ≥ 40 training rounds on that side in era (`eligibleTargets`); every non-void forecast counts once.
Report: number of forecasts and maps, share inside the 80 % band (target 75–85 %), the share the model itself expects
(mean band mass), and the mean log score per forecast (ln of the probability given to the observed count) against a
league-baseline forecaster: the same patterns as Binomial(N, p₀), p₀ = (k + ½)/(n + 1) of the pattern on that map and
side (habits without the player: agent, ability, zone, phase over rounds that agent was played). The league rate is
static and corpus-wide (`LeagueRates` in `src/shared/backtest/calibration.ts`): all teams and all dates of the build,
including the target team and the target map, **not** cut at t₀. That favours the baseline, so the model's gain can
only be understated; the calibration share does not use it. The calibration figure plots **randomised** coverage per
level (a count on a band's edge counts as inside only with the probability that edge carries, so discrete bands
cannot flatter the model); its 80 % point (78.7 % on the Cloud9 scope) is therefore not the share of forecasts inside
their discrete 80 % band (80.7 %, 3,132 of 3,881; the bands carry 82.4 % on average). Both are shown with this reason on
the Backtest screen and the Method page. The share is shown whatever it is: the Method page says
whether it is inside 75–85 % (`withinTarget`) and, outside, that the bands are miscalibrated on that build. The model
was changed once for this (C-2, §7.2). Expected size: several hundred targets, a few thousand forecasts.

### 7.4 Between-maps (deviation) alert

During a target map, after each round r ≥ 6 of the half: for every pattern with at least 6 applicable rounds so far
(n: the rounds in which it can happen; for a habit, the rounds its player is on that agent, so n = r in a normal half),
compare the count in those n rounds with the covering 90 % band of the same widened predictive for n rounds (5 % to
95 % quantile); fire when outside and the tail probability on the side of the miss (P(X ≥ count) above the band,
P(X ≤ count) below) is < 5 % (`ALERT` in `src/shared/backtest/deviation.ts`). The demo replays 20 Jul round by round
(a slider on the Backtest screen); the alert fires where it would have ("after round 6: Viper Poison Cloud to C 0 of 6,
expected about 3"). Wording on screen: "after each map, and between maps where a feed is available".

### 7.5 Featured backtests

Cloud9 GC vs FlyQuest Red, Haven, 20 Jul 2026 (7 training maps incl. one flagged session, attack half 12 rounds) is
the hero. Also offered: :3 split 4 Aug 2026, SEN Otters split 17 Aug 2026, and VCT: Cloud9 vs Sentinels lotus 22 Aug
2025, vs G2 lotus 17 Aug 2025. Recomputed from the real shards (17 Dec): **9 of 12 forecasts held** on 20 Jul (the
concept phase's 6 of 11 was a placeholder); the 3 misses: Viper Poison Cloud into C Window 0 of 12 (expected 8.5),
Operator bought 0 of 12 (expected 4.9), first kill 10 of 12 (expected 7.2); alert after round 6. The screen copy is
generated from whatever the frozen brief scores.

### 7.6 Self-scout readability (M16, added 18 Dec, option 1 of proposals/P2)

- **Definition.** §7.1–7.2 with a team as the forecast team over its own maps: every map of the team that has a brief
  (≥ 10 training rounds on the side from ≥ 2 maps, the brief's own sample rule; §7.3 keeps ≥ 40), not GRID-flagged,
  regulation rounds; brief frozen from the earlier maps only, scored on the map. Counted: the targets whose map is in
  the team's current roster era (≥ 4 of the latest five). "An opponent with this tool would have called k of K of your
  patterns on your last M maps" (k = forecasts inside the 80 % band, K = scored forecasts, M = target maps); per map and
  side on the Board, team-wide on Method and in the tile's last line. Thin and hidden per §5.1 on (k, K, M).
- **Interval:** cluster bootstrap over the target maps (2,000 resamples, percentile 95 %), seeded per team, map and side,
  so every build writes the same numbers (`src/shared/stats/bootstrap.ts`).
- **League gain:** mean per forecast of ln P(actual) under the brief minus under the §7.3 league baseline (same static
  league rates), with the same bootstrap. The share called alone does not measure readability: a calibrated forecaster
  lands about 80 % inside its 80 % bands for every team, readable or not; the gain says how much better the team's own
  earlier maps predicted it than the league did.
- **Computed in prep** (`readabilityFiles` in `src/shared/backtest/readability.ts`, 11 s on the Cloud9 scope) into the
  0.3.2 files (§4.2): measured, the self-scout backtests of one team on one map take 50–240 ms in Node (Cloud9 on Lotus:
  17 targets), too slow for a < 100 ms view switch, and the league gain and the corpus check need every team's shards.
- **Corpus check (Method §8):** each team's §7.3 targets (≥ 40 training rounds) in date order, split at the middle map
  into an earlier and a later half of its season; Spearman ρ of the team scores between the halves across the teams
  with ≥ 2 maps in each half, 95 % interval by resampling teams. Cloud9 scope, 18 Dec: **18 teams; share called ρ = 0.07
  (95 % CI −0.48 to 0.57), league gain ρ = 0.04 (−0.47 to 0.49)**: neither ranking holds between halves, so a team's
  readability is reported as the record of its past maps, not as a fixed trait. Calibration by training size (all
  teams' self-scout forecasts): 10–19 rounds 77.1 % inside (bands carry 83.4 %, 1,120 forecasts), 20–39 rounds 79.2 %
  (82.5 %, 5,153), ≥ 40 rounds 80.7 % (82.4 %, 3,881): briefs from few rounds are a little too narrow.
- **Cloud9 GC (Cloud9 scope, 18 Dec):** 107 of 142 forecasts called on 8 maps (75.4 %, 95 % CI 66.9–83.7 %; the bands
  expected 82.9 %), league gain +0.88 nats a forecast (0.33 to 1.37). Cloud9 (VCT 2025): 316 of 414 on 26 maps (76.3 %,
  70.9–81.3 %), +0.27 nats (0.10 to 0.44). The featured briefs' hashes and the §7.3 calibration (share80 0.8070) are
  unchanged by this addition.

## 8. Public demo, repository and the GRID licence

### 8.1 What the rules allow (checked 14 Dec 2026)

- Licence (`LICENSE.md` of the starter, binding, it prevails for the data): §2 lets participants copy, transform and
  build on the data "solely to build, test, demonstrate, submit and have judged a Project"; §3(a) forbids making "the
  Data, or any part or derivative of it, available to any third party … This includes committing the Data to any
  public or shared repository"; "Data" includes "any dataset derived from them that still contains or allows
  reconstruction of any of that content"; §4(b) allows showing "results, statistics, charts and other outputs derived
  from the Data" to judges and organizers and in hackathon demos, with only small excerpts in the submission; §4(c)
  requires enabling any "no training / no retention" option of AI tools; §6 ends the licence with the hackathon
  (including judging).
- Organiser answers (Devpost forum; clarifications, not a licence change): F-45930 (Janet Fang, Devpost, after
  checking with Cloud9 and GRID): aggregate stats "do count as a derived dataset, but this is permitted use under
  section 4(b) … So your hosted demo works, and screenshots and the demo video … are fine too." F-45930 (Julien Cheng,
  Cloud9), asked about per-game LoL draft records of 20 featured series: "completely fine to show … If you want to show
  all 744 series, that's fine"; keep the demo online through judging; it need not be
  taken down afterwards while the project stays compliant and Cloud9 does not ask. F-46045 (Julien Cheng): "feel free
  to show data points in any form. As long as you're not committing our GRID files in your repo, or republishing GRID
  originals with your online demo, you'll be fine." F-45938: outside data is allowed if disclosed in the app or form.
- Starter README: "Your code, charts, screenshots and aggregate results are fine to commit"; extracts, caches and
  decompressed copies are not.

### 8.2 What we do

| Place | Contains | Never contains |
|---|---|---|
| **Public repo** (`replaycourt/crossread`, MIT, user approval) | code, pipeline, synthetic test fixtures, docs, screenshots, aggregate numbers in docs, `.idea`/`.junie` evidence | `.zst`, `.jsonl`, `meta/` copies, `public/data/`, any per-round or per-event record, golden-number files from real data |
| **Hosted demo** (GitHub Pages, deployed from an Actions artifact) | the app + derived shards for the Cloud9 scope: all teams of Game Changers NA 2025–26, VCT Americas 2025 and Masters Toronto (~320 series): per-round outcomes, first kills, plants, cast estimates (0.5 m), aggregates, outlines | raw envelopes, full states, supplement lines, GRID event ids, decompressed files |
| **Local mode** (judges and us) | everything, all 857 series, built from the judge's own clone of the starter repo | — |

- **No data in git, ever:** `.gitignore` (starter's list + `public/data/`, `.tmp/`, `*.zst`, `*.jsonl`), a pre-commit
  hook and a CI step `tools/check-no-data.mjs` that fail on data-like files or on JSON with GRID-shaped ids.
- **How the hosted demo is built without committing data:** a GitHub Actions workflow (`.github/workflows/pages.yml`)
  does a partial, sparse clone of the public starter repo at a pinned commit (`git clone --filter=blob:none --sparse`,
  then `git sparse-checkout set --no-cone` for `val/series.csv`, `meta/` and the scope's files), runs `npm run prep --
  --scope cloud9`, `npm run build`, uploads `dist/` with `actions/upload-pages-artifact` (retention 1 day) and deploys
  with `actions/deploy-pages`. The data therefore is loaded "from this repository", as the licence asks, and the only
  place derived data is published is the demo the organisers approved. CI logs print counts only, never records.
  Fallback if the Actions path fails: build on our machine and publish `dist/` through a host with direct upload and
  no commit (Cloudflare Pages or Netlify), which needs a user account decision.
- Keep the demo online at least until **Wed 3 Feb 2027, 15:00 PT** (end of judging). After that it may stay while
  compliant (F-45930); the user decides.
- **Judges load data themselves (local mode)**, README: clone the starter repo next to ours, `npm ci`,
  `npm run prep -- --data ../stl-hackathon-2026-grid-starter --scope all` (≈ 10 min, 4 threads), `npm run dev`.

### 8.3 Excerpts in the submission

The video and screenshots show receipts (dates, rounds, times, nicknames) for the featured matchup only; that is the
"small excerpt reasonably necessary" and was confirmed fine (F-45930, F-46045).

### 8.4 Disclosure (footer, Method page, README, Devpost text)

"Match data: GRID esports data from the Sky's The Limit 2026 hackathon starter (feeds © GRID eSports GmbH and Riot
Games; supplements © Cloud9), used under the hackathon data licence; aggregated. Map outlines drawn from recorded
positions (no game art). Callout names and map coordinates: valorant-api.com community data. VALORANT is a trademark of
Riot Games, Inc. Not endorsed by Riot Games." No Cloud9, JetBrains, GRID or Riot logos in the app or video (licence §7,
rules on trademarks); team names appear as data.

## 9. Tech stack

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript 7.0.2 (as Floodkeep), strict, `tsc --build` | one language for pipeline, shared metrics and UI |
| Runtime | Node 24 (built-in zstd; runs `.ts` directly by type stripping, as Floodkeep's tests do; `node --test`). Code is erasable-only TypeScript (`erasableSyntaxOnly`: no enums, namespaces or parameter properties) | no native deps, no Python, no transpile step for pipeline and tests |
| Build / dev | Vite 8.4, static output, hash routing | GitHub Pages without server |
| UI | Preact 10 + @preact/signals (≈ 5 KB) | components for four screens without a heavy framework |
| Map | Canvas 2D + SVG overlay, own code (`src/client/map/`) | true scale, 60 fps with thousands of points, crisp labels |
| Charts | own SVG components (bands, bars, clock, histogram) | look control; mockup parity |
| Stats | own `src/shared/stats/` (Wilson, Beta-Binomial, DBSCAN, quantiles) with tests | exact definitions |
| Pipeline | Node `worker_threads`, streaming `readline` over `zlib.createZstdDecompress()` | DATA §11 throughput |
| PDF | print CSS + `window.print()`; pre-rendered PDFs via headless Chromium (CI: Playwright Chromium; local: Edge over CDP) | no PDF library, vector output |
| Fonts | self-hosted OFL fonts: Barlow Semi Condensed (display, close to the mockups' Bahnschrift), Inter (text), JetBrains Mono (figures in tables) | Bahnschrift/Segoe exist only on Windows |
| Hosting | GitHub Pages via Actions (§8.2) | approved account "replaycourt" |
| IDE / agents | WebStorm 2026.3 + Air + Junie (see `JETBRAINS.md`) | mandatory and scored |

Dependencies are pinned exact versions; no analytics, no external requests at runtime except our own static files.

## 10. Test strategy

- **Unit (`node --test`, `--test-concurrency` ≤ 4, on `.ts` modules; `.tsx` components are covered by the UI runs):** Wilson and Beta-Binomial against published values; rollback
  replay on synthetic streams (round restart, isolated `!` kill, restarted map); round time and buy phase; era filter
  (4-of-5, substitutes, 6–7 active players); zone and plant-site inference with ambiguous cases; buy type; first
  contact; landing estimator per kind; DBSCAN; template sentences (snapshot of numbers → text).
- **Synthetic fixtures only in the repo:** `tests/fixtures/` holds hand-made series in the GRID schema (made-up teams,
  players, positions); generated by `tools/make-fixtures.ts`. CI runs everything against them.
- **Real-data checks (local only, skipped without `STL_DATA_DIR`):** rounds = score sum and winner = meta for all 2,047
  usable maps; agents = `meta/rosters.csv`; the hero numbers (Cloud9 GC haven 20 Jul: 22 rounds, 9–13, attack half
  3–9; FlyQuest Red first kill in 10 of 12 attack rounds of Cloud9 GC) re-computed and compared to the concept phase;
  calibration coverage inside 75–85 %. Results go to `docs/qa/` as counts only.
- **Contract tests:** every shard validates against `src/shared/contract/` (size budget, no forbidden keys such as
  `grid_event_id`, `envelope`, `seriesState`).
- **UI:** headless Edge via `tools/lib/browser.mjs` (copied from Floodkeep: one lock and one fixed profile per project folder): every screen at
  1920×1080, 1366×768 and 2560×1440 with fixture data and with the real local build; no console errors; screenshots to
  `<project>/.tmp/shots-crossread/` and reviewed against the mockups; axe-core run (no serious or critical issues);
  keyboard path through all tabs.
- **Leak guard:** `tools/check-no-data.mjs` in pre-commit and CI; also scans `dist/` of fixture builds.
- **WebStorm inspections:** zero errors before every hand-off (JETBRAINS.md §3).

## 11. Performance and look targets

| Target | Value |
|---|---|
| Hosted demo first view (featured matchup, cold cache, 50 Mbit/s) | interactive < 2.0 s; JS ≤ 180 KB gzip; first shard ≤ 400 KB gzip |
| Filter / tab change | < 100 ms to repaint; map hover < 16 ms |
| Map | 60 fps pan/zoom with 5,000 points and halos on a mid laptop (integrated GPU) |
| Round-clock playback | 60 fps, no layout shift |
| Pipeline | full corpus ≤ 20 min on the office PC (32 cores), Cloud9 scope ≤ 12 min on a GitHub runner |
| PDF | 2 pages, ≤ 1.5 MB, vector text |
| Look | the three mockups are the bar: same structure, palette (`base.css` tokens), type scale, density; reviewed side by side at 1920×1080; 1366×768 never clips (panels scroll); colour is never the only carrier (● vs ✕, labels); WCAG AA contrast for text |

## 12. Agent work split and file ownership (strict, as Floodkeep BUILD.md §6)

Product code lives in `hackathons/cloud9-jetbrains-2026/build/` (plain folder, no `git init`; a public repo is made
from it only at publication with user approval). Each agent edits **only** its files; anything else is a proposal in
`proposals/<agent>.md` (file, change, reason, diff sketch) that the lead merges or answers. Contracts (§4.2) change only
this way.

| Owner | Files |
|---|---|
| **Lead** | `package.json`, lockfile, `tsconfig*.json`, `vite.config.ts`, `.gitignore`, `.github/**`, `.idea/**`, `.run/**`, `.junie/**`, `src/shared/contract/**`, `README.md`, `LICENSE`, `SPEC.md`, `DATA.md`, `JETBRAINS.md`, `PLAN.md`, `docs/AI_WORKFLOW.md`, `docs/jetbrains/**` except inspections, `proposals/` merges |
| **A** pipeline and metrics | `pipeline/**`, `src/shared/metrics/**`, `src/shared/stats/**`, `src/shared/abilities/**`, `tools/prep.mjs`, `tools/make-fixtures.ts`, `tests/fixtures/**`, `http/**` (WebStorm HTTP checks of the shards) |
| **B** map and Board | `src/client/map/**`, `src/client/screens/board/**`, `src/client/replay/**` (round replay, §2.8), `src/client/styles/map.css` |
| **C** counters and backtest | `src/shared/backtest/**`, `src/shared/calls/**`, `src/client/screens/counters/**`, `src/client/screens/backtest/**` |
| **D** app shell, brief and PDF | `index.html`, `src/client/main.tsx`, `src/client/app/**` (router, store, top bar, picker, scope panel), `src/client/ui/**` (shared components), `src/client/styles/**` except `map.css`, `src/client/screens/brief/**`, `src/client/screens/method/**`, `public/fonts/**`, `tools/pdf.mjs` |
| **E** QA | `tools/qa/**`, `tools/lib/browser.mjs`, `tools/check-no-data.mjs`, `tests/e2e/**`, `docs/qa/**`, `docs/jetbrains/inspections/**`, `shots/**` |

Shared outputs: `public/data/` is written only by A's `prep`; `dist/` only by E (QA) and the lead (milestones); others
build to `<project>/.tmp/cr-dist-<agent>`. Dev servers: B 5181, C 5182, D 5183, E 5184 (`npm run dev -- --port 518x --strictPort --bypass-lock`;
Vite 8 refuses a second server in the same project without `--bypass-lock`), stopped before hand-off. Agents that would edit the same files run one after another.

**Working rules (every agent):** caps `"$CONTROL_CAP" --limit 4G --timeout <dur> -- <cmd>`, heavy runs (prep on the
full corpus, test suites, builds) with `--heavy` after checking load; temp files only in `<project>/.tmp/`; no Python;
headless Edge only through `tools/lib/browser.mjs` (fixed profile `<project>/.tmp/browser-profile-opengame`, lock
`<project>/.tmp/browser-opengame.lock`), never a visible window; GRID data only from `STL_DATA_DIR`
(`<project>/.tmp/stl-hackathon-2026-grid-starter`), never copied into `build/`; no sign-ins, no deploys, no posts; before
hand-off `npm run check`, `npm test` green, WebStorm problems 0 errors (when WebStorm is running), screenshots for
visual work at 1920×1080 and 1366×768.

### 12.1 Stage tasks (dates in PLAN.md)

- **A:** index + usable-map rule; streaming worker pool; rollback replay; round model; meta checks (2,047/2,047);
  geometry; ability catalogue; landing calibration (5 Hz and 1 Hz) + model card; baselines; shards; real-data checks.
- **B:** world→screen transform with tests; outline + callouts + scale bar; layers; setups and halos; tooltips,
  pins, receipts drawer; round clock with playback; collision box; Board layout at three sizes.
- **C:** pattern selection, frozen brief + hash, Beta-Binomial scoring, calibration runner (used by A's prep), deviation
  replay; calls engine and templates; Counters cards with receipts; Backtest screen.
- **D:** shell, routes, picker, scope panel, state store, shared components (chips, tiles, bars with intervals,
  tables, tooltips, hatching), fonts and tokens from the mockups; Brief preview, print CSS (A4/Letter), `pdf.mjs`;
  Method page.
- **E:** fixture-based e2e from day one, leak guard, screenshot review loop against the mockups, perf budget checks,
  accessibility, clean-clone install test (Windows and macOS node), inspection runs, bug list `docs/qa/bugs.md`.
