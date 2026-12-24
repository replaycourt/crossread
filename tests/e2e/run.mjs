// CROSSREAD end-to-end run (owner: E; SPEC §10 "UI"): builds the app, serves it with synthetic fixture data (or the
// local real data), opens every screen in ONE headless Edge on the shared fixed profile at each size and checks:
// renders, no console errors / exceptions / failed requests, no NaN/undefined in text, no sideways overflow, clipped
// text, WCAG AA contrast, basic a11y, the regions the SPEC names (QA hooks), routes, tabs (click + keys 1–4), picker,
// round-clock keys, the missing-team state. Screenshots go to <project>/.tmp/shots-crossread/e2e-<data>/.
//
//   "$CONTROL_CAP" --heavy --limit 4G --timeout 15m -- node tests/e2e/run.mjs [--data fixture|real] [--no-build]
//       [--sizes 1920x1080,1366x768,2560x1440] [--dev <port>] [--report docs/qa/e2e.md] [--screens board,counters]
//
// --dev <port> checks a running dev server instead of a build (each agent's own port; E: 5184). Exit 1 on any 'fail'.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOT, openBrowser, serveDir, sleep } from '../../tools/lib/browser.mjs';
import { SHOTS_TMP, WORK, hashFor, pickMatchup, prepareApp, stamp } from '../../tools/qa/setup.mjs';
import { REGIONS, SCREENS, SCREEN_OWNER, TAB_LABELS, ownerOf } from './expectations.mjs';
import { installProbe } from './probe.mjs';
import { scanDist } from '../../tools/qa/leak-guard.ts';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def; };
const dataMode = opt('data', 'fixture');
const sizes = opt('sizes', '1920x1080,1366x768').split(',').map((s) => s.split('x').map(Number));
const screens = opt('screens', SCREENS.join(',')).split(',');
const devPort = opt('dev', null);
const reportPath = resolve(ROOT, opt('report', dataMode === 'real' ? 'docs/qa/e2e-real.md' : 'docs/qa/e2e.md'));
const shotsDir = join(SHOTS_TMP, `e2e-${dataMode}`);

const results = [];
const add = (r) => { results.push(r); if (r.status === 'fail') console.log(`  FAIL ${r.id} [${r.owner}] ${r.detail ?? ''}`); };
const meta = { when: stamp(), data: dataMode, sizes: sizes.map(([w, h]) => `${w}x${h}`), build: 'ok', matchup: null, browser: null };

let base;
let srv = null;
let app;
try {
  if (devPort) {
    base = `http://127.0.0.1:${devPort}/`;
    const index = await (await fetch(base + 'data/index.json')).json();
    app = { index, matchup: pickMatchup(index), data: 'dev server' };
  } else {
    app = await prepareApp({ data: dataMode, build: !args.includes('--no-build') });
    srv = await serveDir(app.dist, { gzip: true });
    base = srv.base;
  }
} catch (e) {
  meta.build = String(e.message ?? e).slice(0, 1500);
  const files = [...new Set((String(e.output ?? e.message).match(/(?:src|pipeline|tools|tests)[\\/][\w\\/.-]+\.(?:tsx?|mjs|css)/g) ?? []))];
  const owners = [...new Set(files.map(ownerOf))].join('/') || '?';
  add({ id: 'build', screen: '-', size: '-', status: 'fail', owner: owners, detail: `build or data preparation failed in ${files.slice(0, 3).join(', ') || 'unknown files'} (see report)` });
  writeReport();
  process.exit(1);
}
meta.matchup = app.matchup;
const m = app.matchup;
console.log(`e2e: ${dataMode} data, matchup ${m.home} vs ${m.opp} on ${m.map}, ${base}`);

const b = await openBrowser({ owner: 'E e2e', width: sizes[0][0], height: sizes[0][1] });
const PROBE = `(${installProbe.toString()})()`;
const probe = async () => { await b.js(PROBE); };
const q = (expr) => b.js(`window.__crqa.${expr}`);

/** Fresh load of a route: about:blank first so each screen is a cold document with its own console. */
async function open(hash) {
  await b.goto('about:blank');
  b.clearLogs();
  await b.goto(base + 'index.html' + hash, { ms: 30000 });
  await probe();
}

async function waitReady(screen) {
  const hasRoot = await b.waitFor(`!!document.querySelector('[data-screen="${screen}"]')`, 4000);
  if (hasRoot) {
    const ok = await b.waitFor(`/^(ready|empty|missing|error|thin)$/.test(document.querySelector('[data-screen="${screen}"]').getAttribute('data-state') || '')`, 20000);
    await sleep(300);
    return ok ? await q(`state(${JSON.stringify(screen)})`) : 'timeout';
  }
  await sleep(1500); // no hook yet: give data a moment
  return 'no-hook';
}

try {
  meta.browser = (await b.send('Browser.getVersion')).product;
  for (const [w, h] of sizes) {
    const size = `${w}x${h}`;
    await b.setSize(w, h);
    console.log(`size ${size}`);
    for (const screen of screens) {
      await open(hashFor(screen, m));
      const state = await waitReady(screen);
      const facts = await q(`facts(${JSON.stringify(screen)})`);
      const owner = SCREEN_OWNER[screen] ?? 'D';
      const id = (s) => `${screen}.${s}`;
      const errs = b.errors();
      add({ id: id('state'), screen, size, owner, status: state === 'error' || state === 'timeout' ? 'fail' : state === 'no-hook' ? 'pending' : 'pass', detail: `data-state ${state}` });
      add({ id: id('renders'), screen, size, owner, status: facts.rootFound && facts.rootHeight > 100 && facts.textLength > 20 ? 'pass' : 'fail', detail: `root ${facts.rootFound ? 'found' : 'missing'}, ${facts.rootHeight}px tall, ${facts.textLength} chars` });
      add({ id: id('console'), screen, size, owner, status: errs.length ? 'fail' : 'pass', detail: errs.length ? errs.slice(0, 3).join(' | ') : '0 errors' });
      add({ id: id('text-tokens'), screen, size, owner, status: facts.badTokens.length ? 'fail' : 'pass', detail: facts.badTokens.length ? `shows ${facts.badTokens.join(', ')}` : 'no NaN/undefined/null' });
      add({ id: id('overflow-x'), screen, size, owner: 'D', status: facts.overflowX > 1 ? 'fail' : 'pass', detail: facts.overflowX > 1 ? `page is ${facts.overflowX}px wider than the viewport` : 'fits' });
      add({ id: id('clipped-text'), screen, size, owner, status: facts.clipped.length ? 'fail' : 'pass', detail: facts.clipped.length ? `${facts.clipped.length} clipped: ${facts.clipped.slice(0, 3).join(' ; ')}` : 'none' });
      add({ id: 'shell.title', screen, size, owner: 'D', status: /CROSSREAD/.test(facts.title) ? 'pass' : 'fail', detail: facts.title });
      add({ id: 'shell.disclosure', screen, size, owner: 'D', status: /GRID/.test(facts.footerText) && /Riot/.test(facts.footerText) ? 'pass' : 'fail', detail: facts.footerText ? 'footer names GRID and Riot' : 'no footer' });
      add({ id: 'shell.disclosure-readable', screen, size, owner: 'D', status: facts.footerCut.length ? 'fail' : 'pass', detail: facts.footerCut.length ? `disclosure cut off (ellipsis/hidden overflow) in ${facts.footerCut[0]}: the trademark and "Not endorsed" sentences are not visible (SPEC §8.4)` : 'disclosure fully visible' });
      const tabTexts = facts.tabs.map((t) => t.text);
      const tabsOk = TAB_LABELS.every((l) => tabTexts.some((t) => t.includes(l)));
      const current = facts.tabs.filter((t) => t.current).map((t) => t.text);
      add({ id: 'shell.tabs', screen, size, owner: 'D', status: tabsOk && ((screen === 'method' || screen === 'kit') || current.some((t) => t.toLowerCase().includes(screen))) ? 'pass' : 'fail', detail: `tabs [${tabTexts.join(', ')}], current [${current.join(', ')}]` });
      // regions from the SPEC (QA hooks)
      const hooks = await q(`hooks(${JSON.stringify(screen)})`);
      for (const [name, min, regOwner, what] of [...(screen === 'board' ? REGIONS.shell : []), ...(REGIONS[screen] ?? [])]) {
        const n = await q(`qaCount(${JSON.stringify(name)})`);
        // thin data: no setup passes the ranked rule, and the map says so instead of showing markers
        const none = name === 'setup-marker' && n === 0 ? await q(`qaCount('setup-none')`) : 0;
        // a screen in its designed empty state (e.g. nothing backtestable on fixtures) has no regions to check
        const status = n >= min || none ? 'pass' : state === 'empty' ? 'n/a' : hooks === 0 ? 'pending' : 'fail';
        add({ id: id(`region.${name}`), screen, size, owner: regOwner, status, detail: none ? `${what}: none ranks, the map states why` : status === 'n/a' ? `${what}: screen shows its empty state` : `${what}: ${n} visible (need ${min})` });
      }
      // honesty: KPI tiles and calls carry n/N
      if (screen === 'board') {
        const tiles = await q(`qaText('kpi-tile')`);
        if (tiles.length) {
          // a tile below the display minimum shows "–" with its reason ("fewer than k rounds") instead of a rate
          const bad = tiles.filter((t) => !/fewer than \d+ rounds/.test(t) && (!/\d+\s*(\/|of)\s*\d+/.test(t) || !/CI|\d\s?[–-]\s?\d/.test(t)));
          add({ id: id('tiles-nN-ci'), screen, size, owner: 'B', status: bad.length ? 'fail' : 'pass', detail: bad.length ? `${bad.length} tile(s) without n/N or interval` : `${tiles.length} tiles with n/N and interval` });
        }
        const calls = await q(`qaText('call')`);
        if (calls.length) {
          const bad = calls.filter((t) => (t.match(/\d+\s*\/\s*\d+/g) ?? []).length < 2);
          add({ id: id('calls-two-nN'), screen, size, owner: 'C', status: bad.length ? 'fail' : calls.length > 3 ? 'fail' : 'pass', detail: `${calls.length} call(s), ${bad.length} without both n/N` });
        }
        const cv = await q(`canvases('[data-qa="map"], .map-stage')`);
        if (cv.total) add({ id: id('map-painted'), screen, size, owner: 'B', status: cv.painted === cv.total ? 'pass' : 'fail', detail: `${cv.painted}/${cv.total} map canvases painted` });
      }
      if (screen === 'counters') {
        const has = await b.js(`!!document.querySelector('[data-qa="counter-card"]:not([data-empty]) #ct-operator')`);
        const rows = await q(`qaCount('operator-window')`);
        add({ id: id('operator-profile'), screen, size, owner: 'C', status: !has ? 'n/a' : rows === 3 ? 'pass' : 'fail', detail: has ? `${rows} of 3 clock windows on the Operator card` : 'nobody holds an Operator on this data' });
      }
      const overlap = await q(`overlapText()`);
      const oOwner = overlap.count && /topbar|footer|header/.test(overlap.first[0] ?? '') ? 'D' : owner;
      add({ id: id('text-overlap'), screen, size, owner: oOwner, status: overlap.count ? 'fail' : 'pass', detail: overlap.count ? `${overlap.count} overlapping text pair(s): ${overlap.first.slice(0, 2).join(' ; ')}` : `${overlap.boxes} text boxes, none overlap` });
      const contrast = await q(`contrast()`);
      const cOwner = !contrast.failed || /topbar|footer|header/.test(contrast.worst[0]?.el ?? '') ? 'D' : owner;
      add({ id: id('contrast-AA'), screen, size, owner: cOwner, status: contrast.failed ? 'fail' : 'pass', detail: contrast.failed ? `${contrast.failed}/${contrast.checked} text elements under AA; worst ${contrast.worst.slice(0, 3).map((x) => `${x.ratio}:1 "${x.text}" ${x.el}`).join(' ; ')}` : `${contrast.checked} text elements pass` });
      if (w === sizes[0][0] && h === sizes[0][1]) {
        const a = await q('a11y()');
        const bad = a.unnamedCount + a.noAlt + a.noLabelCount;
        add({ id: id('a11y-basic'), screen, size, owner: 'D', status: bad || a.lang !== 'en' ? 'fail' : 'pass', detail: `unnamed controls ${a.unnamedCount}${a.unnamed.length ? ` (${a.unnamed.slice(0, 2).join(' ; ')})` : ''}, img without alt ${a.noAlt}, unlabeled inputs ${a.noLabelCount}, large SVG without name ${a.largeSvgWithoutName}, lang ${a.lang}` });
      }
      await b.screenshot(join(shotsDir, size, `${screen}.png`));
      console.log(`  ${screen}: ${state}, ${errs.length} errors`);
    }
  }

  // ---------------------------------------------------------------- interactions (first size)
  const [w0, h0] = sizes[0];
  const size = `${w0}x${h0}`;
  await b.setSize(w0, h0);
  await open(hashFor('board', m));
  await waitReady('board');
  const screenOf = () => b.js(`location.hash.replace(/^#\\/?/, '').split('?')[0] || 'board'`);
  // keys 1–4
  const keyed = [];
  for (const [i, target] of [[2, 'counters'], [3, 'backtest'], [4, 'brief'], [1, 'board']]) {
    await b.js('document.activeElement && document.activeElement.blur && document.activeElement.blur(); true');
    await b.key(String(i));
    await b.waitFor(`location.hash.replace(/^#\\/?/, '').split('?')[0] === '${target}'`, 3000);
    keyed.push(`${i}→${await screenOf()}`);
  }
  add({ id: 'nav.keys-1-4', screen: 'shell', size, owner: 'D', status: keyed.join(' ') === '2→counters 3→backtest 4→brief 1→board' ? 'pass' : 'fail', detail: keyed.join(' ') });
  const params = await b.js('Object.fromEntries(new URLSearchParams(location.hash.split("?")[1] || ""))');
  add({ id: 'nav.state-in-hash', screen: 'shell', size, owner: 'D', status: params.home === m.home && params.opp === m.opp && params.map === m.map ? 'pass' : 'fail', detail: `after tab keys: home=${params.home} opp=${params.opp} map=${params.map}` });
  // tab clicks
  const clicked = [];
  for (const [label, target] of [['Counters', 'counters'], ['Backtest', 'backtest'], ['Board', 'board']]) {
    const xy = await b.js(`(() => { const t = [...document.querySelectorAll('nav a, nav button, [role=tab]')].find((e) => e.innerText.includes(${JSON.stringify(label)})); if (!t) return null; const r = t.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (xy) { await b.click(Math.round(xy[0]), Math.round(xy[1])); await b.waitFor(`location.hash.includes('#/${target}')`, 3000); }
    clicked.push(`${label}→${await screenOf()}`);
  }
  add({ id: 'nav.tab-clicks', screen: 'shell', size, owner: 'D', status: clicked.join(' ') === 'Counters→counters Backtest→backtest Board→board' ? 'pass' : 'fail', detail: clicked.join(' ') });
  await probe();
  await waitReady('board');
  // picker
  if (await q(`qaCount('matchup')`)) {
    await b.clickSelector('[data-qa="matchup"]');
    const opened = await b.waitFor(`window.__crqa.qaCount('picker') > 0`, 3000);
    const rows = opened ? await q(`qaCount('picker-team')`) : 0;
    await b.key('Escape');
    const closed = await b.waitFor(`window.__crqa.qaCount('picker') === 0`, 3000);
    add({ id: 'picker.open-close', screen: 'shell', size, owner: 'D', status: opened && closed && rows > 0 ? 'pass' : 'fail', detail: `opened ${opened}, ${rows} team rows, Esc closed ${closed}` });
  } else add({ id: 'picker.open-close', screen: 'shell', size, owner: 'D', status: 'pending', detail: 'no [data-qa=matchup] yet' });
  // round clock: ←/→ move the window (t in the hash), Space plays
  if (await q(`count('[data-qa="round-clock"], .clock-svg')`)) {
    const t0 = await b.js('new URLSearchParams(location.hash.split("?")[1] || "").get("t")');
    await b.js('document.activeElement && document.activeElement.blur && document.activeElement.blur(); true');
    await b.key('ArrowRight');
    await sleep(300);
    const t1 = await b.js('new URLSearchParams(location.hash.split("?")[1] || "").get("t")');
    add({ id: 'board.clock-arrows', screen: 'board', size, owner: 'B', status: t1 !== t0 ? 'pass' : 'fail', detail: `t ${t0} → ${t1} after ArrowRight` });
    await q('startCls()');
    await b.key(' ');
    await sleep(1500);
    const playing = await b.js(`(() => { const p = document.querySelector('[data-qa="round-clock-play"], .clock-play'); return p ? p.getAttribute('aria-pressed') : null; })()`);
    const t2 = await b.js('new URLSearchParams(location.hash.split("?")[1] || "").get("t")');
    await b.key(' ');
    const cls = await q('cls()');
    add({ id: 'board.clock-play', screen: 'board', size, owner: 'B', status: (playing === 'true' || t2 !== t1) && cls < 0.1 ? 'pass' : 'fail', detail: `Space: aria-pressed ${playing}, t ${t1} → ${t2}, layout shift ${cls}` });
  } else add({ id: 'board.clock-arrows', screen: 'board', size, owner: 'B', status: 'pending', detail: 'no [data-qa=round-clock] yet' });
  // map hover tooltip
  const marker = await q(`centerOf('[data-qa="setup-marker"], .map-markers .marker')`);
  if (marker) {
    await b.mouse('mouseMoved', marker[0], marker[1], 'none');
    const tip = await b.waitFor(`window.__crqa.count('[role=tooltip], [data-qa=tooltip], .map-tip') > 0`, 1500);
    add({ id: 'board.map-tooltip', screen: 'board', size, owner: 'B', status: tip ? 'pass' : 'fail', detail: tip ? 'tooltip on setup marker' : 'no tooltip within 1.5 s' });
  } else if (await q(`qaCount('setup-none')`)) {
    add({ id: 'board.map-tooltip', screen: 'board', size, owner: 'B', status: 'n/a', detail: 'no setup ranks on this data (the map states why); covered by the real-data run' });
  } else add({ id: 'board.map-tooltip', screen: 'board', size, owner: 'B', status: 'pending', detail: 'no [data-qa=setup-marker] yet' });
  // "Scout yourself": the switch swaps the roles (the Board's data-self) and back
  if (await q(`qaCount('self-switch')`)) {
    b.clearLogs();
    await b.clickSelector('[data-qa="self-switch"]');
    const on = await b.waitFor(`document.querySelector('[data-screen="board"]')?.dataset.self === '1' && /^(ready|thin)$/.test(document.querySelector('[data-screen="board"]').dataset.state)`, 5000);
    const read = on ? await q(`qaCount('the-read')`) : 0;
    const tile = on ? await q(`qaCount('readability')`) : 0;
    await b.clickSelector('[data-qa="self-switch"]');
    const off = await b.waitFor(`!document.querySelector('[data-screen="board"]')?.dataset.self`, 5000);
    add({ id: 'board.self-switch', screen: 'board', size, owner: 'B', status: on && off && read && tile && !b.errors().length ? 'pass' : 'fail', detail: `on ${on}, The Read ${read}, readability tile ${tile}, back off ${off}, ${b.errors().length} errors` });
  } else add({ id: 'board.self-switch', screen: 'board', size, owner: 'B', status: 'pending', detail: 'no [data-qa=self-switch] yet' });
  // round replay: ▶ on a receipt opens it (the route carries it), Space plays, Esc closes it
  await open(hashFor('counters', m));
  await waitReady('counters');
  if (await q(`qaCount('replay-open')`)) {
    await b.clickSelector('[data-qa="replay-open"]');
    const opened = await b.waitFor(`!!document.querySelector('[data-qa="replay"] [data-qa="replay-map"] canvas')`, 15000);
    const inHash = await b.js(`/[?&]replay=/.test(location.hash)`);
    await sleep(400);
    await b.key(' ');
    const played = await b.waitFor(`document.querySelector('[data-qa="replay-play"]')?.getAttribute('aria-pressed') === 'true'`, 3000);
    await sleep(600);
    await b.key(' ');
    await b.key('Escape');
    const closed = await b.waitFor(`!document.querySelector('[data-qa="replay"]') && !/[?&]replay=/.test(location.hash)`, 3000);
    add({ id: 'replay.open-play-close', screen: 'counters', size, owner: 'B', status: opened && inHash && played && closed && !b.errors().length ? 'pass' : 'fail', detail: `opened ${opened}, in the hash ${inHash}, Space plays ${played}, Esc closes ${closed}, ${b.errors().length} errors` });
  } else add({ id: 'replay.open-play-close', screen: 'counters', size, owner: 'B', status: 'n/a', detail: 'no receipt with a ▶ on this data' });
  await open(hashFor('board', m));
  await waitReady('board');
  // keyboard path: Tab reaches the tabs with a visible focus ring
  await b.js('document.activeElement && document.activeElement.blur && document.activeElement.blur(); true');
  const focus = [];
  for (let i = 0; i < 10; i++) { await b.key('Tab'); const f = await q('focusInfo()'); if (f) focus.push(f); }
  const noRing = focus.filter((f) => !f.ring);
  add({ id: 'a11y.focus-visible', screen: 'shell', size, owner: 'D', status: focus.length && !noRing.length ? 'pass' : 'fail', detail: `${focus.length} Tab stops, ${noRing.length} without a visible focus style${noRing.length ? ` (${noRing.slice(0, 2).map((f) => f.el).join(' ; ')})` : ''}` });
  // missing team: an explanation, not a blank screen or a crash
  await open(hashFor('board', { ...m, opp: '999999' }));
  await waitReady('board');
  const missingText = await b.js(`document.body.innerText`);
  const missingErrs = b.errors().filter((e) => !/http\.404: .*\/data\/t\/999999\//.test(e));
  const explained = /outside the hosted scope|run locally|no (earlier )?maps|not in (the|this) data|no data/i.test(missingText) || (await q(`state('board')`)) === 'missing';
  add({ id: 'board.missing-team', screen: 'board', size, owner: 'D', status: explained && !missingErrs.length ? 'pass' : 'fail', detail: `explained ${explained}, other errors ${missingErrs.length}${missingErrs.length ? `: ${missingErrs[0]}` : ''}` });
  await b.screenshot(join(shotsDir, size, 'board-missing-team.png'));
  // short view: the default Board has three blocks and one name on the map; its button opens every panel, the filters work
  for (const [sw, sh] of sizes) {
    const sz = `${sw}x${sh}`;
    await b.setSize(sw, sh);
    await open(hashFor('board', m, { view: 'short' }));
    const st = await waitReady('board');
    const n = {};
    for (const k of ['short-panel', 'short-read', 'short-place', 'short-call', 'show-all', 'scope-rail', 'the-read']) n[k] = await q(`qaCount(${JSON.stringify(k)})`);
    const chips = await q(`count('.map-chips > g')`);
    const fit = await b.js(`(() => { const p = document.querySelector('[data-qa="short-panel"]'); return p ? p.scrollHeight - p.clientHeight : -1; })()`);
    const over = await q('overlapText()');
    const con = await q('contrast()');
    const good = n['short-panel'] && n['short-read'] && (n['short-place'] || dataMode !== 'real') && n['short-call'] && n['show-all'] && !n['scope-rail'] && !n['the-read'] && chips <= 1 && fit <= 1 && fit >= 0 && !over.count && !con.failed && !b.errors().length;
    add({ id: 'board.short-view', screen: 'board', size: sz, owner: 'B', status: good ? 'pass' : 'fail', detail: `state ${st}, ${JSON.stringify(n)}, ${chips} chip(s), panel overflow ${fit}px, ${over.count} overlaps, ${con.failed} contrast, ${b.errors().length} errors` });
    await b.screenshot(join(shotsDir, sz, 'board-short.png'));
  }
  await b.setSize(w0, h0);
  await b.clickSelector('[data-qa="show-all"]');
  const full = await b.waitFor(`document.querySelector('[data-screen="board"]')?.dataset.view === 'full' && window.__crqa.qaCount('the-read') > 0`, 4000);
  add({ id: 'board.show-all', screen: 'board', size, owner: 'B', status: full && !b.errors().length ? 'pass' : 'fail', detail: `full view ${full}` });
  const casts = () => b.js(`document.querySelector('[data-qa="round-clock"]').innerText.match(/([\\d,]+) casts/)?.[1] ?? ''`);
  const before = await casts();
  await b.clickSelector('[data-qa="player-filter"]');
  const picked = await b.waitFor(`document.querySelector('[data-qa="player-filter"]')?.getAttribute('aria-pressed') === 'true'`, 3000);
  const after = await casts();
  add({ id: 'board.player-filter', screen: 'board', size, owner: 'B', status: picked && before && after !== before && !b.errors().length ? 'pass' : 'fail', detail: `casts ${before} → ${after}` });
  if (await b.js(`document.querySelectorAll('[data-qa="patch-filter"] option').length > 1`)) {
    const r0 = await q(`qaText('evidence')`);
    await b.js(`(() => { const s = document.querySelector('[data-qa="patch-filter"]'); s.value = s.options[1].value; s.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await sleep(500);
    const r1 = await q(`qaText('evidence')`);
    const inHash = await b.js(`/[?&]patch=\\d+\\.\\d+-(&|$)/.test(location.hash)`);
    add({ id: 'board.patch-filter', screen: 'board', size, owner: 'B', status: inHash && String(r0) !== String(r1) && !b.errors().length ? 'pass' : 'fail', detail: `in the hash ${inHash}, evidence changed ${String(r0) !== String(r1)}, ${b.errors().length} errors` });
  } else add({ id: 'board.patch-filter', screen: 'board', size, owner: 'B', status: 'n/a', detail: 'one patch in this data' });
  // default route (no params) in real mode opens the featured matchup
  if (dataMode === 'real') {
    await open('#/board');
    const st = await waitReady('board');
    add({ id: 'board.default-route', screen: 'board', size, owner: 'D', status: st === 'ready' && !b.errors().length ? 'pass' : st === 'no-hook' ? 'pending' : 'fail', detail: `state ${st}, ${b.errors().length} errors` });
  }
} catch (e) {
  add({ id: 'harness', screen: '-', size: '-', status: 'fail', owner: 'E', detail: String(e.stack ?? e).slice(0, 600) });
} finally {
  await b.close();
  if (srv) await srv.close();
}
// leak guard over the build just served (SPEC §10: "also scans dist/ of fixture builds")
if (app.dist) {
  const leak = scanDist(app.dist, null, { publish: false });
  const errs = leak.findings.filter((f) => f.severity === 'error');
  add({ id: 'leak.dist', screen: '-', size: '-', owner: errs.length ? 'lead' : 'E', status: errs.length ? 'fail' : 'pass', detail: `${leak.scanned} files scanned, ${errs.length} error(s)${errs.length ? `: ${errs.slice(0, 3).map((f) => `${f.rule} ${f.file}`).join(', ')}` : ''}` });
}
writeReport();
const fails = results.filter((r) => r.status === 'fail').length;
console.log(`e2e: ${results.filter((r) => r.status === 'pass').length} pass, ${fails} fail, ${results.filter((r) => r.status === 'pending').length} pending, ${results.filter((r) => r.status === 'n/a').length} n/a → ${reportPath}`);
process.exit(fails ? 1 : 0);

function writeReport() {
  mkdirSync(WORK, { recursive: true });
  writeFileSync(join(WORK, `e2e-${dataMode}.json`), JSON.stringify({ meta, results }, null, 1));
  const count = (s) => results.filter((r) => r.status === s).length;
  const lines = [
    `# E2E run (${dataMode} data)`,
    '',
    `Written by \`tests/e2e/run.mjs\` (owner E), ${meta.when}. Data: ${dataMode === 'real' ? 'local real build (public/data, Cloud9 scope)' : 'synthetic fixtures through the real pipeline'}; matchup ${meta.matchup ? `${meta.matchup.home} vs ${meta.matchup.opp} on ${meta.matchup.map}` : '-'}; sizes ${meta.sizes.join(', ')}; ${meta.browser ?? 'no browser'}. Screenshots: \`<project>/.tmp/shots-crossread/e2e-${dataMode}/\`.`,
    '',
    `**${count('pass')} pass · ${count('fail')} fail · ${count('pending')} pending · ${count('n/a')} n/a** (pending = the QA hook for it is not in the DOM yet; n/a = the screen shows its designed empty or thin state on this data, so the check has nothing to look at; see docs/qa/README.md).`,
    '',
  ];
  if (meta.build !== 'ok') lines.push('## Build failed', '', '```', meta.build, '```', '');
  const fails = results.filter((r) => r.status === 'fail');
  if (fails.length) {
    lines.push('## Failures', '', '| Check | Size | Owner | Detail |', '|---|---|---|---|');
    const seen = new Set();
    for (const r of fails) {
      const key = `${r.id}|${r.detail}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push(`| ${r.id} | ${r.size} | ${r.owner} | ${String(r.detail ?? '').replace(/\|/g, '\\|').slice(0, 300)} |`);
    }
    lines.push('');
  }
  const pend = results.filter((r) => r.status === 'pending');
  if (pend.length) {
    const byOwner = {};
    for (const r of pend) (byOwner[r.owner] ??= new Set()).add(r.id);
    lines.push('## Pending (hooks or features not landed)', '');
    for (const [o, ids] of Object.entries(byOwner)) lines.push(`- **${o}:** ${[...ids].join(', ')}`);
    lines.push('');
  }
  const na = results.filter((r) => r.status === 'n/a');
  if (na.length) {
    lines.push('## Not applicable on this data', '');
    const seen = new Set();
    for (const r of na) if (!seen.has(r.id)) { seen.add(r.id); lines.push(`- ${r.id}: ${r.detail}`); }
    lines.push('');
  }
  const passIds = [...new Set(results.filter((r) => r.status === 'pass').map((r) => r.id))];
  lines.push('## Passing', '', passIds.join(', ') || '-', '');
  mkdirSync(resolve(reportPath, '..'), { recursive: true });
  writeFileSync(reportPath, lines.join('\n'));
}
