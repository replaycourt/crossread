# Visual review against the mockups

Owner: E (QA). Each round: `node tools/qa/shoot.mjs` (real local data, featured matchup Cloud9 GC × FlyQuest Red,
haven), screenshots at 1920×1080 and 1366×768 in `shots/latest/`, side-by-side composites in `shots/latest/compare/`
(mockup left, build right), dated copies in `ideas/.tmp/shots-crossread/review-*`. The bar is SPEC §11 "Look": the three
mockups (`../mockup/concept-1-board.png`, `-counters.png`, `-backtest.png`), same structure, palette (`base.css`
tokens), type scale and density; 1366×768 never clips; colour is never the only carrier; WCAG AA text.

**Rubric** (0–5 each, 30 max; 25+ = mockup parity, 20–24 = close, < 15 = not there yet):
Structure (regions and their placement) · Palette (tokens, opponent orange / Cloud9 blue, contrast) · Type (families,
scale, caps tracking, tabular figures) · Density (information per screen as in the mockup, no empty acres) ·
Honesty (n/N, intervals, thin tags, ESTIMATED labels visible where the mockup has them) · Polish (alignment, clipping,
1366 behaviour, no stray states). Helper numbers from `shoot.mjs` (palette overlap, layout correlation) are rough and
only flag big gaps; the scores come from looking.

## Round 2 · 17 Dec 2026, 14:12 · after B's and D's fixes (scrollbars now visible in the shots)

| Screen | Size | Structure | Palette | Type | Density | Honesty | Polish | Total | Helpers (palette / layout) |
|---|---|---|---|---|---|---|---|---|---|
| Board | 1920×1080 | 5 | 5 | 5 | 5 | 5 | 4 | **29** | 92 / 36 |
| Board | 1366×768 | 4 | 5 | 4 | 4 | 5 | 3 | **25** | 89 / 8 |
| Counters | 1920×1080 | 5 | 5 | 4 | 5 | 5 | 4 | **28** | 95 / 30 |
| Counters | 1366×768 | 5 | 5 | 4 | 4 | 5 | 2 | **25** | 91 / 9 |
| Backtest | 1920×1080 | 5 | 5 | 5 | 5 | 4 | 4 | **28** | 94 / 17 |
| Backtest | 1366×768 | 5 | 5 | 5 | 4 | 4 | 3 | **26** | 89 / 6 |

Board 1920 is now at mockup parity: the rail no longer collides (BD-1 closed, it scrolls), the Read headline is on two lines and all three calls fit with both n/N and a LEAD, NOT PROOF tag on the third (B-2 closed). Still open on every screen: the cut disclosure footer (D-1). Board 1366: mode chip missing (D-2), calls below the fold of the right column (scrolls). Counters 1366 drops to 2 on polish for the hidden FLAGGED badge (C-3) and the sideways-scrolling receipts (C-2). Backtest unchanged (X-2). The Brief landed meanwhile: page 1 of the A4 preview overflows its sheet (D-6) and links a PDF that is not built (D-5); not scored until it fits.

## Round 1 · 17 Dec 2026, 13:45 · Board (B), Counters and Backtest (C) landed on real data

| Screen | Size | Structure | Palette | Type | Density | Honesty | Polish | Total | Helpers (palette / layout) |
|---|---|---|---|---|---|---|---|---|---|
| Board | 1920×1080 | 5 | 5 | 4 | 4 | 5 | 2 | **25** | 93 / 28 |
| Board | 1366×768 | 4 | 5 | 4 | 4 | 5 | 1 | **23** | 90 / 8 |
| Counters | 1920×1080 | 5 | 5 | 4 | 5 | 5 | 4 | **28** | 95 / 30 |
| Counters | 1366×768 | 5 | 5 | 4 | 4 | 5 | 3 | **26** | 86 / 6 |
| Backtest | 1920×1080 | 5 | 5 | 5 | 5 | 4 | 4 | **28** | 94 / 18 |
| Backtest | 1366×768 | 5 | 5 | 5 | 4 | 4 | 3 | **26** | 90 / 6 |

Composites: `shots/latest/compare/{board,counters,backtest}-{1920x1080,1366x768}.png`.

**Board.** Mockup structure is there in full: scope rail, map with the data-drawn outline, callouts, numbered setups 1–6
with per-player colours, halos and "n/N rounds · buy phase · est. landing" labels, the collision callout ("A Lobby to A
Site · their Recon Bolt 0:01 · your contact 0:10"), 10 m true-to-scale bar, round clock with the buy-phase–0:15 window,
The Read with three n/N tiles and 95 % intervals, collision clock with ● vs ✕ and medians, three calls with both n/N.
Additions over the mockup: zoom controls, real counts on the layer toggles, the hatched thin chip (Pistol 8).
Off: **the left rail collides** (BD-1): at 1920 the era switch and the "Since 21 Feb 2026 … maps excluded" sentence
run over the Evidence rows; at 1366 the whole roster card collapses and its five players, switch and sentence are drawn
over Evidence and Layers (e2e `board.text-overlap`, 4 and 10 pairs). The landing-model card's last line runs past its
border at 1920. The right column does not fit at 1920 (B-2): the Read headline wraps to three lines, tile labels wrap,
and the third call's text sits below the fold, where the mockup shows all three calls. Footer cut (D-1).

**Counters.** At mockup parity at 1920 and richer: "LEAD, NOT PROOF" tags where intervals overlap, FLAGGED badges on
GRID-flagged sessions, Cloud9's own rounds marked with a blue bar, "Show all N", three sort options and Export to
brief. Off: the mini-map site watermarks are read by screen readers and measure 1.26:1 (C-1, decorative: hide them);
at 1366 the receipts tables are wider than the cards, so RESULT and VOD sit behind a sideways scroll (C-2; the shots
of this round hid scrollbars, fixed for the next round) and the outcome labels wrap to two lines; card 1's plant markers are heavier diamonds than the mockup's small dots (taste, low).

**Backtest.** Parity: generated headline from the real score ("9 of 12 forecasts held, and the 3 that broke were the
read"), source line, forecast table with 80 % bands, expected tick and actual dot, ✓/▲/▼ status, the "about 10
expected" footer, What changed with chances, the between-maps alert card, the 12-round strip with their/your pick flags
and the ALERT marker on R6, the frozen-brief SHA-256 line, band/hold-out/target controls (more than the mockup).
Off: the model-check line says the calibration file is missing (X-2; also two 404s in the console); at 1366 the
forecast table and the alert scroll inside their panels (allowed, but the alert is the story: consider putting it
first at narrow widths).

## Round 0 · 17 Dec 2026, 13:29 · shell landed (D), screens are placeholders

| Screen | 1920×1080 | 1366×768 | Structure | Palette | Type | Density | Honesty | Polish | Total | Helpers (palette / layout) |
|---|---|---|---|---|---|---|---|---|---|---|
| Board | `shots/latest/1920x1080/board.png` | `…/1366x768/board.png` | 1 | 4 | 4 | 0 | 0 | 2 | **11** | 27 / 5 |
| Counters | `…/1920x1080/counters.png` | `…/1366x768/counters.png` | 1 | 4 | 4 | 0 | 0 | 2 | **11** | 34 / −3 |
| Backtest | `…/1920x1080/backtest.png` | `…/1366x768/backtest.png` | 1 | 4 | 4 | 0 | 0 | 2 | **11** | 34 / −5 |

What matches: the top bar is close to the mockup (mark with the crossed-X logo and the subtitle, matchup line
"● Cloud9 GC ATTACK × DEFENSE FlyQuest Red ●" with the picker caret, Haven and Rematch prep chips, tabs with the active
underline), background and panel tokens, Barlow Semi Condensed display type with the tracked caps, Inter body text, the
footer with the key hints (a nice addition to the mockup).

What is missing or off:
- All three screens are the placeholder panel (dashed border, title, one sentence): no map, round clock, Read, collision
  clock, calls; no counter cards; no forecast table (B, C at work; expected for this date).
- **D-1 (high):** the disclosure footer is cut with an ellipsis at both sizes ("…Callout names…" at 1920,
  "…recorded positi…" at 1366); the trademark and "Not endorsed by Riot Games" sentences are not visible.
- D-2 (low): at 1366 the mode chip and the ATTACK/DEFENSE labels disappear.

Next round: when B's Board and C's cards build (the build was red from 13:34 on; E probes it every minute).
