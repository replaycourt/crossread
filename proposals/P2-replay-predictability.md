# P2 proposal: round replay from receipts, and a self-scout predictability score

Status (18 Dec): **built** — A level 1 (events only, no data change; SPEC §2.8, `src/client/replay/`) and B option 1
(`src/shared/backtest/readability.ts`, contract 0.3.2 files; SPEC §5 M16, §7.6). Level 2 and options 2–3 are not built.
Original status: proposal only, nothing built. Written 17 Dec 2026 after the rival review (`../COMPETITION-2026-12-17.md` §4,
gaps 3 and 4: Cirrus, duongnq/sightline and Scrubless replay every evidence round; Scout Brief, Sightline and SHIFT give
a single "how readable are we" number). Estimates are focused hours for one agent, tests and screenshots included.

## A. 2D round replay, opened from receipts

### What the shards already hold per round (contract 0.3.x, `src/shared/contract/index.ts`)

| Data | Fields | Per round (Cloud9 scope, 32,500 rounds) |
|---|---|---|
| Round frame | side, won, winType, buy / oppBuy, round number, game (date, opponent, lineup, agents, patch) | 1 |
| First kill | t, by, killer, victim, weapon, killer and victim x/y, victim zone | 0–1 |
| First contact | t, x/y, zone of this team's first enemy contact | 0–1 |
| Plant | t, site, x/y, planter | 0–1 |
| Casts | t, player, agent, ability, slot, cast x/y (z, heading, pitch with a supplement), landing x/y or wall end, r50/r80, method, zone | 16.7 on average |
| Kills | t, killer, victim, weapon, killer and victim x/y, killer team | 6.9 on average |
| Operator holders | nicknames at the barrier drop | list |

Both teams' shards carry the same round, so a replay of one round can draw both sides' casts and kills.

### What is missing

GRID has **no movement track** (DATA §4): positions exist only on events (casts, kills, damage, plant, pickups) and in
the full states at round start, barrier drop, plant and round end. The supplement adds 5 Hz frames only around casts.
A "players running around" replay cannot be honest; a replay of **events and last-known positions** can.

### Two levels

1. **Events only (no pipeline change).** For one round: casts appear at their time (cast spot → landing / wall line,
   halo for estimates, same glyphs as the Board), kills as killer → victim lines with ✕, the first contact ●, the plant ◆,
   a kill feed and a round score strip. Players are not drawn between events.
2. **Last-known positions (pipeline change).** Add per round, in the team shard, the ten players' positions from the full
   states the pipeline already parses (barrier drop, plant, round end) and the `player-damaged-player` positions
   (actor and target, ~29 events per round in the sample). Each player is drawn at the last position known at time t,
   fading with the age of that fix ("seen 6 s ago"), never interpolated along a path.
   - Shard size: about +30 KB gzip for snapshots and +60 KB gzip for damage positions on a 288-round shard (today
     106 KB). The largest shard (143 KB gzip, `3612/haven`) stays under the 400 KB budget (SPEC §4.2).
   - Data rules (SPEC §8.2): positions stay rounded to 0.5 m, no GRID ids or full states are written; the lead confirms
     that denser per-event positions still fit the hosted-demo row of §8.2 before this level ships.

### UI sketch

- Entry points: every receipts row (Board drawer `Receipts.tsx`, Counters and Brief preview tables) gets a ▶ button next
  to the VOD time; the round opens in a right drawer (`Drawer`, 720 px) over the current screen.
- Drawer body: the map (`MapView` with a round scene: setup layers off, the round's events on), a scrubber reusing
  `RoundClock` (window = 0 → t, play at 4×, ←/→ step 1 s, Space plays), layers (utility, kills, contact, plant,
  positions when level 2 exists), and a compact event list that highlights the current event; ‹ › steps through the
  other rounds of the same receipt list.
- Route: `pin` stays as it is; a new screen param `round=<gameKey>#<r>` makes a replay a shareable link.

### Effort

| Part | Hours |
|---|---|
| Round scene builder from one shard round (pure, unit-tested), both teams | 3 |
| Replay drawer: map, scrubber, play, layers, event list, keyboard | 5 |
| Entry points from receipts tables, route param, ‹ › stepping | 2 |
| QA hooks, e2e expectations, screenshots at 1920×1080 and 1366×768 | 2 |
| **Level 1 total** | **12** |
| Pipeline: snapshot and damage-position columns, contract (optional fields), validation, fixtures, budget check | 6 |
| Client: last-known positions with age fade, legend | 3 |
| **Level 2 extra** | **9** |

## B. Self-scout predictability ("how readable is Cloud9")

### Definition options (all with n/N and intervals, SPEC §5)

1. **Backtest readability (recommended).** Run the existing frozen-brief backtest (`src/shared/backtest/`) with Cloud9
   as the forecast team on each of its own maps in era: freeze from earlier maps, score the next map. Report
   "an opponent with this tool would have called k of K of your patterns on your last M maps", plus the mean log-score
   gain over the league baseline (`calibration.ts` already computes both forecasters). Interval: cluster bootstrap over
   maps (rounds within a map are not independent, SPEC §7.2). Strength: it measures exactly what an opponent could
   exploit, and it reuses audited code.
2. **Setup concentration.** Per player-ability: rounds with the top setup (M9 cluster) of the rounds the ability was
   used, with a Wilson interval; team score = median over abilities with N ≥ 10 rounds from ≥ 2 maps.
3. **Choice entropy.** Normalised entropy of zone × phase cells of each player-ability's casts (Miller–Madow corrected;
   1 − H/log k as "predictability"), and of the first-contact zone (M3). Interval by map bootstrap. Easy to explain,
   but sensitive to how zones are cut.

Thin samples follow §5.1: hatched, "thin: k maps", never ranked; no single 0–100 number without its n/N behind it.

### Where it shows

- Board: a switch "Scout yourself" swaps roles (the scope accepts any team id as `opp`, so the switch sets opp =
  Cloud9 and home = the opponent; the picker today hides the home team from the opponent list). The Read gets a readability tile ("called 41 of 52 of your patterns on 6 maps") and
  the numbered setups become Cloud9's own, each with its league rate (new league baseline) and its held/missed record.
- Counters: one "Break your own habit" card per most-forecastable habit, with the receipts of the rounds where it
  repeated.
- Method: definition, the bootstrap, and the corpus check below.

### Validation

Over all teams with ≥ 40 training rounds per side, the score should rank teams by how well frozen briefs predicted
their next maps (it is that number); check its stability between halves of the season (Spearman ρ of team scores
across periods) and report it on Method. Options 2 and 3 can be validated against option 1 (correlation across teams).

### Effort

| Part | Hours |
|---|---|
| Self-scout backtest runner over the home team's maps, summary + bootstrap (shared, unit-tested) | 5 |
| "Scout yourself" switch, readability tile, setups for the home team | 5 |
| Counters card "Break your own habit" | 3 |
| Method text, corpus stability check in prep, QA and screenshots | 4 |
| **Total (option 1)** | **17** |
| Options 2 or 3 as secondary numbers | +4 each |

## Order

A level 1 first (12 h, no data change, closes the most visible gap), then B option 1 (17 h). A level 2 only after the
lead's §8.2 check.
