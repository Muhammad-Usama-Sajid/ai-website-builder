// ORIGINAL DESIGN vs BUILT PAGE (owner review, 6 Dec 2026: "the side-by-side compared the built page with your own grid
// redraw, not with the ORIGINAL free design. From now on the side-by-side is ALWAYS: original approved design vs built
// page (1440, 1024 and 390). Also check hover states of every button and text link.") Every site, every page.
//
//   node scripts/design-vs-built.mjs <siteUrl> <clientId> <page> [--path <urlPath>] [--widths 1440,1024,390]
//
// 1. The ORIGINAL design = design/free-design-<page>.html (for a hidden "<page>-v2" build: free-design-<page>.html),
//    NEVER the grid redraw (grid-*.html / free-design-*-v2.html = a page drawn from the block list). Shot at each width.
// 2. The BUILT page, read in the signed-in shared browser (private sites too), shot at the same widths.
// 3. Side-by-side pictures at one scale: design/side-by-side/<page>/original-vs-built-<width>.jpg.
// 4. HOVER (1440): every button and text link of the page is hovered; a crop before / after goes on a hover sheet
//    (hover-sheet.jpg, for the eye) and the pixels are measured: a hover that HIDES the words (the contrast inside the
//    element falls under HOVER_MIN, or to less than half of what it was) is an item; a link / button with NO visible
//    hover change is listed as a note.
// 5. LENGTH: a built page much longer / shorter than the design at a width (more than LENGTH_TOL) is an item: a
//    section was lost, added or badly spaced.
// Prints "items: N" and one "- " line per item; writes design/side-by-side/<page>/record.json. Exit 1 with items.
// Used by the finish gate (squarespace/finish-page.mjs step "original") and the build job (knowledge/jobs/build.md).
import { pacedEval } from '../squarespace/site-pace.mjs';
import { assertNotOwnerManaged } from '../squarespace/hard-rules.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { splitNativeLimits, heroSpaceFaults, isReplaced } from './design-grid-match.mjs';
import { replacingCode, allowedScriptsOf } from '../squarespace/code-rules.mjs';
import { stitchFrame } from '../squarespace/finish-page.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'package.json'));
export const HOVER_MIN = 1.6; // contrast (lightest / darkest part, WCAG luminance) under which the words are gone
export const LENGTH_TOL = 0.25;
export const WIDTHS = [1440, 1024, 390];
export const STRICT_WIDTHS = [1440, 390];

/** THE STRICT COMPARE items (pure; item 14): the approved design vs the BUILT page, each fault "STRICT <width>px s<n> <KIND> ...".
 * A width measured on one side only is itself an item (never silently skipped). */
// HIS OK CODE REPLACES NATIVE PARTS (owner 19 Dec 2026, B3): replaced = the approved code entries with `replaces`
// (code-rules replacingCode); a design part such a code block stands for is a listed note, never a fault
export function strictItems(design, built, widths, compare, limits = null, { buttons = null, replaced = [] } = {}) {
  const items = widths.flatMap((w) => (!design[w] || !built[w] ? [`STRICT ${w}px NOT MEASURED: the ${design[w] ? 'built page' : 'approved design'} was not measured (run again)`] : [...compare(design[w], built[w], w, undefined, { other: 'built', buttons, replaced }), ...heroSpaceFaults(built[w], w, { below: false })].map((x) => `STRICT ${x}`)));
  // native limits (owner 8 Dec 2026: Squarespace's phone formula, one weight per text style) are logged, not faults
  const r = splitNativeLimits(items.filter((x) => !isReplaced(x)));
  if (limits) limits.push(...items.filter(isReplaced), ...r.limits);
  return r.faults;
}

/** The mark design-from-layout puts in its drawing of a block list. */
export const LIST_MARK = /<meta name="layout-list"/i;
/**
 * THE LATEST APPROVED DESIGN of a page (owner 8 Dec 2026, item 26: "the gate's design reference = the LATEST approved
 * design per page, never an older version"; before, the base file free-design-<page>.html was taken, the OLDEST version,
 * so after a redesign the gate compared with the old design, 8 Dec).
 * Candidates: free-design-<base>.html and every free-design-<base>-vN.html (base = the page without -vN / new-), in the
 * design folder and in design/approved/ (the copies design-from-layout keeps before a drawing takes a design's name).
 *   1. site.json "approvedDesign": { "<base page>": "<file in design/>" } = the owner's pick (it wins);
 *   2. else the REAL free designs (no block-list mark; never a grid redraw): the highest version, then the newest;
 *   3. else (a site designed as grid pages, whose approved designs are all list drawings) the drawing of the
 *      highest version, then the newest.
 * -> { file, why, newerDrawing } (file null when none). io = { names(dir), read(file), mtime(file), site } (tests).
 */
export function designChoice(designDir, page, io = {}) {
  const names = io.names ?? ((d) => { try { return fs.readdirSync(d); } catch { return []; } });
  const read = io.read ?? ((f) => fs.readFileSync(f, 'utf8'));
  const mtime = io.mtime ?? ((f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } });
  let site = io.site; if (site === undefined) { try { site = JSON.parse(read(path.join(designDir, 'layout', 'site.json'))); } catch { site = null; } }
  const base = String(page).replace(/^new-/, '').replace(/-(v\d+|new-build)$/i, '');
  const pick = site?.approvedDesign?.[String(page).replace(/^new-/, '')] ?? site?.approvedDesign?.[base];
  if (pick) {
    const f = path.join(designDir, String(pick).replace(/^design[\\/]/, ''));
    try { read(f); return { file: f, why: `site.json approvedDesign "${base}"`, newerDrawing: null }; } catch { return { file: null, why: `site.json approvedDesign "${base}" names ${pick}, which is not there`, newerDrawing: null }; }
  }
  const rx = new RegExp(`^free-design-${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:-v(\\d+))?\\.html$`, 'i');
  const real = []; const drawn = [];
  for (const d of [designDir, path.join(designDir, 'approved')]) {
    for (const n of names(d)) {
      const m = rx.exec(n); if (!m) continue;
      const f = path.join(d, n); let h = ''; try { h = read(f); } catch { continue; }
      (LIST_MARK.test(h) ? drawn : real).push({ f, v: m[1] ? Number(m[1]) : 1, t: mtime(f) });
    }
  }
  const order = (a, b) => b.v - a.v || b.t - a.t;
  real.sort(order); drawn.sort(order);
  if (real.length) {
    const newer = drawn.find((x) => x.v > real[0].v);
    return { file: real[0].f, why: 'the latest real free design (a list drawing is never preferred to it)', newerDrawing: newer?.f ?? null };
  }
  if (drawn.length) return { file: drawn[0].f, why: 'no real free design: the drawing of the latest list version (designed as grid pages)', newerDrawing: null };
  return { file: null, why: 'no free-design file for this page', newerDrawing: null };
}
export const originalDesignFile = (designDir, page, io = {}) => designChoice(designDir, page, io).file;

/** Relative luminance of an sRGB colour (0-255 each). */
export const lum = (r, g, b) => { const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };

/** The contrast INSIDE a crop: the 97th / 3rd percentile of its luminances as a WCAG ratio (pure). */
export function cropContrast(lums) {
  if (!lums.length) return 1;
  const s = [...lums].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
  return (q(0.97) + 0.05) / (q(0.03) + 0.05);
}

/** The hover items of the measured rows (pure). row = { kind, text, before, after, changed }. */
export function hoverItems(rows, { min = HOVER_MIN } = {}) {
  const items = []; const notes = [];
  for (const r of rows) {
    const name = `${r.kind} "${String(r.text).slice(0, 40)}"`;
    if (r.after < min || (r.before >= min && r.after < r.before / 2)) items.push(`HOVER HIDES THE WORDS: ${name}: contrast ${r.before.toFixed(1)} -> ${r.after.toFixed(1)} on hover (the words must stay readable; one clean hover per button style and one for text links, site-wide)`);
    else if (!r.changed) notes.push(`hover: ${name} shows no change on hover`);
  }
  return { items, notes };
}

/** The length items (pure): heights = { width: { design, built } }. */
export function lengthItems(heights, tol = LENGTH_TOL) {
  const out = [];
  for (const [w, h] of Object.entries(heights)) {
    if (!h.design || !h.built) continue;
    const d = h.built / h.design - 1;
    if (Math.abs(d) > tol) out.push(`LENGTH at ${w}px: the built page is ${Math.round(h.built)}px, the original design ${Math.round(h.design)}px (${d > 0 ? '+' : ''}${Math.round(d * 100)}%): a section lost, added or spaced very differently; compare original-vs-built-${w}.jpg`);
  }
  return out;
}

// the elements hovered on the built page: buttons (the 3 site styles), list buttons, text links inside text blocks
const HOVER_SEL = 'main a.sqs-block-button-element, main .sqs-block-button a, main a.list-item-content__button, main .sqs-block-html a, main .sqs-block-image a';

/** Runs IN a page (design or built): the space between the hero's last content and the next section's first content,
 * the pill words, and the heading side lines. kind = 'design' | 'built'. */
export function measurePage(kind) {
  const SIDE_GAP_MAX = 160;
  const vis = (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 2 && r.height > 2 && c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05; };
  const Y = (r) => ({ top: r.top + scrollY, bottom: r.bottom + scrollY, left: r.left, right: r.right, w: r.width, h: r.height });
  const secs = kind === 'design' ? [...document.querySelectorAll('body > section.sec, main section.sec, body > main > section')] : [...document.querySelectorAll('main section.page-section')];
  const CONTENT = kind === 'design' ? 'h1,h2,h3,h4,h5,p,.btn,.tlink,.pill,img:not(.bgp img)' : '.sqs-block-html .sqs-html-content > *, .sqs-block-button a, .sqs-block-image img, .user-items-list .list-item';
  const content = (sec) => [...sec.querySelectorAll(CONTENT)].filter((e) => vis(e) && !e.closest('.bgp, .glow, .section-background')).map((e) => Y(e.getBoundingClientRect()));
  let hero = null;
  if (secs.length >= 2) { const a = content(secs[0]); const b = content(secs[1]); if (a.length && b.length) hero = { heroBottom: Math.max(...a.map((r) => r.bottom)), nextTop: Math.min(...b.map((r) => r.top)), sectionEnd: Y(secs[0].getBoundingClientRect()).bottom }; }
  const norm = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  // the DESIGN's pills (owner 8 Dec 2026, labels like "PRP", "BONE MARROW": the mockups draw a tag as Squarespace
  // does, Monospace in a text block with Background on, with no .pill class, so the check never saw them): .pill, a
  // <pre> in a block with its background on, or any short label painted as a pill (a box at most 44px high, wider than
  // high, fully round corners). Buttons, links and accordion titles are not pills.
  const pills = [];
  if (kind === 'design') {
    const boxOf = (e) => { for (let x = e; x && x.tagName !== 'SECTION' && x !== document.body; x = x.parentElement) { const c = getComputedStyle(x); if (!/rgba\(0, 0, 0, 0\)|transparent/.test(c.backgroundColor) || (parseFloat(c.borderTopWidth) > 0 && c.borderTopStyle !== 'none')) { const r = x.getBoundingClientRect(); return { h: r.height, w: r.width, radius: parseFloat(c.borderTopLeftRadius) || 0 }; } if (x.classList?.contains('fe-block')) break; } return null; };
    const label = (t) => t && t.length <= 30 && t.split(' ').length <= 4 && /[a-z]/.test(t);
    for (const e of document.querySelectorAll('.pill, .sqs-background-enabled .sqs-html-content > pre, p, span, code, pre, li, div')) {
      if (!vis(e) || e.closest('a, button, .btn, .sqs-block-button, [class*="accordion-item__title"], .bgp, .glow')) continue;
      if (!e.classList.contains('pill') && e.children.length && e.tagName !== 'PRE') continue; // the label's own element
      const t = norm(e.innerText); if (!label(t)) continue;
      const b = boxOf(e);
      if (e.classList.contains('pill') || (e.tagName === 'PRE' && e.closest('.sqs-background-enabled')) || (b && b.h <= 44 && b.w > b.h * 1.2 && b.radius >= b.h / 2 - 3)) pills.push(t);
    }
  }
  let built = [];
  if (kind === 'built') {
    // every short text of the page with its painted box (the element itself or the block's background)
    built = [...document.querySelectorAll('main .sqs-block-html .sqs-html-content > *')].filter(vis).map((e) => {
      let box = null; for (let x = e; x && !x.classList?.contains('fe-block'); x = x.parentElement) { const c = getComputedStyle(x); /* an OUTLINE pill (a ring, no fill) is painted too (15 Dec 2026: named pill variants, pill-variants.mjs) */ const ring = (/inset/.test(c.boxShadow) && !/rgba\([^)]*, 0\)\s*0px 0px 0px/.test(c.boxShadow)) || (parseFloat(c.borderTopWidth) > 0 && c.borderTopStyle !== 'none' && !/rgba\(0, 0, 0, 0\)|transparent/.test(c.borderTopColor)); if (ring || !/rgba\(0, 0, 0, 0\)|transparent/.test(c.backgroundColor)) { const r = x.getBoundingClientRect(); box = { h: Math.round(r.height), w: Math.round(r.width), radius: parseFloat(c.borderTopLeftRadius) || 0 }; break; } }
      return { text: norm(e.innerText), box };
    }).filter((x) => x.text && x.text.length < 40);
  }
  const lines = [];
  if (kind === 'built') {
    const heads = [...document.querySelectorAll('main h1, main h2, main h3, main h4')].filter(vis).map((h) => { const rg = document.createRange(); rg.selectNodeContents(h); const rs = [...rg.getClientRects()].filter((r) => r.width > 1); if (!rs.length) return null; return { text: h.innerText.trim().slice(0, 40), top: Math.min(...rs.map((r) => r.top)) + scrollY, bottom: Math.max(...rs.map((r) => r.bottom)) + scrollY, left: Math.min(...rs.map((r) => r.left)), right: Math.max(...rs.map((r) => r.right)) }; }).filter(Boolean);
    for (const hr of document.querySelectorAll('main .sqs-block-horizontalrule hr, main .sqs-block-horizontalrule .horizontalrule-block, main .sqs-block-horizontalrule')) {
      const thin = (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width > 2 && r.height > 0 && c.visibility !== 'hidden' && c.display !== 'none'; };
      if (!thin(hr)) continue; const r = Y(hr.getBoundingClientRect()); if (r.w < 20) continue;
      const own = hr.tagName === 'HR' ? hr : hr.querySelector?.('hr'); const rr = own && thin(own) ? Y(own.getBoundingClientRect()) : r; if (rr.h > 12 || rr.w < rr.h * 4) continue;
      const cy = (rr.top + rr.bottom) / 2; const h = heads.find((x) => cy >= x.top - 6 && cy <= x.bottom + 6 && (rr.right <= x.left + 4 || rr.left >= x.right - 4));
      // a heading's side line sits close to it (6 Dec 2026, helper A: a card's dash was paired with the NEXT card's title)
      if (h && Math.round(rr.right <= h.left + 4 ? h.left - rr.right : rr.left - h.right) <= SIDE_GAP_MAX) lines.push({ heading: h.text, w: Math.round(rr.w), side: rr.right <= h.left + 4 ? 'left' : 'right', gap: Math.round(rr.right <= h.left + 4 ? h.left - rr.right : rr.left - h.right) });
    }
  }
  return { hero, pills, built, lines: [...new Map(lines.map((l) => [`${l.heading}|${l.side}`, l])).values()] };
}

export const HERO_SPACE_MIN = { desktop: 96, phone: 64 }; export const HERO_SPACE_TOL = 48; export const SIDE_LINE_MAX = 140;
/** Hero space items (pure): d / b = measurePage().hero of the design / the built page at width w. */
export function heroSpaceItems(w, d, b) {
  if (!b) return [];
  const sp = (x) => Math.round(x.nextTop - x.heroBottom); const bs = sp(b); const min = w < 768 ? HERO_SPACE_MIN.phone : HERO_SPACE_MIN.desktop;
  const out = [];
  if (bs < min || (d && bs < sp(d) - HERO_SPACE_TOL)) out.push(`TOO LITTLE SPACE BELOW THE HERO at ${w}px: ${bs}px between the hero's last part and the next section's first part${d ? ` (the original design: ${sp(d)}px)` : ''}; at least ${min}px`);
  else if (d && bs > sp(d) + HERO_SPACE_TOL * 2) out.push(`TOO MUCH SPACE BELOW THE HERO at ${w}px: ${bs}px (the original design: ${sp(d)}px)`);
  return out;
}
/** Pill items (pure): the design's pill words that are not a neat pill on the built page. */
export function pillItems(w, designPills, built) {
  const out = [];
  for (const t of [...new Set(designPills)]) {
    // 8 Dec 2026: the tag inside a longer short text ("PRP BONE MARROW" in one line) is plain text too
    const hit = built.find((x) => x.text === t) ?? built.find((x) => ` ${x.text} `.includes(` ${t} `));
    if (!hit) continue; // words not on the page: the side-by-side shows it
    if (!hit.box || hit.text !== t) out.push(`PILL MISSING at ${w}px: "${t}" is plain text${hit.text !== t ? ` (inside "${hit.text}")` : ''}; the design shows a pill (Monospace in a text block with Background on = the site-wide pill part)`);
    else if (hit.box.h > 44 || hit.box.radius < hit.box.h / 2 - 3) out.push(`NOT A NEAT PILL at ${w}px: "${t}" is a ${hit.box.w}x${hit.box.h}px box with ${hit.box.radius}px corners; a pill is about 30px high and fully round (the site-wide pill part)`);
  }
  return out;
}
/** Heading side line items (pure): too long, or the two sides at uneven distances. */
export function sideLineItems(w, lines) {
  const out = []; const by = new Map();
  for (const l of lines) { if (l.w > SIDE_LINE_MAX) out.push(`SIDE LINE TOO LONG at ${w}px: ${l.w}px ${l.side} of "${l.heading}" (at most ${SIDE_LINE_MAX}px)`); by.set(l.heading, [...(by.get(l.heading) ?? []), l]); }
  for (const [h, ls] of by) { const L = ls.find((x) => x.side === 'left'); const R = ls.find((x) => x.side === 'right'); if (L && R && Math.abs(L.gap - R.gap) > 16) out.push(`SIDE LINES UNEVEN at ${w}px around "${h}": ${L.gap}px left, ${R.gap}px right`); }
  return out;
}

// every lazy photo loaded before the shot (6 Dec 2026, helper D: the program photo, icons and closing photo of Root & Rise
// were missing from the built shots, though on the live page): slow steps, then wait for each picture (4 s at most each)
async function autoScroll(p) {
  await p.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 350) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 160)); }
    await Promise.all([...document.images].map((im) => (im.complete && im.naturalWidth ? null : new Promise((r) => { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); setTimeout(r, 4000); }))));
    window.scrollTo(0, 0);
  });
  await p.waitForTimeout(900);
}

/** luminances of a PNG (base64) decoded in a helper page */
async function pngLums(helper, b64) {
  return helper.evaluate(async (data) => {
    const img = new Image(); img.src = `data:image/png;base64,${data}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data; const out = []; const step = Math.max(1, Math.floor(d.length / 4 / 6000));
    const f = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    for (let i = 0; i < d.length; i += 4 * step) out.push(0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]));
    return out;
  }, b64);
}

async function main() {
  const args = process.argv.slice(2); const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const urlPath = flag('--path'); const widths = (flag('--widths') ?? WIDTHS.join(',')).split(',').map(Number);
  const [site, clientId, page] = args;
  if (clientId && page) assertNotOwnerManaged(clientId, page); // (owner-managed pages: never re-measured by the tool)
  if (!site || !clientId || !page) { console.log('usage: node scripts/design-vs-built.mjs <siteUrl> <clientId> <page> [--path <urlPath>] [--widths 1440,1024,390]'); process.exit(2); }
  const designDir = path.join(ROOT, 'data', 'clients', clientId, 'design');
  const choice = designChoice(designDir, page); const design = choice.file;
  if (!design) { console.log(`items: 1\n- ORIGINAL DESIGN MISSING: no approved design for ${page} (${choice.why}; design/free-design-<page>[-vN].html, design/approved/ or site.json "approvedDesign")`); process.exit(1); }
  console.log(`design: ${path.relative(ROOT, design)} (the latest approved design of ${page}: ${choice.why})`);
  if (choice.newerDrawing) console.log(`note: a NEWER list drawing exists (${path.basename(choice.newerDrawing)}); if the owner approved that version, name it in site.json "approvedDesign": { "<page>": "<file>" }`);
  const out = path.join(designDir, 'side-by-side', page); fs.mkdirSync(out, { recursive: true });
  const { chromium } = require('playwright-core');
  const local = await chromium.launch({ channel: 'chrome', headless: true });
  const heights = {}; const pictures = []; const dm = {}; const domItems = []; let docItems = [];
  // THE STRICT COMPARE (owner 8 Dec 2026, item 14): every element of the approved design against the built page at 1440
  // and 390 (scripts/design-grid-match.mjs, tolerance text 2px, gaps 8px; a phone = 390 x 844): any fault kind is an item
  const GM = await import('./design-grid-match.mjs'); const strictW = STRICT_WIDTHS.filter((w) => widths.includes(w)); const sd = {}; const sb = {};
  try {
    for (const w of widths) {
      const p = await local.newPage({ viewport: { width: w, height: 900 } });
      await p.goto(pathToFileURL(design).href, { waitUntil: 'networkidle', timeout: 90000 }); await autoScroll(p);
      heights[w] = { design: await p.evaluate(() => document.documentElement.scrollHeight) };
      dm[w] = await p.evaluate(measurePage, 'design');
      await p.screenshot({ path: path.join(out, `design-${w}.jpg`), fullPage: true, type: 'jpeg', quality: 72 }); await p.close();
    }
    if (strictW.length) { const p = await local.newPage(); Object.assign(sd, await GM.measureFile(p, design, { widths: strictW })); await p.close(); }
    const { openSiteTab } = await import('../squarespace/upload-image-data.mjs');
    const { tab, close } = await openSiteTab(site);
    let rows = [];
    try {
      const url = `${new URL(site).origin}/${urlPath ?? page}?noredirect&nocache=${Date.now()}`;
      // THE LOOK RULES of the page data and its CSS (squarespace/look-rules.mjs): shadows, blur, borders, accordions
      try {
        const { pageDoc } = await import('../squarespace/page-data-blocks.mjs'); const { pageIds, cssRules, onPage } = await import('../squarespace/code-rules.mjs'); const { cssParts } = await import('../squarespace/css-parts.mjs');
        const LR = await import('../squarespace/look-rules.mjs');
        await tab.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
        const j = await tab.evaluate(async (u) => { const r = await fetch(u, { credentials: 'include', cache: 'no-store' }); return r.ok ? r.json() : null; }, `/${urlPath ?? page}?format=json`);
        const d = j?.collection?.id ? await pacedEval(tab, pageDoc, { id: j.collection.id }) : null;
        if (d?.status === 200) {
          const doc = JSON.parse(d.text); docItems.push(...LR.docLookItems(doc), ...LR.accordionItems(doc));
          const css = await tab.evaluate(async () => { const r = await fetch('/api/context/website', { credentials: 'include', cache: 'no-store' }); return r.ok ? (await r.json())?.templateInstallation?.customCss ?? '' : ''; });
          const ids = pageIds(doc, j.collection.id);
          for (const part of cssParts(css)) if (cssRules(part.text).some((r) => r.selectors.some((x) => onPage(x, ids)))) docItems.push(...LR.cssShadowItems(part.heading, part.text));
        } else docItems.push('LOOK RULES NOT READ: the page document could not be read (run again)');
      } catch (e) { docItems.push(`LOOK RULES NOT READ: ${e.message.slice(0, 120)}`); }
      for (const w of widths) {
        await tab.setViewportSize({ width: w, height: w < 768 ? 844 : 900 }); // a phone = 390 x 844, as the strict compare measures the design
        // a browser ERROR page (the internet dropped, 7 Dec 2026: the compare reported "-59% length" against Chrome's
        // offline page): one more try, then the run stops; nothing is judged on an error page
        for (let k = 0; ; k++) {
          await tab.goto(url, { waitUntil: 'networkidle', timeout: 120000 }).catch(() => tab.waitForTimeout(3000));
          const bad = tab.url().startsWith('chrome-error://') || await tab.evaluate(() => /\bERR_[A-Z_]{4,}\b/.test(document.body?.innerText ?? '') && !document.querySelector('[data-section-id]')).catch(() => true);
          if (!bad) break;
          if (k >= 1) throw new Error(`the built page did not load at ${w}px (a browser error page): check the internet and run again`);
          await tab.waitForTimeout(15000);
        }
        await autoScroll(tab);
        heights[w].built = await tab.evaluate(() => document.documentElement.scrollHeight);
        if (strictW.includes(w)) { await tab.evaluate(() => document.fonts.ready); const why = await tab.evaluate(GM.stylesProblem); if (why) throw new Error(GM.stylesError(`the built page ${page}`, w, why)); sb[w] = await tab.evaluate(GM.measureElements); }
        { const bm = await tab.evaluate(measurePage, 'built'); domItems.push(...heroSpaceItems(w, dm[w]?.hero, bm.hero), ...pillItems(w, dm[w]?.pills ?? [], bm.built), ...(w >= 1000 ? sideLineItems(w, bm.lines) : [])); }
        // the BUILT page is pictured screen by screen at the normal window size (root cause 9 Dec 2026: a fullPage shot
        // lays the page out at its full height, Squarespace's Scale-text script refits after that resize, and the 01/02/03
        // and 'Let's connect' showed tiny in the compare pictures; quick.mjs's stitched pictures were right)
        fs.writeFileSync(path.join(out, `built-${w}.jpg`), await stitchFrame(tab, tab, { quality: 72 }));
        if (w !== Math.max(...widths)) continue;
        // HOVER at the widest width: before / after crops, measured
        const helper = await local.newPage();
        const n = await tab.locator(HOVER_SEL).count();
        const crops = [];
        for (let i = 0; i < Math.min(n, 60); i++) {
          const el = tab.locator(HOVER_SEL).nth(i);
          if (!(await el.isVisible().catch(() => false))) continue;
          await el.scrollIntoViewIfNeeded().catch(() => {}); await tab.mouse.move(2, 2); await tab.waitForTimeout(450);
          const box = await el.boundingBox(); if (!box || box.width < 8 || box.height < 8) continue;
          const clip = { x: Math.max(0, box.x - 6), y: Math.max(0, box.y - 6), width: box.width + 12, height: box.height + 12 };
          const before = await tab.screenshot({ clip, type: 'png' });
          await el.hover({ force: true }).catch(() => {}); await tab.waitForTimeout(650);
          const box2 = await el.boundingBox() ?? box;
          const after = await tab.screenshot({ clip: { ...clip, x: Math.max(0, box2.x - 6), y: Math.max(0, box2.y - 6) }, type: 'png' });
          // measured INSIDE the element only (its own box, 1px in): a crop with the page around it hides a solid box
          const inner = (b) => ({ x: b.x + 1, y: b.y + 1, width: Math.max(2, b.width - 2), height: Math.max(2, b.height - 2) });
          await tab.mouse.move(2, 2); await tab.waitForTimeout(450);
          const lb = await pngLums(helper, (await tab.screenshot({ clip: inner(box), type: 'png' })).toString('base64'));
          await el.hover({ force: true }).catch(() => {}); await tab.waitForTimeout(650);
          const la = await pngLums(helper, (await tab.screenshot({ clip: inner(await el.boundingBox() ?? box2), type: 'png' })).toString('base64'));
          const kind = await el.evaluate((e) => (e.matches('.sqs-button-element--primary') ? 'primary button' : e.matches('.sqs-button-element--secondary') ? 'secondary button' : e.matches('.sqs-button-element--tertiary') ? 'tertiary button (text link)' : e.matches('.list-item-content__button') ? 'list button' : e.closest('.sqs-block-image') ? 'image link' : 'text link'));
          const text = (await el.innerText().catch(() => '')).replace(/\s+/g, ' ').trim() || '(no words)';
          const changed = !before.equals(after);
          rows.push({ kind, text, before: cropContrast(lb), after: cropContrast(la), changed });
          crops.push({ kind, text, b: before.toString('base64'), a: after.toString('base64') });
        }
        await tab.mouse.move(2, 2);
        // the hover sheet (before | after for each), for the eye
        const sheet = `<body style="margin:0;padding:12px;background:#e9e6e0;font:600 12px system-ui">${crops.map((c, i) => `<div style="display:flex;gap:16px;align-items:center;margin:0 0 10px"><div style="width:240px">${i + 1}. ${c.kind}<br><span style="font-weight:400">${c.text.slice(0, 50).replace(/</g, '&lt;')}</span><br>contrast ${rows[i].before.toFixed(1)} → ${rows[i].after.toFixed(1)}</div><img src="data:image/png;base64,${c.b}"><span>→ hover →</span><img src="data:image/png;base64,${c.a}"></div>`).join('')}</body>`;
        await helper.setContent(sheet); await helper.setViewportSize({ width: 1200, height: 800 });
        await helper.screenshot({ path: path.join(out, 'hover-sheet.jpg'), fullPage: true, type: 'jpeg', quality: 80 }); await helper.close();
        pictures.push(path.join(out, 'hover-sheet.jpg'));
      }
    } finally { await close(); }
    // side by side, one scale
    for (const w of widths) {
      const show = w >= 1000 ? 700 : 390;
      const f = path.join(out, `original-vs-built-${w}.jpg`);
      const html = `<body style="margin:0;background:#d8d4cc;font:600 15px system-ui"><div style="display:flex;gap:16px;padding:10px;align-items:flex-start"><figure style="margin:0;width:${show}px"><figcaption>ORIGINAL DESIGN ${w}px (${path.basename(design)})</figcaption><img src="${pathToFileURL(path.join(out, `design-${w}.jpg`)).href}" style="width:100%;display:block"></figure><figure style="margin:0;width:${show}px"><figcaption>BUILT ${w}px (${urlPath ?? page})</figcaption><img src="${pathToFileURL(path.join(out, `built-${w}.jpg`)).href}" style="width:100%;display:block"></figure></div></body>`;
      const tmp = `${f}.html`; fs.writeFileSync(tmp, html);
      const p = await local.newPage({ viewport: { width: show * 2 + 40, height: 900 } });
      await p.goto(pathToFileURL(tmp).href, { waitUntil: 'load' }); await p.waitForTimeout(300);
      await p.screenshot({ path: f, fullPage: true, type: 'jpeg', quality: 72 }); await p.close(); fs.rmSync(tmp);
      pictures.unshift(f);
    }
    const hv = hoverItems(rows); const limits = [];
    const items = [...lengthItems(heights), ...strictItems(sd, sb, strictW, GM.compareMeasures, limits, { buttons: GM.buttonMapOf((await import('./site-kit.mjs')).kitButtonsIn(designDir)), replaced: replacingCode(allowedScriptsOf(clientId), page) }), ...hv.items, ...[...new Set(domItems)], ...[...new Set(docItems)]];
    const record = { at: new Date().toISOString(), site, page, path: urlPath ?? page, design: path.relative(ROOT, design), widths, heights, hover: rows, notes: hv.notes, items, limits, pictures: pictures.map((p) => path.relative(ROOT, p)) };
    fs.writeFileSync(path.join(out, 'record.json'), `${JSON.stringify(record, null, 1)}\n`);
    console.log(`original design: ${path.relative(ROOT, design)}`);
    for (const p of record.pictures) console.log(`picture: ${p}`);
    for (const n of hv.notes) console.log(`note: ${n}`);
    for (const n of limits) console.log(`native limit (not a fault): ${n}`);
    console.log(`hovered: ${rows.length} button(s) / link(s)`);
    console.log(`items: ${items.length}`); for (const it of items) console.log(`- ${it}`);
    process.exitCode = items.length ? 1 : 0;
  } finally { await local.close(); }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e.message); process.exit(2); });
