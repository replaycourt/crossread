#!/usr/bin/env node
// Pre-renders the featured briefs to PDF (SPEC §2.5): serves a built dist/, opens each brief's print route in headless
// Edge/Chromium (tools/lib/browser.mjs: shared lock, fixed profile), waits until the page reports data-brief-ready and
// prints over CDP (Page.printToPDF, CSS page size, backgrounds on, vector text). Writes <dist>/briefs/*.pdf and lists
// them in <dist>/index.html (<meta name="crossread-briefs">) so the app links them without probing for files.
//
//   node tools/pdf.mjs [--dist dist] [--out <dist>/briefs] [--paper a4,letter] [--matchup 3429:52324:haven[:def]]...
//
// Default matchups: every `featured` entry of <dist>/data/index.json. Output: counts and sizes only (no data).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(here, '..');
const MAX_BYTES = 1.5 * 1024 * 1024;
const PAPERS = ['a4', 'letter'];

function parseArgs(argv) {
  const opts = { dist: join(ROOT, 'dist'), out: null, papers: PAPERS, matchups: [], timeoutMs: 90_000 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === '--dist') opts.dist = resolve(next());
    else if (a === '--out') opts.out = resolve(next());
    else if (a === '--paper') opts.papers = next().split(',').map((s) => s.trim().toLowerCase()).filter((p) => PAPERS.includes(p));
    else if (a === '--matchup') {
      const [home, opp, map, side = 'def'] = next().split(':');
      if (!home || !opp || !map) throw new Error('--matchup home:opp:map[:side]');
      opts.matchups.push({ home, opp, map, side });
    } else if (a === '--timeout') opts.timeoutMs = Number(next()) * 1000;
    else if (a === '--help' || a === '-h') {
      console.log('node tools/pdf.mjs [--dist dist] [--out dir] [--paper a4,letter] [--matchup home:opp:map[:side]]...');
      process.exit(0);
    } else throw new Error(`unknown argument ${a}`);
  }
  opts.out ??= join(opts.dist, 'briefs');
  return opts;
}

/** File name the app links to (keep in sync with briefFileName() in src/client/screens/brief/BriefScreen.tsx). */
export function briefFile(m, paper) {
  return `crossread-${m.home}-${m.opp}-${m.map}-${paper}.pdf`;
}

/** Pages in a PDF written by Chromium (page objects; the page-tree node is /Type /Pages). */
export function pdfPageCount(buf) {
  const text = buf.toString('latin1');
  return (text.match(/\/Type\s*\/Page(?![s\w])/g) ?? []).length;
}

/** Adds or replaces <meta name="crossread-briefs" content="…"> in index.html. */
export function withBriefMeta(html, files) {
  const tag = `<meta name="crossread-briefs" content="${files.join(',')}" />`;
  if (/<meta name="crossread-briefs"[^>]*>/.test(html)) return html.replace(/<meta name="crossread-briefs"[^>]*>/, tag);
  return html.replace('</head>', `    ${tag}\n  </head>`);
}

/**
 * Runs in the page: lists elements that leave their sheet, and boxes that cut their content (overflow hidden with
 * more content than room), except single-line cells that end in an ellipsis on purpose.
 */
const OVERFLOW_CHECK = `(() => {
  const out = [];
  const name = (el) => el.tagName.toLowerCase() + (el.classList.length ? '.' + [...el.classList].join('.') : '');
  document.querySelectorAll('.sheet').forEach((sheet, i) => {
    const s = sheet.getBoundingClientRect();
    for (const el of sheet.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || el.classList.contains('sr-only')) continue;
      if (r.right > s.right + 1 || r.bottom > s.bottom + 1) { out.push('page ' + (i + 1) + ': ' + name(el) + ' leaves the sheet by ' + Math.round(Math.max(r.right - s.right, r.bottom - s.bottom)) + ' px'); continue; }
      const clips = /(hidden|clip)/.test(cs.overflowY + cs.overflowX);
      if (clips && cs.textOverflow !== 'ellipsis' && el !== sheet && (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)) {
        out.push('page ' + (i + 1) + ': ' + name(el) + ' cuts ' + Math.max(el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth) + ' px of content');
      }
    }
  });
  return [...new Set(out)].slice(0, 12);
})()`;

async function loadBrowserLib() {
  const path = process.env.CR_BROWSER_LIB ? resolve(process.env.CR_BROWSER_LIB) : join(here, 'lib', 'browser.mjs');
  if (!existsSync(path)) throw new Error(`browser helper not found: ${relative(ROOT, path)} (tools/lib/browser.mjs, owner E; or set CR_BROWSER_LIB)`);
  return import(pathToFileURL(path).href);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const indexHtml = join(opts.dist, 'index.html');
  if (!existsSync(indexHtml)) throw new Error(`no build at ${opts.dist} (run npm run build first)`);
  let matchups = opts.matchups;
  if (matchups.length === 0) {
    const idxPath = join(opts.dist, 'data', 'index.json');
    if (!existsSync(idxPath)) throw new Error(`no data/index.json in ${opts.dist} (run npm run prep before the build)`);
    const idx = JSON.parse(readFileSync(idxPath, 'utf8'));
    matchups = (idx.featured ?? []).map((f) => ({ home: f.home, opp: f.opp, map: f.map, side: f.side ?? 'def' }));
  }
  if (matchups.length === 0) throw new Error('no matchups to render');
  mkdirSync(opts.out, { recursive: true });

  const { withBrowser, serveDir } = await loadBrowserLib();
  const srv = await serveDir(opts.dist);
  const written = [];
  const problems = [];
  try {
    await withBrowser({ owner: 'crossread pdf', gl: 'sw', width: 1280, height: 900 }, async (b) => {
      for (const m of matchups) {
        for (const paper of opts.papers) {
          const q = new URLSearchParams({ home: m.home, opp: m.opp, map: m.map, side: m.side, paper, print: '1', autoprint: '0' });
          const url = `${srv.base}index.html#/brief?${q}`;
          const t0 = Date.now();
          await b.goto('about:blank'); // a fresh document per brief: no state carried over from the previous paper
          await b.goto(url);
          const ready = await b.waitFor('document.documentElement.dataset.briefReady === "1"', opts.timeoutMs, 200);
          if (!ready) {
            problems.push(`${briefFile(m, paper)}: not ready after ${opts.timeoutMs / 1000} s`);
            continue;
          }
          // Nothing may leave its sheet or be cut inside it (QA D-6): a brief that loses its calls must fail the build.
          for (const o of await b.js(OVERFLOW_CHECK)) problems.push(`${briefFile(m, paper)}: ${o}`);
          const r = await b.send('Page.printToPDF', {
            preferCSSPageSize: true,
            printBackground: true,
            displayHeaderFooter: false,
            marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
            generateTaggedPDF: true,
          });
          const buf = Buffer.from(r.data, 'base64');
          const file = briefFile(m, paper);
          writeFileSync(join(opts.out, file), buf);
          const pages = pdfPageCount(buf);
          const kb = Math.round(buf.length / 1024);
          console.log(`pdf ${file}: ${pages} pages, ${kb} KB, ${Date.now() - t0} ms`);
          if (pages !== 2) problems.push(`${file}: ${pages} pages (expected 2)`);
          if (buf.length > MAX_BYTES) problems.push(`${file}: ${kb} KB over the 1.5 MB budget`);
          written.push(file);
        }
      }
      const errors = b.logs.filter((l) => l.kind === 'exception' || l.kind === 'console.error');
      for (const e of errors.slice(0, 5)) problems.push(`page ${e.kind}: ${e.text.slice(0, 200)}`);
    });
  } finally {
    await srv.close();
  }

  if (written.length > 0 && relative(opts.dist, opts.out).split(/[\\/]/)[0] === 'briefs') {
    const files = written.map((f) => `briefs/${f}`);
    writeFileSync(indexHtml, withBriefMeta(readFileSync(indexHtml, 'utf8'), files));
    console.log(`index.html lists ${files.length} pre-rendered briefs`);
  }
  const total = written.reduce((a, f) => a + statSync(join(opts.out, f)).size, 0);
  console.log(`done: ${written.length} PDFs, ${Math.round(total / 1024)} KB in ${relative(process.cwd(), opts.out) || '.'}`);
  if (problems.length) {
    for (const p of problems) console.error(`problem: ${p}`);
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e) => {
    console.error(`pdf: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  });
}
