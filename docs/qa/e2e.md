# E2E run (fixture data)

Written by `tests/e2e/run.mjs` (owner E), 2026-12-17 14:14. Data: synthetic fixtures through the real pipeline; matchup 9101 vs 9102 on haven; sizes 1920x1080, 1366x768; Edg/159.0.4402.55. Screenshots: `ideas/.tmp/shots-crossread/e2e-fixture/`.

**132 pass · 16 fail · 76 pending** (pending = the QA hook for it is not in the DOM yet; see docs/qa/README.md).

## Failures

| Check | Size | Owner | Detail |
|---|---|---|---|
| shell.disclosure-readable | 1920x1080 | D | disclosure cut off (ellipsis/hidden overflow) in div#app > div.frame > footer.footer > span.disc: the trademark and "Not endorsed" sentences are not visible (SPEC §8.4) |
| counters.contrast-AA | 1920x1080 | C | 11/124 text elements under AA; worst 1.26:1 "A" div.ct-cards > article.panel.panel-scroll > svg.mini > text.mini-site ; 1.26:1 "B" div.ct-cards > article.panel.panel-scroll > svg.mini > text.mini-site ; 1.26:1 "C" div.ct-cards > article.panel.panel-scroll > svg.mini > text.mini-site |
| brief.contrast-AA | 1920x1080 | D | 6/200 text elements under AA; worst 3.64:1 "Download PDF" div.brief-screen > div.brief-toolbar > div.brief-actions > a.btn.primary ; 4.36:1 "04/15" tbody > tr.marked > td > span.dimcell ; 4.36:1 "04/15" tbody > tr.marked > td > span.dimcell |
| kit.contrast-AA | 1920x1080 | D | 6/251 text elements under AA; worst 3.64:1 "Open receipts drawer" div.kit-col > section.panel > div.kit-row > button.btn.primary ; 4.32:1 "04/15" tbody > tr.marked > td > span.dimcell ; 4.32:1 "04/15" tbody > tr.marked > td > span.dimcell |
| counters.contrast-AA | 1366x768 | C | 11/120 text elements under AA; worst 1.26:1 "A" div.ct-cards > article.panel.panel-scroll > svg.mini > text.mini-site ; 1.26:1 "B" div.ct-cards > article.panel.panel-scroll > svg.mini > text.mini-site ; 1.26:1 "C" div.ct-cards > article.panel.panel-scroll > svg.mini > text.mini-site |
| brief.contrast-AA | 1366x768 | D | 6/196 text elements under AA; worst 3.64:1 "Download PDF" div.brief-screen > div.brief-toolbar > div.brief-actions > a.btn.primary ; 4.36:1 "04/15" tbody > tr.marked > td > span.dimcell ; 4.36:1 "04/15" tbody > tr.marked > td > span.dimcell |
| kit.contrast-AA | 1366x768 | D | 6/247 text elements under AA; worst 3.64:1 "Open receipts drawer" div.kit-col > section.panel > div.kit-row > button.btn.primary ; 4.32:1 "04/15" tbody > tr.marked > td > span.dimcell ; 4.32:1 "04/15" tbody > tr.marked > td > span.dimcell |

## Pending (hooks or features not landed)

- **B:** board.state, board.region.layers, board.region.round-filter, board.region.landing-model, board.region.map, board.region.scale-bar, board.region.setup-marker, board.region.round-clock, board.region.the-read, board.region.kpi-tile, board.region.collision-clock, board.map-tooltip
- **D:** board.region.topbar, board.region.matchup, board.region.map-chip, board.region.mode-chip, board.region.scope, board.region.roster-era, board.region.evidence, brief.state, brief.region.brief-page, brief.region.download-pdf, method.state, method.region.method, kit.state, picker.open-close
- **C:** board.region.calls, counters.state, counters.region.counter-card, counters.region.outcome-bar, counters.region.receipts, counters.region.your-call, backtest.state, backtest.region.forecast-table, backtest.region.forecast-row, backtest.region.what-changed, backtest.region.rounds-strip, backtest.region.model-check, backtest.region.frozen-hash

## Passing

board.renders, board.console, board.text-tokens, board.overflow-x, board.clipped-text, shell.title, shell.disclosure, shell.tabs, board.map-painted, board.text-overlap, board.contrast-AA, board.a11y-basic, counters.renders, counters.console, counters.text-tokens, counters.overflow-x, counters.clipped-text, counters.text-overlap, counters.a11y-basic, backtest.renders, backtest.console, backtest.text-tokens, backtest.overflow-x, backtest.clipped-text, backtest.text-overlap, backtest.contrast-AA, backtest.a11y-basic, brief.renders, brief.console, brief.text-tokens, brief.overflow-x, brief.clipped-text, shell.disclosure-readable, brief.text-overlap, brief.a11y-basic, method.renders, method.console, method.text-tokens, method.overflow-x, method.clipped-text, method.text-overlap, method.contrast-AA, method.a11y-basic, kit.renders, kit.console, kit.text-tokens, kit.overflow-x, kit.clipped-text, kit.text-overlap, kit.a11y-basic, nav.keys-1-4, nav.state-in-hash, nav.tab-clicks, board.clock-arrows, board.clock-play, a11y.focus-visible, board.missing-team, leak.dist
