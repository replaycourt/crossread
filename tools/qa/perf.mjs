// Performance budget checks (owner: E; SPEC §11). Static: JS ≤ 180 KB gzip, featured first shards ≤ 400 KB gzip,
// every shard within budget, PDFs ≤ 1.5 MB with 2 pages. In headless Edge (shared fixed profile, GPU on): cold first
// view of the featured matchup at 50 Mbit/s < 2.0 s, tab and filter changes < 100 ms (Event Timing: input to next
// paint), map hover < 16 ms, map pan/zoom and round-clock playback at 60 fps with no layout shift.
// Checks whose UI is not built yet report "pending".
//
//   "$CONTROL_CAP" --heavy --limit 4G --timeout 15m -- node tools/qa/perf.mjs [--data real|fixture] [--no-build]
//       [--gl gpu|sw] [--runs 3] [--note "a sentence for the report"] [--report docs/qa/perf.md]
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT, openBrowser, serveDir, sleep } from '../lib/browser.mjs';
import { WORK, hashFor, prepareApp, stamp } from './setup.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def; };
const dataMode = opt('data', 'real');
const gl = opt('gl', 'gpu');
const note = opt('note', ''); // a sentence for the report, e.g. what a comparison run showed
const runs = Number(opt('runs', '3'));
const reportPath = resolve(ROOT, opt('report', dataMode === 'real' ? 'docs/qa/perf.md' : 'docs/qa/perf-fixture.md'));
const BUDGET = { jsGzipKB: 180, shardGzipKB: 400, firstViewMs: 2000, interactionMs: 100, hoverMs: 16, fps: 55, pdfMB: 1.5, pdfPages: 2 };

const rows = [];
const add = (id, target, value, status, detail = '') => { rows.push({ id, target, value, status, detail }); console.log(`  ${status.padEnd(7)} ${id}: ${value} (${target}) ${detail}`); };
const kb = (n) => Math.round(n / 102.4) / 10;
const list = (dir, re) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String).filter((f) => re.test(f)).map((f) => join(dir, f)) : []);

const app = await prepareApp({ data: dataMode, build: !args.includes('--no-build') });
const m = app.matchup;
console.log(`perf: ${dataMode} data, ${m.home} vs ${m.opp} on ${m.map}, gl ${gl}`);

// ---------------------------------------------------------------- static budgets
const js = list(join(app.dist, 'assets'), /\.js$/);
const jsGzip = js.reduce((s, f) => s + gzipSync(readFileSync(f), { level: 9 }).length, 0);
add('JS gzip (all chunks)', `≤ ${BUDGET.jsGzipKB} KB`, `${kb(jsGzip)} KB`, kb(jsGzip) <= BUDGET.jsGzipKB ? 'pass' : 'fail', `${js.length} file(s)`);
const css = list(join(app.dist, 'assets'), /\.css$/);
const fonts = list(join(app.dist, 'fonts'), /\.(woff2?|ttf|otf)$/);
add('CSS gzip / fonts', 'report', `${kb(css.reduce((s, f) => s + gzipSync(readFileSync(f)).length, 0))} KB / ${kb(fonts.reduce((s, f) => s + statSync(f).size, 0))} KB`, 'info', `${fonts.length} font file(s)`);
const shardFile = (team) => join(app.dist, 'data', 't', team, `${m.map}.json`);
for (const [who, team] of [['home', m.home], ['opponent', m.opp]]) {
  const f = shardFile(team);
  if (!existsSync(f)) { add(`first shard (${who} ${team}/${m.map})`, `≤ ${BUDGET.shardGzipKB} KB gzip`, 'missing', 'fail'); continue; }
  const g = gzipSync(readFileSync(f), { level: 9 }).length;
  add(`first shard (${who} ${team}/${m.map})`, `≤ ${BUDGET.shardGzipKB} KB gzip`, `${kb(g)} KB`, kb(g) <= BUDGET.shardGzipKB ? 'pass' : 'fail', `${kb(statSync(f).size)} KB raw`);
}
const shards = list(join(app.dist, 'data', 't'), /\.json$/).map((f) => gzipSync(readFileSync(f), { level: 6 }).length).sort((a, b) => a - b);
if (shards.length) {
  const over = shards.filter((g) => g > BUDGET.shardGzipKB * 1024).length;
  add('all shards gzip', `each ≤ ${BUDGET.shardGzipKB} KB`, `p50 ${kb(shards[shards.length >> 1])} · max ${kb(shards[shards.length - 1])} KB`, over ? 'fail' : 'pass', `${shards.length} shards, ${over} over budget`);
}
const pdfs = list(app.dist, /\.pdf$/);
if (pdfs.length) {
  for (const f of pdfs) {
    const buf = readFileSync(f);
    const pages = (buf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) ?? []).length;
    const mb = Math.round(buf.length / 104857.6) / 10;
    add(`PDF ${f.slice(app.dist.length + 1)}`, `≤ ${BUDGET.pdfMB} MB, ${BUDGET.pdfPages} pages`, `${mb} MB, ${pages} pages`, mb <= BUDGET.pdfMB && pages === BUDGET.pdfPages ? 'pass' : 'fail');
  }
} else add('pre-rendered PDFs', `≤ ${BUDGET.pdfMB} MB, ${BUDGET.pdfPages} pages`, 'none in the build', 'pending', 'tools/pdf.mjs (D) not run yet');

// ---------------------------------------------------------------- browser measurements
const srv = await serveDir(app.dist, { gzip: true });
const b = await openBrowser({ owner: 'E perf', gl, width: 1920, height: 1080 });
const readyExpr = (screen) => `(() => { const r = document.querySelector('[data-screen="${screen}"]'); return !!r && /^(ready|empty|thin)$/.test(r.getAttribute('data-state') || ''); })()`;
const median = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : NaN; };
try {
  await b.send('Network.setCacheDisabled', { cacheDisabled: true });
  // cold first view at 50 Mbit/s (6.25 MB/s down, 20 ms latency)
  await b.send('Network.emulateNetworkConditions', { offline: false, latency: 20, downloadThroughput: 6_250_000, uploadThroughput: 2_500_000 });
  const firstView = [];
  let hooked = true;
  let bytes = 0;
  for (let i = 0; i < runs; i++) {
    await b.goto('about:blank');
    let sum = 0;
    const off = b.on('Network.loadingFinished', (p) => { sum += p.encodedDataLength ?? 0; });
    const t0 = Date.now();
    await b.send('Page.navigate', { url: srv.base + 'index.html' + hashFor('board', m, { view: 'short' }) }); // what a visitor sees first
    hooked = await b.waitFor(`!!document.querySelector('[data-screen="board"]')`, 8000, 20);
    const ok = hooked ? await b.waitFor(readyExpr('board'), 15000, 10) : await b.waitFor('document.readyState === "complete"', 15000, 10);
    const ms = Date.now() - t0;
    await sleep(hooked ? 0 : 1500); // without the hook: let data requests finish, then take the last response end
    // paint after ready: the browser-side number is more exact than the CDP round trips
    const inPage = hooked
      ? await b.js(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(Math.round(performance.now())))))`)
      : await b.js(`Math.round(Math.max(performance.getEntriesByType('navigation')[0]?.loadEventEnd ?? 0, ...performance.getEntriesByType('resource').map((r) => r.responseEnd)))`);
    await sleep(300);
    off();
    bytes = sum;
    firstView.push(ok ? (hooked ? Math.min(ms, inPage) : inPage) : Infinity);
  }
  const fv = median(firstView);
  add('first view, featured Board, cold, 50 Mbit/s', `< ${BUDGET.firstViewMs} ms`, `${fv} ms`, !hooked ? 'pending' : fv < BUDGET.firstViewMs ? 'pass' : 'fail', `${hooked ? 'until [data-screen=board][data-state=ready] + 2 frames' : 'last response end (no data-screen hook yet)'}; median of ${runs}; ${kb(bytes)} KB transferred`);
  await b.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await b.send('Network.setCacheDisabled', { cacheDisabled: false });

  // interaction latency via Event Timing (input → next paint), page warm
  const timing = `window.__perfEv = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perfEv.push({ name: e.name, duration: e.duration, processing: e.processingEnd - e.processingStart }); }).observe({ type: 'event', durationThreshold: 16, buffered: false }); true`;
  await b.goto(srv.base + 'index.html' + hashFor('board', m));
  await b.waitFor(readyExpr('board'), 15000);
  await sleep(500);
  await b.js(timing);
  const tabTimes = [];
  for (const [k, screen] of [['2', 'counters'], ['3', 'backtest'], ['1', 'board'], ['2', 'counters'], ['1', 'board']]) {
    await b.js('window.__perfEv.length = 0; true');
    const t0 = Date.now();
    await b.key(k);
    const ok = await b.waitFor(hooked ? readyExpr(screen) : `location.hash.includes('#/${screen}')`, 5000, 5);
    await sleep(250);
    const ev = await b.js('window.__perfEv.filter((e) => e.name === "keydown" || e.name === "keyup")');
    // entries exist only above 16 ms; none = faster than that
    tabTimes.push(ok ? (ev.length ? Math.max(...ev.map((e) => e.duration)) : Math.min(16, Date.now() - t0)) : Infinity);
  }
  const tabMed = median(tabTimes);
  add('tab change (keys 1–4)', `< ${BUDGET.interactionMs} ms`, `median ${tabMed} ms, max ${Math.max(...tabTimes)} ms`, tabMed < BUDGET.interactionMs && Math.max(...tabTimes) < 2 * BUDGET.interactionMs ? 'pass' : 'fail', 'Event Timing duration (input → next paint); < 16 ms shows as 16');

  // filter change: Board round-filter chips
  await b.goto(srv.base + 'index.html' + hashFor('board', m));
  await b.waitFor(readyExpr('board'), 15000);
  await sleep(500);
  await b.js(timing);
  // the hook first; until it exists, the scope rail's buy chips by their labels
  const chipSel = `[...new Set([...document.querySelectorAll('[data-qa="round-filter"] :is(button, [role=radio], a)')].concat([...document.querySelectorAll('button')].filter((e) => /^(All buys|Full buy|Eco · force)/.test(e.innerText.trim()))))].filter((e) => !e.disabled && !e.classList.contains('disabled'))`;
  const chips = await b.js(`${chipSel}.length`);
  if (chips >= 2) {
    const filterTimes = [];
    for (let i = 0; i < 6; i++) {
      await b.js('window.__perfEv.length = 0; true');
      const xy = await b.js(`(() => { const e = ${chipSel}[${i % chips}]; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
      await b.click(xy[0], xy[1]);
      await sleep(400);
      const ev = await b.js('window.__perfEv.filter((e) => ["click", "pointerup", "pointerdown", "mousedown", "mouseup"].includes(e.name))');
      filterTimes.push(ev.length ? Math.max(...ev.map((e) => e.duration)) : 16);
    }
    const fm = median(filterTimes);
    add('filter change (round-filter chips)', `< ${BUDGET.interactionMs} ms`, `median ${fm} ms, max ${Math.max(...filterTimes)} ms`, fm < BUDGET.interactionMs ? 'pass' : 'fail', 'Event Timing, click → next paint');
  } else add('filter change (round-filter chips)', `< ${BUDGET.interactionMs} ms`, '-', 'pending', 'no [data-qa=round-filter] chips yet');

  // map hover: time from pointer move to the tooltip in the DOM + next frame
  const marker = await b.js(`(() => { const e = document.querySelector('[data-qa="setup-marker"], .map-markers .marker'); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)]; })()`);
  if (marker) {
    const hover = [];
    for (let i = 0; i < 5; i++) {
      await b.mouse('mouseMoved', 5, 5, 'none');
      await sleep(300);
      // from the pointer event to the frame after a VISIBLE tooltip exists (a hidden tooltip element may stay in the DOM)
      await b.js(`(() => {
        window.__hov = null; window.__hovT0 = null;
        const shown = () => [...document.querySelectorAll('[role=tooltip], [data-qa=tooltip], .map-tip')].some((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && Number(s.opacity) > 0.05; });
        if (shown()) { window.__hov = -1; return true; }
        document.addEventListener('pointermove', (e) => { if (window.__hovT0 === null) window.__hovT0 = e.timeStamp; }, { capture: true, once: true });
        new MutationObserver((l, o) => { if (window.__hovT0 !== null && shown()) { o.disconnect(); requestAnimationFrame(() => { window.__hov = performance.now() - window.__hovT0; }); } }).observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
        return true;
      })()`);
      if (await b.js('window.__hov === -1')) continue; // tooltip did not go away: no clean measurement
      await b.mouse('mouseMoved', marker[0], marker[1], 'none');
      await b.waitFor('window.__hov !== null', 1500, 5);
      const v = await b.js('window.__hov');
      if (v !== null) hover.push(Math.round(v * 10) / 10);
    }
    const hm = median(hover);
    add('map hover → tooltip', `< ${BUDGET.hoverMs} ms`, hover.length ? `median ${hm} ms` : 'no tooltip', hover.length && hm < BUDGET.hoverMs ? 'pass' : 'fail', `${hover.length}/5 hovers showed a tooltip; to the next frame`);
  } else add('map hover → tooltip', `< ${BUDGET.hoverMs} ms`, '-', 'pending', 'no [data-qa=setup-marker] yet');

  // map pan/zoom fps: drag + wheel over the map for ~2 s
  const mapBox = await b.js(`(() => { const e = document.querySelector('[data-qa="map"], .map-stage'); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2), Math.round(r.width), Math.round(r.height)]; })()`);
  const frames = `window.__fr = []; window.__frOn = true; (function tick(t) { window.__fr.push(t); if (window.__frOn) requestAnimationFrame(tick); })(performance.now()); true`;
  const frameStats = `(() => { window.__frOn = false; const f = window.__fr; const d = f.slice(1).map((v, i) => v - f[i]).filter((x) => x > 0); d.sort((a, b) => a - b); const fps = d.length ? 1000 / d[d.length >> 1] : 0; const long = d.filter((x) => x > 25).length; return { fps: Math.round(fps * 10) / 10, p95: Math.round((d[Math.floor(d.length * 0.95)] ?? 0) * 10) / 10, frames: d.length, long }; })()`;
  if (mapBox) {
    const points = await b.js(`window.__crMap?.points ?? null`);
    await b.js(frames);
    const [cx, cy, mw] = mapBox;
    await b.mouse('mouseMoved', cx, cy, 'none');
    await b.mouse('mousePressed', cx, cy, 'left', 1, 1);
    for (let i = 0; i < 60; i++) { await b.mouse('mouseMoved', cx + Math.round(Math.sin(i / 8) * mw * 0.2), cy + Math.round(Math.cos(i / 8) * 60), 'left', 1); await sleep(16); }
    await b.mouse('mouseReleased', cx, cy, 'left', 0, 1);
    for (let i = 0; i < 30; i++) { await b.mouse('mouseWheel', cx, cy, 'none', 0, 0, { deltaX: 0, deltaY: i < 15 ? -60 : 60 }); await sleep(16); }
    const st = await b.js(frameStats);
    add('map pan/zoom', `≥ 60 fps (${BUDGET.fps}+ measured)`, `${st.fps} fps (p95 frame ${st.p95} ms)`, st.fps >= BUDGET.fps ? 'pass' : 'fail', `${st.frames} frames, ${st.long} over 25 ms; points ${points ?? 'unknown (window.__crMap.points)'}; gl ${gl}`);
    await b.key('Escape');
  } else add('map pan/zoom', '≥ 60 fps', '-', 'pending', 'no [data-qa=map] yet');

  // round-clock playback: Space plays; fps and layout shift, in both views
  for (const view of ['full', 'short']) {
  await b.goto('about:blank');
  await b.goto(srv.base + 'index.html' + hashFor('board', m, { view }));
  await b.waitFor(readyExpr('board'), 15000);
  await sleep(500);
  if (await b.js(`!!document.querySelector('[data-qa="round-clock"], .clock-svg')`)) {
    await b.js(`window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: false }); document.activeElement?.blur?.(); true`);
    await b.js(frames);
    await b.key(' ');
    await sleep(3000);
    const st = await b.js(frameStats);
    await b.key(' ');
    const cls = await b.js('Math.round(window.__cls * 1000) / 1000');
    add(`round-clock playback, ${view} view`, `≥ 60 fps, CLS 0`, `${st.fps} fps, CLS ${cls}`, st.fps >= BUDGET.fps && cls < 0.01 ? 'pass' : 'fail', `${st.frames} frames, ${st.long} over 25 ms`);
  } else add(`round-clock playback, ${view} view`, '≥ 60 fps, CLS 0', '-', 'pending', 'no [data-qa=round-clock] yet');
  }
  const mem = b.treeMemoryMB();
  const heap = Math.round(((await b.send('Performance.getMetrics')).metrics.find((x) => x.name === 'JSHeapUsedSize')?.value ?? 0) / 1048576);
  add('memory after the runs', 'report', `JS heap ${heap} MB, browser tree ${mem?.privateMB ?? '?'} MB private`, 'info');
} catch (e) {
  add('harness', '-', String(e.message ?? e).slice(0, 300), 'fail');
} finally {
  await b.close();
  await srv.close();
}

mkdirSync(WORK, { recursive: true });
writeFileSync(join(WORK, `perf-${dataMode}.json`), JSON.stringify({ when: stamp(), dataMode, gl, matchup: m, rows }, null, 1));
const md = [
  `# Performance budget (${dataMode} data)`,
  '',
  `Written by \`tools/qa/perf.mjs\` (owner E), ${stamp()}, against SPEC §11. Build in \`<project>/.tmp/cr-dist-E\`, served gzip-encoded from 127.0.0.1; headless Edge (gl ${gl}) on the dev node; matchup ${m.home} vs ${m.opp} on ${m.map}. "pending" = the UI part is not built yet.`,
  '',
  '| Check | Target | Measured | Status | Note |',
  '|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.id} | ${r.target} | ${r.value} | ${r.status} | ${String(r.detail).replace(/\|/g, '\\|')} |`),
  '',
  'Pipeline run times (§11: full corpus ≤ 20 min, Cloud9 scope ≤ 12 min on a runner) are A\'s measurements: docs/qa/pipeline-m1.md.',
  '',
  ...(note ? [note, ''] : []),
];
writeFileSync(reportPath, md.join('\n'));
const fails = rows.filter((r) => r.status === 'fail').length;
console.log(`perf: ${rows.filter((r) => r.status === 'pass').length} pass, ${fails} fail, ${rows.filter((r) => r.status === 'pending').length} pending → ${reportPath}`);
process.exit(fails ? 1 : 0);
