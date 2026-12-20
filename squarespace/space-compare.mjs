// READ-ONLY. EMPTY SPACE AGAINST THE DESIGN, whole page (28 Nov 2026, owner: "a few sections have a bit too much
// empty space"). For every section (matched by order) at each width: the section height, the empty band above the
// first content (top), under the last (bottom) and the tallest empty band between contents (inside), in the design
// and in the built page. Marked (<<) when the built band is more than max(40px, 35%) over the design's, or the
// section is more than max(48px, 12%) taller.
//   node squarespace/space-compare.mjs <siteUrl> <clientId> <page> [widths=1440,390]
// The design: data/clients/<id>/design/free-design-<page>.html in a clean browser; the built page: through the
// signed-in shared browser (works on password-protected sites), in a same-origin frame of the real width.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DATA } from '../server/util.js';
import { designFileFor, pageDesignFile } from './design-file.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const { chromium } = require('playwright-core');
const args = process.argv.slice(2); const si = args.indexOf('--shots'); const shotDir = si >= 0 ? args.splice(si, 2)[1] : null;
if (shotDir) fs.mkdirSync(shotDir, { recursive: true });
// --path <address>: the built page's address when it is not /<page> (hidden new pages: new-<page>; 1 Dec 2026)
const pi = args.indexOf('--path'); const pathArg = pi >= 0 ? args.splice(pi, 2)[1] : null;
// --shots <dir>: the design's full-page picture and both pages' section ranges (for side-by-side crops)
const [site, clientId, page, wArg = '1440,390'] = args;
if (!site || !clientId || !page) { console.log('Usage: node squarespace/space-compare.mjs <siteUrl> <clientId> <page> [1440,390]'); process.exit(2); }
const widths = wArg.split(',').map(Number);
const designFile = pageDesignFile(path.join(DATA, 'clients', clientId, 'design'), page);
if (!fs.existsSync(designFile)) { console.log(`no design file ${designFile}`); process.exit(2); }
const origin = new URL(site).origin;

/** Runs in a page: per top-level section, its height and its empty bands (content = text, pictures, boxes). */
function bands({ built }) {
  const all = built
    ? [...document.querySelectorAll('section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections') && !e.parentElement.closest('section[data-section-id]'))
    : [...document.querySelectorAll('section')].filter((e) => !e.parentElement.closest('section') && !e.closest('header, footer'));
  return all.map((s) => {
    const q = s.getBoundingClientRect(); const sT = q.top; const sB = q.bottom; const area = q.width * q.height;
    const iv = [];
    const add = (r) => { if (r.width > 1 && r.height > 1 && r.bottom > sT && r.top < sB) iv.push([Math.max(sT, r.top), Math.min(sB, r.bottom)]); };
    const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      if (!n.textContent.trim()) continue; const cs = getComputedStyle(n.parentElement);
      if (cs.visibility === 'hidden' || cs.opacity === '0' || n.parentElement.closest('.section-background')) continue;
      const rg = document.createRange(); rg.selectNodeContents(n); for (const r of rg.getClientRects()) add(r);
    }
    for (const el of s.querySelectorAll('img, svg, video, iframe, hr, *')) {
      if (el.closest('.section-background')) continue;
      const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect(); if (r.width * r.height > 0.85 * area) continue; // the section's own background
      const media = ['IMG', 'svg', 'VIDEO', 'IFRAME', 'HR'].includes(el.tagName);
      const boxy = (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0;
      if (media || boxy) add(r);
    }
    iv.sort((a, b) => a[0] - b[0]);
    let end = sT; let first = null; let inside = 0; let insideAt = null;
    for (const [t, b] of iv) { if (first === null) first = t; else if (t - end > inside) { inside = t - end; insideAt = end - sT; } end = Math.max(end, b); }
    const label = ((s.querySelector('h1, h2, h3')?.innerText ?? s.innerText ?? '').replace(/\s+/g, ' ').trim()).slice(0, 34);
    const words = [...new Set((s.innerText ?? '').toLowerCase().match(/[a-z]{4,}/g) ?? [])].slice(0, 80);
    return { h: q.height, y: q.top + scrollY, top: first === null ? q.height : first - sT, bottom: sB - end, inside, insideAt, label, words };
  });
}

const scroll = async (p) => p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 700)); });
const clean = await chromium.launch({ channel: 'chrome', headless: true });
const shared = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 });
const v = await shared.contexts()[0].newPage();
try {
  await v.goto(`${origin}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  for (const width of widths) {
    const phone = width < 600; const H = phone ? 844 : 900;
    const ctx = await clean.newContext({ viewport: { width, height: H }, isMobile: phone, hasTouch: phone });
    const dt = await ctx.newPage(); await dt.goto(pathToFileURL(await designFileFor(clientId, page)).href, { waitUntil: 'load', timeout: 120000 }); await dt.waitForTimeout(1200); await scroll(dt);
    const D = await dt.evaluate(bands, { built: false });
    if (shotDir) await dt.screenshot({ path: path.join(shotDir, `design-${page}-${width}.png`), fullPage: true });
    await ctx.close();
    await v.setViewportSize({ width, height: H });
    await v.evaluate(({ src, w, h }) => { document.documentElement.innerHTML = '<head><style>html,body{margin:0;overflow:hidden}</style></head><body></body>'; const f = document.createElement('iframe'); f.id = 'v'; f.src = src; f.style.cssText = `border:0;display:block;width:${w}px;height:${h}px`; document.body.appendChild(f); }, { src: `${origin}/${pathArg ?? (page === 'home' ? '' : page)}?nocache=${Date.now()}`, w: width, h: H });
    let fr = null; for (let i = 0; i < 120 && !fr; i++) { await v.waitForTimeout(500); fr = v.frames().find((f) => f !== v.mainFrame() && f.url().startsWith(origin) && !f.url().endsWith('robots.txt')); }
    if (!fr) throw new Error('the built page did not load');
    await fr.waitForLoadState('load', { timeout: 90000 }).catch(() => {}); await v.waitForTimeout(1500); await scroll(fr);
    const B = await fr.evaluate(bands, { built: true });
    console.log(`\n=== ${page} at ${width}px: ${D.length} design section(s), ${B.length} built`);
    console.log('sec  built label                         height d/b (diff)   | top d/b        | inside d/b (at)      | bottom d/b');
    const r = (x) => String(Math.round(x ?? 0)).padStart(4);
    const over = (b, d, px, pct) => b - d > Math.max(px, pct * d);
    let marks = 0;
    // sections matched by their WORDS, in page order (a built page can split or add sections): the best alignment
    // of shared words (Jaccard), each design section used once
    const sim = (a, b) => { const A = new Set(a.words); const n = b.words.filter((w) => A.has(w)).length; return n / Math.max(1, new Set([...a.words, ...b.words]).size); };
    const S = Array.from({ length: B.length + 1 }, () => new Array(D.length + 1).fill(0));
    for (let i = 1; i <= B.length; i++) for (let j = 1; j <= D.length; j++) S[i][j] = Math.max(S[i - 1][j], S[i][j - 1], S[i - 1][j - 1] + sim(B[i - 1], D[j - 1]));
    const pair = new Array(B.length).fill(-1);
    for (let i = B.length, j = D.length; i > 0 && j > 0;) {
      if (S[i][j] === S[i - 1][j]) i--; else if (S[i][j] === S[i][j - 1]) j--; else { if (sim(B[i - 1], D[j - 1]) > 0.08) pair[i - 1] = j - 1; i--; j--; }
    }
    for (let i = 0; i < B.length; i++) {
      const b = B[i]; const d = D[pair[i]]; if (!d) { console.log(`${String(i + 1).padStart(3)}  ${b.label.padEnd(36)} (no matching design section)`); continue; }
      const m = [over(b.h, d.h, 48, 0.12) && 'height', over(b.top, d.top, 40, 0.35) && 'top', over(b.inside, d.inside, 40, 0.35) && 'inside', over(b.bottom, d.bottom, 40, 0.35) && 'bottom'].filter(Boolean);
      marks += m.length;
      console.log(`${String(i + 1).padStart(3)}  ${b.label.padEnd(36)} ${r(d.h)} ${r(b.h)} (${r(b.h - d.h)}) | ${r(d.top)} ${r(b.top)} | ${r(d.inside)} ${r(b.inside)} (${r(b.insideAt)}) | ${r(d.bottom)} ${r(b.bottom)}${m.length ? `  << ${m.join(', ')}` : ''}`);
    }
    console.log(`marked: ${marks}`);
    // section ranges in BUILT order: design[i] is the design section matched to built section i (or [0, 0])
    if (shotDir) fs.writeFileSync(path.join(shotDir, `sections-${page}-${width}.json`), JSON.stringify({ design: B.map((_, i) => (D[pair[i]] ? [Math.round(D[pair[i]].y), Math.round(D[pair[i]].y + D[pair[i]].h)] : [0, 0])), built: B.map((b) => [Math.round(b.y), Math.round(b.y + b.h)]) }));
  }
} finally { await v.close().catch(() => {}); await shared.close().catch(() => {}); await clean.close().catch(() => {}); }
