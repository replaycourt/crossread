// Screenshot review loop (owner: E; SPEC §10, §11 "Look"): shoots Board, Counters, Backtest (and Brief, Method) of the
// featured matchup at 1920×1080 and 1366×768 from a build with the local real data (or fixtures), then renders a
// side-by-side composite against the mockup (`../mockup/concept-1-*.png`) with two rough numbers per pair:
//   palette  = colour-histogram intersection (0–100; 100 = same colour distribution),
//   layout   = correlation of 64×36 luminance thumbnails (−100…100; how similar the light/dark structure is).
// The numbers support the scored review in docs/qa/visual-review.md; the scores themselves come from looking.
//
//   "$CONTROL_CAP" --heavy --limit 4G --timeout 15m -- node tools/qa/shoot.mjs [--data real|fixture] [--no-build]
//       [--sizes 1920x1080,1366x768] [--screens board,counters,backtest,brief,method] [--out shots/latest]
//
// Writes <out>/<size>/<screen>.png, <out>/compare/<screen>-<size>.png and <out>/metrics.json; a dated copy goes to
// <project>/.tmp/shots-crossread/review-<date>/. ONE headless Edge on the shared fixed profile (tools/lib/browser.mjs).
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOT, openBrowser, serveDir, sleep } from '../lib/browser.mjs';
import { SHOTS_TMP, hashFor, prepareApp, stamp } from './setup.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : def; };
const dataMode = opt('data', 'real');
const sizes = opt('sizes', '1920x1080,1366x768').split(',').map((s) => s.split('x').map(Number));
const screens = opt('screens', 'board,counters,backtest,brief,method').split(',');
const out = resolve(ROOT, opt('out', dataMode === 'real' ? 'shots/latest' : 'shots/fixture'));
const MOCKUP_DIR = resolve(ROOT, '..', 'mockup');
const MOCKUPS = { board: 'concept-1-board.png', counters: 'concept-1-counters.png', backtest: 'concept-1-backtest.png' };

const app = await prepareApp({ data: dataMode, build: !args.includes('--no-build') });
// mockups are served next to the app so the compare page can read their pixels (same origin)
const srv = await serveDir(app.dist, { gzip: true, mounts: { '/__mockup/': MOCKUP_DIR, '/__shots/': out } });
const m = app.matchup;
const metrics = { when: stamp(), data: dataMode, matchup: m, shots: {}, compare: {} };
console.log(`shoot: ${dataMode} data, ${m.home} vs ${m.opp} on ${m.map}`);

const b = await openBrowser({ owner: 'E shoot', width: sizes[0][0], height: sizes[0][1] });
try {
  for (const [w, h] of sizes) {
    const size = `${w}x${h}`;
    await b.setSize(w, h);
    for (const screen of screens) {
      await b.goto('about:blank');
      b.clearLogs();
      await b.goto(srv.base + 'index.html' + hashFor(screen, m));
      const hooked = await b.waitFor(`!!document.querySelector('[data-screen="${screen}"]')`, 4000);
      if (hooked) await b.waitFor(`/^(ready|empty|missing|error|thin)$/.test(document.querySelector('[data-screen="${screen}"]').getAttribute('data-state') || '')`, 20000);
      else await sleep(1500);
      await b.js('document.fonts ? document.fonts.ready.then(() => true) : true');
      await sleep(600);
      const file = join(out, size, `${screen}.png`);
      await b.screenshot(file);
      metrics.shots[`${screen}-${size}`] = { errors: b.errors(), state: hooked ? await b.js(`document.querySelector('[data-screen="${screen}"]').getAttribute('data-state')`) : 'no-hook' };
      console.log(`  ${screen} ${size}: ${metrics.shots[`${screen}-${size}`].state}, ${b.errors().length} errors`);
    }
  }
  // composites: mockup left, build right, at 1920×(header + 540)
  await b.setSize(1920, 620);
  for (const [w, h] of sizes) {
    const size = `${w}x${h}`;
    for (const screen of screens.filter((s) => MOCKUPS[s])) {
      if (!existsSync(join(out, size, `${screen}.png`))) continue;
      await b.goto(srv.base + '__compare'); // a same-origin blank (404) page, so canvas can read both images
      const res = await b.js(`(async () => {
        document.documentElement.innerHTML = '<head><style>body{margin:0;background:#05080c;color:#cfd8e3;font:14px Segoe UI,Arial,sans-serif}.row{display:flex;gap:0}.c{width:960px}.c img{width:960px;height:540px;object-fit:contain;object-position:top left;display:block;background:#000}.lab{height:40px;line-height:40px;padding:0 14px;font-weight:600}.foot{height:40px;line-height:40px;padding:0 14px;color:#8fa0b3}</style></head><body><div class="row"><div class="c"><div class="lab">Mockup · ${MOCKUPS[screen]}</div><img id="a" alt="Mockup"></div><div class="c"><div class="lab">Build · ${screen} · ${size} · ${metrics.when}</div><img id="b" alt="Build"></div></div><div class="foot" id="f"></div></body>';
        const load = (id, src) => new Promise((r, j) => { const i = document.getElementById(id); i.onload = () => r(i); i.onerror = j; i.src = src; });
        const [a, b] = await Promise.all([load('a', '/__mockup/${MOCKUPS[screen]}'), load('b', '/__shots/${size}/${screen}.png?' + Date.now())]);
        const pix = (img, W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(img, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; };
        // palette: 4-bit-per-channel histograms on 320×180 (aspect kept by scaling both to 16:9)
        const hist = (d) => { const hst = new Map(); for (let i = 0; i < d.length; i += 4) { const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4); hst.set(k, (hst.get(k) ?? 0) + 1); } return hst; };
        const ha = hist(pix(a, 320, 180)), hb = hist(pix(b, 320, 180));
        let inter = 0; for (const [k, v] of ha) inter += Math.min(v, hb.get(k) ?? 0);
        const palette = Math.round(inter / (320 * 180) * 100);
        // layout: luminance correlation on 64×36
        const lumv = (d) => { const o = []; for (let i = 0; i < d.length; i += 4) o.push(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]); return o; };
        const la = lumv(pix(a, 64, 36)), lb = lumv(pix(b, 64, 36));
        const mean = (v) => v.reduce((s, x) => s + x, 0) / v.length;
        const ma = mean(la), mb = mean(lb);
        let num = 0, da = 0, db = 0; for (let i = 0; i < la.length; i++) { num += (la[i] - ma) * (lb[i] - mb); da += (la[i] - ma) ** 2; db += (lb[i] - mb) ** 2; }
        const layout = da && db ? Math.round(num / Math.sqrt(da * db) * 100) : 0;
        document.getElementById('f').textContent = 'palette overlap ' + palette + ' / 100 · layout correlation ' + layout + ' / 100 (rough helpers; the scores in docs/qa/visual-review.md come from looking)';
        return { palette, layout, buildSize: [b.naturalWidth, b.naturalHeight] };
      })()`);
      metrics.compare[`${screen}-${size}`] = res;
      await sleep(200);
      await b.screenshot(join(out, 'compare', `${screen}-${size}.png`));
      console.log(`  compare ${screen} ${size}: palette ${res.palette}, layout ${res.layout}`);
    }
  }
} finally {
  await b.close();
  await srv.close();
}
writeFileSync(join(out, 'metrics.json'), JSON.stringify(metrics, null, 1));
const dated = join(SHOTS_TMP, `review-${metrics.when.slice(0, 10)}-${metrics.when.slice(11).replace(':', '')}`);
mkdirSync(dated, { recursive: true });
cpSync(out, dated, { recursive: true });
console.log(`shoot: ${out} (copy in ${dated})`);
// keep the file list readable for the reviewer
console.log(JSON.parse(readFileSync(join(out, 'metrics.json'), 'utf8')).compare);
