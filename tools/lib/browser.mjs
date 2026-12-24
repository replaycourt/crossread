// Shared headless-Edge plumbing for CROSSREAD's QA and screenshot tools (owner: E, SPEC §10, §12): the project-wide
// browser lock, a static server for a built folder (with mounts and optional gzip), the Vite dev server on an agent's
// own port, and one headless Edge on the fixed reused profile driven over CDP. Copied from Floodkeep
// (hackathons/opengame-2026/floodkeep/tools/lib/browser.mjs), not imported across projects.
//
// Why the lock: all runs of this project share ONE fixed Edge profile (a fresh profile per start signs in to the
// Windows account, and ten such starts in 30 min lock the account), and a profile serves only one Edge at a time.
// Other projects have their own profile and lock.
// The lock is a directory (mkdir is atomic): `<project>/.tmp/browser-opengame.lock`. Whoever creates it owns the browser
// until it is removed, which happens only after CDP Browser.close and the browser's exit. A lock whose owner process
// is gone (a run killed by the cap) is broken by the next waiter, and orphaned Edge processes on the profile are killed.
//
//   import { withBrowser, serveDir, startDevServer } from '../lib/browser.mjs';
//   const srv = await serveDir(distDir, { mounts: { '/data/': fixtureDataDir }, gzip: true });
//   await withBrowser({ owner: 'B board shots', width: 1920, height: 1080 }, async (b) => {
//     await b.goto(srv.base + 'index.html#/board');
//     await b.waitFor('document.querySelector("[data-screen=board][data-ready]")');
//     await b.screenshot(join(IDEAS_TMP, 'shots-crossread', 'board.png'));
//     if (b.errors().length) throw new Error(b.errors().join('\n'));
//   });
//   await srv.close();
//
// Never a visible window: Edge always starts with --headless=new. Run every script through the cap:
//   "$CONTROL_CAP" --heavy --limit 4G --timeout 15m -- node tools/qa/<script>.mjs
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = resolve(here, '..', '..');                       // the build folder
export const IDEAS_TMP = resolve(ROOT, '..', '.tmp');     // <project>/.tmp (the only temp folder)
export const PROFILE = process.env.CR_BROWSER_PROFILE || process.env.FK_PROFILE || join(IDEAS_TMP, 'browser-profile-opengame');
export const LOCK_DIR = process.env.CR_BROWSER_LOCK || process.env.FK_BROWSER_LOCK || join(IDEAS_TMP, 'browser-opengame.lock');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** First Chromium-family browser found: $EDGE, then Edge (Windows, macOS, Linux), then Chrome/Chromium. */
export function findBrowser() {
  const candidates = [
    process.env.EDGE,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) ?? null;
}
export const EDGE = findBrowser();

// ---------------------------------------------------------------- lock

function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function readOwner(dir) {
  try { return JSON.parse(readFileSync(join(dir, 'owner.json'), 'utf8')); } catch { return null; }
}

/**
 * Why the lock at LOCK_DIR is stale, or null while its owner lives (or it is too fresh to judge). Other projects'
 * scripts may write only owner.txt ("B <pid> <time>", or no pid at all): a pid there is checked; without one the
 * lock counts as stale only after 30 min with no Edge running on the profile.
 */
function staleReason() {
  const owner = readOwner(LOCK_DIR);
  if (!owner) {
    let age = 0;
    try { age = Date.now() - statSync(LOCK_DIR).mtimeMs; } catch { return null; }
    let txt = null;
    try { txt = readFileSync(join(LOCK_DIR, 'owner.txt'), 'utf8'); } catch { /* none */ }
    if (txt !== null) {
      const pid = Number((/\b(\d{2,7})\b/.exec(txt.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/g, '')) ?? [])[1]);
      if (pid && !pidAlive(pid)) return `owner.txt pid ${pid} is gone`;
      if (pid) return null;
      return age > 30 * 60_000 && profileProcesses().length === 0 ? `owner.txt without pid, ${Math.round(age / 60_000)} min old, no browser running` : null;
    }
    // created a moment ago and the owner file not yet written
    return age > 120_000 && profileProcesses().length === 0 ? `no owner file for ${Math.round(age / 1000)} s, no browser running` : null;
  }
  if (owner.host && owner.host !== hostname()) return null; // another machine's lock on a shared folder: never break
  if (!pidAlive(owner.pid)) return `owner pid ${owner.pid} (${owner.owner ?? '?'}) is gone`;
  return null;
}

/**
 * Takes the project's browser lock (waits while another run holds it). Returns release(), which is
 * idempotent; the lock is also released on exit, SIGINT and SIGTERM of this process.
 */
export async function acquireBrowserLock(owner = 'unknown', { waitMs = 40 * 60_000, pollMs = 2_000, log = console.log } = {}) {
  mkdirSync(dirname(LOCK_DIR), { recursive: true });
  const t0 = Date.now();
  let told = false;
  const me = { owner: `crossread ${owner}`, pid: process.pid, host: hostname(), since: new Date().toISOString() };
  const mine = () => { const o = readOwner(LOCK_DIR); return !!o && o.pid === me.pid && o.since === me.since; };
  const ownerText = (dir) => { try { return readFileSync(join(dir, 'owner.json'), 'utf8'); } catch { /* none */ } try { return readFileSync(join(dir, 'owner.txt'), 'utf8'); } catch { return ''; } };
  for (;;) {
    let made = false;
    try {
      mkdirSync(LOCK_DIR); // not recursive: fails with EEXIST if someone holds it (atomic)
      made = true;
      writeFileSync(join(LOCK_DIR, 'owner.json'), JSON.stringify(me));
    } catch (e) {
      if (made) { await sleep(200); continue; } // the fresh dir was moved away under us: start over
      if (e.code !== 'EEXIST') throw e;
    }
    if (made) {
      // a waiter that judged an older lock stale may have moved ours away in the same instant: confirm
      await sleep(250);
      if (mine()) break;
      continue;
    }
    const before = ownerText(LOCK_DIR);
    const why = staleReason();
    if (why) {
      // break it by renaming (atomic: only one waiter wins); delete it only if it is still the lock judged stale,
      // otherwise (a fresh lock appeared in between) put it back at once
      const aside = `${LOCK_DIR}.stale-${process.pid}-${Date.now()}`;
      try {
        renameSync(LOCK_DIR, aside);
        if (ownerText(aside) === before && before !== '') {
          log(`browser lock: broke a stale lock (${why})`);
          rmSync(aside, { recursive: true, force: true });
        } else {
          try { renameSync(aside, LOCK_DIR); } catch { /* someone else took it meanwhile; both can wait */ }
        }
      } catch { /* another waiter moved it first */ }
      continue;
    }
    if (Date.now() - t0 > waitMs) throw new Error(`browser lock: still held after ${Math.round(waitMs / 1000)} s by ${JSON.stringify(readOwner(LOCK_DIR))}`);
    if (!told) { log(`browser lock: held by ${JSON.stringify(readOwner(LOCK_DIR))}; waiting`); told = true; }
    await sleep(pollMs + Math.floor(Math.random() * 500));
  }
  let held = true;
  // watchdog: if the lock vanishes while we hold the browser (another script removed it), put it back so that
  // nobody starts a second Edge on the profile
  const guard = setInterval(() => {
    if (!held) return;
    if (existsSync(LOCK_DIR)) {
      if (!mine()) log(`browser lock: WARNING the lock now names ${ownerText(LOCK_DIR).slice(0, 160)} while this run (pid ${me.pid}) still holds the browser`);
      return;
    }
    try { mkdirSync(LOCK_DIR); writeFileSync(join(LOCK_DIR, 'owner.json'), JSON.stringify(me)); log('browser lock: the lock vanished while held; restored it'); } catch { /* raced */ }
  }, 3000);
  guard.unref();
  const release = () => {
    if (!held) return;
    held = false;
    clearInterval(guard);
    if (mine()) rmSync(LOCK_DIR, { recursive: true, force: true });
  };
  const onSignal = (sig) => { release(); process.exit(sig === 'SIGINT' ? 130 : 143); };
  process.once('exit', release);
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  // we own the browser now: an Edge still running on the profile whose launching process is gone is an orphan of
  // a killed run. A browser whose launcher still lives belongs to a run that ignores the lock: leave it, but say so.
  const { orphans, alive } = profileBrowsers();
  if (orphans.length) { log(`browser lock: killing ${orphans.length} orphaned Edge browser(s) on the profile (launcher gone)`); killProcesses(orphans); }
  if (alive.length) log(`browser lock: WARNING ${alive.length} Edge browser(s) on the profile belong to a live process that does not hold the lock (pids ${alive.join(' ')})`);
  return release;
}

// ---------------------------------------------------------------- Edge processes on the profile

function profileTable() {
  if (process.platform !== 'win32') return [];
  const needle = PROFILE.replace(/\//g, '\\').toLowerCase();
  const needle2 = PROFILE.replace(/\\/g, '/').toLowerCase();
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | ForEach-Object { '{0}|{1}|{2}' -f $_.ProcessId, $_.ParentProcessId, $_.CommandLine }"], { encoding: 'utf8', timeout: 30_000 });
    return out.split(/\r?\n/).filter(Boolean).map((l) => {
      const a = l.indexOf('|'), b = l.indexOf('|', a + 1);
      return { pid: Number(l.slice(0, a)), ppid: Number(l.slice(a + 1, b)), cmd: l.slice(b + 1).toLowerCase() };
    }).filter((p) => Number.isInteger(p.pid) && p.pid > 0 && (p.cmd.includes(needle) || p.cmd.includes(needle2)));
  } catch { return []; }
}

/** PIDs of msedge.exe processes whose command line names our profile folder (Windows only). */
export function profileProcesses() {
  return profileTable().map((p) => p.pid);
}

/** Browser main processes on the profile, split by whether the process that launched them still runs. */
export function profileBrowsers() {
  const all = profileTable();
  const pids = new Set(all.map((p) => p.pid));
  const roots = all.filter((p) => !pids.has(p.ppid)); // children of another Edge process are not roots
  return { orphans: roots.filter((p) => !pidAlive(p.ppid)).map((p) => p.pid), alive: roots.filter((p) => pidAlive(p.ppid)).map((p) => p.pid) };
}

export function killProcesses(pids) {
  for (const pid of pids) {
    if (process.platform === 'win32') {
      try { execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', timeout: 15_000 }); } catch { /* already gone */ }
    } else {
      try { process.kill(pid, 'SIGTERM'); } catch { /* already gone */ }
    }
  }
}

// ---------------------------------------------------------------- static server

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.pdf': 'application/pdf', '.ico': 'image/x-icon', '.map': 'application/json', '.txt': 'text/plain; charset=utf-8' };
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.map', '.txt']);

/**
 * Serves `dir` on 127.0.0.1 (port 0 = any free port). Options:
 * - mounts: { '/data/': '<folder>' } serves URL paths under a prefix from another folder (fixture or real data over
 *   a build whose own data/ is ignored for that prefix);
 * - gzip: true answers text files gzip-encoded when the client accepts it (as GitHub Pages does), so transfer sizes
 *   measured in the browser are realistic.
 * Returns { base, port, requests, close }; requests lists { path, status, bytes } (bytes = body bytes sent).
 */
export async function serveDir(dir, { port = 0, mounts = {}, gzip = false } = {}) {
  const root = resolve(dir);
  const mountList = Object.entries(mounts).map(([prefix, folder]) => [prefix.endsWith('/') ? prefix : prefix + '/', resolve(folder)]).sort((a, b) => b[0].length - a[0].length);
  const requests = [];
  const cache = new Map();
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    let base = root, rel = p;
    for (const [prefix, folder] of mountList) if (p.startsWith(prefix)) { base = folder; rel = '/' + p.slice(prefix.length); break; }
    const file = resolve(base, '.' + rel);
    const ok = (file === base || file.startsWith(base + sep)) && existsSync(file) && statSync(file).isFile();
    if (!ok) { requests.push({ path: p, status: 404, bytes: 0 }); res.writeHead(404); res.end('not found'); return; }
    const ext = extname(file).toLowerCase();
    let body = readFileSync(file);
    const headers = { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': 'no-store' };
    if (gzip && COMPRESSIBLE.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      const key = file + ':' + statSync(file).mtimeMs;
      if (!cache.has(key)) cache.set(key, gzipSync(body, { level: 9 }));
      body = cache.get(key);
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
    }
    headers['Content-Length'] = body.length;
    requests.push({ path: p, status: 200, bytes: body.length });
    res.writeHead(200, headers);
    res.end(body);
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const p = server.address().port;
  return { base: `http://127.0.0.1:${p}/`, port: p, requests, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }) };
}

// ---------------------------------------------------------------- Vite dev server on an agent's own port

/**
 * Starts `vite` from the build folder on `port` with --strictPort (SPEC §12: B 5181, C 5182, D 5183, E 5184) and waits
 * until it answers. Returns { base, stop }; ALWAYS call stop() (it kills the whole process tree). A port already in
 * use fails at once instead of silently attaching to another agent's server. --bypass-lock: Vite 8 refuses a second
 * dev server in the same project otherwise, and every agent runs its own.
 */
export async function startDevServer({ port, log = console.log, timeoutMs = 60_000 } = {}) {
  if (!port) throw new Error('startDevServer: pass your own port (B 5181, C 5182, D 5183, E 5184)');
  const vite = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
  const proc = spawn(process.execPath, [vite, '--port', String(port), '--strictPort', '--bypass-lock', '--host', '127.0.0.1'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let out = '';
  proc.stdout.on('data', (d) => { out += d; });
  proc.stderr.on('data', (d) => { out += d; });
  let exited = false;
  proc.on('exit', () => { exited = true; });
  const stop = async () => {
    if (exited) return;
    killProcesses([proc.pid]);
    for (let i = 0; i < 40 && !exited; i++) await sleep(100);
    if (!exited) try { proc.kill('SIGKILL'); } catch { /* gone */ }
  };
  const onExit = () => { if (!exited) killProcesses([proc.pid]); };
  process.once('exit', onExit);
  const base = `http://127.0.0.1:${port}/`;
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (exited) throw new Error(`dev server on ${port} exited: ${out.slice(-600)}`);
    try { const r = await fetch(base); if (r.ok) { log(`dev server: ${base}`); return { base, proc, stop }; } } catch { /* starting */ }
    await sleep(250);
  }
  await stop();
  throw new Error(`dev server on ${port} did not answer in ${timeoutMs / 1000} s: ${out.slice(-600)}`);
}

// ---------------------------------------------------------------- browser

/**
 * Takes the lock, starts headless Edge on the fixed profile and connects over CDP. gl: 'sw' (SwiftShader/WARP,
 * function only) or 'gpu' (real GPU if the machine has one; use it for fps numbers). Returns a handle; ALWAYS call
 * close() (or use withBrowser), which sends Browser.close, waits for the exit, kills leftovers and releases the lock.
 *
 * Handle: send/on (raw CDP), js(expr) (evaluate, awaits promises), waitFor(expr, ms), goto(url), setSize(w, h, dpr),
 * screenshot(file, { fullPage }), mouse/click/key, logs (console errors/warnings, exceptions, failed requests),
 * errors() (the logs that fail a run), clearLogs(), treeMemoryMB().
 */
export async function openBrowser({ owner = 'unknown', gl = 'sw', width = 1920, height = 1080, extraArgs = [], log = console.log } = {}) {
  if (!EDGE) throw new Error('no Edge/Chrome found (set EDGE to the browser executable)');
  const release = await acquireBrowserLock(owner, { log });
  mkdirSync(PROFILE, { recursive: true });
  const glFlags = gl === 'sw'
    ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
    : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
  let port = 0;
  let proc = null;
  let exited = false;
  const launch = () => {
    port = 9300 + Math.floor(Math.random() * 600);
    exited = false;
    const p = spawn(EDGE, ['--headless=new', '--lang=en-US', '--accept-lang=en-US', '--mute-audio', '--no-first-run', '--no-default-browser-check',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-sync', '--disable-extensions',
      '--force-color-profile=srgb', '--font-render-hinting=none', ...glFlags, ...extraArgs,
      `--remote-debugging-port=${port}`, `--user-data-dir=${PROFILE}`, `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore', windowsHide: true });
    p.on('exit', () => { if (p === proc) exited = true; });
    return p;
  };

  let closed = false;
  let ws = null;
  const close = async () => {
    if (closed) return;
    closed = true;
    try { if (ws && ws.readyState === 1) await Promise.race([send('Browser.close'), sleep(5000)]); } catch { /* closing */ }
    try { ws?.close(); } catch { /* closed */ }
    for (let i = 0; i < 40 && !exited; i++) await sleep(250);
    if (!exited) { try { proc.kill(); } catch { /* gone */ } }
    await sleep(500);
    // only our own browser tree (never another run's browser on the profile)
    if (profileTable().some((p) => p.pid === proc.pid || p.ppid === proc.pid)) killProcesses([proc.pid]);
    release();
  };

  // the first start after an Edge update (or right after another run's exit) sometimes never opens the CDP port:
  // one more try on a fresh port before giving up
  let wsUrl;
  for (let attempt = 1; attempt <= 2 && !wsUrl; attempt++) {
    proc = launch();
    for (let i = 0; i < 120 && !wsUrl && !exited; i++) {
      try { const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch { /* starting */ }
      if (!wsUrl) await sleep(250);
    }
    if (!wsUrl && attempt === 1) {
      log(`browser: no CDP endpoint on port ${port} (exited: ${exited}); retrying once`);
      if (!exited) killProcesses([proc.pid]);
      await sleep(1500);
    }
  }
  if (!wsUrl) { await close(); throw new Error('no CDP endpoint (Edge did not start twice)'); }

  ws = new WebSocket(wsUrl);
  let seq = 0;
  const pending = new Map();
  const handlers = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); if (d.error) p.reject(new Error(`${p.method}: ${d.error.message}`)); else p.resolve(d.result); }
    else if (d.method) for (const h of handlers.get(d.method) ?? []) h(d.params);
  };
  try { await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); } catch (e) { await close(); throw e; }
  // a browser that dies (crash, killed) must fail every waiting call instead of hanging the run
  let gone = null;
  const fail = (why) => { gone = gone ?? why; for (const p of pending.values()) p.reject(new Error(`${p.method}: ${gone}`)); pending.clear(); };
  ws.onclose = () => fail('the browser connection closed');
  ws.onerror = () => fail('the browser connection failed');
  proc.on('exit', () => fail('the browser exited'));
  function send(method, params = {}) {
    if (gone) return Promise.reject(new Error(`${method}: ${gone}`));
    return new Promise((res, rej) => {
      const i = ++seq;
      const timer = setTimeout(() => { if (pending.delete(i)) rej(new Error(`${method}: no answer in 120 s`)); }, 120_000);
      timer.unref();
      pending.set(i, { resolve: (v) => { clearTimeout(timer); res(v); }, reject: (e) => { clearTimeout(timer); rej(e); }, method });
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  }
  const on = (method, fn) => { if (!handlers.has(method)) handlers.set(method, []); handlers.get(method).push(fn); return () => handlers.set(method, (handlers.get(method) ?? []).filter((f) => f !== fn)); };

  const logs = [];
  const requestUrls = new Map();
  on('Runtime.exceptionThrown', (p) => logs.push({ t: Date.now(), kind: 'exception', text: (p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text ?? '').slice(0, 600) }));
  on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error' || p.type === 'warning' || p.type === 'assert') logs.push({ t: Date.now(), kind: 'console.' + p.type, text: p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 400) }); });
  on('Log.entryAdded', (p) => { if (p.entry?.level === 'error') logs.push({ t: Date.now(), kind: 'log.error', text: `${p.entry.text} ${p.entry.url ?? ''}`.slice(0, 400) }); });
  on('Network.requestWillBeSent', (p) => requestUrls.set(p.requestId, p.request.url));
  on('Network.responseReceived', (p) => { if (p.response.status >= 400) logs.push({ t: Date.now(), kind: 'http.' + p.response.status, text: p.response.url.slice(0, 300) }); });
  on('Network.loadingFailed', (p) => { if (!p.canceled) logs.push({ t: Date.now(), kind: 'net.failed', text: `${p.errorText} ${requestUrls.get(p.requestId) ?? ''}`.slice(0, 300) }); });
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Performance.enable'); await send('Network.enable');

  const js = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('evaluate: ' + (r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails)).slice(0, 600));
    return r.result?.value;
  };
  const waitFor = async (expr, ms = 20000, step = 100) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { try { if (await js(expr)) return true; } catch (e) { if (gone) throw e; /* else: page loading */ } await sleep(step); }
    return false;
  };
  const setSize = (w, h, deviceScaleFactor = 1) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor, mobile: false });
  const goto = async (url, { wait = 'document.readyState === "complete"', ms = 60000 } = {}) => { await send('Page.navigate', { url }); return waitFor(wait, ms, 50); };
  const screenshot = async (file, { fullPage = false } = {}) => {
    mkdirSync(dirname(file), { recursive: true });
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage });
    writeFileSync(file, Buffer.from(r.data, 'base64'));
  };
  const mouse = (type, x, y, button = 'left', buttons = 0, clickCount = 0, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount, ...extra });
  const click = async (x, y) => { await mouse('mouseMoved', x, y, 'none'); await sleep(40); await mouse('mousePressed', x, y, 'left', 1, 1); await sleep(50); await mouse('mouseReleased', x, y, 'left', 0, 1); };
  /** Clicks the centre of the first element matching a CSS selector; false when none is visible. */
  const clickSelector = async (selector) => {
    const box = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: 'center', inline: 'center' }); const r = e.getBoundingClientRect(); return r.width && r.height ? [r.x + r.width / 2, r.y + r.height / 2] : null; })()`);
    if (!box) return false;
    await click(Math.round(box[0]), Math.round(box[1]));
    return true;
  };
  const KEYS = { Enter: ['Enter', 13], Escape: ['Escape', 27], ' ': ['Space', 32], Tab: ['Tab', 9], ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39], ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40] };
  const key = async (k, { shift = false } = {}) => {
    const [code, vk] = KEYS[k] ?? [/^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : /^\d$/.test(k) ? 'Digit' + k : k, k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0];
    const text = k.length === 1 ? k : k === 'Enter' ? '\r' : undefined;
    const modifiers = shift ? 8 : 0;
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, modifiers, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(text ? { text } : {}) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, modifiers, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  };
  /** Logs that fail a run: exceptions, console errors, failed or 4xx/5xx requests (favicon 404 excluded). */
  const errors = () => logs.filter((l) => l.kind === 'exception' || l.kind === 'console.error' || l.kind === 'log.error' || l.kind === 'net.failed' || /^http\.[45]/.test(l.kind))
    .filter((l) => !/favicon\.ico/.test(l.text) && !(l.kind === 'log.error' && /favicon\.ico/.test(l.text)))
    .map((l) => `${l.kind}: ${l.text}`);
  const clearLogs = () => { logs.length = 0; };
  /** Working set and private bytes of the whole browser process tree (MB), Windows only. */
  const treeMemoryMB = () => {
    if (process.platform !== 'win32') return null;
    try {
      const ps = `$all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize,PrivatePageCount; $ids = @(${proc.pid}); $changed = $true; while ($changed) { $changed = $false; foreach ($p in $all) { if ($ids -contains $p.ParentProcessId -and -not ($ids -contains $p.ProcessId)) { $ids += $p.ProcessId; $changed = $true } } }; $sel = $all | Where-Object { $ids -contains $_.ProcessId }; '{0} {1} {2}' -f ($sel | Measure-Object WorkingSetSize -Sum).Sum, ($sel | Measure-Object PrivatePageCount -Sum).Sum, $sel.Count`;
      const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 30_000 }).trim().split(/\s+/).map(Number);
      return { workingSetMB: Math.round(out[0] / 1048576), privateMB: Math.round(out[1] / 1048576), processes: out[2] };
    } catch (e) { return { error: String(e).slice(0, 200) }; }
  };

  await setSize(width, height);
  return { send, on, js, waitFor, setSize, goto, screenshot, mouse, click, clickSelector, key, errors, clearLogs, treeMemoryMB, logs, proc, port, close };
}

/** openBrowser + fn + close, also when fn throws. */
export async function withBrowser(opts, fn) {
  const b = await openBrowser(opts);
  try { return await fn(b); } finally { await b.close(); }
}
