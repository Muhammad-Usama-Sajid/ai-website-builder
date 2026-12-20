// FREE DESIGN -> SQUARESPACE PLAN (owner, 2026-11-23: "design free first, then convert").
// Claude first designs a page freely as one HTML file (data/clients/<id>/design/free-design-<page>.html);
// once the owner approves it, this converter rebuilds it as a design PLAN of Squarespace's own blocks
// (text, image, button, shape, line; NO code blocks since 3 Dec 2026, TOOL-FIX-PLAN phase 3: dropCodeBlocks takes out
// any code block an answer holds), so squarespace/build-design.js can build it.
//
//   convertFreePage(job, page, { log, rounds })  -> { plan, budget, checks, files }
//   node server/design/from-free.js <clientId> <page> [--rounds N]
//
// How it works:
//   1. MEASURE: the free page is drawn in headless Chrome at 1440 wide and every heading, paragraph,
//      photo, button, panel and rule is measured and translated into Fluid Engine grid lines (the same
//      grid the mockup and the build use). That table, the HTML and the approved screenshots go to Claude.
//   2. CONVERT: one Claude (opus) call writes the plan for that page (plus site styles, header button and
//      footer) in the plan schema, with the words copied exactly from the HTML.
//   3. FINISH: the design step's own pipeline: checks -> autoFix -> mockup -> fitPlan (real heights) ->
//      mockup again; plus two checks of its own: the code budget and "every word is in the free design".
//   4. LOOK AND FIX (1-2 rounds): Claude sees the APPROVED free design next to its own mockup, with the
//      check results, and returns the corrected plan.
//   5. WRITE: design.json (the old grid plan backed up once to design-old-grid-backup.json), site.css,
//      convert-<page>-desktop/phone.jpg, compare-<page>.jpg (free | converted) and convert-<page>.html.
import fs from 'node:fs';
import path from 'node:path';
import { claudeJson } from '../providers/claude.js';
import { getJob, jobDir, loadJobs, readArtifact } from '../store.js';
import { autoFix, checkPlan } from './checks.js';
import { clientFacts, clientPhotos, designPrompt, footerLines, photoFileFor } from './compose.js';
import { planSchema } from './plan-schema.js';
import { DESKTOP, GAP, PHONE, containerWidth, rowPitch, spanWidth } from './grid.js';
import { readLogos } from './logos.js';
import { mockupSegments, renderMockup, screenshotMockup } from './mockup.js';
import { fitPlan } from './fit.js';
import { saveSharedButtonCss } from './treatments.js';

const MODEL = 'opus';
const BUDGET_SHARE = 0.25; // the owner: coded parts up to 20-25% of a page
const SMALL = new Set(['eyebrow', 'icon']); // small components do not count (checks.js does the same)
const IMAGE_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' };
const FREE_HOST = 'http://free.local/';

const placed = (b) => Array.isArray(b?.col) && Array.isArray(b?.row);
const isRaw = (b) => b?.type === 'code' && (!b.component || b.component === 'html');
const meets = (a, b) => a.col[0] < b.col[1] && b.col[0] < a.col[1] && a.row[0] < b.row[1] && b.row[0] < a.row[1];

/** The page name ("home", "about") -> its slug and navigation title. */
export const pageSlug = (page) => (page === 'home' ? '/' : `/${page}`);
export const pageTitle = (page) => (page === 'home' ? 'Home' : String(page).split('-').map((w) => (w.length > 1 ? w[0].toUpperCase() + w.slice(1) : w.toUpperCase())).join(' '));

// ---------------------------------------------------------------- plain checks (no model, no browser)

/**
 * The owner's code budget for one page: at most a quarter of its sections (rounded down, at least 1)
 * may carry a hand-coded part, and code blocks may cover at most 25% of the page's grid area.
 */
export function codeBudget(page) {
  const sections = page?.sections ?? [];
  const allowed = Math.max(1, Math.floor(sections.length * 0.25));
  let total = 0;
  let code = 0;
  const raw = [];
  sections.forEach((sec, si) => {
    const blocks = (sec.blocks ?? []).filter(placed);
    if (!blocks.length) return;
    const first = Math.min(...blocks.map((b) => b.row[0]));
    const last = Math.max(...blocks.map((b) => b.row[1]));
    const rows = last - 1 + (first - 1); // the same empty rows below the content as above (mockup, build)
    total += 26 * rows;
    const coded = blocks.filter((b) => b.type === 'code' && !SMALL.has(b.component));
    for (const b of coded) code += Math.max(0, Math.min(27, b.col[1]) - Math.max(1, b.col[0])) * Math.max(0, b.row[1] - b.row[0]);
    if (blocks.some(isRaw)) raw.push(si + 1);
  });
  const share = total ? code / total : 0;
  const ok = raw.length <= allowed && share <= BUDGET_SHARE;
  return { sections: sections.length, allowed, codedSections: raw, share: Math.round(share * 1000) / 1000, ok };
}

export const budgetText = (b) => `${b.codedSections.length} of ${b.sections} sections carry a coded part (allowed ${b.allowed}${b.codedSections.length ? `; sections ${b.codedSections.join(', ')}` : ''}); code blocks cover ${(b.share * 100).toFixed(1)}% of the page's grid area (allowed ${BUDGET_SHARE * 100}%)${b.ok ? '' : ': OVER BUDGET'}`;

/**
 * PHASE 3 (3 Dec 2026, TOOL-FIX-PLAN "remove the converter paths that create code by design"): the plan gets NO code
 * block by design. Every code block an answer still holds (a scrim, a gradient band, an image card's words, an eyebrow
 * or icon component) is taken out here, in place; the native way is in the prompt (rules 2 and 7). A part native cannot
 * draw is added later only when it is on the owner's list (design/allowed-code.json), by a quick.mjs job. The old
 * trimToBudget / markScrims are in archive/phase3-2026-12-03/from-free-code-paths.js.
 */
export function dropCodeBlocks(plan) {
  const changes = [];
  const pages = plan?.pages ?? [];
  const sections = [...pages.flatMap((p) => (p.sections ?? []).map((s, si) => [p.slug, si, s])), ...(plan?.footer ? [['footer', 0, plan.footer]] : [])];
  for (const [slug, si, sec] of sections) {
    const code = (sec.blocks ?? []).filter((b) => b?.type === 'code');
    if (!code.length) continue;
    sec.blocks = sec.blocks.filter((b) => b?.type !== 'code');
    changes.push(`${slug} section ${si + 1}: ${code.length} code block(s) taken out (no code by design: ${code.map((b) => b.component && b.component !== 'html' ? `${b.component} component` : 'raw html').join(', ')})`);
  }
  return changes;
}

/**
 * 30 Nov 2026 (Lumo's New Menu): a converter slip fixed after every conversion, whatever the answer says
 *  - "gap strip" shapes (rule 7d): a shape one column wide and 3+ rows tall standing right beside a card shape showed
 *    as white bars at 1440 and as stray bars on phones: removed.
 */
export function fixPlanPatterns(plan) {
  const changes = [];
  for (const pg of plan.pages ?? []) (pg.sections ?? []).forEach((sec, si) => {
    const blocks = sec.blocks ?? [];
    const cards = blocks.filter((b) => b.type === 'shape' && b.col && b.row && b.col[1] - b.col[0] >= 4 && b.col[1] - b.col[0] < 20);
    const strips = blocks.filter((b) => b.type === 'shape' && b.col && b.row && b.col[1] - b.col[0] <= 1 && b.row[1] - b.row[0] >= 3
      && cards.some((c) => (c.col[0] === b.col[1] || c.col[1] === b.col[0] || (b.col[0] >= c.col[0] && b.col[1] <= c.col[1]))
        && Math.min(c.row[1], b.row[1]) - Math.max(c.row[0], b.row[0]) >= 0.5 * (b.row[1] - b.row[0])));
    if (strips.length) { sec.blocks = blocks.filter((b) => !strips.includes(b)); changes.push(`${pg.slug} section ${si + 1}: ${strips.length} gap strip shape(s) removed`); }
  });
  return changes;
}

/** Plain words of an HTML text (tags, entities, punctuation and case removed) for comparing copy. */
export function plainWords(html) {
  return String(html ?? '')
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&times;|×/g, 'x').replace(/&#39;|&rsquo;|&lsquo;|[‘’]/g, "'").replace(/&quot;|[“”]/g, '"').replace(/&[a-z]+;|&#\d+;/gi, ' ')
    .toLowerCase().replace(/[^a-z0-9&'@.]+/g, ' ').replace(/(\.|')(?= |$)/g, '').replace(/\s+/g, ' ').trim();
}

/** Everything a visitor can read in the free design (text, alt texts, link targets), as plain words. */
export function sourceWords(html) {
  const alts = [...String(html).matchAll(/\balt="([^"]*)"/gi)].map((m) => m[1]);
  return ` ${plainWords(String(html).replace(/<head[\s\S]*?<\/head>/i, ' ').replace(/<br\s*\/?>/gi, ' '))} ${plainWords(alts.join(' | '))} `;
}

/**
 * Words in the plan that are not in the free design (the copy must be used exactly, no new facts).
 * Each heading, paragraph, list item and button is checked as a whole phrase.
 */
export function copyProblems(plan, source) {
  const out = [];
  const has = (frag) => { const w = plainWords(frag); return !w || w.length < 3 || source.includes(` ${w} `) || source.includes(w); };
  const check = (where, frag) => { if (!has(frag)) out.push({ where, text: plainWords(frag).slice(0, 120) }); };
  const walk = (name, blocks) => (blocks ?? []).forEach((b, i) => {
    const where = `${name} block ${i + 1} (${b.type})`;
    if (b.type === 'text') String(b.html ?? '').split(/<\/?(?:h[1-6]|p|li|ul|ol|div)\b[^>]*>|<br\s*\/?>/i).forEach((f) => check(where, f));
    if (b.type === 'button') check(where, b.text);
    if (b.type === 'accordion') (b.items ?? []).forEach((it) => { check(where, it.title); check(where, it.text); });
    if (b.type === 'code' && b.component === 'html') check(where, String(b.html ?? '').replace(/<(style|script)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>/gi, ' '));
  });
  for (const page of plan.pages ?? []) (page.sections ?? []).forEach((sec, si) => walk(`${page.title} > section ${si + 1}`, sec.blocks));
  if (plan.footer) walk('footer', plan.footer.blocks);
  if (plan.headerButton?.text) check('header button', plan.headerButton.text);
  return out;
}

// ---------------------------------------------------------------- the free design in the browser

// The grid the mockup draws at 1440 wide (grid.js): where the content starts, column and row pitch, the
// section's own top padding (mockup .sec padding 2.2vw).
const GRID = { left: (DESKTOP - containerWidth(DESKTOP)) / 2, colPitch: spanWidth(2, 3) + GAP, rowPitch: rowPitch(DESKTOP), pad: DESKTOP * 0.022, gap: GAP, vw: DESKTOP };

/** Runs in the free page: every visible element worth a block, measured and put on grid lines. */
function measureFree(g) {
  const colOf = (x) => Math.max(1, Math.min(27, 2 + Math.round((x - g.left) / g.colPitch)));
  const colEnd = (x) => Math.max(2, Math.min(27, 2 + Math.round((x - g.left + g.gap) / g.colPitch)));
  const rowOf = (y) => Math.max(1, 1 + Math.round((y - g.pad) / g.rowPitch));
  const rowEnd = (y) => Math.max(2, 1 + Math.round((y - g.pad + g.gap) / g.rowPitch));
  const hex = (c) => {
    const m = String(c).match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const [r, gg, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    if (!a) return null;
    return `#${[r, gg, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}${a < 1 ? ` at ${Math.round(a * 100)}%` : ''}`;
  };
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
  const sqs = (px) => (px >= 24 ? ` (Squarespace size value ~${((px - 16) / (0.012 * g.vw) + 1).toFixed(1)})` : '');
  const cls = (el) => `${el.tagName.toLowerCase()}${el.classList.length ? `.${[...el.classList].join('.')}` : ''}`;
  const short = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const lines = [];
  const describe = (root, top, inGrid) => {
    const taken = [];
    for (const el of root.querySelectorAll('*')) {
      if (el.closest('svg') || ['STYLE', 'SCRIPT', 'BR', 'INPUT', 'LABEL'].includes(el.tagName) && !ownText(el)) continue;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || +st.opacity === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 1) continue;
      if (el.closest('[aria-hidden="true"]') && el.closest('[aria-hidden="true"]') !== el && taken.some((t) => t.contains(el))) continue;
      const inText = taken.some((t) => t.contains(el));
      let line = null;
      if (el.tagName === 'IMG') {
        const src = decodeURIComponent(String(el.getAttribute('src') ?? '').split('/').pop());
        line = `img "${src}" fit ${st.objectFit} position ${st.objectPosition}${el.closest('[class*="cut"]') ? ' (cut-corner frame)' : ''}`;
      } else if (!inText && ownText(el)) {
        taken.push(el);
        const em = [...el.querySelectorAll('em,i,span,b')].find((x) => x.innerText.trim());
        const emc = em && hex(getComputedStyle(em).color) !== hex(st.color) ? `, "${short(em.innerText, 30)}" in ${hex(getComputedStyle(em).color)}` : '';
        const stroke = parseFloat(st.webkitTextStrokeWidth) > 0 ? `, OUTLINED text (stroke ${st.webkitTextStrokeWidth} ${hex(st.webkitTextStrokeColor)})` : '';
        const box = hex(st.backgroundColor) ? `, on ${hex(st.backgroundColor)}${parseFloat(st.borderTopLeftRadius) > 20 ? ' pill' : ''}` : '';
        const border = parseFloat(st.borderBottomWidth) >= 1 && st.borderBottomStyle !== 'none' && hex(st.borderBottomColor) ? `, underline ${st.borderBottomWidth} ${hex(st.borderBottomColor)}` : '';
        line = `text ${cls(el)} "${short(el.innerText, 140)}" ${st.fontFamily.split(',')[0].replace(/"/g, '')} ${Math.round(parseFloat(st.fontSize))}px${sqs(parseFloat(st.fontSize))} weight ${st.fontWeight}${st.textTransform !== 'none' ? ` ${st.textTransform}` : ''} colour ${hex(st.color) ?? 'transparent'}${emc}${stroke}${box}${border}${st.textAlign === 'center' ? ', centred' : ''}`;
      } else if (!inText) {
        const bg = hex(st.backgroundColor);
        const clip = st.clipPath !== 'none' ? ` clip ${st.clipPath.replace(/\s+/g, ' ')}` : '';
        const bt = parseFloat(st.borderTopWidth) >= 1 && st.borderTopStyle !== 'none' ? ` top rule ${st.borderTopWidth} ${hex(st.borderTopColor)}` : '';
        const after = getComputedStyle(el, '::after');
        const grad = /gradient/.test(after.backgroundImage) && after.content !== 'none' ? ` dark GRADIENT overlay (${short(after.backgroundImage, 150)})` : '';
        const before = getComputedStyle(el, '::before');
        const accentBar = before.content !== 'none' && hex(before.backgroundColor) && parseFloat(before.height) <= 4 ? ` with a ${before.width} ${hex(before.backgroundColor)} bar on its rule` : '';
        if (bg || clip || bt || grad) line = `box ${cls(el)}${bg ? ` fill ${bg}` : ''}${parseFloat(st.borderTopLeftRadius) > 20 ? ' pill' : ''}${clip}${bt}${accentBar}${grad}`;
      }
      if (!line) continue;
      const y = r.top + scrollY - top;
      const c0 = colOf(r.left);
      const r0 = rowOf(y);
      const pos = inGrid ? `c${c0}-${Math.max(c0 + 1, colEnd(r.right))} r${r0}-${Math.max(r0 + 1, rowEnd(y + r.height))}` : '';
      lines.push(`  ${pos} [x${Math.round(r.left)} y${Math.round(y)} ${Math.round(r.width)}x${Math.round(r.height)}] ${line}`);
    }
  };
  const header = document.querySelector('body > header');
  if (header) { lines.push('SITE HEADER (Squarespace\'s own header, not a section; it sits over the first section)'); describe(header, header.getBoundingClientRect().top + scrollY, false); }
  const sections = [...document.querySelectorAll('main > section'), ...document.querySelectorAll('body > footer')];
  sections.forEach((sec, si) => {
    const r = sec.getBoundingClientRect();
    const top = r.top + scrollY;
    const st = getComputedStyle(sec);
    lines.push(`${sec.tagName === 'FOOTER' ? 'FOOTER' : `SECTION ${si + 1}`} ${cls(sec)} background ${hex(st.backgroundColor) ?? 'white (page)'}, ${Math.round(r.height)}px tall (about ${Math.round((r.height - 2 * g.pad) / g.rowPitch)} rows inside the section padding)`);
    describe(sec, top, true);
  });
  return lines.join('\n');
}

const photoServer = (job) => {
  const file = photoFileFor(job);
  return (name) => { try { const f = file(name); return f && fs.statSync(f).isFile() ? f : null; } catch { return null; } };
};

/** Draws the free page (its photos and logos served from the card) and measures it; screenshots if missing. */
export async function readFreePage(job, page, { log }) {
  const dir = path.join(jobDir(job.id), 'design');
  const htmlFile = path.join(dir, `free-design-${page}.html`);
  if (!fs.existsSync(htmlFile)) throw new Error(`No free design for "${page}" (${htmlFile})`);
  const html = fs.readFileSync(htmlFile, 'utf8');
  const shots = { desktop: path.join(dir, `free-${page}-desktop.jpg`), phone: path.join(dir, `free-${page}-phone.jpg`) };
  const found = photoServer(job);
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  let layout = '';
  try {
    for (const [view, width] of [['desktop', DESKTOP], ['phone', PHONE]]) {
      if (view === 'phone' && fs.existsSync(shots.phone)) continue;
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
      await ctx.route(`${FREE_HOST}**`, (route) => {
        const name = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
        if (name === 'page.html') return route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' });
        const f = found(name);
        return f ? route.fulfill({ path: f, contentType: IMAGE_TYPES[path.extname(f).toLowerCase()] ?? 'application/octet-stream' }) : route.fulfill({ status: 404, body: '' });
      });
      const tab = await ctx.newPage();
      await tab.goto(`${FREE_HOST}page.html`, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {});
      await tab.evaluate(() => document.fonts?.ready);
      if (view === 'desktop') layout = await tab.evaluate(measureFree, GRID);
      if (!fs.existsSync(shots[view])) { await tab.screenshot({ path: shots[view], type: 'jpeg', quality: 72, fullPage: true }); log(`Screenshot of the free design: ${shots[view]}`); }
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
  return { html, htmlFile, layout, shots };
}

/** A tall JPEG as half-size parts of `segment` px, top to bottom (the same cut as mockupSegments). */
export async function imageSegments(file, { width = DESKTOP, segment = 1800, scale = 0.5, max = 7 } = {}) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const out = [];
  try {
    const ctx = await browser.newContext({ viewport: { width, height: segment }, deviceScaleFactor: scale });
    await ctx.route('http://img.local/**', (route) => route.fulfill({ path: file, contentType: 'image/jpeg' }));
    const tab = await ctx.newPage();
    await tab.setContent(`<body style="margin:0"><img src="http://img.local/x.jpg" style="display:block;width:${width}px"></body>`, { waitUntil: 'load' });
    const height = await tab.evaluate(() => document.documentElement.scrollHeight);
    const parts = Math.min(max, Math.ceil(height / segment));
    for (let i = 0; i < parts; i++) {
      const y = i * segment;
      out.push(await tab.screenshot({ type: 'jpeg', quality: 70, fullPage: true, clip: { x: 0, y, width, height: Math.min(segment, height - y) } }));
    }
  } finally {
    await browser.close();
  }
  return out;
}

/** Two screenshots side by side, each scaled to `col` px wide, with a label over each. */
export async function compareImage(left, right, outFile, { col = 720, labels = ['APPROVED FREE DESIGN', 'CONVERTED: Squarespace blocks (mockup)'] } = {}) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: col * 2 + 48, height: 900 }, deviceScaleFactor: 1 });
    await ctx.route('http://img.local/**', (route) => route.fulfill({ path: route.request().url().endsWith('/l.jpg') ? left : right, contentType: 'image/jpeg' }));
    const tab = await ctx.newPage();
    const cell = (src, label) => `<div style="width:${col}px"><div style="font:700 15px/1 system-ui;letter-spacing:.08em;color:#fff;padding:14px 0">${label}</div><img src="${src}" style="display:block;width:${col}px"></div>`;
    await tab.setContent(`<body style="margin:0;background:#3a3a3a"><div style="display:flex;gap:16px;padding:0 16px 16px">${cell('http://img.local/l.jpg', labels[0])}${cell('http://img.local/r.jpg', labels[1])}</div></body>`, { waitUntil: 'load' });
    await tab.screenshot({ path: outFile, type: 'jpeg', quality: 72, fullPage: true });
  } finally {
    await browser.close();
  }
  return outFile;
}

// ---------------------------------------------------------------- the prompt

const SYSTEM = 'You are the senior Squarespace 7.1 Fluid Engine designer at a studio that builds premium Squarespace sites. The owner approved a page designed freely in HTML; you rebuild it with Squarespace\'s own blocks so it looks the same, as a plan a script builds exactly as written. You measure, you copy the words exactly, you never invent, and you use no code blocks at all.';

/** The tool's grid and block rules from the design prompt (one source of truth for the mechanics). */
function mechanics(job) {
  const text = designPrompt({ brief: job.brief ?? {}, photos: [], logos: [] }, { pages: {} }).prompt;
  const a = text.indexOf('TYPE SCALE (');
  const b = text.indexOf('\nRULES\n');
  return a >= 0 && b > a ? text.slice(a, b).trim() : '';
}

export function convertPrompt(job, page, free, { approved = null, pages = [] } = {}) {
  const photos = clientPhotos(job).map((p) => p.name);
  const logos = readLogos(job.id);
  const slug = pageSlug(page);
  return `TASK: Rebuild the APPROVED free design of the "${pageTitle(page)}" page (slug "${slug}") as a Squarespace plan that looks the same: the same sections in the same order, the same layout on the grid, the same type sizes and weights, colours, photos, crops, panels and words. The owner approved how it LOOKS; your job is the most faithful Squarespace version of it, not a new design.
Attached: the approved free design's desktop screenshot (1440 wide, shown at half size), top to bottom in ${free.segments} parts.

THE PLAN
- pages: exactly ONE page: title "${pageTitle(page)}", slug "${slug}". Buttons and links may point to every page of the site: ${pages.map(pageSlug).join(', ')}.
- One plan section per visual band of the HTML (its <section> elements), in order. A thin strip (e.g. a giant bleed text line at the end of a section) may be its own section. Theme from the band's background: #0A0A0A black -> "black" (or "black-bold"), off-white -> "light", white -> "white".
${approved ? `- styles, headerButton and footer are ALREADY APPROVED (from the Home page): return them EXACTLY as given here, unchanged:\n${JSON.stringify({ styles: approved.styles, headerButton: approved.headerButton, footer: approved.footer })}` : `- styles: palette from the HTML's :root colours (lightest = white, light = the off-white, accent = the orange, dark = the ink #151515, darkest = the black); fonts = the HTML's heading and body Google fonts; headingTransform as the HTML; buttonShape "pill" for pill buttons; styles.type from the measured heading sizes (Squarespace size value = (px - 16) / 17.28 + 1 at 1440; the layout table gives it); weight as the HTML. styles.logo = the logo file in the HTML header. Treatments: photoCorners "cut" with cornerSize = the HTML's --c cut, cardCorners "cut-one" for the panels with one cut corner, buttonArrow true for pill buttons with an arrow circle, headingAccent true (one <em> word per heading, as in the HTML), photoShadow false.
- headerButton: the header's button. footer: rebuild the HTML footer with blocks (logos as image blocks fit "fit", the link columns as text blocks with <a href> links, the bottom line as a text block, a line block for its rule).`}

THE OWNER'S RULES FOR THIS CONVERSION
1. Squarespace's own blocks for everything they can make: every heading, eyebrow label, paragraph, number and list is a TEXT block; every photo an IMAGE block (source "client", file = the exact file name in the HTML's <img src>, fit "fill"); every logo an IMAGE block (fit "fit"); every pill button a BUTTON block (primary = orange filled, secondary = outlined; the arrow circle comes from the buttonArrow treatment, never draw it); every underlined text link with an arrow ("Our story ->") a BUTTON block with style "tertiary"; coloured panels, cards, tags and frames are SHAPE blocks with their blocks listed after them (a card = shape + text (+ button)); thin rules are LINE blocks (or a 1-row shape in the accent colour for a short accent bar); cut corners are the TREATMENTS (photoCorners / cardCorners), never code.
2. NO CODE BLOCKS (owner, 3 Dec 2026: hidden styling cannot be saved; the tool takes every code block out of your plan). Everything is made with Squarespace's own blocks:
   a. A photo with a dark GRADIENT that a headline sits on (the hero; a full-bleed photo band with text on it): the photo as a native IMAGE block (listed first), then a darkest SHAPE over its lower part (the text area) with the darkest palette colour, then the native text and button blocks on top. The exact gradient is added AFTER the build as ONE page Custom CSS gradient part (not in this plan).
   b. Outlined (stroked) display text or outlined numbers: plain native text (the first number in <em> for the accent).
   Text must NEVER sit directly on an image block without a shape card under it: the checks reject it. Small labels on photos (pills like "Every stage") may be dropped or put on a small shape.
   Eyebrows / small labels are TEXT blocks; icons are IMAGE blocks (an uploaded icon picture) or left out.
3. WORDS: copy every word EXACTLY from the HTML (same wording and punctuation, written as in the HTML source; the capitals come from headingTransform). Do not add, rephrase, shorten or invent anything: no new facts, numbers, names or claims. The <em> accent words exactly as in the HTML. Keep the HTML's line breaks in headings with <br>.
4. LAYOUT: start from the measured positions in the layout table: every element is given as grid lines (c = column lines, r = row lines from the top of its section) on the SAME grid the plan uses. Put each block on those lines; merge an eyebrow, heading and paragraphs that stack in one column into one text block only when they have no gap the design depends on; a stat number and its caption may be one text block. Keep the overlaps the design has (the orange tag over the photos, the dark "6" card over the photo's corner, the monogram tile over the photo's edge): list the photo first, then the shape, then what sits on the shape.
5. Colours come from the section theme and the palette: a button's colour is the theme's (the tool sets that), so do not try to colour buttons; <em> words in headings show in the accent on every theme (headingAccent).
6. Phones: Squarespace stacks blocks top to bottom then left to right; pictures beside text should start on the same row or higher so they come first.
7. PATTERNS THAT WENT WRONG BEFORE (30 Nov 2026, a 13-page site; each one cost hours of repair):
   a. IMAGE CARD (a photo with a number, title, subtitle and an "Explore ..." line ON it): the photo as an IMAGE block, then a darkest SHAPE over the photo's lower part, then the card's words as native TEXT blocks on the shape and its link as a tertiary BUTTON ("Explore"). NEVER a button that holds all the card's words, NEVER the card's words as text blocks under the photo. Its colour tint is a gradient added after the build (page Custom CSS part), not in this plan.
   b. A band whose OWN background is a CSS gradient (no photo): the section theme from its darkest (or main) colour; the gradient itself is added after the build as ONE page Custom CSS gradient part (not in this plan). Never replace it by solid shapes.
   c. An accordion / FAQ list: ONE accordion block only. Never also its questions as text blocks, and never "+"/"-" signs made of shapes or line blocks.
   d. NO "gap strip" shapes (narrow shapes in the section's colour between or beside cards): cards on neighbouring grid columns already have the column gap between them.
   e. A breadcrumb is ONE small paragraph (sqsrte-small) of links on ONE row; the page title is the H1. Never give the breadcrumb a heading style, and never let a block span more rows than its words need.
   f. Dark cards on a dark band are OUTLINED glass (white at 4-8% with a faint line), not solid dark shapes; the main button is the theme's primary button (copper here), never a white one.

THE TOOL'S GRID AND BLOCK MECHANICS (follow them for the grid, rows, layering and blocks; where they speak about the LOOK, the approved design wins; rule 2 above (NO code blocks) replaces the "CODED PARTS" paragraph)
${mechanics(job)}

CLIENT PHOTOS (exact names): ${photos.join(' | ') || 'none'}
LOGOS (cleaned transparent PNGs, exact names): ${logos.map((l) => `${l.name} = ${l.what || 'logo'} [${l.width}x${l.height}; ${l.on === 'dark' ? 'only on dark sections' : l.on === 'light' ? 'only on light sections' : 'any section'}]`).join('; ') || 'none'}

THE MEASURED LAYOUT OF THE APPROVED PAGE (drawn at 1440 wide; c = Fluid Engine column lines 1..27 with content on 2..26, r = row lines counted from the top of that section, then the pixel box, then what it is)
${free.layout}

THE APPROVED FREE DESIGN (HTML)
${free.html}`;
}

function critiquePrompt(base, plan, report, round, refParts, mockParts) {
  return `${base}

LOOK AND FIX (round ${round})
You already converted this page; your plan is below and the tool drew it as Squarespace will (the real grid, fonts, colours, treatments and photos; the site header is simplified). The attached pictures are, in order: the APPROVED free design (${refParts} parts, top to bottom), then YOUR converted mockup (${mockParts} parts, top to bottom), both at half size.
Compare them section by section like an art director: what is missing, in the wrong place, the wrong size or weight, the wrong colour, the wrong crop, too much or too little space, a lost overlap or panel, text that wraps differently. Name the biggest differences (most important first), then return the COMPLETE corrected plan in the same format, keeping everything that already matches.
${report}

YOUR CURRENT PLAN
${JSON.stringify(plan)}`;
}

/** The check results as prompt text: what must be fixed and what to look at. */
function reportText(r) {
  const errs = r.after.errors.map((e) => `- ${e.where}: ${e.message}`);
  const warns = r.after.warnings.slice(0, 25).map((e) => `- ${e.where}: ${e.message}`);
  const copy = r.copy.map((c) => `- ${c.where}: "${c.text}"`);
  const layout = r.problems.filter((p) => p.kind === 'overlap' || p.kind === 'overflow').map((p) => `- ${p.view}: ${p.message}`);
  return `THE TOOL'S CHECKS ON YOUR PLAN
Code budget: ${budgetText(r.budget)}${r.budget.ok ? '' : '. MUST be fixed: rebuild the lowest-value coded parts with blocks.'}
Errors (must be fixed): ${errs.length ? `\n${errs.join('\n')}` : 'none'}
Words not found in the approved design (copy them exactly from the HTML instead): ${copy.length ? `\n${copy.join('\n')}` : 'none'}
Layout problems in the drawn mockup: ${layout.length ? `\n${layout.join('\n')}` : 'none'}
Warnings (fix where they show in the mockup): ${warns.length ? `\n${warns.join('\n')}` : 'none'}`;
}

// ---------------------------------------------------------------- the conversion

/** Keeps only this page in the plan, with its title and slug (Claude is asked for exactly that). */
function onePage(answer, page) {
  const slug = pageSlug(page);
  const pg = (answer.pages ?? []).find((p) => p.slug === slug) ?? answer.pages?.[0];
  if (!pg) throw new Error('Claude returned a plan without a page');
  return { ...answer, pages: [{ ...pg, title: pageTitle(page), slug }] };
}

/**
 * The free design of `page` ("home", "about", ...) as a Squarespace plan, written to design.json.
 * Other converted pages already in design.json are kept; their styles, header and footer (from Home) win.
 */
export async function convertFreePage(job, page, { log = (m) => console.log(m), rounds = 2, model = MODEL } = {}) {
  const dir = path.join(jobDir(job.id), 'design');
  const designFile = path.join(jobDir(job.id), 'design.json');
  const pages = job.design?.freePages?.length ? job.design.freePages : [page];
  const existing = readArtifact(job.id, 'design');
  const converted = existing?.source?.kind === 'free-design' ? existing : null;
  const approved = page !== 'home' && converted?.plan?.pages?.some((p) => p.slug === '/') ? converted.plan : null;
  const usage = { calls: 0, inputTokens: 0, outputTokens: 0 };
  const add = (u) => { usage.calls += 1; usage.inputTokens += u?.inputTokens ?? 0; usage.outputTokens += u?.outputTokens ?? 0; };

  log(`Reading and measuring the free design of "${page}"`);
  const free = await readFreePage(job, page, { log });
  const refSegs = await imageSegments(free.shots.desktop);
  free.segments = refSegs.length;
  const source = sourceWords(free.html);
  const facts = clientFacts(job);
  const photoNames = [...clientPhotos(job).map((p) => p.name), ...readLogos(job.id).map((l) => l.name)];
  const photoFile = photoFileFor(job);
  const siteName = job.brief?.businessName ?? '';
  const feet = footerLines(job.brief ?? {});
  const tmp = path.join(dir, `.convert-${page}`); // per page: several pages may convert at once
  fs.mkdirSync(tmp, { recursive: true });
  const shoot = (p) => screenshotMockup(p, tmp, { siteName, footerLines: feet, photoFile });
  const keepApproved = (p) => (approved ? { ...p, styles: approved.styles, headerButton: approved.headerButton, footer: approved.footer } : p);

  // Checks -> safe fixes -> draw -> fit to the real heights -> draw again (compose.js runDesign's finish),
  // plus the code budget and the copy check.
  const finish = async (orig) => {
    const marked = JSON.parse(JSON.stringify(orig));
    const scrims = [...dropCodeBlocks(marked), ...fixPlanPatterns(marked)];
    const before = checkPlan(marked, { facts, photos: photoNames });
    const fixed = autoFix(marked);
    let p = fixed.plan;
    const changes = [...scrims, ...fixed.changes];
    let { shots, problems, measured } = await shoot(p);
    // A scrim is drawn over its whole block, whatever its content measures: never fitted to it.
    for (const [slug, secs] of Object.entries(measured ?? {})) {
      const pg = p.pages.find((x) => x.slug === slug);
      for (const [sn, blocks] of Object.entries(secs)) for (const bi of Object.keys(blocks)) if (pg?.sections?.[sn - 1]?.blocks?.[bi]?.overlap) delete blocks[bi];
    }
    const fitted = fitPlan(p, measured);
    if (fitted.changes.length) {
      p = fitted.plan;
      changes.push(...fitted.changes);
      ({ shots, problems } = await shoot(p));
    }
    const after = checkPlan(p, { facts, photos: photoNames });
    return { original: orig, plan: p, before, after, changes, shots, problems, copy: copyProblems(p, source), budget: codeBudget(p.pages[0]) };
  };
  const score = (r) => r.after.errors.length * 10 + r.copy.length * 3 + (r.budget.ok ? 0 : 50) + r.problems.filter((x) => x.kind === 'overlap' || x.kind === 'overflow').length * 2;

  const base = convertPrompt(job, page, free, { approved, pages });
  log(`Converting "${page}" to Squarespace blocks (Claude ${model}, prompt ${Math.round(base.length / 1000)}k characters, ${refSegs.length} screenshot parts; this takes several minutes)`);
  const refImages = refSegs.map((data, i) => ({ name: `approved free design part ${i + 1}`, type: 'image/jpeg', data }));
  const first = await claudeJson({ system: SYSTEM, prompt: base, schema: planSchema, model, images: refImages, timeoutMs: 1_800_000 });
  add(first.usage);
  let result = await finish(keepApproved(onePage(first.data, page)));
  for (const e of result.after.errors) log(`  error: ${e.where}: ${e.message}`);
  log(`First conversion: ${result.after.errors.length} errors, ${result.after.warnings.length} warnings, ${result.copy.length} copy differences; ${budgetText(result.budget)}`);

  const critiques = [];
  for (let round = 1; round <= rounds; round++) {
    const segs = await mockupSegments(result.plan, { pageSlug: pageSlug(page), siteName, footerLines: feet, photoFile });
    log(`Look and fix, round ${round} of ${rounds}: comparing the mockup with the approved design (Claude ${model})`);
    const schema = { type: 'object', properties: { differences: { type: 'array', items: { type: 'string' }, description: 'the biggest visible differences from the approved design, most important first (5 to 12), each with its fix' }, plan: planSchema }, required: ['differences', 'plan'], additionalProperties: false };
    // The plan as drawn (checked, fixed and fitted), without the tool's own marks (Claude's format has none).
    const drawn = JSON.parse(JSON.stringify(result.plan, (k, v) => (k === 'overlap' ? undefined : v)));
    const prompt = critiquePrompt(base, drawn, reportText(result), round, refSegs.length, segs.length);
    let answer;
    try {
      answer = await claudeJson({ system: SYSTEM, prompt, schema, model, images: [...refImages, ...segs.map((data, i) => ({ name: `converted mockup part ${i + 1}`, type: 'image/jpeg', data }))], timeoutMs: 1_800_000 });
    } catch (err) {
      log(`Round ${round} failed (${err.message.split('\n')[0]}); keeping the plan so far`);
      break;
    }
    add(answer.usage);
    const next = await finish(keepApproved(onePage(answer.data.plan, page)));
    critiques.push({ round, differences: answer.data.differences, at: new Date().toISOString(), score: score(next), previousScore: score(result) });
    log(`Round ${round}: ${answer.data.differences.slice(0, 4).join(' | ')}`);
    for (const e of next.after.errors) log(`  error: ${e.where}: ${e.message}`);
    log(`Round ${round} result: ${next.after.errors.length} errors, ${next.copy.length} copy differences; ${budgetText(next.budget)}`);
    // A round that made the checks clearly worse is not kept (the look is judged by the next round).
    if (score(next) > score(result) + 20) { log(`Round ${round} made the plan worse by the checks; kept the previous plan`); continue; }
    result = next;
  }

  // ---- write: design.json (old grid plan backed up once), site.css, screenshots, comparison
  const backup = path.join(jobDir(job.id), 'design-old-grid-backup.json');
  if (existing && !converted && !fs.existsSync(backup)) { fs.copyFileSync(designFile, backup); log(`Old grid plan backed up to ${backup}`); }
  const existingCssFile = path.join(jobDir(job.id), 'site.css');
  const cssBackup = path.join(jobDir(job.id), 'site-old-grid-backup.css');
  if (!converted && fs.existsSync(existingCssFile) && !fs.existsSync(cssBackup)) fs.copyFileSync(existingCssFile, cssBackup);

  // Read design.json again just before writing: other pages converting at the same time may have
  // written theirs since the start; their pages are kept (read and write happen with no await between).
  const latest = readArtifact(job.id, 'design');
  const merged = latest?.source?.kind === 'free-design' ? latest : converted;
  const thisPage = result.plan.pages[0];
  const order = (slug) => { const i = pages.map(pageSlug).indexOf(slug); return i < 0 ? 999 : i; };
  const keptPages = (merged?.plan?.pages ?? []).filter((p) => p.slug !== thisPage.slug);
  const plan = { ...(approved ?? result.plan), styles: (approved ?? result.plan).styles, pages: [...keptPages, thisPage].sort((a, b) => order(a.slug) - order(b.slug)), notes: result.plan.notes ?? [] };
  const pageBudgets = Object.fromEntries(plan.pages.map((p) => [p.slug, codeBudget(p)]));
  const record = {
    plan,
    original: { ...(merged?.original ?? {}), [thisPage.slug]: result.original },
    scope: plan.pages.length > 1 ? 'site' : 'home',
    source: { kind: 'free-design', pages: { ...(merged?.source?.pages ?? {}), [thisPage.slug]: { file: path.relative(jobDir(job.id), free.htmlFile), convertedAt: new Date().toISOString() } } },
    generatedAt: merged?.generatedAt ?? new Date().toISOString(),
    model,
    usage: { ...(merged?.usage ?? {}), [thisPage.slug]: usage },
    checkedAt: new Date().toISOString(),
    checks: { ...(merged?.checks ?? {}), [thisPage.slug]: { before: result.before, after: result.after, copy: result.copy } },
    fixes: result.changes,
    render: result.problems,
    critiques: { ...(merged?.critiques ?? {}), [thisPage.slug]: critiques },
    codeBudget: pageBudgets,
  };
  fs.writeFileSync(designFile, JSON.stringify(record, null, 2));
  const cssFile = saveSharedButtonCss(jobDir(job.id), plan.styles);

  const name = page;
  const files = { design: designFile, css: cssFile };
  for (const s of result.shots.filter((x) => x.page === thisPage.slug)) {
    const to = path.join(dir, `convert-${name}-${s.view}.jpg`);
    fs.copyFileSync(s.file, to);
    files[s.view] = to;
  }
  files.html = path.join(dir, `convert-${name}.html`);
  fs.writeFileSync(files.html, renderMockup(result.plan, { pageSlug: thisPage.slug, siteName, footerLines: feet, photoFile }));
  files.compare = await compareImage(free.shots.desktop, files.desktop, path.join(dir, `compare-${name}.jpg`));
  files.comparePhone = await compareImage(free.shots.phone, files.phone, path.join(dir, `compare-${name}-phone.jpg`), { col: 390 });
  fs.rmSync(tmp, { recursive: true, force: true });
  log(`Written: ${Object.values(files).join(', ')}`);
  log(`Done: ${result.after.errors.length} errors, ${result.after.warnings.length} warnings, ${result.copy.length} copy differences; ${budgetText(result.budget)}; Claude calls ${usage.calls}, output tokens ${usage.outputTokens}`);
  return { plan, budget: result.budget, checks: result.after, copy: result.copy, critiques, files, usage };
}

// ---------------------------------------------------------------- command line

if (process.argv[1] && path.basename(process.argv[1]) === 'from-free.js') {
  const [clientId, page] = process.argv.slice(2);
  const at = process.argv.indexOf('--rounds');
  const rounds = at > 0 ? Math.max(0, Math.min(3, Number(process.argv[at + 1]) || 0)) : 2;
  if (!clientId || !page || clientId.startsWith('--')) {
    console.log('Usage: node server/design/from-free.js <clientId> <page> [--rounds N]   (page: home, about, ...)');
  } else {
    loadJobs();
    const job = getJob(clientId);
    const stamp = () => new Date().toISOString().slice(11, 19);
    if (!job) { console.error(`No client ${clientId}`); process.exitCode = 1; } else {
      convertFreePage(job, page, { rounds, log: (m) => console.log(`${stamp()} ${m}`) })
        .then((r) => console.log(JSON.stringify({ budget: r.budget, errors: r.checks.errors.length, warnings: r.checks.warnings.length, copy: r.copy.length, files: r.files }, null, 1)))
        .catch((err) => { console.error('Conversion failed:', err.stack || err.message); process.exitCode = 1; });
    }
  }
}
