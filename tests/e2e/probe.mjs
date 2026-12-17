// Page-side probes of the e2e harness (owner: E). `installProbe` is serialized into the page and defines
// window.__crqa; the runner calls its functions through CDP Runtime.evaluate. No dependencies, no network.
//
// QA hooks the probes read (docs/qa/README.md, "QA hooks"): [data-screen] + [data-state] on each screen root,
// [data-qa=<name>] on the regions the SPEC names. Probes that need a hook report "pending" until the hook exists.

/* eslint-disable no-undef */
export function installProbe() {
  const vis = (e) => {
    if (!e) return false;
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  };
  /** Visually hidden on purpose (screen-reader text): 1×1 box or a clip rectangle. */
  const srOnly = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return (r.width <= 1 && r.height <= 1) || (s.clip && s.clip !== 'auto') || e.classList.contains('sr-only'); };
  /** Exempt from WCAG text contrast: decorative (aria-hidden), inactive controls, lone separator glyphs. */
  const contrastExempt = (e, text) => !!e.closest('[aria-hidden="true"]') || !!e.closest('[disabled], [aria-disabled="true"], .disabled') || /^[^\p{L}\p{N}]{1,2}$/u.test(text) || srOnly(e);
  const qa = (name, root = document) => [...root.querySelectorAll(`[data-qa="${name}"]`)];
  const path = (e) => {
    const parts = [];
    for (let n = e; n && n.nodeType === 1 && parts.length < 4; n = n.parentElement) {
      let p = n.tagName.toLowerCase();
      if (n.dataset?.qa) p += `[data-qa=${n.dataset.qa}]`;
      else if (n.id) p += `#${n.id}`;
      else if (n.classList?.length) p += '.' + [...n.classList].slice(0, 2).join('.');
      parts.unshift(p);
    }
    return parts.join(' > ');
  };
  const parse = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (!m) return null;
    const [r, g, b, a = 1] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [r, g, b, a];
  };
  const lum = ([r, g, b]) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const blend = (top, under) => { const a = top[3]; return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]; };
  /** Effective background of an element: blend ancestors' background colours down to the page (opaque). */
  const background = (e) => {
    const layers = [];
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.backgroundImage && s.backgroundImage !== 'none' && !/gradient/.test(s.backgroundImage)) return null; // image: unknown
      const c = parse(s.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.999) break; }
    }
    // nothing opaque: the canvas colour (Chromium paints #121212 under color-scheme: dark, white otherwise)
    const dark = /dark/.test(getComputedStyle(document.documentElement).colorScheme) && !/light/.test(getComputedStyle(document.documentElement).colorScheme);
    let bg = dark ? [18, 18, 18, 1] : [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i--) bg = blend(layers[i], bg);
    return bg;
  };

  window.__crqa = {
    /** Screen root by hook, else the main element. */
    screenRoot(screen) {
      return document.querySelector(`[data-screen="${screen}"]`) ?? document.querySelector('main');
    },
    state(screen) {
      const root = document.querySelector(`[data-screen="${screen}"]`);
      return root ? (root.getAttribute('data-state') ?? 'no-state') : null;
    },
    hooks(screen) {
      const root = this.screenRoot(screen);
      return root ? root.querySelectorAll('[data-qa]').length : 0;
    },
    /** Generic page facts used by several checks. */
    facts(screen) {
      const root = this.screenRoot(screen);
      const text = document.body.innerText ?? '';
      const r = root?.getBoundingClientRect();
      const bad = [];
      for (const re of [/\bNaN\b/, /\bundefined\b/, /\[object Object\]/, /\bInfinity\b/, /\bnull\b/]) { const m = re.exec(text); if (m) bad.push(m[0]); }
      // clipped text: a box that hides (overflow hidden/clip, no scrolling) text of itself or its descendants beyond its
      // edges, other than an ellipsis on its own text. 1366×768 must never clip; scrolling panels are fine.
      const clipped = [];
      for (const e of document.querySelectorAll('body *')) {
        if (clipped.length >= 8) break;
        if (!e.childNodes.length || !vis(e) || srOnly(e) || e.closest('svg')) continue;
        const s = getComputedStyle(e);
        const hidesX = /hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 2;
        const hidesY = /hidden|clip/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2;
        if (!hidesX && !hidesY) continue;
        const box = e.getBoundingClientRect();
        const ownEllipsis = s.textOverflow === 'ellipsis';
        const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
        let cut = null;
        for (let n = walker.nextNode(); n && !cut; n = walker.nextNode()) {
          const pe = n.parentElement;
          if (!n.textContent.trim() || !pe || srOnly(pe) || !vis(pe)) continue;
          if (ownEllipsis && pe === e) continue; // the element's own ellipsis is a deliberate cut
          if (pe !== e && getComputedStyle(pe).textOverflow === 'ellipsis') continue;
          // text inside a nested scroller is reachable by scrolling
          let scroller = false;
          for (let p = pe; p && p !== e; p = p.parentElement) { const ps = getComputedStyle(p); if (/auto|scroll/.test(ps.overflowX + ps.overflowY)) { scroller = true; break; } }
          if (scroller) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const r of range.getClientRects()) {
            if ((hidesX && (r.right > box.right + 2 || r.left < box.left - 2)) || (hidesY && (r.bottom > box.bottom + 2 || r.top < box.top - 2))) { cut = n.textContent.trim().slice(0, 16); break; }
          }
        }
        if (cut) clipped.push(`${path(e)} hides "${cut}"`);
      }
      // nothing may stick out of the viewport sideways (1366×768 must never clip; panels scroll)
      const overflowX = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth;
      const footer = document.querySelector('footer');
      return {
        title: document.title,
        rootFound: !!root,
        rootHeight: r ? Math.round(r.height) : 0,
        textLength: (root?.innerText ?? '').trim().length,
        badTokens: bad,
        clipped,
        overflowX,
        pageScrollY: document.documentElement.scrollHeight - innerHeight,
        footerText: footer?.innerText ?? '',
        // the disclosure (SPEC §8.4) must be readable in full: no ellipsis or hidden overflow on its text
        footerCut: footer ? [...footer.querySelectorAll('*'), footer].filter((e) => vis(e) && e.scrollWidth > e.clientWidth + 1 && /hidden|clip/.test(getComputedStyle(e).overflowX)).map(path) : [],
        tabs: [...document.querySelectorAll('nav a, nav button, [role=tab]')].filter(vis).map((t) => ({ text: t.innerText.trim(), current: t.getAttribute('aria-current') === 'page' || t.getAttribute('aria-selected') === 'true' })),
        hash: location.hash,
      };
    },
    /** True when a selector (or data-qa name) is present and visible; count of visible matches. */
    count(selector) {
      return [...document.querySelectorAll(selector)].filter(vis).length;
    },
    qaCount(name) { return qa(name).filter(vis).length; },
    qaText(name) { return qa(name).filter(vis).map((e) => e.innerText.trim()); },
    /** Non-blank canvases (some painted pixel) among the visible canvases under a root selector. */
    canvases(rootSel = 'body') {
      const root = document.querySelector(rootSel);
      if (!root) return { total: 0, painted: 0 };
      const list = [...root.querySelectorAll('canvas')].filter(vis);
      let painted = 0;
      for (const c of list) {
        try {
          const ctx = c.getContext('2d', { willReadFrequently: true });
          if (!ctx) { painted++; continue; } // webgl canvas: count as painted
          const { width: w, height: h } = c;
          const data = ctx.getImageData(0, 0, w, h).data;
          for (let i = 3; i < data.length; i += 4 * 97) if (data[i] > 0) { painted++; break; }
        } catch { painted++; }
      }
      return { total: list.length, painted };
    },
    /** WCAG AA contrast of visible text against its effective background (4.5:1, 3:1 for large text). */
    contrast(rootSel = 'body') {
      const root = document.querySelector(rootSel) ?? document.body;
      const fails = [];
      let checked = 0;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const e = n.parentElement;
        if (!e || seen.has(e) || !n.textContent.trim() || !vis(e)) continue;
        seen.add(e);
        if (contrastExempt(e, n.textContent.trim())) continue;
        const s = getComputedStyle(e);
        const inSvg = !!e.closest('svg');
        let fgRaw = parse(inSvg ? (s.fill && s.fill !== 'none' ? s.fill : s.color) : s.color);
        let bg = background(e);
        if (!fgRaw || !bg) continue;
        if (inSvg && s.fillOpacity && Number(s.fillOpacity) < 1) fgRaw = [fgRaw[0], fgRaw[1], fgRaw[2], fgRaw[3] * Number(s.fillOpacity)];
        // SVG labels over a canvas (the map): the real background is the canvas pixel under the label's centre
        if (inSvg) {
          const r = e.getBoundingClientRect();
          const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
          const canvas = document.elementsFromPoint(cx, cy).find((x) => x.tagName === 'CANVAS');
          if (canvas) {
            try {
              const cr = canvas.getBoundingClientRect();
              const px = canvas.getContext('2d', { willReadFrequently: true })?.getImageData(Math.floor((cx - cr.x) * canvas.width / cr.width), Math.floor((cy - cr.y) * canvas.height / cr.height), 1, 1).data;
              if (px) bg = blend([px[0], px[1], px[2], px[3] / 255], bg);
            } catch { /* tainted or webgl: keep the CSS background */ }
          }
        }
        const fg = fgRaw[3] < 1 ? blend(fgRaw, bg) : fgRaw;
        const opacity = [...(function* () { for (let p = e; p && p.nodeType === 1; p = p.parentElement) yield Number(getComputedStyle(p).opacity); })()].reduce((a, b) => a * b, 1);
        const fgEff = opacity < 1 ? blend([...fg.slice(0, 3), opacity], bg) : fg;
        const l1 = lum(fgEff), l2 = lum(bg);
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        const size = parseFloat(s.fontSize);
        const bold = Number(s.fontWeight) >= 700;
        const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
        checked++;
        if (ratio < need) fails.push({ el: path(e), ratio: Math.round(ratio * 100) / 100, need, size: Math.round(size), text: n.textContent.trim().slice(0, 24) });
      }
      fails.sort((a, b) => a.ratio - b.ratio);
      return { checked, failed: fails.length, worst: fails.slice(0, 6) };
    },
    /**
     * Text drawn over other text (layout collisions): line boxes of text nodes of different elements (neither inside the
     * other) whose intersection covers > 25 % of the smaller box. HTML text only (SVG map labels have their own placer).
     */
    overlapText(rootSel = 'body') {
      const root = document.querySelector(rootSel) ?? document.body;
      const boxes = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const e = n.parentElement;
        if (!e || !n.textContent.trim() || e.closest('svg') || !vis(e) || srOnly(e)) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const raw of range.getClientRects()) {
          // clip to the viewport and to every ancestor that clips (scrolling panels, ellipsis boxes): only visible ink counts
          let r = { left: Math.max(raw.left, 0), top: Math.max(raw.top, 0), right: Math.min(raw.right, innerWidth), bottom: Math.min(raw.bottom, innerHeight) };
          for (let p = e; p && p !== document.body; p = p.parentElement) {
            const s = getComputedStyle(p);
            if (/auto|scroll|hidden|clip/.test(s.overflowY + ' ' + s.overflowX)) {
              const pr = p.getBoundingClientRect();
              r = { left: Math.max(r.left, pr.left), top: Math.max(r.top, pr.top), right: Math.min(r.right, pr.right), bottom: Math.min(r.bottom, pr.bottom) };
            }
          }
          r.width = r.right - r.left;
          r.height = r.bottom - r.top;
          if (r.width >= 2 && r.height >= 2) boxes.push({ e, r, t: n.textContent.trim().slice(0, 20) });
        }
      }
      const hits = [];
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          if (a.e === b.e || a.e.contains(b.e) || b.e.contains(a.e)) continue;
          const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
          const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
          if (w <= 0 || h <= 0) continue;
          const small = Math.min(a.r.width * a.r.height, b.r.width * b.r.height);
          if (w * h > 0.25 * small) hits.push(`"${a.t}" × "${b.t}" (${path(a.e)} / ${path(b.e)})`);
        }
      }
      return { boxes: boxes.length, count: hits.length, first: hits.slice(0, 4) };
    },
    /** Basic accessibility facts: unnamed buttons/links, images without alt, inputs without label, tab order. */
    a11y() {
      const name = (e) => (e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText || e.getAttribute('aria-labelledby') && document.getElementById(e.getAttribute('aria-labelledby'))?.innerText || '').trim();
      const unnamed = [...document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=switch], [role=checkbox]')].filter(vis).filter((e) => !name(e)).map(path);
      const noAlt = [...document.querySelectorAll('img')].filter((e) => !e.hasAttribute('alt')).map(path);
      const noLabel = [...document.querySelectorAll('input, select, textarea')].filter(vis).filter((e) => !e.labels?.length && !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby')).map(path);
      const svgsWithoutTitle = [...document.querySelectorAll('svg')].filter(vis).filter((s) => s.getBoundingClientRect().width > 120 && !s.querySelector('title') && !s.getAttribute('aria-label') && !s.getAttribute('aria-hidden') && !s.getAttribute('role')).length;
      return { unnamed: unnamed.slice(0, 6), unnamedCount: unnamed.length, noAlt: noAlt.length, noLabel: noLabel.slice(0, 4), noLabelCount: noLabel.length, largeSvgWithoutName: svgsWithoutTitle, lang: document.documentElement.lang };
    },
    /** Where Tab moves focus: the first `steps` focus targets and whether each shows a visible focus style. */
    focusInfo() {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const s = getComputedStyle(e);
      const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none');
      return { el: path(e), visible: vis(e), ring };
    },
    /** Elements to hover for tooltips: centre of the first visible [data-qa=name]. */
    centerOf(selector) {
      const e = [...document.querySelectorAll(selector)].find(vis);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
    },
    /** Every number shown as a proportion should carry its sample: counts n/N patterns and bare percentages in a root. */
    honesty(rootSel) {
      const root = document.querySelector(rootSel);
      if (!root) return null;
      const t = root.innerText;
      const nN = (t.match(/\b\d{1,5}\s*(?:\/|of)\s*\d{1,5}\b/g) ?? []).length;
      const pct = (t.match(/\b\d{1,3}(?:\.\d)?\s?%/g) ?? []).length;
      const ci = (t.match(/\bCI\b|\binterval\b|\d\s?[–-]\s?\d+\s?%/g) ?? []).length;
      return { nN, pct, ci };
    },
    /** Cumulative layout shift since the observer started (see startCls). */
    startCls() {
      window.__crqaCls = 0;
      try {
        new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__crqaCls += e.value; }).observe({ type: 'layout-shift', buffered: false });
      } catch { window.__crqaCls = -1; }
      return true;
    },
    cls() { return Math.round((window.__crqaCls ?? -1) * 1000) / 1000; },
  };
  return true;
}
