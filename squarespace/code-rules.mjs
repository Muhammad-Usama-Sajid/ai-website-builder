// THE CODE RULE (owner, 2 Dec 2026: "you are using custom CSS to change colour and sizing ... I never told you to do
// this, and I told you to use the FAQ / accordion section and modify that instead of adding each thing separately").
// The gate's CODE SHARE measured only the AREA of code blocks; tiny code blocks (pills, lines, icons) held big <style>
// parts that changed the size, spacing and colour of NATIVE blocks, plus scripts for a hand-built accordion. One site
// pages passed at 11-19% "code" with 12,000-48,000 characters of hidden style each.
//
// The owner's answers the same day (archive/owner-rules/feedback-no-hidden-code.md):
//   1. when native cannot reach the design: text size +-2px, gaps +-8px, block sizes +-16px are accepted
//      (design-match.mjs NATIVE_TOLERANCE); visible faults (overlap, cut text, wrong colour) never;
//   2. pills / labels, thin lines, small icons: NATIVE + one site-wide style, NO code blocks (pill = text in Paragraph 3
//      or Monospace + one site-wide pill CSS part; line = native line block; icon = uploaded image / SVG in a native
//      image block);
//   3. accordion / FAQ / tabs / read-more rows: ALWAYS the native accordion block, styled by the one site-wide
//      accordion part (recipes/native-component-css.mjs); a small look difference is accepted;
//   4. scripts: normally none. Only a carousel or scrolling testimonials may need one: the builder does NOT stop, it
//      writes the question to knowledge/QUESTIONS-FOR-OWNER.md (page, section, what the script does) and goes on;
//      the script is allowed only when listed in data/clients/<id>/design/allowed-scripts.json after his answer
//      ([{ "page"?: "<slug>", "match": "<text in the script>", "ownerDecision": "<his words, date>" }]).
//
// Pure (no browser): from the code parts of one page (scripts/code-audit.mjs codeStrings: every code block, and any
// other string with <style> / <script>, with its block id) it returns the CODE RULE items of the finish gate
// (NOT_WAIVABLE in finish-page.mjs: no accepted.json entry and no ownerDecision can hide them). Generic for every site.
// The site-wide Custom CSS parts that quick.mjs guards (buttons, gradients, photo treatments, "native component:"
// parts, the label / pill text style) are not code blocks and are not judged here. A code block holding only an
// <iframe> embed (a map, a booking widget) is allowed.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cssParts } from './css-parts.mjs';
import { calcParts, mixedCalc } from './layout-list.mjs';
import { nativeFirstRefusal, envWaiver, cssNativeRow } from './sqsp-map.mjs';
import { entryOk, annotatedList, readSnapshot, normText, hashOf } from './approvals.mjs';
import { bloomRefusal, assertNoBanned } from './hard-rules.mjs';
import { ownerCssPermission, rulesOf } from './owner-permissions.mjs';
import { readClientCode, withoutClientCode } from './exceptions.mjs';

const TOOL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Squarespace's own parts and global targets: a selector naming one of these changes native blocks. */
// (Global tags - body, h2, p, header ... - fail by selfContained's first-part rule: they name no own class / id.)
const NATIVE = /fe-block|\bsqs-|\.sqs|section\[|data-section-id|data-block|html-block|#block-|\.page-section|\.content-wrapper|#page(?![\w-])|#siteWrapper|\.header(?![\w-])|\.footer(?![\w-])|:root/i;
const NATIVE_FIX = 'build it NATIVE with one site-wide style: a pill / label = text in Paragraph 3 or Monospace + the site-wide pill part; a line = a native line block; an icon = the SVG / picture uploaded into a native image block; a box / card = a native shape; sizes and spacing = the native settings (a difference up to 2px text, 8px gaps, 16px sizes is accepted)';

const stylesOf = (s) => [...String(s).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
const scriptsOf = (s) => [...String(s).matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
const markupOf = (s) => String(s).replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '');

/** The class names and ids a piece of markup defines. */
export function ownNames(markup) {
  const names = new Set();
  for (const m of String(markup).matchAll(/\bclass\s*=\s*["']([^"']*)["']/gi)) for (const c of m[1].split(/\s+/).filter(Boolean)) names.add(`.${c}`);
  for (const m of String(markup).matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)) names.add(`#${m[1].trim()}`);
  return names;
}

/** Every selector of a style text (comments, @media / @supports wrappers and @keyframes steps left out). */
export function selectorsOf(css) {
  const clean = String(css).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, '');
  const out = [];
  for (const m of clean.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    for (const sel of m[1].split(',').map((x) => x.trim()).filter(Boolean)) if (!sel.startsWith('@')) out.push(sel);
  }
  return out;
}

/** True when a selector stays inside its own markup: no native part, and its first part names an own class / id. */
export function selfContained(sel, own) {
  if (NATIVE.test(sel)) return false;
  const first = sel.split(/\s*[>+~]\s*|\s+/)[0] ?? '';
  const names = first.match(/[.#][A-Za-z_][\w-]*/g) ?? [];
  return names.length > 0 && names.some((n) => own.has(n));
}

/** A hand-built accordion / FAQ / tabs / read-more in a code block's markup or script. */
export const HAND_ACCORDION = /<details\b|<summary\b|aria-expanded|role\s*=\s*["']tab|classList\.toggle\(|\.open\s*=\s*!|toggleAttribute\(\s*["']open/i;

/** A code block that is only an embed (an <iframe>: a map, a booking widget) and draws nothing itself. */
export const embedOnly = (html) => {
  const m = markupOf(html);
  return /<iframe\b/i.test(m) && !stylesOf(html).length && !scriptsOf(html).length
    && !m.replace(/<iframe[\s\S]*?(<\/iframe>|\/>)/gi, '').replace(/<\/?(div|p|span)\b[^>]*>/gi, '').trim();
};

/** Does an approved-list entry match this text? (an approved-design snapshot entry: the whole part, whitespace ignored) */
export const entryMatches = (a, text) => (a.snapshotText ? normText(text).includes(a.snapshotText) : a.snapshotCss ? hashOf(text) === a.snapshotCss : !!a.match && String(text).includes(a.match));
// REAL APPROVALS (work order 3 W2 F, owner D7): an entry approves only through approvals.mjs entryOk: in the GATE
// ('gate') also an entry from before W2 (for the parts already on a page); at the SAVE step ('save': something NEW) only
// the approved-design snapshot or a real "OK ..." board comment of the owner. A free text "ownerDecision" alone: nothing new.
const allowedScript = (text, page, allowed, mode = 'gate') => (allowed ?? []).some((a) => a && a.kind !== 'code' && entryOk(a, mode) && entryMatches(a, text) && (!a.page || page == null || a.page === page));
/** A coded part / section the owner approved for this page (design/allowed-code.json: { page?, match, ownerDecision }). */
const approvedCode = (html, page, allowed, mode = 'gate') => (allowed ?? []).some((a) => a && a.kind === 'code' && entryOk(a, mode) && entryMatches(a, html) && (!a.page || page == null || a.page === page));

// HIS OK CODE REPLACES NATIVE PARTS (owner 19 Dec 2026, rule book B3 "never ask about what is already decided"; Brightleaf
// Bridal Parties stopped for an extra "OK ACCEPT ... ornament code bars" because the design check still wanted the 2 old
// native lines): an allowed-code.json entry WITH his "OK CODE <name>" board comment (commentId; when the list is read by
// allowedScriptsOf the comment is checked on the card) and `replaces` (the design parts it stands for: a kind "line",
// "shape", "text", or the start of the check's label, e.g. "line 64x1", 'text "01"') -> the entries that count (pure).
export const replacingCode = (allowed, page = null) => (allowed ?? []).filter((a) => a && a.kind === 'code' && a.commentId
  && (a._approval ? a._approval.via === 'comment' : true) && Array.isArray(a.replaces) && a.replaces.length && (!a.page || page == null || a.page === page));
const flat = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
/** The approved code entry that replaces one design part the other page lacks, or null (pure). part = the design's
 * measured element ({ kind, x, y, w, h, text }); name = its check label; codes = the other page's code blocks in that
 * section ({ x, y, w, h, mark: its html, words: its words }); pad = px around a code block. The part's middle lies in
 * the block, the block is the entry's (entryMatches), `replaces` names the part, and a text's words are in the block
 * (a number text: a number is in the block). */
export function replacedBy(part, name, codes, entries, pad = 24) {
  const cx = part.x + part.w / 2; const cy = part.y + part.h / 2;
  const named = (r) => { const s = flat(r); return !!s && (s === part.kind || flat(name).startsWith(s)); };
  for (const c of codes ?? []) {
    if (cx < c.x - pad || cx > c.x + c.w + pad || cy < c.y - pad || cy > c.y + c.h + pad) continue;
    // (a number text: any number of the block, as a count-up shows "00" until it runs; Northwind 2 stats bar at 390)
    const num = /^\d[\d.,+%]*$/.test(flat(part.text));
    if ((part.kind === 'text' || part.kind === 'button') && !flat(c.words).includes(flat(part.text)) && !(num && /(^| )\d[\d.,+%]*( |$)/.test(flat(c.words)))) continue;
    const e = entries.find((a) => entryMatches(a, c.mark ?? '') && a.replaces.some(named));
    if (e) return e;
  }
  return null;
}

// ---------------------------------------------------------------- INLINE TEXT STYLES (3 Dec 2026)
// Owner's NO HIDDEN CODE rule, found 3 Dec 2026 (one site: all 768 text blocks of the 13 new pages had
// font-size:min(...), line-height, margin, letter-spacing, text-shadow ... inline in their html). The live page used
// them, the Squarespace editor did not: the owner saw bigger, overlapping text in the editor, and a client edit loses
// them. Native = the site text styles (h1-h4, p.sqsrte-large / p / p.sqsrte-small, <pre><code>) + native marks.
// Allowed style attributes: white-space:pre-wrap and text-align on the paragraph / heading (the editor writes both),
// the editor's colour span (class sqsrte-text-color--custom, color only), a line-through span. Everything else is a
// NOT_WAIVABLE "CODE RULE inline text style" item (allowed-code.json does not pass it). Fix: recipes/native-text.mjs.

/** A style attribute's text as { prop: value } (lower-case names, trimmed values). */
export function styleProps(style) {
  const out = {};
  for (const d of String(style ?? '').split(';')) { const i = d.indexOf(':'); if (i > 0) { const k = d.slice(0, i).trim().toLowerCase(); if (k) out[k] = d.slice(i + 1).trim(); } }
  return out;
}

/** The NOT native inline style properties of a text block's html: ["h4 font-size", "span text-shadow", ...] (pure). */
export function inlineTextStyleFaults(html) {
  const bad = [];
  for (const m of String(html ?? '').matchAll(/<([a-z][a-z0-9]*)\b([^>]*?)\sstyle\s*=\s*"([^"]*)"/gi)) {
    const tag = m[1].toLowerCase(); const cls = (/\bclass\s*=\s*"([^"]*)"/i.exec(m[2]) ?? [])[1] ?? '';
    for (const [k, v] of Object.entries(styleProps(m[3]))) {
      const blockTag = /^(h[1-6]|p|pre|li)$/.test(tag);
      const ok = (k === 'white-space' && /^pre-wrap$/i.test(v))
        || (k === 'text-align' && blockTag && /^(left|center|right|justify|start|end)$/i.test(v))
        || (k === 'color' && tag === 'span' && /\bsqsrte-text-color--/.test(cls))
        || (k === 'text-decoration' && tag === 'span' && /^line-through$/i.test(v));
      if (!ok) bad.push(`${tag} ${k}`);
    }
  }
  return bad;
}

/** The gate item of one text block (or null). */
export function inlineTextStyleItem(id, html) {
  const bad = inlineTextStyleFaults(html); if (!bad.length) return null;
  const props = [...new Set(bad.map((b) => b.split(' ')[1]))];
  return `CODE RULE inline text style [block ${id}]: ${props.join(', ')} -> native text style (the nearest of Heading 1-4 / Paragraph 1-3 / Monospace + <em> / <strong> / colour span; spacing by grid rows): node squarespace/recipes/native-text.mjs <site> <page> --client <id> --write (a size difference up to 2px is accepted)`;
}

/**
 * The CODE RULE items of one page. `codes` = [{ id, html, code }] (code = a code block; other entries are strings of
 * other blocks that carry <style> / <script>); `allowedScripts` = the owner-approved list. Item texts start with
 * "CODE RULE".
 */
import { transformSig } from './design-options.mjs';
/** A WHOLE code section = its code blocks cover at least this share of the section on desktop (the same rule as
 *  scripts/layout-check.mjs isCodeSection, owner 6 Dec 2026). Below it the code blocks are small code blocks. */
export const CODE_SECTION_SHARE = 0.5;
/** Small code blocks per page that pass without a per-item OK (owner 6 Dec 2026: "medium numbers per page"). */
export const SMALL_CODE_MAX = 10;

export function codeRuleItems(codes, { page = '', allowedScripts = [], mode = 'gate', reasons = {} } = {}) {
  const items = [];
  const nudged = (codes ?? []).filter((c) => c.transform);
  // NO TRANSFORM NUDGES (owner, 2 Dec 2026, a picture of Design > Transforms "Offset Y 16.3px": "you are using these
  // design things for almost every element on Home; I don't think it's necessary, 100% the same is not needed; if you
  // are stuck at alignments ask me"). Place blocks on the grid; a small difference is accepted.
  // WORK ORDER 3 W2 B (owner D6, 3 Dec 2026): Design > Transforms > Offset is the LAST choice and ALLOWED when: offset
  // only, at most 20px on each axis, the phone has its own value, and the job says why (reasons.offsets[id]). An
  // UNDECLARED scale or skew stays refused; rotate only for a line turned a quarter turn. OWNER METHODS (9 Dec 2026):
  // Scale, Opacity and Offset are normal tools when the block list declares them (design / mdesign, the pass below). The gate proves "last choice" by measuring
  // (design-match OFFSET NOT NEEDED). (Before W2 every transform was refused.)
  for (const c of nudged) {
    // 6 Dec 2026 (owner: the general Design options): a transform the block list DECLARED (design / mdesign: the approved
    // design shows it) passes when it is EXACTLY that one; any other transform is judged as before
    if (c.sig && (reasons?.designs ?? []).includes(c.sig)) continue;
    const faults = c.tfaults ?? [c.transform];
    if (faults.length) { items.push(`CODE RULE block transform [block ${c.id}]: ${faults.join(', ')}${faults.some((f) => /without the phone/.test(f)) ? ` (${c.transform})` : ''} -> a Scale / Opacity / Offset the block list DECLARES (design / mdesign) is a normal tool (owner methods 9 Dec 2026, knowledge/NATIVE-PLAYBOOK.md: e.g. Scale ~90% for even inner space in a card): write it in the list; Skew never; an undeclared Offset only as the LAST choice (grid rows / columns, then Align, then proven native settings first): at most ${OFFSET_MAX_PX}px, desktop and phone each its own value, the job says why; a difference up to 8px is accepted; if the place really cannot work natively, ASK the owner`); continue; }
    if (!String(reasons?.offsets?.[c.id] ?? '').trim()) items.push(`CODE RULE offset without a reason [block ${c.id}]: ${c.transform} -> an Offset is the last choice (owner D6): the job / block list gives its "why" (offset: { d, m, why }), or the block goes back to 0 and is placed by grid rows, columns and Align`);
  }
  let smallCount = 0;
  for (const { id = '', html = '', code = true, text = false, small = false } of (codes ?? []).filter((c) => !c.transform && !c.layout)) {
    const tag = id ? ` [block ${id}]` : '';
    // a native TEXT block (3 Dec 2026): only native inline styles; never waived by allowed-code.json
    if (text) { const it = inlineTextStyleItem(id, html); if (it) items.push(it); if (!/<style|<script/i.test(html)) continue; }
    if (code && embedOnly(html)) continue;
    const own = ownNames(markupOf(html));
    const css = stylesOf(html).join('\n');
    const outside = selectorsOf(css).filter((s) => !selfContained(s, own));
    const before = items.length;
    if (outside.length) {
      const props = [...new Set([...css.matchAll(/([a-z-]+)\s*:\s*[^;{}]+/gi)].map((m) => m[1].toLowerCase()).filter((p) => !/^(https?|data)$/.test(p)))].slice(0, 8);
      items.push(`CODE RULE style on native blocks${tag}: ${outside.length} rule(s) reach outside this code block (${outside.slice(0, 3).map((s) => `"${s.slice(0, 60)}"`).join(', ')}${outside.length > 3 ? ', ...' : ''}; changes ${props.join(', ') || 'styles'}) -> remove them; set the native value instead (text style, block size / padding, section settings; a difference up to 2px text, 8px gaps, 16px sizes is accepted)`);
    }
    // ONE approval for a code block that runs a script (owner 8 Dec 2026): his "OK CODE <name>" (allowed-code.json) for
    // the block, or an older "OK SCRIPT <name>" (allowed-scripts.json) for the script; small code blocks WITHOUT a
    // script need no OK (code-size.mjs)
    const blockOk = approvedCode(html, page, allowedScripts, mode);
    const notAllowed = blockOk ? [] : scriptsOf(html).filter((s) => s.trim() && !allowedScript(s, page, allowedScripts, mode) && !approvedCode(s, page, allowedScripts, mode));
    if (notAllowed.length) items.push(`CODE RULE script${tag}: ${notAllowed.length} script(s), ${notAllowed.join('').length} characters, not approved by the owner -> remove it and build the part native (accordion, buttons, links, the native map / embed block). A code block that runs a script needs the owner's board comment "OK CODE <name>" (design/allowed-code.json { page, match: <name, written in the code>, commentId }): do NOT stop - write the question to knowledge/QUESTIONS-FOR-OWNER.md (page, section, what the script does), go on with the other sections`);
    if (HAND_ACCORDION.test(html)) items.push(`CODE RULE hand-built accordion / FAQ / tabs${tag} -> ALWAYS the NATIVE accordion block, styled by the one site-wide accordion part (squarespace/recipes/native-component-css.mjs); a small look difference is accepted`);
    // A WHOLE CODED SECTION (owner, 2 Dec 2026: "keep up to 20-25%") is allowed ONLY when the owner named it (his
    // decisions per section, e.g. "Work with <person>" may be one coded section): since PHASE 3 (3 Dec 2026, TOOL-FIX-PLAN:
    // "<style> or <script> in a code block that is not in allowed-code.json / allowed-scripts.json" is refused) it needs
    // its allowed-code.json entry like every coded part; the gate's CODE SHARE (max 25% of the page) still limits it.
    // An owner-approved coded part (e.g. an arrow button) or section: allowed; its style must still stay inside itself.
    if (code && items.length === before && approvedCode(html, page, allowedScripts, mode)) continue;
    // SMALL CODE BLOCKS (owner 6 Dec 2026: "small code blocks (icons, arrows, small floating cards, not whole code
    // sections) need NO per-item OK; allowed in medium numbers per page"): one that styles only itself and has no script
    // passes; past SMALL_CODE_MAX on one page the check stops once. Whole code sections still need his OK (above).
    if (code && small && items.length === before) { smallCount++; continue; }
    if (code && items.length === before) {
      const what = /<svg\b/i.test(html) ? 'an icon (SVG)' : /<hr\b|border-(top|bottom)\s*:|height\s*:\s*1px/i.test(html) ? 'a line' : /pill|badge|chip|label|tag|eyebrow/i.test(html) ? 'a pill / label' : /background|border-radius|box-shadow/i.test(css) ? 'a box / background' : 'text or a part';
      items.push(`CODE RULE coded part${tag}: a code block draws ${what} -> ${NATIVE_FIX}`);
    }
  }
  if (smallCount > SMALL_CODE_MAX) items.push(`CODE RULE too many small code blocks: ${smallCount} on this page (at most ${SMALL_CODE_MAX}; owner 6 Dec 2026: "allowed in medium numbers per page") -> make some of them native`);
  // W2 A / C / D (layout items made by codeStrings: hidden padding, phone copies, combined text)
  for (const c of (codes ?? []).filter((x) => x.layout)) { const it = layoutItem(c, reasons); if (it) items.push(it); }
  return items;
}

/** W3 D (work order 3, 3 Dec 2026): the CODE blocks of a page that are owner-approved parts (approved design snapshot,
 * his "OK CODE" comment, or listed before W2 in gate mode) and have no CODE RULE item: [{ id, heading }] where heading =
 * the part keeps a real heading tag (h1-h4) inside. Pure. */
export function approvedCodeBlocks(doc, { page = '', allowed = [], mode = 'gate' } = {}) {
  return codeStrings(doc).filter((c) => c.code && !c.transform && !c.layout && approvedCode(c.html, page, allowed, mode)
    && !codeRuleItems([c], { page, allowedScripts: allowed, mode }).length).map((c) => ({ id: c.id, heading: /<h[1-4]\b/i.test(markupOf(c.html)) }));
}

// ---------------------------------------------------------------- WORK ORDER 3 W2: LAYOUT RULES (owner D5, D6, D1)
/** The largest Offset (px, each axis) the owner allows as the last choice (D6: "at most about 20px"). */
export const OFFSET_MAX_PX = 20;
const nv = (x) => Number(x?.value ?? x ?? 0) || 0;
/** A transform of one device -> { faults: [..], offset: { x, y } | null } (pure). line = a native line block. */
export function transformCheck(t, where, { line = false } = {}) {
  const faults = []; let offset = null;
  if (!t || typeof t !== 'object') return { faults, offset };
  const ox = nv(t.offset?.x); const oy = nv(t.offset?.y);
  if (Math.abs(ox) >= 0.5 || Math.abs(oy) >= 0.5) { offset = { x: ox, y: oy }; if (Math.abs(ox) > OFFSET_MAX_PX || Math.abs(oy) > OFFSET_MAX_PX) faults.push(`${where} offset ${ox}/${oy}px is more than ${OFFSET_MAX_PX}px`); }
  for (const ax of ['x', 'y']) { const v = t.scale?.[ax]; if (v != null && Math.abs(nv(v) - 100) >= 0.5) faults.push(`${where} scale ${ax} ${nv(v)}%`); }
  const rotObj = t.rotate ?? t.rotation; const rot = nv(rotObj?.z ?? rotObj);
  const quarter = Math.abs(((rot % 90) + 90) % 90) < 0.5 || Math.abs(((rot % 90) + 90) % 90 - 90) < 0.5;
  if (Math.abs(rot) >= 0.5 && !(line && quarter)) faults.push(`${where} rotate ${rot}°`);
  for (const ax of ['x', 'y']) if (Math.abs(nv(t.skew?.[ax])) >= 0.5) faults.push(`${where} skew ${ax} ${nv(t.skew[ax])}°`);
  return { faults, offset };
}
/** Both devices of a block value -> { faults, offsets: [{ device, x, y }] }: an Offset on desktop needs the phone's own
 * value (D6: "set for desktop and for phone separately"). Pure. */
export function blockTransforms(v, { line = false } = {}) {
  const d = transformCheck(v?.transforms, 'desktop', { line }); const phoneT = v?.breakpointOverrides?.system_mobile?.transforms;
  const m = transformCheck(phoneT, 'phone', { line });
  const faults = [...d.faults, ...m.faults];
  if (d.offset && !(phoneT && typeof phoneT === 'object' && phoneT.offset)) faults.push('desktop offset without the phone\'s own value (set the phone offset separately, 0 is a value)');
  return { faults, offsets: [...(d.offset ? [{ device: 'desktop', ...d.offset }] : []), ...(m.offset ? [{ device: 'phone', ...m.offset }] : [])] };
}

/** The alpha of a Squarespace colour value (1 when unknown). */
export function colourAlpha(c) {
  if (!c || typeof c !== 'object') return 1;
  if (c.type === 'SITE_PALETTE_COLOR') return Number(c.sitePaletteColor?.alphaModifier ?? 1);
  if (c.type === 'CUSTOM_COLOR') { const h = c.customColor?.hslaValue ?? c.customColor ?? {}; const a = h.alpha ?? h.a; return a == null ? 1 : Number(a); }
  return 1;
}
/** HIDDEN PADDING (W2 A, owner D5: "A see-through background with padding, used only to push text a few pixels, is not
 * allowed. Background and padding are for a real, visible card."): containerStyles with the background on, a
 * see-through colour and a padding other than 0 -> its note, else null. Pure. */
export function hiddenPaddingNote(cs, where = 'desktop') {
  if (!cs || cs.backgroundEnabled !== true || colourAlpha(cs.backgroundColor) > 0.001) return null;
  const p = ['top', 'right', 'bottom', 'left'].map((k) => nv(cs.padding?.[k]));
  if (!p.some((x) => Math.abs(x) >= 0.01)) return null;
  return `${where}: a see-through background with padding ${p.map((x) => `${Math.round(x * 100) / 100}${cs.padding?.top?.unit ?? '%'}`).join(' ')}`;
}

/** The text styles of a text block's html: h1-h4, p1 (sqsrte-large), p2, p3 (sqsrte-small), mono (pre); empty parts
 * left out; list items count as their paragraph style. Pure. */
export function textStyles(html) {
  const out = new Set();
  for (const m of String(html ?? '').matchAll(/<(h[1-6]|p|pre)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    const words = m[3].replace(/<[^>]+>/g, '').replace(/&nbsp;|\s+/g, ' ').trim(); if (!words) continue;
    const tag = m[1].toLowerCase(); const cls = (/\bclass\s*=\s*"([^"]*)"/i.exec(m[2]) ?? [])[1] ?? '';
    out.add(tag === 'pre' ? 'mono' : tag === 'p' ? (/sqsrte-large/.test(cls) ? 'p1' : /sqsrte-small/.test(cls) ? 'p3' : 'p2') : tag);
  }
  return [...out].sort();
}
const plainWords = (html) => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&amp;/g, ' ').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const isText = (v) => v && typeof v === 'object' && typeof v.html === 'string' && v.engine != null;

/** PHONE COPIES (W2 C): in each section, a text block hidden on phone paired with a text block hidden on desktop whose
 * words are the same or close (half the words shared). -> [{ desktopId, phoneId, sameWords, sameStyle }] Pure. A block
 * hidden on one screen without such a twin (a decoration) is NOT a phone copy. */
export function phoneCopies(doc) {
  const out = [];
  for (const sec of (doc?.regions ?? []).flatMap((r) => r.sections ?? [])) {
    const g = (sec.fluidEngineContext?.gridContents ?? []).filter((x) => isText(x?.content?.value?.value));
    const dOnly = g.filter((x) => x.layout?.mobile?.visible === false && x.layout?.desktop?.visible !== false);
    const pOnly = g.filter((x) => x.layout?.desktop?.visible === false && x.layout?.mobile?.visible !== false);
    const used = new Set();
    for (const p of pOnly) {
      const pw = new Set(plainWords(p.content.value.value.html).split(' ').filter(Boolean));
      let best = null; let bestScore = 0;
      for (const d of dOnly) {
        if (used.has(d)) continue;
        const dw = new Set(plainWords(d.content.value.value.html).split(' ').filter(Boolean));
        const shared = [...pw].filter((w) => dw.has(w)).length; const score = shared / Math.max(1, Math.max(pw.size, dw.size));
        if (score > bestScore) { bestScore = score; best = d; }
      }
      if (!best || bestScore < 0.5) continue;
      used.add(best);
      const dv = best.content.value.value; const pv = p.content.value.value;
      out.push({ desktopId: best.content.value.id, phoneId: p.content.value.id, sameWords: plainWords(dv.html) === plainWords(pv.html), sameStyle: textStyles(dv.html).join() === textStyles(pv.html).join() });
    }
  }
  return out;
}

/** The layout parts of a page document (hidden padding, combined text, phone copies) as codeStrings-like entries. Pure. */
export function layoutParts(doc) {
  const out = [];
  for (const sec of (doc?.regions ?? []).flatMap((r) => r.sections ?? [])) for (const g of sec.fluidEngineContext?.gridContents ?? []) {
    const id = g?.content?.value?.id; const v = g?.content?.value?.value; if (!id || !v || typeof v !== 'object') continue;
    const mob = v.breakpointOverrides?.system_mobile?.containerStyles;
    const hp = hiddenPaddingNote(v.containerStyles, 'desktop') ?? (mob ? hiddenPaddingNote({ ...(v.containerStyles ?? {}), ...mob }, 'phone') : null);
    if (hp) out.push({ id, html: '', code: false, layout: 'padding', note: hp });
    // A text block with several lines, each in its own NATIVE text style (number + title + small text), is ALLOWED
    // (owner 8 Dec 2026, his newer rule wins over work order 3 "one text style per text block"; look kit T3). Real
    // hidden styling inside it (a not native inline style) is still refused by inlineTextStyleItem.
  }
  for (const c of phoneCopies(doc)) out.push({ id: c.phoneId, twin: c.desktopId, html: '', code: false, layout: 'phonecopy', note: c.sameWords && c.sameStyle ? 'same' : 'differs', sameWords: c.sameWords, sameStyle: c.sameStyle });
  return out;
}

/** The CODE RULE item of one layout part (null = allowed). */
export function layoutItem(c, reasons = {}) {
  if (c.layout === 'padding') return `CODE RULE hidden padding [block ${c.id}]: ${c.note} -> no hidden padding (owner D5): place the text by grid rows, columns and Align; a background with padding only for a REAL, visible card`;
  if (c.layout === 'phonecopy') {
    if (c.sameWords && c.sameStyle) return `CODE RULE phone copy not needed [block ${c.id}, twin ${c.twin}]: the phone copy has the same words and style as its desktop twin -> ONE block for desktop and phone (owner D6 / answer 16): delete the copy and give the one block its phone place`;
    const why = reasons?.phoneCopies?.[c.id] ?? reasons?.phoneCopies?.[c.twin];
    if (!String(why ?? '').trim()) return `CODE RULE phone copy without a reason [block ${c.id}, twin ${c.twin}]: the phone copy differs (${[c.sameWords ? null : 'words', c.sameStyle ? null : 'style'].filter(Boolean).join(', ')}) -> the very last choice (owner answer 16): only when the words or the text style really must differ, and the job / block list says why (phoneCopy: { why })`;
  }
  return null;
}

/** REPEAT DRIFT (W2 E): the copies of one unit (W4 block list: a unit defined once, repeated) must keep the values of copy
 * 1. units = [{ name, copies: [[blockId, ...], ...] }] (block i of every copy = the same part). Pure. -> items */
export function repeatDriftItems(doc, units = []) {
  const byId = new Map();
  for (const sec of (doc?.regions ?? []).flatMap((r) => r.sections ?? [])) for (const g of sec.fluidEngineContext?.gridContents ?? []) if (g?.content?.value?.id) byId.set(g.content.value.id, g);
  const items = [];
  const L = (g, dev) => g.layout?.[dev] ?? {};
  const origin = (ids, dev) => { const gs = ids.map((i) => byId.get(i)).filter(Boolean); return { x: Math.min(...gs.map((g) => L(g, dev).start?.x ?? 0)), y: Math.min(...gs.map((g) => L(g, dev).start?.y ?? 0)) }; };
  const look = (g, ids) => {
    const v = g.content.value.value ?? {}; const o = {};
    for (const dev of ['desktop', 'mobile']) { const l = L(g, dev); const or = origin(ids, dev); o[`${dev} place`] = [(l.start?.x ?? 0) - or.x, (l.start?.y ?? 0) - or.y]; o[`${dev} size`] = [(l.end?.x ?? 0) - (l.start?.x ?? 0), (l.end?.y ?? 0) - (l.start?.y ?? 0)]; o[`${dev} align`] = l.verticalAlignment ?? null; o[`${dev} shown`] = l.visible !== false; }
    o.kind = g.content.value.definitionName ?? null; o.padding = v.containerStyles?.padding ?? null; o.background = v.containerStyles?.backgroundColor ?? null; o.radius = v.containerStyles?.borderRadii ?? v.borderRadii ?? null;
    o.style = isText(v) ? textStyles(v.html).join('+') : null; o.transforms = v.transforms ?? null; o.phone = v.breakpointOverrides ?? null;
    return o;
  };
  for (const u of units ?? []) {
    const [first, ...rest] = u.copies ?? [];
    rest.forEach((ids, k) => ids.forEach((id, i) => {
      const a = byId.get(first?.[i]); const b = byId.get(id);
      if (!a || !b) { items.push(`CODE RULE repeat drift [unit ${u.name}, copy ${k + 2}, block ${id ?? '?'}]: the block is missing from the page`); return; }
      const la = look(a, first); const lb = look(b, ids);
      const diff = Object.keys(la).filter((f) => JSON.stringify(la[f]) !== JSON.stringify(lb[f]));
      if (diff.length) items.push(`CODE RULE repeat drift [unit ${u.name}, copy ${k + 2}, block ${id}]: differs from copy 1 in ${diff.join(', ')} -> every copy of a unit keeps the values of the first (W4): fix the UNIT in the block list and build again`);
    }));
  }
  return items;
}

/** WARNING levels of the report (owner's rough feel, NOT limits: D6 "may be like 20/100", phone copies "7/100"). */
export const OFFSET_WARN_SHARE = 0.20;
export const PHONE_COPY_WARN_SHARE = 0.07;
/** The numbers the gate report lists (W2 B / C, answer 6): every block, every text block, every Offset (block, device,
 * px), every phone copy and every "Scale text" use of a page document. Pure. */
export function pageStats(doc) {
  const blocks = []; const texts = []; const offsets = []; const scaleText = []; const hiddenOnPhone = [];
  for (const sec of (doc?.regions ?? []).flatMap((r) => r.sections ?? [])) for (const g of sec.fluidEngineContext?.gridContents ?? []) {
    const id = g?.content?.value?.id; const v = g?.content?.value?.value; if (!id) continue;
    blocks.push(id);
    if (isText(v)) {
      texts.push(id);
      if (/sqsrte-scaled-text/.test(v.html)) scaleText.push({ id, style: textStyles(v.html).join('+'), words: plainWords(v.html).slice(0, 50) });
      if (g.layout?.mobile?.visible === false && g.layout?.desktop?.visible !== false) hiddenOnPhone.push({ id, words: plainWords(v.html).slice(0, 50) });
    }
    if (v && typeof v === 'object') {
      const line = /horizontalrule/i.test(String(g.content.value.definitionName ?? ''));
      for (const o of blockTransforms(v, { line }).offsets) offsets.push({ id, ...o });
    }
  }
  const copies = phoneCopies(doc); const twins = new Set(copies.map((c) => c.desktopId));
  // owner N2 (3 Dec 2026): a text shown on desktop only, hidden on phone with NO copy: allowed only where the approved
  // phone design leaves it out, and EACH one is listed in the report
  const desktopOnly = hiddenOnPhone.filter((t) => !twins.has(t.id));
  return { blocks: blocks.length, textBlocks: texts.length, offsetBlocks: new Set(offsets.map((o) => o.id)).size, offsets, phoneCopies: copies, scaleText, desktopOnly };
}
/** SECTION BACKGROUNDS BY CSS (owner 15 Dec 2026, H2 changed: "Section backgrounds MAY use custom CSS. That includes
 * fades ... If only some sections have the fade, target each one by its section id. If the design uses the same fade on
 * all sections, one site-wide CSS rule is fine ... list each one in the report so I can see it"). Every rule of the site
 * Custom CSS that sets a background with a gradient on a section of THIS page (by its section id) or on every section
 * (site-wide: .page-section / .section-background, no section id, never the header or footer). Pure.
 * css = the site Custom CSS text; ids = pageIds() of the page ({ sections }). -> [{ scope, section, n, part, value }] */
export function sectionBackgrounds(css, ids = {}) {
  if (typeof css !== 'string' || !css) return [];
  const secs = ids?.sections ?? []; const out = [];
  for (const part of cssParts(css)) for (const r of rulesOf(part.text)) {
    const fade = r.decls.find((d) => /^background(-image)?$/.test(d.prop) && /gradient\(/i.test(d.value)); if (!fade) continue;
    for (const sel of r.sel.split(',').map((s) => s.trim()).filter(Boolean)) {
      if (/header|footer/i.test(sel)) continue;
      const id = /data-section-id\s*=\s*["']?([\w-]+)/i.exec(sel)?.[1];
      if (id) { const i = secs.indexOf(id); if (i >= 0) out.push({ scope: 'section', section: id, n: i + 1, part: part.heading, value: fade.value.slice(0, 160) }); continue; }
      if (/(^|[\s>])(section)?\.page-section(?![\w-])|\.section-background(?![\w-])/.test(sel) && !/#block-|\.fe-block-/.test(sel)) out.push({ scope: 'site-wide', section: null, n: null, part: part.heading, value: fade.value.slice(0, 160) });
    }
  }
  return out.filter((x, i, a) => a.findIndex((y) => y.scope === x.scope && y.section === x.section && y.part === x.part) === i);
}

/** The report lines of pageStats + the reasons of the block list ({ offsets: { id: why }, phoneCopies: { id: why } }). */
export function statsLines(s, reasons = {}) {
  if (!s) return ['- (the page document was not read: no numbers)'];
  const pct = (n, m) => (m ? Math.round((n / m) * 100) : 0);
  const why = (map, ...ids) => ids.map((i) => map?.[i]).find((x) => String(x ?? '').trim()) ?? 'NO REASON';
  return [
    `- offsets: ${s.offsetBlocks} of ${s.blocks} blocks (${pct(s.offsetBlocks, s.blocks)}%)${s.blocks && s.offsetBlocks / s.blocks > OFFSET_WARN_SHARE ? ` WARNING: more than ${Math.round(OFFSET_WARN_SHARE * 100)} of 100 (the owner's rough feel; an Offset is the LAST choice)` : ''}`,
    ...s.offsets.map((o) => `  - offset ${o.id} ${o.device} ${o.x}/${o.y}px: ${why(reasons.offsets, o.id)}`),
    `- phone copies: ${s.phoneCopies.length} of ${s.textBlocks} text blocks (${pct(s.phoneCopies.length, s.textBlocks)}%)${s.textBlocks && s.phoneCopies.length / s.textBlocks > PHONE_COPY_WARN_SHARE ? ` WARNING: more than ${Math.round(PHONE_COPY_WARN_SHARE * 100)} of 100 (the owner's rough feel; the very last choice)` : ''}`,
    ...s.phoneCopies.map((c) => `  - phone copy ${c.phoneId} (desktop twin ${c.desktopId}): ${c.sameWords && c.sameStyle ? 'SAME words and style (not needed)' : why(reasons.phoneCopies, c.phoneId, c.desktopId)}`),
    `- Scale text: ${s.scaleText.length} text block(s)${s.scaleText.length ? ' (owner answer 6: only a heading bigger than Heading 1 or one that must stay on one line)' : ''}`,
    ...s.scaleText.map((t) => `  - ${t.id} ${t.style}: "${t.words}"`),
    `- desktop-only texts (hidden on phone, no phone copy): ${(s.desktopOnly ?? []).length}${(s.desktopOnly ?? []).length ? ' (owner N2, 3 Dec 2026: only where the APPROVED phone design leaves the text out; say each one to him)' : ''}`,
    ...(s.desktopOnly ?? []).map((t) => `  - ${t.id}: "${t.words}"`),
    `- section backgrounds by CSS (a fade; owner 15 Dec 2026, H2): ${(s.sectionBackgrounds ?? []).length}${(s.sectionBackgrounds ?? []).length ? ' (tell him each one)' : ''}`,
    ...(s.sectionBackgrounds ?? []).map((b) => `  - ${b.scope === 'site-wide' ? 'SITE-WIDE (every section)' : `section ${b.n} (${b.section})`} [${b.part}]: ${b.value}`),
  ];
}

// ---------------------------------------------------------------- HIDDEN CSS IN THE SITE CUSTOM CSS (3 Dec 2026)
// Owner, 3 Dec 2026: "is there any hidden css or script yet?". The CODE RULE judged only code blocks; the site Custom
// CSS held a page part 4 times (43k characters) and "New <page>" parts that restyled native buttons, text sizes and
// text links with !important. Custom CSS on ONE page (rules naming that page's section ids / block ids) is allowed
// only for: gradients, photo shades (::before / ::after overlays), shadows and hover. Everything else (font-*, size,
// padding, colour, button parts, text links) is a CODE RULE item of that page. The site-wide parts (buttons,
// "native component: ..." parts, the pill / label style) name no page id and are judged ONCE by the CSS GUARD
// (recipes/native-component-css.mjs cssAddCheck), not per page.

/** A Custom CSS text as flat rules [{ selectors: [full selectors], props: [[name, value]], media }], LESS nesting and
 * "&" resolved, comments and @keyframes left out (pure). */
export function cssRules(css) {
  const src = String(css ?? '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, ' ');
  const rules = []; const stack = []; let buf = ''; let q = null; let depth = 0;
  const splitTop = (text, sep) => {
    const out = []; let d = 0, cur = '', qq = null;
    for (const ch of text) {
      if (qq) { if (ch === qq) qq = null; cur += ch; continue; }
      if (ch === '"' || ch === "'") qq = ch; else if (ch === '(' || ch === '[') d++; else if (ch === ')' || ch === ']') d--;
      if (ch === sep && d === 0) { out.push(cur); cur = ''; continue; }
      cur += ch;
    }
    out.push(cur); return out;
  };
  const top = () => stack[stack.length - 1] ?? null;
  const selCtx = () => { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].sels) return stack[i]; return null; };
  const media = () => stack.filter((s) => s.at).map((s) => s.at).join(' ');
  const addDecls = (text) => {
    const t = top(); if (!t || !t.sels) return;
    const props = splitTop(text, ';').map((d) => d.trim()).filter((d) => /^[-a-z]+\s*:/i.test(d))
      .map((d) => { const i = d.indexOf(':'); return [d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).replace(/!important/gi, '').trim()]; });
    if (props.length) rules.push({ selectors: t.sels, props, media: media() });
  };
  for (const ch of src) {
    if (q) { if (ch === q) q = null; buf += ch; continue; }
    if (ch === '"' || ch === "'") { q = ch; buf += ch; continue; }
    if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === '{' && depth === 0) {
      const parts = splitTop(buf, ';'); const head = parts.pop().trim(); addDecls(parts.join(';')); buf = '';
      if (head.startsWith('@')) { stack.push({ sels: null, at: /^@media/i.test(head) ? head : null, skip: !/^@(media|supports)/i.test(head) }); continue; }
      const parent = stack.some((s) => s.skip) ? null : selCtx();
      const own = splitTop(head, ',').map((s) => s.trim()).filter(Boolean);
      const sels = stack.some((s) => s.skip) ? null
        : parent ? parent.sels.flatMap((p) => own.map((h) => (h.includes('&') ? h.replace(/&/g, p) : `${p} ${h}`))) : own;
      stack.push({ sels });
      continue;
    }
    if (ch === '}' && depth === 0) { addDecls(buf); buf = ''; stack.pop(); continue; }
    buf += ch;
  }
  return rules;
}

/** The page ids a selector names: section ids (data-section-id), block ids (.fe-block-<id>, #block-<id>), #collection-<id>. */
export function selectorIds(sel) {
  const s = String(sel);
  return {
    sections: [...s.matchAll(/data-section-id\s*[*^$~|]?=\s*["']?([\w-]+)/gi)].map((m) => m[1]),
    blocks: [...s.matchAll(/(?:\.fe-block-|#block-)([\w-]+)/g)].map((m) => m[1]),
    collections: [...s.matchAll(/#collection-([\w-]+)/g)].map((m) => m[1]),
  };
}

/** True when a selector names one of the page's own sections / blocks / its collection. */
export function onPage(sel, ids = {}) {
  const n = selectorIds(sel);
  const has = (list, set) => list.some((x) => (set ?? []).includes(x));
  return has(n.sections, ids.sections) || has(n.blocks, ids.blocks) || has(n.collections, ids.collections ?? (ids.collection ? [ids.collection] : []));
}

/** A selector that styles a BUTTON or a TEXT LINK (attribute values and :has() photo pickers left out). */
export function buttonOrLink(sel) {
  const s = String(sel).replace(/\[[^\]]*\]/g, '[]').replace(/:has\((?:[^()]|\([^()]*\))*\)/g, '');
  return /sqs-block-button|sqs-button-element|\bbtn\b|text-link|sqsrte-link|(^|[\s>+~(])(a|button)(?![\w-])/i.test(s);
}

const PSEUDO = /::?(before|after)\b/i;
const HOVER = /:(hover|focus|focus-visible|focus-within)\b/i;
/** Properties a page part may always set (overlays, shadows, photo corners, hover timing). */
const ALWAYS_OK = /^(content|pointer-events|z-index|position|box-shadow|filter|-webkit-filter|backdrop-filter|-webkit-backdrop-filter|opacity|mix-blend-mode|isolation|transition(-[a-z-]+)?|will-change|border-(top-|bottom-)?((left|right)-)?radius|overflow(-[xy])?|transform-origin)$/;
/** Overlay geometry: allowed on a ::before / ::after layer only. */
const OVERLAY_OK = /^(inset|top|right|bottom|left|width|height|display|background(-[a-z-]+)?|transform)$/;

/**
 * Is this property in a PAGE part allowed? null = allowed; else a short reason. Allowed: gradients (a background with
 * a gradient), photo shades (a ::before / ::after layer and its geometry), shadows, photo corners and hover
 * (transform / background / filter on :hover). Never on a button or a text link (the site-wide button style and the
 * native text style do that).
 */
export function pageCssFault(sel, prop, value) {
  const p = String(prop).toLowerCase();
  if (buttonOrLink(sel)) return /^transition/.test(p) ? null : `button / link ${p}`;
  if (ALWAYS_OK.test(p)) return null;
  if (/^background(-image)?$/.test(p) && /gradient\(/i.test(value)) return null;
  if (PSEUDO.test(sel) && OVERLAY_OK.test(p)) return null;
  if (HOVER.test(sel) && /^(transform|background(-[a-z-]+)?|scale|translate)$/.test(p)) return null;
  return p;
}

/** The faults of a CSS text judged as a page part: [{ selector, props: [names], button }] (pure). */
export function pageCssFaults(css, { ids = null } = {}) {
  const out = [];
  for (const r of cssRules(css)) {
    for (const sel of r.selectors) {
      if (ids && !onPage(sel, ids)) continue;
      const bad = [...new Set(r.props.map(([k, v]) => pageCssFault(sel, k, v)).filter(Boolean))];
      if (bad.length) out.push({ selector: sel, props: bad, media: r.media });
    }
  }
  return out;
}

/** The key of a part heading: its text before the first " (" (the note), lower case, one space. */
export const partKey = (heading) => String(heading ?? '').split(' (')[0].replace(/\s+/g, ' ').trim().toLowerCase();

/** A part the CSS GUARD judges once for the whole site (not per page): native component parts, and (with its text) a
 * part of a CSS kind the owner allows in knowledge/OWNER-PERMISSIONS.md (owner 8 Dec 2026, item 17b: no board comment). */
// the owner's final list (8 Dec 2026, 1. TEXT): a text size or a font is never a standing permission, also not in a
// native component part
const TEXT_SIZE_OR_FONT = /(?:^|[{;\s])font(?:-size|-family)?\s*:/i;
export const siteWidePart = (heading, text = null) => (/^native component:/i.test(String(heading ?? '').trim()) && !(text != null && TEXT_SIZE_OR_FONT.test(String(text).replace(/\/\*[\s\S]*?\*\//g, '')))) || (text != null && ownerCssPermission(heading, text).ok);

const PAGE_CSS_FIX = 'OLD CSS ALREADY LIVE on a client site: never remove it yourself because of the CSS list, tell the owner and he decides (owner 9 Dec 2026). Custom CSS on a page is ONLY for gradients, photo shades / shadows and hover (archive/owner-rules/feedback-no-hidden-code.md, feedback-css-only-buttons-gradients.md): set the NATIVE value instead (buttons = the site-wide button style / Site Styles; text size, font, colour and text links = the native text style; spacing = block places / section settings; a difference up to 2px text, 8px gaps, 16px sizes is accepted), then a quick.mjs css job that "replace"s this part with only its gradient / shade / shadow / hover rules';

/**
 * THE CODE RULE items of ONE PAGE from the site Custom CSS (owner, 3 Dec 2026). `parts` = cssParts(css) (squarespace/
 * css-parts.mjs); `ids` = { sections, blocks, collection } of the page; `allowed` = design/allowed-code.json entries
 * ({ page?, match, ownerDecision }: a part whose heading or text holds `match` is the owner's). Items:
 *   - "CODE RULE page Custom CSS [part ...]": rules naming this page's sections / blocks that set anything other than a
 *     gradient, photo shade / shadow or hover;
 *   - "CODE RULE page Custom CSS copies [part ...]": a part of this page that is in the CSS more than once.
 * Native component parts are judged once by the CSS GUARD, not here.
 */
export function pageCssItems(parts, { ids = {}, page = '', allowed = [] } = {}) {
  const items = [];
  const owned = (p) => (allowed ?? []).some((a) => a && entryOk(a, 'gate') && (a.snapshotCss ? hashOf(p.text) === a.snapshotCss : !!a.match && (p.heading.includes(a.match) || p.text.includes(a.match))) && (!a.page || page == null || a.page === page));
  const groups = new Map();
  for (const p of parts ?? []) {
    if (siteWidePart(p.heading, p.text)) continue;
    const key = p.heading === '(no heading)' ? `#${p.from}` : partKey(p.heading);
    groups.set(key, (groups.get(key) ?? []).concat(p));
  }
  for (const copies of groups.values()) {
    const p = copies[0];
    if (!copies.some((c) => cssRules(c.text).some((r) => r.selectors.some((s) => onPage(s, ids))))) continue;
    const tag = p.heading === '(no heading)' ? `lines ${p.from}-${p.to}` : `part "${p.heading.slice(0, 90)}"`;
    // THE SAME CSS RULE TWICE (work order 6, owner 8 Dec 2026; seen: 10 rules for 5 looks): two rules of this page with
    // the same declarations = ONE rule with its selectors listed
    { const bodies = new Map(); for (const r of cssRules(p.text)) if (r.selectors.some((s) => onPage(s, ids))) { const k = `${r.media}|${r.props.map(([a, b]) => `${a}:${b.replace(/\s+/g, ' ')}`).sort().join(';')}`; bodies.set(k, (bodies.get(k) ?? 0) + 1); }
      const twice = [...bodies.values()].filter((n) => n > 1).length;
      if (twice) items.push(`CODE RULE same CSS rule twice [${tag}]: ${twice} set(s) of declarations are written in more than one rule: ONE rule per look with its selectors listed (build again: build-from-layout.mjs merges them)`); }
    if (copies.length > 1) items.push(`CODE RULE page Custom CSS copies [${tag}]: this part is in the site Custom CSS ${copies.length} times (${copies.reduce((a, c) => a + c.text.length, 0)} characters) -> keep ONE: a quick.mjs css job { "replace": "<its heading>", "add": "<one cleaned copy>" } (the CSS GUARD refuses a copy since 3 Dec 2026)`);
    if (copies.every(owned)) continue;
    const seen = new Set(); const faults = [];
    for (const c of copies) if (!owned(c)) for (const f of pageCssFaults(c.text, { ids })) { const k = `${f.media}|${f.selector}|${f.props}`; if (!seen.has(k)) { seen.add(k); faults.push(f); } }
    if (!faults.length) continue;
    const props = [...new Set(faults.flatMap((f) => f.props))];
    items.push(`CODE RULE page Custom CSS [${tag}]: ${faults.length} rule(s) on this page's sections / blocks set ${props.slice(0, 10).join(', ')}${props.length > 10 ? ', ...' : ''} (e.g. "${faults[0].selector.slice(0, 80)}") -> ${PAGE_CSS_FIX}`);
  }
  return items;
}

/**
 * DEAD CSS (owner 8 Dec 2026, tool consolidation item 23): "a check that every CSS rule pointing at a block or section id
 * still finds that id on the page (old ids after a rebuild = fault); prefer selectors that survive rebuilds."
 * A part is THIS page's when one of its selectors names the page (its section / block / #collection- id) or its heading
 * names the page ("New <page> >", "... - <page>"). Each of its selectors that names a section or block id the page does
 * not have is dead. Pure; nothing is judged without the page's ids. -> [items]
 */
export function deadCssItems(parts, { ids = {}, page = '' } = {}) {
  if (!(ids?.sections?.length || ids?.blocks?.length)) return [];
  const words = (x) => String(x ?? '').toLowerCase().replace(/^\/+/, '').replace(/^new-/, '').replace(/-(v\d+|new-build)$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const pg = words(page);
  const named = (h) => { if (!pg) return false; const m = /^\s*new\s+([^>]+)>/i.exec(h) ?? /\s-\s+([^-()]+?)\s*(?:\(|$)/.exec(h); return !!m && words(m[1]) === pg; };
  const items = [];
  for (const p of parts ?? []) {
    const rules = cssRules(p.text); const sels = rules.flatMap((r) => r.selectors);
    if (!sels.some((x) => onPage(x, ids)) && !named(p.heading)) continue;
    const dead = [...new Set(sels.filter((x) => { const n = selectorIds(x); return n.sections.some((i) => !ids.sections?.includes(i)) || n.blocks.some((i) => !ids.blocks?.includes(i)); }))];
    if (!dead.length) continue;
    const tag = p.heading === '(no heading)' ? `lines ${p.from}-${p.to}` : `part "${p.heading.slice(0, 90)}"`;
    items.push(`CODE RULE dead CSS [${tag}]: ${dead.length} selector(s) name a section / block id that is not on this page (an old id after a rebuild): "${dead[0].slice(0, 90)}" -> remove or re-point them (quick.mjs css job "replace"); prefer selectors that survive a rebuild: the page's #collection-<id> + the native component class, or a site-wide kit part`);
  }
  return items;
}

// ---------------------------------------------------------------- THE PAGE DOCUMENT'S CODE PARTS (moved here 3 Dec 2026)
// (from scripts/code-audit.mjs, which re-exports them; phase 3: the save step and the gate read the SAME parts)

/** What a block's native transform changes besides opacity ("desktop offset y 16.3px"), or null. `line` = the block is
 * a native LINE block: only it may be turned by a quarter turn (owner, 2 Dec 2026: a VERTICAL line = a native line
 * block rotated 90 degrees through Design > Transforms; any other block turned is a nudge). */
export function transformNote(t, where, { line = false } = {}) {
  if (!t || typeof t !== 'object') return null;
  const n = (x) => Number(x?.value ?? x ?? 0) || 0;
  const parts = [];
  for (const ax of ['x', 'y']) if (Math.abs(n(t.offset?.[ax])) >= 0.5) parts.push(`offset ${ax} ${n(t.offset[ax])}px`);
  for (const ax of ['x', 'y']) { const v = t.scale?.[ax]; if (v != null && Math.abs(n(v) - 100) >= 0.5) parts.push(`scale ${ax} ${n(v)}%`); }
  const rotObj = t.rotate ?? t.rotation; const rot = n(rotObj?.z ?? rotObj);
  const quarter = Math.abs(((rot % 90) + 90) % 90) < 0.5 || Math.abs(((rot % 90) + 90) % 90 - 90) < 0.5;
  if (Math.abs(rot) >= 0.5 && !(line && quarter)) parts.push(`rotate ${rot}°`);
  for (const ax of ['x', 'y']) if (Math.abs(n(t.skew?.[ax])) >= 0.5) parts.push(`skew ${ax} ${n(t.skew[ax])}°`);
  return parts.length ? `${where} ${parts.join(', ')}` : null;
}

/**
 * The code parts of a page document, each once per block, with its block id: every CODE BLOCK (a block whose value has
 * an "html" string and no text "engine") as { id, html, code: true }; every other string that holds <style> or <script>
 * as { id, html, code: false }; every native TEXT block with a style attribute as { id, html, code: false, text: true };
 * every block nudged by Design > Transforms as { id, html: '', transform }. Pure. (3 Dec 2026, phase 3: one entry per
 * BLOCK - two blocks with the same html are two entries, so a copy of a coded part is seen too.)
 */
export function codeStrings(doc) {
  const out = []; const seen = new Set(); const textIds = new Set();
  const add = (id, html, code) => { const k = `${id ?? ''}|${html}`; if (seen.has(k)) return; seen.add(k); out.push({ id: id ?? '', html, code }); };
  const walk = (node, id) => {
    if (typeof node === 'string') { if (/<style|<script/i.test(node)) add(id, node, false); return; }
    if (!node || typeof node !== 'object') return;
    const here = typeof node.id === 'string' && node.id ? node.id : id;
    const v = node.value;
    if (here && v && typeof v === 'object' && !Array.isArray(v) && typeof v.html === 'string' && v.engine == null && node.id) add(node.id, v.html, true);
    // 3 Dec 2026 (owner's NO HIDDEN CODE rule: 768 text blocks of one site had font-size / margin ... inline): every NATIVE
    // TEXT block (html + engine) with a style attribute, once per block id
    if (node.id && v && typeof v === 'object' && !Array.isArray(v) && typeof v.html === 'string' && v.engine != null && /\sstyle\s*=/i.test(v.html) && !textIds.has(node.id)) {
      textIds.add(node.id); seen.add(`${node.id}|${v.html}`); out.push({ id: node.id, html: v.html, code: false, text: true });
    }
    // 2 Dec 2026 (owner, picture of Design > Transforms "Offset Y 16.3px" on almost every Home block): a block nudged by
    // a native transform (offset / scale / rotate / skew, desktop or phone) is listed; opacity alone is fine; a LINE
    // block turned by a quarter turn is the owner's vertical line (allowed)
    if (node.id && v && typeof v === 'object' && !Array.isArray(v)) {
      const line = /horizontalrule/i.test(String(node.definitionName ?? node.type ?? ''));
      const t = transformNote(v.transforms, 'desktop', { line }) ?? transformNote(v.breakpointOverrides?.system_mobile?.transforms, 'phone', { line });
      if (t) { const bt = blockTransforms(v, { line }); out.push({ id: node.id, html: '', code: false, transform: [transformNote(v.transforms, 'desktop', { line }), transformNote(v.breakpointOverrides?.system_mobile?.transforms, 'phone', { line })].filter(Boolean).join('; '), tfaults: bt.faults, offsets: bt.offsets, sig: transformSig(v.transforms, v.breakpointOverrides?.system_mobile?.transforms) }); }
    }
    for (const k of Object.keys(node)) walk(node[k], here);
  };
  walk(doc, null);
  // SMALL CODE BLOCKS (owner 6 Dec 2026): a code block in a section whose code covers LESS than half of the section on
  // desktop (the block list's isCodeSection rule) is a small code block (icon, arrow, small floating card): marked small
  const small = new Set();
  for (const s of (doc?.regions ?? []).flatMap((r) => r.sections ?? [])) {
    const gc = s?.fluidEngineContext?.gridContents; const rows = s?.fluidEngineContext?.gridSettings?.breakpointSettings?.desktop?.rows;
    if (!Array.isArray(gc) || !rows) continue;
    // a code block's html: content.value.value.html with no text engine (the same block codeStrings lists by content.value.id)
    const codes = gc.filter((g) => typeof g?.content?.value?.value?.html === 'string' && g.content.value.value.engine == null && g.content.value.id);
    let area = 0;
    for (const g of codes) { const l = g.layout?.desktop; if (!l?.start || !l?.end || l.visible === false) continue; const [c1, c2, r1, r2] = [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2]; area += Math.max(0, Math.min(c2, 26) - Math.max(c1, 2)) * Math.max(0, r2 - r1); }
    if (area < CODE_SECTION_SHARE * 24 * rows) for (const g of codes) small.add(String(g.content.value.id));
  }
  for (const o of out) if (o.code && small.has(String(o.id))) o.small = true;
  if (doc && typeof doc === 'object' && Array.isArray(doc.regions)) out.push(...layoutParts(doc));
  return out;
}

/** The page's own ids (its sections, its blocks, its collection) from its page document (pure, for tests). */
export function pageIds(doc, collection = null) {
  const sections = (doc?.regions ?? []).flatMap((r) => r.sections ?? []);
  const blocks = sections.flatMap((s) => (s.fluidEngineContext?.gridContents ?? []).map((g) => g?.content?.value?.id ?? g?.content?.id ?? g?.id).filter(Boolean));
  return { sections: sections.map((s) => s.id).filter(Boolean), blocks, collection };
}

/** The owner-approved list of a client: allowed-scripts.json (scripts) + allowed-code.json (coded parts / CSS parts by
 * name, kind "code"), each entry with his words ({ page?, match, ownerDecision }). [] without a client. */
export const allowedScriptsOf = (clientId) => {
  if (!clientId) return [];
  // each entry carries its _approval (approvals.mjs: comment / legacy / none); the approved-design snapshot adds its
  // code parts and CSS parts (work order 3 W2 F)
  const snap = readSnapshot(clientId);
  const fromSnap = snap ? [...(snap.code ?? []).filter((c) => c.text).map((c) => ({ kind: 'code', name: c.name, snapshotText: c.text, _approval: { via: 'snapshot', at: snap.at } })),
    ...(snap.css ?? []).map((c) => ({ kind: 'code', name: c.heading, snapshotCss: c.hash, _approval: { via: 'snapshot', at: snap.at } }))] : [];
  // THE CLIENT'S OWN SITE CODE (owner 8 Dec 2026, item 25): site.json clientCode, approved by "OK ACCEPT <name>"; only
  // code injection reads it (injectionItems: withoutClientCode); no "match" here, so it never approves anything else
  const own = readClientCode(clientId).map((e) => ({ kind: 'client-code', name: e.name, matches: e.matches, where: e.where ?? 'site', page: e.page, why: e.why, approved: e.approved, _approval: { via: e.approved ? 'comment' : null, commentId: e.commentId, why: e.refusedWhy } }));
  return [...annotatedList(clientId, 'allowed-scripts.json'), ...annotatedList(clientId, 'allowed-code.json').map((a) => ({ kind: 'code', ...a })), ...fromSnap, ...own];
};

/** The client whose build.json / job.json names this site (host match), or null. */
export function clientOfSite(siteUrl) {
  let host = ''; try { host = new URL(String(siteUrl).startsWith('http') ? siteUrl : `https://${siteUrl}`).hostname; } catch { return null; }
  const dir = path.join(TOOL_ROOT, 'data', 'clients');
  let ids = []; try { ids = fs.readdirSync(dir); } catch { return null; }
  for (const id of ids) for (const f of ['build.json', 'job.json']) {
    try { const t = fs.readFileSync(path.join(dir, id, f), 'utf8'); if (t.includes(`//${host}`)) return id; } catch { /* none */ }
  }
  return null;
}

// ---------------------------------------------------------------- THE HIDDEN-STYLING CHECK (phase 3, 3 Dec 2026)
// TOOL-FIX-PLAN phase 3: "ONE function that finds hidden styling in a page document and in the site CSS. The save step
// and the gate both use it, so they can never disagree." Hidden styling = what the live page shows but the Squarespace
// editor does not offer (or a client edit loses), found four times on 3 Dec 2026 by the owner, each in a place the
// check did not read:
//   1. inline styles in TEXT blocks (except the editor's colour span, white-space: pre-wrap, text-align);
//   2. <style> / <script> in a code block that is not on the owner's list (design/allowed-code.json /
//      allowed-scripts.json), a coded decoration, a hand-built accordion;
//   3. Design > Transforms offset / scale / rotate / skew (allowed: a native LINE turned by a quarter turn);
//   4. a PAGE part of the site Custom CSS (a rule naming the page's sections / blocks) that sets anything but a
//      gradient, a photo shade / shadow or hover; a CSS part that is in the CSS twice;
//   5. page or site CODE INJECTION.
// The site-wide CSS parts (buttons, "native component:" parts, the label / pill style, parts approved by name in
// allowed-code.json) stay allowed. Users: finish-page.mjs codeStep (the gate: every item), scripts/code-audit.mjs,
// assertPageSave (every page-document save: refuses a NEW item) and assertCssSave (every Custom CSS save).

/** The site-wide injection fields of /api/context/website (website.*). */
export const SITE_INJECTION_FIELDS = ['headerInjectCode', 'footerInjectCode', 'lockPageInjectCode', 'postItemInjectCode'];
/** A page-setting field that holds code injection (whatever Squarespace calls it: any key with "inject"). */
export const injectionField = (k) => /inject/i.test(String(k));

// THE TOOL'S PAGE CSS ON A LIVE PAGE-ONLY SITE (15 Dec 2026, squarespace/live-page-only.mjs): ONE labelled element
// <style data-site-builder="page-kit"> in a NEW page's header code injection holds the design's button looks, label
// look, hover and gradients of that page; it is accepted when pageKitFaults finds nothing (plain CSS, every part headed
// "page kit:", every selector naming THIS page). Anything else in the field is judged as before.
export const PAGE_KIT_OPEN = '<style data-site-builder="page-kit">';
export const PAGE_KIT_BLOCK_RX = () => /<style\b[^>]*data-site-builder="page-kit"[^>]*>([\s\S]*?)<\/style>/gi;
/** The tool's element in a page's header code injection (pure): { inner, count, rest } (rest = everything else). */
export function pageKitOf(injection) {
  const inner = []; let count = 0;
  const rest = String(injection ?? '').replace(PAGE_KIT_BLOCK_RX(), (_, x) => { count++; inner.push(x); return ''; });
  return { inner: inner.join('\n'), count, rest: rest.trim() };
}
/** What is wrong with the tool's page element (pure; [] = it is the tool's labelled part). collection = the page's id
 *  (null: any page id). */
export function pageKitFaults(inner, { collection = null } = {}) {
  const s = String(inner ?? ''); const out = [];
  if (/<\/?script|<[a-z!\/]/i.test(s)) out.push('HTML or a script inside the page kit style');
  if (/@import/i.test(s)) out.push('an @import');
  if (/url\(\s*['"]?\s*(https?:)?\/\//i.test(s)) out.push('an outside url()');
  if (/javascript:|expression\(/i.test(s)) out.push('javascript in CSS');
  for (const p of cssParts(s).filter((x) => x.text.trim())) if (!/^page kit:/i.test(p.heading)) out.push(`a part not headed "page kit:" ("${p.heading.slice(0, 60)}")`);
  const me = collection ? new RegExp(`^(body)?#collection-${collection}(?![-\\w])`) : /^(body)?#collection-[0-9a-f]{8,}(?![-\w])/;
  for (const r of cssRules(s)) for (const sel of r.selectors) if (!me.test(String(sel).trim())) out.push(`a selector outside this page: ${String(sel).trim().slice(0, 80)}`);
  return [...new Set(out)];
}

/** The CODE RULE items of page / site code injection. inject = { site: { field: text }, page: { field: text } }. */
export function injectionItems(inject, { page = '', allowed = [], collection = null } = {}) {
  const items = [];
  for (const [where, fields] of [['site', inject?.site], ['page', inject?.page]]) {
    for (const [k, v] of Object.entries(fields ?? {})) {
      let full = typeof v === 'string' ? v.trim() : '';
      if (!full || !injectionField(k)) continue;
      // the tool's own page CSS element (live page-only site): accepted when it is clean, else one CODE RULE item
      if (where === 'page') { const pk = pageKitOf(full); if (pk.count) { const bad = pk.count > 1 ? ['the page kit element is there more than once'] : pageKitFaults(pk.inner, { collection }); if (bad.length) items.push(`CODE RULE code injection [page ${k}]: the tool's page CSS element is not clean: ${bad.slice(0, 3).join('; ')} -> make it again (squarespace/live-page-only.mjs; the build writes it)`); full = pk.rest; if (!full) continue; } }
      // the client's own code the owner accepted (Google tag, chat script; item 25) is taken out; the rest is judged
      const text = withoutClientCode(full, (allowed ?? []).filter((a) => a?.kind === 'client-code'), { where, page }).rest;
      if (!text) continue;
      if (allowedScript(text, page, allowed)) continue;
      items.push(`CODE RULE code injection [${where} ${k}]: ${text.length} characters of ${where === 'site' ? 'SITE-WIDE' : 'PAGE'} code injection (${text.replace(/\s+/g, ' ').slice(0, 60)}) -> remove it (${where === 'site' ? 'Settings > Developer tools / Pages > Custom code > Code injection' : 'the page settings > Advanced > Page header code injection'}); the look comes from native blocks and the site-wide parts only; a script the owner approved goes into design/allowed-scripts.json with commentId = his board comment "OK SCRIPT <name>" (W2 F); the CLIENT'S OWN code (Google tag, chat script) stays: list it in site.json "clientCode" [{ name, match: [its id], where, why, commentId }] with his board comment "OK ACCEPT <name>" (item 25)`);
    }
  }
  return items;
}

/**
 * THE ONE HIDDEN-STYLING CHECK. Every argument is optional, so each caller passes what it has:
 *   doc    = the page document (or `codes` = codeStrings(doc) already made);
 *   css    = the site Custom CSS text (null / undefined = not judged; cssRead false = it could not be read);
 *   ids    = { sections, blocks, collection } of the page (pageIds(doc)) for the page parts of the CSS;
 *   inject = { site: {...}, page: {...} } code injection (undefined = not judged; injectRead false = not read);
 *   page   = the page slug; allowed = allowedScriptsOf(client).
 * Returns the CODE RULE items (strings, NOT_WAIVABLE in finish-page.mjs).
 */
export function hiddenStyling({ doc = null, codes = null, css, cssRead = true, cssError = null, ids = null, inject, injectRead = true, injectError = null, page = '', allowed = [], reasons = {}, units = [] } = {}) {
  const list = codes ?? (doc ? codeStrings(doc) : []);
  const items = codeRuleItems(list, { page, allowedScripts: allowed, reasons });
  if (doc && units?.length) items.push(...repeatDriftItems(doc, units));
  if (!cssRead) items.push(`CODE RULE page Custom CSS NOT READ (${cssError ?? 'no CSS in the audit result'}): the site Custom CSS of this page was not judged; run the gate again`);
  else if (typeof css === 'string') { const pid = ids ?? (doc ? pageIds(doc) : {}); items.push(...pageCssItems(cssParts(css), { ids: pid, page, allowed: (allowed ?? []).filter((a) => a.kind === 'code') }), ...deadCssItems(cssParts(css), { ids: pid, page })); }
  if (!injectRead) items.push(`CODE RULE code injection NOT READ (${injectError ?? 'no injection in the audit result'}): the page and site code injection were not judged; run the gate again`);
  else if (inject) items.push(...injectionItems(inject, { page, allowed: (allowed ?? []).filter((a) => a.kind !== 'code'), collection: ids?.collection ?? (doc ? pageIds(doc)?.collection : null) ?? null }));
  return items;
}

// ---------------------------------------------------------------- AT THE MOMENT OF SAVING
// A save may never ADD hidden styling (it may keep what an old page already has, so a clean-up save - native-text.mjs,
// snap-transforms.mjs, a CSS clean-up - still goes through; the GATE fails every item that is left). There is NO switch
// that skips this (no force flag of quick.mjs / quick-queue.sh, no css ownerOk: only the owner's real approvals, W2 F: snapshot or board comment).

/** The hidden-styling faults of a page document as stable keys (kind | block | what), so a save can be compared with
 * the document it changes. Pure. */
export function docFaultKeys(doc, { page = null, allowed = [], reasons = {} } = {}) {
  const keys = new Map();
  for (const c of codeStrings(doc)) {
    if (c.transform) {
      // each fault kind of a transform is one key ("desktop scale x", "desktop offset more than 20px", "phone value
      // missing", "no reason"): the value may change on a block that was nudged before; a NEW kind or a new block is refused
      const item = codeRuleItems([c], { reasons })[0]; if (!item) continue;
      const kinds = (c.tfaults ?? [c.transform]).map((f) => f.replace(/[-\d./°%]+(px)?/g, '').replace(/\s+/g, ' ').trim());
      for (const k of kinds.length ? kinds : ['no reason']) keys.set(`transform|${c.id}|${k}`, item);
      continue;
    }
    if (c.layout) { const it = layoutItem(c, reasons); if (it) keys.set(`layout|${c.id}|${c.layout}`, it); continue; }
    if (c.text) { for (const f of inlineTextStyleFaults(c.html)) keys.set(`inline|${c.id}|${f}`, inlineTextStyleItem(c.id, c.html)); }
    if (c.text && !/<style|<script/i.test(c.html)) continue;
    for (const it of codeRuleItems([c.text ? { ...c, text: false, code: false } : c], { page, allowedScripts: allowed, mode: 'save' })) keys.set(`code|${c.id}|${it.split(/\s*\[|:/)[0]}`, it);
  }
  // the page's count of small code blocks (owner 6 Dec 2026: "medium numbers per page"): one key for the whole page
  const many = codeRuleItems(codeStrings(doc).filter((c) => c.code && c.small), { page, allowedScripts: allowed, mode: 'save' }).find((it) => /too many small code blocks/.test(it));
  if (many) keys.set('code|page|too many small code blocks', many);
  return keys;
}

/** null when the save adds no hidden styling, else the refusal text. before / after = page documents (objects or JSON). */
export function pageSaveRefusal(before, after, { page = null, allowed = [], reasons = {} } = {}) {
  const parse = (d) => (typeof d === 'string' ? JSON.parse(d) : d);
  const was = docFaultKeys(parse(before) ?? {}, { page, allowed, reasons }); const now = docFaultKeys(parse(after), { page, allowed, reasons });
  const fresh = [...now.entries()].filter(([k]) => !was.has(k));
  if (!fresh.length) return null;
  const items = [...new Set(fresh.map(([, it]) => it))];
  // every block id first (8 Dec 2026, Stacy Services: the log cut the list and the blocks could not be found)
  const ids = [...new Set(fresh.map(([k]) => k.split('|')[1]).filter((x) => x && x !== 'page'))];
  return `HIDDEN STYLING: NOT SAVED - this save would add ${fresh.length} hidden-styling item(s) (owner rule: no hidden styling; nothing skips this check)${ids.length ? ` [blocks: ${ids.join(', ')}]` : ''}: ${items.slice(0, 4).map((t) => t.slice(0, 220)).join(' || ')}${items.length > 4 ? ` || ... ${items.length - 4} more` : ''}`;
}

/** EVERY SHAPE SETTING EXPLICIT (owner, 11 Dec 2026, Root & Rise build 4: 12 card shapes were sent without Stretch and
 *  Squarespace stored its own default, stretchedToFill false: narrow squares with the text outside). A shape block the
 *  save ADDS or CHANGES without its outline (value.shape) or a Stretch (containerStyles.stretchedToFill true / false) =
 *  refused; a shape left as it was is not judged (pure). -> the refusal text or null. */
export function shapeSettingRefusal(before, after) {
  const shapes = (doc) => { const out = new Map(); (function walk(o) { if (o && typeof o === 'object') { if (/website\.components\.shape$/.test(String(o.definitionName ?? '')) && o.id) out.set(String(o.id), o); for (const k in o) walk(o[k]); } })(doc); return out; };
  const was = shapes(before ?? {}); const bad = [];
  for (const [id, s] of shapes(after ?? {})) {
    if (was.has(id) && JSON.stringify(was.get(id)) === JSON.stringify(s)) continue;
    const miss = [...(s.value?.shape ? [] : ['its outline (shape)']), ...(typeof s.value?.containerStyles?.stretchedToFill === 'boolean' ? [] : ['Stretch'])];
    if (miss.length) bad.push(`${id}: no ${miss.join(', no ')}`);
  }
  return bad.length ? `SHAPE SETTING MISSING: NOT SAVED - ${bad.length} shape block(s) without every setting (owner 11 Dec 2026: a setting left out = Squarespace's own default; cards Stretch ON, circles Stretch OFF): ${bad.slice(0, 5).join(' | ')}` : null;
}

/** Throws the refusal (used right before every PUT of a page document). site = the site address (for the owner's list). */
export function assertPageSave(before, after, { site = null, clientId = null, page = null, allowed = null, waiver = null, reasons = {} } = {}) {
  // THE HARD RULES (W6, owner 5 Dec 2026; squarespace/hard-rules.mjs): Bloom never touched; never the banned name
  const bloom = bloomRefusal(clientId ?? (site ? clientOfSite(site) : null));
  if (bloom) throw new Error(bloom);
  assertNoBanned(typeof after === 'string' ? after : JSON.stringify(after ?? ''), 'the page save');
  const list = allowed ?? allowedScriptsOf(clientId ?? (site ? clientOfSite(site) : null));
  const why = pageSaveRefusal(before, after, { page, allowed: list, reasons });
  if (why) throw new Error(why);
  const sh = shapeSettingRefusal(typeof before === 'string' ? JSON.parse(before) : before, typeof after === 'string' ? JSON.parse(after) : after);
  if (sh) throw new Error(sh);
  // NATIVE FIRST (phase 1B, 3 Dec 2026, work order squarespace-map 3.4): a NEW code block is saved only when the owner
  // approved it (allowed-code.json) or the job names a no-native-way map row with his OK; the refusal names the native row
  const parse = (d) => (typeof d === 'string' ? JSON.parse(d) : d);
  const nf = nativeFirstRefusal(parse(before) ?? {}, parse(after), { page, allowed: list, waiver: waiver ?? envWaiver() });
  if (nf) throw new Error(nf);
}

/** The faults of a Custom CSS as keys: page-part rules (any page id) that set more than a gradient / shade / shadow /
 * hover, and copies of a part (heading -> count). Parts approved by name (allowed-code.json) and the site-wide parts
 * are left out. Pure. */
export function cssFaultKeys(css, { allowed = [] } = {}) {
  const any = { test: (s) => /data-section-id|\.fe-block-|#block-|#collection-/.test(s) };
  const owned = (p) => (allowed ?? []).some((a) => a && a.kind === 'code' && entryOk(a, 'save') && (a.snapshotCss ? hashOf(p.text) === a.snapshotCss : !!a.match && (p.heading.includes(a.match) || p.text.includes(a.match))));
  const faults = new Map(); const counts = new Map();
  for (const p of cssParts(css)) {
    if (p.heading !== '(no heading)') counts.set(partKey(p.heading), (counts.get(partKey(p.heading)) ?? 0) + 1);
    if (siteWidePart(p.heading, p.text) || owned(p)) continue;
    for (const r of cssRules(p.text)) for (const sel of r.selectors) {
      if (!any.test(sel)) continue;
      for (const [k, v] of r.props) { const bad = pageCssFault(sel, k, v); if (bad) faults.set(`${partKey(p.heading)}|${r.media}|${sel}|${bad}`, `"${p.heading.slice(0, 60)}": ${sel.slice(0, 70)} sets ${bad}`); }
    }
  }
  return { faults, counts };
}

/** The grid shorthands with a "/" in a CSS text (comments left out), each as "property: value" (pure). */
export const gridSlashRules = (css) => [...String(css).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\bgrid-(?:row|column|area)\s*:\s*([^;{}]*\/[^;{}]*)/g)].map((m) => m[0].replace(/\s+/g, ' ').trim());
/** null when a Custom CSS save adds no hidden styling and no copy of a part, else the refusal text. */
export function cssSaveRefusal(before, after, { allowed = [] } = {}) {
  // A calc() WITH MIXED UNITS NOT ESCAPED (Wellness Root & Rise build 6, 11 Dec 2026: the site's CSS compiler (LESS)
  // worked "calc((100% - 44px) * 0.3333)" out itself, ~18.7%, 5 cards in one row): refused unless written ~"calc(...)"
  // (layout-list.mjs lessSafeCss does it for the tool's own parts); one already on the site is not judged again
  const raw = (css) => calcParts(css).filter((p) => !p.escaped && mixedCalc(p.text)).map((p) => p.text);
  const wasCalc = new Set(raw(before ?? '')); const newCalc = raw(after ?? '').filter((t) => !wasCalc.has(t));
  if (newCalc.length) return `CSS NOT SAVED - ${newCalc.length} calc() with mixed units the site's CSS compiler would work out itself (write it ~"calc(...)" or in one unit): ${[...new Set(newCalc)].slice(0, 3).join(' | ')}`;
  // A GRID SHORTHAND WITH "/" (14 Dec 2026, Miss Coincidence form: "grid-row: 1 / span 1" was saved as "1 span 1", an
  // invalid value the browser drops; the site's CSS compiler (LESS) eats the "/"): refused, write grid-row-start /
  // grid-row-end (or grid-column-*) instead; one already on the site is not judged again
  const wasGrid = new Set(gridSlashRules(before ?? '')); const newGrid = gridSlashRules(after ?? '').filter((t) => !wasGrid.has(t));
  if (newGrid.length) return `CSS NOT SAVED - ${newGrid.length} grid shorthand(s) with "/" the site's CSS compiler would break ("1 / span 1" becomes "1 span 1"): write grid-row-start + grid-row-end (grid-column-start + grid-column-end) instead: ${[...new Set(newGrid)].slice(0, 3).join(' | ')}`;
  const a = cssFaultKeys(before ?? '', { allowed }); const b = cssFaultKeys(after ?? '', { allowed });
  const fresh = [...b.faults.entries()].filter(([k]) => !a.faults.has(k)).map(([, t]) => t);
  const copies = [...b.counts.entries()].filter(([k, n]) => n > 1 && n > (a.counts.get(k) ?? 0)).map(([k, n]) => `"${k.slice(0, 60)}" x${n}`);
  if (!fresh.length && !copies.length) return null;
  return `HIDDEN STYLING: CUSTOM CSS NOT SAVED -${fresh.length ? ` ${fresh.length} page rule(s) set more than a gradient, photo shade / shadow or hover (${fresh.slice(0, 3).join(' | ')}${fresh.length > 3 ? ' | ...' : ''}): set the NATIVE value instead (map rows: ${[...new Set(fresh.map((t) => cssNativeRow((t.match(/ sets (.+)$/) ?? [])[1])))].join(', ')}; node scripts/sqsp-map.mjs find "<row>");` : ''}${copies.length ? ` a part would be in the CSS more than once (${copies.join(', ')}): REPLACE a part, never add it again;` : ''} nothing skips this check`;
}

/** Throws the refusal (used right before every Custom CSS save). */
export function assertCssSave(before, after, { site = null, clientId = null, allowed = null } = {}) {
  const bloom = bloomRefusal(clientId ?? (site ? clientOfSite(site) : null));
  if (bloom) throw new Error(bloom);
  assertNoBanned(after, 'the Custom CSS save');
  const list = allowed ?? allowedScriptsOf(clientId ?? (site ? clientOfSite(site) : null));
  const why = cssSaveRefusal(before, after, { allowed: list });
  if (why) throw new Error(why);
}

/** A RegExp that matches the headings of the SAME part (same key: the text before " (", any case / spaces). */
export const partHeadingRx = (heading) => {
  const key = partKey(heading).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  return new RegExp(`^\\s*${key}\\s*(\\(|$)`, 'i');
};
