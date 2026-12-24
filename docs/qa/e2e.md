# E2E run (fixture data)

Written by `tests/e2e/run.mjs` (owner E), 2026-12-24 12:54. Data: synthetic fixtures through the real pipeline; matchup 9101 vs 9102 on haven; sizes 1920x1080, 1366x768; Edg/159.0.4402.78. Screenshots: `<project>/.tmp/shots-crossread/e2e-fixture/`.

**235 pass · 0 fail · 0 pending · 18 n/a** (pending = the QA hook for it is not in the DOM yet; n/a = the screen shows its designed empty or thin state on this data, so the check has nothing to look at; see docs/qa/README.md).

## Not applicable on this data

- counters.operator-profile: nobody holds an Operator on this data
- backtest.region.forecast-table: forecast table: screen shows its empty state
- backtest.region.forecast-row: forecast rows with band, expected, actual, status: screen shows its empty state
- backtest.region.what-changed: "What changed" list: screen shows its empty state
- backtest.region.rounds-strip: rounds strip: screen shows its empty state
- backtest.region.model-check: model-check (calibration) line: screen shows its empty state
- backtest.region.frozen-hash: frozen-brief hash and cut-off: screen shows its empty state
- backtest.region.replay-open: ▶ on each round of the strip: opens the round replay (SPEC §2.8): screen shows its empty state
- board.map-tooltip: no setup ranks on this data (the map states why); covered by the real-data run
- board.patch-filter: one patch in this data

## Passing

board.state, board.renders, board.console, board.text-tokens, board.overflow-x, board.clipped-text, shell.title, shell.disclosure, shell.disclosure-readable, shell.tabs, board.region.topbar, board.region.matchup, board.region.map-chip, board.region.mode-chip, board.region.help-button, board.region.scope, board.region.roster-era, board.region.evidence, board.region.layers, board.region.round-filter, board.region.landing-model, board.region.map, board.region.scale-bar, board.region.setup-marker, board.region.round-clock, board.region.the-read, board.region.kpi-tile, board.region.collision-clock, board.region.calls, board.region.league, board.region.track-record, board.region.self-switch, board.tiles-nN-ci, board.calls-two-nN, board.map-painted, board.text-overlap, board.contrast-AA, board.a11y-basic, counters.state, counters.renders, counters.console, counters.text-tokens, counters.overflow-x, counters.clipped-text, counters.region.counter-card, counters.region.outcome-bar, counters.region.receipts, counters.region.your-call, counters.region.league, counters.region.own-habit, counters.region.replay-open, counters.text-overlap, counters.contrast-AA, counters.a11y-basic, backtest.state, backtest.renders, backtest.console, backtest.text-tokens, backtest.overflow-x, backtest.clipped-text, backtest.text-overlap, backtest.contrast-AA, backtest.a11y-basic, brief.state, brief.renders, brief.console, brief.text-tokens, brief.overflow-x, brief.clipped-text, brief.region.brief-page, brief.region.download-pdf, brief.text-overlap, brief.contrast-AA, brief.a11y-basic, method.state, method.renders, method.console, method.text-tokens, method.overflow-x, method.clipped-text, method.region.method, method.text-overlap, method.contrast-AA, method.a11y-basic, kit.state, kit.renders, kit.console, kit.text-tokens, kit.overflow-x, kit.clipped-text, kit.text-overlap, kit.contrast-AA, kit.a11y-basic, nav.keys-1-4, nav.state-in-hash, nav.tab-clicks, picker.open-close, board.clock-arrows, board.clock-play, board.self-switch, replay.open-play-close, a11y.focus-visible, board.missing-team, board.short-view, board.show-all, board.player-filter, leak.dist
