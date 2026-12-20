// THE CHECKER OF A BLOCK LIST (work order 3 W4 B, owner 3 Dec 2026). Runs before the design and before the build;
// both refuse a list with a fault. It refuses: a block off the grid lines or outside its section's rows; two texts on
// the same cells; a text style outside the site's 8 (Heading 1-4, Paragraph 1-3, Monospace); COMBINED TEXT (markup in
// "words"; several native styles in one block are written as "parts", owner 8 Dec 2026); a unit copy that differs (REPEAT DRIFT); hidden
// padding (and any field the format does not know); an offset or phone copy outside D6; a code part or CSS part that
// is not in the look kit; more than 25% code blocks. It warns above 60 blocks on a page, above 20 offsets and above 7
// phone copies in 100 (the owner's rough feel, not limits).
//   node scripts/layout-check.mjs <clientId> <page>          prints the faults; exit 1 when there is one
import { MASK_NAMES } from './design-grid-match.mjs';
import { embedValue } from '../squarespace/embed-value.mjs';
import { listOptionFaults } from '../squarespace/list-section-data.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bannedHits, bannedWords } from '../squarespace/hard-rules.mjs';
import { readExceptions, applyExceptions, exceptionProblems, clientCodeProblems, acceptedLine } from '../squarespace/exceptions.mjs';
import { designFaults, dividerFaults, gradientFaults, variantFaults, listVariantCss, variantHeading } from '../squarespace/design-options.mjs';
import { cssFaultKeys } from '../squarespace/code-rules.mjs';
import { pillVariantsOf, pillVariantFaults, DEFAULT_PILL } from '../squarespace/pill-variants.mjs';
import { codeStyleOf, readSite, readPage, expandPage, pageReader, designDir, TEXT_STYLES, BLOCK_TYPES, LIST_LAYOUTS, COMPONENT_PART, kindOf, PALETTE, NO_FILL, strokeFaults, TOOL_CODE_PARTS, codeHtml, codeSizeOf, codeBoxFaults, codeDrawsBackground, doubleDrawingFaults, gridGeometry, youtubeId, SCROLL_STYLE, schedulingValue } from '../squarespace/layout-list.mjs';
import { softPhotoFaults, photoSizesOf } from './list-photo-sharpness.mjs';
import { keepFaults, sectionKeepFaults } from '../squarespace/live-back.mjs';
import { searchFaults, readSearchLog } from './knowledge.mjs';
import { listSpotItems } from '../squarespace/video-spots.mjs';
import { listAnchorProblem } from '../squarespace/anchor-rules.mjs';

const COMMON = ['key', 'type', 'd', 'm', 'dva', 'va', 'z', 'dvis', 'mvis', 'pin', 'lock', 'offset', 'phoneCopy', 'design', 'mdesign', 'keep',
  // added by the expansion
  'at', 'unit', 'copy', 'unitKey', 'unitEntry', 'twinOf', 'phoneCopyWhy'];
const FIELDS = {
  text: ['style', 'words', 'items', 'parts', 'ordered', 'start', 'color', 'card', 'align', 'scale', 'stored', 'pill'],
  image: ['img', 'alt', 'radius', 'mask', 'corners', 'fit', 'href', 'overlay', 'overlayColor', 'gradient', 'bleed'],
  button: ['text', 'href', 'style', 'align', 'look', 'fill', 'mfill'],
  line: [],
  shape: ['fill', 'fillAlpha', 'radius', 'stroke', 'gradient', 'outline', 'stretch'],
  code: ['part', 'vars', 'img'],
  accordion: ['items', 'multiple', 'firstOpen', 'titleStyle'],
  form: ['form', 'look'], // look: its submit button's extra look (19 Dec 2026)
  video: ['url'],
  embed: ['url'], // (the native Embed block: a TikTok / YouTube / Vimeo link, embed-value.mjs; 14 Dec 2026)
  search: ['theme'],
  scrolling: ['words', 'style', 'direction'],
  scheduling: [],
  map: ['place'],
};
// ------------------------------------------------------------------ WORK ORDER 6 (owner, 8 Dec 2026)
const BULLET = /^\s*(?:[•·▪●◦✓✔✗✕×\-–—*]|\d{1,2}[.)])\s/;
const pt = (h) => String(h ?? '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
// a text's words: its own, or its parts' one after the other (look kit T3)
const wordsOf = (b) => (Array.isArray(b?.parts) ? b.parts.map((p) => p?.words ?? '').join(' ') : b?.words);
/** LIST POINTS AS SEPARATE BLOCKS (Stacy Home 12 + Services 25 point blocks, 7 Dec 2026): 3 or more text blocks of the
 *  same style in the same columns, one under the other, each starting with a typed bullet = ONE real list. Pure. */
export function pointBlockFaults(blocks, where) {
  const out = [];
  for (const dev of ['d', 'm']) {
    const pts = (blocks ?? []).filter((b) => b.type === 'text' && b.words != null && BULLET.test(pt(b.words)) && Array.isArray(b[dev]) && b[dev].length === 4 && b[`${dev}vis`] !== false);
    const groups = new Map();
    for (const b of pts) { const k = `${b.style}|${b[dev][0]}|${b[dev][1]}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
    for (const g of groups.values()) {
      g.sort((a, c) => a[dev][2] - c[dev][2]);
      let run = [g[0]];
      const flush = () => { if (run.length >= 3) out.push(`${where}: ${run.length} list points are ${run.length} separate text blocks (${run.map((b) => b.key ?? b.at).join(', ')}, ${dev === 'd' ? 'desktop' : 'phone'}): make ONE text block with "items" (a real Squarespace list)`); };
      for (let i = 1; i < g.length; i++) { if (g[i][dev][2] - run[run.length - 1][dev][3] <= 3) run.push(g[i]); else { flush(); run = [g[i]]; } }
      if (g.length) flush();
    }
    if (out.length) break; // one report per group is enough (desktop first)
  }
  return out;
}
const rot90 = (b, dev) => { const r = dev === 'm' ? (b.mdesign?.rotate ?? b.design?.rotate) : b.design?.rotate; return r != null && Math.abs(Number(r)) % 180 === 90; };
const near = (a, c) => a[0] - 1 < c[1] && c[0] < a[1] + 1 && a[2] - 1 < c[3] && c[2] < a[3] + 1;
/** A TURNED LINE NEXT TO OR OVER TEXT (owner 8 Dec 2026): its box lies on the text in the editor and is hard to edit:
 *  a thin 1-column SHAPE instead; a turned native line only where it has free space. Pure. */
export function lineOverTextFaults(blocks) {
  const out = [];
  for (const l of (blocks ?? []).filter((b) => b.type === 'line')) for (const dev of ['d', 'm']) {
    if (!rot90(l, dev) || !Array.isArray(l[dev]) || l[`${dev}vis`] === false) continue;
    const t = (blocks ?? []).find((b) => b !== l && ['text', 'button'].includes(b.type) && Array.isArray(b[dev]) && b[`${dev}vis`] !== false && near(l[dev], b[dev]));
    if (t) { out.push(`${l.at}: a turned line next to or over ${t.at} (${dev === 'd' ? 'desktop' : 'phone'}): use a thin 1-column shape there (a turned line only where it has free space)`); break; }
  }
  return out;
}
/** A DASH OR PLAIN LINE IN CODE (owner 8 Dec 2026, Stacy MassHealth mh-dash): a code part with no words, no picture and
 *  no drawing = a native line or a small shape. Pure (read = the design folder reader). */
export function dashCodeFaults(blocks, look, read) {
  const out = []; const seen = new Set();
  for (const b of (blocks ?? []).filter((x) => x.type === 'code' && look?.code?.[x.part])) {
    if (seen.has(b.part)) continue; seen.add(b.part);
    let h = ''; try { h = read(look.code[b.part]); } catch { continue; }
    const body = h.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
    if (!pt(body).replace(/\{\{[^}]*\}\}/g, 'x').trim() && !/<(svg|img|picture|canvas|iframe|video)\b/i.test(body)) out.push(`${b.at}: code part "${b.part}" draws only a line / dash / box: use a native line or a small shape (never a code block for a dash)`);
    // A NUMBER CIRCLE (owner method 4, 9 Dec 2026: "a check fails if CSS or code is used where a native way is known"):
    // a round box holding only a number = a native circle shape (Stretch OFF) + a centred number text block
    else if (/^\s*(\d{1,3}\.?|\{\{\s*[a-zA-Z][\w-]*\s*(\|[^}]*)?\}\})\s*$/.test(pt(body)) && /border-radius\s*:\s*50%/i.test(h)) out.push(`${b.at}: NATIVE WAY KNOWN: code part "${b.part}" draws a number circle: a native circle shape with Stretch OFF + a centred number text block (owner method 4, knowledge/NATIVE-PLAYBOOK.md "Owner methods"; never code)`);
  }
  return out;
}
/** A STEP WITH ITS OWN NUMBER needs the browser's list counter (practice site trial, 15 Dec 2026, zz-steps-row: Squarespace
 *  KEEPS <ol start="2"> on save and on the live page, but its own number drawing, counter(rte-list), ignores it: the row
 *  showed 1, 1, 1; with counter(list-item) it showed 1, 2, 3, the column list still 1, 2, 3). When a text block of the
 *  list has `start`, the site kit must draw list numbers with counter(list-item) (the "list numbers" / "number circles"
 *  part) and no kit file may draw them with counter(rte-list). Pure: look = site.json look, read(file) -> its text. */
export function startNumberFaults(x, look, read) {
  const starts = (x?.sections ?? []).flatMap((s) => s.blocks ?? []).filter((b) => b.ordered && Number(b.start) > 1);
  if (!starts.length) return [];
  const out = []; const texts = (look?.css ?? []).map((f) => { try { return [f, String(read(f)).replace(/\/\*[\s\S]*?\*\//g, '')]; } catch { return [f, '']; } }); // (comments do not count)
  for (const [f, t] of texts) if (/counter\(\s*rte-list\s*\)/.test(t)) out.push(`list CSS ${f} draws list numbers with counter(rte-list): a step's own number (start ${starts[0].start}, block ${starts[0].key ?? '?'}) is ignored (practice 15 Dec 2026: 1, 1, 1): use counter(list-item)`);
  if (!texts.some(([, t]) => /counter\(\s*list-item\s*\)/.test(t))) out.push(`a step has its own number (start ${starts[0].start}, block ${starts[0].key ?? '?'}) but no site kit part draws list numbers with counter(list-item); Squarespace's own numbers ignore it (practice 15 Dec 2026: 1, 1, 1): add the "list numbers" part (knowledge/LAYOUT-LIST.md, start)`);
  return out;
}

/** THE SAME CODE STYLE TWICE (Stacy MassHealth: 4 step circles, 4 copies of one style): a part with a <style> used more
 *  than once on a page, or two parts with the same style. Pure. */
export function codeRepeatFaults(x, look, read) {
  const uses = new Map();
  for (const s of x?.sections ?? []) for (const b of s.blocks ?? []) if (b.type === 'code' && look?.code?.[b.part]) uses.set(b.part, (uses.get(b.part) ?? 0) + 1);
  const out = []; const styles = new Map();
  for (const [part, n] of uses) {
    let h = ''; try { h = read(look.code[part]); } catch { continue; }
    const st = codeStyleOf(h); if (!st) continue;
    if (n > 1) out.push(`code part "${part}" is used ${n} times on the page with its own <style> each time: put the style ONCE in the site kit (a "small code: ${part}" part) and keep only the markup in the part`);
    const key = st.replace(/\d+/g, '#');
    if (styles.has(key)) out.push(`code parts "${styles.get(key)}" and "${part}" hold the same style: ONE part with "vars" (e.g. {{n}} for the number)`);
    else styles.set(key, part);
  }
  return out;
}

/** A colour a card or a gradient can draw: #rrggbb or one of the site palette's names (W5a, 4 Dec 2026: "transparent"
 *  passed the name rule and would build a see-through card with padding). */
const paletteOk = (c) => /^#[0-9a-fA-F]{6}$/.test(String(c)) || PALETTE.includes(String(c));
const ITEM_FIELDS = ['title', 'text', 'img', 'alt', 'button'];
const ALIGN = ['top', 'center', 'bottom'];
const BUTTON_STYLES = ['primary', 'secondary', 'tertiary'];
const isInt = (n) => Number.isInteger(n);
const four = (a) => Array.isArray(a) && a.length === 4 && a.every(isInt);
const plain = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/** Cells of a place [c1, c2, r1, r2] (grid lines) -> overlap of two places? */
const overlap = (a, b) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3];

/**
 * The faults of an expanded page (pure). site = site.json; exists(file) for look kit files (relative to design/).
 * -> { faults: [], warnings: [], counts: { blocks, code, offsets, phoneCopies, texts } }
 */
export const MAX_CODE_SECTIONS = 2;
// A CODE SECTION = a WHOLE section made in code (owner, 6 Dec 2026: "Small code blocks are allowed, in medium numbers
// (a few per page), e.g. a small floating card, a round photo, an icon tile. The max 2 code sections rule is only for
// whole sections made in code"). Measured on desktop: the section's visible code blocks cover at least half of its
// content area (the 24 content columns x its rows). A small code block is not a code section.
export const CODE_SECTION_SHARE = 0.5;
/** DOUBLE DRAWING + CODE BOX of a section's code blocks (the part text read through read(file), its vars filled in). */
export function codeBlockBoxFaults(blocks, look, read, geo = {}) {
  const textOf = (b) => { try { return codeHtml(read(look.code[b.part]), b.vars ?? null); } catch { try { return read(look.code[b.part]); } catch { return ''; } } };
  const code = (blocks ?? []).filter((b) => b.type === 'code' && look?.code?.[b.part]);
  const byPart = new Map(code.map((b) => [b.part, textOf(b)]));
  return [...doubleDrawingFaults(blocks, (p) => codeDrawsBackground(byPart.get(p) ?? '')), ...code.flatMap((b) => codeBoxFaults(b, codeSizeOf(textOf(b)), { geo }))];
}
// ---------------------------------------------------------------- PHASE 2 (owner, 10 Dec 2026): list rules
/** Item 8 (BLOCKING): "no text / button / content block outside the grid margins, desktop AND phone. Only a full-width
 *  section's BACKGROUND may go edge to edge." The edge columns are lines 1-2 and 26-27 (desktop), 1-2 and 10-11
 *  (phone); a block on a device where it is hidden is not judged there (pure). */
export const MARGIN_LINES = { d: [1, 27], m: [1, 11] };
/** A Scrolling (marquee) block runs across the page like a band (QUESTIONS-FOR-OWNER Q-P2-MARGINS, default: allowed). */
export const EDGE_TO_EDGE_KINDS = ['scrolling'];
export function marginFaults(blocks) {
  const out = [];
  for (const b of blocks ?? []) if (b.bleed != null && (b.type !== 'image' || !Array.isArray(b.bleed) || !b.bleed.length || b.bleed.some((k) => k !== 'd' && k !== 'm'))) out.push(`${b.at}: BLEED ${JSON.stringify(b.bleed)} on a ${b.type} block: only a photo (image block) may touch the page edge, as ["d"], ["m"] or ["d", "m"], and only where the approved design shows it`);
  for (const b of blocks ?? []) for (const k of ['d', 'm']) {
    if (!four(b[k]) || b[k === 'd' ? 'dvis' : 'mvis'] === false || EDGE_TO_EDGE_KINDS.includes(b.type)) continue;
    // (owner, 10 Dec 2026, Q-P2-MARGINS: a PHOTO may touch the page edge ONLY when the approved design shows it: the
    // starter marks it "bleed" from the measured design; the compare checks the design really has it there)
    if (b.type === 'image' && Array.isArray(b.bleed) && b.bleed.includes(k)) continue;
    const [lo, hi] = MARGIN_LINES[k];
    if (b[k][0] <= lo || b[k][1] >= hi) out.push(`${b.at}: OUTSIDE THE GRID MARGINS on ${k === 'd' ? 'desktop' : 'phone'} ${JSON.stringify(b[k])}: a ${b.type} block in the page's edge column (columns ${lo + 1}-${hi - 1} only; a photo or a colour to the page edge = the section's background)`);
  }
  return out;
}
/** Item 9: "never shrink / Scale text to match the design on the phone": a text block with a phone Scale of its own
 *  (mdesign.scale other than its desktop scale) is a fault; the owner's card method (one Scale for both) stays (pure). */
export function phoneScaleFaults(blocks) {
  const sc = (d) => JSON.stringify(d?.scale ?? null);
  return (blocks ?? []).filter((b) => b.type === 'text' && b.mdesign?.scale != null && sc(b.mdesign) !== sc(b.design)).map((b) => `${b.at}: PHONE SCALE ${JSON.stringify(b.mdesign.scale)} on a text (Squarespace has no phone text size: never Scale a text for the phone; widen its block as far as the grid allows and let it wrap)`);
}
/** Item 11 (BLOCKING): LAYER ORDER (Stacy Home: the photo covered the seal, both on the default layer): a block lying
 *  on a photo (half its cells or more, on a device where both show) is on a higher layer (z, default 30) than the photo
 *  (pure). */
/** A shape set below a photo on purpose (its layer lower than the photo's) with a part outside the photo (pure; places
 *  [c1, c2, r1, r2]; check version 8, owner answer Q-LAYER-BACKING, 11 Dec 2026). */
export function backingShape(s, p, zs, zp) {
  const cells = (q) => Math.max(0, q[1] - q[0]) * Math.max(0, q[3] - q[2]);
  const both = Math.max(0, Math.min(s[1], p[1]) - Math.max(s[0], p[0])) * Math.max(0, Math.min(s[3], p[3]) - Math.max(s[2], p[2]));
  return zs < zp && both < cells(s);
}
export function layerFaults(blocks) {
  const out = []; const cells = (p) => Math.max(0, p[1] - p[0]) * Math.max(0, p[3] - p[2]);
  const both = (p, q) => Math.max(0, Math.min(p[1], q[1]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[2], q[2]));
  const z = (b) => b.z ?? 30;
  for (const p of (blocks ?? []).filter((x) => x.type === 'image')) for (const b of blocks) {
    if (b === p || b.type === 'image') continue;
    const on = ['d', 'm'].find((k) => four(p[k]) && four(b[k]) && p[k === 'd' ? 'dvis' : 'mvis'] !== false && b[k === 'd' ? 'dvis' : 'mvis'] !== false && cells(b[k]) && cells(b[k]) < cells(p[k]) && both(b[k], p[k]) >= 0.5 * cells(b[k]));
    // (v8, owner answer Q-LAYER-BACKING, 11 Dec 2026: a BACKING SHAPE peeking out from behind the photo, set below it on
    // purpose, is the layered-photo look; words and buttons stay above. Wellness Root & Rise: the plum square)
    if (on && b.type === 'shape' && backingShape(b[on], p[on], z(b), z(p))) continue;
    if (on && z(b) <= z(p)) out.push(`${b.at}: LAYER ORDER - the ${b.type} lies on the photo ${p.at} (${on === 'd' ? 'desktop' : 'phone'}) but its layer ${z(b)} is not above the photo's ${z(p)} (the photo would cover it: photos 20, a shape on a photo 25, words 30)`);
  }
  return out;
}
/** THE SAVE'S OWN CSS CHECK ON A LIST VARIANT, BEFORE ANY SAVE (Wellness Root & Rise, 11 Dec 2026: the list check, the
 *  look rounds and done accepted look/list-rr-focus.css; the build saved its sections, then the Custom CSS save refused
 *  the variant's font sizes and font, owner 8 Dec 2026: "a text size or a font is never a standing permission, also not
 *  in a native component part"): the part exactly as the build writes it, judged by code-rules.mjs cssFaultKeys (pure). */
export function variantSaveFaults(css, page, n, where) {
  const part = `/* ${variantHeading(page, n)} */
${listVariantCss(css, 'section[data-section-id="list-check"]')}`;
  return [...cssFaultKeys(part).faults.values()].map((t) => `${where} variant: the CSS save would refuse it (HIDDEN STYLING; a text size or font comes from the list's own title / body style, never CSS): ${t}`);
}
export function isCodeSection(s) {
  const rows = s?.rows?.d; if (!rows) return false;
  let area = 0;
  for (const b of s.blocks ?? []) {
    if (b.type !== 'code' || b.dvis === false || !Array.isArray(b.d) || b.d.length !== 4) continue;
    area += Math.max(0, Math.min(b.d[1], 26) - Math.max(b.d[0], 2)) * Math.max(0, b.d[3] - b.d[2]);
  }
  return area >= CODE_SECTION_SHARE * 24 * rows;
}
export function checkExpanded(x, site, { exists = () => true, read = () => '', words = bannedWords(), geo = {} } = {}) {
  const faults = [...x.problems]; const warnings = [];
  const all = x.sections.flatMap((s) => s.blocks.map((b) => ({ b, s })));
  const look = site?.look ?? {};
  const counts = { blocks: all.length, code: 0, offsets: 0, phoneCopies: 0, texts: 0 };
  // NO DEAD LINKS (owner, Phase 1, 10 Dec 2026: no "#" links; Stacy Contact "Book this time" went to "#book"): a link "#" goes
  // nowhere; a link "#name" needs a section of this page with that anchor (a link to another page's section is not checked here)
  const anchors = new Set(x.sections.map((s) => s.anchor).filter(Boolean));
  const deadLink = (href, at) => { const h = String(href ?? '').trim(); if (h === '#' || h === '') return `${at}: the link "${h}" goes nowhere (no "#" links: its page or section)`; if (/^#./.test(h) && !anchors.has(h.slice(1))) return `${at}: the link "${h}": no section of this page has the anchor "${h.slice(1)}"`; return null; };
  if (!x.page || !/^[a-z0-9][a-z0-9-]*$/.test(x.page)) faults.push(`page: "${x.page}" is not a page address (small letters, digits, -)`);
  if (!x.sections.length) faults.push('the page has no sections');
  // a native component takes its look from ONE site-wide look kit part (LOOK-KIT rows 7-9): the part must be in the kit
  const parts = (look.css ?? []).map((f) => (exists(f) ? String(read(f) ?? '') : '')).join('\n');
  const needPart = (kind, at) => { if (!new RegExp(`/\\*\\s*${COMPONENT_PART[kind]}\\b`, 'i').test(parts)) faults.push(`${at}: a ${kind} needs the site-wide look kit part "/* ${COMPONENT_PART[kind]} ... */" in a site.json look.css file`); };
  for (const s of x.sections) {
    const where = `s${s.n}`;
    // a NATIVE LIST SECTION (W5a): its items only; its look (columns, card, spacing) is the site's ONE list look
    if (kindOf(s) === 'list') {
      const L = s.list;
      for (const k of Object.keys(L)) if (!['layout', 'items', 'variant', 'options'].includes(k)) faults.push(`${where}: list field "${k}" is not in the format (the list's look is the site's one list look + an optional section variant + the list's own settings "options")`);
      // the list's OWN settings (owner review 6 Dec 2026: the title takes the list's own title style, never a CSS size)
      if (L.options != null) faults.push(...listOptionFaults(L.options, `${where} list options`));
      // owner 6 Dec 2026: list cards = TWO CSS layers: the site-wide list look + a SECTION VARIANT (a look kit file; every
      // rule starts with SECTION = this section only)
      if (L.variant != null) { if (!exists(L.variant)) faults.push(`${where}: list variant file ${L.variant} is missing (design/look/...)`); else { faults.push(...variantFaults(read(L.variant), `${where} variant`)); faults.push(...variantSaveFaults(read(L.variant), x.page, s.n, where)); } }
      if (!LIST_LAYOUTS.includes(L.layout)) faults.push(`${where}: list layout "${L.layout}" (${LIST_LAYOUTS.join(', ')}; a carousel or banner slideshow is placed by Squarespace's script and is not drawn yet)`);
      if (!(Array.isArray(L.items) && L.items.length)) faults.push(`${where}: a list needs items [{ title, text, img, button }]`);
      (L.items ?? []).forEach((it, i) => {
        for (const k of Object.keys(it ?? {})) if (!ITEM_FIELDS.includes(k)) faults.push(`${where} item ${i + 1}: field "${k}" is not in the format (${ITEM_FIELDS.join(', ')})`);
        if (!plain(it?.title) && !plain(it?.text)) faults.push(`${where} item ${i + 1}: an item needs a title or text`);
        if (/<\s*(h[1-6]|div|section|table)\b|\bstyle\s*=/i.test(String(it?.text ?? ''))) faults.push(`${where} item ${i + 1}: the text holds headings, boxes or inline styles (only em, strong, a, br)`);
        if (it?.img && !site?.images?.[it.img]) faults.push(`${where} item ${i + 1}: picture "${it.img}" is not in site.json images`);
        if (it?.button && !(plain(it.button.text) && it.button.href)) faults.push(`${where} item ${i + 1}: a button needs text and href`);
      });
      if (s.blocks.length) faults.push(`${where}: a list section has no blocks`);
      if (s.background) faults.push(`${where}: a list section has no background of its own in the format`);
      if (s.anchor) faults.push(`${where}: an anchor on a list section is not built yet (put the anchor on a grid section)`);
      needPart('list', where);
      continue;
    }
    if (!s.rows || !isInt(s.rows.d) || !isInt(s.rows.m) || s.rows.d < 1 || s.rows.m < 1) { faults.push(`${where}: rows { d, m } (whole numbers) are missing`); continue; }
    if (s.theme != null && typeof s.theme !== 'string') faults.push(`${where}: theme must be a colour theme name`);
    // 15 Dec 2026 (TOOL FIX 08:52): also Squarespace's own rule (3+ characters), caught here BEFORE any save
    if (s.anchor != null) { const p = listAnchorProblem(s.anchor); if (p) faults.push(`${where}: ${p}; give the section a longer anchor in the grid page and change the links to it`); }
    faults.push(...dividerFaults(s.divider, where));
    // a section's kept settings (live read-back, squarespace/live-back.mjs)
    if (s.keep != null) faults.push(...sectionKeepFaults(s.keep, where));
    const bg = s.background;
    if (bg) {
      if (bg.img && !site?.images?.[bg.img]) faults.push(`${where}: background picture "${bg.img}" is not in site.json images`);
      if (bg.overlay != null && !(bg.overlay >= 0 && bg.overlay <= 100)) faults.push(`${where}: background overlay must be 0-100`);
      // W5a: a gradient is DATA { angle, stops: ["<palette name or #rrggbb> <n>%", ...] }; the design and the build write
      // the same rule from it (layout-list.mjs gradientCss); never free CSS
      // a gradient is DATA (one linear layer, or layers + the phone's own; design-options.mjs); 6 Dec 2026 (owner): a section
      // PHOTO + a gradient over it is allowed (the photo = the native background, the gradient = this section's CSS)
      if (bg.gradient) faults.push(...gradientFaults(bg.gradient, where));
      for (const k of Object.keys(bg)) if (!['img', 'overlay', 'gradient'].includes(k)) faults.push(`${where}: background field "${k}" is not in the format`);
    }
    const texts = [];
    faults.push(...pointBlockFaults(s.blocks, where), ...lineOverTextFaults(s.blocks), ...dashCodeFaults(s.blocks, look, read));
    // PHASE 2 (owner, 10 Dec 2026): inside the grid margins, no phone Scale on a text, a block on a photo above it
    faults.push(...marginFaults(s.blocks), ...phoneScaleFaults(s.blocks), ...layerFaults(s.blocks));
    // DOUBLE DRAWING and CODE BOX (root causes 9 Dec 2026, the MassHealth seal): one drawing per badge, its block its size
    faults.push(...codeBlockBoxFaults(s.blocks, look, read, geo));
    for (const b of s.blocks) {
      const at = b.at;
      if (!BLOCK_TYPES.includes(b.type)) { faults.push(`${at}: type "${b.type}" (one of ${BLOCK_TYPES.join(', ')})`); continue; }
      for (const k of Object.keys(b)) {
        if (COMMON.includes(k) || FIELDS[b.type].includes(k)) continue;
        if (/padding|background/i.test(k)) faults.push(`${at}: HIDDEN PADDING - "${k}" on a ${b.type} block (D5: no hidden padding; a card is a shape behind its blocks)`);
        else faults.push(`${at}: field "${k}" is not in the format of a ${b.type} block (knowledge/LAYOUT-LIST.md)`);
      }
      // the grid: desktop columns 2-26 inside lines 1-27, phone 2-10 inside 1-11; rows inside the section's rows
      // the general Design options (owner 6 Dec 2026; design-options.mjs): per block kind, the phone's own transforms
      faults.push(...designFaults(b.design, at, { type: b.type }), ...designFaults(b.mdesign, at, { type: b.type, phone: true }));
      if (b.keep != null) faults.push(...keepFaults(b.keep, at)); // (live read-back: stored settings the list has no field for)
      if (b.stored != null && typeof b.stored !== 'string') faults.push(`${at}: stored is the text's stored html (a string)`);
      if (b.type === 'shape' && b.gradient != null) { faults.push(...gradientFaults(b.gradient, at)); if (b.fill != null && b.fill !== 'none') faults.push(`${at}: a gradient shape has fill "none" (the gradient is its fill)`); }
      if (!four(b.d)) faults.push(`${at}: d must be [c1, c2, r1, r2] (whole grid lines)`);
      else if (b.d[0] < 1 || b.d[1] > 27 || b.d[0] >= b.d[1] || b.d[2] < 1 || b.d[2] >= b.d[3] || b.d[3] > s.rows.d + 1) faults.push(`${at}: OFF THE GRID on desktop ${JSON.stringify(b.d)} (columns 1-27, rows 1-${s.rows.d + 1})`);
      if (!four(b.m)) faults.push(`${at}: m must be [c1, c2, r1, r2] (whole grid lines)`);
      else if (b.m[0] < 1 || b.m[1] > 11 || b.m[0] >= b.m[1] || b.m[2] < 1 || b.m[2] >= b.m[3] || b.m[3] > s.rows.m + 1) faults.push(`${at}: OFF THE GRID on phone ${JSON.stringify(b.m)} (columns 1-11, rows 1-${s.rows.m + 1})`);
      // THE NATIVE OUTLINE + STRETCH (owner method 4, 9 Dec 2026; map rows shape.type, shape.stretch)
      if (b.type === 'shape' && b.outline != null && !['rectangle', 'circle', 'arched-window'].includes(b.outline)) faults.push(`${at}: outline "${b.outline}" (rectangle, circle or arched-window: the Shape block's own outline)`);
      if (b.type === 'shape' && b.stretch != null && typeof b.stretch !== 'boolean') faults.push(`${at}: stretch is true or false (false = the shape keeps its proportions: a circle stays a circle)`);
      if (b.type === 'shape' && b.outline === 'circle' && b.radius) faults.push(`${at}: a circle outline takes no radius (the outline makes it round)`);
      for (const k of ['pin', 'lock']) if (b[k] != null && b[k] !== true) faults.push(`${at}: ${k} is true or left out (map rows block.toolbar.pin / block.lock)`);
      // the blocks proven by practice saves (native survey 9 Dec 2026)
      // the Scheduling block takes the site's OWN Acuity account (practice proof 10 Dec 2026)
      if (b.type === 'scheduling') { try { schedulingValue(site?.scheduling); } catch (e) { faults.push(`${at}: ${e.message}`); } }
      if (b.type === 'video' && !youtubeId(b.url)) faults.push(`${at}: a video block takes a YouTube link (url)`);
      if (b.type === 'embed' && !embedValue(b.url)) faults.push(`${at}: an embed block takes a TikTok / YouTube / Vimeo link or TikTok id (url): a real player, never a picture of a video`);
      if (b.type === 'search' && b.theme != null && !['light', 'dark'].includes(b.theme)) faults.push(`${at}: search theme light or dark`);
      if (b.type === 'scrolling' && !(Array.isArray(b.words) && b.words.length && b.words.every((w) => typeof w === 'string' && w.trim()))) faults.push(`${at}: scrolling words = a list of words`);
      if (b.type === 'scrolling' && b.style != null && !SCROLL_STYLE[b.style]) faults.push(`${at}: scrolling style one of ${Object.keys(SCROLL_STYLE).join(', ')}`);
      if (b.type === 'scrolling' && b.direction != null && !['left', 'right'].includes(b.direction)) faults.push(`${at}: scrolling direction left or right`);
      if (b.type === 'button') for (const k of ['fill', 'mfill']) if (b[k] != null && typeof b[k] !== 'boolean') faults.push(`${at}: ${k} must be true (Fill: as wide as its block) or false (Fit)`);
      if (b.type === 'button' && b.align != null && !['left', 'center', 'right'].includes(b.align)) faults.push(`${at}: align "${b.align}" (left, center or right: the button's place in its block)`);
      if (b.type === 'text' && b.align != null && !['left', 'center', 'right'].includes(b.align)) faults.push(`${at}: align "${b.align}" (left, center or right: the text's own alignment)`);
      // SCALE TEXT (owner 8 Dec 2026, item 16): Squarespace's own Scale text = ONE line that fills its block width
      if (b.type === 'text' && b.scale != null) {
        if (typeof b.scale !== 'boolean') faults.push(`${at}: scale is true or false (Squarespace's own Scale text)`);
        else if (b.scale && (Array.isArray(b.items) || /<br\s*\/?>/i.test(String(b.words ?? '')) || b.card)) faults.push(`${at}: Scale text is ONE line of words (no list, no line break, no card): it fills its block width`);
      }
      for (const k of ['dva', 'va']) if (b[k] != null && !ALIGN.includes(b[k])) faults.push(`${at}: ${k} "${b[k]}" (top, center or bottom)`);
      if (b.z != null && !(isInt(b.z) && b.z >= 0 && b.z <= 999)) faults.push(`${at}: z must be a whole number 0-999`);
      // the kinds
      if (b.type === 'text') {
        counts.texts++;
        if (!TEXT_STYLES.includes(b.style)) faults.push(`${at}: text style "${b.style}" is not one of the site's styles (${TEXT_STYLES.join(', ')})`);
        // LIST POINTS = ONE REAL LIST (work order 6, owner 8 Dec 2026): "items" = the points of ONE Squarespace list
        // (<ul data-rte-list>, map row text.lists) in Paragraph 1-3, never one text block per point
        // ONE TEXT BLOCK WITH PARTS (look kit T3 / T4, owner 8 Dec 2026: number + title + small text stacked close):
        // "parts" = [{ style, words, color? }], 2 or more, each a site style; the block's "style" is its first part's
        if (b.parts != null) {
          if (b.words != null || b.items != null) faults.push(`${at}: a text has "words", list "items" OR "parts", one of them`);
          if (b.color != null || b.card != null || b.scale) faults.push(`${at}: a text with parts has no own colour, card or Scale text (a colour goes on its part)`);
          const ok = Array.isArray(b.parts) && b.parts.length >= 2;
          if (!ok) faults.push(`${at}: "parts" = 2 or more { style, words, color? } (one text is "words")`);
          (ok ? b.parts : []).forEach((p, i) => {
            const pat = `${at} part ${i + 1}`;
            const extra = Object.keys(p ?? {}).filter((k) => !['style', 'words', 'color'].includes(k)); if (extra.length) faults.push(`${pat}: unknown field(s) ${extra.join(', ')} (style, words, color)`);
            if (!TEXT_STYLES.includes(p?.style)) faults.push(`${pat}: text style "${p?.style}" is not one of the site's styles (${TEXT_STYLES.join(', ')})`);
            if (!plain(p?.words)) faults.push(`${pat}: a part without words`);
            if (/<\s*(h[1-6]|p|pre|ul|ol|li|div|blockquote|table|section)\b|\bstyle\s*=/i.test(String(p?.words ?? ''))) faults.push(`${pat}: a part holds only words (em, strong, a, br)`);
            if (p?.color != null) faults.push(...(p.style === 'mono' ? [`${pat}: no colour on Monospace (the editor does not show it)`] : textColourFaults(p.color, site, pat)));
          });
          if (ok && b.style !== b.parts[0]?.style) faults.push(`${at}: the block's style is its first part's (${b.parts[0]?.style})`);
        } else if (b.items != null) {
          if (b.words != null) faults.push(`${at}: a text has "words" OR list "items", not both`);
          if (!Array.isArray(b.items) || !b.items.length || b.items.some((it) => !plain(it))) faults.push(`${at}: list "items" = the points' words, at least one, none empty`);
          if (!['p1', 'p2', 'p3'].includes(b.style)) faults.push(`${at}: a list is a paragraph style (p1, p2, p3), not ${b.style}`);
          for (const it of Array.isArray(b.items) ? b.items : []) if (/<\s*(h[1-6]|p|pre|ul|ol|li|div)\b|\bstyle\s*=/i.test(String(it))) faults.push(`${at}: a list point holds only words (em, strong, a, br)`);
        } else if (!plain(b.words)) faults.push(`${at}: a text block without words`);
        if (b.ordered != null && b.items == null) faults.push(`${at}: "ordered" belongs to a list ("items")`);
        // a step of numbered steps in a ROW (owner 15 Dec 2026, E3): its own list, numbered from its own number
        if (b.start != null && !(b.ordered === true && Number.isInteger(b.start) && b.start >= 1)) faults.push(`${at}: "start" = the first number of a numbered list (ordered true, a whole number from 1)`);
        if (/<\s*(h[1-6]|p|pre|ul|ol|li|div|blockquote|table|section)\b/i.test(String(b.words ?? ''))) faults.push(`${at}: COMBINED TEXT - the words hold their own paragraphs / headings (several styles in one block = "parts", each { style, words }; list points = "items")`);
        if (/\bstyle\s*=/i.test(String(b.words ?? ''))) faults.push(`${at}: an inline style in the words (only em, strong, a, br; a colour goes in "color")`);
        // TEXT COLOUR BY NAME (work order 6): one of the site's 5 colours by its NAME (no style stored); a #rrggbb only
        // for an extra colour the owner approved (site.json colours.extra)
        if (b.color != null && b.style !== 'mono') faults.push(...textColourFaults(b.color, site, at));
        if (b.style === 'mono' && b.color) faults.push(`${at}: no colour on Monospace (the editor does not show it; use p3 for a coloured label${b.card ? ', or a PILL: Monospace in a text card takes its colour from the look kit part "native component: pill" and the colour plan, with no colour of its own' : ''})`);
        // a PILL (owner W4B-1, 5 Dec 2026): Monospace in a text card; its colour = the site-wide look kit part
        if (b.style === 'mono' && b.card) needPart('pill', at);
        // a NAMED PILL VARIANT (15 Dec 2026, squarespace/pill-variants.mjs): Monospace in a text card, a name of
        // colours.pill.variants; its look is written by block id after the save, so only on a LIVE PAGE-ONLY site (its own
        // page CSS); the owner's "pills" permission is site-wide only (question Q-PILL-VARIANTS-SITEWIDE)
        if (b.pill != null && b.pill !== DEFAULT_PILL) {
          if (!(b.style === 'mono' && b.card)) faults.push(`${at}: "pill": "${b.pill}" is for Monospace in a text card (Background on) only`);
          else if (!pillVariantsOf(site)[b.pill]) faults.push(`${at}: pill variant "${b.pill}" is not in site.json colours.pill.variants (${Object.keys(site?.colours?.pill?.variants ?? {}).join(', ') || 'none'})`);
          else if (site?.liveSite?.pageOnly !== true) faults.push(`${at}: PILL VARIANT "${b.pill}" on a site-wide CSS site: its look is CSS by block id and the owner's "pills" permission is SITE-WIDE only (knowledge/OWNER-PERMISSIONS.md); waits for his answer to Q-PILL-VARIANTS-SITEWIDE (default meanwhile: the default pill)`);
        }
        if (b.dvis !== false && four(b.d)) texts.push({ b, dev: 'd' });
        if (b.mvis !== false && four(b.m)) texts.push({ b, dev: 'm' });
      }
      if (b.type === 'image' && !site?.images?.[b.img]) faults.push(`${at}: picture "${b.img}" is not in site.json images`);
      if (b.type === 'image' && b.mask != null && !MASK_NAMES.includes(b.mask)) faults.push(`${at}: mask "${b.mask}" (the image block's native Shape: ${MASK_NAMES.join(', ')})`);
      if (b.type === 'image' && [b.mask != null, !!b.radius, b.corners != null].filter(Boolean).length > 1) faults.push(`${at}: one of mask, radius or corners`);
      // photo corners (owner 8 Dec 2026, arch / leaf photos): { d: [tl, tr, br, bl] px at 1440, m: the same at 390 }
      const fourPx = (v) => Array.isArray(v) && v.length === 4 && v.every((n) => Number.isFinite(n) && n >= 0);
      if (b.type === 'image' && b.corners != null && !(fourPx(b.corners.d) && (b.corners.m == null || fourPx(b.corners.m)))) faults.push(`${at}: corners { d: [tl, tr, br, bl], m: [tl, tr, br, bl] } in px (0 or more)`);
      // the image block's native corner radius: one px for all, or EACH corner its own (owner 8 Dec 2026; value.borderRadii)
      if (b.type === 'image' && b.radius != null && !((Number.isFinite(b.radius) && b.radius >= 0) || (fourPx(b.radius) && b.radius.every(Number.isInteger)))) faults.push(`${at}: radius = whole px, or [tl, tr, br, bl] whole px (the image block's own corner radius, each corner)`);
      if (b.type === 'image' && b.overlay != null && !(Number.isInteger(b.overlay) && b.overlay >= 0 && b.overlay <= 90)) faults.push(`${at}: overlay is a whole % 0-90 (black over the picture: Squarespace's own image overlay)`);
      if (b.type === 'button') {
        if (!plain(b.text) || !b.href) faults.push(`${at}: a button needs text and href`);
        else if (deadLink(b.href, at)) faults.push(deadLink(b.href, at));
        if (b.style != null && !BUTTON_STYLES.includes(b.style)) faults.push(`${at}: button style "${b.style}" (primary, secondary or tertiary: the site-wide button styles)`);
        // an extra look (owner 8 Dec 2026, order e): built as section CSS; its colours are palette names / #hex
        if (b.look != null && (typeof b.look !== 'object' || !Object.keys(b.look).length || Object.entries(b.look).some(([k, v]) => !['fill', 'text', 'border'].includes(k) || !paletteOk(v)))) faults.push(`${at}: look { fill?, text?, border? } (palette colour names or #rrggbb: an extra button look, built as section CSS; border = an outline button's frame)`);
      }
      if (b.type === 'shape') {
        // 4 Dec 2026: a shape may be a LINE only (fill "none" + stroke: the owner's frame over a photo)
        if (b.fill == null || (b.fill !== NO_FILL && b.fill !== 'theme' && !paletteOk(b.fill))) faults.push(`${at}: a shape needs fill (a palette colour name, #rrggbb, "theme" (the theme's own shape colour), or "none" with a stroke)`);
        if (b.fill === NO_FILL && b.stroke == null && b.gradient == null && b.design?.stroke == null) faults.push(`${at}: a shape with fill "none" needs a stroke (else it draws nothing)`);
        // fillAlpha (15 Dec 2026, map row shape.colour "with see-through"): a see-through card, e.g. white at 5% on a dark section
        if (b.fillAlpha != null && (typeof b.fillAlpha !== 'number' || !(b.fillAlpha > 0 && b.fillAlpha < 1) || b.fill === NO_FILL || b.fill === 'theme')) faults.push(`${at}: fillAlpha is a number between 0 and 1 (not 0, not 1) on a shape with a palette colour or #rrggbb fill`);
        for (const m of strokeFaults(b.stroke)) faults.push(`${at}: ${m}`);
      }
      if (b.type === 'accordion') {
        if (!(Array.isArray(b.items) && b.items.length && b.items.every((it) => plain(it.title)))) faults.push(`${at}: an accordion needs items [{ title, body }]`);
        for (const it of b.items ?? []) {
          for (const k of Object.keys(it ?? {})) if (!['title', 'body'].includes(k)) faults.push(`${at}: accordion item field "${k}" (title, body)`);
          if (/<\s*(h[1-6]|div|section|table)\b|\bstyle\s*=/i.test(String(it?.body ?? ''))) faults.push(`${at}: an accordion answer holds headings, boxes or inline styles (only words with em, strong, a, br)`);
        }
        if (b.multiple != null && typeof b.multiple !== 'boolean') faults.push(`${at}: multiple is true or false (more than one row open at a time)`);
        if (b.firstOpen != null && typeof b.firstOpen !== 'boolean') faults.push(`${at}: firstOpen is true or false (Squarespace's own "first item open")`);
        if (b.titleStyle != null && !/^h[1-4]$/.test(String(b.titleStyle))) faults.push(`${at}: titleStyle is h1, h2, h3 or h4 (the accordion's own title font)`);
        needPart('accordion', at);
      }
      if (b.type === 'map') { // W5 (4 Dec 2026): Squarespace's own map block; its look is the site's sample
        const p = b.place ?? {};
        if (!(Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lng) && Math.abs(p.lng) <= 180)) faults.push(`${at}: a map needs place { lat, lng } (numbers)`);
        if (p.zoom != null && !(Number.isInteger(p.zoom) && p.zoom >= 1 && p.zoom <= 20)) faults.push(`${at}: map zoom is a whole number 1 to 20`);
        for (const k of Object.keys(p)) if (!['lat', 'lng', 'zoom', 'title', 'line1', 'line2', 'country'].includes(k)) faults.push(`${at}: map place field "${k}" (lat, lng, zoom, title, line1, line2, country)`);
        for (const k of ['title', 'line1', 'line2', 'country']) if (p[k] != null && !plain(p[k])) faults.push(`${at}: map place ${k} is plain words`);
      }
      if (b.type === 'form') {
        if (!site?.forms?.[b.form]?.id) faults.push(`${at}: form "${b.form}" is not in site.json forms (a form WITH storage: a copied form shows nothing live)`);
        needPart('form', at);
        // (19 Dec 2026) its submit button's extra look, as a button's: section CSS, palette names / #hex
        if (b.look != null && (typeof b.look !== 'object' || !Object.keys(b.look).length || Object.entries(b.look).some(([k, v]) => !['fill', 'text', 'border'].includes(k) || !paletteOk(v)))) faults.push(`${at}: look { fill?, text?, border? } (palette colour names or #rrggbb: the form's submit button look, built as section CSS)`);
      }
      // W5a: a text with its OWN visible background = a real card (W1 trial real-card): an opaque fill is required,
      // so its padding is never hidden padding (W2 A)
      if (b.card) {
        const c = b.card;
        if (b.type !== 'text') faults.push(`${at}: only a text block has a card (other blocks: a shape behind)`);
        if (!paletteOk(c.fill)) faults.push(`${at}: HIDDEN PADDING - a card needs a visible fill (${PALETTE.join(', ')} or #rrggbb, opaque); see-through + padding is refused (W2 A)`);
        if (c.radius != null && !(isInt(c.radius) && c.radius >= 0 && c.radius <= 200)) faults.push(`${at}: card radius in whole px 0-200`);
        for (const dev of ['d', 'm']) if (c.pad?.[dev] != null && !(typeof c.pad[dev] === 'number' && c.pad[dev] >= 0 && c.pad[dev] <= 20)) faults.push(`${at}: card pad.${dev} in % of the block width, 0-20`);
        for (const k of Object.keys(c)) if (!['fill', 'radius', 'pad'].includes(k)) faults.push(`${at}: card field "${k}" (fill, radius, pad)`);
      }
      if (b.type === 'code') {
        counts.code++;
        const file = look.code?.[b.part];
        // (the tool's own parts, as round-photo for arch photos (owner 8 Dec 2026), need no look kit entry)
        if (!file && !TOOL_CODE_PARTS[b.part]) faults.push(`${at}: code part "${b.part}" is not in the look kit (site.json look.code)`);
        else if (file && !exists(file)) faults.push(`${at}: the code part file ${file} is missing`);
        if (b.img != null && !site?.images?.[b.img]) faults.push(`${at}: picture "${b.img}" is not in site.json images`);
      }
      // D6: offset = the last choice, small, per device, with its reason
      if (b.offset) {
        counts.offsets++;
        const o = b.offset;
        if (!String(o.why ?? '').trim()) faults.push(`${at}: an offset needs its reason ("why": the grid, Align and the native settings cannot reach the place)`);
        for (const dev of ['d', 'm']) {
          if (o[dev] == null) continue;
          if (!(Array.isArray(o[dev]) && o[dev].length === 2 && o[dev].every((n) => typeof n === 'number'))) faults.push(`${at}: offset.${dev} must be [x, y] in px`);
          else if (o[dev].some((n) => Math.abs(n) > 20)) faults.push(`${at}: offset.${dev} ${JSON.stringify(o[dev])} is over 20px (D6: small offsets only; move by whole rows / columns)`);
        }
        for (const k of Object.keys(o)) if (!['d', 'm', 'why'].includes(k)) faults.push(`${at}: offset.${k}: only an Offset (no scale, skew or rotate)`);
      }
      if (b.phoneCopyWhy !== undefined && b.dvis === false) {
        counts.phoneCopies++;
        const twin = s.blocks.find((o) => o !== b && o.at === b.at.replace(/ \(phone copy\)$/, ''));
        if (!String(b.phoneCopyWhy ?? '').trim()) faults.push(`${at}: a phone copy needs its reason ("why")`);
        if (twin && b.type === 'text' && plain(wordsOf(twin)) === plain(wordsOf(b)) && twin.style === b.style) faults.push(`${at}: PHONE COPY NOT NEEDED - the same words and style as the desktop block (one block takes its own phone place)`);
      }
    }
    // the picture's overlay COLOUR and the card-photo GRADIENT (look kit 17; work order 4 W4-B, 5 Dec 2026)
    for (const b of s.blocks.filter((x) => x.type === 'image')) {
      if (b.overlayColor != null && !/^#[0-9a-fA-F]{6}$/.test(String(b.overlayColor))) faults.push(`${b.at}: overlayColor must be #rrggbb`);
      if (b.gradient != null && b.gradient !== 'card') faults.push(`${b.at}: gradient "${b.gradient}" (only "card": the look kit's gradient over card photos)`);
      if (b.gradient && b.overlay) faults.push(`${b.at}: a photo has an overlay OR the card gradient, not both`);
    }
    // NO PHONE COPY OF ANY BLOCK (owner, 5 Dec 2026, work order 4 rule 8): a desktop-only block (mvis false) with a
    // phone-only twin (dvis false) of the SAME content is a phone copy, whatever its kind (before: only texts were
    // judged; Wellness had twin buttons). One block takes its own phone place (m) instead.
    {
      const sig = (b) => (b.type === 'button' ? `button|${plain(b.text)}|${b.href}` : b.type === 'image' ? `image|${b.img}`
        : b.type === 'shape' ? `shape|${JSON.stringify(b.fill)}|${JSON.stringify(b.stroke ?? null)}` : b.type === 'line' ? 'line'
        : b.type === 'code' ? `code|${b.part}` : b.type === 'text' ? `text|${plain(wordsOf(b))}|${b.style}` : null);
      const deskOnly = s.blocks.filter((b) => b.mvis === false && b.dvis !== false && !b.unit);
      for (const p of s.blocks.filter((b) => b.dvis === false && b.mvis !== false && !b.unit && b.phoneCopyWhy === undefined)) {
        const twin = deskOnly.find((d) => sig(d) && sig(d) === sig(p));
        if (twin) faults.push(`${p.at}: PHONE COPY of a ${p.type} (the same content as ${twin.at}, desktop only): no phone copies of any block - ONE block with its own phone place (m)`);
      }
    }
    // two texts on the same cells (per device, both visible there)
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i]; const c = texts[j];
      if (a.dev === c.dev && overlap(a.b[a.dev], c.b[c.dev])) faults.push(`${a.b.at} and ${c.b.at}: two texts on the same cells (${a.dev === 'd' ? 'desktop' : 'phone'})`);
    }
  }
  for (const f of look.css ?? []) if (!exists(f)) faults.push(`look kit: the CSS part file ${f} is missing`);
  if (counts.blocks && counts.code / counts.blocks > 0.25) faults.push(`code blocks: ${counts.code} of ${counts.blocks} (over 25%)`);
  // AT MOST 2 CODE SECTIONS A PAGE (owner, design method 5 Dec 2026 point 4; made a check in W6; 6 Dec: only WHOLE
  // sections made in code count, small code blocks do not: isCodeSection)
  const codeSecs = (x.sections ?? []).filter(isCodeSection).map((s) => `s${s.n}`);
  if (codeSecs.length > MAX_CODE_SECTIONS) faults.push(`code sections: ${codeSecs.length} (${codeSecs.join(', ')}); at most ${MAX_CODE_SECTIONS} whole sections made in code a page (small code blocks do not count; the owner's design method)`);
  // never the banned name (W6 hard rule; data/private/banned-words.txt)
  if (bannedHits(JSON.stringify(x.sections ?? []), words).length) faults.push('the page holds a banned word (data/private/banned-words.txt): never that name on a website');
  if (counts.blocks > 60) warnings.push(`${counts.blocks} blocks on the page (over 60)`);
  if (counts.blocks && counts.offsets / counts.blocks > 0.2) warnings.push(`offsets: ${counts.offsets} of ${counts.blocks} blocks (over 20 of 100, the owner's rough feel)`);
  if (counts.texts && counts.phoneCopies / counts.texts > 0.07) warnings.push(`phone copies: ${counts.phoneCopies} of ${counts.texts} text blocks (over 7 of 100, the owner's rough feel)`);
  faults.push(...codeRepeatFaults(x, look, read), ...startNumberFaults(x, look, read));
  return { faults, warnings, counts };
}

/** THE PLANNED FOOTER (owner, 5 Dec 2026, EVERY site, like the header plan): site.json "footer" = { about, sections:
 *  [ <a section in the page format: theme, rows, gap, blocks> ] }. Drawn in every design instead of the site's current
 *  footer, approved with Home, built ONCE at the site end from the same plan (squarespace/build-footer.mjs, backup
 *  first). The footer build makes plain native blocks only: text, button, line, shape, image (a logo; 5 Dec 2026: her
 *  approved footer) (no units, copies, lists,
 *  backgrounds, anchors yet). -> { x (the expansion, or null when the site has no plan), faults, warnings }. Pure. */
export const FOOTER_KINDS = ['text', 'button', 'line', 'shape', 'image'];
export function checkFooter(site, { exists = () => true, read = () => '' } = {}) {
  const f = site?.footer;
  if (f == null) return { x: null, faults: [], warnings: [] };
  const faults = [];
  if (typeof f !== 'object' || Array.isArray(f)) return { x: null, faults: ['footer: must be { about, sections: [...] }'], warnings: [] };
  for (const k of Object.keys(f)) if (!['about', 'sections'].includes(k)) faults.push(`footer: field "${k}" is not in the format (about, sections)`);
  const secs = Array.isArray(f.sections) ? f.sections : [];
  if (!secs.length) faults.push('footer: sections [ ... ] (one or more, in the page section format) are missing');
  secs.forEach((s, i) => {
    for (const k of ['copyOf', 'change', 'list', 'background', 'anchor']) if (s?.[k] != null) faults.push(`footer s${i + 1}: "${k}" is not built in a footer (theme, rows, gap and blocks only)`);
    for (const b of s?.blocks ?? []) {
      if (b.unit) faults.push(`footer s${i + 1} ${b.key ?? b.unit}: no units in a footer (plain blocks only)`);
      else if (!FOOTER_KINDS.includes(b.type)) faults.push(`footer s${i + 1} ${b.key ?? '?'}: a ${b.type} block is not built in a footer (${FOOTER_KINDS.join(', ')})`);
      if (b.phoneCopy || b.offset) faults.push(`footer s${i + 1} ${b.key ?? '?'}: no offset or phone copy in a footer`);
    }
  });
  const plainSecs = secs.filter((s) => s && !s.copyOf && !s.list).map((s) => ({ ...s, blocks: (s.blocks ?? []).filter((b) => !b.unit) }));
  const x = expandPage({ page: 'footer', title: 'Footer', sections: plainSecs }, site);
  for (const s of x.sections) for (const b of s.blocks) b.at = `footer ${b.at}`;
  const r = plainSecs.length ? checkExpanded(x, site, { exists, read }) : { faults: [], warnings: [] };
  faults.push(...r.faults.map((t) => (t.startsWith('footer') ? t : `footer: ${t}`)));
  return { x, faults, warnings: r.warnings.map((t) => `footer: ${t}`) };
}

/** THE COLOUR PLAN (owner, 5 Dec 2026, work order 4 rule 1, every site): site.json "colours" =
 *  { about, palette: { <name>: "#rrggbb" }, themes: { <section colour theme>: { background, heading, body, label, line,
 *    button, buttonText, overlay } (each a palette name) }, photoOverlay: <palette name> }.
 *  Contrast (WCAG): body text and small labels at least 4.5:1 on the background, large headings at least 3:1; button
 *  text under 3:1 is a fault, under 4.5:1 a warning. -> { faults, warnings, contrast: [{ theme, role, ratio }] }. Pure. */
export const COLOUR_ROLES = ['background', 'heading', 'body', 'label', 'line', 'button', 'buttonText', 'overlay'];
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) / 255);
const lum = (h) => { const [r, g, b] = hexRgb(h).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrastRatio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
/** The site's 5 colours as #RRGGBB by name (white, lightAccent, accent, darkAccent, black), from the client's
 *  foundation.json palette (that order) when checkPage read it; null when unknown (pure tests). */
export const siteSlots = (site) => site?.__slots ?? null;
/** The approved extra colours of the site (site.json colours.extra: { "#RRGGBB": "why / the owner's OK" }), upper case. */
export const extraColours = (site) => new Set(Object.keys(site?.colours?.extra ?? {}).map((h) => h.toUpperCase()));
/** The faults of one text colour of the list (pure; work order 6, owner 8 Dec 2026: colours by NAME). */
export function textColourFaults(color, site, at) {
  const c = String(color);
  if (PALETTE.includes(c)) return [];
  if (!/^#[0-9a-fA-F]{6}$/.test(c)) return [`${at}: text colour "${c}" (one of the site's colours by name: ${PALETTE.join(', ')}; or an approved extra #rrggbb)`];
  const slot = Object.entries(siteSlots(site) ?? {}).find(([, h]) => String(h).toUpperCase() === c.toUpperCase())?.[0];
  if (slot) return [`${at}: text colour ${c} is the site colour "${slot}": write "color": "${slot}" (stored as Squarespace's own colour, no style)`];
  if (!extraColours(site).has(c.toUpperCase())) return [`${at}: text colour ${c} is not one of the site's 5 colours and not an approved extra colour (site.json colours.extra { "${c.toUpperCase()}": "<why + the owner's OK>" }), or use the nearest site colour`];
  return [];
}

export function checkColours(site) {
  const c = site?.colours; const faults = []; const warnings = []; const contrast = [];
  if (c == null) return { faults, warnings, contrast };
  if (typeof c !== 'object' || Array.isArray(c)) return { faults: ['colours: must be { about, palette, themes, photoOverlay }'], warnings, contrast };
  for (const [h, why] of Object.entries(c.extra ?? {})) if (!/^#[0-9a-fA-F]{6}$/.test(h) || !String(why ?? '').trim()) faults.push(`colours.extra: "${h}" needs to be #rrggbb with its reason and the owner's OK`);
  for (const k of Object.keys(c)) if (!['about', 'palette', 'themes', 'photoOverlay', 'pill', 'extra'].includes(k)) faults.push(`colours: field "${k}" is not in the format (about, palette, themes, photoOverlay, pill)`);
  const pal = c.palette && typeof c.palette === 'object' ? c.palette : {};
  if (!Object.keys(pal).length) faults.push('colours: palette { <name>: "#rrggbb" } is missing');
  for (const [n, v] of Object.entries(pal)) {
    if (!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(n)) faults.push(`colours: palette name "${n}" (letters, digits, -)`);
    if (!/^#[0-9a-fA-F]{6}$/.test(String(v))) faults.push(`colours: palette ${n} = "${v}" is not #rrggbb`);
  }
  const hex = (n) => (/^#[0-9a-fA-F]{6}$/.test(String(pal[n])) ? pal[n] : null);
  const themes = c.themes && typeof c.themes === 'object' ? c.themes : {};
  if (!Object.keys(themes).length) faults.push('colours: themes { <section colour theme>: { background, heading, body, label, line, button, buttonText, overlay } } are missing');
  for (const [t, roles] of Object.entries(themes)) {
    for (const k of Object.keys(roles ?? {})) if (!COLOUR_ROLES.includes(k)) faults.push(`colours.themes.${t}: "${k}" is not a colour role (${COLOUR_ROLES.join(', ')})`);
    for (const r of COLOUR_ROLES) {
      if (roles?.[r] == null) faults.push(`colours.themes.${t}: ${r} is missing`);
      else if (!hex(roles[r])) faults.push(`colours.themes.${t}.${r}: "${roles[r]}" is not a name in the palette`);
    }
    const bg = hex(roles?.background);
    if (!bg) continue;
    for (const [role, min, onto, soft] of [['body', 4.5, bg], ['label', 4.5, bg], ['heading', 3, bg], ['buttonText', 3, hex(roles?.button), 4.5]]) {
      const fg = hex(roles?.[role]); if (!fg || !onto) continue;
      const ratio = contrastRatio(fg, onto); contrast.push({ theme: t, role, ratio });
      if (ratio < min) faults.push(`colours.themes.${t}: ${role} ${roles[role]} on ${role === 'buttonText' ? roles.button : roles.background} = ${ratio}:1 contrast (at least ${min}:1)`);
      else if (soft && ratio < soft) warnings.push(`colours.themes.${t}: ${role} ${roles[role]} on ${roles.button} = ${ratio}:1 (under ${soft}:1 for small text)`);
    }
  }
  // the PILL colours (owner W4B-1): Monospace text on a text card, set by the look kit part "native component: pill"
  if (c.pill != null) {
    if (!hex(c.pill?.fill) || !hex(c.pill?.text)) faults.push('colours.pill: { fill, text } must be palette names');
    else { const ratio = contrastRatio(hex(c.pill.text), hex(c.pill.fill)); contrast.push({ theme: 'pill', role: 'text', ratio }); if (ratio < 4.5) faults.push(`colours.pill: text ${c.pill.text} on ${c.pill.fill} = ${ratio}:1 contrast (at least 4.5:1)`); }
  }
  faults.push(...pillVariantFaults(c)); // the named pill variants (15 Dec 2026, squarespace/pill-variants.mjs)
  if (c.photoOverlay == null) faults.push('colours: photoOverlay (the ONE overlay colour of every photo) is missing');
  else if (!hex(c.photoOverlay)) faults.push(`colours.photoOverlay: "${c.photoOverlay}" is not a name in the palette`);
  return { faults, warnings, contrast };
}

/** A page against the site's colour plan (pure): every section theme has a plan; every #rrggbb a block uses is a plan
 *  colour ("every page uses only this plan"). Palette words of the site styles (white, accent ...) are the site's own. */
export function pageColourFaults(x, site) {
  const c = site?.colours; if (!c?.palette || !c?.themes) return [];
  const hexes = new Set(Object.values(c.palette).map((v) => String(v).toUpperCase()));
  const out = [];
  for (const s of x?.sections ?? []) {
    const t = s.theme ?? 'white';
    if (!c.themes[t]) out.push(`${s.blocks?.[0]?.at?.replace(/ [^ ]*$/, '') ?? `s${s.n}`}: colour theme "${t}" has no colour plan (site.json colours.themes)`);
    for (const b of s.blocks ?? []) {
      const used = [b.color, b.fill, b.stroke?.color, b.card?.fill, b.overlayColor].filter((v) => /^#[0-9a-fA-F]{6}$/.test(String(v)));
      for (const v of used) if (!hexes.has(String(v).toUpperCase())) out.push(`${b.at}: colour ${v} is not in the site's colour plan (site.json colours.palette)`);
    }
    for (const st of s.background?.gradient?.stops ?? []) { const v = String(st).split(/\s+/)[0]; if (/^#[0-9a-fA-F]{6}$/.test(v) && !hexes.has(v.toUpperCase())) out.push(`s${s.n}: gradient colour ${v} is not in the site's colour plan`); }
  }
  return out;
}

/** The design faults of the SITE (pure; owner 5 Dec 2026): a site without a footer plan cannot be designed. */
export const siteDesignFaults = (site) => [
  ...(site?.colours ? [] : ['SITE: no colour plan: add "colours" to site.json (the colours of each kind of section: background, heading, body, label, line, button, button text, photo overlay; knowledge/LAYOUT-LIST.md "colours"), shown once on the card']),
  ...(site?.footer ? [] : ['SITE: no footer plan: add a "footer" to site.json (its sections, columns, links, contact details, locations, buttons, colours; knowledge/LAYOUT-LIST.md "footer"), drawn here and approved with Home']),
];

/** Reads and checks a page of a client: -> { x (the expansion), site, faults, warnings, counts }. */
export function checkPage(client, page, { siteFile = null, pageFile = null } = {}) {
  const site = readSite(client, { file: siteFile });
  const list = readPage(client, page, { file: pageFile });
  const x = expandPage(list, site, { pageOf: pageReader(client, pageFile ? path.dirname(pageFile) : undefined) });
  const dir = designDir(client);
  const io = { exists: (f) => fs.existsSync(path.join(dir, f)), read: (f) => fs.readFileSync(path.join(dir, f), 'utf8') };
  let fd = null; try { fd = JSON.parse(fs.readFileSync(path.join(dir, '..', 'foundation.json'), 'utf8')); } catch { /* no foundation yet */ }
  const geo = gridGeometry(fd);
  const r = checkExpanded(x, site, { ...io, geo });
  // SOFT PHOTOS from the list alone (root cause 9 Dec 2026; scripts/list-photo-sharpness.mjs)
  r.faults.push(...softPhotoFaults(x, photoSizesOf(site, dir), { geo }));
  // NO CODE OR CSS WITHOUT A LOGGED KNOWLEDGE SEARCH (owner 9 Dec 2026; scripts/knowledge.mjs)
  r.faults.push(...searchFaults(x, site, readSearchLog(client)));
  // A VIDEO SPOT PLANNED AS A PICTURE (owner 14 Dec 2026, alexmorgan: 'few videos are still not actual videos'): a picture
  // with a TikTok / YouTube / Video label under it and no player in its section (squarespace/video-spots.mjs)
  r.faults.push(...listSpotItems(list));
  // the planned footer is part of every page's design: its faults stop the design and the build of every page
  const ft = checkFooter(site, io);
  const cl = checkColours(site);
  const colourFaults = [...cl.faults, ...pageColourFaults(x, site), ...pageColourFaults(ft.x, site)];
  // OWNER-APPROVED EXCEPTIONS (owner 8 Dec 2026, item 20; squarespace/exceptions.mjs): a fault his listed exception names
  // is accepted (and said); every other fault stays; a bad or unapproved entry is said too
  const ex = readExceptions(client, { site });
  const ap = applyExceptions([...r.faults, ...ft.faults, ...colourFaults], ex, { page: x.page ?? page });
  const exNotes = [...ap.accepted.map((a) => acceptedLine(a)), ...ex.filter((e) => !e.approved).map((e) => `EXCEPTION NOT USED "${e.name ?? '?'}": ${e.refusedWhy}`)];
  return { x, site, ...r, faults: [...ap.kept, ...exceptionProblems(site.exceptions), ...clientCodeProblems(site.clientCode)], warnings: [...r.warnings, ...ft.warnings, ...cl.warnings, ...exNotes], accepted: ap.accepted, footer: ft.x, contrast: cl.contrast };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [client, page] = process.argv.slice(2);
  if (!client || !page) { console.log('usage: node scripts/layout-check.mjs <clientId> <page>'); process.exit(2); }
  const r = checkPage(client, page);
  // PROOF OF ORIGIN (work order 6): the list must come from the converter; no scripts in the design folder
  const { pageOriginFaults } = await import('../squarespace/list-origin.mjs');
  r.faults.push(...pageOriginFaults(path.join(designDir(client), '..'), page));
  console.log(`LIST CHECK ${client} ${page}: ${r.counts.blocks} blocks in ${r.x.sections.length} sections; code ${r.counts.code}, offsets ${r.counts.offsets}, phone copies ${r.counts.phoneCopies}`);
  for (const f of r.faults) console.log(`  FAULT ${f}`);
  for (const w of r.warnings) console.log(`  WARNING ${w}`);
  console.log(r.faults.length ? `${r.faults.length} fault(s): fix the LIST (never the page)` : 'no faults');
  process.exitCode = r.faults.length ? 1 : 0;
}
