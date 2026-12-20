// RECIPE: NATIVE TEXT, NO HIDDEN INLINE STYLES (3 Dec 2026, owner rule NO HIDDEN CODE, archive/owner-rules/feedback-no-hidden-code.md).
// Found 3 Dec 2026 on Harbor Health: EVERY native text block of the 13 new pages carried inline styles in its html
// (font-size:min(...), line-height, margin, letter-spacing, text-shadow, max-width ...; 768 blocks). The live page uses
// them, the Squarespace editor does not: the owner saw a different page in the editor (bigger text, overlaps), and a
// client who edits a text loses the style. Source: recipes/text-style.mjs designStyle (the old default for TEXT STYLE
// items), recipes/text-gaps.mjs (inline margins) and the page writers that used them.
//
// The rule now (the DEFAULT): every text element is the NEAREST site text style (Heading 1-4, Paragraph 1-3 =
// p.sqsrte-large / p / p.sqsrte-small, Monospace = <pre><code>) plus native marks only (<em>, <strong>, the editor's
// colour span, <a>, <s>, <br>, native text-align). NO style attribute otherwise. Spacing = grid rows, never margins.
// A size difference up to 2px is accepted (design-match.mjs NATIVE_TOLERANCE); a bigger one is LISTED in the report.
// The finish gate fails any other inline style (code-rules.mjs inlineTextStyleFaults, "CODE RULE inline text style").
//
//   node squarespace/recipes/native-text.mjs <site> <page urlId> [--client <id>] [--design <html>] [--write] [--keep-font]
//     (the job carries "compare": the design file = --design, else data/clients/<id>/design/free-design-<page>.html;
//      quick.mjs refuses a --write job without it - found on the first real save, Wellness 3 Dec 2026)
//     1. reads a FRESH page document (signed in) and saves a backup of it;
//     2. measures the site's own text style sizes (h1-h4, p1-p3, Monospace) at 1440, 1024 and 390 in the real page,
//        and every text element's current size where its block is shown;
//     3. writes each styled text block's html native (nearestStyle + nativeHtml below);
//     4. puts the new html into the live page (nothing saved) at 1440 / 1280 / 1024 and 390 / 360 (every width the
//        save check looks at) and measures where each text's WORDS are, old and new; the old inline margin-top becomes
//        whole ROWS (the block moves down until its words are no higher than before), and what then ends lower is a
//        row insertion under it (blocks under it move, a card around it grows; planText + growLayout, desktop AND phone,
//        no transforms; 3 Dec 2026 rebuild);
//     5. writes a quick.mjs job (data/clients/<id>/pages/native-text/<page>-job.json) + a report (.md);
//        --write saves it through the save queue: sh squarespace/quick-queue.sh (backup, try, ONE save, read back).
//        The try shows the row counts, the phone hide and the phone copy (quick.mjs, 3 Dec 2026): one save per page.
//   --keep-font: a heading stays a heading (and a paragraph a paragraph) even when another style is nearer in size.
//   Scale text (Squarespace's "sqsrte-scaled-text" container) fits a text to its BLOCK WIDTH, not to a size, so it is
//   not used by default (owner question 3 Dec 2026, knowledge/QUESTIONS-FOR-OWNER.md); a text bigger than Heading 1 is
//   listed.
import { pacedEval } from '../site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { TOOL, isMain, parseArgs, say } from './common.mjs';
import { inlineTextStyleFaults, styleProps } from '../code-rules.mjs';

/** The native text styles: key -> the stored tag. */
export const STYLES = {
  h1: { open: 'h1', family: 'heading' }, h2: { open: 'h2', family: 'heading' }, h3: { open: 'h3', family: 'heading' }, h4: { open: 'h4', family: 'heading' },
  p1: { open: 'p', cls: 'sqsrte-large', family: 'body' }, p2: { open: 'p', family: 'body' }, p3: { open: 'p', cls: 'sqsrte-small', family: 'body' },
  mono: { open: 'pre', family: 'mono' },
};
export const TOLERANCE_PX = 2;
/** n native styles smaller (a word that breaks takes the next smaller style; Monospace has no smaller one). */
export function smallerStyle(key, n = 1) {
  const ORDER = ['h1', 'h2', 'h3', 'h4', 'p1', 'p2', 'p3'];
  if (!n || key === 'mono') return key; const i = ORDER.indexOf(key); return i < 0 ? key : ORDER[Math.min(ORDER.length - 1, i + n)];
}

/**
 * The job's "compare" (3 Dec 2026, first real save on Wellness): quick.mjs refuses every --write job without one (the
 * owner's section method: each saved section is measured against its design). The design file = --design, else the
 * client's design/free-design-<page without "new-">.html; each changed section n is compared with design section n.
 * No design file -> null (the save stays refused, as before; never a made-up "none" reason).
 */
export function compareFor({ designFile = null, clientDir = null, page = '', sections = [], exists = fs.existsSync } = {}) {
  const file = designFile ?? (clientDir ? path.join(clientDir, 'design', `free-design-${String(page).replace(/^new-/, '')}.html`) : null);
  if (!file || !exists(file)) return null;
  return { design: path.resolve(file), sections: sections.map((s) => [s.n, s.n]), widths: [1440, 390] };
}

/** The style key of a stored element (tag + class). */
export function styleKeyOf(tag, attrs = '') {
  const t = String(tag).toLowerCase();
  if (/^h[1-4]$/.test(t)) return t;
  if (t === 'pre') return 'mono';
  const cls = (/\bclass="([^"]*)"/i.exec(attrs) ?? [])[1] ?? '';
  return /sqsrte-large/.test(cls) ? 'p1' : /sqsrte-small/.test(cls) ? 'p3' : 'p2';
}

/**
 * The nearest native style for one text element. design = { d?: px at 1440, m?: px at 390 } (only the widths where the
 * block is shown); site = { d: { h1: { fs }, ... }, m: { ... } }; from = the element's own style key. Monospace stays
 * Monospace. A style of the element's own family (heading / body) wins when it is within 2px everywhere; else the
 * nearest size of all styles (the font may change: listed). keepFont = only the own family.
 * -> { key, off: { d, m } (site - design px), fontChange }
 */
export function nearestStyle(design, site, from, { keepFont = false } = {}) {
  if (from === 'mono') return { key: 'mono', off: offOf('mono', design, site), fontChange: false };
  const fam = STYLES[from]?.family ?? 'body';
  const keys = Object.keys(STYLES).filter((k) => k !== 'mono');
  // PHONE: a style more than 2px BIGGER than the old size counts double (3 Dec 2026, Wellness Home: the 44px hero title
  // took Heading 1 = 51.2px on phones (7.2px off) over Heading 2 = 35.9px (8.1px off); "Function." no longer fitted and
  // the title spilled 7px at 360px). Smaller words always fit their block; bigger ones may not.
  const cost = (w, v) => (w === 'm' && v > TOLERANCE_PX ? 2 * v : Math.abs(v));
  const score = (k) => Object.entries(offOf(k, design, site)).reduce((a, [w, v]) => a + cost(w, v), 0);
  const worst = (k) => Math.max(0, ...Object.values(offOf(k, design, site)).map(Math.abs));
  const own = keys.filter((k) => STYLES[k].family === fam).sort((a, b) => score(a) - score(b));
  if (!Object.keys(offOf(own[0], design, site)).length) return { key: from, off: {}, fontChange: false };
  // two styles of its own family both within 2px: the SMALLER one (3 Dec 2026, Wellness Locations: a 16px link took
  // Paragraph 2 = 17px over Paragraph 3 = 14.9px and ran 8px from its card's edge; bigger words never fit better)
  const fits = own.filter((k) => worst(k) <= TOLERANCE_PX);
  let key = fits.length > 1 ? fits.reduce((a, b) => (sizeOf(b, site) < sizeOf(a, site) ? b : a)) : own[0];
  if (!keepFont && worst(key) > TOLERANCE_PX) {
    const all = [...keys].sort((a, b) => score(a) - score(b) || (STYLES[a].family === fam ? -1 : 1));
    if (score(all[0]) < score(key)) key = all[0];
  }
  return { key, off: offOf(key, design, site), fontChange: STYLES[key].family !== fam };
}
const sizeOf = (k, site) => (site?.d?.[k]?.fs ?? 0) + (site?.m?.[k]?.fs ?? 0);
function offOf(k, design, site) {
  const o = {};
  for (const w of ['d', 'm']) if (Number.isFinite(design?.[w]) && Number.isFinite(site?.[w]?.[k]?.fs)) o[w] = Math.round((site[w][k].fs - design[w]) * 10) / 10;
  return o;
}

// ---------------------------------------------------------------- html rewriting (pure)
const BLOCK_RE = /<(h[1-4]|p|pre)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
const attr = (attrs, name) => (new RegExp(`\\b${name}="([^"]*)"`, 'i').exec(attrs) ?? [])[1] ?? null;
const ALIGN = /^(left|center|right|justify)$/;

/** Upper case of the TEXT of an html piece (tags and &entities; kept). */
export const upperText = (html) => String(html).split(/(<[^>]+>|&[#a-z0-9]+;)/i).map((p) => (/^<|^&/.test(p) ? p : p.toUpperCase())).join('');

/**
 * The inner html of one element with only native marks: a colour span keeps only its colour; another styled span
 * becomes <strong> (weight >= 600), <em> (italic), <s> (line-through) or is taken away; every other style attribute is
 * dropped. Returns { html, dropped: [props] }.
 */
// LINK COLOUR (3 Dec 2026, Wellness Healthy Aging: card titles turned ORANGE + underlined). The old links carried their
// colour inline on the <a> (<a style="color:#FFFFFF;text-decoration:none">) or sat INSIDE a colour span. The site's
// link style colours the <a> itself, so a colour span OUTSIDE the link never reaches its words (measured live: outer
// span -> rgb(191,96,46), span inside the link -> the span's colour). The native form is the editor's own: the colour
// span INSIDE the link (<a href><span class="sqsrte-text-color--custom" style="color: X;">words</span></a>). The site
// link style's underline stays (an underline is not a native per-link setting): listed as "link underline (site style)".
const colourSpan = (c) => (c.cls && !/--custom/.test(c.cls) ? `<span class="${c.cls}">` : `<span class="sqsrte-text-color--custom" style="color: ${c.color};">`);
export function cleanInline(inner) {
  const dropped = new Set(); const stack = []; const colours = []; const links = [];
  const out = String(inner).replace(/<(\/?)([a-z][a-z0-9]*)\b([^>]*)>/gi, (all, close, tag, attrs) => {
    const t = tag.toLowerCase();
    if (t === 'a') {
      if (close) return links.pop() ?? '</a>';
      const p = styleProps(attr(attrs, 'style') ?? '');
      const own = p.color ? { color: p.color } : null; const outer = colours.at(-1) ?? null;
      for (const k of Object.keys(p)) if (k !== 'color' && !(k === 'font-weight' && /^(bold|bolder|[6-9]00)$/.test(p[k])) && !(k === 'font-style' && p[k] === 'italic')) dropped.add(k === 'text-decoration' ? 'link underline (site link style)' : k);
      const open = []; const shut = [];
      const c = own ?? outer; if (c) { open.push(colourSpan(c)); shut.unshift('</span>'); }
      if (/^(bold|bolder|[6-9]00)$/.test(p['font-weight'] ?? '')) { open.push('<strong>'); shut.unshift('</strong>'); }
      if (p['font-style'] === 'italic') { open.push('<em>'); shut.unshift('</em>'); }
      links.push(`${shut.join('')}</a>`);
      return `<a${attrs.replace(/\s*\bstyle="[^"]*"/i, '')}>${open.join('')}`;
    }
    if (t === 'span') {
      if (close) { const x = stack.pop(); if (x?.colour) colours.pop(); return x?.html ?? ''; }
      const cls = attr(attrs, 'class') ?? ''; const p = styleProps(attr(attrs, 'style') ?? '');
      if (/sqsrte-text-color--/.test(cls)) {
        for (const k of Object.keys(p)) if (k !== 'color') dropped.add(k);
        stack.push({ html: '</span>', colour: true }); colours.push({ cls, color: p.color ?? null });
        return p.color && /--custom/.test(cls) ? `<span class="${cls}" style="color: ${p.color};">` : `<span class="${cls}">`;
      }
      const open = []; const shut = [];
      if (/^(bold|bolder|[6-9]00)$/.test(p['font-weight'] ?? '')) { open.push('<strong>'); shut.unshift('</strong>'); }
      if (p['font-style'] === 'italic') { open.push('<em>'); shut.unshift('</em>'); }
      if (/line-through/.test(p['text-decoration'] ?? '')) { open.push('<s>'); shut.unshift('</s>'); }
      for (const k of Object.keys(p)) if (!(k === 'font-weight' && open.includes('<strong>')) && !(k === 'font-style' && open.includes('<em>')) && !(k === 'text-decoration' && open.includes('<s>'))) dropped.add(k);
      stack.push({ html: shut.join(''), colour: false });
      return open.join('');
    }
    if (close) return all;
    const st = attr(attrs, 'style');
    if (st == null) return all;
    for (const k of Object.keys(styleProps(st))) dropped.add(k);
    return `<${tag}${attrs.replace(/\s*\bstyle="[^"]*"/i, '')}>`;
  });
  return { html: out, dropped: [...dropped] };
}

/** The stored opening + closing of a native style key (align = native text-align or ''). */
export function nativeWrap(key, align = '') {
  const s = STYLES[key]; if (!s) throw new Error(`nativeWrap: unknown style ${key}`);
  const a = align && ALIGN.test(align) ? `text-align:${align};` : '';
  if (key === 'mono') return [`<pre${a ? ` style="${a}"` : ''}><code>`, '</code></pre>'];
  return [`<${s.open}${s.cls ? ` class="${s.cls}"` : ''} style="${a}white-space:pre-wrap;" data-rte-preserve-empty="true">`, `</${s.open}>`];
}

/**
 * A stored text block html -> native. choose(k, { key, props }) returns the style key for element k (0-based, in
 * document order of h1-h4 / p / pre; default: its own). Element styles become native marks: italic -> <em>, weight
 * >= 600 -> <strong> (not for Monospace), capitals -> typed capitals; every other property is dropped and listed.
 * Lists (<ul><li><p>) keep their structure. -> { html, elements: [{ k, from, key, dropped }] }
 */
export function nativeHtml(html, choose = (k, e) => e.key) {
  const elements = []; let k = 0;
  const out = String(html).replace(BLOCK_RE, (all, tag, attrs, inner) => {
    const from = styleKeyOf(tag, attrs); const props = styleProps(attr(attrs, 'style') ?? '');
    let body = inner;
    // Monospace: the inner <code> carries the old size / spacing
    if (from === 'mono') { const c = /^\s*<code\b[^>]*>([\s\S]*?)<\/code>\s*$/i.exec(inner); if (c) { const cp = styleProps(attr(/^\s*<code\b([^>]*)>/i.exec(inner)[1], 'style') ?? ''); Object.assign(props, Object.fromEntries(Object.entries(cp).filter(([n]) => !(n in props)))); body = c[1]; } }
    const key = choose(k, { key: from, props, text: body }) ?? from;
    const ci = cleanInline(body); body = ci.html;
    const dropped = new Set(ci.dropped);
    if (props['text-transform'] === 'uppercase' && key !== 'mono') body = upperText(body);
    if (props['font-style'] === 'italic' && !/^\s*<em>[\s\S]*<\/em>\s*$/i.test(body)) body = `<em>${body}</em>`;
    if (/^(bold|bolder|[6-9]00)$/.test(props['font-weight'] ?? '') && key !== 'mono' && !/^\s*<strong>[\s\S]*<\/strong>\s*$/i.test(body)) body = `<strong>${body}</strong>`;
    const align = ALIGN.test(props['text-align'] ?? '') ? props['text-align'] : '';
    for (const p of Object.keys(props)) if (!['white-space', 'text-align', 'font-style', 'font-weight', 'text-transform'].includes(p) || (p === 'font-weight' && key === 'mono')) dropped.add(p);
    if (props['font-style'] && props['font-style'] !== 'italic') dropped.add('font-style');
    if (props['font-weight'] && !/^(bold|bolder|[6-9]00)$/.test(props['font-weight'])) dropped.add('font-weight');
    if (props['text-transform'] && (props['text-transform'] !== 'uppercase')) dropped.add('text-transform');
    const [o, c] = nativeWrap(key, align);
    elements.push({ k, from, key, dropped: [...dropped] });
    k += 1;
    return `${o}${body}${c}`;
  });
  return { html: out, elements };
}

// ---------------------------------------------------------------- rows (pure)
/**
 * The grid rows a text needs: content height (px) on rows of `row` px with `gap` px between them.
 */
export const rowsFor = (need, row, gap) => Math.max(1, Math.ceil((need + gap) / (row + gap) - 0.02));

// THE ROW STEP, REBUILT 3 Dec 2026 (Wellness: 12 of 13 pages refused by the save check, 15-174 new faults each).
// The REAL cause, measured on the 13 backups: the page writers placed almost every text block with an inline MARGIN-TOP
// (the exact place of its words under the row line: 31-92 texts a page; the pilot page that worked had 0 such texts
// over other blocks) and often let two texts share rows in the data (a "4 topics" label and the link under it), the
// margin keeping the words apart. Taking the margin away lifted every text by up to a row (onto its card's top edge,
// onto the text above), and the old row step made it worse: its "no overlap" step cut a text short where ANY block
// shared ONE column with it (a "04" number, an icon), and its "free rows" step then grew the text up or down OUT of its
// card (a card around a text never stopped it). Old step 0 + 1 are gone; the margin is now turned into ROWS:
//   1. the words keep their place: a text whose words rose (margin gone) moves DOWN whole rows until they are no
//      higher than before (2px); a bottom-aligned / centred text grows instead;
//   2. whatever ends lower than before is a ROW INSERTION under it: everything below moves, a card around it grows,
//      so no room between the words and anything around them gets smaller (the save check's rule);
//   3. the measures are taken in the live page at every width the save check looks at (1440 / 1280 / 1024 and
//      390 / 360), the biggest wins.
const TOL = 2;
/**
 * The plan of ONE text on ONE layout. va = 'top' | 'center' | 'bottom'; s, e = its data rows (inclusive); m = the
 * measures at each width of this layout: [{ pitch (row + gap px), old: { top, bot }, now: { top, bot }, need (rows) }]
 * with top / bot = the words' top / bottom in px from the block's top (old html / native html, same block place).
 * -> { shift (rows the block moves down), need, ins: [{ L (insert after this row), k (rows), grow (the text grows) }] }
 */
// m[i].up / m[i].down (optional) = the ROOM the words may move into, px: (room to the nearest thing above / below in
// their columns, the card edge or the section edge) - 24px (the save check's smallest room); half of it toward
// another text that may move too. Never less than 2px. Without them the words never move more than 2px.
// shift (optional): the rows the block moves down, given (its row partners move: partnerShifts below).
// noStretch: the text runs past its card's last row in the data, so a row Squarespace stretches for its words may lie
// OUTSIDE the card (Wellness Biologic / Aesthetics "What the research says" cards, 3 Dec 2026: no insertion was planned,
// the words came 4px from the card's bottom): the stretch is not counted.
export function planText({ va = 'top', s, e, m, shift: forced = null, noStretch = false }) {
  const ok = (m ?? []).filter((x) => x && x.pitch > 0 && x.old && x.now);
  const need = Math.max(1, ...ok.map((x) => x.need ?? 1));
  const up = (x) => Math.max(TOL, x.up ?? TOL); const down = (x) => Math.max(TOL, x.down ?? TOL);
  const rowsOf = (px, pitch) => Math.max(0, Math.ceil(px / pitch - 1e-6));
  const rowIn = (px, pitch) => Math.max(0, Math.floor((px - 1) / pitch)); // the row (from s) that holds px
  const clampL = (L) => Math.min(e, Math.max(s - 1, L));
  if (!ok.length) return { shift: 0, need, ins: [] };
  if (va === 'bottom') {
    // bottom-aligned: the words keep their bottom; words taller than before rise -> rows inserted ABOVE them
    const k = Math.max(0, ...ok.map((x) => rowsOf(x.old.top - x.now.top - up(x), x.pitch)));
    const L = clampL(Math.min(...ok.map((x) => s + rowIn(x.old.top + 1, x.pitch) - 1)));
    const k2 = Math.max(0, ...ok.map((x) => rowsOf(x.now.bot - x.old.bot - down(x), x.pitch)));
    return { shift: 0, need, ins: [...(k > 0 ? [{ L, k, grow: true }] : []), ...(k2 > 0 ? [{ L: e, k: k2, grow: true }] : [])] };
  }
  if (va === 'center') {
    // centred: k rows more under it move its words down k/2 rows; everything under it moves k rows
    const k = Math.max(0, ...ok.map((x) => Math.max(rowsOf(2 * (x.old.top - x.now.top - up(x)), x.pitch), rowsOf(2 * (x.now.bot - x.old.bot - down(x)), x.pitch))));
    return { shift: 0, need, ins: k > 0 ? [{ L: e, k, grow: true }] : [] };
  }
  // top-aligned (the default): the block moves down whole rows so its words stay where they were: of the shifts that
  // keep every width's words no higher than its room allows, the one that moves them least ...
  const maxUp = Math.max(0, ...ok.map((x) => x.old.top - x.now.top));
  let shift = 0; let best = Infinity;
  if (Number.isFinite(forced)) shift = forced;
  else for (let sh = 0; sh <= Math.ceil(maxUp / Math.min(...ok.map((x) => x.pitch))) + 1; sh++) {
    const d = ok.map((x) => sh * x.pitch - (x.old.top - x.now.top)); // + = the words go lower
    if (ok.some((x, i) => -d[i] > up(x))) continue;
    const worst = Math.max(...d.map(Math.abs)); if (worst < best - 0.5) { best = worst; shift = sh; }
  }
  // ... the block holds the rows its words need at the FIRST width (1440 desktop / 390 phone), no empty rows under them
  // (a block with its own background keeps its rows). At the narrower widths of the same layout (1280 / 1024, 360) the
  // native sizes do not shrink like the old vw sizes: there Squarespace itself stretches the block's rows (its rows are
  // "at least" rows), so everything under the block moves with the words. Planning rows for 1024 made the 1440 page
  // full of empty rows (Wellness Locations, 3 Dec 2026: cards twice as tall).
  // A text whose OLD words were already taller than its data rows (Squarespace stretched the row for it) keeps its rows
  // while its new words are not taller than the old ones (+2px): the row stretches as before. Planning the extra rows
  // made a 1-row tag pill 2-3 rows tall (Wellness Aesthetics phones, 3 Dec 2026: a pill over 40px tall is a "box" to
  // the save check, so its 14px tag became "3px from its box's edge").
  const own = e - s + 1; const x0 = ok[0];
  const stretchedBefore = Number.isFinite(x0.oldNeedPx) && Number.isFinite(x0.needPx) && x0.oldNeedPx > own * x0.pitch - (x0.gap ?? 0) + 0.5 && x0.needPx <= x0.oldNeedPx + TOL;
  const rows = stretchedBefore ? own : x0.filled ? Math.max(x0.need ?? 1, e - (s + shift) + 1) : (x0.need ?? 1);
  // ... and where the words then end lower than their room allows (less the stretch), a row insertion under the block
  const k = Math.max(0, ...ok.map((x) => {
    const stretch = noStretch ? 0 : Math.max(0, (x.needPx ?? 0) - (rows * x.pitch - (x.gap ?? 0)));
    return rowsOf(x.now.bot + shift * x.pitch - x.old.bot - stretch - down(x), x.pitch);
  }));
  const L = s + shift + rows - 1;
  return { shift, need: rows, exact: true, ins: k > 0 ? [{ L, k, grow: false }] : [] };
}

/**
 * ROW PARTNERS MOVE TOGETHER (3 Dec 2026, Wellness FDA s4: a "—" marker and its list text start on the same row, side
 * by side; the marker's words rose 6px at 1024 and it moved down a row, the text did not, and the row insertions under
 * them then split the list: the line between two items ended UNDER the next item's text, "8px over (line)").
 * Top-aligned planned texts that start on the same data row with a shared column are one group; each takes
 * the group's biggest shift. blocks = [{ id, s, e, hidden? }], plans = { id: planText(...) }. -> { id: shift } (only the
 * texts whose shift changes; plan them again with planText({ ..., shift }))
 */
export function partnerShifts(blocks, plans) {
  const top = blocks.filter((b) => plans[b.id]?.exact && !b.hidden);
  const root = new Map(top.map((b) => [b.id, b.id]));
  const find = (id) => { while (root.get(id) !== id) id = root.get(id); return id; };
  for (const a of top) for (const b of top) if (a !== b && a.s.y === b.s.y && b.s.x <= a.e.x && b.e.x >= a.s.x) root.set(find(a.id), find(b.id));
  const most = new Map(); for (const b of top) most.set(find(b.id), Math.max(most.get(find(b.id)) ?? 0, plans[b.id].shift ?? 0));
  const out = {}; for (const b of top) { const m = most.get(find(b.id)); if (m > (plans[b.id].shift ?? 0)) out[b.id] = m; }
  return out;
}

/**
 * TAG PILLS (3 Dec 2026, Wellness Aesthetics / Integrative / Biologic). A pill = a text block lying EXACTLY on a shape
 * block (same columns and rows). The old tags were 9-11px with an inline "white-space:nowrap"; the native style is
 * bigger (Paragraph 3 / Monospace have no smaller size), so the words wrapped, the row step grew the pill 1-3 rows, a
 * pill over 40px tall is a "box" to the save check, and its tag was "2-6px from its box's edge" or broke ("Exosomes").
 * Now: a pill keeps its rows (Squarespace stretches the row when the one line is taller), and where its words no
 * longer fit on ONE line (they did before) the pill and its text get the columns they need; the blocks to their right
 * in the same rows (the next pills) move right. When that runs past the grid (or a block reaches into other rows),
 * nothing is widened (listed). blocks = [{ id, s, e, kind, hidden? }] of one layout.
 * -> { pills: { textId: shapeId } }
 */
export function pillsOf(blocks, ids) {
  const out = {};
  for (const id of ids) {
    const t = blocks.find((b) => b.id === id); if (!t || t.hidden) continue;
    const p = blocks.find((b) => b !== t && !b.hidden && /shape/i.test(b.kind ?? '') && b.s.x === t.s.x && b.e.x === t.e.x && b.s.y === t.s.y && b.e.y === t.e.y);
    if (p) out[id] = p.id;
  }
  return out;
}
/** Were the old words ONE line at the layout's first width? m = its measures (oldOneLine / oldBoxW). */
export const oneLineBefore = (m) => { const x = (m ?? []).find((q) => q?.oldOneLine != null && q.oldBoxW != null); return !!x && x.oldOneLine <= x.oldBoxW + 1; };
/** The text blocks (of textBlocks) that lie exactly on a shape on the desktop or phone layout: Set of ids. */
export function pillTexts(texts) {
  const out = new Set();
  for (const t of texts) for (const key of ['desktop', 'mobile']) {
    const L = t.g.layout?.[key]; if (!L?.start || L.visible === false) continue;
    const same = (g) => g !== t.g && /shape/i.test(String(g.content?.definitionName ?? g.content?.value?.definitionName ?? '')) && g.layout?.[key]?.visible !== false
      && ['start', 'end'].every((k) => g.layout?.[key]?.[k]?.x === L[k].x && g.layout?.[key]?.[k]?.y === L[k].y);
    if ((t.s.fluidEngineContext?.gridContents ?? []).some(same)) out.add(t.id);
  }
  return out;
}
/**
 * The extra columns a pill text needs so its words stay on ONE line at every width (m = its measures; 0 = none). A
 * pill 40px or taller (rows = its data rows) is a box to the save check: it also keeps the side room it had (up to
 * 20px, phone 16px, less 1.5px).
 */
export function pillCols(m, rows = 1) {
  let k = 0;
  for (const x of m ?? []) {
    if (!(x?.oneLine > 0 && x.boxW > 0 && x.colPitch > 0)) continue;
    if (x.oldOneLine != null && x.oldBoxW != null && x.oldOneLine > x.oldBoxW + 1) continue; // it wrapped before too
    const boxy = x.pitch > 0 && rows * x.pitch - (x.gap ?? 0) >= 40;
    const side = boxy && x.oldOneLine != null ? Math.max(0, Math.min(x.px < 768 ? 16 : 20, (x.oldBoxW - x.oldOneLine) / 2 - 1.5)) : 0;
    const need = x.oneLine + 2 * side;
    if (need > x.boxW - 0.5) k = Math.max(k, Math.ceil((need - x.boxW + 2) / x.colPitch));
  }
  return k;
}
/**
 * Widen pills: want = { textId: k extra columns }, pills = pillsOf(...), maxX = the last column (desktop 24, phone 8).
 * -> { blocks (copies), widened: [{ id, k }], refused: [{ id, k, why }] }
 */
export function widenPills(blocks, want, pills, { maxX = 24 } = {}) {
  const B = blocks.map((b) => ({ ...b, s: { ...b.s }, e: { ...b.e } }));
  const by = new Map(B.map((b) => [b.id, b]));
  const widened = []; const refused = [];
  // the blocks to one side of the pill in its rows move only as far as they must (free columns first); blocks starting
  // on the same column (a pill and its text) move together. Left = the same on mirrored columns (1..maxX).
  const planSide = (t, p, k, left) => {
    const X = (b) => (left ? { s: maxX + 1 - b.e.x, e: maxX + 1 - b.s.x } : { s: b.s.x, e: b.e.x });
    const tx = X(t);
    if (tx.e + k > maxX) return { why: `no room in the row (columns 1-${maxX})` };
    const side = B.filter((b) => !b.hidden && b !== t && b !== p && X(b).s > tx.e && b.e.y >= t.s.y && b.s.y <= t.e.y).sort((a, b) => X(a).s - X(b).s);
    let edge = tx.e + k; const moves = new Map();
    for (const x0 of [...new Set(side.map((b) => X(b).s))]) {
      const col = side.filter((b) => X(b).s === x0); const sh = Math.max(0, edge - x0 + 1); let next = edge;
      for (const b of col) {
        if (sh > 0 && (b.s.y < t.s.y || b.e.y > t.e.y)) return { why: 'a block beside it reaches into other rows' };
        if (X(b).e + sh > maxX) return { why: `no room in the row (columns 1-${maxX})` };
        // only a block that MOVES pushes the ones after it (a still block may overlap others already: a title over a line)
        if (sh > 0) { moves.set(b, left ? -sh : sh); next = Math.max(next, X(b).e + sh); }
      }
      edge = next;
    }
    return { moves };
  };
  for (const id of Object.keys(want).filter((x) => want[x] > 0 && pills[x]).sort((a, b) => by.get(a).s.x - by.get(b).s.x)) {
    const t = by.get(id); const p = by.get(pills[id]); const k = want[id];
    // to the right first; when the row has no room there, to the left (Wellness Aesthetics s5: the last pill at column 24)
    const r = planSide(t, p, k, false); const l = r.moves ? null : planSide(t, p, k, true);
    const ok = r.moves ? r : l?.moves ? l : null;
    if (!ok) { refused.push({ id, k, why: `${r.why}; left: ${l.why}` }); continue; }
    for (const [b, sh] of ok.moves) { b.s.x += sh; b.e.x += sh; }
    if (ok === r) { t.e.x += k; p.e.x += k; } else { t.s.x -= k; p.s.x -= k; }
    widened.push({ id, k, side: ok === r ? 'right' : 'left' });
  }
  return { blocks: B, widened, refused };
}

/**
 * ROW GROUPS (3 Dec 2026, Wellness FDA s4 lists): a planned text and the blocks that START ON ITS ROW right beside it
 * (a shared column: a "—" marker text, a number circle) are one group; a block around the text's columns
 * (its card / pill) or taller than the text is not. When one of a group is moved by a row insertion ("under" a text
 * that grew), the whole group moves: before, the marker or the number stayed above the list line while its text went
 * under it (the item's words lie under different texts' words). -> [[ids]] (groups of 2 or more)
 */
export function rowGroups(blocks, ids) {
  const planned = new Set(ids); const live = blocks.filter((b) => !b.hidden);
  const root = new Map(live.map((b) => [b.id, b.id]));
  const find = (id) => { while (root.get(id) !== id) id = root.get(id); return id; };
  for (const a of live) if (planned.has(a.id)) for (const b of live) {
    if (b === a || b.s.y !== a.s.y || b.s.x > a.e.x || b.e.x < a.s.x) continue;
    if (!planned.has(b.id) && (b.e.y > a.e.y || (b.s.x <= a.s.x && b.e.x >= a.e.x))) continue;
    root.set(find(b.id), find(a.id));
  }
  const by = new Map(); for (const b of live) { const r = find(b.id); by.set(r, [...(by.get(r) ?? []), b.id]); }
  return [...by.values()].filter((g) => g.length > 1);
}

/**
 * The plans of ONE layout (desktop or phone) on its blocks. blocks = [{ id, s: { x, y }, e: { x, y }, hidden? }] (data
 * coordinates, inclusive ends); plans = { id: planText(...) }; below = { id: [ids of blocks whose words lie wholly
 * BELOW this text's old words, in its columns] } (they share rows in the data; they move with the text).
 * Insertions bottom-most first; insertions on the same row share one (cards side by side stay equal). For an insertion
 * after row L of k rows: a block that starts below L moves down; a card AROUND the text grows (it never moves away from
 * its text); a block over the line grows; a block whose words lie below the text's words moves.
 * Never fewer rows; a text never leaves its card. -> { blocks (copies), added (section rows), grown: [{ id, from, to, shift, inserted }] }
 */
export function growLayout(blocks, plans, { rows = null, below = {}, cards: seen = {} } = {}) {
  const B = blocks.map((b) => ({ ...b, s: { ...b.s }, e: { ...b.e } }));
  const byId = new Map(B.map((b) => [b.id, b]));
  const ids = Object.keys(plans).filter((id) => byId.has(id) && !byId.get(id).hidden);
  const orig = new Map(B.map((b) => [b.id, { s: { ...b.s }, e: { ...b.e } }]));
  const around = (c, t) => c.s.x <= t.s.x && c.e.x >= t.e.x && c.s.y <= t.s.y && c.e.y >= t.e.y;
  // a CARD = a picture / shape / code box around the text in the data (another TEXT block over the same rows is no
  // card: Wellness Research s3, a link whose rows held a label above it)
  const boxy = (b) => !!b.kind && !/html|text/i.test(b.kind);
  // its card: a box around it in the data, or a box whose drawn area holds its words (seen)
  const cardOf = (c, tid) => boxy(c) && (around(orig.get(c.id), orig.get(tid)) || (seen[tid] ?? []).includes(c.id));
  const info = new Map(ids.map((id) => { const b = byId.get(id); return [id, { id, from: b.e.y - b.s.y + 1, to: 0, shift: plans[id].shift ?? 0, inserted: 0 }]; }));
  // 1. the words keep their place: shifts first (the insertions below compare the shifted rows)
  //    a small block that starts on the text's first row INSIDE the text's data place (an icon beside its words, the
  //    words kept clear of it by the block's side padding) rides with the text (Wellness Locations: the clock icon)
  const planned = new Set(ids);
  const groups = rowGroups(blocks, ids); const groupOf = new Map(groups.flatMap((g) => g.map((id) => [id, g])));
  const rode = new Map(); // a block that is not planned rides once, with the biggest shift of its texts
  const ride = (b, sh) => { const d = sh - (rode.get(b.id) ?? 0); if (d > 0) { b.s.y += d; b.e.y += d; rode.set(b.id, sh); } };
  for (const id of ids) {
    const t = byId.get(id); const sh = plans[id].shift ?? 0; if (sh <= 0) continue;
    const o = orig.get(id);
    for (const b of B) {
      const ob = orig.get(b.id);
      if (b === t || planned.has(b.id) || b.hidden) continue;
      // its row group (a number circle beside it) or a small block inside its place (an icon)
      if ((groupOf.get(id) ?? []).includes(b.id)) { ride(b, sh); continue; }
      if (/html|text/i.test(b.kind ?? '') || ob.s.y !== o.s.y || ob.s.x < o.s.x || ob.e.x > o.e.x || ob.e.y > o.e.y) continue;
      ride(b, sh);
    }
    t.s.y += sh; t.e.y = Math.max(t.e.y, t.s.y);
  }
  // 2. insertions, bottom-most first; the same row = one insertion of the most rows any text there needs
  const all = ids.flatMap((id) => (plans[id].ins ?? []).filter((x) => x.k > 0).map((x) => ({ id, ...x })));
  let added = 0; const cardNeed = new Map(); // card id -> [{ v: the row it must end on, tid: its text }]
  // a card's needed end row MOVES WITH ITS TEXT through every later insertion (3 Dec 2026, Wellness About phone: the
  // needed end was kept in the rows of ITS insertion; the insertions above then moved the card and its text down 2-5
  // rows, so the card ended on its text's last row: "3-5px from its box's edge")
  const needOf = (cid) => Math.max(0, ...(cardNeed.get(cid) ?? []).map((n) => n.v));
  const snap = () => new Map([...cardNeed.values()].flat().map((n) => [n.tid, byId.get(n.tid).s.y]));
  const follow = (before) => { for (const list of cardNeed.values()) for (const n of list) n.v += byId.get(n.tid).s.y - before.get(n.tid); };
  for (const L of [...new Set(all.map((x) => x.L))].sort((a, b) => b - a)) {
    const here = all.filter((x) => x.L === L); const k = Math.max(...here.map((x) => x.k));
    const src = new Set(here.map((x) => x.id)); const grows = new Set(here.filter((x) => x.grow).map((x) => x.id));
    const under = new Set(here.flatMap((x) => below[x.id] ?? []).filter((id) => !src.has(id)));
    // a block under the grown text moves with its whole row group (rowGroups), and with the small blocks right beside it
    // inside its rows (Wellness About phone: the map pin beside "Licensed in ..." stayed, the text moved 3 rows)
    for (const id of [...under]) for (const m of groupOf.get(id) ?? []) if (!src.has(m)) under.add(m);
    for (let grew = true; grew;) {
      grew = false;
      for (const id of [...under]) {
        const X = byId.get(id); if (!X) continue;
        for (const b of B) {
          if (src.has(b.id) || under.has(b.id) || b.hidden || here.some((x) => cardOf(b, x.id))) continue;
          if (b.s.y >= X.s.y && b.e.y <= X.e.y && b.s.x <= X.e.x + 1 && b.e.x >= X.s.x - 1) { under.add(b.id); grew = true; }
        }
      }
    }
    const cards = new Set(B.filter((c) => !src.has(c.id) && !under.has(c.id) && here.some((x) => cardOf(c, x.id))).map((c) => c.id));
    const was = snap();
    for (const b of B) {
      if (src.has(b.id)) { if (grows.has(b.id) || b.e.y > L) b.e.y += k; continue; } // the text itself: its start stays
      // a card around the text grows, never moves off it; a card the text's new rows run past ends k rows past them
      // (Wellness Telehealth: the text ran past its green card's last row, "sits across its box's edge" 328px)
      // (that card is made longer in step 4 by a row insertion of its own, so the blocks under it move: Wellness About
      // phone, a card stretched over the next card's text)
      if (cards.has(b.id)) {
        if (b.e.y >= L) b.e.y += k;
        else for (const x of here.filter((q) => cardOf(b, q.id))) { const list = cardNeed.get(b.id) ?? []; list.push({ v: L + k + Math.max(0, orig.get(b.id).e.y - orig.get(x.id).e.y), tid: x.id, fresh: true }); cardNeed.set(b.id, list); }
        continue;
      }
      if (b.s.y > L || under.has(b.id)) { b.s.y += k; b.e.y += k; continue; }
      if (b.e.y > L) b.e.y += k;
    }
    for (const list of cardNeed.values()) for (const n of list) if (n.fresh) { delete n.fresh; was.set(n.tid, byId.get(n.tid).s.y); }
    follow(was);
    for (const x of here) info.get(x.id).inserted = Math.max(info.get(x.id).inserted, k);
    added += k;
  }
  // 3. every planned text holds the rows its words need (else Squarespace stretches its rows and moves the whole
  //    row band): it takes the empty rows under it; where a block of its columns is in the way, rows are inserted
  //    under the text first (bottom-most first), so a text block never runs over the block under it
  for (const id of [...ids].sort((a, b) => byId.get(b).e.y - byId.get(a).e.y)) {
    const t = byId.get(id); const want = t.s.y + (plans[id].need ?? 1) - 1;
    if (plans[id].exact && want < t.e.y) t.e.y = want; // no empty rows under its words
    if (want > t.e.y) {
      const L = t.e.y;
      const inWay = B.some((b) => b !== t && !b.hidden && !cardOf(b, id) && b.s.x <= t.e.x && b.e.x >= t.s.x && b.s.y > L && b.s.y <= want);
      if (inWay) {
        const k = want - L; const was = snap();
        for (const b of B) {
          if (b === t) continue;
          if (cardOf(b, id)) { if (b.e.y >= L) b.e.y += k; continue; }
          if (b.s.y > L) { b.s.y += k; b.e.y += k; } else if (b.e.y > L) b.e.y += k;
        }
        follow(was);
        info.get(id).inserted += k; added += k;
      }
      t.e.y = want;
    }
    info.get(id).to = t.e.y - t.s.y + 1;
  }
  // 4. a card ends at least as many rows under its text as before (the text's rows may now run past the card's end)
  for (const id of [...ids].sort((a, b) => byId.get(b).e.y - byId.get(a).e.y)) {
    const t = byId.get(id); const ot = orig.get(id);
    for (const c of B) {
      const oc = orig.get(c.id);
      if (c === t || c.hidden || !cardOf(c, id)) continue;
      const k = Math.max(t.e.y + Math.max(0, oc.e.y - ot.e.y), needOf(c.id)) - c.e.y; if (k <= 0) continue;
      const L = c.e.y; const was = snap();
      for (const b of B) {
        if (b === t) continue;
        if (b === c || cardOf(b, id)) { if (b.e.y >= L) b.e.y += k; continue; }
        if (b.s.y > L) { b.s.y += k; b.e.y += k; } else if (b.e.y > L) b.e.y += k;
      }
      follow(was);
      info.get(id).inserted += k; added += k;
    }
  }
  const last = Math.max(-1, ...B.map((b) => b.e.y));
  if (rows != null && last + 1 > rows + added) added = last + 1 - rows;
  return { blocks: B, added, grown: [...info.values()].filter((g) => g.to !== g.from || g.shift || g.inserted) };
}

// HISTORY, NO LONGER DONE (see W2 A below): THE MARGIN-TOP BECAME THE BLOCK'S OWN TOP PADDING (3 Dec 2026, Wellness). The old writers placed nearly every text
// with an inline margin-top (its exact place under the row line). The native form of that place is the text block's
// own padding (Design: background ON, fully see-through; Squarespace applies a text block's padding only then), the
// same native setting these pages already use for side room (recipes/card-text-padding.mjs, CURRENT-METHODS "Small
// job details"). Padding is in % of the block's width, like the old vw margins: the words stay where they were at
// 1440 and nearly so at every width; what is left over on phones is whole rows (planText). Rounding a margin to whole
// rows moved texts up to a row and broke icon / text / line groups (Wellness Locations, first rebuild).
// W2 A (work order 3, owner D5, 3 Dec 2026): risePad, paddedFromMargin and padCss are REMOVED. They turned an old
// margin into a see-through background with padding (hidden padding). The old margin is whole grid rows now.

// ---------------------------------------------------------------- the page (browser)
/** In the page: the site's text style sizes at this width (sample elements in a native text block). */
function siteSizesInPage() {
  const host = document.querySelector('.fe-block .sqs-html-content'); if (!host) return null;
  const box = document.createElement('div'); box.className = 'sqs-html-content';
  box.innerHTML = '<h1>Aa</h1><h2>Aa</h2><h3>Aa</h3><h4>Aa</h4><p class="sqsrte-large">Aa</p><p>Aa</p><p class="sqsrte-small">Aa</p><pre><code>Aa</code></pre>';
  host.parentElement.appendChild(box);
  const out = {};
  for (const [k, sel] of [['h1', 'h1'], ['h2', 'h2'], ['h3', 'h3'], ['h4', 'h4'], ['p1', 'p.sqsrte-large'], ['p2', 'p:not([class])'], ['p3', 'p.sqsrte-small'], ['mono', 'pre code']]) {
    const cs = getComputedStyle(box.querySelector(sel)); out[k] = { fs: Math.round(parseFloat(cs.fontSize) * 10) / 10, ff: cs.fontFamily.split(',')[0].replace(/"/g, '') };
  }
  box.remove(); return out;
}

/**
 * In the page: every listed block's elements' sizes (shown blocks only), its grid numbers and where its WORDS are
 * (top / bot px from the block's top: the text elements' boxes, without their margins). rects: also every block's
 * words / box in page px (for "which blocks lie below a text").
 */
function measureInPage({ ids, swap, rects = false, pads = null }) {
  const res = {};
  // the words: top / bottom of the text elements (their boxes), left / right of the letters themselves (a pill's
  // text block may be wider than its pill: Wellness Aesthetics tags)
  const wordsOf = (hc) => {
    const r = [...hc.children].map((c) => c.getBoundingClientRect()).filter((q) => q.height > 0 && q.width > 0); if (!r.length) return null;
    // the letters as the save check sees them: each text line's box cut to its paragraph's box
    const ws = []; const tw = document.createTreeWalker(hc, NodeFilter.SHOW_TEXT); let n;
    while ((n = tw.nextNode())) {
      if (!n.textContent.trim()) continue; let lb = n.parentElement; while (lb && getComputedStyle(lb).display.startsWith('inline')) lb = lb.parentElement;
      const l = lb ? lb.getBoundingClientRect() : null; const rg = document.createRange(); rg.selectNodeContents(n);
      for (const q of rg.getClientRects()) if (q.width > 1) ws.push({ left: q.left, right: q.right, top: Math.max(q.top, l?.top ?? -1e9), bottom: Math.min(q.bottom, l?.bottom ?? 1e9) });
    }
    if (!ws.length) return { T: Math.min(...r.map((q) => q.top)), B: Math.max(...r.map((q) => q.bottom)) };
    return { T: Math.min(...ws.map((q) => q.top)), B: Math.max(...ws.map((q) => q.bottom)), L: Math.min(...ws.map((q) => q.left)), R: Math.max(...ws.map((q) => q.right)) };
  };
  let all = null; const room = {};
  if (rects) {
    all = {}; const info = {}; const phone = innerWidth < 768;
    for (const fe of document.querySelectorAll('section[data-section-id] .fe-block')) {
      const id = ([...fe.classList].find((c) => c.startsWith('fe-block-')) ?? '').slice(9); const q = fe.getBoundingClientRect();
      if (!id || !q.height || getComputedStyle(fe).display === 'none') continue;
      // what the eye (and the save check) sees: a text's words, a line's drawn line, a button's button, a picture's picture
      const hc = fe.querySelector('.sqs-html-content'); const w = hc ? wordsOf(hc) : null;
      const vis = fe.querySelector('hr, .sqs-block-button-element, [class*="sqs-button-element--"], img');
      const v = w ? { L: w.L ?? q.left, R: w.R ?? q.right, T: w.T, B: w.B } : (vis && vis.getBoundingClientRect().height ? vis.getBoundingClientRect() : q);
      all[id] = { L: v.left ?? v.L, R: v.right ?? v.R, T: (v.top ?? v.T) + scrollY, B: (v.bottom ?? v.B) + scrollY, ...(hc ? {} : { box: true }) };
      const sec = fe.closest('section[data-section-id]'); const sq = sec.getBoundingClientRect();
      const words = !!fe.innerText.trim() || !!fe.querySelector('hr');
      const shape = !words && !!fe.querySelector('.sqs-shape-block-outer-container, svg.sqs-shape');
      // the save check's smallest room to it: text / button / line 14px (block-gap), a card shape 20px (phone 16px),
      // anything else 3px (an overlap)
      info[id] = { text: !!hc, sec: sec.getAttribute('data-section-id'), sT: sq.top + scrollY, sB: sq.bottom + scrollY, thr: words ? 14 : shape ? (phone ? 16 : 20) : 3 };
    }
    // the ROOM around each listed text's words (old html): to the nearest thing above / below in its columns, its card's
    // edge (a non-text block around its words) and the section's edge (24px), each less the save check's smallest room
    // to it (+2px); toward another listed text (it may move too) only half of it
    // M: a few px of safety (the row stretch at 1024px is not exact to the pixel: Wellness Healthy Aging 13px vs 14)
    const moving = new Set(ids); const M = 6;
    for (const id of ids) {
      const a = all[id]; if (!a) continue; let up = a.T - info[id].sT - 24 - M; let down = info[id].sB - a.B - 24 - M;
      for (const [bid, b] of Object.entries(all)) {
        if (bid === id || info[bid].sec !== info[id].sec || Math.min(a.R, b.R) - Math.max(a.L, b.L) <= 10) continue;
        const half = moving.has(bid) ? 0.5 : 1; const thr = info[bid].thr + M;
        if (!info[bid].text && b.L <= a.L + 2 && b.R >= a.R - 2 && b.T <= a.T + 2 && b.B >= a.B - 2) { up = Math.min(up, a.T - b.T - thr); down = Math.min(down, b.B - a.B - thr); }
        else if (b.B <= a.T + 2) up = Math.min(up, (a.T - b.B - thr) * half);
        else if (b.T >= a.B - 2) down = Math.min(down, (b.T - a.B - thr) * half);
      }
      room[id] = { up: Math.round(up), down: Math.round(down) };
    }
  }
  const tracks = new Map();
  const gridOf = (fe) => {
    const g = fe.parentElement; if (tracks.has(g)) return tracks.get(g);
    const cs = getComputedStyle(g); const t = cs.gridTemplateRows.split(' ').map(parseFloat).filter(Number.isFinite);
    const cnt = new Map(); for (const v of t) { const r = Math.round(v * 10) / 10; cnt.set(r, (cnt.get(r) ?? 0) + 1); }
    const row = [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
    // the column pitch (column + gap; the most common column width, the outer gutter columns differ)
    const cc = new Map(); for (const v of cs.gridTemplateColumns.split(' ').map(parseFloat).filter(Number.isFinite)) { const r = Math.round(v * 10) / 10; cc.set(r, (cc.get(r) ?? 0) + 1); }
    const col = [...cc.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
    const v = { row, gap: parseFloat(cs.rowGap) || 0, colPitch: col + (parseFloat(cs.columnGap) || 0) }; tracks.set(g, v); return v;
  };
  for (const id of ids) { const fe = document.querySelector(`.fe-block-${CSS.escape(id)}`); if (fe) gridOf(fe); } // all grids BEFORE any swap
  for (const id of ids) {
    const fe = document.querySelector(`.fe-block-${CSS.escape(id)}`);
    if (!fe || getComputedStyle(fe).display === 'none' || !fe.getBoundingClientRect().height) { res[id] = null; continue; }
    const hc = fe.querySelector('.sqs-html-content'); if (!hc) { res[id] = null; continue; }
    // the old first element's margin-top and the base of a % padding (the block's text width), before any swap
    const first = hc.firstElementChild; const mt = first ? parseFloat(getComputedStyle(first).marginTop) || 0 : 0; const pw = hc.parentElement.clientWidth;
    // SIDE ROOM in a box (a card / pill shape whose drawn area holds the block's words): the save check wants 20px
    // (phone 16px) between words and the box side; the native words may be wider than the old ones
    const sideOf = () => {
      const ws = []; const tw0 = document.createTreeWalker(hc, NodeFilter.SHOW_TEXT); let n0;
      while ((n0 = tw0.nextNode())) { if (!n0.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n0); for (const q of rg.getClientRects()) if (q.width > 1) ws.push(q); }
      if (!ws.length) return null;
      const W = { L: Math.min(...ws.map((q) => q.left)), R: Math.max(...ws.map((q) => q.right)), T: Math.min(...ws.map((q) => q.top)), B: Math.max(...ws.map((q) => q.bottom)) };
      let side = null;
      for (const sh of fe.parentElement.querySelectorAll(':scope > .fe-block')) {
        if (sh === fe || sh.innerText.trim() || !sh.querySelector('.sqs-shape-block-outer-container, svg.sqs-shape')) continue;
        const b = sh.getBoundingClientRect(); if (getComputedStyle(sh).display === 'none' || b.width < 40 || b.height < 40) continue;
        if (b.left <= W.L + 2 && b.right >= W.R - 2 && b.top <= W.T + 2 && b.bottom >= W.B - 2) { const g = Math.min(W.L - b.left, b.right - W.R); side = side == null ? g : Math.min(side, g); }
      }
      return side;
    };
    if (swap?.[id] != null) hc.innerHTML = swap[id];
    if (pads?.[id]) hc.style.padding = pads[id];
    const side = sideOf();
    // words past their block's side (spill, the save check counts > 6px) and words near the page's side (< 16px)
    const reach = (() => {
      const ws = []; const tw1 = document.createTreeWalker(hc, NodeFilter.SHOW_TEXT); let n1;
      while ((n1 = tw1.nextNode())) { if (!n1.textContent.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n1); for (const q of rg.getClientRects()) if (q.width > 1) ws.push(q); }
      if (!ws.length) return {};
      const L = Math.min(...ws.map((q) => q.left)); const R = Math.max(...ws.map((q) => q.right)); const b = fe.getBoundingClientRect(); const VW = document.documentElement.clientWidth;
      return { spill: Math.max(0, R - b.right, b.left - L), edge: b.width >= VW - 4 ? null : Math.min(L, VW - R) };
    })();
    // ONE LINE: the words' width on one line (a tag pill must not wrap) and the room for them in the block
    const oneLine = (() => {
      const c = hc.cloneNode(true); c.style.cssText = 'position:absolute;left:-9999px;top:0;width:max-content;padding:0;';
      for (const el of c.querySelectorAll('*')) el.style.whiteSpace = 'nowrap';
      hc.parentElement.appendChild(c); const wd = c.getBoundingClientRect().width; c.remove(); return Math.ceil(wd * 10) / 10;
    })();
    const hcs = getComputedStyle(hc); const boxW = Math.round((hc.clientWidth - parseFloat(hcs.paddingLeft) - parseFloat(hcs.paddingRight)) * 10) / 10;
    const broken = [];
    [...hc.querySelectorAll('h1,h2,h3,h4,p,pre')].forEach((el, k) => {
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let nd;
      while ((nd = tw.nextNode())) for (const m of nd.textContent.matchAll(/[^\s\-‐‑–—]{2,}[\-‐–—]?/g)) {
        const wr = document.createRange(); wr.setStart(nd, m.index); wr.setEnd(nd, m.index + m[0].length);
        if (new Set([...wr.getClientRects()].filter((q) => q.width > 1).map((q) => Math.round(q.top / 6))).size > 1) { if (!broken.includes(k)) broken.push(k); }
      }
    });
    const els = [...hc.querySelectorAll('h1,h2,h3,h4,p,pre')].map((e) => { const x = e.tagName === 'PRE' ? (e.querySelector('code') ?? e) : e; return Math.round(parseFloat(getComputedStyle(x).fontSize) * 10) / 10; });
    // (the text box's own padding is inside its rect already: only the boxes around it add)
    let pad = 0; for (let n = hc.parentElement; n && n !== fe; n = n.parentElement) { const c = getComputedStyle(n); pad += parseFloat(c.paddingTop) + parseFloat(c.paddingBottom) + parseFloat(c.borderTopWidth) + parseFloat(c.borderBottomWidth); }
    const r = hc.getBoundingClientRect(); const ft = fe.getBoundingClientRect().top; const w = wordsOf(hc);
    // a text block with its own visible background keeps its size (its box would change)
    const bg = getComputedStyle(fe.querySelector('.sqs-block') ?? fe).backgroundColor; const fa = /rgba\([^)]*,\s*([\d.]+)\)$/.exec(bg);
    const filled = bg !== 'transparent' && !(fa && Number(fa[1]) === 0);
    res[id] = { sizes: els, broken, side, oneLine, boxW, ...reach, need: Math.ceil(r.height + pad), mt, pw, ...gridOf(fe), ...(w ? { top: w.T - ft, bot: w.B - ft } : {}), ...(room[id] ?? {}), filled };
  }
  return all ? { blocks: res, rects: all } : res;
}

/**
 * The blocks whose words / box lie wholly BELOW a text's old words, in its columns (> 10px side by side), on one layout.
 * rects = { id: { L, R, T, B } } (page px, old html); texts = ids. -> { textId: [blockIds] }
 */
export function belowOf(rects, texts) {
  const out = {};
  for (const id of texts) {
    const a = rects[id]; if (!a) continue;
    out[id] = Object.entries(rects).filter(([bid, b]) => bid !== id && b.T >= a.B - TOL && Math.min(a.R, b.R) - Math.max(a.L, b.L) > 10).map(([bid]) => bid);
  }
  return out;
}

/**
 * The boxes (non-text blocks: card shapes, photos, code boxes) whose drawn area holds a text's old words, on one layout
 * (3 Dec 2026, Wellness Locations phone: the "Clinic hours" text ran one row past its card IN THE DATA, the old margin
 * kept its words inside, so the card was not seen as its card and did not grow). -> { textId: [boxIds] }
 */
export function cardsOf(rects, texts) {
  const out = {};
  for (const id of texts) {
    const a = rects[id]; if (!a) continue;
    out[id] = Object.entries(rects).filter(([bid, b]) => bid !== id && b.box && b.L <= a.L + 2 && b.R >= a.R - 2 && b.T <= a.T + 2 && b.B >= a.B - 2).map(([bid]) => bid);
  }
  return out;
}

async function loadAt(tab, site, page, width) {
  await tab.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await tab.goto(`${site}/${page === 'home' ? '' : page}?noredirect&nocache=${Date.now()}`, { waitUntil: 'load', timeout: 120000 });
  await tab.evaluate(async () => { await document.fonts.ready; });
  await tab.waitForTimeout(1200);
}

// ---------------------------------------------------------------- main
// every width the save check (quick.mjs) looks at, per layout; the first one of each = the style sizes
// 375 too (3 Dec 2026, Wellness Aesthetics: a text 15.9px from the page side at 375 only, the save check looks there)
export const LAYOUT_W = { d: [1440, 1280, 1024], m: [390, 375, 360] };

/** The text blocks of a page document: [{ sec (1-based grid section), sid, g (gridContents entry), id, html }]. */
export function textBlocks(doc) {
  const out = [];
  const secs = (doc.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
  secs.forEach((s, i) => { for (const g of s.fluidEngineContext.gridContents) { const v = g?.content?.value?.value; if (v && typeof v.html === 'string' && v.engine != null) out.push({ sec: i + 1, sid: s.id, s, g, id: String(g.content.value.id), html: v.html }); } });
  return out;
}

async function main() {
  const { pos, opts, bools } = parseArgs(process.argv.slice(2), { values: ['client', 'design'], bools: ['write', 'keep-font'] });
  const [site0, page] = pos;
  if (!site0 || !page) { console.log('node squarespace/recipes/native-text.mjs <site> <page urlId> [--client <id>] [--design <free-design.html>] [--write] [--keep-font]'); process.exit(2); }
  const site = site0.replace(/\/$/, '');
  const dir = opts.client ? path.join(TOOL, 'data', 'clients', opts.client, 'pages', 'native-text') : path.join(TOOL, 'data', 'native-text', new URL(site).hostname.split('.')[0]);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const { openSiteTab } = await import('../upload-image-data.mjs');
  const { pageDoc } = await import('../page-data-blocks.mjs');
  let doc; let job; const report = [];
  const { tab, close } = await openSiteTab(site);
  try {
    // 1. a FRESH page document + backup
    const j = await tab.evaluate(async (u) => { const r = await fetch(`${u}?format=json`, { credentials: 'include', cache: 'no-store' }); return r.ok ? r.json() : null; }, page === 'home' ? '/' : `/${page}`);
    const cid = j?.collection?.id; if (!cid) throw new Error(`no collection id for /${page}`);
    const d = await pacedEval(tab, pageDoc, { id: cid }); if (d.status !== 200) throw new Error(`page document HTTP ${d.status}`);
    doc = JSON.parse(d.text);
    const backup = path.join(dir, `${page}-before-${stamp}.json`); fs.writeFileSync(backup, d.text);
    say(`page ${page} (${cid}): backup ${path.relative(TOOL, backup)}`);
    const texts = textBlocks(doc);
    const styled = texts.filter((t) => inlineTextStyleFaults(t.html).length);
    say(`text blocks ${texts.length}, with inline text styles ${styled.length}`);
    if (!styled.length) { say('nothing to do: every text block is native'); return; }
    const ids = styled.map((t) => t.id);
    // 2. site sizes + current element sizes and words at every width the save check looks at
    const sty = {}; const now = {}; const old = {}; const rects = {};
    for (const px of [...LAYOUT_W.d, ...LAYOUT_W.m]) {
      await loadAt(tab, site, page, px);
      const lay = px < 768 ? 'm' : 'd';
      if (px === LAYOUT_W[lay][0]) {
        sty[lay] = await tab.evaluate(siteSizesInPage);
        if (!sty[lay]) throw new Error(`no native text block on /${page} to measure the site styles at ${px}`);
        const r = await tab.evaluate(measureInPage, { ids, swap: null, rects: true });
        old[px] = r.blocks; rects[lay] = r.rects; now[lay] = r.blocks;
      } else old[px] = (await tab.evaluate(measureInPage, { ids, swap: null, rects: true })).blocks;
    }
    say(`site styles 1440: ${Object.entries(sty.d).map(([k, v]) => `${k} ${v.fs}`).join(', ')}`);
    say(`site styles 390: ${Object.entries(sty.m).map(([k, v]) => `${k} ${v.fs}`).join(', ')}`);
    // 3. native html
    const fresh = {}; let notes = []; const twins = {};
    const keepFont = bools.has('keep-font');
    // W2 C (work order 3, owner answer 16, 3 Dec 2026): a phone copy is the VERY LAST choice and no default. Without
    // --phone-copies a block keeps ONE style for desktop and phone; a phone size more than 2px off is listed in the report.
    const phoneCopiesOn = bools.has('phone-copies');
    const designOf = (t, k, only) => { const d = {}; if (now.d[t.id] && only !== 'm') d.d = now.d[t.id].sizes[k]; if (now.m[t.id] && only !== 'd') d.m = now.m[t.id].sizes[k]; return d; };
    // WORDS MUST FIT (3 Dec 2026, Wellness: "Neurodevelopmental", an e-mail address broke over two lines at 1024px - the
    // native sizes do not shrink like the old vw sizes): an element whose word breaks at a width of its layout takes
    // the next SMALLER native style of its own kind (steps), and the page is measured again (at most 2 more rounds)
    const steps = {}; // `${id}|${layout d/m/both}|${k}` -> styles down
    const down = smallerStyle;
    const build = (t) => {
      notes = notes.filter((x) => x.id !== t.id); delete twins[t.id];
      // a block shown on BOTH layouts whose one native style is more than 2px off on the phone while another style fits
      // the phone: a phone TWIN (the page's own pattern: desktop-only block + phone-only copy), each with its own style
      const r0 = nativeHtml(t.html, (k, e) => nearestStyle(designOf(t, k), sty, e.key, { keepFont }).key);
      let split = false;
      if (phoneCopiesOn && now.d[t.id] && now.m[t.id]) {
        const rm = nativeHtml(t.html, (k, e) => nearestStyle(designOf(t, k, 'm'), sty, e.key, { keepFont }).key);
        split = r0.elements.some((e, k) => e.key !== rm.elements[k].key && Math.abs(nearestStyle(designOf(t, k), sty, e.from, { keepFont }).off.m ?? 0) > TOLERANCE_PX);
      }
      const make = (only) => nativeHtml(t.html, (k, e) => {
        const design = designOf(t, k, only);
        const ch0 = nearestStyle(design, sty, e.key, { keepFont });
        const n = Math.max(steps[`${t.id}|${only ?? 'both'}|${k}`] ?? 0, only ? 0 : Math.max(steps[`${t.id}|d|${k}`] ?? 0, steps[`${t.id}|m|${k}`] ?? 0));
        const key = down(ch0.key, n);
        const off = {}; for (const w of ['d', 'm']) if (Number.isFinite(design[w]) && Number.isFinite(sty[w]?.[key]?.fs)) off[w] = Math.round((sty[w][key].fs - design[w]) * 10) / 10;
        const fontChange = STYLES[key].family !== STYLES[e.key]?.family;
        const big = Object.entries(off).filter(([, v]) => Math.abs(v) > TOLERANCE_PX);
        if (big.length || fontChange || key !== e.key || n) notes.push({ id: t.id, sec: t.sec, k, from: e.key, to: key, design, off, fontChange, twin: only ?? null, fit: n || 0, text: String(e.text).replace(/<[^>]+>/g, '').slice(0, 50) });
        return key;
      });
      const r = split ? make('d') : make();
      fresh[t.id] = r;
      if (split) twins[t.id] = make('m');
      for (const x of [r, twins[t.id]].filter(Boolean)) if (inlineTextStyleFaults(x.html).length) throw new Error(`block ${t.id}: the native html still has inline styles (${inlineTextStyleFaults(x.html).join(', ')})`);
    };
    for (const t of styled) build(t);
    if (Object.keys(twins).length) say(`phone twins (another style fits the phone): ${Object.keys(twins).map((id) => id.slice(-6)).join(', ')}`);
    // 4. rows: the new html in the live page (not saved) at the same widths; the old and new WORDS of every text
    const swapFor = (w) => Object.fromEntries(Object.entries(fresh).map(([id, r]) => [id, (w === 'm' && twins[id] ? twins[id] : r).html]));
    // W2 A (owner D5, 3 Dec 2026: NO HIDDEN PADDING): the old margin-top becomes whole ROWS (planText); a block never gets
    // a see-through background with padding to push its words (before W2: paddedFromMargin / risePad / side padding).
    // Words that stay short of side room after the smaller styles are LISTED: place them by grid columns.
    const pillSet = pillTexts(styled);
    const lastSide = {}; const shortRoom = new Map(); const pads = null;
    let meas;
    for (let round = 1; round <= 4; round++) {
      meas = { d: {}, m: {} }; const broke = new Set();
      for (const px of [...LAYOUT_W.d, ...LAYOUT_W.m]) {
        await loadAt(tab, site, page, px);
        const lay = px < 768 ? 'm' : 'd';
        const nw = await tab.evaluate(measureInPage, { ids, swap: swapFor(lay), pads });
        for (const [id, x] of Object.entries(nw)) {
          const o = old[px]?.[id]; if (!x || !o) continue;
          (meas[lay][id] ??= []).push({ px, pitch: o.row + o.gap, gap: o.gap, need: rowsFor(x.need, x.row, x.gap), needPx: x.need, oldNeedPx: o.need, oneLine: x.oneLine, boxW: x.boxW, oldOneLine: o.oneLine, oldBoxW: o.boxW, colPitch: x.colPitch, filled: !!o.filled, ...(o.top != null && x.top != null ? { old: { top: o.top, bot: o.bot }, now: { top: x.top, bot: x.bot }, up: o.up, down: o.down } : {}) });
          // a word that did not break with the old html but breaks now
          // (a one-line TAG PILL gets columns instead of a smaller style: widenPills; its rounds stay free for the others)
          if (!(pillSet.has(id) && o.oneLine <= o.boxW + 1)) for (const k of x.broken ?? []) if (!(o.broken ?? []).includes(k)) broke.add(`${id}|${twins[id] ? lay : 'both'}|${k}`);
          // words closer to their box side than the save check allows (and closer than before): every element smaller;
          // when a smaller style did not give more room, the block is LISTED (W2 A: no side padding; grid columns place it)
          const room = px < 768 ? 16 : 20;
          // the save check: new when it was not there before (old room >= its limit) or got more than 2px worse; 2px of
          // safety (Wellness Aesthetics 1024: 20.x px here, 19px in the try)
          // (a tag pill gets the columns it needs instead: pillCols; side padding would wrap its words)
          if (!(pillSet.has(id) && o.oneLine <= o.boxW + 1) && x.side != null && o.side != null && x.side < room + 2 && (o.side >= room - 0.5 || x.side < o.side - TOLERANCE_PX)) {
            const was = lastSide[`${id}|${px}`];
            if (was != null && x.side <= was + 0.5) shortRoom.set(id, `${Math.round(x.side * 10) / 10}px from its box side at ${px}px (the check wants ${room}px)`);
            else for (let k = 0; k < (x.sizes ?? []).length; k++) broke.add(`${id}|${twins[id] ? lay : 'both'}|${k}`);
          }
          if (x.side != null) lastSide[`${id}|${px}`] = x.side;
          // words past their block (> 6px) or under 16px from the page side, where they were not before: smaller
          const nearPage = x.edge != null && o.edge != null && x.edge < 16 && (o.edge >= 16 || x.edge < o.edge - TOLERANCE_PX);
          const wasEdge = lastSide[`${id}|${px}|edge`];
          // a smaller style did not help (the words fill the block to the page side): LISTED (W2 A: no side padding)
          if (nearPage && wasEdge != null && x.edge <= wasEdge + 0.5 && x.pw > 0) shortRoom.set(id, `${Math.round(x.edge * 10) / 10}px from the page side at ${px}px (the check wants 16px)`);
          else if ((x.spill > 6 && !(o.spill > 6 - TOLERANCE_PX)) || nearPage) for (let k = 0; k < (x.sizes ?? []).length; k++) broke.add(`${id}|${twins[id] ? lay : 'both'}|${k}`);
          if (x.edge != null) lastSide[`${id}|${px}|edge`] = x.edge;
        }
      }
      if (!broke.size || round === 4) { if (broke.size) say(`words still breaking (or short of side room) after 3 rounds: ${[...broke].map((x) => x.split('|')[0].slice(-6)).join(', ')}`); break; }
      for (const key of broke) if (!shortRoom.has(key.split('|')[0])) steps[key] = (steps[key] ?? 0) + 1;
      const again = new Set([...broke].map((x) => x.split('|')[0]));
      say(`round ${round}: ${broke.size} element(s) with a broken word take the next smaller style; measuring again`);
      for (const t of styled.filter((x) => again.has(x.id))) build(t);
    }
    // 5. the job: html + places + section rows
    const sections = []; const planLog = {};
    const secAll = (doc.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
    secAll.forEach((s, i) => {
      const n = i + 1; const gc = s.fluidEngineContext.gridContents; const bp = s.fluidEngineContext.gridSettings.breakpointSettings;
      const entry = { n, id: s.id, blocks: [] }; const pl = {};
      for (const [lay, key] of [['d', 'desktop'], ['m', 'mobile']]) {
        const blocks0 = gc.filter((g) => g.layout?.[key]?.start).map((g) => ({ id: String(g.content.value.id), s: { ...g.layout[key].start }, e: { ...g.layout[key].end }, hidden: g.layout[key].visible === false, va: g.layout[key].verticalAlignment, kind: String(g.content.definitionName ?? g.content.value.definitionName ?? '') }));
        // tag pills keep their rows; a pill whose words no longer fit on one line gets the columns it needs (pillsOf)
        // (a pill = its old words were ONE line; a card text lying exactly on its card is no pill: Wellness Biologic s3)
        const pills = pillsOf(blocks0, blocks0.filter((b) => meas[lay][b.id] && oneLineBefore(meas[lay][b.id])).map((b) => b.id));
        const want = Object.fromEntries(Object.keys(pills).map((id) => { const b = blocks0.find((x) => x.id === id); return [id, pillCols(meas[lay][id], b.e.y - b.s.y + 1)]; }));
        const wp = widenPills(blocks0, want, pills, { maxX: bp[key].columns ?? (lay === 'd' ? 24 : 8) });
        for (const w of wp.widened) report.push(`s${n} ${lay === 'd' ? 'desktop' : 'phone'} ${w.id.slice(-6)}: TAG PILL ${w.k} column(s) wider to the ${w.side} (its words stay on one line); the blocks beside it moved`);
        for (const w of wp.refused) report.push(`s${n} ${lay === 'd' ? 'desktop' : 'phone'} ${w.id.slice(-6)}: TAG PILL needs ${w.k} more column(s), NOT widened: ${w.why}`);
        const blocks = wp.blocks;
        const plans = {};
        const seen = cardsOf(rects[lay] ?? {}, blocks.filter((b) => meas[lay][b.id]).map((b) => b.id));
        const pastCard = (b) => (seen[b.id] ?? []).some((cid) => { const c = blocks.find((x) => x.id === cid); return c && c.e.y < b.e.y; });
        for (const b of blocks) if (meas[lay][b.id] && !b.hidden) plans[b.id] = pills[b.id] ? { shift: 0, need: b.e.y - b.s.y + 1, exact: true, ins: [] } : planText({ va: b.va ?? 'top', s: b.s.y, e: b.e.y, m: meas[lay][b.id], noStretch: pastCard(b) });
        // row partners (a marker and its text on the same row) take the same shift (partnerShifts)
        for (const [id, sh] of Object.entries(partnerShifts(blocks, plans))) { const b = blocks.find((x) => x.id === id); plans[id] = planText({ va: b.va ?? 'top', s: b.s.y, e: b.e.y, m: meas[lay][id], shift: sh, noStretch: pastCard(b) }); }
        const r = growLayout(blocks, plans, { rows: bp[key].rows, below: belowOf(rects[lay] ?? {}, Object.keys(plans)), cards: cardsOf(rects[lay] ?? {}, Object.keys(plans)) });
        for (const [id, p] of Object.entries(plans)) planLog[`${lay} ${id}`] = { s: n, plan: p, m: meas[lay][id] };
        for (const g of r.grown) report.push(`s${n} ${lay === 'd' ? 'desktop' : 'phone'} ${g.id.slice(-6)}: ${g.from} -> ${g.to} rows (${[g.shift && `moved down ${g.shift} row(s): its words stay where they were`, g.inserted && `${g.inserted} row(s) INSERTED under it: blocks under it moved, its card grew`].filter(Boolean).join(', ') || 'its words need them'})`);
        if (r.added) { const rows = (bp[key].rows ?? 0) + r.added; entry[lay === 'd' ? 'desktopRows' : 'mobileRows'] = rows; }
        for (const b of r.blocks) { const o = blocks0.find((x) => x.id === b.id); if (o.s.y !== b.s.y || o.e.y !== b.e.y || o.s.x !== b.s.x || o.e.x !== b.e.x) (pl[b.id] ??= {})[lay] = [b.s.x + 1, b.e.x + 2, b.s.y + 1, b.e.y + 2]; }
      }
      for (const t of styled.filter((x) => x.sec === n)) (pl[t.id] ??= {}).html = fresh[t.id].html;
      const lines = (L) => [L.start.x + 1, L.end.x + 2, L.start.y + 1, L.end.y + 2];
      for (const t of styled.filter((x) => x.sec === n && twins[x.id])) {
        // the phone twin: a copy of the block (same look), phone only, at the block's (new) phone place; the block itself
        // is hidden on phones. Its desktop place = the block's (hidden there).
        const m = pl[t.id]?.m ?? lines(t.g.layout.mobile); const d = pl[t.id]?.d ?? lines(t.g.layout.desktop);
        (entry.add ??= []).push({ type: 'copy', template: t.g, d, m, html: twins[t.id].html, dvis: false, mvis: true, z: t.g.layout.mobile.zIndex ?? 30, va: t.g.layout.mobile.verticalAlignment ?? 'top', dva: t.g.layout.desktop.verticalAlignment ?? 'top' });
        (pl[t.id] ??= {}).mvis = false;
        report.push(`s${n} ${t.id.slice(-6)}: PHONE COPY added (--phone-copies; desktop ${fresh[t.id].elements.map((e) => e.key).join('+')}, phone ${twins[t.id].elements.map((e) => e.key).join('+')}); the block is hidden on phones`);
      }
      for (const [id, p] of Object.entries(pl)) entry.blocks.push({ id, ...p });
      if (entry.blocks.length || entry.add || entry.desktopRows || entry.mobileRows) sections.push(entry);
    });
    const compare = compareFor({ designFile: opts.design ?? null, clientDir: opts.client ? path.join(TOOL, 'data', 'clients', opts.client) : null, page, sections });
    if (!compare) say(`NO design file for /${page} (--design <free-design.html>): the job has no "compare", so --write is refused by quick.mjs`);
    // W2 C: a phone copy is saved only with its reason (code-rules.mjs layoutItem: reasons.phoneCopies[<desktop block>])
    const copyWhy = Object.fromEntries(Object.keys(twins).map((id) => [id, `native-text --phone-copies: the design's phone size needs another text style (desktop ${fresh[id].elements.map((e) => e.key).join('+')}, phone ${twins[id].elements.map((e) => e.key).join('+')})`]));
    job = { page, ...(compare ? { compare } : {}), changes: { sections }, ...(Object.keys(copyWhy).length ? { reasons: { phoneCopies: copyWhy } } : {}), widths: [1440, 1280, 1024, 390, 375, 360], shots: [1440, 390] };
    const jf = path.join(dir, `${page}-job.json`); fs.writeFileSync(jf, JSON.stringify(job, null, 1));
    fs.writeFileSync(path.join(dir, `${page}-measures.json`), JSON.stringify({ ...planLog, rects }, null, 1)); // the measures behind every row decision
    // report
    const big = notes.filter((x) => Object.values(x.off).some((v) => Math.abs(v) > TOLERANCE_PX));
    const lines = [`# Native text: ${page} (${new Date().toISOString()})`, '', `Text blocks ${texts.length}, with inline styles ${styled.length}: all rewritten native (no style attribute but the colour span, white-space, text-align).`, '',
      `Site styles at 1440: ${Object.entries(sty.d).map(([k, v]) => `${k} ${v.fs}px`).join(', ')}`, `Site styles at 390: ${Object.entries(sty.m).map(([k, v]) => `${k} ${v.fs}px`).join(', ')}`, '',
      `## Sizes more than ${TOLERANCE_PX}px from the old size (${big.length}; the nearest native style was used)`, ...big.map((x) => `- s${x.sec} ${x.id.slice(-6)} #${x.k + 1} "${x.text}": ${x.from} -> ${x.to}${x.fontChange ? ' (FONT CHANGES: heading <-> paragraph font)' : ''}${x.fit ? ` (${x.fit} style(s) smaller: a word broke at a narrower width)` : ''}; ${Object.entries(x.off).map(([w, v]) => `${w === 'd' ? 1440 : 390}: ${x.design[w]}px -> ${(x.design[w] + v).toFixed(1)}px`).join(', ')}`), '',
      `## Font changes within ${TOLERANCE_PX}px (${notes.filter((x) => x.fontChange && !big.includes(x)).length})`, ...notes.filter((x) => x.fontChange && !big.includes(x)).map((x) => `- s${x.sec} ${x.id.slice(-6)} "${x.text}": ${x.from} -> ${x.to}`), '',
      '## Dropped properties (not native)', ...Object.entries(fresh).map(([id, r]) => { const p = [...new Set(r.elements.flatMap((e) => e.dropped))]; return p.length ? `- ${id.slice(-6)}: ${p.join(', ')}` : null; }).filter(Boolean), '',
      `## Rows (text taller after the change: more rows, blocks under it moved; ${report.length})`, ...report.map((x) => `- ${x}`), '',
      `## Short of side room after the smaller styles (${shortRoom.size}; no padding is added (owner D5): place the block by grid columns)`, ...[...shortRoom].map(([id, why]) => `- ${id.slice(-6)}: ${why}`), '', `Job: ${path.relative(TOOL, jf)}`];
    const rf = path.join(dir, `${page}-report.md`); fs.writeFileSync(rf, lines.join('\n'));
    say(`job ${path.relative(TOOL, jf)} | report ${path.relative(TOOL, rf)} | sizes over ${TOLERANCE_PX}px: ${big.length} | rows grown: ${report.length}`);
  } finally { await close(); }
  if (job && bools.has('write')) {
    // ONE normal save through the save queue (backup, try, save, read back). 3 Dec 2026: quick.mjs's try now shows the
    // section row counts, the phone hide and the phone copy too, so the rows-first save (R) and the two twin saves (A, B)
    // are gone: a refused job saves NOTHING (no page is left half done, nothing to put back).
    say('saving through the save queue (quick-queue.sh: backup, try, one save, read back)');
    const rc = spawnSync('sh', ['squarespace/quick-queue.sh', site, path.join(dir, `${page}-job.json`)], { cwd: TOOL, stdio: 'inherit', env: { ...process.env, MSYS_NO_PATHCONV: '1' } }).status ?? 1;
    process.exit(rc);
  }
}

if (isMain(import.meta.url)) main().catch((e) => { console.error('STOPPED:', e.message); process.exit(1); });
