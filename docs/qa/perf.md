# Performance budget (real data)

Written by `tools/qa/perf.mjs` (owner E), 2026-12-24 12:48, against SPEC §11. Build in `<project>/.tmp/cr-dist-E`, served gzip-encoded from 127.0.0.1; headless Edge (gl gpu) on the dev node; matchup 3429 vs 52324 on haven. "pending" = the UI part is not built yet.

| Check | Target | Measured | Status | Note |
|---|---|---|---|---|
| JS gzip (all chunks) | ≤ 180 KB | 118.2 KB | pass | 21 file(s) |
| CSS gzip / fonts | report | 21.3 KB / 331 KB | info | 12 font file(s) |
| first shard (home 3429/haven) | ≤ 400 KB gzip | 34.1 KB | pass | 204.1 KB raw |
| first shard (opponent 52324/haven) | ≤ 400 KB gzip | 101 KB | pass | 644.8 KB raw |
| all shards gzip | each ≤ 400 KB | p50 18.2 · max 139.3 KB | pass | 558 shards, 0 over budget |
| pre-rendered PDFs | ≤ 1.5 MB, 2 pages | none in the build | pending | tools/pdf.mjs (D) not run yet |
| first view, featured Board, cold, 50 Mbit/s | < 2000 ms | 754 ms | pass | until [data-screen=board][data-state=ready] + 2 frames; median of 3; 502.9 KB transferred |
| tab change (keys 1–4) | < 100 ms | median 144 ms, max 176 ms | fail | Event Timing duration (input → next paint); < 16 ms shows as 16 |
| filter change (round-filter chips) | < 100 ms | median 64 ms, max 80 ms | pass | Event Timing, click → next paint |
| map hover → tooltip | < 16 ms | median 5.3 ms | pass | 5/5 hovers showed a tooltip; to the next frame |
| map pan/zoom | ≥ 60 fps (55+ measured) | 59.9 fps (p95 frame 50 ms) | pass | 288 frames, 41 over 25 ms; points 875; gl gpu |
| round-clock playback, full view | ≥ 60 fps, CLS 0 | 59.9 fps, CLS 0 | pass | 126 frames, 48 over 25 ms |
| round-clock playback, short view | ≥ 60 fps, CLS 0 | 59.9 fps, CLS 0 | pass | 142 frames, 31 over 25 ms |
| memory after the runs | report | JS heap 23 MB, browser tree 358 MB private | info |  |

Pipeline run times (§11: full corpus ≤ 20 min, Cloud9 scope ≤ 12 min on a runner) are A's measurements: docs/qa/pipeline-m1.md.

Tab change on this machine, 24 Dec: the build of 18 Dec (6f93d03, 48 ms then) and the build of 24 Dec (0e74e88) were measured in turn, four rounds each, Event Timing of the keys: Counters median 148 against 136 ms, Board 120 against 128 ms, Backtest 56 against 56 ms. Both builds miss the 100 ms budget today, which points to the machine rather than to the short view, filters and Operator profile added in between.
