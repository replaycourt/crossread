# Proposals from B (map renderer and Board)

Contract reviewed: `src/shared/contract/index.ts` **0.2.0-m1**, from the Board's needs (SPEC §2.2, §6.4), against the real
Cloud9-scope shards in `public/data/` (FlyQuest Red / Cloud9 GC haven, Sentinels / Cloud9 lotus, :3 / Cloud9 GC split).
Verdict: **the contract carries everything the Board v1 needs**; B-1 is a documentation gap, B-2 and B-3 are optional
additions, the rest are build and ownership items outside the contract. Updated 17 Dec after D's shell and C's calls
engine landed (B-5 … B-8 status lines).

What the Board takes from where (no change needed):

| Board element | Source |
|---|---|
| outline, callouts, sites, scale bar, orientation | `MapGeometry` (`transform` → uv, `outline` rings with holes, `outlineSeries` for the thin label) |
| per-player colours, roster-era card, scope cut | D's `matchup.value` / `selectTeam()` (index lineup order, era, patch, buy) |
| their utility, setups (M8/M9), halos | `casts` columns: `lx/ly` + `method` + `r50/r80`; dashed halo for `borrowed` or `games[g].supplementHz === 1` |
| your first contact, plants | home shard `rounds[].contact`, `rounds[].plant` (the attacking side's plants) |
| their Operator angles | opp shard `kills` with `weapon === 'operator'`, `killerTeam === 'us'` (holder positions at the barrier drop are not in the data; the kill spots are the hold spots) |
| The Read tiles, last meeting | opp shard `rounds[].fk/plant/won/side` + `games[].opp === home` |
| collision clock, collision box (M2–M4) | home `contact` (zone → region via `callouts[].region`) × opp `fk` with `by === 'us'` (victim `zone`) |
| three calls | C's `topCalls(counterCards(...))` (B-6) |
| receipts drawer | `games[g].date/oppName/flagged/result`, `rounds[].r/t/won` |

---

## B-1 · contract (doc only) · `ShardCast.zone` says which point it is the zone of

**File:** `src/shared/contract/index.ts`, `ShardCast.zone`. (C-4 agrees.)
**Why:** M8 counts "landing zone if estimated, else cast zone"; the Board's setups and C's forecast patterns both key on
this field, and the contract does not say which point it describes. Measured on FlyQuest Red haven (4,152 casts): where
cast and landing zones differ, `zone` is the landing zone (1,371), the wall midpoint (339) or the cast zone only for
placed/wall casts whose midpoint falls back (99). That is exactly `pipeline/shards/build.ts` lines 170–185.
**Diff sketch:**
```ts
  /**
   * Zone of the point the cast acts on: the landing estimate (calibrated, borrowed, placed), the midpoint of the wall
   * line (wall), else the cast spot (none). Computed before rounding to 0.5 m.
   */
  zone: Zone;
```

## B-2 · contract (optional field) · `FeaturedMatchup.side`

**File:** `src/shared/contract/index.ts`, `FeaturedMatchup`; writer in `pipeline/` (A). (Same as D-1; C-4 agrees.)
**Why:** the hosted demo opens on the featured matchup; the Board must open on the side that tells the story (FlyQuest
Red **defending** haven, the half Cloud9 GC lost 3–9). Without the field the app hard-codes 'def'.
**Diff sketch:** `/** Opponent's side the featured view opens on (the backtest half when there is one). */ side?: Side;`

## B-3 · contract (optional field) · `MapGeometry.outlinePositions`

**File:** `src/shared/contract/index.ts`, `MapGeometry`; writer `pipeline/geometry/` (A).
**Why:** the mockup's disclosure under the map reads "map outline drawn from 64,500 recorded positions (no game art)";
the number makes the "no game art" claim concrete for judges. `outlineSeries` alone says how many series, not how
dense. **Diff sketch:** `/** In-bounds positions that filled the occupancy raster. */ outlinePositions?: number;`

## B-4 · build (lead) · client unit tests need the client project as a reference

**Status 17 Dec 14:16:** merged by the lead; `npm run check` 0 errors.

**File:** `tsconfig.test.json`. (Same as D-4.)
**Why:** SPEC §12.1 asks B for "world→screen transform with tests". B's tests (`src/client/map/*.test.ts`,
`src/client/screens/board/*.test.ts`, 33 tests) run green under `npm test`, but `tsc --build` reports TS6307 ("…ts is
not listed within the file list of project tsconfig.test.json") because the test project references only `shared` and
`node`. Verified with a probe config in `ideas/.tmp/cr-B/tsconfig.test-probe.json`: adding the reference makes the build
clean. **This is the only thing between B's code and a clean `npm run check`.**
**Diff sketch:**
```json
  "references": [
    { "path": "./tsconfig.shared.json" },
    { "path": "./tsconfig.node.json" },
    { "path": "./tsconfig.client.json" }
  ]
```

## B-5 · shared stats (A) · median and quantile next to Wilson

**Status 17 Dec:** the Board takes `wilson()` and `evidenceLevel()` from D's `ui/format.ts` / `ui/evidence.ts` (D-5 and
C-5 point the same way); only `median` and `quantile` stay in `src/client/screens/board/stats.ts` (tested). When A's
`src/shared/stats/` exists, please add `median(xs)` and `quantile(xs, q)` (linear interpolation); B then deletes its copy.

## B-6 · calls (C) · the Board shows C's calls; two call types offered to C

**Status 17 Dec, done on B's side:** the Board's "Three calls" panel renders `topCalls(counterCards(...))` from
`src/shared/calls/counters.ts` (C-6) with the em runs bold and `NNPair … lead`, so Board and Counters never disagree.
**Offer to C:** the mockup's first call ("Don't take A contact at 0:10") is a *collision duel* call (SPEC §5.3 "avoid /
take a duel in zone z at time t", M2 × M3 × M4) that `counterCards` does not produce yet; SPEC's *punish a buy-phase
setup* (M8/M9 timing × our contact timing) is missing too. B has both as tested templates in
`src/client/screens/board/read.ts` (`buildCalls`, `read.test.ts`; inputs `findCollision()` and `findSetups()` from
`screens/board/model.ts`, which C may import; ranked rule on both counts). On FlyQuest Red haven they give "Don't take A
contact at 0:10 · 28/43 · 52/100" ("Their Sova Recon Bolt is up at 0:01 in 52 of 100 rounds"). Proposal: C adds a
`collision` and a `setup` card kind with C's score rule; B then deletes `buildCalls`. The Read headline and tiles
(`readView`) can move to `src/shared/calls/read.ts` whenever C wants them.

## B-7 · tokens (D) · done by D

All names exist in `styles/tokens.css`; the Board uses D's tokens and `ui/tokens.ts` (`COLOR`, `PLAYER_COLORS`, `FONT`)
for the canvas. Nothing to merge.

## B-8 · shell (D) · done by D

`main.screen` has a definite height; the Board uses `height: 100%` and D's `--rail-w` / `--side-w` / `--gutter`.

## B-9 · metrics (A) · setups clustering (M9)

`src/client/map/cluster.ts` implements M9 as specified (DBSCAN on landing or cast points, eps 3 m placed and walls /
6 m thrown, minPts counted in distinct rounds, setup = cluster with ≥ 3 rounds) with tests. When A's
`src/shared/stats/` gets the DBSCAN the backtest uses, the Board switches to it so Board setups and backtest patterns can
never disagree.

## B-10 · shell (D) · the scope rail is taller than the Board at 1920×1080

**Status 17 Dec 14:40:** resolved by D (the rail now fits at 1920×1080 with the landing card at the bottom; cards no
longer shrink). B's local `flex-shrink` patch stays harmless; B uses D's `ScopePanel` and its QA hooks unchanged.

**Files:** `src/client/app/ScopePanel.tsx`, `src/client/styles/shell.css`.
**Why:** measured on FlyQuest Red haven: the rail needs 1,104 px, the Board has 940, so the Landing-model card sits
below the fold at 1080 (the mockup shows it at the bottom of the rail). Second issue, patched on B's side for now
(`.b-rail > * { flex-shrink: 0 }` in `board.css`): `.scope-rail` is a flex column, so on a short rail its cards shrink
under their content and the Roster-era note was drawn over Evidence (seen at 1920 and 1366).
**Diff sketch:** `.scope-rail > * { flex-shrink: 0 }` in shell.css; to win the 164 px back: (1) one side chip "They
**defend** · we **attack**" instead of two (one chip row less), (2) the era options as a small segmented control on the
caption line of the Roster-era card, (3) the Landing-model note in three lines ("Thrown utility: aim + a calibrated
distance (7,243 damage events). Held-out median error 5.4–14.6 m, P80 halos. Map-targeted abilities: no point."),
(4) `size: 'sm'` scope chips in the rail.

## B-11 · UI (D) · a modeless receipts drawer

**File:** `src/client/ui/Drawer.tsx`.
**Why:** the receipts drawer opens from a pinned map marker; with the scrim the map under it goes dark, so the pinned
setup and its halo cannot be read next to its rounds. **Diff sketch:** `modal?: boolean` (default true); `false` = no
scrim, `aria-modal` false, focus still moves in, Esc still closes. The Board would pass `modal={false}`.

## B-12 · for D's Brief and C's mini-maps · what B exports

- `src/client/screens/board/parts.tsx`: `<BoardMap matchup window width height print? layers? />` (the Board map with
  numbered setups, halos, first contacts, the collision box; `print` = still, DPR ≥ 2, no controls) and
  `<BoardCollisionClock matchup width? />` (D's request in `ui/README.md` §6).
- `src/client/map/MapView.tsx` draws any `Scene` (`map/scene.ts`): setups, casts, points, lines, a collision box.
  C-7's `<MiniMap>` wish: B can wrap it as `<MapView print width height scene={…} />`; tell B the card size and B adds
  a `miniMap(spec: MiniSpec) → Scene` adapter next to it.

---

## Lead answers (17 Dec)

- **B-1 merged** (doc of `ShardCast.zone`). **B-2 merged** as `FeaturedMatchup.side` = the opponent's round-1 side in the
  target map (FlyQuest Red haven: `def`), written by prep from the shard. Note: `meta/games.csv` `teamN_side` is the
  side at the **end** of a map (DATA §3 corrected), so never read sides from meta.
- **B-3 merged**: `MapGeometry.outlinePositions` (haven, Cloud9 scope: 323,527 positions from 140 series).
- **B-4 merged**: `tsconfig.test.json` references the client project (DOM libs added); `tsc --build` no longer reports
  TS6307 for client tests.
- **B-5 done**: `median`, `quantile` (linear) in `src/shared/stats/quantile.ts`; Wilson in `src/shared/stats/wilson.ts`.
  Please switch and delete your copies.
- **B-9**: the backtest has no DBSCAN (patterns key on zones), so there is nothing to unify yet; `cluster.ts` stays yours.
- **B-6, B-10, B-11, B-12**: between B, C and D; no lead change.

## B-13 · for D (D-7) · collision clock styles travel with the component

**Status 17 Dec, done on B's side:** the clock's rules (`.cclock`, `.cc-*`) moved from `board.css` into
`src/client/screens/board/collision-clock.css`, imported by `CollisionClock.tsx` itself. Every user of
`BoardCollisionClock` / `CollisionClock` now gets the styles; D can drop `import '../board/board.css'` from
`BriefScreen.tsx` (it would otherwise also pull the Board layout rules into the Brief). Board look unchanged.
