// PHONE LAYOUT, CLOSED LOOP (owner, 25 Nov 2026: "good, but still a lot of errors; can't we make it accurate?").
// The phone places come from the approved design at 390 (exact-phone.js), but Squarespace draws texts with its own
// fonts and widths: a paragraph of 4 design lines can be 5 lines on the page, and a text whose rows came from the
// design then runs into the block under it. One pass is not enough, so this loops against the REAL render:
//   1. write the measured places (phone-layout-data.js: backup, PUT, GET, compare, restore on any difference);
//   2. MEASURE the real page at 390 (read-only: the page in a same-origin frame on robots.txt, as a visitor sees
//      it): every block's grid cells, its top, and the height of its own words / button / picture;
//   3. CORRECT on the grid, section by section, top to bottom: a text or button that needs more rows than it has
//      gets them, and every block that starts below it moves down by the same rows (a card or photo around it
//      grows); words that overlap other words are separated the same way. Nothing ever moves above the block
//      before it, so the design's order and gaps stay;
//   4. write again (same safe path) and repeat until no overlaps and every block is within 8px of its grid place,
//      at most 5 rounds.
// The fitted places are kept in data/copies/<name>/phone-fit.json (block id -> plan place and fitted place), so a
// later plain run of phone-layout-data.js keeps them while the plan place is the same.
// Every run starts from the plan's places (round 0), so rows added for a text that has since become smaller go.
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/phone-layout-fit.js <copy name> [--rounds 5] [--measure] [--dry] [--keep] [--shot <out.jpg>]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { DATA } from '../server/util.js';
import { PRACTICE } from './practice.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const NL = String.fromCharCode(10);
const first = (e) => String(e?.message ?? e).split(NL)[0];
const CDP = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555';

/** Runs in the page frame: every grid section with its rows and every block with its cells and real boxes. */
export function readGrid() {
  const px = (v) => parseFloat(v) || 0;
  const tr = (el) => { const t = getComputedStyle(el).translate; if (!t || t === 'none') return { x: 0, y: 0 }; const [a, b] = t.split(' '); return { x: px(a), y: px(b) }; };
  const secs = [...document.querySelectorAll('section[data-section-id]')].filter((s) => !s.closest('header, footer') && !s.parentElement.closest('section[data-section-id]'));
  return secs.map((s) => {
    const g = s.querySelector('.fluid-engine');
    const sr = s.getBoundingClientRect();
    if (!g) return { id: s.getAttribute('data-section-id'), top: sr.top + scrollY, height: sr.height, grid: null, blocks: [] };
    const cs = getComputedStyle(g); const gr = g.getBoundingClientRect();
    const rows = cs.gridTemplateRows.split(' ').map(parseFloat).filter(Number.isFinite);
    const gap = px(cs.rowGap);
    const base = Math.min(...rows);
    const blocks = [...g.querySelectorAll(':scope > .fe-block')].map((fe) => {
      const id = ([...fe.classList].find((c) => /^fe-block-./.test(c)) || '').replace('fe-block-', '');
      const fs = getComputedStyle(fe);
      const t = tr(fe);
      const r = fe.getBoundingClientRect();
      const h = fe.querySelector('.sqs-html-content'); const btn = fe.querySelector('.sqs-block-button-element'); const hr = fe.querySelector('hr'); const img = fe.querySelector('img');
      const type = h ? 'html' : btn ? 'button' : hr ? 'line' : img ? 'image' : fe.querySelector('.sqs-block-shape, [data-definition-name*="shape"], .sqs-shape') ? 'shape' : 'other';
      // the block's OWN content: the words (first child top to last child bottom), the button, the rule
      let c = null;
      if (h && h.children.length) { const xs = [...h.children].map((k) => k.getBoundingClientRect()); c = { top: Math.min(...xs.map((q) => q.top)), bottom: Math.max(...xs.map((q) => q.bottom)), left: Math.min(...xs.map((q) => q.left)), right: Math.max(...xs.map((q) => q.right)) }; }
      else if (btn) { const q = btn.getBoundingClientRect(); c = { top: q.top, bottom: q.bottom, left: q.left, right: q.right }; }
      else if (hr) { const q = hr.getBoundingClientRect(); c = { top: q.top, bottom: q.bottom, left: q.left, right: q.right }; }
      const off = (q) => (q ? { x: Math.round(q.left - t.x - sr.left), y: Math.round(q.top - t.y + scrollY), w: Math.round(q.right - q.left), h: Math.round(q.bottom - q.top) } : null);
      return { id, type, hidden: fs.display === 'none', cells: { c1: parseInt(fs.gridColumnStart, 10), c2: parseInt(fs.gridColumnEnd, 10), r1: parseInt(fs.gridRowStart, 10), r2: parseInt(fs.gridRowEnd, 10) }, box: off(r), own: off(c), shift: t, ghost: !!(h && [...h.children].some((k) => parseFloat(getComputedStyle(k).webkitTextStrokeWidth) > 0 && /rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(k).color))) };
    });
    return { id: s.getAttribute('data-section-id'), top: Math.round(sr.top + scrollY), height: Math.round(sr.height), grid: { top: Math.round(gr.top + scrollY + px(cs.paddingTop)), rows: rows.length, base: Math.round(base * 100) / 100, gap, grown: rows.map((v, i) => (v > base + 0.5 ? [i + 1, Math.round(v)] : null)).filter(Boolean) }, blocks };
  });
}

/** The page at <width> wide as a visitor sees it (read-only): its grid sections and blocks. Optional picture. */
export async function measurePhone(urlId, { width = 390, shot = null, log = console.log } = {}) {
  const browser = await chromium.connectOverCDP(CDP, { timeout: 120000 });
  const page = await browser.contexts()[0].newPage();
  try {
    await page.setViewportSize({ width: width + 40, height: 900 });
    await page.goto(`${PRACTICE}/robots.txt`, { timeout: 60000 });
    // A fixed 844px frame (a phone screen): a frame as tall as the page changes every height set in vh.
    await page.evaluate(({ u, W }) => { document.body.innerHTML = ''; document.body.style.margin = '0'; const f = document.createElement('iframe'); f.id = 'v'; f.src = '/' + u; f.style.cssText = `width:${W}px;height:844px;border:0;display:block`; document.body.appendChild(f); }, { u: urlId, W: width });
    const fr = await (await page.waitForSelector('#v')).contentFrame();
    await fr.waitForLoadState('load', { timeout: 90000 }).catch(() => {});
    // No scrollbar inside the frame: with one, the page is laid out 15px narrower than a phone.
    await fr.addStyleTag({ content: 'html{scrollbar-width:none!important}html::-webkit-scrollbar{display:none!important}' }).catch(() => {});
    await page.waitForTimeout(2500);
    // every picture loaded (lazy loading), then back to the top
    await fr.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo({ top: 0, behavior: 'instant' }); });
    await page.waitForTimeout(1500);
    const sections = await fr.evaluate(readGrid);
    const vw = await fr.evaluate(() => document.documentElement.clientWidth);
    if (shot) await pagePicture(page, fr, shot, width);
    return { vw, sections };
  } finally { await page.close().catch(() => {}); await browser.close().catch(() => {}); }
}

/** A full picture of the frame's page, taken screen by screen at 844px (the header is shown once). */
async function pagePicture(page, fr, out, width) {
  const H = await fr.evaluate(() => document.documentElement.scrollHeight);
  const shots = [];
  for (let y = 0; y < H; y += 800) {
    await fr.evaluate((t) => { window.scrollTo({ top: t, behavior: 'instant' }); }, y);
    if (y > 0) await fr.evaluate(() => { for (const h of document.querySelectorAll('header, .header')) h.style.visibility = 'hidden'; });
    await page.waitForTimeout(350);
    const top = await fr.evaluate(() => scrollY);
    shots.push({ top, data: (await (await page.$('#v')).screenshot({ type: 'jpeg', quality: 80 })).toString('base64') });
  }
  await fr.evaluate(() => { for (const h of document.querySelectorAll('header, .header')) h.style.visibility = ''; window.scrollTo({ top: 0, behavior: 'instant' }); });
  // stitched in a blank page of the same tab (a canvas), saved as one picture
  await page.goto('about:blank');
  const b64 = await page.evaluate(async ({ shots, H, W }) => {
    const c = document.createElement('canvas'); c.width = W; c.height = Math.min(H, 30000); const g = c.getContext('2d');
    for (const s of shots) { const im = new Image(); im.src = 'data:image/jpeg;base64,' + s.data; await im.decode(); g.drawImage(im, 0, s.top); }
    return c.toDataURL('image/jpeg', 0.78).split(',')[1];
  }, { shots, H, W: width });
  fs.writeFileSync(out, Buffer.from(b64, 'base64'));
}

/**
 * The corrections for one measured page: per grid section, top to bottom. Returns { faults, places, report }
 * where places maps block id -> { col: [c1, c2], row: [r1, r2] } (only blocks that change).
 */
/** `only` is a Set of section numbers or ONE number (copy-page.js tries a section on its own with a number). */
export const hasSection = (only, n) => (only instanceof Set ? only.has(n) : Number(only) === n);

export function corrections(m, { tol = 8, only = null } = {}) {
  const faults = []; const places = {}; const report = [];
  for (const [si, s] of m.sections.entries()) {
    if (!s.grid || (only != null && !hasSection(only, si + 1))) continue;
    const n = si + 1;
    const pitch = s.grid.base + s.grid.gap;
    const all = s.blocks.filter((b) => !b.hidden && Number.isFinite(b.cells.r1) && Number.isFinite(b.cells.r2));
    const cells = new Map(all.map((b) => [b, { ...b.cells }]));
    const words = (b) => /^(html|button|line)$/.test(b.type) && b.own;
    const name = (b) => `${b.type} ...${b.id.slice(-6)}`;
    // where each block SHOULD stand: its first row's top on a grid whose rows have the base height
    const expect = (b) => s.grid.top + (b.cells.r1 - 1) * pitch;
    for (const b of all) {
      const at = (b.type === 'html' || b.type === 'button' || b.type === 'line') && b.own ? b.own.y : b.box.y;
      const d = Math.round(at - expect(b));
      if (Math.abs(d) > tol && b.type !== 'line') faults.push(`section ${n}: PLACE ${name(b)} r${b.cells.r1}: ${d > 0 ? '+' : ''}${d}px from its grid row`);
    }
    if (s.grid.grown.length) faults.push(`section ${n}: ROWS ${s.grid.grown.length} row(s) taller than ${s.grid.base}px (a block needs more rows than it has): ${s.grid.grown.slice(0, 6).map(([i, h]) => `r${i}=${h}px`).join(', ')}`);
    // a block grows by d rows: every block that starts at or below its old end moves down; a card or photo
    // around it grows with it
    const grow = (f, d, why) => {
      const c = cells.get(f); const oldEnd = c.r2;
      c.r2 += d;
      for (const g of all) {
        if (g === f) continue; const q = cells.get(g);
        if (q.r1 >= oldEnd) { q.r1 += d; q.r2 += d; } else if (/^(shape|image)$/.test(g.type) && q.r1 <= c.r1 && q.r2 >= oldEnd && q.c1 <= c.c1 && q.c2 >= c.c2) q.r2 += d;
      }
      report.push(`section ${n}: ${name(f)} ${why}: +${d} row(s) (r${c.r1}-${oldEnd} -> r${c.r1}-${c.r2}); everything from r${oldEnd} down moves ${d} row(s)`);
    };
    const order = [...all].sort((p, q) => cells.get(p).r1 - cells.get(q).r1 || cells.get(p).c1 - cells.get(q).c1);
    for (const f of order) {
      if (!words(f) || f.type === 'line') continue;
      const c = cells.get(f);
      // A text a few px taller than its rows only stretches its row a few px; a whole row more moves everything under it
      // 35px (26 Nov: one-line labels 28px in 24px rows got a row each; a 6-item list ended 185px low). Rows are added only
      // when the words need more than a third of a row more.
      const need = Math.max(1, Math.ceil((f.own.h + s.grid.gap - pitch / 3) / pitch));
      if (need > c.r2 - c.r1) { faults.push(`section ${n}: TALL ${name(f)} is ${f.own.h}px: needs ${need} row(s), has ${c.r2 - c.r1}`); grow(f, need - (c.r2 - c.r1), `is ${f.own.h}px tall`); }
    }
    // words on top of words (text, button, rule) where the cells meet: the lower one starts below the upper one
    const meet = (a, b) => a.c1 < b.c2 && b.c1 < a.c2 && a.r1 < b.r2 && b.r1 < a.r2;
    const hit = (a, b) => a.x < b.x + b.w - 4 && b.x < a.x + a.w - 4 && a.y < b.y + b.h - 4 && b.y < a.y + a.h - 4;
    for (const f of order) for (const g of order) {
      if (f === g || !words(f) || !words(g)) continue;
      // An outlined backdrop word (the design lays it behind the other words on purpose) is never an overlap; neither are
      // two blocks the PLAN overlaps (their phone cells from the design at 390 already meet) unless their words do too.
      if (f.ghost || g.ghost) continue;
      const cf = cells.get(f); const cg = cells.get(g);
      if (!(cg.r1 < cf.r1 || (cg.r1 === cf.r1 && g.own.y < f.own.y))) continue; // g is the upper one
      if (!hit(g.own, f.own) || !meet(cf, cg)) continue;
      faults.push(`section ${n}: OVERLAP ${name(f)} lies on ${name(g)}`);
      const d = cg.r2 - cf.r1;
      if (d > 0) { const ofs = cf.r1; for (const o of all) { if (o === g) continue; const q = cells.get(o); if (q.r1 >= ofs) { q.r1 += d; q.r2 += d; } } report.push(`section ${n}: ${name(f)} and what follows move ${d} row(s) below ${name(g)}`); }
    }
    for (const b of all) { const a = b.cells; const c = cells.get(b); if (a.r1 !== c.r1 || a.r2 !== c.r2) places[b.id] = { col: [c.c1, c.c2], row: [c.r1, c.r2] }; }
  }
  return { faults, places, report };
}

/** The closed loop. */
export async function phoneFit(name, { rounds = 5, dry = false, tol = 8, shot = null, keep = false, only = null, log = console.log } = {}) {
  const T0 = Date.now();
  const state = readJson(path.join(DATA, 'copies', name, 'state.json'));
  if (!state?.urlId) throw new Error(`no state.json with a page address for ${name}`);
  const { phoneByData } = await import('./phone-layout-data.js');
  let last = null; const notFoundIn = new Set(); let rounds0 = 0; let prevOv = new Set(); const stuckIn = new Set();
  // FROM THE PLAN every time (a fit only adds rows: rows added for a text that later got its smaller phone size
  // stayed as an empty gap, 25 Nov). --keep starts from the places fitted before.
  if (!keep && !dry) {
    const ff = path.join(DATA, 'copies', name, 'phone-fit.json');
    if (!only && fs.existsSync(ff)) fs.renameSync(ff, ff.replace(/.json$/, `.before-${new Date().toISOString().replace(/[:.]/g, '-')}.json`));
    const st0 = await phoneByData(name, { only, log: (...a) => { if (/PHONE LAYOUT (DONE|FAILED)|saved through|NOT FOUND/.test(a.join(' '))) log(...a); } });
    log(`FIT ROUND 0: the plan's places written (${st0.changed} change(s))`);
    if (st0.notFound) log(`  (${st0.notFound} plan block(s) not found in the page)`);
    for (const n of st0.notFoundIn ?? []) notFoundIn.add(n);
  }
  for (let k = 1; k <= rounds; k++) {
    const t = Date.now();
    const m = await measurePhone(state.urlId, { log });
    const c = corrections(m, { tol, only }); rounds0 = k;
    log(`FIT ROUND ${k}: ${c.faults.length} fault(s), ${Object.keys(c.places).length} block(s) to move (measured in ${Math.round((Date.now() - t) / 1000)}s)`);
    for (const f of c.faults) log(`  ${f}`);
    for (const r of c.report) log(`  -> ${r}`);
    last = c;
    // A MOVE THAT DID NOT HELP is never repeated (25 Nov: 'line lies on text -> move 2 rows below' came back every round
    // and the section grew 40 -> 56 rows): the same overlap again after its move stops the fit; that section goes to the
    // editor fallback once.
    const ov = c.faults.filter((f) => /: OVERLAP /.test(f));
    const again = ov.filter((f) => prevOv.has(f));
    if (again.length) { for (const f of again) { const sn = Number(f.match(/^section ([0-9]+)/)?.[1]); if (sn) stuckIn.add(sn); } log(`FIT STOPPED: the same overlap(s) after a move (${again.join('; ')}): moving rows again would only grow the section; left to the fallback`); break; }
    prevOv = new Set(ov);
    if (!Object.keys(c.places).length) { log(c.faults.length ? `FIT STOPPED: ${c.faults.length} fault(s) left that rows cannot fix` : 'FIT DONE: no faults'); break; }
    if (dry) { log('DRY RUN: nothing saved'); break; }
    const st = await phoneByData(name, { only, fit: c.places, log: (...a) => { if (/PHONE LAYOUT|section \d+: (phone rows|NOT)|saved through/.test(a.join(' '))) log(...a); } });
    if (st.notFound) log(`  (${st.notFound} plan block(s) not found in the page)`);
    for (const n of st.notFoundIn ?? []) notFoundIn.add(n);
  }
  if (shot) await measurePhone(state.urlId, { shot, log });
  log(`FIT ENDED in ${Math.round((Date.now() - T0) / 1000)}s`);
  // What is LEFT for the editor method: sections with blocks not found, and sections whose words still lie on other
  // words after the last round (rows could not separate them).
  const overlapIn = [...new Set((last?.faults ?? []).filter((f) => /: OVERLAP /.test(f) || (Object.keys(last.places).length && /: (TALL|PLACE) /.test(f))).map((f) => Number(f.match(/^section ([0-9]+)/)?.[1])).filter(Boolean))];
  for (const n of stuckIn) if (!overlapIn.includes(n)) overlapIn.push(n);
  return { ...(last ?? {}), rounds: rounds0, notFoundIn: [...notFoundIn], overlapIn };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'phone-layout-fit.js') {
  const a = process.argv.slice(2);
  const flag = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : null);
  const only = flag('--only') ? new Set(flag('--only').split(',').map(Number)) : null;
  const log0 = console.log; const log = (...x) => log0(new Date().toTimeString().slice(0, 8), ...x);
  (async () => {
    if (a.includes('--measure')) {
      const state = readJson(path.join(DATA, 'copies', a[0], 'state.json'));
      const m = await measurePhone(state.urlId, { shot: flag('--shot'), log });
      fs.writeFileSync(path.join(DATA, 'copies', a[0], 'phone-measure.json'), JSON.stringify(m, null, 1));
      const c = corrections(m, { tol: 8, only });
      log(`MEASURED ${a[0]} at 390 (frame ${m.vw}px wide): ${m.sections.length} sections; ${c.faults.length} fault(s), ${Object.keys(c.places).length} block(s) would move`);
      for (const f of c.faults) log(`  ${f}`);
      for (const r of c.report) log(`  -> ${r}`);
      return;
    }
    await phoneFit(a[0], { rounds: Number(flag('--rounds') ?? 5), dry: a.includes('--dry'), keep: a.includes('--keep'), shot: flag('--shot'), only, log });
  })().catch((e) => { log(`PHONE FIT FAILED: ${first(e)}`); process.exitCode = 1; });
}
