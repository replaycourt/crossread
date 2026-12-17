# CROSSREAD: verified data facts (phase 0)

Written 2026-12-14 by the phase-0 agent. Every number below was measured on 14 Dec 2026 by the node scripts in
`ideas/.tmp/crossread-p0/` (they stream the files read-only; outputs are derived numbers only). GRID data itself never
leaves `ideas/.tmp/`. Sources:

| Script | Reads | Output |
|---|---|---|
| `meta-inventory.mjs` | `val/series.csv`, `meta/*.csv`, the repo tree (`tree.json`, GitHub API) | corpus, team, opponent and roster-era counts → `out-meta.json` |
| `backtest-candidates.mjs` | `meta/games.csv`, `meta/rosters.csv` | prior data per Cloud9 / Cloud9 GC map → `out-backtest-candidates.json` |
| `verify-feeds.mjs` | the 16 sample series (feeds + supplements) in `.tmp/cloud9-data/raw/`; with `RAW_DIR=…/raw-vct` the Cloud9 VCT series 2819690 | event types, positions, clocks, rollbacks, supplement quality, coordinate check → `out-feeds.json`, `out-feeds-vct.json` |
| `rollback.mjs`, `plant-sites.mjs`, `landing-check.mjs`, `throughput.mjs` | the 16 sample series | rollback matching, plant-site inference, landing-error re-derivation, parse throughput |

The sample: the 9 Cloud9 GC series (all of Game Changers NA Split 2 2026) and FlyQuest Red's 7 series of 2026 that
contain a Haven map (2888832, 29345xx), 43 maps, 834 round starts. Plus one Cloud9 VCT series (2819690, VCT Americas
Stage 2 2025, Sentinels vs Cloud9) fetched today to check the low-rate supplement. Facts that only the sample can show
are marked "sample"; corpus-wide numbers come from the metadata.

---

## 1. Corpus (whole VALORANT part of the starter repo)

| Item | Value |
|---|---|
| Series | **857** (`val/series.csv`); 856 have an ability supplement (2855902 has none, GRID invalidated it) |
| Compressed size | feeds 852.5 MB (median 884 KB, max 2.96 MB per series); supplements 169.3 MB (median 180 KB); LoL is a further folder we never need |
| Uncompressed | the sample inflates **184×** (17 MB → 3.13 GB); 88 % of the bytes are full-state envelopes. Whole VALORANT corpus ≈ 157 GB (README: "about 160 GB") |
| Maps (`meta/games.csv` rows) | 2,081; **1,983** in sessions GRID marks valid; 98 in 39 series flagged `session_valid = False` (all `finished = True`; 78 of them end with a regular score) |
| Usable maps (finished, regular final score: 13 with a 2-round margin or overtime won by 2) | **2,047 maps, 41,893 rounds, 856 series** (1,969 valid + 78 from flagged sessions) |
| Maps by circuit (valid sessions) | Game Changers 1,661 maps / 33,803 rounds; VCT Americas 2025 265 / 5,557; Masters Toronto 57 / 1,235 |
| Map pool (valid maps) | haven 396, lotus 330, split 221, ascent 184, pearl 174, sunset 138, bind 127, icebox 115, fracture 92, corrode 78, breeze 73, abyss 52, **summit 3** (summit is new in patch 13.x; all 3 maps are Cloud9 GC's, the sample has 4 incl. one restarted) |
| Patches | 32 (10.00 … 13.05); GC NA Split 2 2026 runs on 12.11–13.05 |
| Teams / players / agents | 160 teams, 820 players (238 played for more than one team), 29 agents. Two different teams share the name "Shopify Rebellion Gold": always key on `team_id` |
| Roster rows | 5 active players per team-map in 4,097 cases, 6 in 62, 7 in 3 (mid-map substitutions); `participation_status` ∈ {active, inactive} |

## 2. Files and envelope format (verified on the sample)

- One zstd-compressed JSON Lines file per series (`events_{id}_grid.jsonl.zst`, magic `28 b5 2f fd`). **Node 24's built-in
  `zlib.createZstdDecompress()` reads them** (Node 24.22.3 on the dev node); no native module, no Python needed.
- Line = envelope `{id, correlationId, occurredAt, seriesId, sequenceNumber, events[]}`; event `{id, type, actor, action,
  target, seriesState, seriesStateDelta, includesFullState}`; `type = actor.type-action-target.type`.
- Full states (`includesFullState: true`) arrive at: `grid-started-feed`, `series-started-game`, `game-started-gameClock`,
  `game-started-round`, `round-started-freezetime`, `round-ended-freezetime`, **`player-completed-plantBomb`**,
  `game-ended-round`, timeouts, `series-ended-game`, `grid-ended-feed` (sample counts: 834 round starts, 832 freeze ends,
  569 plants). All other events carry partial states.
- Event types in the sample (16 series): `player-used-ability` 25,856 · `player-damaged-player` 25,711 ·
  `player-killed-player` 5,924 · `game-set-gameClock` 2,368 · `player-pickedUp-item` 1,687 · `player-dropped-item` 647 ·
  `player-completed-plantBomb` 569 · `…beginDefuseBomb` 416 · `…stopDefuseBomb` 416 · `…captureUltimateOrb` 281 ·
  `…reachDefuseBombCheckpoint` 180 · `…defuseBomb` 160 · `…explodeBomb` 64 · `player-selfdamaged-player` 73 ·
  `player-teamdamaged-player` 49 · `player-selfkilled-player` 43 · `player-selfrevived-player` 20 ·
  `player-revived-player` 6 · round, freeze, timeout, game and series lifecycle events. **There is no purchase event
  in VALORANT feeds**: buys are read from inventories in the freeze-end full state.
- **Rollbacks are common and must be applied.** The sample has 960 `!` events (e.g. 350 `player-!used-ability`, 332
  `player-!damaged-player`, 94 `player-!killed-player`, 14 `game-!started-round`, 2 `series-!started-game`). A `!` event
  has a **new id**; it undoes the latest earlier event with the same type (without `!`), actor id and target id: all 960
  matched that way (`rollback.mjs`), up to 1,832 envelopes later (median 604). Typical case: a technical restart rolls
  back a whole round (round 13 of 2934546 was undone 28 min later and replayed). Two restarted maps in the sample
  (2934546 "split+split…", 2972904 "…summit+split+summit+split") and one in the VCT file (2819690 "lotus+lotus+haven").
  **Correction (M0, whole corpus):** every `!` event also carries `revertedEventId`, the id of the event it undoes (last
  key of the event, after the full state); all 12,690 `!` events of the types the pipeline reads resolve by it. A
  restarted map is unwound event by event in reverse order, then `series-!started-game`. 50 round attempts in the corpus
  were restarted **without** any `!` event: they never get a `team-won-round` and the next attempt takes the next round
  number (details in `docs/qa/pipeline-m0.md`).
- `grid-invalidated-series` (3) and `grid-validated-series` (2) events, `player-left-series` (1) occur in the sample.

## 3. Round timeline and clock

| Moment | Event | Clock (`game.clock`, `ticksBackwards: true`) | Measured (sample) |
|---|---|---|---|
| Round start = buy phase starts | `game-started-round` (full state) then `round-started-freezetime` | set to 30 | — |
| **Barriers drop** | `round-ended-freezetime` (full state: sides, money, `loadoutValue`, inventory, armor, positions) | set to 100 | buy phase median **28.6 s** (p10 28.4; p90 88.5 because 67 tactical timeouts sit in freeze time) |
| Spike planted | `player-completed-plantBomb` (full state) | set to 45 | plant at median 48.0 s after barriers (p10 24.1, p90 85.8, max 101.7) |
| Round won | `team-won-round` (`winType`) then `game-ended-round` (full state) | — | round length median 70.9 s after barriers (p90 107.8, max 143.3) |

- **Round time** in CROSSREAD = seconds since `round-ended-freezetime` (the barrier drop); negative = buy phase.
  26 % of all ability casts in the sample (6,699 of 25,856) happen before the barriers drop.
- `winType` values: `opponentEliminated` 590, `bombDefused` 160, `bombExploded` 64, `timeExpired` 18 (sample, 832 rounds).
- First kill: the `firstKill: true` flag on the killer's round delta matches "first `player-killed-player` of the round"
  in all 831 rounds with kills (0 mismatches). Median first kill at 17.6 s (p10 5.4, p90 52.6).
- Sides: the freeze-end full state has each team's `side` (`attacker`/`defender`). Switch after round 12 in 39 of 43
  maps (the others: overtime switches after 24, 25, …; one artefact "after round 1" from a rolled-back round).
- `team1_side` in `meta/games.csv` is the side **at the end of the map** (from the final state; `attacker` 1,070 /
  `defender` 1,011 rows), not the starting side: Cloud9 GC started the 20 Jul Haven map on attack, meta says `defender`
  (corrected 17 Dec). Starting sides come from round 1 of the round model / shard (`ShardGame.startSide`).
- No `paused` states were seen; tactical timeouts are separate events and never fall inside live round time.

## 4. Positions and coordinate systems

- GRID positions are **2D `{x, y}` in centimetres** (no `z` on any of the 59,000+ positioned events in the sample).
- Where positions exist: actor position on every `player-used-ability` (25,856/25,856), `player-killed-player` and
  `player-damaged-player` (actor **and** target, 100 %), `player-completed-plantBomb` (569/569), pickups, drops, defuse
  events; and **all ten players** in every full state (round start, freeze end, plant, round end). There is **no movement
  track**: between events, nobody's position is known. The supplement adds 5 Hz frames only around each cast.
- Out-of-map positions exist in full states (x ≈ −50,600 on haven, lotus, summit: dead or spectating players). Filter
  every position against the game's `map.bounds`.
- **GRID x/y is the same world frame as valorant-api.com's map data.** With the community transform
  `u = y·xMultiplier + xScalarToAdd`, `v = x·yMultiplier + yScalarToAdd`, 99.8–100 % of in-bounds positions land in the
  unit square on all 11 maps of the sample, and the median distance to the nearest named callout is 4.6–11.8 m.
  All 13 maps of the corpus have a transform and callouts in `vapi_maps.json` (summit = "Plummet", uuid 756da597).

| Map | GRID `map.bounds` (cm, min → max) | vapi xMult / xAdd / yAdd | in unit square | median / p95 distance to nearest callout | callouts |
|---|---|---|---|---|---|
| haven | (−3700, −14100) → (7450, −1800) | 0.000075 / 1.09345 / 0.642728 | 100 % | 7.7 / 13.0 m | 21 |
| lotus | (300, −5500) → (11000, 6550) | 0.000072 / 0.454789 / 0.917752 | 99.9 % | 8.1 / 13.1 m | 28 |
| split | (−3450, −10050) → (8300, 950) | 0.000078 / 0.842188 / 0.697578 | 100 % | 6.1 / 12.8 m | 24 |
| summit | (300, −50) → (12700, 10250) | 0.000075 / 0.047401 / 0.978891 | 99.8 % | 7.4 / 37.8 m | 24 |
| pearl | (−500, −6100) → (11250, 6550) | 0.000078 / 0.480469 / 0.916016 | 100 % | 9.8 / 18.0 m | 26 |
| ascent | (−4850, −11100) → (7550, 2200) | 0.00007 / 0.813895 / 0.573242 | 100 % | 8.8 / 13.4 m | 22 |
| breeze | (−1650, −6200) → (11450, 7200) | 0.00007 / 0.465123 / 0.833078 | 100 % | 9.5 / 26.1 m | 23 |
| corrode | (−6000, −7100) → (6000, 6500) | 0.00007 / 0.526158 / 0.5 | 100 % | 4.6 / 17.0 m | 21 |
| fracture | (3000, −6850) → (13900, 4700) | 0.000078 / 0.556952 / 1.155886 | 100 % | 6.9 / 16.1 m | 22 |
| sunset | (−6000, −5800) → (6450, 6000) | 0.000078 / 0.5 / 0.515625 | 100 % | 11.8 / 28.8 m | 17 |
| abyss | (−6000, −6800) → (6000, 5800) | 0.000081 / 0.5 / 0.5 | 100 % | 5.6 / 14.5 m | 23 |
| bind, icebox | not in the sample (bounds unverified) | 0.000059 / 0.576941 / 0.967566; 0.000072 / 0.460214 / 0.304687 | — | — | 24; 25 |

(yMultiplier = −xMultiplier on every map.) The supplement uses the same x/y plus `z` (up, cm): z range −309 … 1,399 in
the sample, enough to tell floors apart. 1 unit = 1 cm makes a true-to-scale scale bar trivial.

## 5. Ability casts and the supplement

- GRID `player-used-ability`: actor (player, 2D position, side, money), target = ability (`id`, e.g. `toxic-screen`,
  `charges`). 99 distinct ability ids in the sample; the agent comes from `character.name` in full states (26 agents seen).
- Supplement line: `grid_event_id`, `in_grid`, `occurred_at`, `player_id`, `game_id`, `ability`, `slot`,
  `charges_consumed`, `frame_before`/`frame_after` (`offset_ms`, 3D `position`, unit `view`, `velocity`),
  `interpolated` (`weight`, `position`, `view`, `velocity`), `quality`.
- **Join: 25,843 of 25,856 feed casts (99.95 %) have a supplement line** (`grid_event_id = events[].id`); every
  `in_grid` supplement line matches a feed event. 1,951 extra lines are `in_grid: false` (casts GRID never reported,
  mostly between rounds / buy phase).
- Slots: `ABILITY_2` 13,301 · `ABILITY_1` 6,440 · `GRENADE` 6,208 · `PASSIVE` 1,180 · `ULTIMATE` 665. **`PASSIVE` is not
  in the README**; in the sample it is exactly Astra's `stars` (1,180).
- Quality, Game Changers (sample, 5 Hz): `ok` 27,694 · `gap_exceeded` 92 · `missing_after` 8 (99.6 % ok); median frame
  interval 200 ms in all 16 series.
- Quality, VCT Americas 2025 (series 2819690, 1 Hz): frame interval **1,000 ms**; `ok` 1,381 · `gap_exceeded` 132 ·
  `missing_after` 1 (91 % ok). The README says all 106 VCT Americas 2025 series are 1 Hz; Masters Toronto and GC are 5 Hz. **Measured per series (M1):** 94 VCT
  Americas 2025 series are 1 Hz and 12 are 5 Hz; every other series is 5 Hz; the pipeline uses the measured rate.
- **Aim vectors:** `view` is a unit vector (max |norm − 1| = 8·10⁻⁷). Pitch = asin(view.z): median −0.4°, p10 −10.6°,
  p90 +12.6°, max 87.6°. Heading = atan2(view.y, view.x) in the GRID frame.
- **Landing points are not in the data** (README and our check). See §10 for the measured estimate.

## 6. Kills and damage

- `player-killed-player`: killer and victim with 2D positions (5,924/5,924), side, team; weapon = key of
  `actor.stateDelta.round.weaponKills` (sample: phantom 1,884, vandal 1,674, sheriff 330, ghost 322, classic 243,
  **operator 243**, guardian 212, bandit 142, bulldog 128, outlaw 120, spectre 95, judge 57, marshal 52, odin 50,
  stinger 50, bucky 36, shorty 33, frenzy 23, ares 1, melee 1); assists in `killAssistsReceivedFromPlayer`;
  `firstKill` flag (see §3); victim `currentHealth`/`currentArmor` deltas. Ability kills appear under the ability id.
- `player-damaged-player`: `damageDealtSources[].source.name` (46 sources: weapons plus abilities such as nanoswarm
  2,711, snake-bite 2,167, hot-hands 2,115, blaze 537, overdrive 448, incendiary 169, razorvine 142, tour-de-force 125,
  shock-bolt 104, turret 101, paint-shells 92, hunter's-fury 66, frag-ment 29, "unknown" 97), `damageDealtTargets`
  (head 4,539, body 12,103, leg 920, general 8,149), amount, both positions (100 %). All `damageTypes` are
  `enemyDamage`; team and self damage are separate event types.
- Ability damage is the only ground truth for where thrown utility went (used in §10).

## 7. Plants, defuses, outcome

- `player-completed-plantBomb`: planter position (569/569), full state with all ten players. **No site field.** Site
  inference = nearest callout whose super-region is A/B/C: unambiguous (gap to the second-nearest site ≥ 5 m) in
  **558 of 569 plants (98 %)**, median gap 45 m (`plant-sites.mjs`). Sample split: haven A 65 / B 32 / C 62, lotus
  A 52 / B 16 / C 61, split A 52 / B 53, summit A 25 / B 23.
- Defuse lifecycle: `beginDefuseBomb`, `reachDefuseBombCheckpoint` (half defuse), `stopDefuseBomb`, `defuseBomb`.
  `explodeBomb` 64 = `winType bombExploded` 64.

## 8. Inventory and economy (freeze-end full state, 8,366 player-rounds in the sample)

- Items: weapons by id, `lightshield` 1,548, `heavyshield` 4,670, `spike` 734 (carrier); `currentArmor` 0 / 25 / 50
  (plus a few partial values); player `money`, `loadoutValue`, `netWorth`; team totals too.
- **Operator at barrier drop: 306 player-rounds** in the sample (inventory id `operator`). An Operator bought later
  (picked up) shows as `player-pickedUp-item`.
- Buy type is derived from team `loadoutValue` at freeze end (thresholds in SPEC §4.3).

## 9. Cloud9, Cloud9 GC and their opponents (metadata, usable maps)

| Team (id) | Series / maps / rounds | Events | Current five (latest map) | Era (≥ 4 of 5) |
|---|---|---|---|---|
| **Cloud9** (79) | 19 / 45 / 961 | VCT Americas Kickoff, Stage 1, Stage 2 2025 (18 Jan – 30 Aug 2025) | OXY, Xeppaa, mitch, neT, v1c | all 45 maps |
| **Cloud9 GC** (3429) | 9 / 21 / 442 | Game Changers NA Split 2 2026 only (13 Jul – 3 Sep 2026) | gia, leelee, marceline, sarie, yunie | all 21 maps |

Cloud9 GC maps: lotus 7 (won 5), haven 4 (2), summit 3 (1), pearl 2 (1), split 2 (1), sunset 1, abyss 1, ascent 1 (0 each).
"Cloud9 Kia" is LoL only. Game Changers NA Split 2 2026 in the data = exactly Cloud9 GC's 9 series.

**Cloud9 GC's opponents, their whole history in the data, and what a pre-match brief could have used**

| Date | Map | Opponent | Score (C9 GC first) | Opponent's earlier maps on this map: all / same lineup (≥ 4 of 5) | Opponent overall in data |
|---|---|---|---|---|---|
| 13 Jul | lotus, pearl | ROSO GC | 13–8, 13–2 | 0 / 0 | 1 series, 2 maps |
| **20 Jul** | **haven** | **FlyQuest Red** | **9–13** | **11 maps, 249 rds / 6 maps, 141 rds (7 incl. the flagged 14 May session)** | 26 s / 63 m / 1,313 r (2025–26) |
| 20 Jul | pearl | FlyQuest Red | 11–13 | 3 / 2 | |
| 27 Jul | lotus, summit | The Spiders | 10–13, 11–13 | 0 / 0 | 1 s / 2 m |
| 3 Aug | lotus | :3 | 13–7 | 5 / 3 | 26 s / 62 m / 1,281 r |
| 3 Aug | summit | :3 | 6–13 | 0 / 0 | |
| 4 Aug | split | :3 | 11–13 | **5 / 5** | |
| 10 Aug | haven, lotus | Revitalize GC | 13–6, 13–7 | 0 / 0 | 1 s / 2 m |
| 12–13 Aug | lotus, haven | Los Chudeles | 13–6, 13–8 | 0 / 0 | 1 s / 2 m |
| 17 Aug | lotus | SEN Otters | 11–13 | 4 / 1 | 23 s / 54 m / 1,183 r |
| 17 Aug | summit, split | SEN Otters | 13–9, 13–7 | 0 / 0; 3 / 3 | |
| 1–2 Sep | haven, sunset | SwimTrek Blue | 6–13, 11–13 | 2 / 0; 0 / 0 | 10 s / 23 m / 451 r; new five on 1 Sep |
| 2–3 Sep | abyss, lotus, ascent | HIMMERS | 8–13, 13–7, 8–13 | 0 / 0 | 1 s / 3 m |

- **Usable backtests for Cloud9 GC: FlyQuest Red haven (20 Jul) is the only deep one**; :3 split (4 Aug, 5 maps) and
  SEN Otters split (17 Aug, 3 maps) are thin; the rest have no prior data. Five GC opponents appear only in their match
  against Cloud9 GC.
- FlyQuest Red's current five (edith, evv, Jazzyk1ns, melya, theia) first played on **21 Feb 2026**; the 2025 lineup
  shares only evv and theia (3 of 5 different). 29 of their 63 maps are in the current era. Four 2026 series of theirs
  are flagged `session_valid = False` (21 Feb vs Ghost Gaming, 1–2 Mar vs Blue Otter GC, 13–14 May vs Puppy Thieves);
  the 14 May Haven map is one of the 7 Haven maps of the concept-phase backtest. The pipeline must not drop flagged
  sessions blindly (SPEC §4.6).
- Other eras: :3 22 of 62 maps (since 15 Apr 2026), SEN Otters 28 of 54 (since 20 Feb 2026), SwimTrek Blue only 2 of 23.
- **Cloud9 (VCT 2025)** has deep backtests against every opponent (all 1 Hz supplements): e.g. Sentinels lotus 22 Aug
  2025 (12 earlier maps, same lineup), G2 lotus/ascent 17 Aug (10 each), Sentinels lotus 2 Aug (9), Evil Geniuses lotus
  27 Jul (6), 100 Thieves haven 24 Aug (7), NRG lotus 30 Aug (6 same lineup of 8). VCT opponents in the data: NRG 19 s,
  G2 27 s, MIBR 22 s, Leviatán 16 s, FURIA 13 s, Sentinels 27 s, Evil Geniuses 17 s, 2GAME 12 s, 100 Thieves 19 s.
- Game Changers NA 2026 field (25 teams, series/maps): Ghost Gaming 30/75, Wadadaa 29/71, FlyQuest Red 26/63, :3 26/62,
  SEN Otters 23/54, 100 Thieves GC 20/52, Teevee 18/49, Shopify Rebellion Gold 10/27, SwimTrek Blue 10/23,
  MVSK Treasure 7/16, Puppy Thieves 7/15, EMPIRE GC, Frost White, Monarch-X GC, SaD GC 6 each, … ROSO GC, The Spiders,
  Revitalize GC, Los Chudeles, HIMMERS 1 each.

## 10. Landing estimate, re-derived today (`landing-check.mjs`)

Method: heading from the supplement `view`; distance = median along-heading distance per 5° pitch bucket, learned on
the other series (leave-one-series-out); error = 2D distance from the estimate to the damaged victim's GRID position
(first damage per cast and victim, same round, `quality: ok`). Victims stand up to an effect radius away from the true
landing point, so these errors are an upper bound.

| Ability (source) | Cast–victim pairs (casts, series) | Hold-out error P50 / **P80** | "At the caster" P50 |
|---|---|---|---|
| hot-hands (Phoenix) | 48 (37, 9) | 6.5 / **10.7 m** | 19.9 m |
| snake-bite (Viper) | 187 (134, 16) | 7.3 / **11.3 m** | 22.9 m |
| nanoswarm (Killjoy) | 65 (46, 8) | 8.2 / **18.3 m** | 19.0 m |
| shock-bolt (Sova) | 104 (84, 12) | 9.2 / **13.4 m** | 21.2 m |
| paint-shells (Raze) | 69 (54, 10) | 9.4 / **13.5 m** | 25.6 m |
| hunter's-fury (Sova ult, a line) | 49 (41, 12) | 11.6 / 19.4 m | 41.9 m |
| turret, razorvine | 43, 49 | 20.2, 13.6 m | 17.0, 17.7 m (no gain: their damage is not at the landing spot) |

The concept phase reported 6.4–9.2 m with a looser pairing (no quality filter, damage ticks deduplicated by position);
today's stricter pairing gives **6.5–9.4 m P50 and 10.7–13.5 m P80** for the five thrown abilities, about a third of the
"at the caster" error. On par with UtilityLens (6.6–10.3 m), not better: a supporting feature with honest halos.
Only GC (5 Hz) series were measured; VCT 2025 (1 Hz) must be measured separately in phase 1.

## 11. Throughput (sizes the pipeline)

Sample (16 series, 17 MB → 3.13 GB): decompress only 10.9 s (≈ 290 MB/s); decompress + `JSON.parse` every line
41.0 s (≈ 76 MB/s), one thread on the dev node. Whole corpus ≈ 157 GB → about 35 min single-threaded if every line is
parsed; skipping the full states we do not need (88 % of the bytes are full states, we need 3 of ~11 kinds) and 4
worker threads should bring it to ≈ 5–10 min. The Cloud9 scope (GC NA + VCT Americas + Masters, ~340 series) is about
40 % of that.

## 12. What is missing (and what we do instead)

| Missing | Consequence in CROSSREAD |
|---|---|
| Landing points of utility | estimated for thrown abilities with a measured halo; placed and wall abilities drawn from cast + aim; map-targeted abilities (sky-smoke, stars, orbital strike, …) never get a point |
| Movement tracks | no replay of movement; maps and "where" come from event positions and full-state snapshots |
| Plant site field | inferred from callouts (98 % unambiguous); ambiguous plants are "site ?" |
| Buy events | inventory and `loadoutValue` at barrier drop; later pickups from `player-pickedUp-item` |
| Callout names, map images | valorant-api.com community data for names and coordinates only (disclosed in the app); outlines drawn from our own positions, no game art |
| VOD links / broadcast timestamps | receipts give date, opponent, map, round number and round time ("R5 · 0:37"); no video links |
| Cloud9 GC before July 2026, Cloud9 (VCT) in 2026 | not in the data; the home team is "Cloud9 GC (Split 2 2026)" or "Cloud9 (VCT 2025)" |
| Tactical timeouts in VCT | none recorded in the VCT file checked (67 in the GC sample); not used |

## 13. Pipeline outline (details in SPEC §4)

1. **Index** (`meta/`, `series.csv`): teams by id, usable maps (§1 rule), rosters → lineups and eras, circuits, patches.
2. **Stream** each needed series (feed + supplement) through a worker pool; line pre-filter skips unneeded full states.
3. **Replay with rollbacks**: per round attempt buffer; `game-!started-round` discards the attempt, other `!` events
   remove the latest matching (type, actor, target) event; `series-!started-game` drops the game id.
4. **Round model** per map: sides, winner, `winType`, barrier-drop time, plant (time, site, planter), defuse, kills
   (time, weapon, positions, first), first contact per team, casts (round time, slot, 3D position, aim, quality,
   landing estimate), loadouts at barrier drop (buy type, Operator holders), Operator pickups.
5. **Checks against `meta/`**: rounds per map = score sum, winner, agents per player; failures are logged and the map
   is excluded (expected: none of the 2,047 usable maps).
6. **Geometry** per map: occupancy raster from all in-bounds positions (0.5 m cells) → outline polygons; callouts and
   transform from valorant-api.
7. **Landing calibration** per ability and sampling rate (5 Hz / 1 Hz), leave-one-series-out; model card.
8. **Baselines** per map, side, circuit and patch window (league rates for "distinctive" habits).
9. **Backtests and calibration** over every eligible (team, map, date).
10. **Shards**: compact JSON per (team, map) + per-map geometry + index; written to the git-ignored `public/data/`.
