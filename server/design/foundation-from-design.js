// FOUNDATION FROM THE DESIGN (2026-11-24): the site's foundation values (data/clients/<id>/foundation.json)
// are READ from the approved free design, never typed by hand:
//   palette (5 slots), heading / paragraph / Monospace fonts and sizes, button shapes, the content box
//   (page width + side margin) and the colour themes the design's sections use.
// The design is drawn at 1440 wide; every text's computed font is measured, then grouped.
//   node server/design/foundation-from-design.js <clientId> [--write] [--pages home,about]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { readJson } from '../util.js';
import { jobDir } from '../store.js';

const VW = 1440;

async function measure(html) {
  // Shared browser (SQSP_SHARED_CDP): never launch another Chrome while builds run; measure in ONE own tab of the
  // shared one (routes on the tab only, closed and disconnected afterwards).
  const shared = process.env.SQSP_SHARED_CDP;
  const browser = shared ? await chromium.connectOverCDP(shared, { timeout: 120000 }) : await chromium.launch({ channel: 'chrome', headless: true });
  let page;
  try {
    const route = (r) => (r.request().url().endsWith('/page.html') ? r.fulfill({ body: html, contentType: 'text/html; charset=utf-8' }) : r.fulfill({ status: 404, body: '' }));
    if (shared) { page = await browser.contexts()[0].newPage(); await page.setViewportSize({ width: VW, height: 900 }); await page.route('http://design.local/**', route); } else {
      const ctx = await browser.newContext({ viewport: { width: VW, height: 900 }, deviceScaleFactor: 1 });
      await ctx.route('http://design.local/**', route);
      page = await ctx.newPage();
    }
    await page.goto('http://design.local/page.html', { waitUntil: 'load', timeout: 60000 }).catch(() => {});
    await page.evaluate(() => document.fonts?.ready);
    await page.waitForTimeout(1200);
    return await page.evaluate(() => {
      const fam = (s) => s.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      const own = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
      const texts = [];
      for (const el of document.querySelectorAll('body *')) {
        if (!own(el) || el.closest('a.btn, .btn, button, nav, header, footer, svg')) continue;
        const s = getComputedStyle(el); const r = el.getBoundingClientRect();
        if (s.display === 'none' || s.visibility === 'hidden' || r.width < 2 || s.color === 'rgba(0, 0, 0, 0)' || parseFloat(s.webkitTextStrokeWidth) > 0) continue;
        texts.push({ page: location.pathname, family: fam(s), px: +parseFloat(s.fontSize).toFixed(1), weight: s.fontWeight, upper: s.textTransform === 'uppercase', ls: +(parseFloat(s.letterSpacing) / parseFloat(s.fontSize) || 0).toFixed(3), lh: +(parseFloat(s.lineHeight) / parseFloat(s.fontSize) || 1.2).toFixed(2), chars: el.innerText.trim().length, tag: el.tagName, level: (() => { const c = (el.closest('h1,h2,h3,h4,.h1,.h2,.h3,.h4') ?? el); const m = (c.className && String(c.className).match(/(?:^|s)h([1-4])(?:s|$)/)) || c.tagName.match(/^H([1-4])$/); return m ? Number(m[1]) : 0; })() });
      }
      // A design without <main> (sections straight in <body>): its sections are the page content.
      const M = document.querySelector('main') ? 'main' : 'body > section';
      const btns = [...document.querySelectorAll(`${M} a.btn, ${M} .btn, ${M} button`)].map((b) => { const s = getComputedStyle(b); const r = b.getBoundingClientRect(); return { cls: b.className, radius: parseFloat(s.borderTopLeftRadius), h: r.height, bg: s.backgroundColor, border: parseFloat(s.borderTopWidth), borderColor: s.borderTopColor, color: s.color, family: fam(s), px: parseFloat(s.fontSize), weight: s.fontWeight, upper: s.textTransform === 'uppercase', ls: +(parseFloat(s.letterSpacing) / parseFloat(s.fontSize) || 0).toFixed(3), pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(parseFloat) }; });
      const links = [...document.querySelectorAll(`${M} a`)].filter((a) => !a.classList.contains('btn') && /(→|›)/.test(a.innerText) || getComputedStyle(a).borderBottomStyle !== 'none' && parseFloat(getComputedStyle(a).borderBottomWidth) >= 1).length;
      const root = getComputedStyle(document.documentElement);
      const vars = {};
      for (const sh of document.styleSheets) { let rules; try { rules = sh.cssRules; } catch { continue; } for (const ru of rules) if (ru.selectorText === ':root') for (const p of ru.style) if (p.startsWith('--')) vars[p] = root.getPropertyValue(p).trim(); }
      const sections = [...document.querySelectorAll('main > section, body > section')].map((s) => getComputedStyle(s).backgroundColor);
      // The content box: the widest centred element that is not full width.
      let box = null;
      for (const el of document.querySelectorAll(`${M} *`)) { const r = el.getBoundingClientRect(); if (r.width < innerWidth - 20 && r.width > innerWidth * 0.6 && Math.abs(r.left - (innerWidth - r.right)) < 3) { const pl = parseFloat(getComputedStyle(el).paddingLeft); const inner = { left: r.left + pl, width: r.width - 2 * pl }; if (!box || inner.width > box.width) box = inner; } }
      // A full-width wrapper whose PADDING makes the container (.wrap{max-width:calc(max + pad*2); padding:0 pad}):
      // the container is its max-width minus the padding, measured as the design means it at VW wide (a window
      // scrollbar would otherwise make it 15px narrower than designed).
      if (!box) for (const el of document.querySelectorAll(`${M} *`)) {
        const s = getComputedStyle(el); const r = el.getBoundingClientRect(); const pl = parseFloat(s.paddingLeft); const pr = parseFloat(s.paddingRight);
        if (r.width < document.documentElement.clientWidth - 2 || pl < 16 || Math.abs(pl - pr) > 1) continue;
        const max = parseFloat(s.maxWidth); const full = Number.isFinite(max) ? Math.min(max, 1440) : 1440;
        const inner = { left: (1440 - full) / 2 + pl, width: full - pl - pr };
        if (inner.width < 1440 * 0.6 || inner.width > 1440 - 20) continue;
        if (!box || inner.width > box.width) box = inner;
      }
      return { texts, btns, links, vars, sections, box, bodyBg: getComputedStyle(document.body).backgroundColor };
    });
  } finally { if (shared) await page?.close().catch(() => {}); await browser.close().catch(() => {}); }
}

const hexOf = (c) => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return /^#[0-9a-f]{6}$/i.test(c) ? c.toUpperCase() : null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); if (a < 0.98) return null; return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`; };
const lum = (h) => { const n = parseInt(h.slice(1), 16); const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => v / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const sat = (h) => { const n = parseInt(h.slice(1), 16); const c = [n >> 16, (n >> 8) & 255, n & 255]; return (Math.max(...c) - Math.min(...c)) / 255; };

/**
 * The 5 palette slots (white, lightAccent, accent, darkAccent, black) from the design's :root colours.
 * 2 Dec 2026 (TEST SITE Quillmoor): a section background must be a PALETTE colour, because a native section theme
 * can only show palette colours. Before, only neutrals (saturation < 0.25) could be slots, so the design's deep pine
 * section colour (#1F3A2E, saturation 0.3) was left out and the dark sections could not be pine. Now each design
 * section colour that is not a slot yet replaces a non-section slot: a dark one darkAccent (else black), a light one
 * lightAccent (else white); the two light slots stay lightest first.
 */
export function paletteFrom(cols, sections = []) {
  const accent = [...cols].sort((a, b) => sat(b) - sat(a))[0];
  const neutral = cols.filter((c) => c !== accent && sat(c) < 0.25).sort((a, b) => lum(b) - lum(a));
  const palette = [neutral[0], neutral[1] ?? neutral[0], accent, neutral[neutral.length - 2] ?? neutral[neutral.length - 1], neutral[neutral.length - 1]];
  const isSec = (c) => sections.includes(c);
  for (const c of sections) {
    if (palette.includes(c)) continue;
    const order = lum(c) < 0.35 ? [3, 4] : [1, 0];
    const slot = order.find((i) => !isSec(palette[i]));
    if (slot != null) palette[slot] = c;
  }
  if (palette[0] && palette[1] && lum(palette[0]) < lum(palette[1])) [palette[0], palette[1]] = [palette[1], palette[0]];
  return palette;
}

/** Groups sizes (weighted by how much text uses them) into at most n levels, largest first. */
function levels(list, n) {
  const sizes = new Map();
  for (const t of list) sizes.set(t.px, (sizes.get(t.px) ?? 0) + Math.min(t.chars, 400));
  let groups = [...sizes.entries()].sort((a, b) => b[0] - a[0]).map(([px, w]) => ({ px, w }));
  while (groups.length > n) {
    // Merge the two neighbouring sizes that are closest (relative), keeping the size with more text.
    let k = 0; let best = Infinity;
    for (let i = 0; i < groups.length - 1; i++) { const d = groups[i].px / groups[i + 1].px; if (d < best) { best = d; k = i; } }
    const [a, b] = [groups[k], groups[k + 1]];
    groups.splice(k, 2, { px: a.w >= b.w ? a.px : b.px, w: a.w + b.w });
  }
  return groups.map((g) => g.px);
}

/**
 * The heading weight (key "weight") or letter spacing (key "ls", em; was always 0): the value most REAL headings (h1-h4 / .h1-.h4) use. Before (1 Dec 2026, Cobalt) every text of
 * the heading family at 18px+ counted, so a design with ONE font for headings and text (Poppins) got the weight of its
 * 18.5px lead paragraphs (400) instead of its headings (600).
 */
export function headingWeight(heads, key = 'weight') {
  const real = heads.filter((t) => t.level > 0);
  const list = real.length ? real : heads;
  const c = new Map(); for (const t of list) c.set(t[key], (c.get(t[key]) ?? 0) + t.chars);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Does a design page reveal its parts on scroll (IntersectionObserver, reveal / fade-up / slide-in classes)? */
export function designHasReveal(file) {
  let html = '';
  try { html = fs.readFileSync(file, 'utf8'); } catch { return false; }
  return /IntersectionObserver|class="[^"]*\b(reveal|fade-up|fade-in|slide-up|slide-in|aos-|animate-on-scroll)\b|data-aos=/i.test(html);
}

export async function foundationFromDesign(clientId, { pages = ['home'], write = false, log = console.log } = {}) {
  const dir = jobDir(clientId);
  const all = { texts: [], btns: [], links: 0, vars: {}, sections: [], box: null };
  for (const p of pages) {
    const file = path.join(dir, 'design', `free-design-${p}.html`);
    if (!fs.existsSync(file)) continue;
    const m = await measure(fs.readFileSync(file, 'utf8'));
    all.texts.push(...m.texts.map((t) => ({ ...t, page: p }))); all.btns.push(...m.btns); all.links += m.links; Object.assign(all.vars, m.vars); all.sections.push(...m.sections);
    if (!all.box || (m.box && m.box.width > all.box.width)) all.box = m.box;
  }
  // Fonts: the heading family is the family of the largest texts; the body family the most used one.
  const byFam = new Map(); for (const t of all.texts) byFam.set(t.family, (byFam.get(t.family) ?? 0) + t.chars);
  const biggest = [...all.texts].sort((a, b) => b.px - a.px)[0];
  const headFam = biggest.family;
  const bodyFam = [...byFam.entries()].filter(([f]) => f !== headFam).sort((a, b) => b[1] - a[1])[0]?.[0] ?? headFam;
  const heads = all.texts.filter((t) => t.family === headFam && t.px >= 18);
  const mono = all.texts.filter((t) => t.family !== headFam && t.upper && t.px <= 13.5);
  const paras = all.texts.filter((t) => t.family === bodyFam && !(t.upper && t.px <= 13.5));
  // Sizes by how much text USES them (a one-off giant display word is Scale text, not H1).
  const weight = (list) => { const m = new Map(); for (const t of list) m.set(Math.round(t.px), (m.get(Math.round(t.px)) ?? 0) + Math.min(t.chars, 200)); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
  const near = (a, b) => Math.max(a, b) / Math.min(a, b) < 1.12; // sizes within 12% are one style
  const pickN = (ranked, n) => { const out = []; for (const [px] of ranked) { if (out.some((q) => near(q, px))) continue; out.push(px); if (out.length === n) break; } return out.sort((a, b) => b - a); };
  // The design's OWN heading levels (.h1 / h1 ... .h4): for each level the size most of its headings use.
  const byLevel = (n) => weight(heads.filter((t) => t.level === n))[0]?.[0];
  const own = [1, 2, 3, 4].map(byLevel);
  const fill = pickN(weight(heads), 4);
  // A heading level used at TWO sizes, each on 2+ pages, is a decision for the owner (one native style each).
  const conflicts = [];
  for (const n of [1, 2, 3, 4]) {
    const per = new Map(); for (const t of heads.filter((x) => x.level === n)) { const k = Math.round(t.px); per.set(k, new Set([...(per.get(k) ?? []), t.page])); }
    const big = [...per.entries()].filter(([, pgs]) => pgs.size >= 1).sort((a, b) => b[1].size - a[1].size);
    if (big.length > 1 && !near(big[0][0], big[1][0])) conflicts.push(`Heading ${n} is used at ${big.slice(0, 3).map(([px, pgs]) => `${px}px (${[...pgs].join(', ')})`).join(' and ')}`);
  }
  const hl = own.map((v, k) => v ?? fill.find((px) => !own.includes(px) && (k === 0 || px < (own[k - 1] ?? Infinity))) ?? Math.round((own[k - 1] ?? 64) * 0.8));
  const pw = weight(paras);
  const p2 = pw[0][0];
  const p1 = pw.find(([px]) => px > p2 * 1.15)?.[0] ?? Math.round(p2 * 1.4);
  const p3 = pw.find(([px]) => px < p2 * 0.92)?.[0] ?? Math.round(p2 * 0.85);
  const pl = [p1, p2, p3];
  const common = (list, k) => { const c = new Map(); for (const t of list) c.set(t[k], (c.get(t[k]) ?? 0) + t.chars); return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]; };
  const lhAt = (list, px) => common(list.filter((t) => Math.round(t.px) === Math.round(px)), "lh") ?? 1.2; // sizes are rounded levels, measured px are not
  // Palette: the design's own colours (:root), 5 slots: lightest, light, accent, dark, darkest; every SECTION
  // background of the design is one of them (paletteFrom).
  const cols = [...new Set(Object.values(all.vars).map(hexOf).filter(Boolean))];
  const palette = paletteFrom(cols, [...new Set(all.sections.map(hexOf).filter(Boolean))]);
  // Buttons: solid (filled) and outline types from the design's buttons; underline when it has text links with arrows.
  const solid = all.btns.find((b) => hexOf(b.bg)); const outline = all.btns.find((b) => !hexOf(b.bg) && b.border >= 1);
  // Squarespace's own value for the panel's "Rounded Rectangle" is 'Rounded' (29 Nov 2026: 'Rounded Rectangle' was
  // refused with HTTP 400; 'Rounded' saved with a 6.4px corner).
  const shape = (b) => (!b ? 'Pill' : b.radius >= b.h / 2 - 1 ? 'Pill' : b.radius > 2 ? 'Rounded' : 'Square');
  const em = (px, base) => `${+(px / base).toFixed(2)}em`;
  // A button whose height comes from min-height (padding 0 top/bottom) gets the vertical padding that gives the
  // same height around a 1.2 line (else Site Styles draws a 16px-tall button).
  const vpad = (b, k) => Math.max(b.pad[k], (b.h - b.px * 1.2) / 2 - (b.border || 0));
  const pad = (b) => (b ? { Top: em(vpad(b, 0), b.px), Right: em(b.pad[1], b.px), Bottom: em(vpad(b, 2), b.px), Left: em(b.pad[3], b.px) } : { Top: '1em', Right: '2em', Bottom: '1em', Left: '2em' });
  const btnFont = solid ?? outline;
  const spec = {
    note: `Read from the approved design (${pages.join(', ')}) at ${VW} wide by foundation-from-design.js; sizes are rendered px at ${VW}.`,
    palette,
    spacing: all.box ? { 'Page Width (Max)': `${Math.round(all.box.width)}px`, 'Site Margin': `${+(all.box.left / VW * 100).toFixed(3)}vw`, _content: { left: Math.round(all.box.left), width: Math.round(all.box.width) } } : undefined,
    fonts: {
      headings: { font: headFam, weight: String(headingWeight(heads) ?? '700'), transform: common(heads, 'upper') ? 'Uppercase' : 'None', lineHeight: `${lhAt(heads, hl[0])}em`, letterSpacing: `${headingWeight(heads, 'ls') ?? 0}em`, px: { 'Heading 1': hl[0], 'Heading 2': hl[1], 'Heading 3': hl[2], 'Heading 4': hl[3] }, lineHeights: { h1: lhAt(heads, hl[0]), h2: lhAt(heads, hl[1]), h3: lhAt(heads, hl[2]), h4: lhAt(heads, hl[3]) } },
      paragraphs: { font: bodyFam, lineHeight: `${lhAt(paras, pl[1])}em`, letterSpacing: '0em', px: { 'Paragraph 1': pl[0], 'Paragraph 2': pl[1], 'Paragraph 3': pl[2] }, lineHeights: { p1: lhAt(paras, pl[0]), p2: lhAt(paras, pl[1]), p3: lhAt(paras, pl[2]) } },
      monospace: mono.length ? { font: common(mono, 'family'), lineHeight: '1.2em', letterSpacing: `${common(mono, 'ls')}em`, px: { Miscellaneous: common(mono, 'px') }, weight: String(common(mono, 'weight')) } : undefined,
      buttons: btnFont ? { font: btnFont.family, weight: String(btnFont.weight), transform: btnFont.upper ? 'Uppercase' : 'None', letterSpacing: `${btnFont.ls}em`, size: `${+(btnFont.px / 16).toFixed(3)}rem` } : undefined,
    },
    buttons: {
      Primary: { shape: shape(solid), fill: 'Fill', outline: '0px', padding: pad(solid) },
      Secondary: { shape: shape(outline ?? solid), fill: outline ? 'No fill' : 'Fill', outline: outline ? `${outline.border}px` : '0px', padding: pad(outline ?? solid) },
      Tertiary: { shape: all.links ? 'Underline' : shape(solid), fill: 'No fill', outline: '0px', padding: { Top: '0.3em', Right: '0em', Bottom: '0.3em', Left: '0em' } },
    },
    // Site animations like the design (1 Dec 2026): no scroll-reveal in any design page = animations off.
    animations: pages.some((p) => designHasReveal(path.join(dir, 'design', `free-design-${p}.html`))) ? undefined : 'none',
    decide: conflicts,
    designSections: [...new Set(all.sections.map(hexOf).filter(Boolean))],
  };
  log(JSON.stringify(spec, null, 1));
  if (write) {
    const f = path.join(dir, 'foundation.json');
    const old = readJson(f);
    if (old) fs.copyFileSync(f, f.replace('.json', `-before-auto-${Date.now()}.json`));
    // Themes are kept from an existing file (they need the section-to-theme mapping, decided per site).
    fs.writeFileSync(f, JSON.stringify({ ...spec, themes: old?.themes }, null, 2));
    log(`written ${f}`);
  }
  return spec;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'foundation-from-design.js') {
  const [clientId] = process.argv.slice(2);
  const i = process.argv.indexOf('--pages');
  const pages = i > 0 ? process.argv[i + 1].split(',') : ['home'];
  if (!clientId) { console.log('Usage: node server/design/foundation-from-design.js <clientId> [--pages home,about] [--write]'); process.exit(1); }
  foundationFromDesign(clientId, { pages, write: process.argv.includes('--write') }).catch((e) => { console.log(`stopped: ${e.message.split('\n')[0]}`); process.exitCode = 1; });
}
