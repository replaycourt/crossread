// What each screen must show (SPEC §2, mockups), as checks over the QA hooks (docs/qa/README.md). Owner: E.
// A check returns 'pass' | 'fail' | 'pending' with a short detail. 'pending' = the hook it needs is not in the DOM
// while the screen has not adopted QA hooks yet (no [data-qa] at all); once a screen has hooks, a missing one fails.
//
// owner: who fixes a failure (SPEC §12: B map/Board, C counters/backtest, D shell/UI/brief/method, A data).

/** [name, minimum visible count, owner, what] per screen. */
export const REGIONS = {
  shell: [
    ['topbar', 1, 'D', 'top bar with the CROSSREAD mark'],
    ['matchup', 1, 'D', 'matchup line (opens the picker)'],
    ['map-chip', 1, 'D', 'map chip'],
    ['mode-chip', 1, 'D', 'mode chip (Rematch prep / Backtest · date)'],
    ['help-button', 1, 'D', '"?" button that opens How to read this board'],
  ],
  board: [
    ['scope', 1, 'D', 'Scope card (opponent, map, sides)'],
    ['roster-era', 1, 'D', 'Roster era card (current five, excluded maps sentence)'],
    ['evidence', 1, 'D', 'Evidence card (rounds, maps · opponents, patches)'],
    ['layers', 1, 'B', 'Layers toggles'],
    ['round-filter', 1, 'B', 'Rounds filter chips with counts'],
    ['landing-model', 1, 'B', 'Landing model card (ESTIMATED, errors)'],
    ['map', 1, 'B', 'the map (canvas + SVG overlay)'],
    ['scale-bar', 1, 'B', '10 m scale bar'],
    ['setup-marker', 1, 'B', 'numbered setup markers'],
    ['round-clock', 1, 'B', 'round clock histogram with window'],
    ['the-read', 1, 'B', 'The Read (headline + tiles)'],
    ['kpi-tile', 3, 'B', 'three KPI tiles with n/N and interval'],
    ['collision-clock', 1, 'B', 'Collision clock per site'],
    ['calls', 1, 'C', 'Three calls for the rematch'],
    ['league', 3, 'B', 'league rate of the other teams next to the Read tiles (or why there is none)'],
    ['track-record', 0, 'B', 'featured backtest line "k of K forecasts held" (featured matchups with a backtest only)'],
    ['self-switch', 1, 'B', '"Scout yourself" switch: the home team\'s own setups, readability and records (SPEC §2.2, §7.6)'],
  ],
  counters: [
    ['counter-card', 3, 'C', '3–5 counter cards'],
    ['outcome-bar', 2, 'C', 'outcome bars with Wilson intervals'],
    ['receipts', 1, 'C', 'receipts table per card'],
    ['your-call', 1, 'C', '"Your call · Cloud9 GC" box'],
    ['league', 1, 'C', 'league line under each counter\'s evidence (or why there is none)'],
    ['operator-window', 0, 'C', 'Operator card: first duels in 0–20 s, 20–40 s, later (when someone holds an Operator)'],
    ['own-habit', 1, 'C', '"Break your own habit" card: the home team\'s most forecastable habit with its receipts (or why there is none)'],
    ['replay-open', 1, 'C', '▶ on the receipts: opens the round replay (SPEC §2.8)'],
  ],
  backtest: [
    ['forecast-table', 1, 'C', 'forecast table'],
    ['forecast-row', 3, 'C', 'forecast rows with band, expected, actual, status'],
    ['what-changed', 1, 'C', '"What changed" list'],
    ['rounds-strip', 1, 'C', 'rounds strip'],
    ['model-check', 1, 'C', 'model-check (calibration) line'],
    ['frozen-hash', 1, 'C', 'frozen-brief hash and cut-off'],
    ['replay-open', 1, 'C', '▶ on each round of the strip: opens the round replay (SPEC §2.8)'],
  ],
  brief: [
    ['brief-page', 2, 'D', 'two print pages in the preview'],
    ['download-pdf', 1, 'D', 'Download PDF action'],
  ],
  method: [
    ['method', 1, 'D', 'Method page sections'],
  ],
};

/** Screens of the e2e run: tab screens, then the Method page and D's component sheet. */
export const SCREENS = ['board', 'counters', 'backtest', 'brief', 'method', 'kit'];
export const TAB_LABELS = ['Board', 'Counters', 'Backtest', 'Brief'];
/** Owner of a screen's generic failures (render, console, overflow). */
export const SCREEN_OWNER = { board: 'B', counters: 'C', backtest: 'C', brief: 'D', method: 'D', kit: 'D' };

/** Owner of a source path (SPEC §12 table), for build failures and stack traces. */
export function ownerOf(path) {
  const p = String(path).replaceAll('\\', '/');
  if (/src\/client\/map\/|src\/client\/screens\/board\/|src\/client\/styles\/map\.css|src\/client\/replay\//.test(p)) return 'B';
  if (/src\/shared\/(backtest|calls)\/|src\/client\/screens\/(counters|backtest)\//.test(p)) return 'C';
  if (/src\/client\/(app|ui|styles)\/|src\/client\/main\.tsx|src\/client\/screens\/(brief|method)\/|index\.html|tools\/pdf\.mjs/.test(p)) return 'D';
  if (/pipeline\/|src\/shared\/(metrics|stats|abilities)\/|tests\/fixtures\//.test(p)) return 'A';
  if (/src\/shared\/contract\/|vite\.config|tsconfig|package\.json/.test(p)) return 'lead';
  return '?';
}
