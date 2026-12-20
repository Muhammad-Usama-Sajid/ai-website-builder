// FINISH PAGE: EVERY check a built page needs, in ONE command, with ONE list of what is still wrong
// (owner, 1 Dec 2026, after Harbor Health: 13 pages were "signed" but the whole pages were far from the design - old
// header and footer, small labels, spacing on phones, wide screens never looked at - because the proven Bloom checks
// were separate tools and were skipped. "All of them must be used on each site when they are needed; the tool must
// know what I have and when to use it.")
//
//   node squarespace/finish-page.mjs check  <siteUrl> <clientId> <page> [--path new-<page>] [--skip step,step]
//   node squarespace/finish-page.mjs looked <clientId> <page> "<what was looked at, which widths>"
//   node squarespace/finish-page.mjs status <clientId> [page ...]
//
// <page> = the design name (data/clients/<id>/design/free-design-<page>.html); --path = the built page's address
// (default new-<page>; "" for the homepage of a finished site). Run it after the last save of a page.
//
// THE STEPS (each knows WHEN it is needed; a step that cannot run is an item, never a pass - strict checklist 9):
//   look    always   quick.mjs check --shots at 1920/1440/1280/1024/390/375/360: overlaps, spills, broken words, big
//                    text, page/box/section edges, block gaps, face cuts (when photos show people), style mismatches
//   match   always   design-match.mjs at 1440/390 (1 Dec 2026, the owner found these on a "0 open items" page): CODE
//                    SHARE (> 25% of the block area) and CODE TEXT (headings / 2+ sentence texts inside code blocks),
//                    GRADIENT (the design's gradient backgrounds / overlays: direction, colours, strength),
//                    BACKGROUND PHOTO (a built photo where the design has none), SPACE HEIGHT / TOP / BOTTOM / GAP
//                    (section heights over max(24px, 10%); top / bottom space and gaps between blocks, icons, notes
//                    AND cards over 8px, 10% above 120px),
//                    and the DETAILS (1 Dec 2026 evening): SHADOW MISSING, PHOTO CORNERS, WRAP (more lines than the
//                    design), CODE EMPTY (a code block that draws nothing), ICON SIZE (20%) / ICON SHAPE (round ->
//                    oval), ALIGN (6px), LINE COLOUR; and (2nd review) LINE BREAK, CARD PADDING (8px; repeated cards
//                    6px), small GRADIENT (card tints), TEXT SHADOW, UNDERLINE, HAIRLINE MISSING, FOCAL POINT (8px);
//                    and (3rd review) small gaps (under 32px: 4px and 25%), CORNER, SHADOW SHAPE, PLACE IN CARD, CARD
//                    GAPS, LINK COLOUR / UNDERLINE COLOUR, body-text LINE BREAK, background-photo FOCAL POINT.
//                    and (THE GATE BATCH, 2 Dec 2026) hairline place, card heights, hero top, extra fill, dropped
//                    CSS, underline span, spill, row centring, decoration length, exact text size, photo colour,
//                    line length, loaded photo file, card fill colour, connectors, shadow helpers, focal point by
//                    content, in-page anchors, dead controls, controls past their line, the ACCORDION OPEN state.
//                    NOT waivable (NOT_WAIVABLE). An accepted.json entry hides an item of a width only when it
//                    names that width ("widths": [...] or the width in its pattern).
//   parts   always   parts-check.mjs: every design part (texts, pictures, icons, boxes, colours, hidden text)
//   code    always   scripts/code-audit.mjs + code-rules.mjs: no code block that draws a pill / line / icon / box / text
//                    (native + one site-wide style), no <style> reaching native blocks, no script the owner did not
//                    approve, no hand-built accordion / FAQ / tabs; only <iframe> embeds
//                    (CODE RULE, NOT_WAIVABLE; owner 2 Dec 2026, archive/owner-rules/feedback-no-hidden-code.md); since 3 Dec
//                    2026 also the SITE Custom CSS: every rule naming this page's sections / blocks may only set a
//                    gradient, photo shade / shadow or hover, and no part may be there twice (code-rules.mjs
//                    pageCssItems; site-wide button / native component parts are judged once by the CSS GUARD)
//   site    always   the HEADER and FOOTER against the design's <header>/<footer>: every design text there, no old menu
//   links   always   every link really clickable (nothing on top), links to OTHER sites open in a new tab
//                    (archive/owner-rules/feedback-link-tabs.md), no link to a page that does not exist (HTTP status)
//   wide    always   whole-page pictures design | built at 1920, 1440, 1024, 390 (header + footer included) - for the
//                    LOOK by Claude (finish-page.mjs looked ...), the step no check replaces (checklist 31)
//   hover   when the design has :hover effects on cards/photos -> an item to check them (hover-check.mjs)
// NATIVE COMPONENTS (owner, 2 Dec 2026): look / place / size items whose named parts all sit inside a native form /
//   accordion / list / gallery styled by its site-wide part (recipes/native-component-css.mjs marker) are listed as
//   "JUDGED BY THE REVIEWER", not counted open (nativeComponentSplit; narrow: mixed items, code, photos, links stay open).
// Accepted marks (the design's own overlap, an owner decision): data/clients/<id>/pages/finish/accepted.json
//   [{ "pattern": "<regex>", "reason": "<why>", "page": "<optional>" }] - shown under "ACCEPTED FOR LATER - TELL THE
//   OWNER", not counted. They can NEVER hide a NOT_WAIVABLE item (code, gradients, photos, spacing, text size / line
//   height); only code in a section the owner named as coded is left out, by design-match.mjs (OWNER-CODED).
//   Two narrow owner exceptions with "ownerDecision": a site-font LINE BREAK (ownerLineBreakOk) and, with
//   "gridStep": true, a grid step of at most one row (ownerGridStepOk, owner 3 Dec 2026 Q2).
// THE REVIEW (owner rule feedback-owner-is-not-the-checker.md, 1 Dec 2026): `looked` refuses without
//   finish/<page>-review.json, written AFTER the check by a reviewer who is NOT the builder: every section with a
//   verdict at 1440 and 390 against the design ("ok", or the fault that is still open).
// Report: data/clients/<id>/pages/finish/<page>.json + <page>.md (+ pictures in finish/<page>-pictures/).
// THE GATE: finishPassed(clientId, page) = the newest report has 0 open items AND a look note newer than it.
// parts-check.mjs sign, gatePassed (go-live, switch-pages) and scripts/deliver-site.mjs refuse without it.
import fs from 'node:fs';
import { assertNotOwnerManaged } from './hard-rules.mjs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { designFileFor, pageDesignFile } from './design-file.mjs';
import { SQS, MARKER } from './recipes/native-component-css.mjs';
import { hiddenStyling, statsLines, approvedCodeBlocks, allowedScriptsOf, sectionBackgrounds } from './code-rules.mjs';
import { approvedEntries, approvalReport, approvalLine, readBuilt as readBuiltRecord } from './approvals.mjs';
import { readExceptions, applyExceptions } from './exceptions.mjs';
import { blockCountNote } from './sqsp-map.mjs';
import { CHECK_VERSION, versionRefusal, reportVersionOk, judgeVersion } from './check-version.mjs';
import { v10Split, workList, isV10, PRIORITY_TABLE } from './v10-rules.mjs';
import { v11GateItems, v11Filter, widthsFor, v11LookFilter } from './v11-rules.mjs';
import { spotBlocksInPage } from './video-spots.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
export const LOOK_WIDTHS = [1920, 1440, 1280, 1024, 390, 375, 360];
export const PICTURE_WIDTHS = [1920, 1440, 1024, 390];

export const finishDir = (clientId, data = DATA) => path.join(data, 'clients', clientId, 'pages', 'finish');
export const reportFile = (clientId, page, data = DATA) => path.join(finishDir(clientId, data), `${page}.json`);

/** Accepted marks for a page: [{ re, reason }]. */
/**
 * ACCEPTED ITEMS ALREADY TOLD (owner, 6 Dec 2026, cleanup C3: "archive the 1,093 old lines" so the lists show only new
 * things). The accepted items stay accepted (accepted.json) and in the report JSON; the .md list names only the ones not
 * told yet, plus a count of the older ones (pages/finish/archive/accepted-told.json, written once by the C3 archive).
 */
export const toldFile = (clientId, data = DATA) => path.join(finishDir(clientId, data), 'archive', 'accepted-told.json');
export function acceptedToTell(ok, clientId, data = DATA) {
  let told = new Set();
  try { told = new Set(JSON.parse(fs.readFileSync(toldFile(clientId, data), 'utf8'))); } catch { /* none told yet */ }
  const fresh = ok.filter((x) => !told.has(x));
  return { fresh, older: ok.length - fresh.length };
}

export function acceptedFor(list, page) {
  return (list ?? []).filter((a) => (!a.page || a.page === page) && a.pattern).map((a) => ({ re: new RegExp(a.pattern, 'i'), reason: a.reason ?? '', src: String(a.pattern), ...(Array.isArray(a.widths) ? { widths: a.widths.map(Number) } : {}), ...(String(a.ownerDecision ?? '').trim() ? { ownerDecision: String(a.ownerDecision).trim() } : {}), ...(a.gridStep === true ? { gridStep: true } : {}), ...(a.pictureNoFault === true ? { pictureNoFault: true } : {}), ...(a.nativeShadow === true ? { nativeShadow: true } : {}), ...(a.tagAcross === true ? { tagAcross: true } : {}), ...(a.sideRoom === true ? { sideRoom: true } : {}), ...(Number(a.maxPx) > 0 ? { maxPx: Number(a.maxPx) } : {}) }));
}
/** The width an item was found at ("LOOK 1280px ...", "SPACE GAP 390px ...", "... [at 390px]"); null = none. */
export function itemWidth(t) {
  const head = String(t).split(/[:"]/)[0]; const m = /\b(\d{3,4})px\b/.exec(head) ?? /\[at (\d{3,4})px\]\s*$/.exec(String(t));
  return m ? Number(m[1]) : null;
}
/**
 * ACCEPTED ITEMS PER WIDTH (gate batch 2 Dec 2026, Wellness About s1: an entry "^LOOK \d+px box-edge ... Licensed in
 * Massachusetts" was true at 1440, but hid the same item at 1280, where the name card text wraps and touches the card
 * edge): an entry hides an item of a width only when it NAMES that width - "widths": [1440, 1920], or the width written
 * in its pattern ("^LOOK (1440|1920)px ..."). Items without a width (SITE HEADER, HOVER) as before.
 */
export const entryCoversWidth = (entry, w) => w == null || (entry.widths ? entry.widths.includes(w) : new RegExp(`(^|[^0-9])${w}([^0-9]|$)`).test(entry.src ?? ''));
/**
 * THE ONE NARROW EXCEPTION to NOT_WAIVABLE for a LINE BREAK (owner, 2 Dec 2026: "keep Squarespace's Fraunces"; its
 * wider cut breaks 2 phone headings at other words): an accepted.json entry with "ownerDecision": "<his words, date>"
 * may accept a LINE BREAK item ONLY when the line count is the same AND design-match.mjs found the cause is the site
 * font (same size, spacing, font name, weight, and a text at least as wide as the design's). Everything else stays open.
 */
export function ownerLineBreakOk(item, entry) {
  if (!/^LINE BREAK /.test(String(item)) || !String(entry?.ownerDecision ?? '').trim()) return false;
  const m = /breaks as "([^"]*)", the design "([^"]*)"/.exec(item);
  if (!m || m[1].split(' / ').length !== m[2].split(' / ').length) return false;
  return /\[cause: the site font\b[^\]]*\]$/.test(item);
}
/**
 * GRID STEPS (owner, 3 Dec 2026 00:10 UTC, Wellness card comment mze79fff4118, Q2 "2a: accept up to half a row (and 1
 * row where the picture shows no fault)"; every page): Squarespace places blocks on grid rows, so a space / line end /
 * row level can only move in row steps. An accepted.json entry with "gridStep": true AND "ownerDecision" (his words)
 * may accept these kinds ONLY - SPACE GAP, SPACE BOTTOM, HERO TOP, LINE LENGTH, HAIRLINE PLACE (inside the edge, never
 * into the next section), ROW CENTRING, CARD PADDING, also in the ACCORDION OPEN state - and ONLY when every
 * difference the item names is at most HALF a grid row; ONE row only when the entry also says "pictureNoFault": true
 * (the builder / reviewer looked at the picture and it shows no fault). The row = the entry's "maxPx" (the site's row
 * size, written after measuring), never more than GRID_STEP_MAX_PX. An item the gate cannot read the size from stays
 * open. (PHASE 2, 3 Dec 2026 night: before, every gridStep entry accepted up to one whole row.)
 */
export const GRID_STEP_KINDS = /^(ACCORDION OPEN )?(SPACE (GAP|BOTTOM)|SECTION GAP|HERO TOP|LINE LENGTH|HAIRLINE PLACE|ROW CENTRING|CARD PADDING)\b/;
export const GRID_STEP_MAX_PX = 48; // one grid row + row gap of the largest Squarespace rows met (Wellness s7: 46.8px)
/** The largest difference (px) an item names, or null when it names none / not all of them. */
export function gridStepOff(item) {
  const t = String(item); const offs = []; const num = Number;
  const lists = (built, design) => { const b = built.split('/').map(num); const d = design.split('/').map(num); if (b.length !== d.length || b.some(Number.isNaN) || d.some(Number.isNaN)) return false; b.forEach((v, i) => offs.push(Math.abs(v - d[i]))); return true; };
  let bad = false;
  for (const m of t.matchAll(/design (-?[\d./-]+)px, built (-?[\d./-]+)px/g)) bad ||= !lists(m[2], m[1]);
  for (const m of t.matchAll(/built (-?[\d./-]+)px, design (-?[\d./-]+)px/g)) bad ||= !lists(m[1], m[2]);
  for (const m of t.matchAll(/(-?\d+(?:\.\d+)?)px \(design (-?\d+(?:\.\d+)?)px\)/g)) offs.push(Math.abs(num(m[1]) - num(m[2]))); // HERO TOP
  let rows = 0;
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)px (above|under) the circle's middle \(design (\d+(?:\.\d+)?)px (above|under)\)/g)) { rows++; offs.push(Math.abs((m[2] === 'above' ? -1 : 1) * num(m[1]) - (m[4] === 'above' ? -1 : 1) * num(m[3]))); }
  for (const m of t.matchAll(/runs x(-?\d+)-(-?\d+), the design x(-?\d+)-(-?\d+)/g)) { rows++; offs.push(Math.abs(num(m[1]) - num(m[3])), Math.abs(num(m[2]) - num(m[4]))); }
  if (/OUTSIDE \(in the next section\)/.test(t)) return null; // a line painting into the next section is a fault
  for (const m of t.matchAll(/is (\d+)px inside the edge, the design's (-?\d+)px/g)) offs.push(Math.abs(num(m[1]) - num(m[2])));
  // ROW CENTRING / LINE LENGTH name at most 4 of their N parts: all N must be read
  const n = /^(?:ACCORDION OPEN )?(?:ROW CENTRING|LINE LENGTH) \d+px [^:]*: (\d+) (?:text|line)\(s\)/.exec(t);
  if (bad || (n && rows < num(n[1])) || !offs.length) return null;
  return Math.max(...offs);
}
/** The px a gridStep entry may accept: half its row, or the whole row with "pictureNoFault": true. */
export function gridStepLimit(entry) {
  const row = Number(entry?.maxPx) > 0 ? Math.min(Number(entry.maxPx), GRID_STEP_MAX_PX) : GRID_STEP_MAX_PX;
  return entry?.pictureNoFault === true ? row : row / 2;
}
export function ownerGridStepOk(item, entry) {
  if (!entry?.gridStep || !String(entry?.ownerDecision ?? '').trim() || !GRID_STEP_KINDS.test(String(item))) return false;
  const off = gridStepOff(item);
  return off != null && off <= gridStepLimit(entry);
}
/**
 * THE OWNER'S ANSWERS OF 3 DEC 2026 ~06:40 PKT (knowledge/archive/owner-rules/section-pattern-decisions.md, last rows; every
 * site). Each is a NARROW accepted.json flag next to "ownerDecision" (his words): the entry accepts ONLY what its rule
 * says, whatever its pattern matches.
 *  "nativeShadow": true - a SHADOW SHAPE item of the NATIVE shape shadow (built drop-shadow(...)) whose only faults
 *     are that it shows above / at the sides ("native shadow has no negative spread": accepted). A shadow that drops
 *     or blurs unlike the design, or a non-native shadow, stays open.
 *  "tagAcross": true - a LOOK overlap / box-edge item of a TAG / LABEL lying across a photo (or box) edge, ONLY when
 *     the design has the same tag across a photo edge at that width (measured in the design file, designCrossings).
 *     Text on text, a cut text (spill, broken word) or a tag the design keeps inside its photo stay faults.
 *  "sideRoom": true - a LOOK box-edge item on a PHONE (under 600px) of a text 15-16px from its card's SIDE (owner: "keep
 *     the design's text width, 16px side room is accepted"). Less room, top / bottom room or desktop stay faults.
 */
export const SIDE_ROOM_MIN_PX = 15;
const own = (entry) => !!String(entry?.ownerDecision ?? '').trim();
/** Why a SHADOW SHAPE item is not just the native shadow showing above / at the sides (null = it is). */
export function nativeShadowWhyNot(item) {
  const t = String(item);
  if (!/^(ACCORDION OPEN )?SHADOW SHAPE /.test(t)) return 'not a SHADOW SHAPE item';
  const m = /: \d+ shadow\(s\) (.+?): built (.+?), design (.+)$/.exec(t);
  if (!m) return 'the item could not be read';
  if (!/^drop-shadow\(/.test(m[2].trim())) return `the built shadow is not the native shape shadow (${m[2].slice(0, 40)})`;
  const bad = m[1].split(/, (?=shows |drops |blur )/).filter((w) => !/^shows \d+px (ABOVE|at the SIDES) \(design \d+px\)$/.test(w.trim()));
  return bad.length ? `it also ${bad.join(', ')}: fix that` : null;
}
export const ownerShadowOk = (item, entry) => !!entry?.nativeShadow && own(entry) && nativeShadowWhyNot(item) == null;
/** The quoted text of a LOOK item where a text block lies across a photo / box ({ width, text }), else null. */
export function tagAcrossText(item) {
  const t = String(item);
  let m = /^LOOK (\d+)px overlap \d+px ""\(media\)" x "([^"]+)""/.exec(t) ?? /^LOOK (\d+)px overlap \d+px ""([^"]+)" x "\(media\)""/.exec(t);
  if (!m) m = /^LOOK (\d+)px box-edge \d+px ""([^"]+)" sits across its box's edge"/.exec(t);
  return m && m[2] !== '(media)' ? { width: Number(m[1]), text: m[2] } : null;
}
export const normText = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** across: { <width>: [the design's texts lying across a photo / box edge at that width] } (designCrossings). */
export function tagAcrossWhyNot(item, across = {}) {
  const x = tagAcrossText(item);
  if (!x) return 'not a tag across a photo / box edge (text on text and cut text stay faults)';
  const list = across?.[x.width];
  if (!Array.isArray(list)) return `the design was not measured at ${x.width}px`;
  const q = normText(x.text);
  if (q.length < 4 || !list.some((d) => { const n = normText(d); return n.startsWith(q) || (q.startsWith(n) && n.length >= 8); })) return `the design does NOT have "${x.text}" across a photo edge at ${x.width}px`;
  return null;
}
export const ownerTagAcrossOk = (item, entry, across) => !!entry?.tagAcross && own(entry) && tagAcrossWhyNot(item, across) == null;
/** Why a LOOK box-edge item is not the accepted 16px SIDE room of a phone card (null = it is). */
export function sideRoomWhyNot(item) {
  const m = /^LOOK (\d+)px box-edge (\d+)px ""[^"]*" \d+px from its box's edge"(?: \[[^\]]*\])?(?: \((side|top \/ bottom) room\))?$/.exec(String(item));
  if (!m) return 'not a text close to its card edge';
  if (Number(m[1]) >= 600) return 'not a phone width';
  if (!m[3]) return 'the item does not say which side (check again: quick.mjs names it since 3 Dec 2026)';
  if (m[3] !== 'side') return 'the room is at the top / bottom, not the side';
  if (Number(m[2]) < SIDE_ROOM_MIN_PX) return `${m[2]}px is less than the accepted 16px side room`;
  return null;
}
export const ownerSideRoomOk = (item, entry) => !!entry?.sideRoom && own(entry) && sideRoomWhyNot(item) == null;
/**
 * In the DESIGN page (page.evaluate): the texts of tags / labels whose box lies ACROSS a photo's (or a filled box's)
 * edge: partly on it, partly off it, neither holding the other. A tag = the nearest element around a text that draws
 * a box (fill, border) or is placed absolutely; else the text's own element.
 */
export function designCrossings() {
  const st = (e) => getComputedStyle(e);
  const filled = (s) => { const m = /rgba?\(([^)]*)\)/.exec(s.backgroundColor); if (!m) return false; const p = m[1].split(',').map(Number); return p.length < 4 || p[3] > 0; };
  const boxOf = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 ? { L: r.left, R: r.right, T: r.top + scrollY, B: r.bottom + scrollY } : null; };
  const photos = [];
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('header, footer')) continue;
    const s = st(e); if (s.display === 'none' || s.visibility === 'hidden') continue;
    const isPhoto = /^(IMG|VIDEO|PICTURE)$/.test(e.tagName) || /url\(/.test(s.backgroundImage);
    const b = isPhoto ? boxOf(e) : null;
    if (b && b.R - b.L >= 60 && b.B - b.T >= 60) photos.push({ e, ...b });
  }
  const tags = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent.trim() || !n.parentElement || n.parentElement.closest('header, footer, script, style')) continue;
    let tag = null;
    for (let x = n.parentElement; x && x !== document.body && x.tagName !== 'SECTION'; x = x.parentElement) { const s = st(x); if (filled(s) || parseFloat(s.borderTopWidth) > 0 || parseFloat(s.borderLeftWidth) > 0 || /^(absolute|fixed)$/.test(s.position)) { tag = x; break; } }
    tags.add(tag ?? n.parentElement);
  }
  const out = [];
  for (const t of tags) {
    const a = boxOf(t); if (!a || !t.innerText?.trim()) continue;
    const across = photos.some((p) => {
      if (p.e === t || t.contains(p.e) || p.e.contains(t)) return false;
      const ox = Math.min(a.R, p.R) - Math.max(a.L, p.L); const oy = Math.min(a.B, p.B) - Math.max(a.T, p.T);
      if (ox <= 2 || oy <= 2) return false;
      return a.L < p.L - 2 || a.R > p.R + 2 || a.T < p.T - 2 || a.B > p.B + 2; // partly outside: across the edge
    });
    if (across) out.push(t.innerText.replace(/\s+/g, ' ').trim().slice(0, 120));
  }
  return [...new Set(out)];
}
/** designCrossings at each width, in the shared browser: { <width>: [texts] }. */
export async function designAcrossAt(designFile, widths) {
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright-core');
  const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', { timeout: 120000 });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const out = {};
  try {
    const p = await ctx.newPage();
    await p.goto(`file:///${designFile.replace(/\\/g, '/')}`, { waitUntil: 'load', timeout: 120000 });
    for (const w of widths) { await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(400); out[w] = await p.evaluate(designCrossings); }
  } finally { await ctx.close().catch(() => {}); }
  return out;
}
/** An entry with one of these flags accepts only by its own rule (any item kind). */
export const isNarrowEntry = (x) => !!(x.gridStep || x.nativeShadow || x.tagAcross || x.sideRoom);
export function narrowOk(t, x, ctx = {}) {
  return own(x) && ((x.gridStep && ownerGridStepOk(t, x)) || (x.nativeShadow && ownerShadowOk(t, x)) || (x.tagAcross && ownerTagAcrossOk(t, x, ctx.across)) || (x.sideRoom && ownerSideRoomOk(t, x)));
}
const narrowName = (x) => (x.gridStep ? 'gridStep' : x.nativeShadow ? 'nativeShadow' : x.tagAcross ? 'tagAcross' : 'sideRoom');
function narrowWhyNot(t, x, ctx = {}) {
  if (!own(x)) return 'no "ownerDecision" (his words) in the entry';
  if (x.gridStep) { if (!GRID_STEP_KINDS.test(t)) return 'this kind is not a grid step; only SPACE GAP / SPACE BOTTOM / SECTION GAP / HERO TOP / LINE LENGTH / HAIRLINE PLACE / ROW CENTRING / CARD PADDING'; const off = gridStepOff(t); return off == null ? 'the size could not be read from this item' : `${off}px off is more than ${x.pictureNoFault ? 'one grid row' : 'half a grid row (one row only with "pictureNoFault": true after looking at the picture)'} (${gridStepLimit(x)}px)`; }
  if (x.nativeShadow) return nativeShadowWhyNot(t);
  if (x.tagAcross) return tagAcrossWhyNot(t, ctx.across);
  return sideRoomWhyNot(t);
}
/**
 * Items no accepted.json entry may hide (1 Dec 2026, owner: Wellness Home passed the gate with 61% code, no hero
 * overlay, no CTA gradients, other font sizes and too much spacing). Code in a section the owner named as coded is
 * left out by design-match.mjs itself (accepted.json "ownerNamedCoded"), never by a pattern.
 */
// 1 Dec 2026 evening (a separate reviewer found 17 faults the gate had passed): the detail checks of design-match.mjs
// (shadows, photo corners, wrapping, empty code blocks, icon size / shape, alignment, card gaps, line colours) too;
// 2nd review (Wellness Regenerative Medicine): line breaks, card padding, text shadows, underlines, hairlines, focal points
// gate batch 2 Dec 2026 (the ideas of the 1-2 Dec reviews): CSS DROPPED, HAIRLINE PLACE, CARD HEIGHTS, HERO TOP, EXTRA
// FILL, UNDERLINE SPAN, SPILL, ROW CENTRING, DECORATION LENGTH, TEXT SIZE, PHOTO COLOUR, LINE LENGTH
// + the Root & Rise and About reviews (2 Dec): LOADED PHOTO FILE, CARD FILL COLOUR, CONNECTOR SHAPE, SHADOW HELPER
// REACH, IN-PAGE ANCHOR, DEAD CONTROL, CONTROL PAST LINE, ACCORDION OPEN <any item of the open state>
// + PHASE 2 (owner, 10 Dec 2026): the hero's minimum space (item 11), the live check of the saved page (margins, layer
// order), the phone layout (item 10: blocks too close, a big empty gap, a button stuck to its text at a phone width)
export const NOT_WAIVABLE = /^(ORIGINAL STRICT|CODE RULE|OFFSET NOT NEEDED|ACCORDION OPEN|LOADED PHOTO FILE|CARD FILL COLOUR|CONNECTOR SHAPE|SHADOW HELPER REACH|IN-PAGE ANCHOR|DEAD CONTROL|CONTROL PAST LINE|CODE SHARE|CODE TEXT|CODE EMPTY|CSS DROPPED|HAIRLINE PLACE|CARD HEIGHTS|HERO TOP|EXTRA FILL|UNDERLINE SPAN|SPILL|ROW CENTRING|DECORATION LENGTH|TEXT SIZE|PHOTO COLOUR|LINE LENGTH|GRADIENT|BACKGROUND PHOTO|SPACE (HEIGHT|TOP|BOTTOM|GAP)|SECTION GAP|SHADOW MISSING|PHOTO CORNERS|WRAP|ICON (SIZE|SHAPE)|ALIGN|LINE COLOUR|LINE BREAK|CARD PADDING|TEXT SHADOW|UNDERLINE|HAIRLINE MISSING|FOCAL POINT|SHADOW SHAPE|CORNER|PLACE IN CARD|CARD GAPS|LINK COLOUR|(PARTS )?TEXT STYLE (big|small|tight|loose)|ORIGINAL TOO LITTLE SPACE BELOW THE HERO|LIVE CHECK|LOOK 3\d\dpx (block-gap|phone-space|button-gap))\b/;
/**
 * THE ALWAYS-FAIL LIST (TOOL-FIX-PLAN phase 2, owner 3 Dec 2026; knowledge/CHECKS.md section 2): these always fail a
 * page, and NO accepted.json entry hides them (no "reason", no "ownerDecision"): overlap, cut or hidden text, text
 * outside its box, wrong colour, a missing text / picture / icon / section, a broken link, side scroll on a phone,
 * spacing or alignment beyond the tolerance, any hidden styling, code share over 25%.
 * The ONLY ways such an item leaves the open list are the owner's own written tolerances, as narrow entries that the
 * gate re-measures (isNarrowEntry): "gridStep" (spacing within half a grid row), "tagAcross" (a tag across a photo
 * edge where the design has it), "sideRoom" (16px phone side room), "nativeShadow". A tolerance is never a "reason".
 * The SITE HEADER / FOOTER items are judged at the site end step (owner 3 Dec 2026: header and footer are built last,
 * on the switch day), so they are not on this list.
 */
export const ALWAYS_FAIL = new RegExp(`^(?:ACCORDION OPEN )?(?:PARTS )?(?:${[
  'LOOK \\d+px (?:overlap|spill|card-overflow|broken-word|page-wider)\\b', // overlap, cut text, side scroll
  'LOOK \\d+px box-edge -?\\d+px ""[^"]*" sits across', // text outside its box
  'SPILL\\b', 'TEXT HIDDEN\\b', 'CODE TEXT\\b', // cut or hidden text
  'TEXT COLOUR\\b', '(?:LINE|LINK|UNDERLINE|CARD FILL|PHOTO|ICON) COLOUR\\b', 'GRADIENT\\b', // wrong colour
  'TEXT MISSING\\b', 'PICTURES\\b', 'ICONS\\b', 'COLOURED BOX MISSING\\b', 'SHORT LINES\\b', 'BUTTON ARROWS\\b', 'HAIRLINE MISSING\\b', 'SHADOW MISSING\\b', // missing parts
  'LINK (?:broken|not clickable|lands nowhere)\\b', 'DEAD BUTTON\\b', 'DEAD CONTROL\\b', 'IN-PAGE ANCHOR\\b', // broken link (lands nowhere, dead button: v9)
  'SPACE (?:HEIGHT|TOP|BOTTOM|GAP)\\b', 'SECTION GAP\\b', 'ALIGN\\b', 'ROW CENTRING\\b', 'CARD (?:PADDING|GAPS|HEIGHTS)\\b', 'HERO TOP\\b', 'HAIRLINE PLACE\\b',
  'LINE LENGTH\\b', 'PLACE IN CARD\\b', 'DECORATION LENGTH\\b', 'CONTROL PAST LINE\\b', 'TEXT SIZE\\b', 'TEXT STYLE (?:big|small)\\b', // beyond the tolerance
  'CODE (?:RULE|SHARE)\\b', // hidden styling, code share over 25%
].join('|')})`);
/** The always-fail kinds a visitor SEES as broken (overlap, cut / outside text, side scroll): never "judged by the reviewer" either. */
export const VISIBLE_FAULT = /^(?:ACCORDION OPEN )?LOOK \d+px (?:overlap|spill|card-overflow|broken-word|page-wider\b|box-edge -?\d+px ""[^"]*" sits across)/;
/** Splits item texts into open and accepted ("~ text (reason)"). A NOT_WAIVABLE or ALWAYS_FAIL item always stays open.
 *  ctx.across: the design's tags across a photo edge per width (designCrossings), for "tagAcross" entries. */
export function splitItems(items, accepted, ctx = {}) {
  const open = []; const ok = [];
  for (const t of items) {
    // a NOT_WAIVABLE item stays open; the exceptions: a site-font LINE BREAK the owner decided on (ownerLineBreakOk)
    // and the NARROW owner entries (isNarrowEntry: gridStep, nativeShadow, tagAcross, sideRoom; 3 Dec 2026). A narrow
    // entry accepts ONLY by its own rule, also a waivable item (a "tagAcross" entry never hides text on text)
    const w = itemWidth(t);
    const af = ALWAYS_FAIL.test(t); const nw = af || NOT_WAIVABLE.test(t);
    const cands = accepted.filter((x) => x.re.test(t) && (isNarrowEntry(x) ? narrowOk(t, x, ctx) : nw ? (!af && x.ownerDecision && ownerLineBreakOk(t, x)) : true));
    const a = cands.find((x) => entryCoversWidth(x, w));
    const step = (x) => (x.gridStep ? `GRID STEP ${gridStepOff(t)}px; ` : x.nativeShadow ? 'NATIVE SHADOW (shows a little above / at the sides); ' : x.tagAcross ? 'TAG ACROSS A PHOTO EDGE LIKE THE DESIGN; ' : x.sideRoom ? '16PX SIDE ROOM ON PHONES; ' : '');
    if (a) ok.push(`${t} (${a.ownerDecision ? `OWNER DECISION: ${step(a)}${a.ownerDecision}${a.reason ? `; ${a.reason}` : ''}` : a.reason})`);
    else if (cands.length) open.push(`${t} (accepted.json entry "${String(cands[0].reason || cands[0].src).slice(0, 60)}" does not name ${w}px: check this item at ${w}px against the design; only if it holds there too, add ${w} to the entry's "widths")`);
    else {
      // a narrow entry that names the item but whose rule does not hold: say why it stays open
      const g = accepted.find((x) => isNarrowEntry(x) && x.ownerDecision && x.re.test(t) && entryCoversWidth(x, w));
      if (g) open.push(`${t} (${narrowName(g)} entry: ${narrowWhyNot(t, g, ctx)}${g.gridStep && GRID_STEP_KINDS.test(t) && gridStepOff(t) != null ? ': fix it' : ''})`);
      else open.push(t);
    }
  }
  return { open, ok };
}

/**
 * NATIVE COMPONENTS: JUDGED BY THE REVIEWER (owner, 2 Dec 2026, feedback-native-sections-css: "a little difference is
 * accepted" for Squarespace's own form / accordion / list / gallery, styled by ONE site-wide part each,
 * recipes/native-component-css.mjs). A NARROW exception: an open item moves to "judged by the reviewer" ONLY when
 *   1. it is a look / place / size kind (NATIVE_JUDGED_KINDS; never code, gradients, photos, links, dead controls,
 *      header / footer, section space),
 *   2. it names its parts (quoted texts, or block ids for a LOOK item), and EVERY named part is inside a native
 *      component on the page,
 *   3. that component carries the site-wide part's marker (it is styled by the recipe, not left as it was).
 * Anything else, also an item that mixes a component part with another part, stays open.
 */
export const NATIVE_JUDGED_KINDS = /^(LOOK \d+px (overlap|block-gap|box-edge|broken-word|section-edge)|ALIGN|PLACE IN CARD|ROW CENTRING|SPACE GAP|TEXT SIZE|(PARTS )?TEXT STYLE|LINE BREAK|WRAP|CARD (GAPS|PADDING|HEIGHTS)|CORNER|PHOTO CORNERS|SHADOW (SHAPE|MISSING)|ACCORDION OPEN|LINE (COLOUR|LENGTH)|ICON (SIZE|SHAPE)|CONTROL PAST LINE)\b/;
export function nativeComponentSplit(open, native = []) {
  const styled = (native ?? []).filter((n) => n.styled);
  if (!styled.length) return { open: [...open], judged: [] };
  const texts = styled.flatMap((n) => n.texts.map((t) => ({ t: t.toLowerCase(), kind: n.kind })));
  const partOf = (q) => { const s = q.replace(/\s+/g, ' ').trim().toLowerCase(); if (s.length < 2) return null; return texts.find((x) => x.t === s || x.t.startsWith(s) || (s.startsWith(x.t) && x.t.length >= 4))?.kind ?? null; };
  const out = { open: [], judged: [] };
  for (const item of open) {
    const t = String(item);
    if (VISIBLE_FAULT.test(t)) { out.open.push(item); continue; } // ALWAYS-FAIL: an overlap / cut text is a fault in a native component too
    let kinds = null;
    if (NATIVE_JUDGED_KINDS.test(t)) {
      if (/^LOOK /.test(t)) {
        const ids = (/\[([^\]]+)\]\s*$/.exec(t)?.[1] ?? '').split(/[ ,x/]+/).filter(Boolean);
        const k = ids.map((id) => styled.find((n) => n.id && (n.id === id || n.id.endsWith(`_${id}`) || n.id.endsWith(id)))?.kind ?? null);
        if (ids.length && k.every(Boolean)) kinds = k;
      } else {
        // the section's own label is not a part; nor are a LINE BREAK's words per line ('breaks as "..", the design
        // ".."', lower-case without punctuation) and its [cause: ..] (3 Dec 2026, Wellness research-education: the
        // texts of the native study accordions never reached the reviewer because of those quotes)
        const body = t.replace(/^[^"]*?\bs\d+ "[^"]*"/, '').replace(/\[cause:[^\]]*\]/g, '').replace(/ breaks as "[\s\S]*$/, ''); // a long item is cut at 400 characters: the design's quote may have no end
        const quotes = [...body.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
        const k = quotes.map(partOf);
        if (quotes.length && k.every(Boolean)) kinds = k;
      }
    }
    if (kinds) out.judged.push(`${t} (native ${[...new Set(kinds)].join(' + ')}: judged by the reviewer, owner rule feedback-native-sections-css)`);
    else out.open.push(t);
  }
  return out;
}

/** quick.mjs faults.json -> item texts (one per fault and width). */
export function lookItems(faults) {
  const out = [];
  for (const [w, v] of Object.entries(faults ?? {})) {
    for (const f of v.faults ?? []) out.push(`LOOK ${w}px ${f.type}${f.px != null ? ` ${f.px}px` : ''}${f.text ? ` "${String(f.text).replace(/\s+/g, ' ').slice(0, 60)}"` : ''}${f.ids ? ` [${String(f.ids).split(/[ ,/]+/).map((i) => i.split('_').pop()).join(' ')}]` : ''}${f.side ? ` (${f.side} room)` : ''}`);
  }
  return out;
}

/** The report folder from quick.mjs check output ("[13s] done: <dir> (3 pictures)"). */
export function quickDir(stdout) {
  const m = /done: (.+?)(?: \(\d+ pictures?\))?\s*$/m.exec(String(stdout));
  return m ? m[1].trim() : null;
}

/** design-match.mjs output -> { items, accepted (owner-coded notes), sections (built sections at 1440) }. */
export function matchItems(stdout) {
  const lines = String(stdout).split('\n').map((l) => l.trim());
  const sec = lines.map((l) => /^SECTIONS (\d+)$/.exec(l)).find(Boolean);
  return { items: lines.filter((l) => l.startsWith('ITEM ')).map((l) => l.slice(5)), accepted: lines.filter((l) => l.startsWith('ACCEPTED ')).map((l) => l.slice(9)), sections: sec ? Number(sec[1]) : null };
}

/** parts-check.mjs output -> items, each with the width it was found at ("... [at 390px]"). */
export function partsItems(stdout) {
  const out = []; let at = '';
  for (const l of String(stdout).split('\n')) {
    const v = /^\S+ (desktop|phone): /.exec(l); if (v) { at = v[1] === 'phone' ? ' [at 390px]' : ' [at 1440px]'; continue; }
    if (/^\s+- /.test(l)) out.push(`PARTS ${l.trim().slice(2)}${at}`);
  }
  return out;
}

/** THE REVIEW record of a page: finish/<page>-review.json (owner rule feedback-owner-is-not-the-checker.md). */
export const reviewFile = (clientId, page, data = DATA) => path.join(finishDir(clientId, data), `${page}-review.json`);
export const REVIEW_WIDTHS = ['1440', '390'];
/** The time a review was really written (pure): the date it says, but never later than the file's own save time
 *  (14 Dec 2026: reviewers wrote Pakistan time marked Z, 5 h in the future, so an OLD review looked newer than a later
 *  check). No date / not a date / later than the file = the file's save time. */
export function reviewTime(written, savedIso) {
  const w = Date.parse(written ?? ''); const f = Date.parse(savedIso ?? '');
  if (!Number.isFinite(f)) return Number.isFinite(w) ? new Date(w).toISOString() : null;
  return !Number.isFinite(w) || w > f ? new Date(f).toISOString() : new Date(w).toISOString();
}
/**
 * Why `looked` must refuse (empty = it may go): the review is written after the check, names a reviewer, and gives
 * EVERY built section a verdict at 1440 and 390; a verdict that does not start with "ok" is a fault still open.
 */
export function reviewProblems(review, report) {
  if (!review) return ['no review record (finish/<page>-review.json): a reviewer who is NOT the builder compares every section with the design at 1440 and 390 and writes it'];
  const out = [];
  if (!String(review.reviewer ?? '').trim()) out.push('the review names no reviewer');
  if (!review.reviewedAt || !report?.checkedAt || review.reviewedAt < report.checkedAt) out.push(`the review (${review.reviewedAt ?? 'no date'}) is older than the last check (${report?.checkedAt}): review the page again`);
  const secs = Array.isArray(review.sections) ? review.sections : [];
  const want = Number(report?.sections) || Math.max(1, secs.length);
  for (let n = 1; n <= want; n++) {
    const s = secs.find((x) => Number(x?.n) === n);
    if (!s) { out.push(`section ${n}: no verdict`); continue; }
    for (const w of REVIEW_WIDTHS) {
      const v = String(s[w] ?? '').trim();
      if (!v) out.push(`section ${n}: no verdict at ${w}px`); else if (!/^ok\b/i.test(v)) out.push(`section ${n} at ${w}px: still open: ${v.slice(0, 80)}`);
    }
  }
  return out;
}

const norm = (s) => String(s ?? '').replace(/&amp;/g, '&').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
/** The visible texts of an html part (script/style/svg left out). */
export function textsOf(html) {
  return String(html ?? '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<[^>]+>/g, '|').split('|').map((x) => decodeEntities(x).replace(/\s+/g, ' ').trim()).filter((x) => x.length > 1);
}
// 1 Dec 2026 (Lumo's footer): the design writes "&bull;" / "&copy;" / "&mdash;"; the built page shows the signs, so
// "Coffee &bull; Gelato" and "&copy; 2026 Lumo's NYC" were "missing" forever.
const ENTITIES = { amp: '&', nbsp: ' ', bull: '•', copy: '©', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', middot: '·', hellip: '…', rarr: '→', larr: '←', quot: '"', apos: "'", reg: '®', trade: '™' };
export const decodeEntities = (x) => String(x).replace(/&(#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(Number(e.slice(1))) : ENTITIES[e.toLowerCase()] ?? m));
/**
 * The header and footer against the design. design: the design page's html; built: { headerText, footerText,
 * headerLinks: [texts of the header's links] }. Returns item texts.
 */
/** Runs in the page: on how many lines the shown header menu items sit (0 = no menu shown, e.g. the burger). */
export function navRows() {
  const as = [...document.querySelectorAll('header .header-nav-item > a, header .header-nav-list a')].filter((a) => a.getClientRects().length && getComputedStyle(a).visibility !== 'hidden');
  return new Set(as.map((a) => Math.round(a.getBoundingClientRect().top / 8))).size;
}

export function sitePartItems(design, built) {
  const out = [];
  for (const r of built.navRows ?? []) out.push(`SITE HEADER: the menu wraps onto ${r.rows} lines at ${r.width}px (the design keeps it on one line or shows the menu button)`);
  for (const [part, tag, text] of [['HEADER', 'header', built.headerText], ['FOOTER', 'footer', built.footerText]]) {
    const m = new RegExp(`<${tag}[\\s>][\\s\\S]*?<\\/${tag}>`, 'i').exec(String(design));
    if (!m) continue; // the design has no such part: nothing to compare
    const have = norm(text);
    if (!have) { out.push(`SITE ${part}: the built page has no ${tag} at all`); continue; }
    const missing = textsOf(m[0]).filter((t) => !have.includes(norm(t).slice(0, 60)));
    if (missing.length) out.push(`SITE ${part}: ${missing.length} design text(s) missing: ${missing.slice(0, 8).map((t) => `"${t.slice(0, 40)}"`).join(', ')}${missing.length > 8 ? ' ...' : ''}`);
    if (part === 'HEADER') {
      const want = textsOf(m[0]).map(norm);
      const extra = (built.headerLinks ?? []).map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t.length > 1 && !want.some((w) => w === norm(t) || w.includes(norm(t))));
      if (extra.length) out.push(`SITE HEADER: ${extra.length} menu item(s) not in the design (old menu?): ${[...new Set(extra)].slice(0, 8).map((t) => `"${t}"`).join(', ')}`);
    }
  }
  return out;
}

/** Links -> items: [{ href, text, target, status, anchorOk }] on host. From check version 9 (owner 14 Dec 2026, only
 *  sites started on v9): a button / link that goes nowhere (dead: [{ text, href }]) and a link to <page>#<place> whose
 *  page has no such place (anchorOk false: its HTML has no id="<place>"). A v8 site gets exactly the v8 items. */
export function linkItems(links, host, { version = 8, dead = [] } = {}) {
  const out = [];
  if (version >= 9) for (const d of dead ?? []) out.push(`DEAD BUTTON: "${String(d.text || '').slice(0, 40)}" goes nowhere (address ${d.href == null ? 'none' : `"${d.href}"`})`);
  for (const l of links ?? []) {
    let u; try { u = new URL(l.href); } catch { continue; }
    if (!/^https?:$/.test(u.protocol)) continue;
    const own = u.host.replace(/^www\./, '') === String(host).replace(/^www\./, '');
    if (!own && l.target !== '_blank') out.push(`LINK to another site opens in the same tab: "${(l.text || '').slice(0, 40)}" -> ${u.host}`);
    if (own && l.status >= 400) out.push(`LINK broken (HTTP ${l.status}): "${(l.text || '').slice(0, 40)}" -> ${u.pathname}`);
    else if (version >= 9 && own && l.anchorOk === false) out.push(`LINK lands nowhere: "${(l.text || '').slice(0, 40)}" -> ${u.pathname}${u.hash} (that page has no place "${decodeURIComponent(u.hash.slice(1))}": the visitor lands at its top)`);
  }
  return out;
}

/** Does the design have hover effects that move or scale (cards, photos)? */
export const designHasHover = (html) => /:hover[^{]*\{[^}]*(transform|scale|translate|box-shadow)/i.test(String(html));

/** THE GATE (pure): the report has no open item and a look note newer than the report. */
export function finishOk(report) {
  return !!report && Array.isArray(report.open) && report.open.length === 0 && report.steps?.every((s) => s.ran)
    && !!report.lookedAt && report.lookedAt >= report.checkedAt;
}
export function finishPassed(clientId, page, { data = DATA } = {}) {
  const f = reportFile(clientId, page, data);
  if (!fs.existsSync(f)) return false;
  // THE CHECK VERSION LOCK (phase 2, 3 Dec 2026): a report counts only when made with the site's check version
  // + WORK ORDER 6 (owner, 8 Dec 2026): "done" only with a passed gate NEWER than the last build of the page (a page
  // built again after its check is not finished until it is checked again)
  try { const r = JSON.parse(fs.readFileSync(f, 'utf8')); return finishOk(r) && reportVersionOk(r, clientId, { data }) && !builtAfterCheck(clientId, page, r, { data }); } catch { return false; }
}
/** Was the page built (build record) after this finish report was made? (work order 6) */
export function builtAfterCheck(clientId, page, report, { data = DATA } = {}) {
  const bf = path.join(data, 'clients', clientId, 'design', 'layout', `${String(page).replace(/^new-/, '')}.built.json`);
  try { const b = JSON.parse(fs.readFileSync(bf, 'utf8')); return !!(b?.at && report?.checkedAt && b.at > report.checkedAt); } catch { return false; }
}
/**
 * PROJECTS SEPARATE (owner, 8 Dec 2026): a site file of this client (its look kit CSS, code parts) that is the SAME as a
 * file of another client (Stacy's kit was copied from Wellness on 6 Dec 2026). Same = the same text once comments and
 * spaces are gone. -> warnings (they do not block; the owner is told).
 */
export function sameAsOtherClients(clientId, { data = DATA } = {}) {
  const clients = path.join(data, 'clients');
  const norm = (t) => String(t).replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim();
  const filesOf = (id) => { const out = []; const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!/^backup/i.test(e.name)) walk(p); } else if (/\.(css|html)$/i.test(e.name)) out.push(p); } }; walk(path.join(clients, id, 'design', 'look')); return out; };
  const mine = filesOf(clientId).map((f) => { try { return { f, t: norm(fs.readFileSync(f, 'utf8')) }; } catch { return null; } }).filter((x) => x && x.t.length > 40);
  if (!mine.length) return [];
  const byText = new Map(mine.map((m) => [m.t, m.f]));
  let ids = []; try { ids = fs.readdirSync(clients, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== clientId).map((e) => e.name); } catch { /* none */ }
  const out = [];
  for (const id of ids) for (const f of filesOf(id)) {
    let t = ''; try { t = norm(fs.readFileSync(f, 'utf8')); } catch { continue; }
    const m = byText.get(t);
    if (m) out.push(`PROJECTS SEPARATE: ${path.relative(path.join(clients, clientId), m).replace(/\\/g, '/')} is the same file as ${id}/${path.relative(path.join(clients, id), f).replace(/\\/g, '/')} (never copy another client's files: make this site's own)`);
  }
  return out;
}
/** HELPERS (owner, 8 Dec 2026): a part of the page made by a helper chat (the build record's stamp: helper / list origin
 *  helper) = a warning for the owner; helper chats only with his OK (knowledge/BAD-HABITS.md). Pure. */
export function helperWarnings(rec) {
  const s = rec?.stamp; const out = [];
  if (s?.helper) out.push(`HELPER: the build was run by helper "${s.helper}" (helper chats only with the owner's OK)`);
  if (s?.origin?.helper) out.push(`HELPER: the list was converted by helper "${s.origin.helper}" (helper chats only with the owner's OK)`);
  return out;
}

/** The work order 6 items of a page's build record (pure): no method stamp, the site kit off or a kit part waiting, a
 *  failed live check at the build. rec = the <page>.built.json content (null = not built by the block list builder). */
export function buildRecordItems(rec) {
  if (!rec || rec.madeBy !== 'build-from-layout') return [];
  const s = rec.stamp; const out = [];
  if (!s) return ['NO METHOD STAMP: the page was built before work order 6 (8 Dec 2026) or outside the builder: build it again with the current tool (node squarespace/build-from-layout.mjs)'];
  if (s.kit === 'off') out.push('SITE KIT OFF: the page was built with --no-look (the site kit was not saved): build again with the kit on, or --look-except "<part>" for ONE part that waits for the owner\'s board OK');
  else if (Array.isArray(s.kit?.except)) for (const p of s.kit.except) out.push(`SITE KIT PART WAITING: "${p}" is not saved yet (it waits for the owner's board OK; then build again with the whole kit)`);
  if (s.liveCheck && s.liveCheck.passed === false) out.push(`LIVE CHECK FAILED AT THE BUILD: ${(s.liveCheck.items ?? []).slice(0, 3).join(' | ')}`);
  return out;
}

let SITE_ENV = {};
/**
 * WHICH TOOL FIXES WHICH ITEM (the tool knows what it has and when to use it; the full map: knowledge/TOOLS.md).
 * First match wins. Every change goes through quick.mjs (try, one save); these are the helpers for it.
 */
export const FIXES = [
  [/^(NO METHOD STAMP|SITE KIT|LIVE CHECK)/, 'work order 6 (8 Dec 2026): fix the cause in the GRID PAGE (node scripts/grid-design.mjs look / done) or in the tool for everyone, then build again with the kit on (node squarespace/build-from-layout.mjs <id> <page> [--look-except "<one part waiting for his board OK>"]); never a one-off script (knowledge/BAD-HABITS.md)'],
  [/^SITE HEADER/, 'header like the design: squarespace/header-footer-data.mjs (read, then header ...); menu: squarespace/menu-order.js; phone menu colours: recipes/menu-colours.mjs. LIVE site: only on the owner\'s word (feedback-live-site-order.md)'],
  [/^SITE FOOTER/, 'footer like the design: squarespace/footer-edit.mjs dump/apply (+ footer-shot.mjs for its picture). LIVE site: only on the owner\'s word'],
  [/^CODE RULE inline text style/, 'a native text with inline styles (owner rule 3 Dec 2026: the editor ignores them, a client edit loses them): node squarespace/recipes/native-text.mjs <site> <page> --client <id> --write (nearest native style, native marks, more grid rows where a text grew; backup + save queue), then look at the pictures; NOT waivable'],
  [/^ORIGINAL STRICT/, 'the built page is not the APPROVED design (owner 8 Dec 2026, item 14: strict compare at 1440 + 390, text +-2px, gaps +-8px): fix that block in place (quick.mjs change-only) to the style / size / place / colour / corners of the design; a part with no native way goes on the list of the owner (design/no-native-<page>.md) and needs his OK ACCEPT; never call the page fixed while this item is open'],
  [/^CODE RULE dead CSS/, 'CSS that points at a section / block id the page no longer has (old ids after a rebuild; owner item 23, 8 Dec 2026): node scripts/code-audit.mjs <site> <page> --client <id> lists the part; a quick.mjs css job { "css": { "replace": "<heading>", "add": "<the part with live ids>" } }, or better a selector that survives a rebuild (#collection-<id> + the native component class)'],
  [/^CODE RULE page Custom CSS copies/, 'one part twice or more in the site Custom CSS: a quick.mjs css job { "css": { "replace": "<the heading before its (note)>", "add": "<ONE cleaned copy>" } } through the save queue (sh squarespace/quick-queue.sh); back up first (node squarespace/css-fetch.mjs <site>)'],
  [/^CODE RULE page Custom CSS/, 'the site Custom CSS restyles this page (owner 3 Dec 2026: no hidden CSS): node scripts/code-audit.mjs <site> new-<page> --client <id> lists the part and what it sets; set the NATIVE value instead (buttons = the site-wide button style / Site Styles, text size / font / colour / links = the native text style by quick.mjs, spacing = block places), then a quick.mjs css job that replaces the part with only its gradient / photo shade / shadow / hover rules; an owner-approved part goes in design/allowed-code.json ({ page, match: words of its heading, commentId: the id of his board comment "OK CSS <heading words>" }, W2 F)'],
  [/^CODE RULE/, 'hidden code (owner rule feedback-no-hidden-code.md): FIRST look in knowledge/DESIGN-THINKING.md and data/clients/<id>/design/owner-section-decisions.md: a coded part / section the owner approved there goes into design/allowed-code.json ({page, match: a class in that code block, commentId: the id of his board comment "OK CODE <name>"}, W2 F) and then passes; everything else: node scripts/code-audit.mjs <site> <page> --client <id> lists every part; remove <style> that reaches native blocks and set the NATIVE value instead (text style, block size / padding in the page data, native shape, section settings); scripts out (an owner-approved script goes in design/allowed-scripts.json with commentId = his board comment "OK SCRIPT <name>"); an accordion / FAQ / tabs = the NATIVE accordion block (site-wide styled by recipes/native-component-css.mjs). A small native difference is accepted; code is not'],
  [/^CODE SHARE/, `too much code (owner: at most 20-25%, native first; archive/owner-rules/feedback-design-native-plus-code.md): rebuild the coded headings, texts, quotes, cards' texts and photos as NATIVE blocks, section by section (squarespace/section-finish.mjs plan <client> <page> <n>, then quick.mjs jobs: add-blocks-data.js adds text / image / shape blocks, edit-text-data.js sets words and styles); buttons = native buttons in the ONE site-wide button style; pills / badges = Paragraph 3 or Monospace + the site-wide pill part (owner N4); icons = image blocks (LOOK-KIT row 53); gradients and photo shades = a page CSS part. A code block stays ONLY for a part of his approved design (snapshot) or with his board comment "OK CODE <name>" (W2 F, D3). A section the OWNER named as coded: accepted.json { "page", "section": n, "ownerNamedCoded": "<his words, date>", "name": "<short name>", "commentId": "<the id of his board comment OK ACCEPT <short name>>" }`],
  [/^CODE TEXT/, `a heading or a paragraph inside a code block: move that text into a NATIVE text block by a quick.mjs job (squarespace/add-blocks-data.js text block, edit-text-data.js style). The rest of the part native too: a button = a native button (the site-wide button style), a pill / label = Paragraph 3 or Monospace + the site-wide pill part (owner N4), a plain icon = an image block (LOOK-KIT row 53). A code block only for a part of his approved design (snapshot) or with his board comment "OK CODE <name>" (W2 F); an approved gradient heading keeps a real heading tag (h1-h4) inside`],
  [/^GRADIENT MISSING .*small gradient/, 'a card\'s own tint / small gradient: the gradient on that card - an image block card: a ::after gradient in the page CSS part on the block (as the Wellness Home cards, owner method #5: CSS for gradients is allowed); a shape card: the same ::after gradient on the shape block in the page CSS part (recipes/image-cards.mjs photoGradientRule); never a code block (phase 3)'],
  [/^GRADIENT/, `the design's gradient over the section: ONE page Custom CSS gradient part on that section (section[data-section-id="..."] .section-background::after { background: <the design gradient> }, squarespace/recipes/image-cards.mjs sectionGradientRule) by a quick.mjs css job that REPLACES the part by its heading; never a code block (phase 3, 3 Dec 2026)`],
  [/^BACKGROUND PHOTO/, 'the design has no photo behind this section: take the section background photo off (quick.mjs job on the section "styles", layout-changes.mjs, or the section settings) and use the design\'s colour / gradient'],
  // 1 Dec 2026 (Lumo's finish part 4): texts further apart than the design (label -> heading, heading -> text) are
  // the site's paragraph margins or a label block one grid row over its heading: (recipes/text-gaps.mjs, inline margins, archived 3 Dec 2026: grid rows only now)
  // 1 Dec 2026 evening (the reviewer's faults on Wellness Home): the detail checks of design-match.mjs
  [/^SPACE GAP .*card gap/, 'the gap between two cards (side by side / stacked) like the design, within 8px: move the cards (native shapes / image blocks) and everything inside them by a quick.mjs job (grid columns / rows first, then places, desktop AND phone layout); equal gaps between sibling cards; check again with design-match.mjs'],
  [/^SHADOW MISSING/, `the design's shadow on a card / tag / photo: a native SHAPE block has its own shadow (page data: dropShadow + showDropShadow true, the design's blur / distance / colour); an IMAGE block has no native shadow: a native shape with the shadow behind it, or a page Custom CSS shadow part on that image block (box-shadow: shadows are one of the CSS kinds D2 allows, with gradients, photo shades and hover)`],
  [/^PHOTO CORNERS/, 'the photo\'s corners like the design: the image block\'s native corner radius (page data imageFluid borderRadii, the same value on the 4 corners, as in squarespace/recipes/image-cards.mjs) by a quick.mjs job'],
  [/^WRAP/, 'a text / button on more lines than the design: make its block wider (more grid columns, desktop or phone layout), or the button text one size smaller / its padding smaller (native button style or the button CSS part), so it sits on the design\x27s number of lines; a heading: another NATIVE style or a wider block (never an inline size: recipes/native-text.mjs)'],
  [/^CODE EMPTY/, `a code block that draws nothing: a line = a native LINE block, a box = a native SHAPE block; remove the code block. An APPROVED coded part (his approved design or "OK CODE <name>") that draws nothing: give the drawn element a real size in the approved part's own code (height:100% does not work in Squarespace's code container: a fixed px height, or position:absolute;inset:0 on a position:relative wrapper); look at it with node squarespace/quick.mjs <site> inspect <page> <block id>`],
  [/^ICON SHAPE/, `a round circle became an oval: a native SHAPE circle or the icon's image block stays round only with the same width and height: give the block the design's columns AND rows on the desktop AND the phone layout (quick.mjs job); inside an APPROVED coded icon tile (his approved design or "OK CODE <name>") the circle gets width, height and flex:none in the approved part's own code`],
  [/^ICON SIZE/, `the icon / icon tile at the design's size: the icon's IMAGE block (LOOK-KIT row 53; recipes/icons-from-design.mjs for the design's own icons) gets the design's size by grid columns / rows, a native shape behind it for a tile; inside an APPROVED coded part (his approved design or "OK CODE <name>") the svg width / height in the approved part's own code`],
  [/^ALIGN/, `parts that line up in the design must line up: move the block (grid column / row and the in-cell alignment top / center / bottom) by a quick.mjs job; an Offset with its why only as the LAST choice (D6: at most 20px, desktop and phone each its own value); measure with squarespace/box-check.mjs or section-compare.mjs (6px)`],
  [/^LINE COLOUR/, `the divider like the design: a native LINE block takes the section theme's line colour (Site Styles colour theme, site-styles-data.mjs themeRoles; check every page that uses the theme) and its own block opacity (transforms.opacity = the design's alpha, e.g. navy at 12%); where the theme cannot give the colour: a thin native SHAPE block filled with the design's colour (CUSTOM_COLOR hsla) in place of the line`],
  // 2 Dec 2026, THE GATE BATCH (the ideas of the 1-2 Dec reviews); the parts: squarespace/recipes/section-parts.mjs
  // (guide knowledge/archive/work-orders/native-section-library.md)
  [/^ACCORDION OPEN/, 'the page with its accordions OPEN is unlike the design\'s open state (the item after "ACCORDION OPEN" says what): title and +/- stay in place, the text opens inside the row lines (the bottom line moves under the text), the text width (max-width) and breaks like the design; a NATIVE accordion block (its own open / close), its text width and paddings; check again with design-match.mjs'],
  [/^LOADED PHOTO FILE/, 'the browser loads a small file for this photo (a ?format=500w variant stretched by the cover crop): give the block the design\'s size so Squarespace picks a bigger variant, or a fresh upload of the original at full size; check with node squarespace/photo-sharpness.mjs (it now judges the loaded file too)'],
  [/^CARD FILL COLOUR/, 'the card\'s fill like the design\'s (e.g. #0E2A3B, not #1D2E38): the native shape\'s colour (a palette colour, or CUSTOM_COLOR hsla for another one) by a quick.mjs job'],
  [/^CONNECTOR SHAPE/, `the drawing between the stacked cards: a native LINE block (recipes/section-parts.mjs line / verticalLine) on the nearest rows; a head / arrow only as a part of his approved design or with his board comment "OK CODE <name>" (design/allowed-code.json with commentId, W2 F); a difference up to 8px is accepted`],
  [/^SHADOW HELPER REACH/, `a separate shadow box is not used any more: the card's own NATIVE shape shadow (recipes/section-parts.mjs shape shadow / nativeShadow; owner 3 Dec 2026: accept the native shadow); remove the helper block`],
  [/^IN-PAGE ANCHOR/, `a link to #id must land where the design's does (the section top): the target section's NATIVE anchor link (map row section.anchor-link, proven: page data section.customId) and the link to #<that id>; never an id in a code block`],
  [/^DEAD CONTROL/, `the design's control opens and closes (a +/- row): build it as the NATIVE accordion block (map row accordion.design; styled by the one site-wide accordion part, recipes/native-component-css.mjs), never a static title / minus and never a hand-built <details> (the save refuses it); a second tap must close it`],
  [/^CONTROL PAST LINE/, 'the +/- circle / icon must end inside its row line like the design (6px): the icon\'s place (its block\'s columns, the accordion\'s icon padding) or the line\'s right end (hairAt / native line columns)'],
  [/^CSS DROPPED/, 'the browser drops a rule of this code block (its selector cannot be read, e.g. :has() inside :has()): write the selector another way (one :has() only, or a class on the element) and check it again with hover-check.mjs / design-match.mjs'],
  [/^HAIRLINE PLACE/, `the line along the section edge: a native LINE block in the section's first (or last) row (recipes/section-parts.mjs line); the native line sits in its row's middle - a difference up to 8px is accepted (owner); never a code hairline`],
  [/^CARD HEIGHTS/, `repeated cards must have the same height: give every card shape / photo the SAME whole rows (recipes/section-parts.mjs shape / photo, nearest rows), quick.mjs job; never Scale (the save refuses it)`],
  [/^HERO TOP/, `the header lies over the hero: place the hero parts from the PAGE TOP (the grid starts under the header: g0 = the header height, recipes/direct-grid.mjs; one text block per text, recipes/section-parts.mjs text) and re-measure the gaps on both sides of any part you moved`],
  [/^EXTRA FILL/, `the design has no fill there (e.g. only a 1px border line): take the fill off the native shape (or remove the shape and draw the line as a native LINE block: recipes/section-parts.mjs line), quick.mjs job`],
  [/^UNDERLINE SPAN/, `the link like the design: a NATIVE text link (recipes/section-parts.mjs textLink: the site's link style) or a native button with the ONE site-wide button style; a small underline difference is accepted - never a coded link`],
  [/^SPILL/, `nothing may paint into the next section: a shape that ends past the section edge -> fewer rows (whole rows, no scale); a shadow -> a smaller NATIVE shadow (distance / blur) or room under the last card`],
  [/^ROW CENTRING/, `centre the row's text on its icon like the design: the text block's rows and its in-cell alignment (center), quick.mjs job; an Offset with its why only as the LAST choice (D6: at most 20px, desktop and phone each its own value); a difference up to 8px is accepted`],
  [/^DECORATION LENGTH/, `the bar beside a quote: a native line block turned a quarter turn (recipes/section-parts.mjs verticalLine; its length = the block's columns); a difference up to 8px is accepted (owner)`],
  [/^TEXT SIZE/, 'text size: the NEAREST native text style (Heading 1-4 / Paragraph 1-3 / Monospace: node squarespace/recipes/native-text.mjs <site> <page> --client <id>; owner rule 3 Dec 2026: NO inline size / line height / spacing / margins on a text, the editor ignores them). A difference up to 2px is accepted; a bigger one: the block width / line break, or ASK the owner (site-wide sizes: site-styles-data.mjs, only on his word)'],
  [/^PHOTO COLOUR/, 'the photo\'s colours / brightness are not the design\'s: use the design\'s own photo again (a "sharp copy" only when its colours and brightness match the original; WORKFLOW.md section 8), a fresh upload set on the block'],
  [/^LINE LENGTH/, `the line must end where the design's ends: its native LINE block's columns (recipes/section-parts.mjs line), quick.mjs job`],
  [/^SPACE GAP .*side by side/, `two parts side by side (a button and a text link) apart like the design (small gaps 4px): move the right-hand block in the grid (columns, in-cell alignment), quick.mjs job; check with design-match.mjs`],
  [/^SPACE GAP .*line \d+px/, `a rule / divider and the text next to it apart like the design: the native line block on the row nearest the design line (recipes/section-parts.mjs line / lineRow) or the text's rows; after moving a group, re-measure the gaps on BOTH sides of it (8px accepted)`],
  // 1 Dec 2026, the third review (Wellness Locations & Telehealth)
  [/^SHADOW SHAPE/, 'OWNER 3 Dec 2026: the NATIVE shape shadow is accepted although it shows a little above / at the sides (no negative spread natively; no code shadow): keep the native drop shadow with the design\'s drop (y) and blur (a drop-shadow blur counts twice: set half the design\'s box-shadow blur), then add an accepted.json entry { "page", "pattern": "^SHADOW SHAPE", "widths": [...], "nativeShadow": true, "ownerDecision": "owner 3 Dec 2026: native card shadows that show a little at top / sides are accepted", "reason": "<what you looked at>", "name": "<short name>", "commentId": "<the id of his board comment OK ACCEPT <short name>>" } (W2 F: without commentId the entry is NOT COUNTED). Still open after that = the drop or blur differs: fix those values'],
  [/^SECTION GAP/, 'the design has empty space BETWEEN these two sections (owner 3 Dec 2026: "add it natively with section padding"): add the space as empty grid rows / section padding at the bottom of the upper section or the top of the lower one (squarespace/empty-rows.mjs), so the space from the last block above to the first block below is the design\'s'],
  [/^LOOK .* overlap .*\(media\)|^LOOK .* sits across its box/, 'a text block on a photo / box edge: if the DESIGN has this tag / label across the photo edge too (owner 3 Dec 2026: accepted), add an accepted.json entry { "page", "pattern": "^LOOK \\\\d+px (overlap|box-edge) .*<tag text>", "tagAcross": true, "ownerDecision": "owner 3 Dec 2026: a tag across a photo edge like the design is accepted", "reason": "<what you looked at>", "name": "<short name>", "commentId": "<the id of his board comment OK ACCEPT <short name>>" } (the gate measures the design itself; text on text stays a fault); otherwise move it off the photo edge'],
  [/^LOOK \d+px box-edge .*\(side room\)/, 'a text 15-16px from its card side on a PHONE: owner 3 Dec 2026 accepts the 16px side room when the design\'s text width is kept: accepted.json entry { "page", "pattern": "^LOOK (360|375|390)px box-edge", "sideRoom": true, "ownerDecision": "owner 3 Dec 2026: keep the design text width, 16px side room on phones accepted", "reason": "<what you looked at>", "name": "<short name>", "commentId": "<the id of his board comment OK ACCEPT <short name>>" }; less than 15px: make the text narrower / the card wider'],
  [/^CORNER/, `a part (a card's top bar) sticks out past the card's round corners: draw the bar as a native SHAPE block with the card's corner radius on the corners it shares with the card (or leave it out where the design shows none); inside an APPROVED coded card (his approved design or "OK CODE <name>") clip it in the approved part's own code (overflow hidden on the rounded box)`],
  [/^PLACE IN CARD/, 'a text / button sits off inside its card: move its block in the grid (columns / rows) and its in-cell alignment (left / center / right, top / center / bottom) like the design; a button\'s own width (Fit, not Fill) moves its edge; quick.mjs job, check with section-compare.mjs'],
  [/^CARD GAPS/, 'the same gap differs card to card: give every repeated card the SAME rows for each part (fix one card, copy its rows to the others; a longer text needs the same number of rows or its own row height), quick.mjs job; check with design-match.mjs'],
  [/^LINK COLOUR/, 'the link\'s colour as the design (e.g. 84% white): a native text colour span on the link (squarespace/recipes/text-colours.mjs), or the section theme\'s link colour (Site Styles; check every page that uses the theme)'],
  [/^UNDERLINE COLOUR/, `the underline's colour / strength as the design (e.g. a faint 40% line): the native underline of the text (map row text.highlight, proven: shape underline, its colour and thickness in value.textAttributes) or the ONE site-wide text links part (all text links of the site; check every page first); never an inline text-decoration (the save refuses it) and never a heavier line than the design`],
  // 1 Dec 2026, the second review (Wellness Regenerative Medicine)
  [/^LINE BREAK/, 'a heading that breaks at other words than the design: give its text block the design\'s width (grid columns; the design\'s max-width), or put the design\'s line break in the native text (shift+enter = <br>) only when the width cannot match'],
  [/^CARD PADDING/, 'the text inside a card sits too near / too far from the card\'s top or bottom: move the text blocks inside the card (rows, in-cell top / center / bottom) or make the card (shape / image block) taller / shorter by a quick.mjs job; repeated cards get the SAME rows each (one card fixed, the same rows copied to the others)'],
  [/^TEXT SHADOW/, 'the design\x27s text shadow on a photo: the photo\x27s own shade (the page photo-treatment / gradient CSS part) keeps the text readable; NEVER text-shadow inline on a native text (owner rule 3 Dec 2026: hidden code); a shadow the shade cannot replace: ASK the owner'],
  [/^UNDERLINE/, `a link underlined where the design has none (or the other way): the ONE site-wide text links part (check every page with text links first; a site whose links already look another way: ASK the owner), or the native underline (map row text.highlight) where the design has one; never an inline text-decoration on the <a> (the save refuses it)`],
  [/^HAIRLINE MISSING/, 'the design\'s thin line along the section top / bottom: a native LINE block in the section\'s first / last row, full width, its opacity = the design\'s alpha (feedback-section-workflow-97.md: lines are native), or the section\'s divider setting'],
  [/^FOCAL POINT/, 'the photo shows another part than the design: the image block\'s native focal point (page data imageFluid focal point / the section background\'s focal point) set to the design\'s object-position, desktop AND phone (squarespace/quick.mjs faces ... --write sets focal points natively); check the phone picture'],
  [/^SPACE GAP/, 'texts further apart than the design: move the lower BLOCK by grid rows (a quick.mjs job: rows first, then places); two texts inside ONE block: split them into two blocks placed by rows. Never an inline margin (owner rule 3 Dec 2026; the old inline-margin recipe is archived)'],
  [/^SPACE /, 'spacing against the design (section height: max 24px / 10% off; space above / under the content and gaps: 8px, 10% over 120px): section height and rows: squarespace/empty-rows.mjs <dump dir> lists the empty rows, squeeze-rows.mjs writes the change for quick.mjs; a gap between blocks: move the lower block by a quick.mjs job (rows first, then places); phone layout from desktop: recipes/phone-stack.mjs, recipes/phone-compact.mjs; the section next to the design: section-compare.mjs; check again: design-match.mjs'],
  [/^LOOK .* face-cut/, 'faces: node squarespace/quick.mjs <site> faces <page> --write (native focal points)'],
  [/^LOOK .* card-overflow/, `a card drawn by a code block is too small for its text: rebuild it as a native SHAPE card with native text blocks (more rows where the text needs them); an APPROVED coded card (his approved design or "OK CODE <name>"): more rows for the block, or smaller type / padding in a @media rule inside the approved part's own code`],
  [/^LOOK .* box-edge/, 'text on a card edge: measure with squarespace/box-check.mjs, then move/resize by a quick.mjs job (text >= 20px from the edge, phone 16px); recipes/tidy-cards.mjs for the usual card leftovers'],
  [/^LOOK .* (broken-word|big-text)/, `a word breaks / text too big on phones: a wider block on the phone layout, or the next smaller NATIVE style (recipes/native-text.mjs); a phone copy only as the very last choice, with its why (job reasons.phoneCopies, D6); heading line height: squarespace/set-heading-lineheight.mjs`],
  [/^LOOK .* (block-gap|section-edge)/, 'one empty grid row between blocks and at section edges: a quick.mjs job (rows first, then places)'],
  [/^LOOK .* style-mismatch/, 'links/buttons of one kind must look the same: Fill off on text links (CLAUDE.md known traps)'],
  [/^LOOK /, 'see the block: node squarespace/quick.mjs <site> inspect <page> <block id>; fix by a quick.mjs job'],
  [/^PARTS TEXT COLOUR/, 'text colours from the design: squarespace/recipes/text-colours.mjs'],
  [/^PARTS TEXT STYLE (capitals|lower|spacing)/, 'small labels (capitals, size, letter spacing) are ONE site style: squarespace/meta-labels-style.mjs (Site Styles; LIVE site: owner\'s word, backup first with site-backup.mjs); a single text or a LIVE site waiting for the owner: squarespace/recipes/caps-from-design.mjs (capitals in the page own blocks)'],
  // 3 Dec 2026 (owner rule NO HIDDEN CODE): the default fix is the NEAREST NATIVE text style (recipes/native-text.mjs);
  // the old inline size of recipes/text-style.mjs is hidden code (CODE RULE inline text style). Never a code block for a text
  [/^PARTS TEXT STYLE (tight|loose)/, 'line height: the native style\x27s own line height (never inline, owner rule 3 Dec 2026); a site-wide change only with squarespace/set-heading-lineheight.mjs after checking every page AND the owner\x27s word on a live site. Never a code block for a text'],
  [/^PARTS TEXT STYLE (big|small|font|italic)/, 'text size / font: the NEAREST native text style (Heading 1-4 / Paragraph 1-3 / Monospace: node squarespace/recipes/native-text.mjs <site> <page> --client <id>; owner rule 3 Dec 2026: NO inline size / line height / spacing / margins on a text, the editor ignores them). A difference up to 2px is accepted; a bigger one: the block width / line break, or ASK the owner (site-wide sizes: site-styles-data.mjs, only on his word); italic = <em>, bold = <strong>'],
  // 2 Dec 2026 (owner: lines = native line blocks, no code blocks): the old hint sent builders to a code block rule
  [/^PARTS SHORT LINES/, 'the short coloured line under a heading: a thin NATIVE SHAPE block (e.g. 84x2) filled with the design colour, or a native line block (it takes the section theme line colour: give that section its own colour theme); never a code block (archive/owner-rules/feedback-no-hidden-code.md)'],
  [/^PARTS BUTTON ARROWS/, `the design's button arrows: the ONE site-wide button style carries the arrow (owner, Wellness About 2 Dec 2026: "add the arrow to the ONE site-wide button style"), at the site end step; never coded buttons`],
  [/^PARTS .*ICON/i, `the design's own icons: a plain icon = a native image block (LOOK-KIT row 53); an icon in a circle / badge or one that changes colour on hover = a code block of his approved design or with "OK CODE <name>" (row 36); the design's icons into those blocks: squarespace/recipes/icons-from-design.mjs`],
  [/^PARTS /, 'a design part is missing or different: squarespace/section-finish.mjs plan <client> <page> <n> for that section'],
  [/^LINK to another site/, 'set the link / button to open in a NEW tab (archive/owner-rules/feedback-link-tabs.md): a quick.mjs job (button: newWindow true; text link: target="_blank")'],
  [/^LINK broken/, 'a link to a page that does not exist: squarespace/recipes/fix-links.mjs <doc> new-<page> <job> --to-new <slugs> (hidden preview pages: /<slug> -> /new-<slug>), fix-copy-links.mjs for other copy names'],
  [/^DEAD BUTTON/, 'give the button / link its address (the design\'s target; never "#"): a quick.mjs job (button: clickthroughUrl; text link: the <a href> in the text html)'],
  [/^LINK lands nowhere/, 'the target page needs that place: give the target SECTION its native anchor (map row section.anchor-link, page data section.customId), or point the link at a place that exists'],
  [/^LINK not clickable/, `something lies on the link: bring the link's block forward (the native layer order, map row block.layers.order, proven: layout zIndex) or move the other block off it, quick.mjs job`],
  [/^HOVER/, `squarespace/hover-check.mjs <site> <page> <block ids>; then accept this item in pages/finish/accepted.json with the result and "name": "<short name>", "commentId": "<the id of his board comment OK ACCEPT <short name>>" (W2 F: without it the entry is NOT COUNTED)`],
  [/^STEP /, 'a check did not run: read its error, run that tool alone, fix the cause, then run finish-page again'],
];
export const fixHint = (item) => (FIXES.find(([re]) => re.test(item)) ?? [])[1] ?? '';

// W3 A (work order 3, 3 Dec 2026): NO HINT MAY ADVISE WHAT THE SAVE STEP REFUSES. On 3 Dec the hints still sent
// builders to an inline text-decoration (UNDERLINE / UNDERLINE COLOUR), a coded <details>, an id in a code block,
// pointer-events in an overlay code block, svg sizes in icon code blocks ... and the save (code-rules.mjs) refused each.
// REFUSED_WAYS = the ways the save refuses, each with the words a hint would use to advise it (`words`) and the words
// that make the same sentence forbid it or limit it to the owner's approval / a reason (`ok`).
// test/hint-advice.test.js proves every way IS refused by code-rules.mjs and that no FIXES hint advises one.
export const REFUSED_WAYS = [
  { way: 'an inline style on a text', words: /\binline\b|\bstyle\s*=|in the native text html/i, ok: /\b(never|no|not|refuses?|archived)\b/i },
  { way: 'a code block not approved by the owner', words: /\bcode[- ]block\b|\bcode stays\b|\bcoded\b|\bin (its|their) own code\b|<svg\b|<style\b/i, ok: /\b(never|no|not|remove|refuses?|approved|instead|rebuild|out)\b|OK (CODE|SCRIPT)|owner named/i },
  { way: 'a hand-built accordion', words: /<details>|<summary>|aria-expanded|hand-built accordion/i, ok: /\b(never|no|not|refuses?)\b/i },
  { way: 'a script', words: /<script\b|(?<![\/\w-])scripts?(?![\/.\w-])/i, ok: /\b(never|no|not|out|remove|refuses?|approved)\b|OK SCRIPT/i },
  { way: 'Scale / Skew', words: /\bscale\b(?! text)|\bskew\b/i, ok: /\b(never|no|not|refuses?)\b/i },
  { way: 'an Offset without its why', words: /\boffset\b/i, ok: /\b(why|reason|never|no|not)\b/i },
  { way: 'page CSS on a button / link or on a size / spacing', words: /page (Custom )?CSS\b[^;.]*\b(button|link|font|size|margin|padding|width|height)\b/i, ok: /\b(never|no|not|refuses?|instead)\b/i },
  { way: 'a see-through background with padding', words: /see-through|transparent background/i, ok: /\b(never|no|not|refuses?)\b/i },
  { way: 'a phone copy without its why', words: /phone(-only)? (copy|copies|twin)/i, ok: /\b(why|reason|never|no|not)\b|very last/i },
  { way: 'an approval entry without his "OK" comment', words: /accepted\.json|allowed-code\.json|allowed-scripts\.json/i, ok: /commentId|"OK (CODE|SCRIPT|ACCEPT|CSS)/ },
];
// W3 B (work order 3, 3 Dec 2026): THE REPORT GROUPS ITEMS BY CAUSE. zz-phase8-hard had 92 open items; the same
// "+18px from a card title to its text" stood there 6 times (3 cards x 2 widths), each as its own fault. One cause =
// the same kind with the same reason (its text with the widths, the section, the quoted words, the block ids and the
// sizes left out; a difference "(+18px" kept, in 4px steps). The open items and their count do not change.
const KIND_RX = /^([A-Z][A-Z'-]*(?: [A-Z][A-Z'-]*)*)/;
/** The cause key of one item: { kind, key, delta } (pure). */
export function causeOf(item) {
  const t = String(item ?? '');
  const kind = (KIND_RX.exec(t) ?? [])[1] ?? t.slice(0, 20);
  const d = /\(([+-]\d+(?:\.\d+)?)px/.exec(t); const delta = d ? Number(d[1]) : null;
  const colours = [];
  const rest = t.slice(kind.length)
    .replace(/(?:rgba?|hsla?)\([^)]*\)|#[0-9a-f]{6}\b/gi, (c) => { colours.push(c.replace(/\s+/g, '')); return `@${colours.length - 1}@`; })
    .replace(/\[at \d+px\]/g, '').replace(/\[[^\]]*\]/g, '').replace(/^\s*\d{3,4}px\b/, '')
    .replace(/\bs\d+ "[^"]*":/, '').replace(/\(design y=\d+\)/g, '').replace(/"{2,}/g, '"').replace(/"[^"]*"/g, '"…"')
    .replace(/[+-]?\d+(?:\.\d+)?/g, '#').replace(/@(#)@/g, '@c@').replace(/\s+/g, ' ').trim();
  const key = `${kind}|${rest}|${colours.join(',')}|${delta == null ? '' : (delta > 0 ? '+' : '-') + Math.round(Math.abs(delta) / 4) * 4}`;
  return { kind, key, delta, what: rest.replace(/@c@/g, 'colour').slice(0, 90) };
}
/** The open items grouped by cause, largest first: [{ kind, count, widths, deltas, items }] (pure). Every item is in
 * exactly one group, so the open count stays the same. */
export function causeGroups(open) {
  const groups = new Map();
  for (const item of open ?? []) {
    const c = causeOf(item);
    const g = groups.get(c.key) ?? { kind: c.kind, what: c.what, count: 0, widths: [], deltas: [], items: [] };
    g.count++; g.items.push(item);
    const w = /^[A-Z][A-Z' -]*?\s(\d{3,4})px\b/.exec(item)?.[1] ?? /\[at (\d+)px\]/.exec(item)?.[1];
    if (w && !g.widths.includes(Number(w))) g.widths.push(Number(w));
    if (c.delta != null && !g.deltas.includes(c.delta)) g.deltas.push(c.delta);
    groups.set(c.key, g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}
/** The report lines of the groups: one heading line per cause, its items under it. */
export function causeLines(groups) {
  const out = [];
  groups.forEach((g, i) => {
    const w = g.widths.length ? ` at ${g.widths.sort((a, b) => b - a).map((x) => `${x}px`).join(', ')}` : '';
    const d = g.deltas.length ? `, differences ${g.deltas.map((x) => `${x > 0 ? '+' : ''}${x}px`).join(' / ')}` : '';
    out.push(`- CAUSE ${i + 1}: ${g.kind} ${g.what} - x${g.count}${w}${d}`, ...g.items.map((t) => `  - ${t}`));
  });
  return out;
}

/** The refused ways a hint ADVISES: [{ way, sentence }] (empty = right advice). The fault's own description (the text
 * before the first ": ") is not advice. Pure. */
export function wrongAdvice(hint) {
  // a { ... } example stays one piece; clauses end at ; . - , ( ) so a "never" in one clause cannot cover the next
  const rest = String(hint ?? '').replace(/^.*?:\s/, '').replace(/\(\{/g, ' {').replace(/\}\)/g, '} ').replace(/\{[^{}]*\}/g, (j) => j.replace(/[,;()]/g, ' '));
  const out = [];
  for (const clause of rest.split(/;\s|\.\s|\s-\s|,\s|\(|\)/)) for (const w of REFUSED_WAYS) if (w.words.test(clause) && !w.ok.test(clause)) out.push({ way: w.way, clause: clause.trim().slice(0, 160) });
  return out;
}

/** --pages "slug:Name,..." (deliver-site format) -> design page names (new-home -> home, "" or / -> home). */
export const pageNamesOf = (pages) => (pages ?? []).map((p) => String(p).split(':')[0].replace(/^\//, '').replace(/^new-/, '') || 'home');
/** The pages of a delivery that are NOT finished (empty = the delivery may go). */
export function notFinished(clientId, pages, { data = DATA } = {}) {
  return pageNamesOf(pages).filter((p) => !finishPassed(clientId, p, { data }));
}

/**
 * Why a crashed tool failed, in one line (1 Dec 2026, Bloom chat: "parts-check gave no result: Node.js v24.21.0" told
 * nothing): the FIRST "...Error: ..." / "STOPPED: ..." line of its output, else its last line that is not Node's
 * version line.
 */
export function whyFailed({ err = '', out = '' } = {}) {
  const lines = `${err}\n${out}`.split('\n').map((l) => l.trim()).filter(Boolean);
  const first = lines.find((l) => /^(\w*Error|STOPPED)\b[^:]*:/.test(l));
  if (first) return first;
  return lines.filter((l) => !/^Node\.js v\d/.test(l) && !/^at /.test(l) && !/^\^+$/.test(l)).pop() ?? '(no output)';
}

const run = (file, args, timeout = 1800000) => new Promise((res) => {
  execFile(process.execPath, [path.join(ROOT, file), ...args], { cwd: ROOT, timeout, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, MSYS_NO_PATHCONV: '1', ...SITE_ENV } },
    (err, stdout, stderr) => res({ ok: !err, code: err?.code ?? 0, out: String(stdout ?? ''), err: String(stderr ?? '') }));
});

/**
 * Runs IN the page: every visible link outside the header whose centre is covered by something that is not the
 * link -> [{ text, by }]. Links off-screen sideways (other slides) and inside closed accordions are skipped.
 */
export function clickTest() {
  const out = [];
  for (const a of document.querySelectorAll('a[href]')) {
    if (a.closest('header')) continue;
    const cs = getComputedStyle(a); if (cs.visibility === 'hidden' || cs.display === 'none' || cs.pointerEvents === 'none') continue;
    a.scrollIntoView({ block: 'center', inline: 'nearest' });
    const r = a.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.right < 0 || r.left > innerWidth) continue;
    const x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)); const y = r.top + r.height / 2;
    if (y < 0 || y > innerHeight) continue;
    const el = document.elementFromPoint(x, y);
    if (!el || el === a || a.contains(el) || el.contains(a) && el.closest('a') === a.closest('a')) continue;
    if (el.closest('a') === a) continue;
    // a sticky header or a cookie / chat widget over the link at this scroll place is not a page fault
    if (el.closest('header, [class*="cookie"], [id*="chat"], [class*="chat"], [class*="announcement"]')) continue;
    out.push({ text: (a.textContent || a.getAttribute('aria-label') || a.href).replace(/\s+/g, ' ').trim(), by: `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}` });
  }
  window.scrollTo(0, 0);
  return out;
}

/** Is this the visitor PASSWORD screen and not the page? (a password box and no page section) */
export const isLockScreen = (passwordBoxes, sections) => passwordBoxes > 0 && sections === 0;
export const LOCKED = 'the built page shows the PASSWORD SCREEN, not the page: the visitor password did not open it (set SITE_PASSWORD; delivered sites use 123)';
/**
 * A password-protected site (every delivered preview has the visitor password 123; Bloom Home, 1 Dec 2026: the check
 * measured the lock screen and listed 115 false items). After a goto in a fresh context: types the visitor password
 * (SITE_PASSWORD, default 123) when the lock screen shows, loads the address again and makes sure the page is there.
 * Returns 'open' (no lock) or 'unlocked'; throws LOCKED when the password does not open the site.
 */
export async function unlock(p, url, password = process.env.SITE_PASSWORD || '123') {
  const state = async () => isLockScreen(await p.locator('input[type=password]').count(), await p.locator('section[data-section-id]').count());
  // 2 Dec 2026 (TEST SITE Quillmoor on the practice site): a PRIVATE site (a trial site; a visitor password needs a paid
  // upgrade) shows "Private Site - This site is currently private" after the lock box; it was measured as the page
  // (parts 50 items, header and footer "missing"). 'private' = the caller reads the page SIGNED IN (signedInView).
  // TEST ONLY: FINISH_TEST_SIGNED_IN=1 takes the private-site path on any site (to prove the signed-in read live)
  if (process.env.FINISH_TEST_SIGNED_IN === '1') return 'private';
  const isPrivate = async () => { let text = ''; try { text = await p.evaluate(() => document.body?.innerText ?? ''); } catch { /* a page without text */ } return isPrivateScreen(text, await p.locator('section[data-section-id]').count()); };
  if (await isPrivate()) return 'private';
  if (!(await state())) return 'open';
  const box = p.locator('input[type=password]').first();
  await box.fill(password); await box.press('Enter');
  for (let i = 0; i < 20 && (await state().catch(() => true)); i++) await p.waitForTimeout(500);
  await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
  if (await isPrivate()) return 'private';
  if (await state()) throw new Error(LOCKED);
  return 'unlocked';
}

/** Is this Squarespace's PRIVATE SITE screen (no page section, "This site is currently private")? */
export const PRIVATE_SCREEN = /this site is currently private|^\s*private site\s*$/im;
export const isPrivateScreen = (text, sections) => sections === 0 && PRIVATE_SCREEN.test(String(text ?? ''));
/** The words every report shows when a page was read signed in because the site is private (owner OK, 2 Dec 2026). */
export const PRIVATE_NOTE = '(read signed in: private site)';

/**
 * THE PAGE READ SIGNED IN (a private site only): the shared, signed-in browser, a tab on the site's robots.txt (same
 * origin) holding the page in an iframe of the real width - the way design-match.mjs and quick.mjs read every page (a
 * signed-in top-level visit is sent to the editor). The page's own header and footer are inside the frame.
 * Returns { view, frame, setWidth(w), close() }; close() closes the tab (and the connection when it made it).
 */
export async function signedInView(url, { width = 1440, browser = null } = {}) {
  const u = new URL(url);
  let own = null;
  if (!browser) {
    const require = createRequire(path.join(ROOT, 'package.json'));
    const { chromium } = require('playwright-core');
    for (let i = 0; i < 3 && !own; i++) own = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', { timeout: 120000 }).catch((e) => { if (i === 2) throw e; return null; });
  }
  const view = await (browser ?? own).contexts()[0].newPage();
  const close = async () => { await view.close().catch(() => {}); await own?.close().catch(() => {}); };
  const hOf = (w) => (w < 600 ? 844 : 900);
  try {
    await view.setViewportSize({ width, height: hOf(width) });
    await view.goto(`${u.origin}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await view.evaluate(({ src, w, h }) => {
      document.documentElement.innerHTML = '<head><style>html,body{margin:0;padding:0;overflow:hidden}</style></head><body></body>';
      const f = document.createElement('iframe'); f.id = 'v'; f.src = src; f.style.cssText = `border:0;display:block;width:${w}px;height:${h}px`; document.body.appendChild(f);
    }, { src: `${u.origin}${u.pathname}?nocache=${Date.now()}`, w: width, h: hOf(width) });
    let frame = null;
    for (let i = 0; i < 240 && !frame; i++) { await view.waitForTimeout(500); frame = view.frames().find((f) => f !== view.mainFrame() && f.url().startsWith(u.origin) && !f.url().endsWith('robots.txt')); }
    if (!frame) throw new Error('the page did not load in the signed-in view');
    await frame.waitForLoadState('load', { timeout: 120000 }).catch(() => {});
    await frame.waitForSelector('section[data-section-id]', { timeout: 60000 }).catch(() => {});
    if (!(await frame.evaluate(() => document.querySelectorAll('section[data-section-id]').length))) throw new Error('the signed-in view shows no page sections (not signed in, or a wrong address)');
    const setWidth = async (w) => {
      await view.setViewportSize({ width: w, height: hOf(w) });
      await view.evaluate(({ w, h }) => { const f = document.getElementById('v'); f.style.width = `${w}px`; f.style.height = `${h}px`; }, { w, h: hOf(w) });
      await view.waitForTimeout(900);
    };
    return { view, frame, setWidth, close };
  } catch (e) { await close(); throw e; }
}

/**
 * A WHOLE-PAGE picture of a page inside the signed-in view (a frame cannot take a full-page screenshot): screen by
 * screen, the header hidden after the first screen, put together on one canvas (as quick.mjs shoot). -> jpeg Buffer.
 */
export async function stitchFrame(view, frame, { quality = 70 } = {}) {
  const vp = view.viewportSize();
  const H = Math.min(40000, await frame.evaluate(() => document.documentElement.scrollHeight));
  const shots = []; let y = 0;
  for (let i = 0; i < 120; i++) {
    await frame.evaluate((yy) => scrollTo({ top: yy, behavior: 'instant' }), y); await view.waitForTimeout(350);
    const top = await frame.evaluate(() => scrollY);
    if (shots.length === 1) await frame.evaluate(() => { const h = document.querySelector('header'); if (h) h.style.visibility = 'hidden'; });
    shots.push({ top, buf: await view.screenshot({ type: 'jpeg', quality: 80, clip: { x: 0, y: 0, width: vp.width, height: vp.height } }) });
    if (top + vp.height >= H || (shots.length > 1 && top === shots[shots.length - 2].top)) break;
    y = top + vp.height;
  }
  await frame.evaluate(() => { const h = document.querySelector('header'); if (h) h.style.visibility = ''; scrollTo({ top: 0, behavior: 'instant' }); });
  const total = Math.round(Math.min(H, shots[shots.length - 1].top + vp.height));
  const canvas = await view.context().newPage();
  try {
    await canvas.setViewportSize({ width: vp.width, height: 800 });
    const imgs = shots.map((s) => `<img src="data:image/jpeg;base64,${s.buf.toString('base64')}" style="position:absolute;left:0;top:${Math.round(s.top)}px;width:${vp.width}px">`).join('');
    await canvas.setContent(`<body style="margin:0"><div style="position:relative;width:${vp.width}px;height:${total}px;overflow:hidden">${imgs}</div></body>`, { waitUntil: 'load' });
    return await canvas.screenshot({ type: 'jpeg', quality, fullPage: true });
  } finally { await canvas.close().catch(() => {}); }
}

/** Runs IN the page: true when every shown picture (img with a size) has loaded (not a 1 px placeholder). */
export function settleImages() {
  return [...document.images].filter((i) => i.offsetWidth > 20 && i.offsetHeight > 20 && getComputedStyle(i).visibility !== 'hidden')
    .every((i) => i.complete && i.naturalWidth > 1 && !/^data:/.test(i.currentSrc || i.src || ''));
}

/**
 * THE WAIT BEFORE ANY PICTURE OR PICTURE COUNT (Lumo's Home 1440 and Bloom Home 390, 1 Dec 2026: lazy photos and
 * section backgrounds were pictured / counted before they loaded): scrolls the whole page screen by screen (300 ms
 * each, like quick.mjs's pictures), waits until every shown picture has loaded, brings each picture that has not
 * into view once more, then goes back to the top. Returns true when all loaded (false: some never did = a real
 * broken picture, which the parts check reports). Used by readBuilt below AND by parts-check.mjs.
 */
export async function settlePage(p, { maxMs = 20000 } = {}) {
  const vh = p.viewportSize?.()?.height ?? 900;
  for (let y = 0, h = 1; y < h + vh && y < 80000; y += Math.round(vh * 0.8)) {
    h = await p.evaluate((v) => { window.scrollTo(0, v); return document.documentElement.scrollHeight; }, y);
    await p.waitForTimeout(300);
  }
  const loaded = () => p.waitForFunction(settleImages, null, { timeout: maxMs / 2, polling: 500 }).then(() => true).catch(() => false);
  let ok = await loaded();
  if (!ok) {
    await p.evaluate(async () => {
      for (const i of document.images) {
        if (i.offsetWidth > 20 && i.offsetHeight > 20 && !(i.complete && i.naturalWidth > 1)) { i.scrollIntoView({ block: 'center' }); await new Promise((r) => setTimeout(r, 400)); }
      }
    }).catch(() => {});
    ok = await loaded();
  }
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(1000);
  return ok;
}

/** Reads the built page in the shared browser: header/footer texts, links (with status), pictures at the widths. */
async function readBuilt(url, designFile, picDir, { version = null } = {}) {
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright-core');
  // 1 Dec 2026: the shared browser with 30+ tabs (several builders) answers slowly: Playwright's 30 s connect default made
  // the site + links steps "DID NOT RUN" three times in a row; 120 s like the other tools, and tried 3 times
  let browser = null;
  for (let i = 0; i < 3 && !browser; i++) browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', { timeout: 120000 }).catch((e) => { if (i === 2) throw e; return null; });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const out = { pictures: [] };
  // 1 Dec 2026 (Lumo's Home at 1440: 9 photos EMPTY in the whole-page picture, shown at 390 and in quick.mjs):
  // 100 ms per 700 px was too fast for Squarespace's lazy loader on wide screens. Now slower steps, then a wait
  // until every shown picture has really loaded (settleImages, max 20 s).
  const settle = (p) => settlePage(p);
  let sv = null; // the signed-in view (a PRIVATE site only)
  try {
    let p = await ctx.newPage();
    // 1 Dec 2026 (Wellness Regen + Locations: the 'load' event never came within 120 s on a busy PC, so site + links
    // never ran): open on 'domcontentloaded'; settle() then waits for every shown picture (max 20 s).
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
    out.lock = await unlock(p, url); // the context keeps the visitor cookie: the pictures below open the page too
    // 2 Dec 2026: a PRIVATE site shows a visitor only its "Private Site" screen: the header, footer, links and
    // pictures are read SIGNED IN, in the page's own frame (header and footer included), and the report says so
    let T = p; let resize = (w) => p.setViewportSize({ width: w, height: 900 });
    if (out.lock === 'private') {
      await p.close(); p = null;
      sv = await signedInView(url, { width: 1440, browser });
      T = sv.frame; resize = sv.setWidth; out.readSignedIn = true;
    }
    await settle(T);
    Object.assign(out, await T.evaluate(({ roots, marker }) => {
      const h = document.querySelector('header'); const f = document.querySelector('footer, #footer-sections');
      // the NATIVE COMPONENTS on the page (form, accordion, list, gallery): their texts, block ids and whether the
      // site-wide component part styles them (its marker counter-reset) - for nativeComponentSplit
      const native = [];
      for (const [kind, sels] of Object.entries(roots)) {
        for (const el of document.querySelectorAll(sels.join(', '))) {
          if (native.some((n) => n.el === el || n.el.contains(el))) continue;
          const texts = [...new Set([...el.querySelectorAll('*')].flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.replace(/\s+/g, ' ').trim())).filter((t) => t.length >= 2))];
          const blockEl = el.closest('[id^="block-"]') ?? el.querySelector('[id^="block-"]') ?? el;
          native.push({ el, kind, styled: getComputedStyle(el).counterReset.includes(`${marker}${kind}`), id: String(blockEl.id || '').replace(/^block-/, ''), texts: texts.slice(0, 200) });
        }
      }
      // a text that ALSO stands outside the components (a "Phone" label in a contact card) never counts as theirs
      if (native.length) {
        const outside = new Set();
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) { const t = n.textContent.replace(/\s+/g, ' ').trim(); if (t.length >= 2 && !native.some((x) => x.el.contains(n))) outside.add(t); }
        for (const x of native) x.texts = x.texts.filter((t) => !outside.has(t));
      }
      return {
        native: native.map(({ el, ...n }) => n),
        headerText: h?.textContent ?? '', footerText: f?.textContent ?? '',
        headerLinks: [...(h?.querySelectorAll('nav a, .header-nav a') ?? [])].map((a) => a.textContent),
        links: [...document.querySelectorAll('a[href]')].filter((a) => !a.closest('header')).map((a) => ({ href: a.href, text: a.textContent.trim(), target: a.target })),
        // v9 DEAD BUTTON: a visible button / text link (not in the header or a form) whose address goes nowhere
        dead: [...document.querySelectorAll('a')].filter((a) => !a.closest('header, form') && a.offsetWidth > 0 && a.textContent.trim() && (/sqs-block-button-element|sqs-button-element/.test(String(a.className)) || a.closest('.sqs-html-content'))
          && /^(?:#?|javascript:.*)$/i.test(String(a.getAttribute('href') ?? '').trim())).map((a) => ({ text: a.textContent.trim().slice(0, 60), href: a.getAttribute('href') })),
      };
    }, { roots: Object.fromEntries(['form', 'accordion', 'list', 'gallery'].map((k) => [k, SQS[k].roots])), marker: MARKER }));
    // check v11: each section's pictures, labels and players (squarespace/video-spots.mjs); null = not read
    out.spotSections = await T.evaluate(spotBlocksInPage).catch(() => null);
    // status of the site's own links (each address once)
    const own = [...new Set(out.links.filter((l) => { try { return new URL(l.href).host === new URL(url).host; } catch { return false; } }).map((l) => l.href.split('#')[0]))];
    const status = {};
    const req = sv ? sv.view.request : p.request; // signed in on a private site (a visitor gets the lock page)
    const ids = {}; // v9 LINK lands nowhere: the places (id="...") of each linked page that a link names with #<place>
    for (const h of own.slice(0, 80)) { try { const r = await req.get(h, { timeout: 30000, maxRedirects: 5 }); status[h] = r.status(); if (out.links.some((l) => l.href.startsWith(`${h}#`) && l.href.length > h.length + 1)) ids[h] = [...(await r.text()).matchAll(/\bid=["']([^"']+)["']/g)].map((m) => m[1]); } catch { status[h] = 0; } }
    out.links = out.links.map((l) => { const [base, hash] = l.href.split('#'); return { ...l, status: status[base] ?? 200, ...(hash && ids[base] ? { anchorOk: ids[base].includes(decodeURIComponent(hash)) } : {}) }; });
    // CLICK TEST as a visitor (1440 and 390): the element at each visible link's centre must be the link itself
    // (or inside it). A code-block overlay or a shape on a higher layer makes a link dead.
    out.blocked = [];
    for (const w of [1440, 390]) {
      await resize(w); await T.waitForTimeout(700);
      const b = await T.evaluate(clickTest);
      out.blocked.push(...b.map((x) => ({ ...x, width: w })));
    }
    // 1 Dec 2026 (Bloom, every page: at 1024px the header menu wrapped onto 2 lines; no check saw it, only the
    // whole-page picture): the header menu must stay on ONE line at every desktop / tablet width
    out.navRows = [];
    for (const w of widthsFor(version, [1920, 1440, 1280, 1024]).filter((x) => x >= 768)) {
      await resize(w); await T.waitForTimeout(500);
      const rows = await T.evaluate(navRows);
      if (rows > 1) out.navRows.push({ width: w, rows });
    }
    await p?.close();
    if (picDir) {
      fs.mkdirSync(picDir, { recursive: true });
      for (const w of widthsFor(version, PICTURE_WIDTHS)) {
        const shot = async (u) => { const q = await ctx.newPage(); await q.setViewportSize({ width: w, height: 900 }); await q.goto(u, { waitUntil: 'load', timeout: 120000 }); await settle(q); const b = await q.screenshot({ fullPage: true, type: 'jpeg', quality: 70 }); await q.close(); return b.toString('base64'); };
        // the built side of a private site: the signed-in frame at that width, screen by screen
        const shotBuilt = async () => { if (!sv) return shot(url); await sv.setWidth(w); await settle(sv.frame); return (await stitchFrame(sv.view, sv.frame)).toString('base64'); };
        const [a, b] = [await shot(`file:///${designFile.replace(/\\/g, '/')}`), await shotBuilt()];
        const S = w > 600 ? 0.33 : 0.6; const c = await ctx.newPage();
        await c.setViewportSize({ width: Math.round(w * S * 2 + 30), height: 900 });
        await c.setContent(`<body style="margin:0;background:#333;display:flex;gap:10px;padding:5px;align-items:flex-start;font:12px sans-serif;color:#fff"><div><div>DESIGN ${w}</div><img style="width:${w * S}px" src="data:image/jpeg;base64,${a}"></div><div><div>BUILT ${w}</div><img style="width:${w * S}px" src="data:image/jpeg;base64,${b}"></div></body>`);
        await c.waitForTimeout(400);
        const f = path.join(picDir, `whole-${w}.jpg`); fs.writeFileSync(f, await c.screenshot({ fullPage: true, type: 'jpeg', quality: 75 })); await c.close();
        out.pictures.push(f);
      }
    }
  } finally { await sv?.close(); await ctx.close().catch(() => {}); }
  return out;
}

/** The "code" step: reads the page document's code strings (scripts/code-audit.mjs --json) -> CODE RULE items. */
/** The block list's record of the built page (W2; W4 writes it): data/clients/<id>/design/layout/<page>.built.json
 * { units: [{ name, copies: [[blockId ...] ...] }], reasons: { offsets: { blockId: why }, phoneCopies: { blockId: why } } }.
 * Missing = no units, no reasons (an Offset or a differing phone copy is then an item). */
export const builtRecord = (clientId, page) => readBuiltRecord(clientId, page, { data: DATA });

/** The approval list the gate uses for code / scripts: the SAME function as the save step (code-rules.mjs allowedScriptsOf:
 * allowed-scripts.json, allowed-code.json and the approved-design snapshot, each entry with its approval mark). W5G. */
export const gateAllowed = (clientId, { list = allowedScriptsOf } = {}) => list(clientId);
export async function codeStep(site, clientId, page, urlPath, dir, { runner = run } = {}) {
  const out = path.join(dir, `${page}-code.json`);
  try { fs.rmSync(out, { force: true }); } catch { /* none */ }
  const key = urlPath || 'home';
  const r = await runner('scripts/code-audit.mjs', [site, key, '--client', clientId, '--json', out]);
  if (!fs.existsSync(out)) throw new Error(`code-audit gave no result: ${whyFailed(r)}`);
  const codes = JSON.parse(fs.readFileSync(out, 'utf8'))[key];
  if (!Array.isArray(codes)) throw new Error('the page document could not be read');
  // THE SAME LIST AS THE SAVE STEP (owner W5G, 4 Dec 2026: "fix the gate in general so it counts parts approved with
  // the design, my rule D7"): allowed-scripts.json + allowed-code.json (his real "OK" comment, or listed before W2) AND
  // the approved-design snapshot (code parts and CSS parts of the design he approved). Before, the gate read only the
  // two files: an approved code part passed the save and was then an open CODE RULE / CODE TEXT item in the gate.
  // Each entry keeps its approval mark; code-rules.mjs entryOk decides (gate: comment, snapshot or legacy).
  let allowed = [];
  try { allowed = gateAllowed(clientId); } catch { /* none approved */ }
  // 3 Dec 2026 (owner: "is there any hidden css or script yet?"): the SITE Custom CSS rules that name this page's
  // sections / blocks are judged too (only gradients, photo shades / shadows and hover; copies of a part); a CSS that
  // could not be read is never a pass. PHASE 3 (3 Dec 2026): THE ONE hidden-styling check (code-rules.mjs
  // hiddenStyling), the same function the save step uses (assertPageSave / assertCssSave), plus code injection.
  const all = JSON.parse(fs.readFileSync(out, 'utf8'));
  // BLOCK COUNT (phase 1B, work order squarespace-map 3.4): Squarespace recommends at most 60 blocks per page; printed, a warning above
  const nBlocks = all.__ids?.[key]?.blocks?.length; if (nBlocks != null) console.log(`  ${blockCountNote(nBlocks, page)}`);
  // W2 (owner D6 / answer 16): the Offsets and phone copies need their "why" (the block list's record); unit copies are
  // compared with copy 1 (REPEAT DRIFT); the numbers (offsets, phone copies, Scale text) go to the report
  const { units, reasons } = builtRecord(clientId, page);
  const items = hiddenStyling({ doc: all.__docs?.[key] ?? null, codes, css: all.__css, cssRead: typeof all.__css === 'string', cssError: all.__cssError, ids: all.__ids?.[key] ?? {},
    inject: all.__inject ? { site: all.__inject.site, page: all.__inject.pages?.[key] } : undefined, injectRead: !!all.__inject, injectError: all.__injectError,
    page, allowed, reasons, units });
  items.stats = all.__stats?.[key] ? { ...all.__stats[key], sectionBackgrounds: sectionBackgrounds(all.__css, all.__ids?.[key] ?? {}) } : null; items.reasons = reasons;
  items.approvedCode = all.__docs?.[key] ? approvedCodeBlocks(all.__docs[key], { page, allowed }) : [];
  return items;
}

/**
 * W3 D (work order 3, 3 Dec 2026): an owner-approved code part (his approved design or "OK CODE", e.g. a gradient
 * heading, D3) is not a CODE TEXT fault when it keeps a real heading tag (h1-h4) inside; without one its item stays, and
 * says so. The CODE SHARE (25%) still counts it. approved = codeStep's approvedCode [{ id, heading }]. Pure.
 * -> { open, accepted }
 */
export function approvedCodeText(items, approved = []) {
  const open = []; const accepted = [];
  const find = (id) => approved.find((a) => a.id === id || a.id.endsWith(`_${id}`) || id.endsWith(`_${a.id}`) || a.id.endsWith(id));
  for (const t of items ?? []) {
    const id = /^CODE TEXT .*?\[([^\]\s]+)\]:/.exec(t)?.[1];
    const a = id ? find(id) : null;
    if (!a) { open.push(t); continue; }
    if (a.heading) accepted.push(`${t} -> an owner-approved code part with a real heading tag inside (W3 D): not a fault; it counts in the CODE SHARE`);
    else open.push(`${t}; it is an owner-approved code part: keep its words in a real heading tag (h1-h4) inside it (W3 D)`);
  }
  return { open, accepted };
}

/** The built page's address (pure; W5a, owner 3 Dec 2026: "the finish check must find a list page's address by itself"):
 *  --path wins; a design made from a BLOCK LIST (its meta "layout-list") is built at the list's own address = the page
 *  name (build-from-layout.mjs); any other design at new-<page> (the old base build). */
export const pageAddress = (page, design, pathArg = null) => pathArg ?? (/<meta name="layout-list" content="[^"]+"/.test(String(design ?? '')) ? page : `new-${page}`);

async function check(site, clientId, page, { pathArg, skip = [] } = {}) {
  assertNotOwnerManaged(clientId, page); // (owner-managed pages: never re-measured by the tool)
  // THE CHECK VERSION LOCK (phase 2, owner 3 Dec 2026): never judge a site with other checks than it started with
  const refused = versionRefusal(clientId);
  if (refused) throw new Error(refused);
  const designFile = pageDesignFile(path.join(DATA, 'clients', clientId, 'design'), page);
  if (!fs.existsSync(designFile)) throw new Error(`no design ${designFile}`);
  const design = fs.readFileSync(designFile, 'utf8');
  const urlPath = pageAddress(page, design, pathArg);
  const url = `${new URL(site).origin}/${urlPath}`;
  SITE_ENV = { SQSP_SITE_URL: new URL(site).origin };
  const dir = finishDir(clientId); fs.mkdirSync(dir, { recursive: true });
  const accFile = path.join(dir, 'accepted.json');
  // W2 F (owner D7): an accepted.json entry counts only with his board comment "OK ACCEPT <pattern words>" (commentId)
  // or when it was listed before W2; the others are named in the report and accept nothing
  const accApproved = fs.existsSync(accFile) ? approvedEntries(clientId, 'accepted.json') : { ok: [], refused: [] };
  const accepted = acceptedFor(accApproved.ok, page);
  const steps = []; const items = []; const say = (s) => console.log(`${new Date().toTimeString().slice(0, 8)} ${s}`);
  const notes = {}; // a step's note in the report, e.g. PRIVATE_NOTE (the page was read signed in)
  const step = async (name, fn) => {
    if (skip.includes(name)) { steps.push({ name, ran: false, why: 'skipped by --skip' }); items.push(`STEP ${name} was skipped: the page cannot pass without it`); return; }
    say(`${name} ...`);
    // a step that fails (a page load timeout under CPU load, a crashed tool) is tried ONCE more after 30 s
    // (1 Dec 2026, Bloom Home: "page.goto: Timeout 90000ms exceeded" left the look step unrun)
    let tryFn = fn;
    if (!process.env.FINISH_NO_RETRY) tryFn = async () => { try { return await fn(); } catch (e) { say(`${name}: failed (${e.message.slice(0, 120)}); trying again once in 30 s`); await new Promise((r) => setTimeout(r, 30000)); return fn(); } };
    try { const r = await tryFn(); steps.push({ name, ran: true, items: r.length, ...(notes[name] ? { note: notes[name] } : {}) }); items.push(...r); say(`${name}: ${r.length} item(s)${notes[name] ? ` ${notes[name]}` : ''}`); } catch (e) { steps.push({ name, ran: false, why: e.message }); items.push(`STEP ${name} DID NOT RUN (${e.message.slice(0, 120)}): a tool failure, never a pass`); say(`${name}: DID NOT RUN ${e.message}`); }
  };
  await step('look', async () => {
    const version = judgeVersion(clientId) ?? CHECK_VERSION; // v11 (owner 15 Dec 2026): 1440, 1000 (line breaks only), 390
    const r = await run('squarespace/quick.mjs', [site, 'check', urlPath || 'home', '--widths', widthsFor(version, LOOK_WIDTHS).join(','), '--shots', '--client', clientId]); // --client: the build record's cards (owner W5H)
    const d = quickDir(r.out); if (!d) throw new Error(`quick.mjs check gave no report: ${whyFailed(r)}`);
    return v11LookFilter(lookItems(JSON.parse(fs.readFileSync(path.join(d, 'faults.json'), 'utf8'))), { version });
  });
  let match = { accepted: [], sections: null };
  await step('match', async () => {
    const r = await run('squarespace/design-match.mjs', [site, clientId, page, '--path', urlPath, '--widths', '1440,390']);
    if (!/^items: \d+/m.test(r.out)) throw new Error(`design-match gave no result: ${whyFailed(r)}`);
    match = matchItems(r.out);
    return match.items;
  });
  await step('parts', async () => {
    const r = await run('squarespace/parts-check.mjs', ['check', clientId, page, url]);
    if (r.out.includes(PRIVATE_NOTE)) notes.parts = PRIVATE_NOTE;
    if (/PARTS CHECK PASSED/.test(r.out)) return [];
    const dnr = /PARTS CHECK DID NOT RUN: (.+)/.exec(r.out); if (dnr) throw new Error(dnr[1]);
    if (!/PARTS CHECK FAILED/.test(r.out)) throw new Error(`parts-check gave no result: ${whyFailed(r)}`);
    return partsItems(r.out);
  });
  // THE CODE RULE (owner, 2 Dec 2026: "custom CSS to change colour and sizing ... use the accordion section and modify
  // that"): <style> in code blocks that reaches native blocks, scripts, hand-built accordions, too much code style.
  // NOT_WAIVABLE (squarespace/code-rules.mjs); the page document is read signed in (private sites too).
  let codeStats = null; let codeReasons = {}; let codeApproved = [];
  await step('code', async () => { const r = await codeStep(site, clientId, page, urlPath, dir); codeStats = r.stats; codeReasons = r.reasons ?? {}; codeApproved = r.approvedCode ?? []; return r; });
  // WORK ORDER 6 (owner, 8 Dec 2026): the build record's METHOD STAMP and site kit, and the LIVE CHECK of the saved page
  // against its list (stacked / doubled blocks, partial overlaps, block counts, colours stored the wrong way)
  await step('record', async () => {
    const bf = path.join(DATA, 'clients', clientId, 'design', 'layout', `${String(page).replace(/^new-/, '')}.built.json`);
    let rec = null; try { rec = JSON.parse(fs.readFileSync(bf, 'utf8')); } catch { /* not a block list page */ }
    const items = buildRecordItems(rec);
    if (rec?.madeBy === 'build-from-layout') {
      const r = await run('squarespace/live-check.mjs', [clientId, String(page).replace(/^new-/, ''), '--url', urlPath || page]);
      if (!/LIVE CHECK (PASSED|FAILED)/.test(r.out)) throw new Error(`live-check gave no result: ${whyFailed(r)}`);
      items.push(...r.out.split(/\r?\n/).filter((l) => /^LIVE CHECK\b/.test(l) && !/^LIVE CHECK (PASSED|FAILED)/.test(l)));
    }
    return items;
  });
  let built = null;
  // the design picture WITH the client's photos (design-file.mjs; 1 Dec 2026, Bloom: empty frames in the design side)
  await step('site', async () => { built = await readBuilt(url, await designFileFor(clientId, page), path.join(dir, `${page}-pictures`), { version: judgeVersion(clientId) ?? CHECK_VERSION }); if (built.readSignedIn) { notes.site = PRIVATE_NOTE; notes.links = PRIVATE_NOTE; } return sitePartItems(design, built); });
  await step('links', async () => {
    if (!built) throw new Error('the page could not be read');
    if (!Array.isArray(built.blocked)) throw new Error('the click test did not run');
    return [...built.blocked.map((b) => `LINK not clickable (something on top) at ${b.width}px: "${b.text.slice(0, 40)}" is covered by ${b.by}`), ...linkItems(built.links, new URL(url).host, { version: judgeVersion(clientId) ?? CHECK_VERSION, dead: built.dead })];
  });
  await step('hover', async () => (designHasHover(design) ? [`HOVER the design has hover effects: check them on the built page (node squarespace/hover-check.mjs ${site} ${urlPath} <block ids>) and accept this item with the result`] : []));
  // ORIGINAL DESIGN vs BUILT (owner review 6 Dec 2026, every site): the side-by-side is ALWAYS the original approved
  // free design next to the built page at 1440 / 1024 / 390 (never the grid redraw), every button and text link
  // hovered, and the look rules (shadow levels, blur only on glows, light borders, pills, accordion style, the space
  // below the hero, short heading side lines): scripts/design-vs-built.mjs + squarespace/look-rules.mjs
  let originalPictures = [];
  await step('original', async () => {
    const version = judgeVersion(clientId) ?? CHECK_VERSION; // v11 (owner 15 Dec 2026): 1440, 1000 (line breaks only), 390
    const r = await run('scripts/design-vs-built.mjs', [site, clientId, page, '--path', urlPath || 'home', '--widths', widthsFor(version, [1440, 1024, 390]).join(',')]);
    if (!/^items: \d+/m.test(r.out)) throw new Error(`design-vs-built gave no result: ${whyFailed(r)}`);
    originalPictures = [...r.out.matchAll(/^picture: (.+)$/gm)].map((m) => m[1].trim());
    return v11LookFilter([...r.out.matchAll(/^- (.+)$/gm)].map((m) => `ORIGINAL ${m[1]}`), { version });
  });
  // "tagAcross" owner entries (3 Dec 2026): the design is measured at the widths of the tag items, to see that it has
  // the same tag across a photo edge (a failure leaves those items open, with the reason)
  let across = {};
  const tagWidths = [...new Set(items.map(tagAcrossText).filter(Boolean).map((x) => x.width))];
  if (tagWidths.length && accepted.some((x) => x.tagAcross)) {
    try { across = await designAcrossAt(await designFileFor(clientId, page), tagWidths); say(`design tags across a photo edge: ${tagWidths.map((w) => `${w}px ${across[w]?.length ?? 0}`).join(', ')}`); } catch (e) { say(`design tags across a photo edge: NOT MEASURED (${e.message.slice(0, 100)})`); }
  }
  // W3 D: CODE TEXT of an owner-approved code part with a real heading tag is no fault (it still counts in CODE SHARE)
  const codeText = approvedCodeText(items, codeApproved);
  // OWNER-APPROVED EXCEPTIONS (owner 8 Dec 2026, item 20; exceptions.mjs, site.json "exceptions" with his "OK ACCEPT
  // <name>"): an item his listed exception of this page names is accepted BEFORE the always-fail list (his word decides
  // there); never hidden styling, code share / text, scripts (NEVER_EXCEPT); every other item stays open
  const exAp = applyExceptions(codeText.open, readExceptions(clientId), { page });
  const split = splitItems(exAp.kept, accepted, { across });
  const ok = split.ok;
  ok.push(...exAp.accepted.map((a) => `${a.fault} (OWNER EXCEPTION "${a.name}", comment ${a.commentId}: ${a.why})`));
  ok.push(...match.accepted, ...codeText.accepted);
  // native components styled by the site-wide parts: their look items go to the reviewer (nativeComponentSplit)
  const native = nativeComponentSplit(split.open, built?.native ?? []); const { judged } = native;
  // CHECK VERSION 10 (owner 14 Dec 2026, knowledge/PLAN.md): a pure design-number compare is a NOTE (never open, never
  // blocking); a site on v8 / v9 keeps every item open as before
  const ver = judgeVersion(clientId) ?? CHECK_VERSION;
  const v10 = v10Split(v11Filter(native.open, { version: ver }), { version: ver }); const { open } = v10;
  // CHECK VERSION 11 (owner 14 Dec 2026, squarespace/v11-rules.mjs): the checks that waited for a new version; v8-v10: none
  open.push(...v11GateItems(built, { version: ver }));
  const causes = causeGroups(open);
  // SITE END items (owner 16 Dec 2026, plan B; site-end-items.mjs): named apart, so a page round never works on them;
  // "finished" is unchanged (they stay in open, the site end step does them)
  const sEnd = (await import('./site-end-items.mjs')); const se = sEnd.siteEndSplit(open, sEnd.siteEndCtx(path.join(DATA, 'clients', clientId)));
  const report = { page, site, url, checkVersion: judgeVersion(clientId) ?? CHECK_VERSION, checkedAt: new Date().toISOString(), steps, open, pageOpen: se.page.length, siteEnd: se.site,
    ...(isV10(ver) ? { notes: v10.notes, notesCount: v10.notes.length, workList: workList(open).first } : {}),
    causes: causes.map((g) => ({ kind: g.kind, what: g.what, count: g.count, widths: g.widths, deltas: g.deltas })), judged, accepted: ok, sections: match.sections, pictures: [...originalPictures, ...(built?.pictures ?? [])],
    numbers: codeStats ? { blocks: codeStats.blocks, textBlocks: codeStats.textBlocks, offsetBlocks: codeStats.offsetBlocks, offsets: codeStats.offsets, phoneCopies: codeStats.phoneCopies, scaleText: codeStats.scaleText, sectionBackgrounds: codeStats.sectionBackgrounds ?? [], desktopOnly: codeStats.desktopOnly ?? [] } : null,
    approvals: (() => { try { return approvalReport(clientId); } catch { return []; } })(),
    notApproved: accApproved.refused.filter((x) => !x.entry.page || x.entry.page === page).map((x) => ({ pattern: x.entry.pattern ?? null, why: x.why })) };
  // WORK ORDER 6 WARNINGS (owner, 8 Dec 2026; they do not block): a site file the same as another client's file
  // (projects separate), a part made by a helper chat (no helpers without his OK)
  report.warnings = [...sameAsOtherClients(clientId, { data: DATA }), ...helperWarnings((() => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'clients', clientId, 'design', 'layout', `${String(page).replace(/^new-/, '')}.built.json`), 'utf8')); } catch { return null; } })())];
  fs.writeFileSync(reportFile(clientId, page), JSON.stringify(report, null, 1));
  // WORK ORDER 6: the gate result goes into the page's build record too (done = a passed gate newer than the build)
  try {
    const bf = path.join(DATA, 'clients', clientId, 'design', 'layout', `${String(page).replace(/^new-/, '')}.built.json`);
    if (fs.existsSync(bf)) { const b = JSON.parse(fs.readFileSync(bf, 'utf8')); b.gate = { checkedAt: report.checkedAt, checkVersion: report.checkVersion, open: open.length, newerThanBuild: !b.at || b.at <= report.checkedAt }; fs.writeFileSync(bf, `${JSON.stringify(b, null, 1)}\n`); }
  } catch { /* the record stays as it was */ }
  if (Object.keys(notes).length) report.readSignedIn = PRIVATE_NOTE;
  const md = [`# Finish check: ${page} (${report.checkedAt})`, `Built: ${url}${report.readSignedIn ? ` ${PRIVATE_NOTE}: parts, header, footer, links and the built pictures were read in the signed-in shared browser` : ''}`, '',
    ...(report.warnings.length ? [`## WARNINGS - TELL THE OWNER (${report.warnings.length}; work order 6, they do not block)`, ...report.warnings.map((w) => `- ! ${w}`), ''] : []),
    ...(isV10(ver) && open.length ? [`## WORK LIST (check v10: biggest first; ${Math.min(15, open.length)} of ${open.length}${open.length > 15 ? `, ${open.length - 15} more after these` : ''})`, ...report.workList.map((x, i) => `${i + 1}. ${x}`), ''] : []),
    ...(isV10(ver) ? [`## NOTES (check v10: ${report.notesCount} design-number compare(s); they never block - priority: ${PRIORITY_TABLE.map((p) => p.who).join(' > ')})`, ''] : []),
    `## ${open.length} OPEN item(s)${open.length ? ` in ${report.causes.length} cause(s)${se.site.length ? ` - THIS PAGE: ${se.page.length}, SITE END: ${se.site.length} (listed apart below)` : ''} (W3 B: one cause = the same kind and reason on several cards / widths; fix the cause once, then check again)` : ' - now LOOK at the pictures and run: finish-page.mjs looked'}`, ...causeLines(se.site.length ? causeGroups(se.page) : causes), '',
    ...(se.site.length ? [`## SITE END (${se.site.length}): NOT THIS PAGE'S WORK - header, footer, the site's own code, links to pages not switched yet, the cookie banner, the site's text styles on a live page-only site. A page round never fixes or explains them again; the site end step does them (owner 16 Dec 2026)`, ...se.site.map((t) => `- ${t}`), ''] : []),
    ...(open.length ? ['## Which tool fixes what', ...[...new Set(open.map(fixHint).filter(Boolean))].map((h) => `- ${h}`), ''] : []),
    ...(judged.length ? [`## JUDGED BY THE REVIEWER: native components (${judged.length}; owner rule feedback-native-sections-css: small differences of Squarespace's own form / accordion / list / gallery are accepted; the reviewer looks at them in the crops and says ok or the fault)`, ...judged.map((t) => `- ? ${t}`), ''] : []),
    ...((({ fresh, older }) => [`## ACCEPTED FOR LATER - TELL THE OWNER (${fresh.length} new${older ? `; ${older} older one(s) already told: pages/finish/archive/` : ''}; owner rule feedback-owner-is-not-the-checker.md: say each one to him in plain words)`, ...(fresh.length ? fresh.map((x) => `- ~ ${x}`) : ['- (none new)']), ''])(acceptedToTell(ok, clientId))),
    '## Last choices used (owner D6, answers 6 and 16, N2: tell him each one)', ...statsLines(report.numbers, codeReasons), '',
    `## Approvals (owner D7: each with its comment id and date)`, ...(report.approvals.length ? report.approvals.map((r) => `- ${approvalLine(r)}`) : ['- (none)']),
    ...report.notApproved.map((x) => `- NOT COUNTED accepted.json "${x.pattern}": ${x.why}`), '', '## Steps', ...steps.map((s) => `- ${s.name}: ${s.ran ? `${s.items} item(s)${s.note ? ` ${s.note}` : ''}` : `NOT RUN (${s.why})`}`), '',
    '## Pictures to look at (design | built, header and footer included)', ...report.pictures.map((p) => `- ${p}`)].join('\n');
  fs.writeFileSync(reportFile(clientId, page).replace(/\.json$/, '.md'), `${md}\n`);
  console.log(md);
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv.splice(i, 2)[1] : undefined; };
  const pathArg = opt('--path'); const skip = (opt('--skip') ?? '').split(',').filter(Boolean);
  const [cmd, a, b, c] = argv;
  // one heavy run per site (owner 9 Dec 2026, site-pace.mjs): the finish check waits for a build / another check on the site
  // CHECK QUEUE (plan A, owner 16 Dec 2026): in an AI session of a queue card the check is run by scripts/check-queue.mjs
  // (plain code), never by the session itself (it waited up to 92 min in the site's line); the queue may wait longer
  if (cmd === 'check' && process.env.CHECK_QUEUE_ONLY && !process.env.CHECK_QUEUE_RUNNER) { console.log(`REFUSED (check queue, owner 16 Dec 2026): this site's finish checks are run by scripts/check-queue.mjs, not in an AI session. Read the result your line names (pages/finish/<page>-check.json) or mark your line DONE: the queue checks the page after it. Nothing was done.`); process.exit(3); }
  if (cmd === 'check' && a && b && c) { const { heavyRun } = await import('./site-pace.mjs'); const r = await heavyRun(a, `finish check ${c}`, () => check(a, b, c, { pathArg, skip }), { waitMs: process.env.CHECK_QUEUE_RUNNER ? 3 * 3600e3 : undefined }); process.exit(r.open.length ? 1 : 0); }
  else if (cmd === 'looked' && a && b && c) {
    const f = reportFile(a, b);
    if (!fs.existsSync(f)) { console.log('refused: no finish check for this page yet (finish-page.mjs check ...)'); process.exit(1); }
    const r = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!reportVersionOk(r, a)) { console.log(`refused: the last finish check was not made with this site's check version (${versionRefusal(a) ?? `report v${r.checkVersion ?? 'none'}`}): check again`); process.exit(1); }
    if (r.open.length || !r.steps.every((s) => s.ran)) { console.log(`refused: the last finish check has ${r.open.length} open item(s) / a step that did not run: fix the page and check again`); process.exit(1); }
    // THE REVIEW first (owner, 1 Dec 2026: "I don't want to sit here and find faults"): the typed note alone is not enough
    const rf = reviewFile(a, b); let rv = null;
    try { rv = fs.existsSync(rf) ? JSON.parse(fs.readFileSync(rf, 'utf8')) : null; } catch (e) { console.log(`refused: ${rf} is not valid JSON (${e.message})`); process.exit(1); }
    if (rv) rv = { ...rv, reviewedAt: reviewTime(rv.reviewedAt, fs.statSync(rf).mtime.toISOString()) }; // never later than the file's save time: a file older than the check is an old review, whatever date it says
    const why = reviewProblems(rv, r);
    if (why.length) { console.log(`refused: the page has no clean REVIEW against the design (${rf}):\n${why.map((x) => `  - ${x}`).join('\n')}\nformat: { "reviewer": "<who; not the builder>", "reviewedAt": "<ISO time>", "sections": [{ "n": 1, "1440": "ok", "390": "ok" }, ...] }`); process.exit(1); }
    r.review = { file: rf, reviewer: rv.reviewer, reviewedAt: rv.reviewedAt };
    r.lookedAt = new Date().toISOString(); r.lookNote = c; fs.writeFileSync(f, JSON.stringify(r, null, 1));
    console.log(`looked: ${b} (${c})`);
  } else if (cmd === 'status' && a) {
    const dir = finishDir(a);
    const pages = argv.slice(2).length ? argv.slice(2) : (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'accepted.json' && !f.endsWith('-review.json')).map((f) => f.slice(0, -5)) : []);
    for (const p of pages) {
      const f = reportFile(a, p); const r = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
      // 2 Dec 2026: other JSON files in the finish folder (code-audit lists, sheets) are no finish reports: skipped
      if (r && !Array.isArray(r.open)) continue;
      console.log(`${finishPassed(a, p) ? 'FINISHED' : !r ? 'NO CHECK' : r.open.length ? 'OPEN    ' : 'LOOK    '} ${p}${r ? ` (${r.open.length} open, checked ${r.checkedAt}${r.lookedAt ? `, looked ${r.lookedAt}` : ''})` : ''}`);
    }
    if (!pages.length) console.log('no finish check yet');
  } else { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(6, 10).join('\n')); process.exit(2); }
}
