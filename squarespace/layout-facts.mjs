// LAYOUT FACTS (check version 14, owner 19 Dec 2026, tool chat: "mostly spacing and alignment issues ... on the phone
// many spacing and alignment errors ... next time these issues must not come again"). Reads the BUILT page's block
// places at one width (no judging here): every section with its grid (content edges, one column, one row) and every
// block with its box and its DRAWN part (the words' lines, the button, the visible picture, the line). The v14 rules
// (squarespace/v14-rules.mjs) judge these facts in Node, so the owner's screenshot pages are kept as test data
// (test/fixtures/v14/*.json) and every rule is tested on them.
//
//   node squarespace/layout-facts.mjs <siteUrl> <clientId> <page> [--path <url path>] [--widths 1440,1024,390]
//        [--password 123] [--out <file.json>] [--judge]   (--judge: print the v14 faults per width)
// A visitor page: its own headless Chrome (password typed); a PRIVATE site: the signed-in view of the shared browser.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Runs INSIDE the page (self-contained: no outside names). -> { w, VW, H, header, sections: [...] } */
export function layoutFactsInPage() {
  const r1 = (x) => Math.round(x * 10) / 10;
  const VW = document.documentElement.clientWidth; const Y = scrollY;
  const box = (q) => [r1(q.left), r1(q.top + Y), r1(q.right), r1(q.bottom + Y)];
  const union = (rs) => (rs.length ? [Math.min(...rs.map((q) => q[0])), Math.min(...rs.map((q) => q[1])), Math.max(...rs.map((q) => q[2])), Math.max(...rs.map((q) => q[3]))] : null);
  const visible = (el) => { const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.02; };
  const hd = document.querySelector('header'); const headerB = hd ? r1(hd.getBoundingClientRect().bottom + Y) : 0;
  const secs = [...document.querySelectorAll('section[data-section-id]')].filter((s) => !s.closest('header, footer, #footer-sections'));
  const out = { w: VW, VW, H: document.documentElement.scrollHeight, header: headerB, sections: [] };
  secs.forEach((sec, i) => {
    const q = sec.getBoundingClientRect(); if (q.height < 2) return;
    const g = sec.querySelector('.fluid-engine');
    let grid = null;
    if (g) {
      const cs = getComputedStyle(g); const gq = g.getBoundingClientRect();
      const tracks = cs.gridTemplateColumns.split(/\s+/).map(parseFloat).filter(Number.isFinite);
      const cg = parseFloat(cs.columnGap) || 0; const rows = cs.gridTemplateRows.split(/\s+/).map(parseFloat).filter(Number.isFinite);
      const xs = []; let x = gq.left + (parseFloat(cs.paddingLeft) || 0);
      tracks.forEach((t, k) => { xs.push([r1(x), r1(x + t)]); x += t + cg; });
      // Squarespace's grid: a side margin track at each end (minmax(0, 1fr)), the content columns between them
      const inner = xs.length > 2 ? xs.slice(1, -1) : xs;
      grid = { cols: inner, colW: inner.length ? r1(inner[0][1] - inner[0][0]) : null, gap: r1(cg), row: rows.length ? r1(rows[0]) : null, rowGap: r1(parseFloat(cs.rowGap) || 0), L: inner.length ? inner[0][0] : null, R: inner.length ? inner[inner.length - 1][1] : null };
    }
    const blocks = [];
    for (const fe of sec.querySelectorAll('.fe-block')) {
      if (!visible(fe)) continue;
      const b = fe.getBoundingClientRect(); if (b.width < 1 || b.height < 1) continue;
      const id = ([...fe.classList].find((c) => c.startsWith('fe-block-')) ?? '').slice(9);
      const cs = getComputedStyle(fe);
      const col = [parseInt(cs.gridColumnStart, 10) || null, parseInt(cs.gridColumnEnd, 10) || null];
      const row = [parseInt(cs.gridRowStart, 10) || null, parseInt(cs.gridRowEnd, 10) || null];
      const isShape = !!fe.querySelector('.sqs-shape-block-outer-container, svg.sqs-shape, .sqs-block-shape');
      const hr = fe.querySelector('hr');
      const btnEl = fe.querySelector('.sqs-block-button-element, [class*="sqs-button-element--"]');
      const img = fe.querySelector('img, video');
      const code = !!fe.querySelector('.sqs-block-code');
      const form = !!fe.querySelector('form, .sqs-block-form, .sqs-block-newsletter');
      const text = fe.innerText.trim().replace(/\s+/g, ' ');
      let k = 'other'; let ink = null; let align = null; let head = false; let lines = 0;
      if (form) { k = 'form'; ink = box(b); }
      else if (btnEl && !code) { k = 'button'; ink = box(btnEl.getBoundingClientRect()); }
      else if (isShape && !text) { k = Math.min(b.width, b.height) < 6 ? 'line' : 'shape'; ink = box(b); }
      else if (hr && !text) { k = 'line'; ink = box(hr.getBoundingClientRect()); }
      else if (img && !text && !code) {
        k = 'picture';
        let L = b.left; let R = b.right; let T = b.top; let B = b.bottom; const iq = img.getBoundingClientRect();
        L = Math.max(L, iq.left); R = Math.min(R, iq.right); T = Math.max(T, iq.top); B = Math.min(B, iq.bottom);
        for (let a = img.parentElement; a && a !== fe.parentElement; a = a.parentElement) { const c2 = getComputedStyle(a); if (c2.overflow !== 'visible') { const z = a.getBoundingClientRect(); L = Math.max(L, z.left); R = Math.min(R, z.right); T = Math.max(T, z.top); B = Math.min(B, z.bottom); } }
        ink = [r1(L), r1(T + Y), r1(R), r1(B + Y)];
      } else if (text) {
        k = code ? 'code' : 'text';
        const rs = []; const tops = new Set(); const w = document.createTreeWalker(fe, NodeFilter.SHOW_TEXT); let n;
        while ((n = w.nextNode())) {
          if (!n.textContent.trim() || !visible(n.parentElement)) continue;
          const rg = document.createRange(); rg.selectNodeContents(n);
          for (const z of rg.getClientRects()) if (z.width > 1 && z.height > 1) { rs.push(box(z)); tops.add(Math.round(z.top / 4)); }
        }
        ink = union(rs); lines = tops.size;
        const first = fe.querySelector('h1, h2, h3, h4, p, li, blockquote');
        if (first) { align = getComputedStyle(first).textAlign; head = /^H[1-4]$/.test(first.tagName); }
        if (code && !ink) ink = box(b);
      } else if (img) { k = 'picture'; ink = box(img.getBoundingClientRect()); }
      if (!ink || ink[2] - ink[0] <= 0.5 || ink[3] - ink[1] <= 0.5) continue; // a part that draws nothing (a button hidden on the phone)
      const fill = isShape ? (() => { const p = fe.querySelector('svg.sqs-shape path, .sqs-shape'); const f = p ? getComputedStyle(p).fill : ''; return !!f && f !== 'none' && !/rgba\([^)]*,\s*0\)$/.test(f); })() : false;
      const ring = isShape && !!fe.querySelector('[data-shape-name="circle"], [data-shape-name="oval"], [data-shape-name="ellipse"]');
      blocks.push({ id, k, box: box(b), ink, col, row, ...(align ? { align } : {}), ...(head ? { head } : {}), ...(lines ? { lines } : {}), ...(isShape ? { fill, ring } : {}), text: text.slice(0, 50) });
    }
    out.sections.push({ sid: sec.getAttribute('data-section-id'), n: i + 1, box: box(q), photoBg: !!sec.querySelector('.section-background img, .section-background video'), grid, blocks });
  });
  return out;
}

async function main() {
  const a = process.argv.slice(2); const flag = (n, d) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : d; };
  const [site, clientId, page] = a.filter((x, i) => !x.startsWith('--') && !a[i - 1]?.startsWith('--'));
  if (!site || !clientId || !page) { console.log('usage: node squarespace/layout-facts.mjs <siteUrl> <clientId> <page> [--path p] [--widths 1440,1024,390] [--password 123] [--out f.json]'); process.exit(2); }
  const widths = String(flag('widths', '1440,1024,390')).split(',').map(Number);
  const urlPath = flag('path', page === 'home' ? 'home' : page);
  const url = `${new URL(site).origin}/${urlPath}`;
  const { unlock, signedInView, settlePage } = await import('./finish-page.mjs');
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const res = { site, clientId, page, url, at: new Date().toISOString(), widths: {} };
  let sv = null;
  try {
    const ctx = await browser.newContext({ viewport: { width: widths[0], height: 900 } });
    for (const w of widths) {
      let T;
      if (!sv) {
        const p = await ctx.newPage(); await p.setViewportSize({ width: w, height: w < 600 ? 844 : 900 });
        await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
        const lock = await unlock(p, url, flag('password', '123'));
        if (lock === 'private') { await p.close(); sv = await signedInView(url, { width: w }); T = sv.frame; res.mode = 'signed in'; } else T = p;
      } else { await sv.setWidth(w); T = sv.frame; }
      await settlePage(T);
      res.widths[w] = await T.evaluate(`(${layoutFactsInPage.toString()})()`);
      if (!sv) await T.close();
      console.log(`${w}px: ${res.widths[w].sections.length} section(s), ${res.widths[w].sections.reduce((n, s) => n + s.blocks.length, 0)} block(s)`);
    }
  } finally { await sv?.close().catch(() => {}); await browser.close().catch(() => {}); }
  // --judge: the v14 faults per width (a self-check for a site still on v13: the gate itself keeps the site's version)
  if (a.includes('--judge')) { const { v14Faults, v14AtWidth } = await import('./v14-rules.mjs'); for (const [w, f] of Object.entries(res.widths)) for (const x of v14AtWidth(v14Faults(f), Number(w))) console.log(`LOOK ${w}px ${x.type} ${x.px}px "${x.text}" [${x.ids}]`); }
  const out = flag('out', null);
  if (out) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, `${JSON.stringify(res)}\n`); console.log(`written ${out}`); }
  return res;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.stack || e.message); process.exit(1); });
