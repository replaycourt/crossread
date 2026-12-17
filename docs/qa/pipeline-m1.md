# Pipeline M1: progress and checks (14 Dec 2026)

Counts only (SPEC §10). Runs: `npm run prep -- --data <STL_DATA_DIR> --scope cloud9` (hosted scope, into the git-ignored
`public/data/`) and `--scope all` (whole corpus, into `ideas/.tmp/`), dev node, 4 worker threads, starter `af23558`.
Every M1 item of SPEC §12.1 / PLAN.md for agent A is in place; the contract is `0.2.0-m1` (freeze candidate).

## Status per item

| Item | State | Evidence |
|---|---|---|
| Sides after round 12 | done | 2 maps showed the first-half sides in the round-13 barrier-drop state while round 14 had swapped: round 13 now takes the swapped sides (`staleSidesFixed`). The third map (a played round without a win event, dropped as abandoned) keeps the state's sides; only its round numbers after round 11 are one off. |
| Geometry | done | 13 maps; outlines from 0.5 m occupancy of recorded positions (barrier-drop players, kills, damage, casts, plants), dilate 1.5 m, close 1 m, marching squares, 0.3 m simplification, holes kept; callouts and sites from valorant-api (committed subset `pipeline/maps/vapi-maps.json`, refreshed by `tools/fetch-vapi-maps.ts`). Summit has 3 series only: wider smoothing (3 m), `outlineSeries` lets the app label it thin. |
| Zones, plant sites | done | `src/shared/metrics/zones.ts`: nearest callout → zone "A Long"; plant site = nearest A/B/C callout, `?` within 5 m. |
| Buy types | done, thresholds kept | Team loadout at the barrier drop, non-pistol rounds (Cloud9 scope): a valley at 5,000–7,500 confirms eco < 5,000; 20,000 sits on the rising flank of the full-buy mode (17,500–19,999: 2,036 team-rounds, 6 %). Shares: pistol 3,150 · eco 1,502 · force 6,606 · full 21,550 team-rounds. Revisit with win rates in phase C. |
| Supplement join | done | Whole corpus: 1,397,503 of 1,403,495 feed casts joined (99.6 %); 113,918 supplement lines `in_grid: false` (not used yet). Sampling rate measured per series: 762 series 5 Hz, 94 at 1 Hz, 1 without supplement. **12 VCT Americas 2025 series are 5 Hz** (the README says all 1 Hz). |
| Ability catalogue | done | `src/shared/abilities/catalogue.ts`: all 111 ability ids of the corpus with official name, agent, slot and kind (thrown 31, bolt 3, placed 14, wall 17, map-targeted 13, self 22, travelling 11); 12 calibrate themselves, 22 borrow. Wall lengths and placement distances are estimates (Junie J2 audit planned). |
| Landing calibration 5 Hz and 1 Hz, model card | done | Pairs = first ability damage per cast and victim (same round, ≤ 20 s, supplement quality ok); series-grouped 10-fold hold-out. `data/model-card.json`: 84 entries. |
| Baselines | done | `data/baselines/<map>.json` per circuit × patch major × side: first kill, Operator, plants per site, no-plant defence wins, utility habits (agent, ability, zone, phase) with n ≥ 3. Ranking only. |
| Shards + contract tests | done | 439 team-map shards (Cloud9 scope) / 1,103 (all); every usable map sharded; gzip p50 25 KB, p90 64 KB, max 139 KB (all: 186 KB) against the 400 KB budget; writer refuses forbidden keys and UUIDs; `validateShard` checks enums, indices, column lengths, date order. Fixture tests check structure, nicknames, no fixture event/game ids, budget. |
| Hero numbers | done | `pipeline/hero.test.ts` (runs with `STL_DATA_DIR`): 22 rounds, 9–13, Cloud9 GC attack half 3–9, FlyQuest Red first kill in 10 of 12 attack rounds, 7 training Haven maps in FlyQuest Red's era (one from a GRID-flagged session). |

## Landing model (whole corpus, hold-out error in m)

| Ability | 5 Hz pairs · series | P50 / P80 | at the caster P50 | 1 Hz pairs · series | P50 / P80 |
|---|---|---|---|---|---|
| hot-hands | 894 · 155 | 5.1 / 7.6 | 20.4 | (< 30 pairs: borrows 5 Hz) | |
| snake-bite | 5,867 · 578 | 6.7 / 11.0 | 22.0 | 798 · 78 | 8.0 / 13.3 |
| nanoswarm | 1,378 · 345 | 6.9 / 11.7 | 21.5 | 136 · 37 | 7.9 / 13.9 |
| shock-bolt | 4,946 · 617 | 6.9 / 13.5 | 21.6 | 752 · 80 | 8.3 / 13.9 |
| paint-shells | 5,330 · 511 | 8.6 / 13.5 | 23.7 | 725 · 60 | 9.1 / 14.6 |
| frag-ment | 1,100 · 262 | 5.3 / 9.1 | 19.8 | 179 · 44 | 6.0 / 10.2 |
| incendiary | 937 · 189 | 6.5 / 11.2 | 23.9 | 120 · 28 | 10.0 / 15.5 |
| aftershock | 810 · 319 | 5.8 / 10.4 | 20.1 | 144 · 53 | 6.8 / 11.1 |

The corpus confirms the sample (DATA §10: 6.5–9.4 m P50, 10.7–13.5 m P80) and adds own 1 Hz calibrations, about 1 m
worse than 5 Hz. Casts in the Cloud9-scope shards by method: calibrated 56,454 · borrowed 104,942 · placed 83,831 ·
wall 51,113 · none 246,442 (map-targeted, self, travelling, uncalibrated).

## Throughput

| Run | Series · usable maps | Wall time | Output |
|---|---|---|---|
| prep, Cloud9 scope | 319 · 781 | 96–104 s (pool 85–93 s) | 81 MB JSON in `public/data/` |
| prep, whole corpus | 857 · 2,047 | 235 s (pool 205 s) | 204 MB JSON |

## Tests

`npm test`: 76 tests, 75 pass, 1 skipped without `STL_DATA_DIR` (hero numbers; passes with it). New on fixtures:
supplement join, calibration pairing along the heading, estimator per kind (calibrated, borrowed, 1 Hz fallback,
placed, wall, none), shards, baselines, occupancy, zones, geometry (17), catalogue (8).

## Open (for the M1 freeze on Mon 21 Dec)

- Contract review by B, C, D (`agents` in games, optional aim fields, `outlineSeries`, model card, baselines).
- Summit outline from 3 series is a blob; decide whether to show it with a "thin" label or fall back to sites only.
- `in_grid: false` supplement casts (8 % of lines) are not used; decide in phase C whether buy-phase utility needs them.
