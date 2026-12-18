# CROSSREAD UI kit and shell API (owner D)

For B (Board, map) and C (Counters, Backtest). Live sheet of every component with real data: `#/kit`.
Change requests to anything here: `proposals/B.md` / `proposals/C.md`, or ask D.

## 1. Where things are

| Need | Import |
|---|---|
| Components, format helpers, tokens | `src/client/ui/index.ts` |
| Live state (route, scope, params) | `src/client/app/store.ts` |
| The matchup in view (both shards cut to the scope) | `src/client/app/matchup.ts` |
| Data files (index, geometry, shards, model card) | `src/client/app/data.ts` |
| Scope rail for the Board's left column | `src/client/app/ScopePanel.tsx` |
| Colours for canvas | `COLOR`, `PLAYER_COLORS`, `alpha()` from `ui/tokens.ts` |

CSS: tokens in `styles/tokens.css` (`--bg … --ink-5`, `--c9`, `--opp`, `--p1…--p5`, `--fs-*`, `--sp-*`, `--r-*`,
`--gutter`, `--rail-w`, `--side-w`). Use tokens, never raw hex. Global helper classes: `.cap` (upper-case caption),
`.num` (display figures), `.note`, `.muted`, `.dim`, `.h1` (+ `em` for orange emphasis, `.us` for blue), `.hatch`.
`map.css` stays B's; screen CSS files sit next to their screen and are imported by it.

## 2. Screen frame

`App` renders top bar, `<main class="screen screen-<id>">`, footer. `main` is exactly the viewport minus top bar and
footer (`height: 100%` of its grid row, padding `--page-top --page-x 0`); a screen lays out its own panels and lets
panels scroll inside (`<Panel scroll>`), so 1366×768 never clips. Brief and Method scroll as a page.
Board layout from the mockup: `grid-template-columns: var(--rail-w) minmax(0, 1fr) var(--side-w); gap: var(--gutter)`.

## 3. State (store.ts, route.ts)

```ts
scope.value            // { home, opp, map, side /* THEIR side */, era, buy, patch, t: { from, to } }
setScope({ side: 'atk' })                       // pushes history; { replace: true } for drags / playback
nudgeWindow(5)                                  // round-clock window ±s (keyboard ←/→ already wired)
clockPlaying            // signal<boolean>; Space toggles it on the Board, your clock sweeps while true
useParam('layers', 'util,contact,plants') / setParam('layers', v) / setParams({...})   // screen params
go('counters') / linkTo('method', {}, { sec: 'm1' })
CLOCK_MIN = -30 (buy phase), CLOCK_MAX = 100 (open "1:40+"), DEFAULT_WINDOW = buy … 0:15
```
`scope.side` is the opponent's side ("They defend" = `'def'`); `otherSide()` gives ours. Screen params are free
strings in the hash; please prefix nothing, just keep names short and documented (B: `layers`, `pin`; C: `band`,
`holdout`, `target`, `sort`).

## 4. Data (matchup.ts, select.ts, data.ts)

```ts
const m = matchup.value;                         // MatchupLoad
if (m.state !== 'ready') return <MatchupState load={m} />;   // skeleton / no data / out of hosted scope (app/MatchupState.tsx)
const { home, opp, geometry, scope } = m.data;   // TeamScope ×2; scope without t (dragging t does not rebuild these)
opp.rounds        // round indices on their side in scope (era, patch, buy) = N of every proportion
opp.roundMask     // Uint8Array by round index
opp.roundsAnyBuy, opp.buyCounts                   // before the buy filter
opp.games, opp.maps, opp.opponents, opp.patches   // evidence ("8 · 8", "12.02–12.11")
opp.lineup        // [{ name, agent, color }] current five in colour order; opp.colorOf(nick)
opp.era           // { mode, lineup, start, excluded: gameIdx[], latestExcludedDiff }
opp.meetings      // their games vs the home team, newest first
castsInScope(opp, scope.value.t)  // indices into shard.casts
selectTeam(team, shard, { side, era, buy, patch, before, vsTeam })   // same cut for backtests (before = t0)
resource<T>(path) / geometry(map) / shard(team, map) / index / modelCard / teamById(id)
teamReadability(team) / readabilityIndex   // self-scout readability (SPEC §7.6), 'absent' when the build has none
```

## 5. Components (`ui/index.ts`)

| Component | Use | Key props |
|---|---|---|
| `Panel` | every panel | `cap`, `title`, `actions`, `variant: 'plain'/'hero'/'inset'`, `scroll`, `as` |
| `Cap`, `SectionHead`, `KV` | captions; caption + note row; key-value rows | `SectionHead {cap, note, actions}`; `KV rows=[[k, v, 'gap'?]]` |
| `Chip` | facts and toggles | `label`, `value`, `count`, `on`, `dot`, `thin`, `onClick` or `href`, `size: 'sm'`, `qa` (data-qa) |
| `ChipGroup` | one of many (radio, ←/→ move) | `label`, `value`, `options: [{value, label, count, thin, disabled, title}]`, `onChange`, `variant: 'segmented'` (one pill: era, band 80/90), `qa` |
| `Tag`, `ThinTag` | ESTIMATED, thin, flagged, lead not proof, borrowed | `kind: 'est'/'thin'/'flagged'/'lead'/'borrowed'/'c9'/'opp'/'good'`; `ThinTag {maps}` |
| `Glyph` | ● ✕ ▶ ✓ ▲ ▼ ◆ as SVG | `kind: 'contact'/'kill'/'dot'/'ring'/'play'/'pause'/'held'/'more'/'less'/'plant'/…`, `color`, `size`, `title` |
| `NN`, `Ci`, `NNPair` | "31/32", "95% CI 84–99%", "27/43 · 56/100" (+ lead tag) | `n`, `N`, `of`, `ci` |
| `StatTile` | Read KPI tile | `n`, `N`, `label`, `ci` (default Wilson) or `sub`, `maps`, `opponents`, `tone`, `level`, `hint`, `foot` (league line), `corner` (backtest mark) |
| `LeagueTag`, `TrackTag` | "league 6%" (other teams, n/N in its tooltip); "✓ held 20 Jul" / "▲ missed 20 Jul" (featured backtest) | `note` / `mark` from `screens/board/league.ts` / `track.ts`, `tip`, `href`, `compact` |
| `IntervalBar`, `BarRow` | proportion bar with interval line; label · bar · n/N | `n`, `N`, `tone: 'c9'/'opp'/'neutral'`, `ci`, `thin`, `maps` |
| `BandScale` | backtest 0–N axis, band, expected, actual | `N`, `lo`, `hi`, `expected`, `actual` |
| `DataTable`, `Result`, `VodTime` | receipts | `columns: [{key, label, render, num, width}]`, `rows`, `rowKey`, `initial` (5), `mark` (our rounds), `caption`; `Result {good}`; `VodTime {t, onClick, label, qa, text}` (with `onClick` a button: every receipt's ▶ opens the round replay, `qa="replay-open"`; `text` overrides the time, e.g. `fmtRoundTime`) |
| `Tip`, `TipBody`, `tooltip` | hover info | `<Tip content={…}>el</Tip>`; canvas: `tooltip.show(clientX, clientY, content)`, `tooltip.hide()` |
| `Drawer` | receipts drawer, picker | `open`, `onClose`, `title`, `cap`, `side: 'right'/'top'`, `width`, `actions`, `qa`; Esc closes |
| `Switch` | layer toggles | `on`, `onChange`, `label`, `icon` |
| `Skeleton`, `SkeletonLines`, `EmptyState`, `Commands` | states (SPEC §2.7) | `w`, `h`; `title`, `actions` |
| `HatchDefs`, `HATCH_ID`, `canvasHatch(ctx)` | hatching in SVG (`fill="url(#cr-hatch)"`, defs are mounted by App) and canvas | |

Rules the components already apply: every proportion shows n/N and a 95 % Wilson interval (`wilson()` in
`format.ts` until `src/shared/stats` exists); `evidenceLevel({n, N, maps})` gives `ranked / thin / hidden` per SPEC §5.1
and thin renders hatched with "thin: k maps"; `overlaps(a, b)` → "lead, not proof". Colour is never alone: our
contacts are `Glyph 'contact'` (●, blue), their kills `Glyph 'kill'` (✕, orange).

Format helpers: `fmtClock(t)` "0:28" / "buy", `fmtRoundTime(t)` "0:28" / "−0:12" (buy phase as negative time), `fmtDate(iso)` "20 Jul 2026", `fmtDateShort` "07/20", `pct`, `ciText`,
`fmtInt`, `plural`, `fmtMetres(cm)`, `mapName`, `sideWord`, `otherSide`, `patchRange`.

## 6. QA hooks (docs/qa/README.md)

Screen roots carry `data-screen` and `data-state`; `qaState(matchup.value)` (app/matchup.ts) maps a not-ready matchup
to `loading / empty / missing / error`. The shell, picker, scope rail (`scope`, `roster-era`, `evidence`, `layers`,
`round-filter`, `landing-model`), Brief (`brief-page`, `download-pdf`) and Method (`method`) hooks are in place.

## 7. Brief, print and PDF

`#/brief?…&paper=a4|letter` previews two landscape sheets laid out in mm; `&print=1` renders only the sheets and
opens the print dialog once `<html data-brief-ready="1">` is set (fonts in, map drawn at its final size, text boxes
fitted: `[data-fit]` boxes step their type down until nothing is cut). `tools/pdf.mjs` prints every featured brief
over CDP into `<dist>/briefs/`, fails on a sheet that cuts content or is not 2 pages / ≤ 1.5 MB, and lists the files
in `index.html` (`<meta name="crossread-briefs">`) so the app links only PDFs that exist:
`node tools/pdf.mjs --dist dist [--paper a4,letter] [--matchup 3429:52324:haven:def]` (needs `tools/lib/browser.mjs`).
The Brief reuses B's `BoardMap`, `BoardCollisionClock`, `deriveBase` and C's `counterCards`, `loadBacktest`.

## 8. Shell pieces B uses on the Board

```tsx
<ScopePanel layers={<YourLayerSwitches />} />      // Scope chips, Roster era, Evidence, (layers), Rounds, Landing model
```
Parts are exported too (`ScopeChips`, `RosterEraCard`, `EvidenceCard`, `RoundsFilter`, `LandingModelCard`) if you
need another order. `<ScopePanel scouted="home" recolour={fn} />` (the Board's "Scout yourself") puts the home team's
roster and buy counts in the rail, `recolour` maps its player colours (the first player takes Cloud9 blue).

## 9. Round replay (SPEC §2.8, `src/client/replay/`)

```ts
import { openReplay } from '../../replay/open.ts';
openReplay({ team: shard.team, map: shard.map, key: game.key, r: round.r }, t);   // from any receipt; t = where it opens
closeReplay(); switchReplay(ref, at?);                                         // Esc closes; the strip and ‹ › switch
```
The route carries it on any screen: `replay=<team>.<map>.<seriesId>.<gameNumber>.<round>` and `at=<s>` (`link.ts`,
pure and tested). `App` mounts `ReplayHost`, which loads the drawer chunk the first time a replay opens. The drawer
draws `Scene.round` (`SceneRound`: casts, kills, contacts, the plant, the time) with MapView's `drawRound`; hover gives
`Hit { kind: 'event' }`. The pure model (`model.ts`: `buildReplay`, `stepTime`, `lastEventAt`, `aliveAt`) is
unit-tested.
