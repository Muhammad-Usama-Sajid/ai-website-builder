// EXACT PHONE PLACEMENT (owner, 25 Nov: "mobile responsiveness is overlooked"; "100% the same on mobile too").
// The approved design at 390 wide is measured, and every plan block gets its PHONE grid place from where the
// design really puts it (not an estimated stack), plus the design's phone font size and line height per text
// part. Squarespace's phone grid: 10 columns (12.4px margin, 8 content columns, 12.4px margin), 11px gaps,
// 24px rows + 11px gaps; the first section starts below the header (measured).
// Writes design.json: block.phoneExact {col,row}, block.phoneFonts [{sel,px,lh}], section.phoneRows.
//   node server/design/exact-phone.js <clientId> <page> [--write]
import fs from 'node:fs';
import path from 'node:path';
import { readJson } from '../util.js';
import { jobDir } from '../store.js';
import { measureDesign } from './exact-place.js';

const norm = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[→←↗]/g, ' ').replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim().toLowerCase();
const flat = (s) => norm(s).replace(/[^a-z0-9]+/g, '');
const fkey = (v) => decodeURIComponent(String(v ?? '').split(/[\\/]/).pop().split('?')[0]).replace(/\+/g, ' ').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/^[a-z0-9]{8,14}-/, '').replace(/[^a-z0-9]+/g, '');
// The phone grid (measured on the site at 390 wide, 25 Nov).
const G = { left: 23.39, col: 33.27, gap: 11, rowH: 24, rowGap: 11, headerPad: 84 };
const pitch = G.rowH + G.rowGap; const cp = G.col + G.gap;
const CHUNK = /<(h[1-4]|p|pre)\b[^>]*>[\s\S]*?<\/\1>/gi;
// The design's phone content is 350px wide (20px sides), the site's 8 phone columns are 343px: a display heading
// sized for 350 broke a line earlier on the site (25 Nov: "YOUR JOURNEY" on two lines, 3 lines for the design's 2).
// Headings get the phone size scaled by 343/350.
const HEAD_K = (8 * G.col + 7 * G.gap) / 350;
const SEL = (tag, html) => (tag === 'p' ? (/sqsrte-large/.test(html) ? 'p.sqsrte-large' : /sqsrte-small/.test(html) ? 'p.sqsrte-small' : 'p:not(.sqsrte-large):not(.sqsrte-small)') : tag);

/**
 * The REAL size of the page's native form blocks, at 1440 and at 390 wide (read-only view of the built page).
 * A native form is as tall as its own fields, not as tall as the design's form: the card under it and what
 * follows are fitted to this (fitFormCards). Kept in design/form-size-<page>.json for 3 hours (FORM_REMEASURE=1
 * measures again). Returns one entry per page section: null, or { desktop: { h, row, gap }, phone: { h } }.
 */
async function formSizes(dir, pageName, log) {
  const cacheFile = path.join(dir, 'design', `form-size-${pageName}.json`);
  const cached = readJson(cacheFile);
  if (cached?.forms && !process.env.FORM_REMEASURE && Date.now() - Date.parse(cached.at) < 3 * 3600e3) return cached.forms;
  const urlId = readJson(path.join(dir, 'build.json'))?.pages?.[pageName]?.urlId;
  if (!urlId) return cached?.forms ?? [];
  try {
    const { practiceBrowser, openPracticePage, previewOf } = await import('../../squarespace/practice.js');
    const { hidden, ctx } = await practiceBrowser({ readOnly: true });
    try {
      const { page } = await openPracticePage(ctx, urlId);
      const width = async (w) => { for (let k = 0; k < 6; k++) { const fb = await (await previewOf(page).frameElement()).boundingBox(); if (!fb || Math.abs(fb.width - w) < 2) break; const vp = page.viewportSize(); await page.setViewportSize({ width: Math.max(400, Math.round(vp.width + w - fb.width)), height: vp.height }); await new Promise((r) => setTimeout(r, 2500)); } };
      const read = () => previewOf(page).evaluate(() => [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('header, footer') && !x.parentElement.closest('section[data-section-id]')).map((sec) => {
        const g = sec.querySelector('.fluid-engine'); if (!g) return null;
        const fe = [...g.querySelectorAll('.fe-block')].find((b) => b.querySelector('form, .sqs-block-form')); if (!fe) return null;
        const f = fe.querySelector('form') ?? fe.querySelector('.sqs-block-content') ?? fe;
        const cs = getComputedStyle(g); const rows = cs.gridTemplateRows.split(' ').map(parseFloat).filter(Number.isFinite);
        return { h: Math.round(f.getBoundingClientRect().height), block: Math.round(fe.getBoundingClientRect().height), row: Math.round(Math.min(...rows) * 100) / 100, gap: parseFloat(cs.rowGap) || 0, vw: innerWidth };
      }));
      await width(1440); const desktop = await read();
      await width(390); const phone = await read();
      const forms = desktop.map((d, i) => (d && phone[i] ? { desktop: d, phone: phone[i] } : null));
      fs.writeFileSync(cacheFile, JSON.stringify({ at: new Date().toISOString(), forms }, null, 1));
      for (const [i, f] of forms.entries()) if (f) log(`section ${i + 1}: the native form is ${f.desktop.h}px tall at 1440 and ${f.phone.h}px at 390 (measured on the built page)`);
      return forms;
    } finally { await hidden.close(); }
  } catch (e) { log(`form sizes not measured (${String(e.message).split(String.fromCharCode(10))[0]}); ${cached?.forms ? 'the last measurement is used' : 'forms keep the design size'}`); return cached?.forms ?? []; }
}

export async function exactPhone(clientId, pageName, { write = false, log = console.log } = {}) {
  const dir = jobDir(clientId);
  // A page whose plan Claude wrote (design/claude-plan-<page>.json + the marker use-claude-plan-<page>): its phone places are
  // the plan's own; nothing is written (dry run only).
  if (write && fs.existsSync(path.join(dir, 'design', `use-claude-plan-${pageName}`)) && fs.existsSync(path.join(dir, 'design', `claude-plan-${pageName}.json`))) { log(`the page's plan is Claude's (design/use-claude-plan-${pageName}): its phone places are kept, nothing is written`); write = false; }
  const designFile = path.join(dir, 'design.json');
  const slug = pageName === 'home' ? '/' : `/${pageName}`;
  const html = fs.readFileSync(path.join(dir, 'design', `free-design-${pageName}.html`), 'utf8');
  const dsecs = await measureDesign(html, path.join(dir, 'files'), 390);
  // (the PIECES of a card link (chip, heading, paragraph) are texts too: 26 Nov, a photo card's texts and its chip are plan blocks)
  const items = dsecs.flatMap((d) => d.items.flatMap((it) => [{ ...it, ds: d.i }, ...(it.kind === 'link' && (it.parts?.length ?? 0) >= 2 ? it.parts.map((p) => ({ ...p, kind: 'text', ds: d.i, ofLink: true })) : [])]));
  const pg = readJson(designFile).plan.pages.find((p) => p.slug === slug);
  const used = new Set(); const usedByButton = new Set(); let sectionButtons = new Set();
  const deskExact = readJson(path.join(dir, 'design', `exact-${pageName}.json`)) ?? [];
  const desktopFill = (b) => deskExact.flatMap((q) => q.blocks).find((q) => q.type === 'shape' && q.place && String(q.place.col) === String(b.col) && String(q.place.row) === String(b.row))?.fill ?? null;
  const textOf = (b) => norm(b.html ?? b.text ?? b.props?.text ?? '');
  const sameBox = (a, c) => Math.abs(a.x - c.x) < 4 && Math.abs(a.y - c.y) < 4 && Math.abs(a.w - c.w) < 6 && Math.abs(a.h - c.h) < 6;
  // A block stands ON a shape when its desktop centre lies inside the shape and it comes after it (a higher layer).
  const standsOn = (x, sh) => { const cx = (x.col[0] + x.col[1]) / 2; const cy = (x.row[0] + x.row[1]) / 2; return cx > sh.col[0] && cx < sh.col[1] && cy > sh.row[0] && cy < sh.row[1]; };
  // A part counts only as WHOLE words ("develop" is not part of "development"), as on desktop.
  const wholeIn = (text, part) => { const q = norm(part).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return q.length > 1 && new RegExp(`(^|[^a-z0-9])${q}([^a-z0-9]|$)`).test(norm(text)); };
  const designOf = (b, pool, exactOnly = false) => {
    const t = textOf(b);
    if (b.type === 'image') return pool.find((it) => !used.has(it) && it.kind === 'img' && fkey(it.src) === fkey(b.file));
    // the SAME words first, then a link holding them (25 Nov: the contact list's '0420 628 227' took the place of the
    // 'Call 0420 628 227' button above it, and both were planned on the same phone rows)
    if (b.type === 'button') return pool.find((it) => !used.has(it) && it.kind === 'link' && flat(it.text) && flat(it.text) === flat(t)) ?? pool.find((it) => !used.has(it) && it.kind === 'link' && flat(it.text) && flat(it.text).includes(flat(t)));
    if ((b.type === 'text' || b.type === 'code') && t) {
      // The same words in a design LINK are this text when the link is a card, not a button of this section (25 Nov:
      // the four level cards of a page are <a> elements; the texts took the same words two sections further down).
      // A design text that holds a link (a callout ending in "Bloom U ->") is this text without the link's words; its
      // box ends above the link, which is the plan's own button.
      const linksIn = (it) => pool.filter((l) => l.kind === 'link' && l.ds === it.ds && l.box.y > it.box.y + 4 && l.box.x >= it.box.x - 2 && l.box.y + l.box.h <= it.box.y + it.box.h + 2 && l.box.x + l.box.w <= it.box.x + it.box.w + 2);
      const without = (it) => linksIn(it).reduce((x, l) => x.replace(flat(l.text), ''), flat(it.text));
      const exact = pool.find((it) => !used.has(it) && it.kind === 'text' && flat(it.text) === flat(t))
        ?? (sectionButtons.has(flat(t)) ? null : pool.find((it) => !used.has(it) && it.kind === 'link' && flat(it.text) === flat(t)))
        ?? pool.find((it) => !used.has(it) && it.kind === 'text' && linksIn(it).length && without(it) === flat(t));
      if (exact) {
        const ls = exact.kind === 'text' && flat(exact.text) !== flat(t) ? linksIn(exact) : [];
        const box = ls.length ? { ...exact.box, h: Math.min(...ls.map((l) => l.box.y)) - exact.box.y } : exact.box;
        return { kind: 'text', parts: [exact], fontParts: exact.kind === 'link' ? exact.parts : null, box, ds: exact.ds };
      }
      if (exactOnly) return null;
      // a text block = the union of the design text elements that make it up (its parts)
      let parts = pool.filter((it) => !used.has(it) && it.kind === 'text' && wholeIn(t, it.text));
      // A short part whose words the block's LONGER parts already hold as often as the block has them is the same
      // word of another element (25 Nov: a paragraph naming "ability, development, ..." took the six chip labels
      // under it as parts; the chip line was "not in the phone design" and the paragraph planned over the chips).
      const times = (hay, w) => (w ? hay.split(w).length - 1 : 0);
      parts = parts.filter((x) => { const xt = norm(x.text); const longer = parts.filter((q) => q !== x && norm(q.text).length > xt.length && wholeIn(q.text, x.text)); return !longer.length || times(t, xt) > longer.reduce((n, q) => n + times(norm(q.text), xt), 0); });
      if (!parts.length) return null;
      const first = parts.find((it) => flat(t).startsWith(flat(it.text).slice(0, 12))) ?? parts[0];
      // Only parts that FOLLOW each other (less than 120px apart): a word of this text that also stands elsewhere
      // in the section is not a part of it (25 Nov: a stat card's text took the accent word of the next heading and
      // was planned 6 rows too tall, on top of the blocks under it).
      const sorted = parts.filter((it) => it.ds === first.ds).sort((p, q) => p.box.y - q.box.y);
      const near = [first]; let lo = first.box.y; let hi = first.box.y + first.box.h;
      for (let grew = true; grew;) { grew = false; for (const it of sorted) { if (near.includes(it) || it.box.y > hi + 120 || it.box.y + it.box.h < lo - 120) continue; near.push(it); lo = Math.min(lo, it.box.y); hi = Math.max(hi, it.box.y + it.box.h); grew = true; } }
      const x = Math.min(...near.map((q) => q.box.x)); const y = Math.min(...near.map((q) => q.box.y));
      return { kind: 'text', parts: near, box: { x, y, w: Math.max(...near.map((q) => q.box.x + q.box.w)) - x, h: Math.max(...near.map((q) => q.box.y + q.box.h)) - y }, ds: first.ds };
    }
    // A line: a rule of the design, never the top or bottom BORDER of a button, a card or a form field (25 Nov: the
    // hero's rule took the outline button's border and was planned on top of the button).
    // A card link that a TEXT block took keeps its border as a rule (lines are matched after the exact texts).
    if (b.type === 'line') return exactOnly ? null : pool.find((it) => !used.has(it) && it.kind === 'line' && !pool.some((o) => /^(link|box|form)$/.test(o.kind) && !(o.kind === 'link' && used.has(o) && !usedByButton.has(o)) && Math.abs(o.box.x - it.box.x) < 3 && Math.abs(o.box.w - it.box.w) < 4 && (Math.abs(o.box.y - it.box.y) < 3 || Math.abs(o.box.y + o.box.h - it.box.y) < 3)));
    // A form: the design's <form>, as far as its own fields go. Texts inside it that the plan holds as their own
    // blocks (a consent line) are already taken; the form block ends above the first of them.
    if (b.type === 'form') {
      const fm = pool.find((it) => !used.has(it) && it.kind === 'form');
      if (!fm) return null;
      const inF = (it) => it !== fm && it.ds === fm.ds && it.kind !== 'form' && !sameBox(it.box, fm.box) && it.box.x >= fm.box.x - 1 && it.box.y >= fm.box.y - 1 && it.box.x + it.box.w <= fm.box.x + fm.box.w + 1 && it.box.y + it.box.h <= fm.box.y + fm.box.h + 1;
      const cut = Math.min(Infinity, ...pool.filter((it) => inF(it) && used.has(it)).map((it) => it.box.y));
      const own = pool.filter((it) => inF(it) && !used.has(it) && it.box.y + it.box.h <= cut);
      if (!own.length) return { kind: 'form', box: fm.box, ds: fm.ds, item: fm };
      const x = Math.min(...own.map((q) => q.box.x)); const y = Math.min(...own.map((q) => q.box.y));
      return { kind: 'form', item: fm, ds: fm.ds, box: { x, y, w: Math.max(...own.map((q) => q.box.x + q.box.w)) - x, h: Math.max(...own.map((q) => q.box.y + q.box.h)) - y } };
    }
    // A shape: the box with the SAME FILL as its desktop design box (exact-<page>.json, found by the block's grid
    // place), else the next free box (25 Nov: the phone cut of each shape is read from its own design element).
    // (shapes are matched in the section loop, after the blocks that stand on them)
    return null;
  };
  let lastHome = -1; const secMeta = []; const changes = []; const missing = []; const places = []; // per section: every placed block's phone cells and design box (for checks)
  const forms = pg.sections.some((q) => q.blocks.some((b) => b.type === 'form')) ? await formSizes(dir, pageName, log) : [];
  for (const [si, s] of pg.sections.entries()) {
    // THIS SECTION'S ROW GAP (26 Nov: a gallery section with a 24px row gap is 24px apart on phones too; with the default
    // 11px every 9-row photo was planned 304px and drawn 408px, each one 104px lower than the one before)
    const rg = Number(s.gap?.row ?? G.rowGap); const pitch = G.rowH + rg;
    // the design section(s) of this plan section: where most of its blocks are found
    // Votes come from blocks with an identity (words, a picture, a form): a line votes for the first free line of
    // the whole page (25 Nov: four rules outvoted three texts and a section was measured 4 sections further down).
    // Equal votes: the design section nearest after the previous one.
    sectionButtons = new Set(s.blocks.filter((b) => b.type === 'button').map((b) => flat(textOf(b))));
    const votes = new Map(); for (const b of s.blocks) { if (b.type === 'line' || b.type === 'shape') continue; const d = designOf(b, items); if (d) votes.set(d.ds, (votes.get(d.ds) ?? 0) + 1); }
    const home = [...votes.entries()].sort((m, n) => n[1] - m[1] || (m[0] >= lastHome ? m[0] : 1e6 + m[0]) - (n[0] >= lastHome ? n[0] : 1e6 + n[0]))[0]?.[0];
    if (process.env.DEBUG_PHONE) log(`[phone] section ${si + 1}: votes ${JSON.stringify([...votes.entries()])}, design section ${home}`);
    if (home == null) { log(`section ${si + 1}: not found in the phone design; left as it is`); continue; }
    const pool = items.filter((it) => it.ds === home || it.ds === home + 1);
    const found = [];
    // EXACT texts first (a short label must not be taken as part of a longer text), then the rest; forms after
    // the texts (a form ends above the plan's own texts inside it).
    for (const pass of [true, false, 'form']) {
      for (const b of s.blocks) {
        if (found.some((f) => f.b === b) || (b.type === 'form') !== (pass === 'form')) continue;
        const d = designOf(b, pool, pass === true);
        if (!d) continue;
        // A taken text takes the elements INSIDE it too (the accent <em> of a heading is its own element): left
        // free, they were picked up as parts of other blocks.
        const inside = (q) => pool.filter((it) => it !== q && it.kind === 'text' && it.ds === q.ds && it.box.x >= q.box.x - 2 && it.box.y >= q.box.y - 2 && it.box.x + it.box.w <= q.box.x + q.box.w + 2 && it.box.y + it.box.h <= q.box.y + q.box.h + 2 && flat(q.text).includes(flat(it.text)));
        if (d.parts) d.parts.forEach((q) => { used.add(q); inside(q).forEach((k) => used.add(k)); }); else { used.add(d.item ?? d); if (b.type === 'button') usedByButton.add(d.item ?? d); }
        found.push({ b, d });
      }
    }
    // SHAPES last (25 Nov: a card took the first free box of the same colour, an input field two sections away).
    // A card is the smallest design box that holds everything standing on it; a shape with nothing on it is the
    // next free box of its desktop colour in this design section. A photo's own frame is never a shape.
    const imgs = pool.filter((it) => it.kind === 'img');
    const freeBoxes = () => pool.filter((it) => it.kind === 'box' && !used.has(it) && !imgs.some((m) => sameBox(m.box, it.box)));
    for (const [bi, b] of s.blocks.entries()) {
      if (b.type !== 'shape' || !Array.isArray(b.col) || !Array.isArray(b.row)) continue;
      // A FRAME / RING shape (an outline over a picture, 26 Nov) is the design's outline over the SAME picture at 390.
      if (b.frame) {
        const pic = s.blocks.find((q) => q.type === 'image' && q.file && Array.isArray(q.col) && q.col[0] <= b.col[0] && q.col[1] >= b.col[1] && q.row[0] <= b.row[0] && q.row[1] >= b.row[1]);
        const lc = (v) => String(v ?? '').toLowerCase();
        const fd = pic ? pool.find((it) => it.kind === 'decor' && !used.has(it) && it.ds === home && lc(it.img) === lc(pic.file) && (!!b.radius === !!it.radius)) : null;
        const fd2 = fd ?? (pic ? null : pool.find((it) => it.kind === 'decor' && !used.has(it) && it.ds === home && !it.img && (!!b.radius === !!it.radius)));
        if (fd2) { used.add(fd2); found.push({ b, d: fd2 }); }
        continue;
      }
      const on = found.filter((f) => f.b !== b && f.b.type !== 'shape' && s.blocks.indexOf(f.b) > bi && Array.isArray(f.b.col) && standsOn(f.b, b));
      let d = null;
      if (on.length) {
        const ux = Math.min(...on.map((f) => f.d.box.x)); const uy = Math.min(...on.map((f) => f.d.box.y));
        const ur = Math.max(...on.map((f) => f.d.box.x + f.d.box.w)); const ub = Math.max(...on.map((f) => f.d.box.y + f.d.box.h));
        d = freeBoxes().filter((it) => it.box.x <= ux + 6 && it.box.y <= uy + 6 && it.box.x + it.box.w >= ur - 6 && it.box.y + it.box.h >= ub - 6).sort((p, q) => p.box.w * p.box.h - q.box.w * q.box.h)[0] ?? null;
      }
      const fill = desktopFill(b);
      if (!d) d = (fill && freeBoxes().find((it) => it.ds === home && it.fill === fill)) || (on.length ? null : freeBoxes().find((it) => it.ds === home)) || null;
      if (!d) continue;
      used.add(d); found.push({ b, d });
    }
    if (!found.length) continue;
    const ds = dsecs.find((d) => d.i === home);
    // Top of this section's phone grid: the design section's top (below the header in the first section); a
    // second plan section inside the same design section starts one row above its first block.
    const strip = home === lastHome;
    const top = strip ? Math.min(...found.map((f) => f.d.box.y)) - pitch : ds.top + (si === 0 ? G.headerPad : 0);
    lastHome = home;
    // Grid lines of every found block. Text and buttons end on the column line that HOLDS their words (rounded
    // up, as on desktop: a narrower block wraps them).
    for (const f of found) {
      const { x, y, w, h } = f.d.box;
      const full = x <= 2 && w >= 380;
      const fit = /^(text|code|button)$/.test(f.b.type);
      const endCols = (x + w - G.left + G.gap) / cp;
      const c1 = full ? 1 : Math.min(9, Math.max(2, 2 + Math.round((x - G.left) / cp)));
      let c2 = full ? 11 : Math.min(10, Math.max(c1 + 1, 2 + (fit ? Math.ceil(endCols - 0.15) : Math.round(endCols))));
      // A text or button is never NARROWER than its words (25 Nov: "BELONG", 54px wide, started 21px right of its
      // design place after rounding and kept its end: one 33px column, so the label broke into letters).
      if (fit && !full) while (c2 < 10 && (c2 - c1) * cp - G.gap < w - 4) c2++;
      const r1 = Math.max(1, 1 + Math.round((y - top) / pitch));
      const r2 = r1 + Math.max(1, Math.ceil((h + rg) / pitch - 0.05));
      f.at = { c1, c2, r1, r2 };
    }
    // A NATIVE FORM is as tall as its own fields (measured on the built page), not as tall as the design's form:
    // the form ends where it really ends, the blocks under it on its card follow, the card ends one row below the
    // last of them, and everything below the card moves up by the rows saved (25 Nov, owner: "the shape under the
    // form is far too big").
    let formDelta = 0;
    {
      const fF = found.find((f) => f.b.type === 'form'); const real = forms[si]?.phone?.h;
      if (fF && real && process.env.FORM_FIT !== '1') log(`section ${si + 1}: the NATIVE form is ${real}px tall at 390, the design's form ${Math.round(fF.d.box.h)}px: its fields differ from the design (the plan keeps the design's places; FORM_FIT=1 fits the card to the built form instead)`);
      if (fF && real && process.env.FORM_FIT === '1') {
        const fS = found.filter((f) => f.b.type === 'shape' && s.blocks.indexOf(f.b) < s.blocks.indexOf(fF.b) && standsOn(fF.b, f.b)).pop() ?? null;
        const oldEnd = fS ? fS.at.r2 : fF.at.r2;
        const on = fS ? found.filter((f) => f !== fF && f !== fS && f.b.type !== 'shape' && standsOn(f.b, fS.b) && f.at.r1 > fF.at.r1).sort((p, q) => p.at.r1 - q.at.r1) : [];
        const under = found.filter((f) => f !== fF && f !== fS && !on.includes(f) && f.at.r1 >= oldEnd - 1);
        fF.at.r2 = fF.at.r1 + Math.max(2, Math.ceil((real + rg) / pitch - 0.05));
        let r = fF.at.r2 + 1;
        for (const f of on) { const h = f.at.r2 - f.at.r1; f.at.r1 = r; f.at.r2 = r + h; r += h; }
        const newEnd = fS ? (on.length ? r : fF.at.r2) + 1 : fF.at.r2;
        if (fS) fS.at.r2 = newEnd;
        formDelta = newEnd - oldEnd;
        for (const f of under) { f.at.r1 += formDelta; f.at.r2 += formDelta; }
        log(`section ${si + 1}: phone card fitted to the native form (${real}px): form r${fF.at.r1}-${fF.at.r2}${fS ? `, card to r${newEnd}` : ''}, ${formDelta} row(s) for what follows`);
      }
    }
    // A PICTURE CENTRED ON A SHAPE (a logo on its badge) takes the shape's columns: rounded on its own it was one
    // 33px column for a 56px logo, a speck at one side of its badge (25 Nov). A "fit" picture is drawn centred in
    // them, as big as the badge allows.
    for (const f of found) {
      if (f.b.type !== 'image') continue;
      const cx = f.d.box.x + f.d.box.w / 2;
      const sh = found.find((o) => o.b.type === 'shape' && o.d.box.x <= f.d.box.x + 2 && o.d.box.x + o.d.box.w >= f.d.box.x + f.d.box.w - 2 && o.d.box.y <= f.d.box.y + 2 && o.d.box.y + o.d.box.h >= f.d.box.y + f.d.box.h - 2 && Math.abs(o.d.box.x + o.d.box.w / 2 - cx) < 10);
      if (sh && (f.at.c1 !== sh.at.c1 || f.at.c2 !== sh.at.c2)) { log(`section ${si + 1}: phone picture "${String(f.b.file ?? '').slice(0, 24)}" takes its badge's columns c${sh.at.c1}-${sh.at.c2} (it is centred on it in the design)`); f.at.c1 = sh.at.c1; f.at.c2 = sh.at.c2; }
    }
    // BLOCKS THE DESIGN KEEPS APART NEVER SHARE PHONE CELLS (25 Nov: the hero's brand strip and its three labels
    // stand 23px apart in the design, less than one phone row of 35px; rounded to the same row they were drawn on
    // top of each other, and a heading rounded up to its end row took the first row of the paragraph under it).
    // 1. Side by side in the design (one ends left of the other's start) but sharing a column: the left one ends
    //    where the right one starts. 2. In the design's reading order, a block whose cells meet a block ABOVE it
    //    that it does not touch in the design starts on that block's end row; what stands on a moved card or photo
    //    moves with it, a card grows to hold what stands on it, and the push goes on down the section. Blocks that
    //    touch in the design (text on a photo, a card and its words) keep their overlap.
    {
      const touch = (p, q) => p.x < q.x + q.w - 1 && q.x < p.x + p.w - 1 && p.y < q.y + q.h - 1 && q.y < p.y + p.h - 1;
      const meet = (a, c) => a.c1 < c.c2 && c.c1 < a.c2 && a.r1 < c.r2 && c.r1 < a.r2;
      const inside = (p, q) => p.x >= q.x - 2 && p.y >= q.y - 2 && p.x + p.w <= q.x + q.w + 2 && p.y + p.h <= q.y + q.h + 2;
      const order = [...found].sort((p, q) => p.d.box.y - q.d.box.y || p.d.box.h - q.d.box.h || p.d.box.x - q.d.box.x); // a rule on a card's top edge comes before the card's words
      for (const f of order) for (const g of order) {
        if (g === f || !meet(g.at, f.at) || touch(g.d.box, f.d.box) || g.d.box.x + g.d.box.w > f.d.box.x + 1) continue;
        if (g.d.box.y + g.d.box.h <= f.d.box.y + 1 || f.d.box.y + f.d.box.h <= g.d.box.y + 1) continue; // above/below: step 2
        if (f.at.c1 > g.at.c1) { log(`section ${si + 1}: phone ${g.b.type} "${textOf(g.b).slice(0, 20)}" ends on c${f.at.c1} (it shared columns with "${textOf(f.b).slice(0, 20)}" beside it)`); g.at.c2 = f.at.c1; }
      }
      const cardOn = new Map(order.filter((o) => /^(shape|image)$/.test(o.b.type)).map((o) => { const on = order.filter((q) => q !== o && !/^(shape|image)$/.test(q.b.type) && inside(q.d.box, o.d.box)); return [o, { on, pad: on.length ? Math.max(0, o.at.r2 - Math.max(...on.map((q) => q.at.r2))) : 0 }]; }));
      const pushed = new Set();
      for (let pass = 0; pass < 8; pass++) {
        let moved = false;
        for (const [k, f] of order.entries()) {
          const above = order.slice(0, k).filter((g) => g.d.box.y + g.d.box.h <= f.d.box.y + 1 && !touch(g.d.box, f.d.box) && meet(g.at, f.at));
          if (!above.length) continue;
          const delta = Math.max(...above.map((g) => g.at.r2)) - f.at.r1;
          if (delta <= 0) continue;
          for (const o of [f, ...(cardOn.get(f)?.on ?? [])]) { o.at.r1 += delta; o.at.r2 += delta; }
          pushed.add(f); moved = true;
        }
        for (const [o, { on, pad }] of cardOn) { if (!on.length) continue; const need = Math.max(...on.map((q) => q.at.r2)) + pad; if (need > o.at.r2) { o.at.r2 = need; moved = true; } }
        if (!moved) break;
      }
      for (const f of pushed) log(`section ${si + 1}: phone ${f.b.type} "${textOf(f.b).slice(0, 20)}" moved down to r${f.at.r1} (it met a block above it that the design keeps apart)`);
    }
    // A ONE-LINE text (a label, an eyebrow) reaches to the next block on its rows, or to the content's right edge:
    // the site draws labels wider than the design's words (the eyebrow dot, letter spacing), and a label as
    // narrow as its words wrapped onto two lines (25 Nov). Right-aligned texts keep their own width.
    for (const f of found) {
      if (f.b.type !== 'text' || f.b.alignRight || f.at.c1 <= 1) continue;
      const px = f.d.parts?.[0]?.font?.px ?? 16;
      if (!(f.d.parts?.length === 1 && f.d.box.h < px * 1.9)) continue;
      const right = found.filter((o) => o !== f && !/^(shape|image)$/.test(o.b.type) && o.at.c1 > f.at.c1 && o.at.r1 < f.at.r2 && f.at.r1 < o.at.r2).map((o) => o.at.c1);
      const card = found.filter((o) => o.b.type === 'shape' && o.at.c1 <= f.at.c1 && o.at.c2 >= f.at.c2 && o.at.r1 <= f.at.r1 && o.at.r2 >= f.at.r2 && o.at.c2 < 10).map((o) => o.at.c2 - 1);
      const limit = Math.min(10, ...right, ...card);
      if (limit > f.at.c2) f.at.c2 = limit;
    }
    places.push({ si, blocks: found.map((f) => ({ type: f.b.type, text: textOf(f.b).slice(0, 30), at: { ...f.at }, box: f.d.box })) });
    for (const { b, d, at } of found) {
      const { c1, c2, r1, r2 } = at;
      const was = b.phoneExact ? `c${b.phoneExact.col.join('-')} r${b.phoneExact.row.join('-')}` : 'estimated';
      const now = `c${c1}-${c2} r${r1}-${r2}`;
      if (was !== now) changes.push(`section ${si + 1}: ${b.type} "${textOf(b).slice(0, 24)}" phone ${was} -> ${now}`);
      if (write) b.phoneExact = { col: [c1, c2], row: [r1, r2] };
      // The design's PHONE corner cut of a shape (its own element at 390; null = not cut on phones).
      if (write && b.type === 'shape') b.phoneClip = d.clip ?? null;
      // the design's phone type, per part (heading / paragraph), by position in the block
      if (write && (b.type === 'text') && d.parts) {
        const fp = d.fontParts?.length ? d.fontParts : d.parts; // a card link: the type of its own text pieces
        const chunks = String(b.html ?? '').match(CHUNK) ?? [];
        // (+ the design's LETTER SPACING of headings and labels where it is not the site style's: 26 Nov, headings drawn at
        // -0.03em in the design and 0em on the site wrapped onto 3 lines for 2 on phones; captions at 0.14em for the site's
        // 0.22em ran past the page edge)
        const FOUND = readJson(path.join(jobDir(clientId), 'foundation.json'));
        const siteLs = { h: parseFloat(FOUND?.fonts?.headings?.letterSpacing) || 0, pre: parseFloat(FOUND?.fonts?.monospace?.letterSpacing) || 0 };
        const partOf = (c) => fp.find((q) => flat(c).startsWith(flat(q.text).slice(0, 12)) || flat(q.text).startsWith(flat(c).slice(0, 12)));
        const fonts = chunks.map((c, k) => { const tag = c.match(/^<(\w+)/)[1].toLowerCase(); const part = partOf(c); if (!part?.font?.px) return null; const em = (part.font.spacing || 0) / part.font.px; const base = /^h[1-4]$/.test(tag) ? siteLs.h : tag === 'pre' ? siteLs.pre : null; const ls = base != null && Math.abs(em - base) >= 0.01 ? Math.round(em * 1000) / 1000 : null; return { sel: `${SEL(tag, c)}:nth-child(${k + 1})`, px: Math.round(part.font.px * (/^h[1-4]$/.test(tag) ? HEAD_K : 1) * 10) / 10, lh: part.font.lh ? Math.round(part.font.lh * 100) / 100 : null, ...(ls != null ? { ls } : {}) }; }).filter(Boolean);
        if (fonts.length) b.phoneFonts = fonts; else delete b.phoneFonts;
        // the design's SPACE between the parts at 390 (a number, a heading, a paragraph): Squarespace's own paragraph margins
        // made a 3-part card 161px for the design's 127 on phones (the desktop gaps are desktop-only).
        const pbx = chunks.map((c) => partOf(c)?.box ?? null);
        const pg2 = chunks.length > 1 ? pbx.slice(0, -1).map((q, k) => (q && pbx[k + 1] ? Math.max(0, Math.round(pbx[k + 1].y - (q.y + q.h))) : null)) : null;
        if (pg2?.some((v) => v != null)) b.phoneGaps = pg2; else delete b.phoneGaps;
      }
    }
    // A block that was not found in the phone design keeps NO older phone place (the phone stage reports it).
    for (const b of s.blocks) if (!found.some((f) => f.b === b)) { if (b.phoneExact) changes.push(`section ${si + 1}: ${b.type} "${textOf(b).slice(0, 24)}" is not in the phone design: its old phone place is dropped`); if (write) delete b.phoneExact; missing.push(`section ${si + 1}: ${b.type} "${textOf(b).slice(0, 24)}"`); }
    const rows = Math.max(...found.map((f) => f.at?.r2 ?? 1)) - 1 + 1;
    const secRows = strip ? rows : Math.max(rows, Math.round((ds.height - (si === 0 ? G.headerPad : 0)) / pitch) + formDelta);
    secMeta[si] = { s, home, strip, rows, secRows, ds, pitch, top: Math.min(...found.map((f) => f.d.box.y)), bottom: Math.max(...found.map((f) => f.d.box.y + f.d.box.h)), n: found.length };
  }
  // SECTION HEIGHTS when one design section holds SEVERAL plan sections (25 Nov: the first of two took the whole
  // design section's height, 53 phone rows for 23 rows of content, about 1000px of empty phone screen): a plan
  // section that the next one continues ends one design gap below its last block; the last of them keeps the
  // design section's space under its last block.
  for (const [si, m] of secMeta.entries()) {
    if (!m) continue;
    const next = secMeta[si + 1];
    let r = m.secRows;
    if (next && next.home === m.home && next.strip) r = m.rows + Math.max(1, Math.round((next.top - m.bottom) / (m.pitch ?? pitch)) - 1);
    else if (m.strip) r = m.rows + Math.max(1, Math.round((m.ds.top + m.ds.height - m.bottom) / (m.pitch ?? pitch)) - 1);
    if (r !== m.secRows) log(`section ${si + 1}: ${r} phone rows, not ${m.secRows} (it shares its design section with the ${next?.home === m.home ? 'next' : 'previous'} plan section)`);
    if (write) m.s.phoneRows = r;
    log(`section ${si + 1}: ${m.n} of ${m.s.blocks.length} block(s) placed from the phone design; ${r} phone rows`);
  }
  // DESKTOP: the same fit for the card of a native form (rows of the plan's desktop grid).
  for (const [si, s] of pg.sections.entries()) {
    const F = s.blocks.find((b) => b.type === 'form' && Array.isArray(b.row)); const m = forms[si]?.desktop;
    if (write) for (const b of s.blocks) { delete b.fixedPlace; delete b.formFit; }
    if (!F || !m?.h || !m.row || process.env.FORM_FIT !== '1') continue;
    const at = (b) => s.blocks.indexOf(b);
    const S = s.blocks.filter((b) => b.type === 'shape' && Array.isArray(b.row) && at(b) < at(F) && standsOn(F, b)).pop() ?? null;
    const rowsF = Math.max(2, Math.ceil((m.h + m.gap) / (m.row + m.gap) - 0.05));
    const on = S ? s.blocks.filter((b) => b !== F && b !== S && b.type !== 'shape' && Array.isArray(b.row) && at(b) > at(S) && standsOn(b, S) && b.row[0] > F.row[0]).sort((p, q) => p.row[0] - q.row[0]) : [];
    const under = S ? s.blocks.filter((b) => b !== F && b !== S && !on.includes(b) && Array.isArray(b.row) && b.row[0] > F.row[0] && !standsOn(b, S) && b.col[0] < S.col[1] && S.col[0] < b.col[1] && b.row[0] >= S.row[1] - 2).sort((p, q) => p.row[0] - q.row[0]) : [];
    const was = `form r${F.row.join('-')}${S ? `, card r${S.row.join('-')}` : ''}`;
    const plan = new Map();
    plan.set(F, [F.row[0], F.row[0] + rowsF]);
    let r = F.row[0] + rowsF + 1;
    for (const b of on) { const h = b.row[1] - b.row[0]; plan.set(b, [r, r + h]); r += h; }
    const sEnd = (on.length ? r : F.row[0] + rowsF) + 1;
    if (S) plan.set(S, [S.row[0], sEnd]);
    let u = sEnd;
    for (const b of under) { const h = b.row[1] - b.row[0]; plan.set(b, [u, u + h]); u += h; }
    const now = `form r${plan.get(F).join('-')}${S ? `, card r${plan.get(S).join('-')}` : ''}`;
    if (was !== now) changes.push(`section ${si + 1}: desktop card fitted to the native form (${m.h}px): ${was} -> ${now}`);
    if (write) for (const [b, row] of plan) { b.row = row; delete b.nudgeY; }
  }
  log(`${changes.length} phone change(s)`);
  for (const m of missing) log(`  NOT IN THE PHONE DESIGN: ${m}`);
  for (const c of changes.slice(0, 60)) log(`  ${c}`);
  if (write) await (await import('../../squarespace/runtime.js')).withFileLock('design', async () => {
    const now = readJson(designFile);
    const k = now.plan.pages.findIndex((p) => p.slug === slug);
    now.plan.pages[k] = pg;
    fs.writeFileSync(designFile, JSON.stringify(now, null, 2));
    log('written (design.json, under the design lock)');
  });
  return { changes, missing, places };
}

if (process.argv[1] && path.basename(process.argv[1]) === 'exact-phone.js') {
  const [clientId, pageName] = process.argv.slice(2);
  // one heavy job on the PC at a time (owner, 28 Nov): wait while another browser build runs
  import('../../squarespace/one-heavy-job.mjs').then((m) => m.waitForOtherHeavyJobs())
    .then(() => exactPhone(clientId, pageName, { write: process.argv.includes('--write') })).catch((e) => { console.log(`exact phone stopped: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; });
}
