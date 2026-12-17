# Performance budget (real data)

Written by `tools/qa/perf.mjs` (owner E), 2026-12-17 14:09, against SPEC §11. Build in `ideas/.tmp/cr-dist-E`, served gzip-encoded from 127.0.0.1; headless Edge (gl gpu) on the dev node; matchup 3429 vs 52324 on haven. "pending" = the UI part is not built yet.

| Check | Target | Measured | Status | Note |
|---|---|---|---|---|
| JS gzip (all chunks) | ≤ 180 KB | 69.8 KB | pass | 11 file(s) |
| CSS gzip / fonts | report | 11.8 KB / 331 KB | info | 12 font file(s) |
| first shard (home 3429/haven) | ≤ 400 KB gzip | 34 KB | pass | 204 KB raw |
| first shard (opponent 52324/haven) | ≤ 400 KB gzip | 101 KB | pass | 644.5 KB raw |
| all shards gzip | each ≤ 400 KB | p50 24.6 · max 139.3 KB | pass | 439 shards, 0 over budget |
| pre-rendered PDFs | ≤ 1.5 MB, 2 pages | none in the build | pending | tools/pdf.mjs (D) not run yet |
| first view, featured Board, cold, 50 Mbit/s | < 2000 ms | 1685 ms | pending | last response end (no data-screen hook yet); median of 3; 365.7 KB transferred |
| tab change (keys 1–4) | < 100 ms | median 56 ms, max 72 ms | pass | Event Timing duration (input → next paint); < 16 ms shows as 16 |
| filter change (round-filter chips) | < 100 ms | median 40 ms, max 48 ms | pass | Event Timing, click → next paint |
| map hover → tooltip | < 16 ms | median 3.2 ms | pass | 5/5 hovers showed a tooltip; to the next frame |
| map pan/zoom | ≥ 60 fps (55+ measured) | 59.9 fps (p95 frame 16.8 ms) | pass | 244 frames, 12 over 25 ms; points unknown (window.__crMap.points); gl gpu |
| round-clock playback | ≥ 60 fps, CLS 0 | 30 fps, CLS 0 | fail | 105 frames, 58 over 25 ms |
| memory after the runs | report | JS heap 10 MB, browser tree 233 MB private | info |  |

Pipeline run times (§11: full corpus ≤ 20 min, Cloud9 scope ≤ 12 min on a runner) are A's measurements: docs/qa/pipeline-m1.md.
