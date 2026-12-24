# Performance budget (real data)

Written by `tools/qa/perf.mjs` (owner E), 2026-12-24 12:38, against SPEC §11. Build in `<project>/.tmp/cr-dist-E`, served gzip-encoded from 127.0.0.1; headless Edge (gl gpu) on the dev node; matchup 3429 vs 52324 on haven. "pending" = the UI part is not built yet.

| Check | Target | Measured | Status | Note |
|---|---|---|---|---|
| JS gzip (all chunks) | ≤ 180 KB | 118.1 KB | pass | 21 file(s) |
| CSS gzip / fonts | report | 21.3 KB / 331 KB | info | 12 font file(s) |
| first shard (home 3429/haven) | ≤ 400 KB gzip | 34.1 KB | pass | 204.1 KB raw |
| first shard (opponent 52324/haven) | ≤ 400 KB gzip | 101 KB | pass | 644.8 KB raw |
| all shards gzip | each ≤ 400 KB | p50 18.2 · max 139.3 KB | pass | 558 shards, 0 over budget |
| pre-rendered PDFs | ≤ 1.5 MB, 2 pages | none in the build | pending | tools/pdf.mjs (D) not run yet |
| first view, featured Board, cold, 50 Mbit/s | < 2000 ms | 688 ms | pass | until [data-screen=board][data-state=ready] + 2 frames; median of 3; 502.9 KB transferred |
| tab change (keys 1–4) | < 100 ms | median 128 ms, max 184 ms | fail | Event Timing duration (input → next paint); < 16 ms shows as 16 |
| filter change (round-filter chips) | < 100 ms | median 88 ms, max 112 ms | pass | Event Timing, click → next paint |
| map hover → tooltip | < 16 ms | median 6.9 ms | pass | 5/5 hovers showed a tooltip; to the next frame |
| map pan/zoom | ≥ 60 fps (55+ measured) | 59.9 fps (p95 frame 50.1 ms) | pass | 271 frames, 31 over 25 ms; points 875; gl gpu |
| round-clock playback, full view | ≥ 60 fps, CLS 0 | 59.9 fps, CLS 0 | pass | 128 frames, 35 over 25 ms |
| round-clock playback, short view | ≥ 60 fps, CLS 0 | 59.9 fps, CLS 0 | pass | 141 frames, 32 over 25 ms |
| memory after the runs | report | JS heap 38 MB, browser tree 351 MB private | info |  |

Pipeline run times (§11: full corpus ≤ 20 min, Cloud9 scope ≤ 12 min on a runner) are A's measurements: docs/qa/pipeline-m1.md.
