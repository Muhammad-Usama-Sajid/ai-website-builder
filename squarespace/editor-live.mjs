// EDITOR = LIVE (work order 3 W5a, owner 3 Dec 2026: "editor = live at 1440, 1024 and 390, and I see the pictures").
// Opens a page of the PRACTICE site in the Squarespace editor (edit mode, nothing saved: it leaves without saving) and
// the live page at the SAME width, measures every page section's height and every block's place inside its section
// (fluid-engine blocks by their id, list items and accordion rows in order), lists every difference over 2px and makes
// one side-by-side picture per section and width (editor | live) for the owner to look at.
// 1440 and 1024: the editor's desktop view at that window width (its page frame is as wide as the window).
// 390: the editor's Mobile View (Squarespace draws the phone layout in a 428px frame); for the measure the frame is
// narrowed to 390px (nothing is saved). If the frame does not take 390, the tool says so and measures at its width.
//   SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/editor-live.mjs <clientId> <page> [--widths 1440,1024,390]
//   -> data/clients/<id>/pages/editor-live/<page>/report.md + pictures; exit 1 on a difference
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const TOL = 2;

/** Runs in a page (editor frame or live): the page sections and their parts, relative to each section. */
export function measureLayout() {
  const secs = [...document.querySelectorAll('section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections') && !e.parentElement.closest('section[data-section-id]'));
  const r0 = (e, s) => { const a = e.getBoundingClientRect(); return [Math.round(a.left - s.left), Math.round(a.top - s.top), Math.round(a.width), Math.round(a.height)]; };
  return { width: innerWidth, sections: secs.map((sec) => {
    const s = sec.getBoundingClientRect();
    const parts = {};
    for (const fb of sec.querySelectorAll('.fe-block')) {
      if (getComputedStyle(fb).display === 'none') continue;
      const id = [...fb.classList].find((c) => /^fe-block-./.test(c))?.slice(9); if (!id) continue;
      parts[`block ${id}`] = r0(fb, s);
    }
    sec.querySelectorAll('li.list-item').forEach((li, i) => { parts[`list item ${i + 1}`] = r0(li, s); const im = li.querySelector('img'); if (im) parts[`list item ${i + 1} picture`] = r0(im.closest('.list-item-media') ?? im, s); });
    sec.querySelectorAll('li.accordion-item').forEach((li, i) => { parts[`accordion row ${i + 1}`] = r0(li, s); });
    const words = (sec.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    return { id: sec.getAttribute('data-section-id'), h: Math.round(s.height), words, parts };
  }) };
}

/** The differences of two measures (pure): ['1440px s2: height editor 812 / live 806', ...]. */
export function layoutDiffs(ed, live, width, tol = TOL) {
  const out = [];
  if (ed.sections.length !== live.sections.length) out.push(`${width}px: the editor shows ${ed.sections.length} sections, the live page ${live.sections.length}`);
  ed.sections.forEach((e, i) => {
    const l = live.sections[i]; if (!l) return;
    const at = `${width}px s${i + 1} "${l.words.slice(0, 24)}"`;
    if (Math.abs(e.h - l.h) > tol) out.push(`${at}: section height editor ${e.h} / live ${l.h}`);
    for (const k of new Set([...Object.keys(e.parts), ...Object.keys(l.parts)])) {
      const a = e.parts[k]; const b = l.parts[k];
      if (!a || !b) { out.push(`${at}: ${k} only in the ${a ? 'editor' : 'live page'}`); continue; }
      const d = a.map((v, j) => v - b[j]);
      if (d.some((v) => Math.abs(v) > tol)) out.push(`${at}: ${k} editor [x ${a[0]}, y ${a[1]}, w ${a[2]}, h ${a[3]}] / live [x ${b[0]}, y ${b[1]}, w ${b[2]}, h ${b[3]}]`);
    }
  });
  return out;
}

/** One side-by-side picture (editor | live) of one section, drawn by the browser. */
async function pairPicture(ctx, edFile, liveFile, out, title) {
  const t = await ctx.newPage();
  try {
    // the pictures go in as data (a page made by setContent may not load file:// pictures)
    const src = (f) => (f && fs.existsSync(f) ? `data:image/jpeg;base64,${fs.readFileSync(f).toString('base64')}` : '');
    await t.setViewportSize({ width: 1500, height: 900 });
    await t.setContent(`<html><body style="margin:0;background:#2b2b2b;font:14px sans-serif;color:#fff"><div style="padding:8px 12px">${title}</div><div style="display:flex;gap:16px;padding:0 12px 12px;align-items:flex-start">
<div style="flex:1"><div>EDITOR</div><img src="${src(edFile)}" style="width:100%;display:block;background:#555"></div>
<div style="flex:1"><div>LIVE</div><img src="${src(liveFile)}" style="width:100%;display:block;background:#555"></div></div></body></html>`);
    await t.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; })))));
    await t.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 75 });
  } finally { await t.close().catch(() => {}); }
}

/**
 * The EDITOR's picture of each section, in slices (3 Dec 2026, zz-w5a 390: a picture of a section taller than the
 * editor's frame showed only its visible part): the mouse wheel moves the page in the frame (in edit mode Squarespace
 * scrolls it itself), each visible part is pictured, and the slices are put together at their place in the section.
 */
async function editorSectionShots(ctx, page, frameOf, ids, dir, tag) {
  const files = [];
  for (const [i, id] of ids.entries()) {
    const frame = frameOf(); const fb = await (await frame.frameElement()).boundingBox();
    const rectOf = () => frameOf().evaluate((id) => { const s = document.querySelector(`section[data-section-id="${id}"]`)?.getBoundingClientRect(); return s ? { top: s.top, h: s.height } : null; }, id);
    // the mouse at the frame's left edge, low (the wheel needs it over the frame; fewer hover marks of the editor)
    await page.mouse.move(fb.x + 3, fb.y + fb.height - 30);
    // the editor scrolls SMOOTHLY: a rect read while it moves does not fit the picture; wait until it stands still
    const settle = async () => { let a = await rectOf(); for (let k = 0; k < 24; k++) { await sleep(250); const b = await rectOf(); if (a && b && Math.abs(b.top - a.top) < 0.5) return b; a = b; } return a; };
    const slices = [];
    let r = await settle();
    for (let k = 0; r && r.top < -1 && k < 8; k++) { await page.mouse.wheel(0, r.top - 10); r = await settle(); } // its top into view first
    let still = 0;
    for (let k = 0; r && k < 60; k++) {
      const vTop = Math.max(0, r.top); const vBot = Math.min(fb.height, r.top + r.h);
      if (vBot - vTop > 4) {
        const y0 = Math.round(vTop - r.top); const y1 = Math.round(vBot - r.top);
        if (!slices.length || y1 > slices.at(-1).y1 + 1) {
          const buf = await page.screenshot({ type: 'jpeg', quality: 75, clip: { x: fb.x, y: fb.y + vTop, width: fb.width, height: vBot - vTop } });
          const again = await rectOf();
          if (!again || Math.abs(again.top - r.top) > 0.5) { r = await settle(); continue; } // it moved during the picture: again
          slices.push({ y0, y1, buf });
        }
        if (y1 >= r.h - 1) break;
      }
      const delta = r.top + r.h < 0 ? r.top - 40 : r.top > fb.height ? r.top : Math.max(200, vBot - vTop - 120);
      await page.mouse.wheel(0, delta);
      const n = await settle(); still = n && Math.abs(n.top - r.top) < 1 ? still + 1 : 0; r = n;
      if (still >= 2) break; // the wheel moves nothing any more
    }
    const f = path.join(dir, `${tag}-s${i + 1}.jpg`);
    if (!slices.length || !r) { files.push(null); continue; }
    const t = await ctx.newPage();
    try {
      await t.setViewportSize({ width: Math.round(fb.width), height: 900 });
      await t.setContent(`<html><body style="margin:0"><div id="s" style="position:relative;width:${Math.round(fb.width)}px;height:${Math.round(r.h)}px;background:#999">${slices.map((s) => `<img src="data:image/jpeg;base64,${s.buf.toString('base64')}" style="position:absolute;left:0;top:${s.y0}px;width:${Math.round(fb.width)}px;height:${s.y1 - s.y0}px">`).join('')}</div></body></html>`);
      await t.evaluate(() => Promise.all([...document.images].map((im) => (im.complete ? null : new Promise((res) => { im.onload = res; im.onerror = res; })))));
      await t.locator('#s').screenshot({ path: f, type: 'jpeg', quality: 75 });
      files.push(f);
    } finally { await t.close().catch(() => {}); }
  }
  return files;
}

async function shotSections(target, ids, dir, tag) {
  const files = [];
  for (const [i, id] of ids.entries()) {
    const f = path.join(dir, `${tag}-s${i + 1}.jpg`);
    const loc = target.locator(`section[data-section-id="${id}"]`).first();
    await loc.scrollIntoViewIfNeeded({ timeout: 8000 }).catch(() => {});
    await sleep(700);
    const ok = await loc.screenshot({ path: f, type: 'jpeg', quality: 70, timeout: 15000 }).then(() => true).catch(() => false);
    files.push(ok ? f : null);
  }
  return files;
}

export async function editorVsLive(client, page, { widths = [1440, 1024, 390], log = console.log } = {}) {
  process.env.SQSP_SHARED_CDP ||= 'http://127.0.0.1:9555';
  const { readSite } = await import('./layout-list.mjs');
  const P = await import('./practice.js');
  const site = String(readSite(client).site ?? '').replace(/\/$/, '');
  if (site !== String(P.PRACTICE).replace(/\/$/, '')) throw new Error(`editor = live runs on the practice site only (${P.PRACTICE}); site.json says ${site}`);
  const dir = path.join(ROOT, 'data', 'clients', client, 'pages', 'editor-live', page);
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const { hidden, ctx } = await P.practiceBrowser();
  const diffs = []; const pictures = []; const seen = {};
  try {
    const ed = await P.enterEdit(ctx, page);
    for (const w of widths) {
      let frame;
      if (w >= 768) {
        await ed.setViewportSize({ width: w, height: 1000 }); await sleep(4000);
        frame = P.previewOf(ed);
      } else {
        await ed.setViewportSize({ width: 1440, height: 1000 }); await sleep(2000);
        await ed.locator('[data-test="mobile-device-view-button"]').click({ timeout: 15000 }); await sleep(5000);
        frame = P.previewOf(ed);
        // the Mobile View frame is 428px; narrowed to the width asked for, for the measure only
        await (await frame.frameElement()).evaluate((el, w) => { el.style.width = `${w}px`; el.style.minWidth = `${w}px`; el.style.maxWidth = `${w}px`; }, w);
        await sleep(3000); frame = P.previewOf(ed);
      }
      await frame.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 1200)); }).catch(() => {});
      const E = await frame.evaluate(measureLayout);
      // the live window gets the editor frame's HEIGHT too: Squarespace writes some spaces in vmax (a list section's
      // top / bottom 6.6vmax), which follow the window's height on a phone (3 Dec 2026, zz-w5a: 945 vs 844 tall gave the
      // list 17px more in the editor at 390, a difference of the measure, not of the page)
      const fh = Math.round((await (await frame.frameElement()).boundingBox())?.height ?? 1000);
      if (E.width !== w) log(`  NOTE ${w}px: the editor frame is ${E.width}px wide; measured there (the live page too)`);
      const lw = E.width;
      const lt = await ctx.newPage();
      let L;
      try {
        await lt.setViewportSize({ width: lw, height: fh });
        await lt.goto(`${site}/${page}?noredirect&nocache=${Date.now()}`, { waitUntil: 'load', timeout: 120000 });
        await lt.evaluate(async () => { await document.fonts.ready; for (let y = 0; y < document.documentElement.scrollHeight; y += 400) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 1500)); });
        L = await lt.evaluate(measureLayout);
        const d = layoutDiffs(E, L, lw); diffs.push(...d);
        seen[lw] = { editorSections: E.sections.length, liveSections: L.sections.length, parts: E.sections.reduce((n, s) => n + Object.keys(s.parts).length, 0), diffs: d.length };
        log(`${lw}px: ${E.sections.length} sections, ${seen[lw].parts} parts measured; ${d.length} difference(s) over ${TOL}px`);
        const ef = await editorSectionShots(ctx, ed, () => P.previewOf(ed), E.sections.map((s) => s.id), dir, `editor-${lw}`);
        const lf = await shotSections(lt, L.sections.map((s) => s.id), dir, `live-${lw}`);
        for (let i = 0; i < Math.max(ef.length, lf.length); i++) {
          const out = path.join(dir, `pair-${lw}-s${i + 1}.jpg`);
          await pairPicture(ctx, ef[i] ?? '', lf[i] ?? '', out, `${page} ${lw}px section ${i + 1}: editor | live`);
          pictures.push(out);
        }
      } finally { await lt.close().catch(() => {}); }
      if (w < 768) await ed.locator('[data-test="mobile-device-view-button"]').click({ timeout: 5000 }).catch(() => {});
    }
    await ed.setViewportSize(P.EDITOR_VIEWPORT);
    await P.exitWithoutSaving(ed);
  } finally { await hidden.close(); }
  const rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');
  const report = [`# Editor = live: ${page} (${new Date().toISOString()})`, '', `Tolerance ${TOL}px. Nothing was saved (the editor was left without saving).`, '',
    ...Object.entries(seen).map(([w, s]) => `- ${w}px: ${s.editorSections} sections in the editor, ${s.liveSections} live; ${s.parts} parts; ${s.diffs} difference(s)`), '',
    '## Differences', ...(diffs.length ? diffs.map((d) => `- ${d}`) : ['- none']), '', '## Pictures (editor | live)', ...pictures.map((p) => `- ${rel(p)}`)];
  fs.writeFileSync(path.join(dir, 'report.md'), `${report.join('\n')}\n`);
  log(`${diffs.length ? `${diffs.length} DIFFERENCE(S)` : 'editor = live: no difference'}; report ${rel(path.join(dir, 'report.md'))}`);
  for (const d of diffs.slice(0, 20)) log(`  ${d}`);
  return { diffs, pictures, seen, dir };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const [client, page] = args.filter((a) => !a.startsWith('--') && !/^\d+(,\d+)*$/.test(a));
  if (!client || !page) { console.log('usage: node squarespace/editor-live.mjs <clientId> <page> [--widths 1440,1024,390]'); process.exit(2); }
  const wi = args.indexOf('--widths');
  const r = await editorVsLive(client, page, { widths: wi >= 0 ? args[wi + 1].split(',').map(Number) : undefined });
  process.exitCode = r.diffs.length ? 1 : 0;
}
