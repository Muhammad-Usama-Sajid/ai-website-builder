// FINISH + CHECK of a corrected page (rule 2026-11-24: the built result is MEASURED, never judged by eye).
// Read-only on the site; writes a local review proposal when requested.
//   1. Reads every block of the built page at 1440 wide (real position of its content, in pixels).
//   2. Matches the blocks to the measured plan (data/clients/<id>/design/exact-<page>.json).
//   3. Proposes a section-scoped gradient overlay on banners for review.
//   4. Prints every block's offset from the approved design and FAILS when one is more than the tolerance.
//   SQSP_SITE_URL=<site> node squarespace/finish-section.js <clientId> <page> [--sections 1,2] [--tolerance 8] [--no-css]
import fs from 'node:fs';
import path from 'node:path';
import { pixelTranslation, writeCssProposal } from './css-review.mjs';
import { DATA, readJson } from '../server/util.js';
import { practiceBrowser, openPracticePage, previewOf } from './practice.js';
import { designForm } from './form-design.mjs';
import { overlapFaults, colourFar, colourName, sizeFault, alphaOf, rgbOf } from './visual-faults.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const arg = (n, d = null) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const [clientId, pageName] = process.argv.slice(2);
const CLIENT = path.join(DATA, 'clients', clientId ?? '-');
const exact = readJson(path.join(CLIENT, 'design', `exact-${pageName}.json`));
// A COPY of the page (FINISH_URL_ID=<its address>, 25 Nov: the page-data layout tests): checked READ-ONLY. Its blocks
// have new ids, so no CSS is written or saved and the block pairs of the real page are not overwritten.
const COPY_URL = String(process.env.FINISH_URL_ID ?? '').replace(/^[/]+/, '');
if (COPY_URL && !process.argv.includes('--no-css')) process.argv.push('--no-css');
const urlId = COPY_URL || readJson(path.join(CLIENT, 'build.json'))?.pages?.[pageName]?.urlId;
if (!exact || !urlId) { console.log('Usage: SQSP_SITE_URL=<site> node squarespace/finish-section.js <clientId> <page>  (needs design/exact-<page>.json: run exact-place.js --write)'); process.exit(1); }
const only = arg('--sections') ? new Set(arg('--sections').split(',').map(Number)) : null;
const TOL = Number(arg('--tolerance', 8));
const norm = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim().toLowerCase(); // "14 ." = "14."

// WHAT IS VISIBLE of a picture or shape (25 Nov: a 72x84 logo drawn by CSS in a 44px block was CUT by its block: the
// "B" of the monogram was gone while its frame measured 72x84 and the check passed). Each picture/shape is scrolled
// into view; its drawn box is cut by every ancestor that clips (overflow not visible, clip-path) and 5x5 points over the
// drawn box ask which element a person sees there (elementFromPoint honours clipping and stacking).
async function addVisible(frame, secs) {
  const ids = secs.flatMap((s) => s.blocks.filter((b) => (b.type === 'image' || b.type === 'shape') && b.id).map((b) => b.id));
  if (!ids.length) return;
  const vis = await frame.evaluate(async (ids) => {
    const out = {};
    for (const id of ids) {
      const fe = document.querySelector(`.fe-block-${CSS.escape(id)}`); if (!fe) continue;
      const img = fe.querySelector('img'); const el = img ?? fe.querySelector('.sqs-shape-block-container'); if (!el) continue;
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const q = el.getBoundingClientRect(); if (q.width < 2 || q.height < 2) continue;
      let d = { l: q.left, t: q.top, r: q.right, b: q.bottom };
      if (img && getComputedStyle(img).objectFit === 'contain') {
        const m = String(img.getAttribute('data-image-dimensions') || '').match(/(\d+)x(\d+)/);
        const nat = img.naturalWidth > 0 && img.naturalHeight > 0 ? [img.naturalWidth, img.naturalHeight] : m ? [Number(m[1]), Number(m[2])] : null;
        if (nat) { const k = Math.min(q.width / nat[0], q.height / nat[1]); const dw = nat[0] * k; const dh = nat[1] * k; const op = getComputedStyle(img).objectPosition.split(' ').map((v) => parseFloat(v) / 100); const ox = Number.isFinite(op[0]) ? op[0] : 0.5; const oy = Number.isFinite(op[1]) ? op[1] : 0.5; d = { l: q.left + (q.width - dw) * ox, t: q.top + (q.height - dh) * oy, r: q.left + (q.width - dw) * ox + dw, b: q.top + (q.height - dh) * oy + dh }; }
      }
      const drawn = { w: d.r - d.l, h: d.b - d.t };
      const v = { ...d }; const clippers = [];
      for (let e = el.parentElement; e && e !== document.documentElement; e = e.parentElement) {
        const s = getComputedStyle(e); const cx = s.overflowX !== 'visible' || (s.clipPath && s.clipPath !== 'none'); const cy = s.overflowY !== 'visible' || (s.clipPath && s.clipPath !== 'none');
        if (cx || cy) { const a = e.getBoundingClientRect(); const before = (v.r - v.l) * (v.b - v.t); if (cx) { v.l = Math.max(v.l, a.left); v.r = Math.min(v.r, a.right); } if (cy) { v.t = Math.max(v.t, a.top); v.b = Math.min(v.b, a.bottom); } if ((Math.max(0, v.r - v.l) * Math.max(0, v.b - v.t)) < before - 4) clippers.push(String(e.className || e.tagName).split(' ')[0].slice(0, 40)); }
        if (e.matches('section[data-section-id]')) break;
      }
      let seen = 0; let asked = 0;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
        const px = d.l + drawn.w * (0.1 + 0.2 * i); const py = d.t + drawn.h * (0.1 + 0.2 * j);
        if (px < 0 || py < 0 || px > innerWidth || py > innerHeight) continue;
        asked++; const hit = document.elementFromPoint(px, py);
        if (hit && (fe.contains(hit) || hit.closest('[class*="sqs-editor"], [class*="toolbar"]'))) seen++;
      }
      out[id] = { dw: Math.round(drawn.w), dh: Math.round(drawn.h), vw: Math.round(Math.max(0, v.r - v.l)), vh: Math.round(Math.max(0, v.b - v.t)), seen, asked, by: clippers.slice(0, 2) };
    }
    scrollTo(0, 0);
    return out;
  }, ids).catch(() => ({}));
  for (const s of secs) for (const b of s.blocks) if (vis[b.id]) b.vis = vis[b.id];
}

const read = async () => {
  const { hidden, ctx } = await practiceBrowser({ readOnly: true });
  try {
    const { page } = await openPracticePage(ctx, urlId);
    for (let k = 0; k < 5; k++) { const fb = await (await previewOf(page).frameElement()).boundingBox(); if (!fb || Math.abs(fb.width - 1440) < 2) break; const vp = page.viewportSize(); await page.setViewportSize({ width: Math.round(vp.width + 1440 - fb.width), height: vp.height }); await sleep(2500); }
    const res = await previewOf(page).evaluate(() => [...document.querySelectorAll('section[data-section-id]')].filter((s) => !s.closest('header, footer')).map((s) => {
      const st = s.getBoundingClientRect();
      const g = s.querySelector('.fluid-engine');
      // The section's own ground colour (null over a background photo): a text must be readable on it.
      const ground = (() => { const sb = s.querySelector('.section-background'); if (sb?.querySelector('img, video')) return null; for (const e of [sb?.querySelector('.section-background-overlay'), sb, s]) { const c = e ? getComputedStyle(e).backgroundColor : ''; const m = c.match(/[\d.]+/g) ?? []; if (m.length >= 3 && (m.length < 4 || Number(m[3]) > 0.9)) return c; } return null; })();
      const bgImg = s.querySelector('.section-background img, .section-background-content img');
      return { id: s.getAttribute('data-section-id'), bg: bgImg ? (bgImg.dataset.src || bgImg.getAttribute('data-image') || bgImg.currentSrc || bgImg.src || 'present') : null, height: Math.round(st.height), width: Math.round(st.width), ground, rows: g ? getComputedStyle(g).gridTemplateRows.split(' ').length : 0, gridMargin: g ? parseFloat(getComputedStyle(g).marginBottom) : 0, blocks: [...s.querySelectorAll('.fe-block')].map((fe, order) => {
        const id = ([...fe.classList].find((c) => /^fe-block-./.test(c)) || '').replace('fe-block-', '');
        // A FORM block first (25 Nov: a form's own texts and submit button made it read as a text or button block, so the
        // plan's form was "NOT FOUND on the page" every round while the page had it).
        const form = fe.querySelector('.sqs-block-form, .form-block, form, [class*="form-wrapper"]');
        const html = form ? null : fe.querySelector('.sqs-html-content'); const btn = form ? null : fe.querySelector('.sqs-block-button-element'); const hr = form ? null : fe.querySelector('hr, .sqs-block-horizontalrule hr');
        let r;
        if (html && html.children.length) { const a = html.firstElementChild.getBoundingClientRect(); const z = html.lastElementChild.getBoundingClientRect(); const xs = [...html.children].map((c) => c.getBoundingClientRect()); r = { left: Math.min(...xs.map((q) => q.left)), top: a.top, right: Math.max(...xs.map((q) => q.right)), bottom: z.bottom }; }
        else { const sb = btn || hr ? null : fe.querySelector('.sqs-shape-block-container'); const q = sb?.getBoundingClientRect(); r = q && q.width > 2 && q.height > 2 ? q : (btn ?? hr ?? fe).getBoundingClientRect(); } // a shape is its DRAWN box (it can be given the design's size inside its grid cells)
        const type = form ? 'form' : html ? 'text' : btn ? 'button' : hr ? 'line' : fe.querySelector('.sqs-block-shape, [data-definition-name*="shape"]') ? 'shape' : fe.querySelector('img, .fluid-image-container, .sqs-block-image, [data-definition-name*="imageFluid"]') ? 'image' : 'other';
        const img = fe.querySelector('img'); const first = html?.firstElementChild;
        // A picture shown WHOLE (fit, a logo) is where it is DRAWN inside its frame, not its block (25 Nov: a logo half the
        // design's size inside a badge looked right to the check because its block had the right size).
        if (type === 'image' && img && getComputedStyle(img).objectFit !== 'contain') { const c = fe.querySelector('.fluid-image-container'); const q = c?.getBoundingClientRect(); if (q && q.width > 2 && q.height > 2) r = q; }
        // A LAZY picture not loaded yet (naturalWidth 0; 25 Nov: a logo far down the page read as its 44x112 BLOCK while it was drawn 72x84) takes its shape from data-image-dimensions, and its frame (never the block) when even that is missing.
        const nat = (() => { if (!img) return null; if (img.naturalWidth > 0 && img.naturalHeight > 0) return [img.naturalWidth, img.naturalHeight]; const m = String(img.getAttribute('data-image-dimensions') || '').match(/(\d+)x(\d+)/); return m ? [Number(m[1]), Number(m[2])] : null; })();
        if (type === 'image' && img && !nat && getComputedStyle(img).objectFit === 'contain') { const c = fe.querySelector('.fluid-image-container'); const q = c?.getBoundingClientRect(); if (q && q.width > 2 && q.height > 2) r = q; }
        if (type === 'image' && img && nat && getComputedStyle(img).objectFit === 'contain') { const q = img.getBoundingClientRect(); const k = Math.min(q.width / nat[0], q.height / nat[1]); const dw = nat[0] * k; const dh = nat[1] * k; const op = getComputedStyle(img).objectPosition.split(' ').map((v) => parseFloat(v) / 100); const ox = Number.isFinite(op[0]) ? op[0] : 0.5; const oy = Number.isFinite(op[1]) ? op[1] : 0.5; if (q.width > 2 && q.height > 2) r = { left: q.left + (q.width - dw) * ox, top: q.top + (q.height - dh) * oy, right: q.left + (q.width - dw) * ox + dw, bottom: q.top + (q.height - dh) * oy + dh }; }
        // WHAT A PERSON SEES (25 Nov): where the WORDS are (not their full-width box), the lines and colour of
        // each part, a word broken across two lines, the stacking order, and whether the block is shown at all.
        const more = (() => {
          const cs = getComputedStyle(fe); const out = { z: [Number(cs.zIndex) || 0, order], gone: cs.display === 'none' || cs.visibility === 'hidden', translate: cs.translate, ink: null, kids: [], broken: null };
          if (!html) return out;
          const rects = (node, a, z) => { const rg = document.createRange(); if (a == null) rg.selectNodeContents(node); else { rg.setStart(node, a); rg.setEnd(node, z); } return [...rg.getClientRects()].filter((q) => q.width > 0.5 && q.height > 1); };
          const lines = (rs) => { const mids = []; for (const q of rs) { const m = q.top + q.height / 2; if (!mids.some((v) => Math.abs(v - m) < q.height * 0.5)) mids.push(m); } return mids.length; };
          const all = []; let words = 0;
          for (const kid of html.children) {
            const w = document.createTreeWalker(kid, NodeFilter.SHOW_TEXT); const mine = [];
            for (let n = w.nextNode(); n; n = w.nextNode()) {
              if (!n.textContent.trim()) continue;
              mine.push(...rects(n));
              if (/^H[1-4]$/.test(kid.tagName) && !out.broken) for (const m of n.textContent.matchAll(/[^\s\-–—/]{3,}/g)) { if (++words > 40) break; if (lines(rects(n, m.index, m.index + m[0].length)) > 1) { out.broken = m[0]; break; } }
            }
            const ks = getComputedStyle(kid);
            // the first word of each drawn line of a heading; a Monospace part's visible dot (::before)
            const starts = /^H[1-4]$/.test(kid.tagName) ? (() => { const ws = []; const tw = document.createTreeWalker(kid, NodeFilter.SHOW_TEXT); for (let n = tw.nextNode(); n; n = tw.nextNode()) for (const m of n.textContent.matchAll(/\S+/g)) { const q = rects(n, m.index, m.index + m[0].length)[0]; if (q) ws.push({ t: m[0].toLowerCase(), c: q.top + q.height / 2, h: q.height }); } const o = []; let last = null; for (const x of ws) { if (last == null || x.c - last.c > 0.5 * Math.min(x.h, last.h)) { o.push(x.t); last = x; } } /* same line: centres within half a word height (an accent word in another font sits a few px higher) */ return o; })() : null;
            const dot = kid.tagName === 'PRE' ? (() => { const b4 = getComputedStyle(kid, '::before'); if (b4.content === 'none' || b4.display === 'none' || b4.visibility === 'hidden') return false; const txt = b4.content.replace(/^["']|["']$/g, '').trim(); const bgOn = b4.backgroundColor !== 'rgba(0, 0, 0, 0)' && b4.backgroundColor !== 'transparent' && parseFloat(b4.width) > 0 && parseFloat(b4.height) > 0; return txt.length > 0 || bgOn; })() : false;
            out.kids.push({ starts, dot, em: kid.querySelectorAll('em').length, cls: String(kid.className || ''), tag: kid.tagName, lines: lines(mine), color: ks.color, bg: (() => { const solid = (c) => { const m = String(c).match(/[\d.]+/g) ?? []; return m.length >= 3 && (m.length < 4 || Number(m[3]) > 0.9); }; if (solid(ks.backgroundColor)) return ks.backgroundColor; const af = getComputedStyle(kid, '::after'); return af.content !== 'none' && af.position === 'absolute' && solid(af.backgroundColor) ? af.backgroundColor : ks.backgroundColor; })(), lh: parseFloat(ks.lineHeight) || parseFloat(ks.fontSize) * 1.2, stroke: parseFloat(ks.webkitTextStrokeWidth) > 0 });
            all.push(...mine);
          }
          if (all.length) { const l = Math.min(...all.map((q) => q.left)); const rr = Math.max(...all.map((q) => q.right)); out.ink = { x: Math.round(l - st.left), w: Math.round(rr - l) }; }
          return out;
        })();
        return { ...more, id, type, submit: form ? (() => { const t = ((form.querySelector('button[type="submit"], input[type="submit"], button') || {}).textContent || '').replace(/\s+/g, ' ').trim(); const h = t.length / 2; return (t.length % 2 === 0 && t.slice(0, h) === t.slice(h) ? t.slice(0, h) : t) || null; })() : null, /* (the button draws its words twice for its hover effect) */ ar: nat ? nat[0] / nat[1] : null, hrc: hr ? (() => { const hs = getComputedStyle(hr); return parseFloat(hs.borderTopWidth) >= 1 && hs.borderTopStyle !== 'none' ? hs.borderTopColor : hs.backgroundColor; })() : null, fields: form ? [...form.querySelectorAll('label, legend, .title, input[placeholder], textarea[placeholder], select')].map((e) => (e.tagName === 'SELECT' ? 'select' : (e.textContent || '').trim() || e.getAttribute('placeholder') || '').trim().toLowerCase()).filter(Boolean).slice(0, 30) : null, crop: img ? getComputedStyle(img).objectPosition : null, src: img ? (img.dataset.src || img.getAttribute('data-image') || img.currentSrc || img.src || '') : '', bfill: btn ? getComputedStyle(btn).backgroundColor : null, bf: btn ? (() => { const bs = getComputedStyle(btn); return { px: parseFloat(bs.fontSize), ls: parseFloat(bs.letterSpacing) || 0, upper: bs.textTransform === 'uppercase', ul: parseFloat(bs.borderBottomWidth) >= 1 && bs.borderBottomStyle !== 'none' }; })() : null, blk: (() => { const q = fe.getBoundingClientRect(); return { x: Math.round(q.left - st.left), w: Math.round(q.width) }; })(), /* a button's own type; the BLOCK's own box (a rule is paired by its block, not by its CSS-sized line) */ covered: (() => { if (type !== 'image' || !img || getComputedStyle(img).objectFit !== 'contain') return false; const pts = [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7], [0.5, 0.5]]; let hidden = 0; for (const [fx, fy] of pts) { const e = document.elementFromPoint(r.left + (r.right - r.left) * fx, r.top + (r.bottom - r.top) * fy); if (e && !fe.contains(e) && !e.closest('[class*="sqs-editor"], [class*="toolbar"]')) hidden++; } return hidden >= 3; })(), color: first ? getComputedStyle(first).color : btn ? getComputedStyle(btn).color : null, filled: !!fe.querySelector('.content-fill'), cut: (() => { const c = fe.querySelector('.fluid-image-container, .sqs-shape-block-container'); const v = c ? getComputedStyle(c).clipPath : 'none'; return v && v !== 'none' ? v : null; })(), logo: /[/]logo-/i.test(fe.querySelector('img')?.getAttribute('data-src') ?? fe.querySelector('img')?.src ?? ''), fill: (() => { const sh = fe.querySelector('svg.sqs-shape rect, svg.sqs-shape path'); return sh ? getComputedStyle(sh).fill : null; })(), line: (() => { const sh = fe.querySelector('svg.sqs-shape rect, svg.sqs-shape path'); const c = fe.querySelector('.sqs-shape-block-container'); if (!sh && !c) return null; const s1 = sh ? getComputedStyle(sh) : null; const s2 = c ? getComputedStyle(c) : null; return { stroke: s1?.stroke ?? null, sw: s1 ? parseFloat(s1.strokeWidth) || 0 : 0, so: s1 ? Number(s1.strokeOpacity) : 1, af: c ? getComputedStyle(c, '::after').content : 'none', fo: s1 ? Number(s1.fillOpacity) * Number(getComputedStyle(fe.querySelector('.sqs-shape-block-container svg') ?? sh).opacity || 1) : 1, bw: s2 ? parseFloat(s2.borderTopWidth) || 0 : 0, bs: s2?.borderTopStyle ?? 'none', bc: s2?.borderTopColor ?? null }; })(), /* a FRAME shape's stroke (svg stroke or a container border) and how much of its fill shows */ text: (fe.innerText || '').replace(/\s+/g, ' ').trim(), x: Math.round(r.left - st.left), y: Math.round(r.top - st.top), w: Math.round(r.right - r.left), h: Math.round(r.bottom - r.top) };
      }) };
    }));
    await addVisible(previewOf(page), res);
    return res;
  } finally { await hidden.close(); }
};

const built = await read();
const css = []; const report = []; let bad = 0; let total = 0;
// LABELS (owner, 25 Nov: "mention which code belongs to which section"): every line is kept with its section
// and what it is for, and written under a comment naming the page, section and block.
// The plan's sections (phone corner cuts of shapes: block.phoneClip, from exact-phone.js).
// The client's LOGOS (logos/logos.json): a logo is never cut, whatever its file is called.
const LOGOS = new Set((readJson(path.join(CLIENT, 'logos', 'logos.json')) ?? []).map((l) => String(l.name ?? '').toLowerCase()).filter(Boolean));
const PLAN_SECS = readJson(path.join(CLIENT, 'design.json'))?.plan?.pages?.find((q) => q.slug === (pageName === 'home' ? '/' : `/${pageName}`))?.sections ?? [];
let CUR = { s: 0, what: '' };
const BANNER_GRADIENT = 'Banner gradient over the native background image';
const push0 = css.push.bind(css);
css.push = (...ls) => {
  if (CUR.what === BANNER_GRADIENT) for (const l of ls) push0({ s: CUR.s, what: CUR.what, l });
  return css.length;
};
// Existing treatment details from earlier builds. Position proposals use the rendered translate instead.
const nudgeFile = path.join(CLIENT, 'design', `nudge-${pageName}.json`);
const shifts = readJson(nudgeFile, {});
// SECTION HEIGHT TRIM (26 Nov): a section taller than its design only by EMPTY space below its lowest block (whole rows
// cannot give the design's height: a 52px row pitch rounds a 1412px design to 1438; a form grows its rows) is trimmed by
// a negative bottom margin on its grid, by section id, desktop only, never into the design's own space below its content.
// The measured height already includes the current trim, so use the rendered grid's margin.
// The Monospace label line box: the site's Monospace size (foundation.json) x 1.4, the design's label line height (owner: ~15.4px).
const MONO_LH = Math.round(Number(readJson(path.join(CLIENT, 'foundation.json'))?.fonts?.monospace?.px?.Miscellaneous ?? 11) * 1.4 * 10) / 10;
const STORED = fs.existsSync(path.join(CLIENT, 'files')) ? fs.readdirSync(path.join(CLIENT, 'files')) : []; // the card's files, "<id>-<name>"
const correct = process.argv.includes('--correct');
const PAIRED = {};
for (const sec of exact) {
  if (only && !only.has(sec.section)) continue;
  const b = built[sec.section - 1];
  if (!b) { report.push(`section ${sec.section}: NOT on the page`); bad++; continue; }
  // A PLAN section the design has NO section for (25 Nov: a second closing word strip, a normal-size heading in a 224px
  // band; it was never checked because nothing in the design matched it): a block-level fault, never skipped.
  if (sec.unmatched) { report.push(`section ${sec.section}: height ${b.height}px (the design has no such section)`); report.push(`  SIZE section ${sec.section}: the design has no section for it (${b.height}px, ${b.blocks.length} block(s)): a leftover section of the plan`); bad++; continue; }
  const used = new Set();
  // BLOCK-LEVEL FAULTS (owner, 25 Nov: "97% does not mean a block left messed up"): every matched block of the
  // section is kept with its boxes, and each fault a person sees is a line "  KEYWORD ..." under the section and a
  // problem (the page cannot pass with one): OVERLAP, COLOUR, WRAP, SIZE, MISSING (see visual-faults.js).
  const seen = [];
  const fault = (line) => { report.push(`  ${line}`); bad++; };
  // MONOSPACE LABELS: the design's line box (owner, 26 Nov: "scoped to the NEW pages only, the original pages untouched"):
  // a label's line is drawn in the paragraph line box of its <pre> (17px x 1.7 = 29px) while the design's is ~15px; two-line
  // labels came out 58px for 31. One rule per section of THIS page (by section id, so no other page changes).
  CUR = { s: sec.section, what: `Monospace labels: line box ${MONO_LH}px as the design (this page's sections only)` };
  css.push(`section[data-section-id="${b.id}"] .sqs-html-content pre { line-height: ${MONO_LH}px !important; }`);
  CUR = { s: sec.section, what: 'section background photo and gradient' };
  if (sec.background) {
    const sel = `section[data-section-id="${b.id}"] .section-background`;
    const purpose = PLAN_SECS[sec.section - 1]?.purpose ?? '';
    if (/\b(hero|banner)\b/i.test(purpose) && /^(?:repeating-)?(?:linear|radial|conic)-gradient\(/i.test(sec.background.overlay ?? '')) {
      CUR.what = BANNER_GRADIENT;
      css.push(`${sel}::after { content: ""; position: absolute; inset: 0; z-index: 1; pointer-events: none; background: ~"${sec.background.overlay.replace(/"/g, "'")}"; }`);
      CUR.what = 'section background photo and gradient';
    }
  }
  const want = Math.round(sec.height);
  report.push(`section ${sec.section}: height ${b.height}px (design ${want}px, ${b.height - want >= 0 ? '+' : ''}${b.height - want}), rows ${b.rows} (plan ${sec.rows})`);
  // BACKGROUND (25 Nov: a band scored 47/47 with its background photo gone, plain black): a section whose plan has a
  // background photo must show that picture (compared by the card file's 12-character id, else by its name).
  if (sec.background?.file) {
    const nameKey = (v) => decodeURIComponent(String(v ?? '').split(/[\\/]/).pop().split('?')[0]).replace(/\+/g, ' ').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/^[a-z0-9]{12}-/, '').replace(/[^a-z0-9]+/g, '');
    const idKey = (v) => (decodeURIComponent(String(v ?? '').split(/[\\/]/).pop()).match(/^([a-z0-9]{12})-/i)?.[1] ?? '').toLowerCase();
    const stored = STORED.find((q) => q.replace(/^[a-z0-9]{12}-/i, '').toLowerCase() === String(sec.background.file).toLowerCase());
    const wantId = stored ? stored.slice(0, 12).toLowerCase() : '';
    if (!b.bg) fault(`BACKGROUND section ${sec.section}: design has a background photo (${sec.background.file}), the page has none`);
    else if (b.bg !== 'present' && !(wantId && idKey(b.bg) === wantId) && nameKey(b.bg) !== nameKey(sec.background.file) && !nameKey(sec.background.file).startsWith(nameKey(b.bg))) fault(`BACKGROUND section ${sec.section}: design has a background photo (${sec.background.file}), the page has a different one (${decodeURIComponent(String(b.bg).split('/').pop()).slice(0, 50)})`);
  }
  // GROUND (25 Nov: a black design section was built light, its light card invisible on it): the section's own colour
  // against the design's, by lightness (a section with a background photo is checked above).
  if (!sec.background?.file && sec.ground && b.ground) { const L = (c) => { const m = String(c).match(/[\d.]+/g) ?? []; return m.length >= 3 ? (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 : null; }; const a = L(sec.ground); const c = L(b.ground); if (a != null && c != null && Math.abs(a - c) > 0.4) fault(`BACKGROUND section ${sec.section}: the page's ground is ${b.ground}, the design's ${sec.ground} (${a < c ? 'a dark section built light' : 'a light section built dark'})`); }
  // PLAN BLOCKS THE DESIGN HAS NO ELEMENT FOR (25 Nov: a hero button with other words and place stood on the footer row;
  // it was never matched, so never checked): each is a CONTENT fault until the plan follows the design.
  for (const e of sec.extra ?? []) if (!/^(shape|line)$/.test(e.type)) fault(`CONTENT ${e.type} "${String(e.text ?? '').slice(0, 30)}": a plan block the approved design has no element for (planned ${e.col ? `c${e.col.join('-')} r${e.row.join('-')}` : 'no place'})`);
  {
    const lowB = Math.max(0, ...b.blocks.filter((x) => x.h > 0).map((x) => x.y + x.h));
    const lowD = Math.max(0, ...(sec.blocks ?? []).filter((q) => q.h > 0).map((q) => q.y + q.h));
    const spareB = b.height - lowB; const spareD = want - lowD; const old = Math.max(0, -(b.gridMargin || 0));
    const excess = b.height - want;
    let t = old;
    if (excess > 4) t = old + Math.max(0, Math.min(excess, spareB - spareD));
    else if (excess < -4 && old > 0) t = Math.max(0, old + excess);
    t = Math.round(t);
    if (t > 0) { const w0 = CUR.what; CUR = { s: sec.section, what: `section height trim ${t}px (empty space below the content)` }; css.push(`@media (min-width: 768px) { section[data-section-id="${b.id}"] .fluid-engine { margin-bottom: -${t}px !important; } }`); CUR = { s: sec.section, what: w0 }; }
  }
  if (Math.abs(b.height - want) > 24) bad++;
  // ... and far more than "a bit of spacing" is a block-level fault of its own (the gate refuses the keyword).
  if (Math.abs(b.height - want) > Math.max(48, want * 0.08)) report.push(`  SIZE section ${sec.section}: height ${b.height}px, design ${want}px`);
  // Every problem counted gets its own line (25 Nov: a section 25-48px off counted as a block off with no line saying why).
  else if (Math.abs(b.height - want) > 24) report.push(`  HEIGHT section ${sec.section}: ${b.height}px, design ${want}px (${b.height - want >= 0 ? '+' : ''}${b.height - want}px: counted as one problem)`);
  for (const p of sec.blocks) {
    const cands = b.blocks.filter((x) => !used.has(x) && !x.gone && x.type === (p.type === 'code' ? 'other' : p.type));
    const t = norm(p.text);
    const flat = (q) => q.replace(/\s+/g, ''); // "+Bloom" = "+ Bloom"
    // Pictures by their FILE first (24 Nov: two pictures in one place were swapped by "nearest", and the
    // correction shift pushed a logo onto the next card).
    const fkey = (v) => decodeURIComponent(String(v ?? '').split(/[\\/]/).pop().split('?')[0]).replace(/\+/g, ' ').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/^[a-z0-9]{8,14}-/, '').replace(/[^a-z0-9]+/g, '');
    const storedId = (name) => { const q = String(name ?? '').toLowerCase(); const hit = STORED.find((x) => x.replace(/^[a-z0-9]{12}-/i, '').toLowerCase() === q); return hit ? hit.slice(0, 12).toLowerCase() : ''; };
    const srcId = (v) => (decodeURIComponent(String(v ?? '').split('/').pop()).match(/^([a-z0-9]{12})-/i)?.[1] ?? '').toLowerCase();
    if (process.env.DEBUG_PICS && p.type === 'image') console.log(`[pic] plan ${p.file} id=${storedId(p.file)} | page: ${cands.map((c) => srcId(c.src) + ':' + String(c.src).split('/').pop().slice(0, 30)).join(' ; ')}`);
    // RULES are paired by their BLOCK's place and width (26 Nov: a 48px accent rule and the 421px rule under it start at the
    // same x; the nearest-corner pairing swapped them, the accent's width CSS went to the long rule's block, and the long rule
    // showed 48px in the middle of its cells: "OFF line x +191").
    const pd = (m) => (p.type === 'line' && m.blk ? Math.abs(m.blk.x - p.x) + Math.abs(m.y - p.y) + Math.abs(m.blk.w - p.w) : Math.hypot(m.x - p.x, m.y - p.y));
    const byFile = p.type === 'image' && p.file ? (cands.find((c) => c.src && storedId(p.file) && srcId(c.src) === storedId(p.file)) ?? cands.find((c) => c.src && fkey(c.src) === fkey(p.file))) : null;
    const x0 = byFile ?? (t ? cands.find((c) => norm(c.text) === t) ?? cands.find((c) => norm(c.text).startsWith(t.slice(0, 24))) ?? cands.find((c) => flat(norm(c.text)).startsWith(flat(t).slice(0, 20))) : null) ?? (t ? null : cands.sort((m, n) => pd(m) - pd(n))[0]);
    const label = `${p.type} "${t.slice(0, 24)}"`;
    // A BUTTON WITH OTHER WORDS (25 Nov: the hero button kept the plan's old words): the one button of the section left
    // over is this button; its words are a CONTENT fault (the update relabels it in place), never a MISSING one.
    const btnLeft = !x0 && p.type === 'button' && cands.length === 1 ? cands[0] : null;
    const x = x0 ?? btnLeft;
    if (btnLeft) { report.push(`  CONTENT ${label}: the page's button says "${String(btnLeft.text ?? '').slice(0, 30)}"`); bad++; }
    if (!x) { if (p.type !== 'code') { report.push(`  MISSING ${label}: NOT FOUND on the page`); bad++; total++; } continue; }
    used.add(x); total++;
    if (p.type === 'image' && !x.src) {
      fault(`UNMEASURED image "${p.file ?? ''}" (block ${x.id}): an image block is present but its rendered source could not be read`);
      continue;
    }
    (PAIRED[sec.section] ??= {})[`${p.type}:${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.w)},${Math.round(p.h)}`] = x.id; // which block is which plan block (for the phone check)
    CUR = { s: sec.section, what: `${label} (block ${x.id})` };
    // TEXT COLOUR: a text whose built colour is clearly not the design's (dark words on a light card inside a
    // dark section) gets the design colour by block id; accent words (em) keep their own colour.
    const rgb = (v) => (String(v ?? '').match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    // Opacity counts too (24 Nov: a theme colour at 54% looked "almost black" to an rgb-only comparison).
    const alpha = (v) => { const m = String(v ?? '').match(/[\d.]+/g) ?? []; return m.length >= 4 ? Number(m[3]) : 1; };
    const far = (u, v) => { const a = rgb(u); const c = rgb(v); return a.length === 3 && c.length === 3 && (Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) > 60 || Math.abs(alpha(u) - alpha(v)) > 0.15); };
    // STICKY (24 Nov): once a colour / fill / cover is needed it is remembered (stored with the shifts); else the
    // next round sees the corrected colour, drops the line and the text goes back to the theme colour.
    const S = ((shifts.__sticky ??= {})[x.id] ??= {});
    if (p.type === 'text' && p.color && x.color && far(p.color, x.color)) S.color = p.color;
    // A TEXT LINK whose colour is not the design's (owner, 25 Nov: a dark link inside a dark card on a light section
    // could not be seen): the design colour by block id, remembered like the text colours.
    if (p.type === 'button' && p.color && x.color && far(p.color, x.color)) S.color = p.color;
    // A CHIP (a link the design draws as a rounded outlined/filled pill, e.g. category filters): the design's pill by
    // block id instead of the text-link underline (25 Nov: three gallery chips came out as 16px underlined links).
    if (p.type === 'button' && p.pill?.chip) { const q = (p.pill.pad ?? []).map((v) => Math.round(v)); css.push(`#block-${x.id} .sqs-block-button-element.sqs-button-element--tertiary { border: ${p.pill.border ?? '0'} !important; border-radius: ${p.pill.radius || '999px'} !important; padding: ${q[0] ?? 13}px ${q[1] ?? 18}px ${q[2] ?? 13}px ${q[3] ?? 18}px !important; padding-top: ${q[0] ?? 13}px !important; padding-bottom: ${q[2] ?? 13}px !important; height: auto !important; background: ${p.pill.fill && p.pill.fill !== 'rgba(0, 0, 0, 0)' ? p.pill.fill : 'transparent'} !important; font-size: ${p.pill.px ?? 12}px !important; line-height: 1 !important; letter-spacing: ${p.pill.spacing && p.pill.spacing !== 'normal' ? p.pill.spacing : '.12em'} !important; } #block-${x.id} .sqs-block-button-element.sqs-button-element--tertiary::after { display: none !important; }`); } // (ID level: Squarespace's own tertiary style zeroes the top and bottom padding)
    // A LINK OF ANOTHER TYPE than the site's text links (26 Nov: an e-mail address the design draws as plain 17px text was
    // built in the uppercase, spaced, underlined text-link style: 218px for 187): its own size, spacing, case and underline
    // by block id, remembered (the native button stays editable).
    if (p.type === 'button' && p.lfont && x.bf && (Math.abs(x.bf.px - p.lfont.px) > 1 || x.bf.upper !== p.lfont.upper || Math.abs(x.bf.ls - p.lfont.ls) > 0.6 || (x.bf.ul && !p.lfont.ul))) S.bfont = { px: p.lfont.px, ls: p.lfont.ls, upper: p.lfont.upper, ul: p.lfont.ul, weight: p.lfont.weight ?? null };
    if (p.type === 'button' && S.bfont) css.push(`.fe-block-${x.id} .sqs-block-button-element.sqs-button-element--tertiary { font-size: ${S.bfont.px}px !important; letter-spacing: ${S.bfont.ls}px !important; text-transform: ${S.bfont.upper ? 'uppercase' : 'none'} !important;${S.bfont.weight ? ` font-weight: ${S.bfont.weight} !important;` : ''}${S.bfont.ul ? '' : ' border-bottom: 0 !important; padding-bottom: 0 !important;'} }`);
    // THE ARROW AFTER A TEXT LINK (owner, 26 Nov: "a CSS arrow after the text, matching the design's arrow"): the design's own
    // icon as a mask in the link's colour (currentColor), its size and gap, after the native button's words.
    if (p.type === 'button' && p.icon?.svg) {
      const enc = (v) => String(v).replace(/^<svg(?![^>]*xmlns)/, '<svg xmlns="http://www.w3.org/2000/svg"').replace(/currentColor/g, 'black').replace(/\s+/g, ' ').replace(/"/g, "'").replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/'/g, '%27');
      const uri = `url('data:image/svg+xml;utf8,${enc(p.icon.svg)}')`;
      const w0 = CUR.what; CUR = { s: sec.section, what: `button ${x.id}: the design's arrow after the link text` };
      css.push(`.fe-block-${x.id} .sqs-block-button-element.sqs-button-element--tertiary { gap: ${p.icon.gap || 12}px !important; } .fe-block-${x.id} .sqs-block-button-element.sqs-button-element--tertiary::after { content: ""; display: inline-block; flex: none; width: ${p.icon.w}px; height: ${p.icon.h}px; background-color: currentColor; -webkit-mask: ~"${uri} center / contain no-repeat"; mask: ~"${uri} center / contain no-repeat"; }`);
      CUR = { s: sec.section, what: w0 };
    }
    if (p.type === 'button' && S.color) css.push(`.fe-block-${x.id} .sqs-block-button-element.sqs-button-element--tertiary { color: ${S.color} !important; }`);
    if (p.type === 'text' && S.color) css.push(`.fe-block-${x.id} .sqs-html-content > * { color: ${S.color} !important; }`);
    // SHAPE FILL: the design colour when the built one differs (24 Nov: an orange card came out black).
    if (p.type === 'shape' && p.fill && x.fill) { const a = rgb(p.fill); const c = rgb(x.fill); if (a.length === 3 && c.length === 3 && Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) > 30) S.fill = p.fill; }
    // SHAPE SIZE (25 Nov): a shape fills its grid cells, and those are up to a column wider / a row taller than
    // its design box (a 330px card came out 371px wide, a 112px badge 153px). It gets the design's own size by
    // block id (desktop), anchored where it is; remembered like the colours. Never a full-width band.
    // A FRAME shape (an outline over a picture, 26 Nov: until now a 1px "divider" of the same block): the fill and size
    // remembered for its old divider are dropped; its look is a transparent fill and a stroke (written natively by the page
    // data, edit-text-data.js), its size the design's outline rectangle.
    if (p.type === 'shape' && p.frame) { delete S.fill; if (S.size && (S.size.w !== Math.round(p.w) || S.size.h !== Math.round(p.h))) delete S.size; }
    if (p.type === 'shape' && p.w < (b.width || 1425) - 40 && (Math.abs(x.w - p.w) > 8 || Math.abs(x.h - p.h) > 8)) S.size = { w: Math.round(p.w), h: Math.round(p.h) };
    if (p.type === 'shape' && S.size) css.push(`@media (min-width: 768px) { .fe-block-${x.id} .sqs-shape-block-container { width: ${S.size.w}px !important; height: ${S.size.h}px !important; overflow: hidden !important; } }`);
    if (p.type === 'shape' && S.fill) css.push(`.fe-block-${x.id} svg.sqs-shape rect, .fe-block-${x.id} svg.sqs-shape path { fill: ${S.fill} !important; }`);
    // PHOTO FILL: a photo the design fills its frame with (not a logo) that was built "fitted" (small, letter-
    // boxed, no cut corners) fills its block, with the design's cut corners (24 Nov).
    if (p.type === 'image' && p.fit !== 'fit' && x.filled === false) S.cover = true;
    // The CUT comes from ONE global rule for all photos (owner's rule, 25 Nov), never from this per-block line.
    if (p.type === 'image' && S.cover) css.push(`.fe-block-${x.id} .fluid-image-container { width: 100% !important; height: 100% !important; } .fe-block-${x.id} .fluid-image-container img { width: 100% !important; height: 100% !important; object-fit: cover !important; }`);
    // SHAPE CUT CORNERS (owner, 25 Nov): each shape is cut at ITS OWN corners, from its element in the approved
    // design, by block id (!important: Squarespace's own per-block style sets clip-path: none by block id).
    if (p.type === 'shape' && p.clip) { const w0 = CUR.what; CUR = { s: sec.section, what: `shape ${x.id} cut corners` }; css.push(`.fe-block-${x.id} .sqs-shape-block-container { clip-path: ~"${p.clip.replace(/"/g, "'")}" !important; }`); CUR = { s: sec.section, what: w0 }; }
    // ... and on PHONES the cut of the same element in the design at 390 (it can differ, or be none).
    if (p.type === 'shape' && p.place) {
      const pb = (PLAN_SECS[sec.section - 1]?.blocks ?? []).find((q) => q.type === 'shape' && String(q.col) === String(p.place.col) && String(q.row) === String(p.place.row));
      if (pb && 'phoneClip' in pb && (pb.phoneClip ?? null) !== (p.clip ?? null)) { const w0 = CUR.what; CUR = { s: sec.section, what: `shape ${x.id} phone cut corners` }; css.push(`@media (max-width: 767px) { .fe-block-${x.id} .sqs-shape-block-container { clip-path: ${pb.phoneClip ? `~"${pb.phoneClip.replace(/"/g, "'")}"` : 'none'} !important; } }`); CUR = { s: sec.section, what: w0 }; }
    }
    if (p.type === 'shape' && p.radius) css.push(`.fe-block-${x.id} .sqs-shape-block-container { border-radius: ${p.radius} !important; overflow: hidden; }`);
    // TREATMENT CHECK (25 Nov: no photo and no shape was cut on any page, and every check said ok): the built
    // cut must exist where the design has one. A photo of the design (not a logo) must be cut; a shape exactly
    // when its design element is. A missing cut is a problem: the page cannot pass.
    // A LOGO: its file is in the client's logos list, or the plan shows it whole (fit), or its name says so. The
    // global photo rule knows logos only by a "logo-" file name; any other logo is uncut by its block id.
    const isLogo = p.type === 'image' && (x.logo || p.fit === 'fit' || LOGOS.has(String(p.file ?? '').toLowerCase()));
    // LOGO SIZE (owner, 25 Nov: "the logo is too small for its shape"): a logo is drawn at its design size; its picture
    // frame gets the design's width and height by block id (desktop), remembered; the shift below puts it in place.
    // The design draws a logo WHOLE inside its box (contain): what it shows is the box fitted to the picture's own shape
    // (26 Nov: a wide logo drawn 416x300 in a 416x400 box, exactly as the design draws it, was called "too small").
    const want = isLogo && p.w > 0 && p.h > 0 && x.ar ? (() => { const w = Math.min(p.w, p.h * x.ar); return { w, h: w / x.ar }; })() : { w: p.w, h: p.h };
    if (isLogo && p.w > 0 && p.h > 0 && (Math.abs(x.w - want.w) > 6 || Math.abs(x.h - want.h) > 6)) S.logo = { w: Math.round(p.w), h: Math.round(p.h) };
    // PHOTO SIZE (owner, 25 Nov: a photo ran 14px into the gap above the next row): a photo's frame gets the design's
    // width and height by block id (desktop), remembered; the shift below puts it in place. Grid rows are ~39px steps.
    if (p.type === 'image' && !isLogo && p.w > 0 && p.h > 0 && (Math.abs(x.w - p.w) > 6 || Math.abs(x.h - p.h) > 6)) S.photo = { w: Math.round(p.w), h: Math.round(p.h) };
    // (also its overflow-hidden flex WRAPPER, and no flex shrink: 26 Nov, a photo given 345px stayed 320px, shrunk and cut by
    // the .fluid-image-animation-wrapper of its 320px block)
    if (p.type === 'image' && !isLogo && S.photo) css.push(`@media (min-width: 768px) { .fe-block-${x.id} .fluid-image-animation-wrapper, .fe-block-${x.id} .fluid-image-container { width: ${S.photo.w}px !important; height: ${S.photo.h}px !important; max-width: none !important; flex: none !important; } }`);
    // CROP: a photo's crop (focal point) is the design's object-position (focal-points.mjs sets it natively); a crop
    // more than 5% off is a fault (a face or cap cut off).
    if (!correct && p.type === 'image' && !isLogo && p.pos && x.crop) { const pp = (v) => String(v).split(' ').map(parseFloat); const [a1, a2] = pp(p.pos); const [b1, b2] = pp(x.crop); if ([a1, a2, b1, b2].every(Number.isFinite) && (Math.abs(a1 - b1) > 5 || Math.abs(a2 - b2) > 5)) fault(`TREATMENT ${label}: crop (focal point) ${x.crop}, design ${p.pos}`); }
    // LOGO (owner, 25 Nov: "logo shape in Your journey"): a logo must be drawn at its design size and must not be covered
    // by another block (a photo above it, a badge over it).
    if (!correct && isLogo && p.w > 0 && (Math.abs(x.w - want.w) > 8 || Math.abs(x.h - want.h) > 8)) fault(`LOGO ${label}: drawn ${x.w}x${x.h}px, design ${Math.round(want.w)}x${Math.round(want.h)}px`);
    // VISIBLE (25 Nov, by eye: the logo's frame was 72x84 but its block cut it to the left half): what a person sees of a
    // logo, picture or shape must be its design box: no ancestor may clip it and no other block may cover it.
    if (!correct && x.vis && p.w > 0 && (p.type === 'image' || p.type === 'shape')) {
      const V = x.vis; const cut = V.vw < Math.min(V.dw, p.w) - 6 || V.vh < Math.min(V.dh, p.h) - 6; const hid = isLogo && V.asked >= 5 && V.seen < V.asked * 0.85; /* only a LOGO must be wholly seen: a photo lies under a logo or a badge by design, a card under its words (26 Nov) */
      const kw = isLogo ? 'LOGO' : 'SIZE';
      if (cut) fault(`${kw} ${label}: visible ${V.vw}x${V.vh}px of ${V.dw}x${V.dh}px drawn (cut by ${V.by.join(', ') || 'its block'}), design ${Math.round(p.w)}x${Math.round(p.h)}px`);
      else if (hid) fault(`${kw} ${label}: only ${V.seen} of ${V.asked} points of it are seen (another block covers it)`);
    }
    // FORM FIELDS (25 Nov): a form on the page is compared by place like any block; its FIELDS against the plan's are a
    // separate line (the form itself waits for the owner's decision), never a MISSING form.
    // FORM FIELDS against the DESIGN's form (its labels, from the design html) and its submit text (26 Nov: the owner wants
    // the forms exactly as designed; squarespace/form-fields.mjs sets them). Never block-level: a FORM line.
    // THE FORM'S LAYOUT AS THE DESIGN'S CARD (26 Nov: 9-10 field forms one field per row with 18px labels were 200-420px
    // taller than the design's two-column card): the field list becomes the design's grid (two per row, "wide" fields
    // across), with the design's label size, field padding and gaps, by form block id, desktop only (phones keep one column).
    if (p.type === 'form' && x.type === 'form') {
      const DFL = designForm(clientId, pageName);
      if (DFL?.layout?.twoCol && DFL.fields?.length) {
        const id = x.id; const L = DFL.layout; const w0 = CUR.what; CUR = { s: sec.section, what: `form ${id}: the design's two-column field grid` };
        const narrow = DFL.fields.map((f, k) => (f.wide || f.type === 'textarea' ? null : k + 1)).filter(Boolean);
        const B = `#block-${id}`; const F = `.fe-block-${id}`;
        css.push(`@media (min-width: 768px) { ${F} .field-list { display: grid !important; grid-template-columns: 1fr 1fr; column-gap: ${L.colGap ?? 20}px; row-gap: ${L.rowGap ?? 22}px; align-items: start; } ${F} .field-list > * { grid-column: 1 / -1; } ${narrow.map((k) => `${F} .field-list > :nth-child(${k})`).join(', ')} { grid-column: auto; } ${B} .field-list > .form-item, ${B} .field-list > fieldset { margin-top: 0 !important; margin-bottom: 0 !important; } ${F} .field-list > :not(.form-item) { position: absolute !important; width: 1px !important; height: 1px !important; overflow: hidden !important; } ${F} .form-item .title, ${F} .form-item > label, ${F} .form-item legend { font-size: 11px !important; line-height: 1.2 !important; letter-spacing: .12em !important; text-transform: uppercase !important; margin-bottom: 10px !important; } ${F} .form-item input:not([type=checkbox]):not([type=radio]), ${F} .form-item select, ${F} .form-item textarea { padding: 15px 16px !important; font-size: 16px !important; line-height: 1.4 !important; } ${F} .form-item textarea { min-height: 130px !important; height: 130px !important; } ${B} .form-item.phone .caption { display: none !important; } ${B} .form-item.phone div.field, ${B} .form-item.phone > div { margin: 0 !important; padding: 0 !important; } ${B} .form-item.phone legend { margin-bottom: 10px !important; padding: 0 !important; } }`); // measured on two pages with this CSS in a read-only view: 1030px -> 834px for the design's 832px card
        CUR = { s: sec.section, what: w0 };
      }
    }
    if (!correct && p.type === 'form' && x.type === 'form') {
      const DF = designForm(clientId, pageName);
      const titles = (DF?.fields ?? []).map((f) => String(f.title).replace(/\s+/g, ' ').trim().toLowerCase()).filter(Boolean);
      const have = (x.fields ?? []).join(' | ');
      const miss = titles.filter((t) => !have.includes(t));
      const subOk = !DF?.submit || !x.submit || String(x.submit).replace(/\s+/g, ' ').trim().toLowerCase() === DF.submit.toLowerCase();
      if (miss.length || !subOk) fault(`FORM fields ${label}: ${miss.length ? `the design's ${miss.map((t) => `"${t}"`).join(', ')} not on the page` : 'fields as the design'}${subOk ? '' : `; submit "${x.submit}", design "${DF.submit}"`} (page: ${(x.fields ?? []).slice(0, 8).join(', ') || 'no fields'}); squarespace/form-fields.mjs sets them`);
    }
    if (!correct && isLogo && x.covered) fault(`LOGO ${label}: covered by another block (the design shows the whole logo)`);
    // BUTTON COLOUR (a black design button built as the orange Primary): the built fill against the design's fill
    if (!correct && p.type === 'button' && p.bfill && x.bfill && alphaOf(p.bfill) > 0.5 && colourFar(p.bfill, x.bfill, 60)) fault(`COLOUR ${label}: button fill ${colourName(x.bfill)}, design ${colourName(p.bfill)}`);
    // ACCENT LINE (a short coloured bar on a card's top line): its design colour, size by block id
    if (p.type === 'line' && p.fill && alphaOf(p.fill) > 0.5) css.push(`#block-${x.id} hr, .fe-block-${x.id} hr { background-color: ${p.fill} !important; border-color: ${p.fill} !important; height: ${Math.max(1, Math.round(p.h))}px !important; width: ${Math.round(p.w)}px !important; opacity: 1 !important; }`);
    if (isLogo && S.logo) css.push(`@media (min-width: 768px) { .fe-block-${x.id} .fluid-image-container { width: ${S.logo.w}px !important; height: ${S.logo.h}px !important; max-width: none !important; flex: none !important; } .fe-block-${x.id} .fluid-image-container img { object-fit: contain !important; } }`); // a logo is shown WHOLE in its frame, even when its block was built to fill
    if (isLogo && !x.logo) { const w0 = CUR.what; CUR = { s: sec.section, what: `logo ${x.id} uncut` }; css.push(`.fe-block-${x.id} .fluid-image-container { clip-path: none !important; }`); CUR = { s: sec.section, what: w0 }; }
    const wantCut = p.type === 'image' ? (p.clip ? true : null) : p.type === 'shape' ? !!p.clip : null;
    if (wantCut != null && !isLogo && !!x.cut !== wantCut && !process.argv.includes('--correct')) { report.push(`  TREATMENT ${label}: corner cut ${x.cut ? 'present' : 'MISSING'} (design: ${wantCut ? p.clip ?? 'cut' : 'none'})`); bad++; }
    // PART COLOURS: a text whose parts have different design colours (a dark lead, grey body) keeps each one.
    if (p.colors) p.colors.forEach((c, k) => { if (c) css.push(`.fe-block-${x.id} .sqs-html-content > :nth-child(${k + 1}) { color: ${c} !important; }`); });
    // BARS: a part with a left bar in the design (a quote) gets it, drawn to the LEFT of its words so the
    // words stay where they were placed.
    if (p.bars) p.bars.forEach((b, k) => { if (b) css.push(`.fe-block-${x.id} .sqs-html-content > :nth-child(${k + 1}) { border-left: ${b.w}px solid ${b.color}; padding-left: ${b.pad}px; }`); });
    // A part narrower than its block in the design (its own max-width) keeps that width (desktop).
    if (p.maxw) p.maxw.forEach((w, k) => { if (w) css.push(`@media (min-width: 768px) { .fe-block-${x.id} .sqs-html-content > :nth-child(${k + 1}) { max-width: ${w}px !important; } }`); });
    // The design's SPACE between the parts of a text (desktop): margins by position, last part none.
    if (p.gaps) p.gaps.forEach((g, k) => { if (g != null) css.push(`@media (min-width: 768px) { .fe-block-${x.id} .sqs-html-content > :nth-child(${k + 1}) { margin-top: 0 !important; margin-bottom: ${g}px !important; } .fe-block-${x.id} .sqs-html-content > :nth-child(${k + 2}) { margin-top: 0 !important; } }`); });
    // One-off display sizes and outlined numbers (design measured): one line per heading tag of this block.
    // Desktop size follows the window like the design's vw size, never above the design's px.
    for (const fx of p.fonts ?? []) {
      const sel = `.fe-block-${x.id} ${fx.tag}`;
      // A FULL-WIDTH display word (nowrap, as wide as the window in the design: the closing "Earn Everything") follows
      // the window in BOTH directions, as the design's vw size does (owner, 25 Nov: it was not full width on a wider screen).
      css.push(`@media (min-width: 768px) { ${sel} { font-size: ${fx.fixed ? fx.px + "px" : fx.bleed ? `${(fx.px / 14.4).toFixed(3)}vw` : `~"min(${fx.px}px, ${(fx.px / 14.4).toFixed(3)}vw)"`} !important;${fx.lh ? ` line-height: ${fx.lh} !important;` : ''}${fx.nowrap ? ' white-space: nowrap !important;' : ''}${fx.italic ? ' font-style: italic !important;' : ''} } }`);
      // Outlined text; its accent words stay SOLID when the design draws them solid ("EARN" outlined, "EVERYTHING" orange).
      if (fx.stroke) css.push(`${sel}${fx.stroke.inner ? '' : `, ${sel} em`} { color: transparent !important; -webkit-text-stroke: ${fx.stroke.w}px ${fx.stroke.color}; }`);
      // An outlined FULL-WIDTH word stands BEHIND the other blocks and never takes a click (a hero's giant backdrop word).
      if (fx.stroke && fx.bleed) css.push(`.fe-block-${x.id} { z-index: 0 !important; pointer-events: none; }`);
      if (fx.stroke?.inner) css.push(`${sel} em { color: ${fx.stroke.inner} !important; -webkit-text-stroke: 0 !important; }`);
    }
    // An OUTLINED display word in a CODE block (a hero backdrop word, a closing strip) is kept to its design height and
    // stays behind the other blocks (25 Nov: a backdrop word sized in vw grew its code block, the rows grew with it and the
    // hero came out 172px taller, every block pushed down).
    if (p.type === 'code' && p.place) { const pb = (PLAN_SECS[sec.section - 1]?.blocks ?? []).find((q) => q.type === 'code' && String(q.col) === String(p.place.col) && String(q.row) === String(p.place.row)); if (pb && /-webkit-text-stroke/.test(String(pb.html ?? '')) && p.h > 40) css.push(`.fe-block-${x.id} { z-index: 0 !important; pointer-events: none; } .fe-block-${x.id} .sqs-block-content { max-height: ${Math.round(p.h)}px !important; overflow: hidden !important; }`); }
    if (p.noDot) css.push(`.fe-block-${x.id} pre::before { display: none; }`);
    // A label the design draws as a PILL (its own rounded background, exact-place.js): the same pill around the
    // native label, by block id; the negative margins keep the words where they were placed (25 Nov: a white
    // label stood on a light section without its black pill: unreadable).
    if (p.pill?.fill && Array.isArray(p.pill.pad)) { const q = p.pill.pad.map((v) => Math.round(v)); css.push(`.fe-block-${x.id} pre { position: relative; isolation: isolate; white-space: nowrap; } .fe-block-${x.id} pre code { white-space: nowrap !important; } .fe-block-${x.id} pre::after { content: ""; position: absolute; z-index: -1; top: -${Math.max(q[0], p.pill.h ? Math.round((p.pill.h - MONO_LH) / 2) : 0)}px; right: -${q[1]}px; bottom: -${Math.max(q[2], p.pill.h ? Math.round((p.pill.h - MONO_LH) / 2) : 0)}px; left: -${q[3]}px; background: ${p.pill.fill}; border-radius: ${p.pill.radius || '999px'};${p.pill.border ? ` border: ${p.pill.border}; box-sizing: border-box;` : ''}${p.pill.blur ? ` backdrop-filter: ${p.pill.blur}; -webkit-backdrop-filter: ${p.pill.blur};` : ''} }`); } // the pill is drawn BEHIND the label (::after), so the label's own box stays its words: same place and height as the design's
    if (p.right) css.push(`.fe-block-${x.id} pre, .fe-block-${x.id} p { margin-left: auto; text-align: right; }`);
    const renderedShift = pixelTranslation(x.translate);
    const sh = renderedShift ?? { x: 0, y: 0 };
    // WRAPPING (desktop only), SELF-ADJUSTING: a text whose height differs from the design's (its words break
    // on other lines) gets a width, corrected each round: wider when it wraps more, narrower when it wraps
    // less. A text that already matches gets NO width (Squarespace draws text a hair wider than the design's
    // browser: the design's exact width made a one-line heading wrap, 2026-11-24).
    if (p.type === 'text' && p.w > 40 && !p.right && correct) {
      const tol = Math.max(6, p.h * 0.12);
      if (x.h > p.h + tol) sh.w = Math.round(Math.max(sh.w ?? 0, x.w, p.w) * 1.04);        // wraps more: wider
      // wraps less: narrower. Already at the design's width and STILL on fewer lines (the site draws these words a
      // little narrower than the design's browser): 3% narrower each round, never under 85% of the design width
      // (25 Nov: a heading stayed on 4 lines for the design's 5, stuck at the design width + 2%).
      else if (x.h < p.h - tol) { const cap = p.w * 1.02; sh.w = Math.round(sh.w && sh.w <= cap + 1 ? Math.max(p.w * 0.85, sh.w * 0.97) : Math.min(sh.w ?? Infinity, cap)); }
      // SAME HEIGHT, OTHER LINE BREAKS (26 Nov: "tailored / fit" for the design's "tailored / your"): a line that breaks
      // BEFORE the design's break means the text is too narrow (3% wider), one that breaks after it too wide (3% narrower).
      else if (Array.isArray(p.starts) && p.starts.length) {
        const hs = (x.kids ?? []).filter((k) => Array.isArray(k.starts) && k.starts.length).map((k) => k.starts);
        const words = norm(p.text).split(' ');
        for (const [i, ds] of p.starts.entries()) {
          const bs = hs[i]; if (!bs || ds.length < 2 || ds.join(' / ') === bs.join(' / ')) continue;
          const j = ds.findIndex((w, k) => bs[k] !== w); if (j < 1 || !bs[j]) continue;
          const wb = words.indexOf(bs[j]); const wd = words.indexOf(ds[j]); if (wb < 0 || wd < 0 || wb === wd) continue;
          sh.w = Math.round((sh.w ?? Math.max(x.w, p.w)) * (wb < wd ? 1.03 : 0.97)); break;
        }
      }
      // Never much wider than the design's own text (owner, 25 Nov: a card paragraph and a heading's lead text ran
      // past their column and off the card: the width had grown round by round to 1.6x the design's).
      if (sh.w && sh.w > p.w * 1.1) sh.w = Math.round(p.w * 1.1);
      // ... and never past the content's right edge (the page margin mirrors the left one).
      const room = Math.round((b.width || 1425) - Math.max(40, Math.min(...(exact[0]?.blocks ?? []).map((q) => q.x).filter((v) => v > 8), 64)) - p.x);
      if (sh.w && room > 40 && sh.w > room) sh.w = room;
    }
    if (p.type === 'text' && sh.w) css.push(`@media (min-width: 768px) { .fe-block-${x.id} .sqs-html-content { width: ${sh.w}px !important; max-width: none !important; } }`);
    // Texts and lines: position of the content. Right-aligned: compare the right edges.
    const dx = p.right ? (x.x + x.w) - (p.x + p.w) : x.x - p.x;
    const dy = p.type === 'button' ? (x.y + x.h / 2) - (p.y + p.h / 2) : x.y - p.y;
    const off = Math.max(Math.abs(dx), Math.abs(dy));
    // Only when the block's height is like the design's: an offset from different wrapping is not a shift.
    const sameShape = p.type !== 'text' || Math.abs(x.h - p.h) <= Math.max(6, p.h * 0.12);
    if (renderedShift && correct && sameShape && off > 3) { sh.x = Math.round(sh.x - dx); sh.y = Math.round(sh.y - dy); }
    // A shift is a few pixels, never a placement: more than 40px means the block's grid place is wrong (24 Nov:
    // two photos had +891/-882px shifts that hid their swapped places). The shift is dropped and reported.
    // ... except a nudge the PLAN itself asks for (exact-place: a text lifted a row so its section keeps the
    // design's rows is nudged ~40px down on purpose): the limit is 40px beyond the planned nudge (25 Nov).
    const capX = 40 + Math.abs(p.nudgeX || 0); const capY = 40 + Math.abs(p.nudge || 0);
    if (Math.abs(sh.x) > capX || Math.abs(sh.y) > capY) { report.push(`  PLACE ${label}: needs a new grid place (shift ${sh.x}/${sh.y}px dropped)`); sh.x = 0; sh.y = 0; bad++; }
    if (sh.x || sh.y) css.push(`@media (min-width: 768px) { .fe-block-${x.id} { translate: ${sh.x}px ${sh.y}px; } }`); // "translate", not "transform": Squarespace's block styles override transform
    if (off > TOL) bad++;
    report.push(`  ${off > TOL ? 'OFF ' : 'ok  '}${label.padEnd(36)} x ${dx >= 0 ? '+' : ''}${Math.round(dx)}  y ${dy >= 0 ? '+' : ''}${Math.round(dy)}   (height ${x.h}, design ${p.h})`);
    // ---- what the corner offset above cannot see (25 Nov: a paragraph ON its heading was "2px off") ----
    const name = t ? label : `${p.type} at ${Math.round(p.x)},${Math.round(p.y)}${p.file ? ` (${String(p.file).slice(-24)})` : ''}`;
    const kids = x.kids ?? [];
    // CONTENT (25 Nov: the plan turned two labels into an eyebrow + heading, but nothing refilled the built block): a text
    // whose words or part structure (h1-h4 / p / pre, in order) differ from the PLAN's html is a block-level fault; the
    // finish loop sends its section to the editor update, which refills texts.
    if (!correct && p.type === 'text' && p.place) {
      const pb = (PLAN_SECS[sec.section - 1]?.blocks ?? []).find((q) => q.type === 'text' && String(q.col) === String(p.place.col) && String(q.row) === String(p.place.row));
      if (pb?.html && kids.length) {
        const flatW = (v) => norm(v).replace(/[^a-z0-9]+/g, '');
        // the paragraph STYLE counts too (P1 / P2 / P3 = sqsrte-large / none / sqsrte-small)
        const sty = (tag, cls) => `${tag}${/sqsrte-large/.test(cls) ? '.large' : /sqsrte-small/.test(cls) ? '.small' : ''}`;
        const planTags = [...String(pb.html).matchAll(/<(h[1-4]|pre|p)((?=[\s>])[^>]*)>/gi)].map((m) => sty(m[1].toLowerCase(), m[2]));
        const builtTags = kids.map((k) => sty(String(k.tag).toLowerCase(), k.cls));
        const wordsDiffer = flatW(pb.html) !== flatW(x.text);
        const tagsDiffer = planTags.length && planTags.join('/') !== builtTags.join('/');
        if (wordsDiffer || tagsDiffer) fault(`CONTENT ${name}: the page shows ${tagsDiffer ? `[${builtTags.join('/')}] ` : ''}"${norm(x.text).slice(0, 40)}", the plan ${tagsDiffer ? `[${planTags.join('/')}] ` : ''}"${norm(pb.html).slice(0, 40)}"`);
      }
    }
    const ghost = p.type === 'text' && ((p.fonts ?? []).some((f) => f.stroke) || kids.some((k) => k.stroke) || alphaOf(p.color) < 0.35);
    // COLOUR: each part of a text against its design colour; a shape's fill. (--correct writes the colour itself.)
    if (correct && p.type === 'text') kids.forEach((k, i) => { const wantC = p.colors ? p.colors[i] : p.color; if (wantC && !k.stroke && colourFar(wantC, k.color)) (S.parts ??= {})[i] = wantC; });
    if (p.type === 'text' && S.parts) for (const [i, c] of Object.entries(S.parts)) css.push(`.fe-block-${x.id} .sqs-html-content > :nth-child(${Number(i) + 1}) { color: ${c} !important; opacity: 1 !important; }`);
    if (!correct && p.type === 'text' && p.ems > 0 && kids.reduce((n, k) => n + (k.em || 0), 0) < p.ems) fault(`COLOUR ${name}: ${p.ems - kids.reduce((n, k) => n + (k.em || 0), 0)} accent word(s) of the design missing (the design colours them)`);
    if (!correct && p.type === 'text') kids.forEach((k, i) => { const wantC = p.colors ? p.colors[i] : p.color; if (wantC && !k.stroke && colourFar(wantC, k.color)) fault(`COLOUR ${name}${kids.length > 1 ? ` (part ${i + 1})` : ''}: built ${colourName(k.color)}, design ${colourName(wantC)}`); });
    // A RULE's colour (25 Nov: a card's 2px black top line was the theme's faint grey on the page).
    if (!correct && p.type === 'line' && p.fill && alphaOf(p.fill) > 0.5 && x.hrc && alphaOf(x.hrc) > 0.05 && colourFar(p.fill, x.hrc, 40)) fault(`COLOUR ${name}: line ${colourName(x.hrc)}, design ${colourName(p.fill)}`);
    // LINE BREAKS of a heading (25 Nov: "Opportunity is what U / make it." built "Opportunity is what / U make it."):
    // the first word of each line, heading by heading, against the design's.
    if (!correct && p.type === 'text' && Array.isArray(p.starts) && p.starts.length) {
      const hs = kids.filter((k) => Array.isArray(k.starts) && k.starts.length).map((k) => k.starts);
      p.starts.forEach((ds, i) => { const bs = hs[i]; if (!bs || ds.length < 2) return; if (ds.join(' / ') !== bs.join(' / ')) fault(`WRAP ${name}: its lines start "${bs.join(' / ')}", design "${ds.join(' / ')}"`); });
    }
    // A DOT before a Monospace part the design does not draw (25 Nov: card subtitles "• Building the foundation").
    if (!correct && p.type === 'text' && p.noDot && kids.some((k) => k.dot)) fault(`CONTENT ${name}: a dot before its Monospace label that the design does not have`);
    // A FRAME shape is checked by what a person sees: no visible fill, and the design's stroke (width, colour AND opacity),
    // from the svg stroke or the container border. A wrong one is a COLOUR fault ("stroke"), which the loop hands to the
    // page-data style step; the frame itself is a native shape, never a CSS drawing.
    if (!correct && p.type === 'shape' && p.frame && x.line) {
      const L = x.line; const fa = x.fill && x.fill !== 'none' ? alphaOf(x.fill) * (Number.isFinite(L.fo) ? L.fo : 1) : 0;
      if (fa > 0.1) fault(`COLOUR ${name}: frame fill ${colourName(x.fill)} shows, design transparent (stroke only)`);
      const svgOn = L.stroke && L.stroke !== 'none' && L.sw >= 0.5; const boxOn = L.bw >= 0.5 && L.bs !== 'none';
      const want = p.stroke?.color ?? p.stroke?.rgb;
      const builtC = svgOn ? (() => { const m = (String(L.stroke).match(/[\d.]+/g) ?? []).map(Number); const a = (m.length >= 4 ? m[3] : 1) * (Number.isFinite(L.so) ? L.so : 1); return `rgba(${m[0]}, ${m[1]}, ${m[2]}, ${Math.round(a * 100) / 100})`; })() : boxOn ? L.bc : null;
      if (!svgOn && !boxOn) fault(`COLOUR ${name}: frame stroke missing, design ${p.stroke?.w ?? 1}px ${colourName(want)}`);
      else if (want && builtC && colourFar(want, builtC, 30)) fault(`COLOUR ${name}: frame stroke ${colourName(builtC)}, design ${colourName(want)}`);
      else if (Math.abs((svgOn ? L.sw : L.bw) - (p.stroke?.w ?? 1)) > 0.6) fault(`COLOUR ${name}: frame stroke ${svgOn ? L.sw : L.bw}px, design ${p.stroke?.w ?? 1}px`);
    }
    // THE ARROW INSIDE A RING (owner, 26 Nov: "add by CSS inside each ring shape, by block id, matching the design's arrow"):
    // the design's own arrow icon as a mask in the ring's colour, at its size, centred in the ring shape.
    if (p.type === 'shape' && p.frame && p.arrow?.svg) {
      const w0 = CUR.what; CUR = { s: sec.section, what: `ring shape ${x.id}: the design's arrow icon` };
      const enc = (v) => String(v).replace(/^<svg(?![^>]*xmlns)/, '<svg xmlns="http://www.w3.org/2000/svg"').replace(/currentColor/g, 'black').replace(/\s+/g, ' ').replace(/"/g, "'").replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/'/g, '%27');
      const uri = `url('data:image/svg+xml;utf8,${enc(p.arrow.svg)}')`;
      css.push(`.fe-block-${x.id} .sqs-shape-block-container::after { content: ""; position: absolute; left: 50%; top: 50%; width: ${p.arrow.w}px; height: ${p.arrow.h}px; transform: translate(-50%, -50%); background-color: ${p.arrow.color}; -webkit-mask: ~"${uri} center / contain no-repeat"; mask: ~"${uri} center / contain no-repeat"; pointer-events: none; z-index: 1; }`);
      CUR = { s: sec.section, what: w0 };
      if (!correct && x.line && (!x.line.af || x.line.af === 'none')) fault(`TREATMENT ${name}: the arrow inside the ring is MISSING (design ${p.arrow.w}x${p.arrow.h}px icon)`);
    }
    if (!correct && p.type === 'shape' && !p.frame && p.fill && x.fill && colourFar(p.fill, x.fill, 30)) fault(`COLOUR ${name}: built ${colourName(x.fill)}, design ${colourName(p.fill)}`);
    // WRAP: a word broken across two lines (a heading too big for its width), or a one-part text on another
    // number of lines than its design height holds.
    let wrapped = false;
    if (p.type === 'text' && kids.length) {
      const n = kids.reduce((sum, k) => sum + k.lines, 0);
      const m = kids.length === 1 ? Math.max(1, Math.round(p.h / kids[0].lh)) : null;
      if (x.broken) { fault(`WRAP ${name}: ${n} lines, design ${m ?? 'fewer'} (the word "${x.broken}" is broken across two lines)`); wrapped = true; }
      else if (m != null && n !== m && Math.abs(x.h - p.h) > kids[0].lh * 0.6) { fault(`WRAP ${name}: ${n} lines, design ${m}`); wrapped = true; }
    }
    // SIZE: the block's own width / height against the design's, and words that run off the page or the section.
    if (!wrapped && /^(text|button|image|shape)$/.test(p.type)) { const sf = sizeFault(p.type, x, p, { fit: isLogo, tight: p.type === 'image' && !isLogo, line: kids.length ? Math.min(...kids.map((k) => k.lh)) : 0 }); if (sf) fault(`SIZE ${name}: ${sf}`); }
    if (p.type === 'text' || p.type === 'button') {
      const l = x.ink?.x ?? x.x; const r = l + (x.ink?.w ?? x.w);
      if (b.width && r > b.width + 4 && p.x + p.w <= b.width + 4) fault(`SIZE ${name}: runs ${Math.round(r - b.width)}px past the right edge of the page`);
      else if (l < -4 && p.x >= -4) fault(`SIZE ${name}: starts ${Math.round(-l)}px left of the page`);
      if (x.y + x.h > b.height + 8 && p.y + p.h <= want + 8) fault(`SIZE ${name}: runs ${Math.round(x.y + x.h - b.height)}px below its section`);
    }
    // A text is where its WORDS are (ink), top to bottom of its parts; every other block is its own box.
    if (/^(text|button|image|shape)$/.test(p.type)) seen.push({ name, type: p.type, ghost, z: x.z, solid: p.type === 'image' || (p.type === 'shape' && !!x.fill && alphaOf(x.fill) > 0.9), fill: x.fill ?? null, color: kids[0]?.color ?? null, own: kids[0]?.bg ?? null, built: p.type === 'text' ? { x: x.ink?.x ?? x.x, y: x.y, w: x.ink?.w ?? x.w, h: x.h } : { x: x.x, y: x.y, w: x.w, h: x.h }, design: { x: p.x, y: p.y, w: p.w, h: p.h } });
  }
  for (const x of b.blocks) {
    if (used.has(x) || x.gone || x.w <= 1 || x.h <= 1 || !/^(text|button|image|shape|form)$/.test(x.type)) continue;
    total++;
    fault(`EXTRA ${x.type} "${norm(x.text).slice(0, 36)}" (block ${x.id}): no matching block in the approved design`);
  }
  // OVERLAP: two blocks on top of each other where the design keeps them apart; a card the design lays over a
  // photo that is apart on the page; words behind a shape or photo.
  for (const line of overlapFaults(seen)) fault(line);
  // COLOUR: words that cannot be read on their ground (the fill of the card under them, else the section colour).
  for (const q of seen) {
    if (q.type !== 'text' || q.ghost || !q.color || alphaOf(q.color) < 0.5) continue;
    const c = { x: q.built.x + q.built.w / 2, y: q.built.y + q.built.h / 2 };
    const under = seen.filter((v) => (v.type === 'shape' || v.type === 'image') && c.x >= v.built.x && c.x <= v.built.x + v.built.w && c.y >= v.built.y && c.y <= v.built.y + v.built.h).sort((m, n) => m.built.w * m.built.h - n.built.w * n.built.h)[0];
    // Words on their OWN solid background (a pill label: the background is on the text element itself) are read on
    // THAT colour; without it (the pill missing) the card or the section colour counts, as before.
    const ground = q.own && alphaOf(q.own) > 0.9 ? q.own : under ? (under.type === 'shape' && under.solid ? under.fill : null) : b.ground;
    const u = rgbOf(q.color); const v = rgbOf(ground);
    if (ground && u.length === 3 && v.length === 3 && Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) < 40) fault(`COLOUR ${q.name}: built ${colourName(q.color)} on a ${colourName(ground)} ground cannot be read`);
  }
}
for (const r of report) console.log(r);
console.log(`${total - Math.min(bad, total)} of ${total} blocks within ${TOL}px of the approved design${bad ? `; ${bad} problem(s)` : ''}`);
// Which built block is which plan block (local note for the phone check: shapes have no words to be known by).
if (!COPY_URL) try { const pf = path.join(CLIENT, 'design', `pairs-${pageName}.json`); fs.writeFileSync(`${pf}.tmp`, JSON.stringify({ ...readJson(pf, {}), ...PAIRED })); fs.renameSync(`${pf}.tmp`, pf); } catch { /* the check itself does not depend on it */ }

// A complete measurement can propose CSS for review. The checker never publishes a proposal.
const readFailed = built.length < exact.length || !built.some((q) => q.blocks.length);
if (readFailed && !process.argv.includes('--no-css')) { console.log(`CSS NOT WRITTEN: the page read found ${built.length} section(s) with ${built.reduce((n, q) => n + q.blocks.length, 0)} block(s), the plan has ${exact.length}: the page's CSS is kept as it is`); bad++; }
if (!process.argv.includes('--no-css') && !readFailed) {
  const { file, count } = writeCssProposal(CLIENT, pageName, 'desktop', css, only ?? []);
  console.log(`CSS REVIEW: ${count} banner gradient rule(s) proposed in ${file}`);
}
process.exitCode = bad ? 1 : 0;
