// DESIGN MATCH: the faults the owner found on a page the finish gate had passed (1 Dec 2026, Harbor Health Home:
// "0 open items", then he looked: 61% of the page was code blocks, no hero overlay, no CTA gradients, a messy CTA
// background photo, too much spacing on phone and desktop). Helpers work until the gate says 0, so a fault the gate
// does not measure is never fixed. READ-ONLY. Part of finish-page.mjs (step "match"); its items are NOT waivable
// (finish-page.mjs NOT_WAIVABLE), except code in a section the owner himself named as coded (see OWNER-CODED below).
//
//   node squarespace/design-match.mjs <siteUrl> <clientId> <page> [--path new-<page>] [--widths 1440,390]
//   node squarespace/design-match.mjs <siteUrl> <clientId> <page,page,...> --only code   (code share only, 1440)
//
// THE CHECKS (each printed as "ITEM <text>"; finish-page.mjs turns them into open items). THE LIMITS: knowledge/CHECKS.md
// (check version 1, 3 Dec 2026: the owner's tolerances text 2px, gaps / places 8px, sizes 16px); the numbers in the
// notes below are history where they differ:
//   CODE SHARE   (1440) the share of the page's block area that is code blocks (.fe-block holding .sqs-block-code)
//                must be <= 25% (archive/owner-rules/feedback-design-native-plus-code.md: at most 20-25%, native first)
//   CODE TEXT    (1440) a code block that holds a heading (h1-h6 of 2+ words, or a 28px+ text of 3+ words) or a
//                paragraph of 2+ sentences: headings, texts, quotes and cards' texts must be NATIVE blocks
//   GRADIENT     (each width) every gradient background / overlay of a design section (the section or a part
//                covering half of it or more, ::before/::after too, also a gradient beside a url() in one
//                `background:`) needs a built gradient in the same section with a similar direction (30 degrees),
//                colours (RGB distance < 80) and strength (alpha within 0.25) at 0/25/50/75/100%. A flat tint or no
//                gradient is an item.
//   BACKGROUND PHOTO (each width) a built section with a photo behind it (Squarespace's section background, or a
//                picture covering 80%+) where the design section has no photo (nothing covering 50%+)
//   SPACE HEIGHT / TOP / BOTTOM / GAP (each width) the section height, the space above the first and under the last
//                content, and the gap between two blocks stacked one under the other (the same texts on both pages,
//                nothing between them) against the design: height over max(24px, 10%); top / bottom and a GAP (texts,
//                and since 1 Dec evening CARDS side by side or stacked) over 8px, 10% for gaps over 120px (gapLimit;
//                the owner's 8px rule, archive/owner-rules/feedback-section-workflow-97.md).
//                A built header that lies OVER the first section counts the design's header into that section.
//   THE DETAILS (each width; 1 Dec 2026 evening, a separate reviewer found these on Wellness Home after the gate said 0):
//   SHADOW MISSING a card / tag / photo with a box shadow in the design and none at that place on the built page
//   PHOTO CORNERS  a photo's corner radius more than 3px (and 25%) off the design's (12px -> 0)
//   WRAP           a text / button on MORE lines than in the design (1 more for texts of up to 3 lines, else 2+ and 25%)
//   CODE EMPTY     a code block with real elements that draws no pixel or has no size (a quote bar 2x0)
//   ICON SIZE / ICON SHAPE  an icon or circle more than 20% off in width or height; a round circle that is an oval
//                (w/h more than 15% off)
//   ALIGN          parts lined up in the design (same left edge stacked within 160px; level tops / middles / bottoms
//                side by side: tops / middles, texts within 20% of the width, an icon within 60px of its text) more
//                than 6px apart on the built page: icon vs title, titles across cards, label vs chips
//   LINE COLOUR    a built line / divider against the nearest design line: colour (RGB 60+) or strength (alpha 0.1+)
//   THE DETAILS, part 2 (the second review, Wellness Regenerative Medicine, 1 Dec 2026):
//   SPACE TOP / BOTTOM now use the 8px rule (gapLimit) like the gaps; SPACE GAP also icon -> text and text -> card
//   LINE BREAK     a heading on as many lines as the design, broken at other words
//   CARD PADDING   the space from a card's top to its first text / its last text to the card's bottom (shape, box or
//                  photo card): 8px; repeated cards (same size, same design spaces) within 6px of each other
//   GRADIENT MISSING (small) a card tint / gradient under half the section with no like gradient at its place
//   TEXT SHADOW    a design text shadow missing; UNDERLINE a link underlined where the design has none (or not)
//   HAIRLINE MISSING the design's line along a section's top / bottom edge with no built line there
//   FOCAL POINT    a cropped (cover) photo placed differently in its frame (object-position) by more than 8px
//   THE DETAILS, part 3 (the third review, Wellness Locations & Telehealth, 1 Dec 2026):
//   SMALL GAPS     a gap under 32px may be off by 4px and 25% only (gapLimit), bigger gaps 8px, over 120px 10%
//   CORNER         a painted part (a card's top bar) sticking out past a card's round corner with square ends
//   SHADOW SHAPE   a built shadow that shows above / at the sides where the design's is below only (blur + spread -
//                  offset, 8px), or drops (offset-y) / blurs (50%) differently
//   LINE BREAK     also card BODY texts (2-4 lines); FOCAL POINT also a SECTION BACKGROUND photo
//   PLACE IN CARD  a text / button off inside its card: the edge it keeps in the design (left / right / centred) or
//                  its vertical centring, more than 8px
//   CARD GAPS      repeated cards whose inner gaps differ card to card by more than 6px (design equal)
//   LINK COLOUR / UNDERLINE COLOUR  a link's colour (RGB 40+ or alpha 0.1+) and its underline's (RGB 60+ or alpha 0.15+)
//   THE DETAILS, part 4 = THE GATE BATCH (2 Dec 2026: every idea the reviews of 1-2 Dec put in STATUS.md, at once):
//   HAIRLINE PLACE (an edge line 4px off its edge, also outside), small gaps 4px flat, rule / divider gaps and SIDE BY
//   SIDE gaps, CARD HEIGHTS (repeated cards equal 4px, design 8px), HERO TOP (under an overlaid header: first part from
//   the page top 8px, then each gap), SPACE TOP / BOTTOM of the first / last TEXT when a band is the edge, EXTRA FILL,
//   CSS DROPPED (a code-block rule the browser drops), UNDERLINE SPAN (words + arrow, distance 3px), SHADOW SHAPE with a
//   drop-shadow blur counted twice, SPILL (a part / shadow into the next section), ROW CENTRING (6px), DECORATION LENGTH
//   (a bar against its text 4px), TEXT SIZE (exact, 0.5px), PHOTO COLOUR, LINE LENGTH (both ends 8px), LOADED PHOTO FILE
//   (the loaded variant stretched over x1.15), CARD FILL COLOUR, CONNECTOR SHAPE, SHADOW HELPER REACH, FOCAL POINT by the
//   content, IN-PAGE ANCHOR (8px), DEAD CONTROL, CONTROL PAST LINE (6px), ACCORDION OPEN <item> (every control opened,
//   compared with the design's open state; a second tap must close). New ideas: added at once BETWEEN pages.
// Sections are paired by their words; the ones left between two paired sections are paired by order (a photo strip
// with no text is measured too).
// OWNER-CODED: a section the OWNER named as coded is left out of CODE SHARE / CODE TEXT only through an entry in
//   data/clients/<id>/pages/finish/accepted.json: { "page": "<page>", "section": <n>, "ownerNamedCoded": "<his words,
//   date>", "reason": "..." } (section = the built section number s<n>). No other entry hides these items.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const CODE_LIMIT = 25;
/** The owner's spacing tolerance (1 Dec 2026): a difference over 10% or over 24px, whichever is bigger. */
export const spaceLimit = (design) => Math.max(24, 0.1 * Math.abs(design));
/**
 * The gap between two blocks or two cards (SPACE GAP): the owner's 8px rule (archive/owner-rules/feedback-section-workflow-97.md
 * "marks anything more than 8px off"); a big gap (over 120px) may be off by 10%. Before 1 Dec 2026 evening the gaps
 * used spaceLimit (24px / 10%), so an 11px card gap where the design has 30px passed.
 */
// 3rd review (1 Dec 2026): a SMALL gap (under 32px) may be off by 4px and 25% only: 11px where the design has 16-18px
// looks clearly tighter although it is under 8px off
// Gate batch 2 Dec 2026 (regen 2nd review: 17 vs 22, 25 vs 30, 31 vs 26, 29 vs 24 passed under max(4px, 25%);
// WORKFLOW.md section 8): a small gap may be off by 4px only
/**
 * THE OWNER'S NATIVE TOLERANCE (owner, 2 Dec 2026, after hidden code was found on Wellness: "when native can't reach the
 * design: text size +-2px, gaps +-8px, block sizes +-16px; visible faults - overlap, cut text, wrong colour - never").
 * The gate ACCEPTS these small native differences so that no builder uses code to hit an exact pixel
 * (archive/owner-rules/feedback-no-hidden-code.md). Used by textSizeItems, gapLimit (SPACE GAP / TOP / BOTTOM, card gaps) and
 * the CARD HEIGHTS size check. Repeated cards must still be EQUAL to each other (BATCH.cardEq): unequal cards show.
 */
export const NATIVE_TOLERANCE = { text: 2, gap: 8, size: 16 };
// 2 Dec 2026 (owner): every gap may be off by NATIVE_TOLERANCE.gap (8px); a big gap (over 120px) by 10%. The earlier
// 4px limit for small gaps pushed builders to code.
export const gapLimit = (design) => { const d = Math.abs(design); return Math.max(NATIVE_TOLERANCE.gap, d > 120 ? 0.1 * d : 0); };
/** The detail checks' limits (1 Dec 2026, the reviewer's faults on Wellness Home). */
// alignTol (PHASE 2, 3 Dec 2026, knowledge/CHECKS.md): a part's place against the design's alignment is a SPACE, so the
// owner's gap tolerance (NATIVE_TOLERANCE.gap, 8px) applies; before: 6px. alignDesign (2px) only decides which parts
// are level in the DESIGN (a measure, not a tolerance).
export const DETAIL = { alignTol: NATIVE_TOLERANCE.gap, alignDesign: 2, iconOff: 0.2, roundOff: 0.15, radiusOff: 3 };

/**
 * Runs IN a page (design or built): per top-level section its box, texts (as text blocks), pictures, boxes,
 * gradients, background photo and (built) its blocks with their code. Self-contained (passed to evaluate).
 */
// allLines (review-page.mjs, 2 Dec 2026): the words on each line of EVERY text (1-14 lines), not only the 2-6 line
// texts the gate's LINE BREAK compares; the gate itself never passes it
export function measureSections({ built, allLines = false }) {
  const secs = built
    ? [...document.querySelectorAll('section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections') && !e.parentElement.closest('section[data-section-id]'))
    : [...document.querySelectorAll('section')].filter((e) => !e.parentElement.closest('section') && !e.closest('header, footer'));
  const csMap = new Map(); const cs = (e) => { let v = csMap.get(e); if (!v) { v = getComputedStyle(e); csMap.set(e, v); } return v; };
  const rgba = (c) => { const m = String(c).match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/); return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null; };
  const inline = (e) => /^(inline|contents)$/.test(cs(e).display);
  // 13 Dec 2026 (alexmorgan: a theme line colour is a site colour + alpha; the line sits on a navy band that is an inner
  // box in the design and the section's own colour in Squarespace): the colour BEHIND a line = its nearest painted
  // parent (from `from`), else the section's background layer (Squarespace: a sibling .section-background), else (design)
  // the page around the section. -> {r,g,b,a} or null
  // The colour behind a line: the LAST painted solid box (in page order) that covers a point just above the line's
  // middle, inside the section (Squarespace paints the section colour on a sibling layer .section-background, the
  // design often on a band box: neither is a parent of the line); else the page around the section. -> {r,g,b,a}|null
  const fillsOf = new Map();
  const solidFill = (x) => { const st = cs(x); const c = rgba(st.backgroundColor); if (c && c.a > 0.5 && st.backgroundImage === 'none') return c;
    const m = /^linear-gradient\((rgba?\([^)]*\)),\s*(rgba?\([^)]*\))\)$/.exec(st.backgroundImage); if (m && m[1].replace(/\s/g, '') === m[2].replace(/\s/g, '')) { const g = rgba(m[1]); if (g && g.a > 0.5) return g; } return null; };
  const behind = (sec, r) => {
    if (!sec || !r) return null;
    let fl = fillsOf.get(sec);
    if (!fl) { fl = [sec, ...sec.querySelectorAll('*')].map((x) => ({ x, c: solidFill(x) })).filter((z) => z.c); fillsOf.set(sec, fl); }
    const px = (r.left + r.right) / 2; const py = r.top - 2;
    let hit = null;
    for (const z of fl) { const q = z.x.getBoundingClientRect(); if (q.height > 4 && q.width > 4 && px >= q.left && px <= q.right && py >= q.top && py <= q.bottom && cs(z.x).visibility !== 'hidden' && cs(z.x).display !== 'none') hit = z.c; }
    if (hit) return hit;
    for (let x = sec.parentElement; x && x.nodeType === 1; x = x.parentElement) { const c = solidFill(x); if (c) return c; }
    return null;
  };
  const opacityUpTo = (e, top) => { let a = 1; for (let x = e; x && x.nodeType === 1; x = x.parentElement) { a *= Number(cs(x).opacity); if (x === top) break; } return a; };
  // 1 Dec 2026 (the reviewer's 17 faults on Wellness Home): shadows, photo corners, icons / circles, lines, cards
  const radPx = (st, w, h) => { const v = String(st.borderTopLeftRadius); const p = parseFloat(v) || 0; let px = v.includes('%') ? (p / 100) * Math.min(w, h) : p; const m = /round\s+([\d.]+)px/.exec(st.clipPath ?? ''); if (m) px = Math.max(px, +m[1]); return px; };
  // THE DRAWN PICTURE (2 Dec 2026, Wellness Regenerative Medicine s3: the owner's rule puts an icon / symbol as a
  // picture in a NATIVE image block; with Fit (object-fit: contain) a 60x40 lotus is drawn inside a 97x67 grid block,
  // and the gate measured the BLOCK: "ICON SIZE 97x67, the design 60x40" and gaps 15-20px off). A contain /
  // scale-down picture counts as the box it is drawn in (natural aspect, object-position); other fits: the element box.
  const drawnBox = (el, r, st) => {
    const nw = el.naturalWidth; const nh = el.naturalHeight; const fit = st.objectFit;
    if (!nw || !nh || !/^(contain|scale-down)$/.test(fit) || r.width < 1 || r.height < 1) return r;
    let k = Math.min(r.width / nw, r.height / nh); if (fit === 'scale-down') k = Math.min(k, 1);
    const w = nw * k; const h = nh * k;
    const [px, py] = String(st.objectPosition || '50% 50%').trim().split(' ').filter(Boolean);
    const at = (v, free) => (/%$/.test(v ?? '') ? (parseFloat(v) / 100) * free : /px$/.test(v ?? '') ? parseFloat(v) : free / 2);
    const left = r.left + at(px, r.width - w); const top = r.top + at(py ?? px, r.height - h);
    return { left, top, right: left + w, bottom: top + h, width: w, height: h };
  };
  // PHOTO COLOUR of the SHOWN part (2 Dec 2026): the part of the picture file a COVER photo shows in its visible frame vr,
  // as fractions of the file { x0, y0, x1, y1 } (object-position in % or px); null = the whole picture (other fits)
  const shownPart = (el, r, vr, st) => {
    const nw = el.naturalWidth; const nh = el.naturalHeight; if (!nw || !nh || st.objectFit !== 'cover' || r.width < 1 || r.height < 1) return null;
    const k = Math.max(r.width / nw, r.height / nh); const W = nw * k; const H = nh * k;
    const pos = String(st.objectPosition || '50% 50%').split(/s+/); const at = (v, room) => (/%$/.test(v) ? (parseFloat(v) / 100) * room : parseFloat(v) || 0);
    const ox = at(pos[0] ?? '50%', r.width - W); const oy = at(pos[1] ?? '50%', r.height - H);
    const c = (v) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;
    const p = { x0: c((vr.l - r.left - ox) / W), y0: c((vr.t - r.top - oy) / H), x1: c((vr.r - r.left - ox) / W), y1: c((vr.b - r.top - oy) / H) };
    return p.x0 <= 0.005 && p.y0 <= 0.005 && p.x1 >= 0.995 && p.y1 >= 0.995 ? null : p;
  };
  const shadowOf = (st) => { const bs = st.boxShadow; if (bs && bs !== 'none' && (bs.match(/rgba?\([^)]*\)/g) ?? []).some((c) => (rgba(c)?.a ?? 0) > 0.02)) return bs; if (/drop-shadow/.test(st.filter ?? '')) return st.filter; return null; };
  const borderPaints = (st, side) => (parseFloat(st[`border${side}Width`]) || 0) > 0 && st[`border${side}Style`] !== 'none' && (rgba(st[`border${side}Color`])?.a ?? 0) > 0.02;
  const paintedStyle = (st) => (rgba(st.backgroundColor)?.a ?? 0) > 0.02 || st.backgroundImage !== 'none' || ['Top', 'Right', 'Bottom', 'Left'].some((x) => borderPaints(st, x)) || !!shadowOf(st);
  // does an element draw ANY pixel? (a coded decoration that draws nothing: Wellness s5 quote bar, a 2x0 div)
  const paints = (e, top) => {
    const st = cs(e); if (st.display === 'none' || st.visibility === 'hidden' || opacityUpTo(e, top) < 0.05) return false;
    const r = e.getBoundingClientRect();
    for (const pe of ['::before', '::after']) {
      const ps = getComputedStyle(e, pe); if (!ps.content || ps.content === 'none') continue;
      if ((parseFloat(ps.width) || 0) >= 1 && (parseFloat(ps.height) || 0) >= 1 && (paintedStyle(ps) || /[^"'\s]/.test(ps.content))) return true;
    }
    if (r.width < 1 || r.height < 1) return false;
    if (/^(IMG|SVG|CANVAS|VIDEO|IFRAME|PICTURE|INPUT|BUTTON|TEXTAREA|SELECT)$/i.test(e.tagName)) return true;
    if ([...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) return true;
    return paintedStyle(st);
  };
  const shadowColours = (v) => !!v && v !== 'none' && (String(v).match(/rgba?\([^)]*\)/g) ?? []).some((c) => (rgba(c)?.a ?? 0) > 0.02);
  const lineWords = (nodes) => {
    const lines = []; let bot = -Infinity;
    for (const nd of nodes) {
      for (const m of nd.textContent.matchAll(/\S+/g)) {
        const rg = document.createRange(); rg.setStart(nd, m.index); rg.setEnd(nd, m.index + m[0].length);
        const r = [...rg.getClientRects()].find((x) => x.width > 0); if (!r) continue;
        const w = m[0].toLowerCase().replace(/[^a-z0-9]+/g, ''); if (!w) continue;
        if ((r.top + r.bottom) / 2 > bot) { lines.push([w]); bot = r.bottom; } else { lines[lines.length - 1].push(w); bot = Math.max(bot, r.bottom); }
      }
    }
    return lines.map((x) => x.join(' '));
  };
  const focalOf = (el, st, r) => {
    const k = Math.max(r.width / el.naturalWidth, r.height / el.naturalHeight); const sx = el.naturalWidth * k - r.width; const sy = el.naturalHeight * k - r.height;
    const word = { left: 0, top: 0, center: 50, right: 100, bottom: 100 };
    const pos = String(st.objectPosition).split(/\s+/).map((v, i) => (v in word ? word[v] : v.endsWith('%') ? parseFloat(v) : v.endsWith('px') ? (parseFloat(v) / Math.max(1, i ? sy : sx)) * 100 : 50));
    return { t: Math.round(r.top - (secTop ?? 0)), b: Math.round(r.bottom - (secTop ?? 0)), l: Math.round(r.left), r: Math.round(r.right), fx: Math.round(pos[0] ?? 50), fy: Math.round(pos[1] ?? 50), sx: Math.round(sx), sy: Math.round(sy), ar: Math.round((el.naturalWidth / el.naturalHeight) * 1000) / 1000 };
  };
  let secTop = 0;
  const lineCount = (rects) => { let n = 0; let bot = -Infinity; for (const r of [...rects].sort((a, b) => a.top - b.top)) { if ((r.top + r.bottom) / 2 > bot) { n++; bot = r.bottom; } else bot = Math.max(bot, r.bottom); } return n; };
  const hdr = document.querySelector('header');
  const hr = hdr && cs(hdr).display !== 'none' ? hdr.getBoundingClientRect() : null;
  const f0 = secs[0]?.getBoundingClientRect();
  const header = hr && hr.height > 0 ? { h: Math.round(hr.height), overlay: !!f0 && f0.top < hr.bottom - 4 } : { h: 0, overlay: false };
  const sections = secs.map((s) => {
    const q = s.getBoundingClientRect(); const sT = q.top; secTop = sT; const area = Math.max(1, q.width * q.height);
    const cover = (r) => (Math.max(0, Math.min(r.right, q.right) - Math.max(r.left, q.left)) * Math.max(0, Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top))) / area;
    const rel = (r) => ({ t: Math.round(r.top - sT), b: Math.round(r.bottom - sT), l: Math.round(r.left), r: Math.round(r.right) });
    // TEXT BLOCKS: every text node belongs to its nearest block-level parent (an <h2> with an <em> inside is ONE text)
    const blocks = new Map(); const linkMap = new Map();
    const w = document.createTreeWalker(s, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) {
      if (!n.textContent.trim()) continue;
      let p = n.parentElement; while (p && p !== s && inline(p)) p = p.parentElement;
      if (!p || p.closest('.section-background') || cs(p).visibility === 'hidden' || opacityUpTo(p, s) < 0.05) continue;
      // 2 Dec 2026 (Wellness About "Read My Full Story"): the text inside a CLOSED <details> (not its <summary>) is not
      // shown, but Chrome still gives it boxes; it was measured as if shown (s2 SPACE BOTTOM design 33px / -108px)
      { const dt = p.closest('details:not([open])'); if (dt && p.closest('summary')?.parentElement !== dt) continue; }
      const rg = document.createRange(); rg.selectNodeContents(n);
      const rects = [...rg.getClientRects()].filter((r) => r.width > 1 && r.height > 1); if (!rects.length) continue;
      // UNDERLINE (2nd review, 1 Dec 2026): a text-decoration on the text or any parent, or a border under an inline link
      let ul = false; let ulc = null;
      for (let x = n.parentElement; x && x !== s.parentElement; x = x.parentElement) {
        const xs = cs(x);
        if (/underline/.test(xs.textDecorationLine ?? '')) { ul = true; const c = rgba(xs.textDecorationColor) ?? rgba(xs.color); if (c) ulc = { ...c, a: Math.round(c.a * opacityUpTo(x, s) * 100) / 100 }; break; }
        // 3 Dec 2026 (Wellness research-education s6 "FDA & Regulatory Information ->"): a link drawn with ONLY a
        // border-bottom is an underline in any display - an inline-flex .text-link inside a grid / flex box is
        // blockified to "flex" by the browser, and the old /^inline/ test read the design's line as "no underline"
        if (x.tagName === 'A' && (/^inline/.test(xs.display) || !['Top', 'Left', 'Right'].some((sd) => borderPaints(xs, sd))) && borderPaints(xs, 'Bottom')) { ul = true; const c = rgba(xs.borderBottomColor); if (c) ulc = { ...c, a: Math.round(c.a * opacityUpTo(x, s) * 100) / 100 }; break; }
        if (!inline(x) && x !== p && x.tagName !== 'A') break;
      }
      const b = blocks.get(p) ?? { text: '', rects: [], nodes: [], ul: 0, all: 0 }; b.text += n.textContent; b.rects.push(...rects); b.nodes.push(n); const len = n.textContent.trim().length; b.all += len; if (ul) b.ul += len; blocks.set(p, b);
      // gate batch 2 Dec 2026 (EXACT TEXT SIZE): the size of the text's LONGEST run (a native <p> may hold a <span> with
      // the inline size of the recipe; the <p>'s own size is the site's)
      if (len > (b.fl ?? 0)) { b.fl = len; b.fsx = parseFloat(cs(n.parentElement).fontSize) || 0; b.run = n.parentElement; }
      // LINKS (2nd review: the breadcrumb "Home" link is one part of a text block built, a text of its own in the design)
      const a = n.parentElement.closest('a'); if (a && s.contains(a)) { const lk = linkMap.get(a) ?? { text: '', ul: 0, all: 0, rects: [] }; lk.text += n.textContent; lk.all += len; lk.rects.push(...rects); if (ul) { lk.ul += len; lk.ulc = lk.ulc ?? ulc; }
        if (!lk.c) { const c = rgba(cs(n.parentElement).color); if (c) lk.c = { ...c, a: Math.round(c.a * opacityUpTo(n.parentElement, s) * 100) / 100 }; }
        linkMap.set(a, lk); }
    }
    const texts = [...blocks.entries()].map(([el, b]) => {
      const top = Math.min(...b.rects.map((r) => r.top)); const bot = Math.max(...b.rects.map((r) => r.bottom));
      const l = Math.min(...b.rects.map((r) => r.left)); const rr = Math.max(...b.rects.map((r) => r.right));
      const t = { k: b.text.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60), text: b.text.replace(/\s+/g, ' ').trim().slice(0, 40), t: Math.round(top - sT), b: Math.round(bot - sT), l: Math.round(l), r: Math.round(rr),
        // lines it wraps onto, its alignment, a button / link (WRAP and ALIGN items)
        n: lineCount(b.rects), ta: cs(el).textAlign, btn: !!el.closest('a, button'),
        // 2nd review: underline, text shadow, and the words on each line of a heading (where it breaks)
        ul: b.ul * 2 > b.all, tsh: shadowColours(cs(el).textShadow) ? cs(el).textShadow.slice(0, 80) : null, lw: null };
      if (allLines ? t.n >= 1 && t.n <= 14 && b.text.length <= 900 : t.n >= 2 && t.n <= ((parseFloat(cs(el).fontSize) || 0) >= 20 ? 6 : 4) && b.text.length <= 320) t.lw = lineWords(b.nodes); // 3rd review: card body texts too
      // review-page.mjs (2 Dec 2026): the colour (as seen, opacity included), weight, style and font of the text's
      // LONGEST run (a native <p> may hold a <span> / <strong> / <em> with its own)
      if (b.run) { const rs = cs(b.run); const c = rgba(rs.color); t.tc = c ? { ...c, a: Math.round(c.a * opacityUpTo(b.run, s) * 100) / 100 } : null; t.rfw = rs.fontWeight; t.rst = rs.fontStyle; t.rff = String(rs.fontFamily).split(',')[0].replace(/["']/g, '').trim().toLowerCase(); }
      // the text's type (1 Dec 2026, recipes/text-gaps.mjs --sizes): size px, line height (ratio), letter spacing px, italic
      { const st = cs(el); const fz = parseFloat(st.fontSize) || 0; const lhp = parseFloat(st.lineHeight); Object.assign(t, { fs: Math.round(fz * 10) / 10, fsx: Math.round((b.fsx || fz) * 10) / 10, lh: fz && lhp ? Math.round((lhp / fz) * 100) / 100 : null, ls: Math.round((parseFloat(st.letterSpacing) || 0) * 10) / 10, st: st.fontStyle }); }
      // 2 Dec 2026 (LINE BREAK cause): the width the text may use (its element's content box) and its font
      { const st = cs(el); const er = el.getBoundingClientRect(); t.cw = Math.round(er.width - (parseFloat(st.paddingLeft) || 0) - (parseFloat(st.paddingRight) || 0)); t.ff = String(st.fontFamily).split(',')[0].replace(/["']/g, '').trim().toLowerCase(); t.fw = st.fontWeight; }
      // built pages (1 Dec 2026, recipes/text-gaps.mjs): the text's block, its top-level element in the block's html
      // (index), that element's box (et / eb) and margins, so a gap can be set on the element itself
      if (built) {
        const fe = el.closest('.fe-block'); const hc = el.closest('.sqs-html-content');
        let topEl = el; while (hc && topEl.parentElement && topEl.parentElement !== hc) topEl = topEl.parentElement;
        const er = topEl.getBoundingClientRect(); const ts = cs(topEl);
        Object.assign(t, { blk: (fe?.id || fe?.querySelector('[id^="block-"]')?.id || '').split('_').pop().replace(/^block-/, ''), ix: hc && topEl.parentElement === hc ? [...hc.children].indexOf(topEl) : -1,
          tag: topEl.tagName.toLowerCase(), et: Math.round((er.top - sT) * 10) / 10, eb: Math.round((er.bottom - sT) * 10) / 10, mt: parseFloat(ts.marginTop) || 0, mb: parseFloat(ts.marginBottom) || 0,
          tt: Math.round((top - sT) * 10) / 10, tb: Math.round((bot - sT) * 10) / 10, sid: s.dataset.sectionId ?? '' });
        // W2 B (work order 3, 3 Dec 2026): the block's own Offset as drawn (the translate of the block and its inner
        // boxes, up to the .fe-block): the gate can then say OFFSET NOT NEEDED (offsetNotNeededItems)
        if (fe) { let ox = 0; let oy = 0; for (let e = el; e && e !== fe.parentElement; e = e.parentElement) { const tf = cs(e).transform; if (tf && tf !== 'none') { const M = new DOMMatrixReadOnly(tf); ox += M.m41; oy += M.m42; } } if (Math.abs(ox) >= 0.5 || Math.abs(oy) >= 0.5) t.off = [Math.round(ox * 10) / 10, Math.round(oy * 10) / 10]; }
      }
      return t;
    }).filter((t) => t.k.length >= 3 || /^\d+$/.test(t.k)).sort((a, b) => a.t - b.t || a.l - b.l); // numbers "01" too (2nd review)
    const links = [...linkMap.entries()].map(([a, x]) => {
      const o = { k: x.text.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60), text: x.text.replace(/\s+/g, ' ').trim().slice(0, 40), ul: x.ul * 2 > x.all, c: x.c ?? null, ulc: x.ul * 2 > x.all ? x.ulc ?? null : null };
      // UNDERLINE SPAN (gate batch 2 Dec 2026, Wellness Home s7 / s8): where the link's line runs on its last line - a
      // border-bottom of the link (under the words AND the arrow) or a text underline (under the words only) - against
      // the words (tl) and the words + arrow (cr), and the line's distance under the words (y - tb, border only)
      const tr = (x.rects ?? []).filter((r) => r.width > 1);
      if (tr.length) {
        const lastTop = Math.max(...tr.map((r) => r.top)); const last = tr.filter((r) => r.bottom > lastTop + 2);
        const tl = Math.min(...last.map((r) => r.left)); const wr = Math.max(...last.map((r) => r.right)); const tb = Math.max(...last.map((r) => r.bottom));
        let cr = wr;
        for (const m of a.querySelectorAll('svg, img')) { const mr = m.getBoundingClientRect(); if (mr.width > 1 && mr.bottom > lastTop && mr.top < tb + 4) cr = Math.max(cr, mr.right); }
        const as = cs(a); let span = null;
        if (borderPaints(as, 'Bottom')) { const ar = [...a.getClientRects()].filter((r) => r.width > 1); const lr = ar[ar.length - 1] ?? a.getBoundingClientRect(); const bw = parseFloat(as.borderBottomWidth) || 0; span = { kind: 'border', l: lr.left, r: lr.right, y: lr.bottom - bw }; }
        else if (o.ul) span = { kind: 'text', l: tl, r: wr, y: null };
        if (span) o.us = { kind: span.kind, l: Math.round(span.l), r: Math.round(span.r), y: span.y == null ? null : Math.round((span.y - sT) * 10) / 10, tl: Math.round(tl), cr: Math.round(cr), tb: Math.round((tb - sT) * 10) / 10 };
      }
      { const rs = (x.rects ?? []).filter((r) => r.width > 1); if (rs.length) { o.t = Math.round(Math.min(...rs.map((r) => r.top)) - sT); o.l = Math.round(Math.min(...rs.map((r) => r.left))); } } // (2 Dec 2026) its place: repeated words pair in reading order
      return o;
    }).filter((x) => x.k);
    // PICTURES (for "nothing between") and BOXES (for the top / bottom content edges)
    const media = []; const boxes = []; const grads = []; let photo = 0;
    const focal = []; const shadows = []; const photos = []; const painted = []; const icons = []; const circles = []; const lines = []; const cards = [];
    const vbars = []; const fills = []; const spill = []; const marks = [];
    // the box a part is clipped to by its parents up to the section (overflow not visible), page coordinates
    const clipOf = (el) => { let t = -Infinity; let b = Infinity; for (let a = el.parentElement; a; a = a.parentElement) { const as = cs(a); if (as.overflowY !== 'visible' || as.overflowX !== 'visible') { const ar = a.getBoundingClientRect(); t = Math.max(t, ar.top); b = Math.min(b, ar.bottom); } if (a === s) break; } return { t, b }; };
    // SPILL (gate batch 2 Dec 2026, Wellness Home s1: the native trust band ended 4px inside s2; s9 390 a hairline 5px
    // above the section top): a painted part shown past the section's top / bottom edge
    const spillOf = (el, r, kind) => {
      const k = clipOf(el); const top = Math.max(r.top, k.t); const bot = Math.min(r.bottom, k.b); if (bot - top < 0.5) return;
      const below = bot - q.bottom; const above = q.top - top;
      if (below > 1.5) spill.push({ kind, edge: 'bottom', out: Math.round(below * 10) / 10, ...rel(r) });
      if (above > 1.5) spill.push({ kind, edge: 'top', out: Math.round(above * 10) / 10, ...rel(r) });
    };
    for (const el of [s, ...s.querySelectorAll('*')]) {
      const st = cs(el); if (st.display === 'none' || st.visibility === 'hidden') continue;
      // 2 Dec 2026 (Wellness Research s3-s5: the study boxes of the design's CLOSED topic rows gave "SPACE BOTTOM design
      // -50px", a place no page can have): a part inside a CLOSED <details> (not its <summary>) is not shown either
      { const dt = el.closest('details:not([open])'); if (dt && el !== dt && el.closest('summary')?.parentElement !== dt) continue; }
      const r = el.getBoundingClientRect();
      const inBg0 = !!el.closest('.section-background');
      // VERTICAL BARS (gate batch 2 Dec 2026, DECORATION LENGTH: the Wellness Home s5 quote bar): a thin upright painted
      // element (a code-block bar), a left / right border of a box (the design's blockquote border-left), or a ::before
      if (!inBg0 && el !== s && !/^inline$/.test(st.display) && !el.closest('svg') && opacityUpTo(el, s) > 0.02 && r.height >= 24) {
        const fl = rgba(st.backgroundColor);
        if (r.width >= 0.5 && r.width <= 8 && st.backgroundImage === 'none' && fl && fl.a > 0.02) vbars.push(rel(r));
        else if (r.width > 8) {
          for (const side of ['Left', 'Right']) {
            if (!borderPaints(st, side) || borderPaints(st, side === 'Left' ? 'Right' : 'Left') || borderPaints(st, 'Top') || borderPaints(st, 'Bottom')) continue;
            const bw = parseFloat(st[`border${side}Width`]); if (bw > 8) continue; const x = side === 'Left' ? r.left : r.right - bw;
            vbars.push({ t: Math.round(r.top - sT), b: Math.round(r.bottom - sT), l: Math.round(x), r: Math.round(x + bw) });
          }
          for (const pe of ['::before', '::after']) {
            const ps = getComputedStyle(el, pe); if (!ps.content || ps.content === 'none' || !/absolute/.test(ps.position) || ps.display === 'none') continue;
            const h = parseFloat(ps.height); const w = parseFloat(ps.width); const c = rgba(ps.backgroundColor);
            if (!(w >= 0.5 && w <= 8) || !(h >= 24) || !c || c.a <= 0.02) continue;
            const top = Number.isFinite(parseFloat(ps.top)) ? r.top + (parseFloat(st.borderTopWidth) || 0) + parseFloat(ps.top) : r.bottom - (parseFloat(ps.bottom) || 0) - h;
            const left = Number.isFinite(parseFloat(ps.left)) ? r.left + (parseFloat(st.borderLeftWidth) || 0) + parseFloat(ps.left) : r.right - (parseFloat(ps.right) || 0) - w;
            vbars.push({ t: Math.round(top - sT), b: Math.round(top + h - sT), l: Math.round(left), r: Math.round(left + w) });
          }
        }
      }
      // 2 Dec 2026 (Wellness Research & Education s3-s5, review sheet "line ... not on the page" x 34): a NATIVE SHAPE
      // 0.5-4px tall (a 1px row line, painted by its svg path fill) is a LINE like the design's <details> border lines
      if (!inBg0 && el !== s && el.tagName.toLowerCase() === 'svg' && el.classList.contains('sqs-shape') && r.width >= 60 && r.height >= 0.5 && r.height <= 4 && opacityUpTo(el, s) > 0.02) {
        // the painted element: a <path> or (Squarespace's rectangle shape) a <rect>; else the svg's own fill
        const pth = el.querySelector('path, rect, polygon, ellipse, circle') ?? el; const pc = rgba(cs(pth).fill); const fo = Number(cs(pth).fillOpacity || 1);
        if (pc && pc.a * fo > 0.02) lines.push({ t: Math.round(r.top - sT), b: Math.round(r.bottom - sT), l: Math.round(r.left), r: Math.round(r.right), c: { ...pc, a: Math.round(pc.a * fo * opacityUpTo(el, s) * 100) / 100 }, u: behind(s, r) });
      }
      // LINES: a thin painted element (a line block's <hr>) or the top / bottom border of a row (the design's dividers)
      if (!inBg0 && el !== s && r.width >= 60 && !/^inline/.test(st.display) && !el.closest('svg') && opacityUpTo(el, s) > 0.02) {
        const op = opacityUpTo(el, s);
        const fl = rgba(st.backgroundColor);
        if (r.height >= 0.5 && r.height <= 4 && st.backgroundImage === 'none' && fl && fl.a > 0.02) { lines.push({ t: Math.round(r.top - sT), b: Math.round(r.bottom - sT), l: Math.round(r.left), r: Math.round(r.right), c: { ...fl, a: Math.round(fl.a * op * 100) / 100 }, u: behind(s, r) }); spillOf(el, r, 'line'); }
        else if (r.height > 4 && !borderPaints(st, 'Left') && !borderPaints(st, 'Right')) {
          for (const side of ['Top', 'Bottom']) {
            if (!borderPaints(st, side)) continue; const bw = parseFloat(st[`border${side}Width`]); if (bw > 4) continue;
            const c = rgba(st[`border${side}Color`]); const y = side === 'Top' ? r.top : r.bottom - bw;
            lines.push({ t: Math.round(y - sT), b: Math.round(y + bw - sT), l: Math.round(r.left), r: Math.round(r.right), c: { ...c, a: Math.round(c.a * op * 100) / 100 }, u: behind(s, { left: r.left, right: r.right, top: y }) });
          }
        }
        // 2 Dec 2026 (Wellness FDA s5, review sheet "line ... MISSING"): a thin line drawn as a ONE-COLOUR background
        // (native-component-css.mjs draws the FAQ list's top line so: linear-gradient(c, c), no-repeat, size 100% 1px,
        // origin content-box) is a line too, at its painted place
        { const m = /^linear-gradient\((rgba?\([^)]*\)),\s*(rgba?\([^)]*\))\)$/.exec(st.backgroundImage);
          if (m && m[1].replace(/\s/g, '') === m[2].replace(/\s/g, '') && /^no-repeat$/.test(st.backgroundRepeat)) {
            const c = rgba(m[1]); const nb = (x) => parseFloat(x) || 0;
            const inset = st.backgroundOrigin === 'content-box' ? ['Top', 'Right', 'Bottom', 'Left'].map((k) => nb(st[`border${k}Width`]) + nb(st[`padding${k}`]))
              : st.backgroundOrigin === 'padding-box' ? ['Top', 'Right', 'Bottom', 'Left'].map((k) => nb(st[`border${k}Width`])) : [0, 0, 0, 0];
            const oL = r.left + inset[3]; const oT = r.top + inset[0]; const oW = r.width - inset[1] - inset[3]; const oH = r.height - inset[0] - inset[2];
            const len = (v, full) => (v === undefined || v === 'auto' ? full : /%$/.test(v) ? (full * parseFloat(v)) / 100 : parseFloat(v));
            const [sw, sh] = st.backgroundSize.split(/\s+/); const lw = len(sw, oW); const lh = len(sh, oH);
            const [bx, by] = st.backgroundPosition.split(/\s+/); const pos = (v, free) => (/%$/.test(v ?? '') ? (free * parseFloat(v)) / 100 : nb(v));
            const x = oL + pos(bx, oW - lw); const y = oT + pos(by, oH - lh);
            if (lh >= 0.5 && lh <= 4 && lw >= 60 && c && c.a > 0.02) lines.push({ t: Math.round(y - sT), b: Math.round(y + lh - sT), l: Math.round(x), r: Math.round(x + lw), c: { ...c, a: Math.round(c.a * op * 100) / 100 }, u: behind(s, { left: x, right: x + lw, top: y }) });
          } }
        // 1 Dec 2026 (Wellness Locations): a thin bar drawn by ::before / ::after (the design's card top bar
        // ".lc-loc::before{height:4px;background:copper}") is a line too; unseen, the built bar (a real element) was
        // paired with the next design line (a plum link underline) and gave a false LINE COLOUR item
        for (const pe of ['::before', '::after']) {
          const ps = getComputedStyle(el, pe);
          if (!ps.content || ps.content === 'none' || !/absolute|fixed/.test(ps.position) || ps.display === 'none') continue;
          const h = parseFloat(ps.height); const w = parseFloat(ps.width); const c = rgba(ps.backgroundColor);
          if (!(h >= 0.5 && h <= 4) || !(w >= 60) || ps.backgroundImage !== 'none' || !c || c.a <= 0.02) continue;
          const bt = parseFloat(st.borderTopWidth) || 0; const bl = parseFloat(st.borderLeftWidth) || 0;
          const top = Number.isFinite(parseFloat(ps.top)) ? r.top + bt + parseFloat(ps.top) : r.bottom - (parseFloat(st.borderBottomWidth) || 0) - (parseFloat(ps.bottom) || 0) - h;
          const left = r.left + bl + (parseFloat(ps.left) || 0);
          lines.push({ t: Math.round(top - sT), b: Math.round(top + h - sT), l: Math.round(left), r: Math.round(left + w), c: { ...c, a: Math.round(c.a * op * Number(ps.opacity) * 100) / 100 } });
        }
      }
      // 2 Dec 2026 (Wellness Research & Education s3-s5): a NATIVE SHAPE paints too (an svg fill, no CSS background):
      // its 1px row lines (native shapes, like the design's <details> border lines) were not content, and the gate
      // measured the space under the last row TITLE: "SPACE BOTTOM design 112px, built 144px" for a section that ends
      // 112.5px under its last line, like the design
      // (before the 2px skip below: a 1px line is thinner)
      if (!inBg0 && el !== s && el.tagName.toLowerCase() === 'svg' && el.classList.contains('sqs-shape') && r.width >= 1 && r.height >= 0.5 && cover(r) < 0.85) boxes.push(rel(r));
      if (r.width < 2 || r.height < 2) continue;
      const cov = cover(r); const inBg = inBg0;
      const tag = el.tagName.toLowerCase();
      if (inBg && tag === 'img' && r.width >= 60 && r.height >= 60 && st.objectFit === 'cover' && el.naturalWidth > 1 && el.naturalHeight > 1) focal.push({ ...focalOf(el, st, r), bg: true }); // 3rd review: the hero's background photo
      // (2 Dec 2026) not a part that draws nothing: Squarespace's own image overlay (.fluidImageOverlay, opacity 0) was a CORNER item
      if (!inBg && el !== s && !['img', 'svg', 'path', 'video', 'picture'].includes(tag) && !el.closest('svg') && parseFloat(st.opacity) > 0.02 && ((rgba(st.backgroundColor)?.a ?? 0) > 0.02 || st.backgroundImage !== 'none')) painted.push({ el, r, st });
      // FILLS (gate batch 2 Dec 2026, EXTRA FILL: a built band rgba(14,42,59,.22) under the hero trust strip, the design's
      // strip has only a 1px border): every painted area - a box's colour / gradient, a native shape's fill, a ::before /
      // ::after panel, a photo - with its colour as seen; a filled part past the section edge is a SPILL
      if (!inBg && el !== s && cov < 0.85 && !el.closest('svg') || (!inBg && tag === 'svg' && el.classList.contains('sqs-shape') && cov < 0.85)) {
        const op = opacityUpTo(el, s); const isShp = tag === 'svg' && el.classList.contains('sqs-shape');
        let c = null; let kind = null;
        if (isShp) { const pth = el.querySelector('path'); const ps = pth ? cs(pth) : null; const fc = ps ? rgba(ps.fill) : null; if (fc && fc.a * Number(ps.fillOpacity ?? 1) * op > 0.02) { c = { ...fc, a: Math.round(fc.a * Number(ps.fillOpacity ?? 1) * op * 100) / 100 }; kind = 'shape'; } }
        else if (['img', 'video'].includes(tag)) kind = 'photo';
        else if (!['svg', 'path', 'picture'].includes(tag)) { const fc = rgba(st.backgroundColor); if ((fc?.a ?? 0) * op > 0.02) { c = { ...fc, a: Math.round(fc.a * op * 100) / 100 }; kind = 'box'; } else if (st.backgroundImage !== 'none') kind = 'image'; }
        if (kind && r.width >= 40 && r.height >= 12 && op > 0.02) { fills.push({ ...rel(r), c, kind }); if (kind !== 'photo') spillOf(el, r, kind); }
        if (!isShp && !['img', 'svg', 'path', 'video', 'picture'].includes(tag)) for (const pe of ['::before', '::after']) {
          const ps = getComputedStyle(el, pe); if (!ps.content || ps.content === 'none' || !/absolute/.test(ps.position) || ps.display === 'none') continue;
          const fc = rgba(ps.backgroundColor); const w = parseFloat(ps.width) || 0; const h = parseFloat(ps.height) || 0;
          if (w < 40 || h < 12 || ((fc?.a ?? 0) <= 0.02 && ps.backgroundImage === 'none')) continue;
          const top = Number.isFinite(parseFloat(ps.top)) ? r.top + parseFloat(ps.top) : r.bottom - (parseFloat(ps.bottom) || 0) - h; const left = Number.isFinite(parseFloat(ps.left)) ? r.left + parseFloat(ps.left) : r.right - (parseFloat(ps.right) || 0) - w;
          fills.push({ t: Math.round(top - sT), b: Math.round(top + h - sT), l: Math.round(left), r: Math.round(left + w), c: (fc?.a ?? 0) > 0.02 ? { ...fc, a: Math.round(fc.a * op * Number(ps.opacity) * 100) / 100 } : null, kind: 'pseudo' });
        }
      }
      // MARKS (gate batch, CONNECTOR SHAPE: Root & Rise s2 coded arrows between stacked boxes): small painted parts
      // without words (a line piece, an arrow head, an icon), with an absolute ::before / ::after of their own
      if (!inBg && el !== s && (tag !== 'svg' ? !el.closest('svg') : !el.parentElement.closest('svg') && !el.classList.contains('sqs-shape')) && r.width <= 60 && r.height <= 80
        && ![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && !el.querySelector('img, video') && !['img', 'video', 'picture'].includes(tag)) {
        const own = tag === 'svg' || paintedStyle(st);
        if (own && opacityUpTo(el, s) > 0.05) marks.push(rel(r));
        for (const pe of ['::before', '::after']) {
          const ps = getComputedStyle(el, pe); if (!ps.content || ps.content === 'none' || !/absolute/.test(ps.position) || ps.display === 'none' || !paintedStyle(ps)) continue;
          const w = (parseFloat(ps.width) || 0) + (parseFloat(ps.borderLeftWidth) || 0) + (parseFloat(ps.borderRightWidth) || 0); const h = (parseFloat(ps.height) || 0) + (parseFloat(ps.borderTopWidth) || 0) + (parseFloat(ps.borderBottomWidth) || 0);
          if (w < 0.5 || h < 0.5) continue;
          const top = Number.isFinite(parseFloat(ps.top)) ? r.top + parseFloat(ps.top) : r.bottom - (parseFloat(ps.bottom) || 0) - h; const left = Number.isFinite(parseFloat(ps.left)) ? r.left + parseFloat(ps.left) : r.right - (parseFloat(ps.right) || 0) - w;
          marks.push({ t: Math.round(top - sT), b: Math.round(top + h - sT), l: Math.round(left), r: Math.round(left + w) });
        }
      }
      if (!inBg && el !== s) {
        const sh = shadowOf(st);
        // SPILL (gate batch): where a parent clips the shadow (overflow), relative to the section top
        if (sh && r.width >= 40 && r.height >= 24 && !/^inline$/.test(st.display)) { const k = clipOf(el); shadows.push({ ...rel(r), css: sh.slice(0, 120), ct: Number.isFinite(k.t) ? Math.round(k.t - sT) : null, cb: Number.isFinite(k.b) ? Math.round(k.b - sT) : null }); }
        // PHOTOS with their corner radius (the photo, or a same-size / smaller frame around it that clips)
        if (tag === 'img' && r.width >= 60 && r.height >= 60 && cov < 0.85) {
          let vr = { l: r.left, t: r.top, r: r.right, b: r.bottom }; let rad = radPx(st, r.width, r.height);
          for (let a = el.parentElement, k = 0; a && a !== s && k < 8; a = a.parentElement, k++) {
            const ar = a.getBoundingClientRect();
            if (ar.width > vr.r - vr.l + 8 || ar.height > vr.b - vr.t + 8) { // a card around the photo
              // (2 Dec 2026, Wellness Integrative Psychiatry s3 / s6) a card that CLIPS (overflow hidden) rounds the photo's
              // corners it touches: the photo shows the card's radius there (the built photo carries it itself)
              const as2 = cs(a);
              if (as2.overflow !== 'visible' || as2.clipPath !== 'none') {
                const near = (p, q) => Math.abs(p - q) <= 3;
                const at = [[near(vr.l, ar.left) && near(vr.t, ar.top), as2.borderTopLeftRadius], [near(vr.r, ar.right) && near(vr.t, ar.top), as2.borderTopRightRadius],
                  [near(vr.r, ar.right) && near(vr.b, ar.bottom), as2.borderBottomRightRadius], [near(vr.l, ar.left) && near(vr.b, ar.bottom), as2.borderBottomLeftRadius]];
                for (const [touch, v] of at) if (touch) rad = Math.max(rad, (parseFloat(v) || 0) - (parseFloat(as2.borderTopWidth) || 0));
              }
              break;
            }
            const as = cs(a);
            if (as.overflow !== 'visible' || as.clipPath !== 'none') { vr = { l: Math.max(vr.l, ar.left), t: Math.max(vr.t, ar.top), r: Math.min(vr.r, ar.right), b: Math.min(vr.b, ar.bottom) }; rad = Math.max(rad, radPx(as, ar.width, ar.height)); }
          }
          const pr = { t: Math.round(vr.t - sT), b: Math.round(vr.b - sT), l: Math.round(vr.l), r: Math.round(vr.r) };
          if (pr.r - pr.l >= 60 && pr.b - pr.t >= 60) { photos.push({ ...pr, rad: Math.round(rad), src: String(el.currentSrc || el.src || '').slice(0, 600),
            // LOADED PHOTO FILE (gate batch, Root & Rise s5: the browser loaded ?format=500w, 473px, for a 906px photo):
            // the loaded file's size, the img box, its fit and the screen's device scale
            // (with a srcset Chrome's naturalWidth is divided by the chosen density, so the file's width is the
            // ?format=NNNw variant, capped at the original's data-image-dimensions; else naturalWidth)
            ...(() => { const fm = /[?&]format=(\d+)w/.exec(el.currentSrc || el.src || ''); const dm = /^(\d+)x(\d+)$/.exec(el.getAttribute('data-image-dimensions') || ''); if (!el.complete || !el.naturalWidth) return { nw: 0, nh: 0 };
              if (fm) { const fw = Math.min(+fm[1], dm ? +dm[1] : Infinity); return { nw: fw, nh: Math.round(fw * (dm ? +dm[2] / +dm[1] : el.naturalHeight / el.naturalWidth)) }; }
              return el.srcset ? { nw: 0, nh: 0 } : { nw: el.naturalWidth, nh: el.naturalHeight }; })(), bw: Math.round(r.width), bh: Math.round(r.height), fit: st.objectFit, dpr: devicePixelRatio,
            // PHOTO COLOUR of the SHOWN part (2 Dec 2026, Wellness Integrative Psychiatry s6: a fresh upload cut to the
            // design's crop was judged against the WHOLE design file: "less saturated 0.41 vs 0.53" for the same view)
            crop: shownPart(el, r, vr, st) }); if (pr.r - pr.l >= 120 && pr.b - pr.t >= 80) cards.push({ ...pr, kind: 'photo', rad: Math.round(rad) }); }
        }
        // FOCAL POINT (2nd review): where a cropped (cover) photo is placed in its frame, in % and the px it can move
        if (tag === 'img' && r.width >= 60 && r.height >= 60 && st.objectFit === 'cover' && el.naturalWidth > 1 && el.naturalHeight > 1) focal.push(focalOf(el, st, r));
        // ICONS (an svg / a small picture) and CIRCLES (a round painted frame: icon tile, number dot)
        const small = (x) => x >= 16 && x <= 160;
        const ir = tag === 'img' ? drawnBox(el, r, st) : r; // a Fit picture: the box it is drawn in
        if (((tag === 'svg' && !el.parentElement.closest('svg') && !el.classList.contains('sqs-shape')) || (tag === 'img' && ir.width <= 120 && ir.height <= 120)) && small(ir.width) && small(ir.height)) icons.push({ ...rel(ir), w: Math.round(ir.width), h: Math.round(ir.height) });
        const isShape = tag === 'svg' && el.classList.contains('sqs-shape');
        if ((isShape || (!['img', 'svg', 'video', 'picture', 'path'].includes(tag) && !el.closest('svg') && paintedStyle(st) && radPx(st, r.width, r.height) >= 0.45 * Math.min(r.width, r.height)))
          && r.width >= 20 && r.height >= 20 && r.width <= 200 && r.height <= 200) circles.push({ ...rel(r), w: Math.round(r.width), h: Math.round(r.height) });
        // CARDS (for the gaps between cards): a painted box, a native shape, a photo (above); 120x80 or more
        if (cov < 0.85 && r.width >= 120 && r.height >= 80 && tag !== 'img' && !/^inline$/.test(st.display)
          && (isShape || (rgba(st.backgroundColor)?.a ?? 0) > 0.02 || st.backgroundImage !== 'none' || ['Top', 'Right', 'Bottom', 'Left'].every((x) => borderPaints(st, x)) || !!shadowOf(st))) cards.push({ ...rel(r), kind: isShape ? 'shape' : 'box', rad: Math.round(isShape ? (parseFloat(/A\s*([\d.]+)/.exec(el.querySelector('path')?.getAttribute('d') ?? '')?.[1] ?? '0') || 0) + (/A/.test(el.querySelector('path')?.getAttribute('d') ?? '') ? 0.5 : 0) : radPx(st, r.width, r.height)), el });
      }
      const isMedia = ['img', 'video', 'iframe', 'picture'].includes(tag) || (tag === 'svg' && !el.parentElement.closest('svg') && r.width >= 24 && r.height >= 24);
      // (2 Dec 2026, Wellness Integrative Psychiatry s5: the design's photo scaled 1.35 inside its clipping frame measured
      // 85px above / under the frame) a picture counts as far as it SHOWS: its rect cut by the parents that clip it
      if (isMedia && !inBg && cov < 0.85 && el !== s) {
        const dr = tag === 'img' ? drawnBox(el, r, st) : r; // a Fit picture counts as far as it is drawn
        let v = { left: dr.left, top: dr.top, right: dr.right, bottom: dr.bottom };
        for (let a = el.parentElement; a && a !== s; a = a.parentElement) { const as = cs(a); if (as.overflow !== 'visible' || as.clipPath !== 'none') { const ar = a.getBoundingClientRect(); v = { left: Math.max(v.left, ar.left), top: Math.max(v.top, ar.top), right: Math.min(v.right, ar.right), bottom: Math.min(v.bottom, ar.bottom) }; } }
        if (v.right > v.left && v.bottom > v.top) media.push(rel({ ...v, width: v.right - v.left, height: v.bottom - v.top }));
      }
      const urlBg = st.backgroundImage.includes('url(');
      if ((['img', 'video'].includes(tag) || urlBg) && opacityUpTo(el, s) > 0.2) photo = Math.max(photo, cov);
      const fill = rgba(st.backgroundColor);
      // BOX AT ITS PAINTED AREA (2 Dec 2026, Wellness FDA s5 390: the native FAQ list paints its lines as a background
      // with background-clip content-box inside its placing padding, 22-368px like the design's list; its border box is
      // 0-390px, so with every answer open it covered 0.90 of the section, was dropped as a "background" and the gate
      // measured the space under the last ANSWER TEXT: "design 72px, built 105px" for a list that ends like the design)
      if (!inBg && el !== s && ((fill && fill.a > 0) || st.backgroundImage !== 'none' || parseFloat(st.borderTopWidth) > 0)) {
        // the area it paints: no border of its own and its background clipped to the content (padding) box
        let pr = r; const nb = (x) => parseFloat(x) || 0;
        if (!['Top', 'Right', 'Bottom', 'Left'].some((k) => nb(st[`border${k}Width`]) > 0) && /content-box/.test(st.backgroundClip ?? '')) {
          const L = r.left + nb(st.paddingLeft); const T = r.top + nb(st.paddingTop); const R = r.right - nb(st.paddingRight); const Bm = r.bottom - nb(st.paddingBottom);
          if (R - L >= 1 && Bm - T >= 1) pr = { left: L, top: T, right: R, bottom: Bm, width: R - L, height: Bm - T };
        }
        if (cover(pr) < 0.85) boxes.push(rel(pr));
      }
      // GRADIENTS: the element and its ::before / ::after (an overlay is often a pseudo element)
      for (const pe of [null, '::before', '::after']) {
        const ps = pe ? getComputedStyle(el, pe) : st;
        if (pe && (!ps.content || ps.content === 'none')) continue;
        if (!ps.backgroundImage.includes('gradient') || /text/.test(`${ps.backgroundClip} ${ps.webkitBackgroundClip}`)) continue;
        let pc = cov;
        if (pe && /absolute|fixed/.test(ps.position)) { const pw = parseFloat(ps.width) || 0; const ph = parseFloat(ps.height) || 0; pc = Math.min(cov, (pw * ph) / area); }
        const small = pc < 0.3; if (small && (r.width < 100 || r.height < 60 || inBg)) continue; // 2nd review: per-card tints too
        grads.push({ ...rel(r), small, css: ps.backgroundImage.slice(0, 900), cov: Math.round(pc * 100) / 100, op: Math.round(opacityUpTo(el, s) * (pe ? Number(ps.opacity) : 1) * 100) / 100, where: `${tag}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/)[0]}` : ''}${pe ?? ''}` });
      }
    }
    // CORNERS (3rd review): a painted part (a card's top bar) at a round card corner whose own corner is squarer than the
    // card's: it sticks out past the curve, unless a parent with that round corner clips it
    const corners = [];
    for (const c of cards.filter((x) => x.rad >= 6)) {
      const C = { l: c.l, r: c.r, t: c.t + sT, b: c.b + sT }; const R = c.rad;
      for (const { el, r, st } of painted) {
        if (el === c.el || (c.el && el.contains(c.el))) continue; // the card itself or a wrapper around it
        if (r.left < C.l - 1 || r.right > C.r + 1 || r.top < C.t - 1 || r.bottom > C.b + 1) continue; // inside the card
        if (r.width >= (C.r - C.l) - 2 && r.height >= (C.b - C.t) - 2) continue; // the card's own fill
        let clipped = false;
        for (let a = el.parentElement; a && a !== s; a = a.parentElement) { const as = cs(a); if (as.overflow !== 'visible' && radPx(as, 1e6, 1e6) >= R - 2) { const ar = a.getBoundingClientRect(); if (Math.abs(ar.left - C.l) <= 3 && Math.abs(ar.right - C.r) <= 3) { clipped = true; break; } } }
        if (clipped) continue;
        const rr = (v, w, h) => { const x = String(v); return x.includes('%') ? (parseFloat(x) / 100) * Math.min(w, h) : parseFloat(x) || 0; };
        const rad = [st.borderTopLeftRadius, st.borderTopRightRadius, st.borderBottomRightRadius, st.borderBottomLeftRadius].map((v) => rr(v, r.width, r.height));
        const f = Math.min(1, r.width / Math.max(1e-6, rad[0] + rad[1]), r.width / Math.max(1e-6, rad[3] + rad[2]), r.height / Math.max(1e-6, rad[0] + rad[3]), r.height / Math.max(1e-6, rad[1] + rad[2]));
        let worst = 0;
        for (const [k, top, left] of [[0, true, true], [1, true, false], [2, false, false], [3, false, true]]) {
          const atSide = left ? r.left <= C.l + 1 : r.right >= C.r - 1; const atEnd = top ? r.top <= C.t + R : r.bottom >= C.b - R; if (!atSide || !atEnd) continue;
          const er = rad[k] * f;
          for (let i = 0.5; i < R; i += 1) {
            const y = top ? C.t + i : C.b - i; if (y < r.top || y > r.bottom) continue;
            const cin = R - Math.sqrt(Math.max(0, R * R - (R - i) ** 2));
            const ey = top ? y - r.top : r.bottom - y; const ein = ey < er ? er - Math.sqrt(Math.max(0, er * er - (er - ey) ** 2)) : 0;
            const edge = left ? (r.left + ein) - C.l : C.r - (r.right - ein);
            worst = Math.max(worst, cin - edge);
          }
        }
        if (worst >= 2) corners.push({ t: Math.round(r.top - sT), b: Math.round(r.bottom - sT), l: Math.round(r.left), r: Math.round(r.right), out: Math.round(worst), cr: Math.round(R) });
      }
    }
    for (const c of cards) delete c.el;
    // the section's own top / bottom HAIRLINE (2nd review: a 1px border at the section top)
    { const ss = cs(s); for (const side of ['Top', 'Bottom']) { if (!borderPaints(ss, side)) continue; const bw = parseFloat(ss[`border${side}Width`]); const c = rgba(ss[`border${side}Color`]); lines.push({ t: side === 'Top' ? 0 : Math.round(q.height - bw), b: side === 'Top' ? Math.round(bw) : Math.round(q.height), l: Math.round(q.left), r: Math.round(q.right), c: { ...c, a: Math.round(c.a * Number(ss.opacity) * 100) / 100 }, edge: side.toLowerCase() }); } }
    // Squarespace's own section background photo and its flat overlay
    const sb = s.querySelector('.section-background');
    const sqsPhoto = !!sb && [...sb.querySelectorAll('img, video')].some((m) => { const r = m.getBoundingClientRect(); return r.width > 2 && r.height > 2 && cs(m).display !== 'none' && cs(m).visibility !== 'hidden'; });
    const ov = sb?.querySelector('.section-background-overlay');
    const overlay = ov ? { color: rgba(cs(ov).backgroundColor), op: Number(cs(ov).opacity) } : null;
    // BLOCKS and their CODE (built pages)
    const code = [];
    if (built) {
      const sentences = (t) => t.split(/(?<=[.!?])["'”’)]*\s+(?=["“'‘(]?[A-Z0-9])/).filter((x) => x.trim().split(/\s+/).filter((y) => /[a-z]/i.test(y)).length >= 2).length;
      const wordsOf = (t) => t.split(/\s+/).filter((y) => /[a-z0-9]/i.test(y)).length;
      for (const fe of s.querySelectorAll('.fe-block')) {
        const r = fe.getBoundingClientRect(); const a = r.width * r.height; if (cs(fe).display === 'none') continue;
        const isCode = !!fe.querySelector('.sqs-block-code');
        const blk = { id: (fe.id || fe.querySelector('[id^="block-"]')?.id || '').split('_').pop(), area: Math.round(a), code: isCode, heading: null, para: null };
        // CODE EMPTY: a code block with real elements (not only <style> / <script>) that draws no pixel, or has no size
        if (isCode) {
          const cont = fe.querySelector('.sqs-code-container') ?? fe.querySelector('.sqs-block-code');
          const els = [...cont.querySelectorAll('*')].filter((e) => !/^(STYLE|SCRIPT|LINK|META|NOSCRIPT|TEMPLATE|BR)$/i.test(e.tagName) && !e.closest('svg defs, template, noscript'));
          if (els.length) blk.empty = r.width < 2 || r.height < 2 || !els.some((e) => paints(e, s));
        }
        // CSS DROPPED (gate batch 2 Dec 2026, Wellness Home builder: ":has()" inside ":has()" is not valid, so the browser
        // dropped the whole card-photo hover rule and the zoom did nothing): every style rule of the code block's <style>
        // whose selector the browser cannot read (querySelector throws; pseudo-elements left out)
        if (isCode) {
          const bad = [];
          for (const se of fe.querySelectorAll('style')) {
            const css = String(se.textContent).replace(/\/\*[\s\S]*?\*\//g, '');
            const walk = (txt) => {
              let i = 0; let start = 0;
              while (i < txt.length) {
                const ch = txt[i];
                if (ch === '{') {
                  const pre = txt.slice(start, i).trim(); let d = 1; let j = i + 1; while (j < txt.length && d) { if (txt[j] === '{') d++; else if (txt[j] === '}') d--; j++; }
                  if (/^@(media|supports|container|layer|document)\b/i.test(pre)) walk(txt.slice(i + 1, j - 1));
                  else if (pre && !pre.startsWith('@')) { const sel = pre.replace(/::?(before|after|placeholder|marker|selection|first-line|first-letter|backdrop|file-selector-button|-webkit-[\w-]+|-moz-[\w-]+)\b(\([^)]*\))?/gi, ''); try { document.querySelector(sel.trim() || '*'); } catch { bad.push(pre.replace(/\s+/g, ' ').slice(0, 90)); } }
                  i = j; start = j; continue;
                }
                if (ch === ';' || ch === '}') start = i + 1;
                i++;
              }
            };
            walk(css);
          }
          if (bad.length) blk.dropped = bad.slice(0, 4);
        }
        if (!a) { if (blk.empty || blk.dropped) code.push(blk); continue; }
        if (isCode) {
          const shown = (e) => { const rr = e.getBoundingClientRect(); return rr.width > 1 && rr.height > 1 && cs(e).visibility !== 'hidden'; };
          const h = [...fe.querySelectorAll('h1, h2, h3, h4, h5, h6')].find((e) => shown(e) && wordsOf(e.textContent) >= 2);
          let big = null; let para = null;
          for (const [el, b] of blocks) {
            if (!fe.contains(el)) continue;
            const t = b.text.replace(/\s+/g, ' ').trim();
            if (!big && parseFloat(cs(el).fontSize) >= 28 && wordsOf(t) >= 3) big = t;
            if (!para && sentences(t) >= 2) para = t;
          }
          blk.heading = (h ? h.textContent.replace(/\s+/g, ' ').trim() : big)?.slice(0, 50) ?? null;
          blk.para = para ? para.slice(0, 60) : null;
        }
        code.push(blk);
      }
    }
    // words and label from the SHOWN texts only (a code block's <style> text is no word of the section)
    const shownH = [...s.querySelectorAll('h1, h2, h3')].find((e) => e.getClientRects().length && cs(e).visibility !== 'hidden');
    const label = ((shownH?.textContent ?? texts[0]?.text ?? '').replace(/\s+/g, ' ').trim()).slice(0, 34);
    const words = [...new Set(texts.map((t) => t.k).join(' ').match(/[a-z]{4,}/g) ?? [])].slice(0, 120);
    // IN-PAGE ANCHORS (gate batch, Wellness About s1: the built #story landed on the rule 228px into its section, the
    // design's at the section top): each link to #id on this page and where its target is in ITS section
    const anchors = [];
    for (const a of s.querySelectorAll('a[href*="#"]')) {
      let u = null; try { u = new URL(a.getAttribute('href'), location.href); } catch { continue; }
      if (!u.hash || u.hash === '#' || u.pathname !== location.pathname) continue;
      const id = decodeURIComponent(u.hash.slice(1)); const tg = document.getElementById(id) ?? document.getElementsByName(id)[0] ?? null;
      const ts = tg ? secs.find((x) => x.contains(tg)) : null;
      anchors.push({ k: a.textContent.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60), text: a.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), id, found: !!tg,
        tsi: ts ? secs.indexOf(ts) : -1, off: ts ? Math.round(tg.getBoundingClientRect().top - ts.getBoundingClientRect().top) : null });
    }
    // CONTROLS that open / close (gate batch, DEAD CONTROL: an open <details> of the design built as a static minus)
    const ctl = s.querySelectorAll('details').length + [...s.querySelectorAll('button[aria-expanded], [role="button"][aria-expanded]')].filter((x) => !x.closest('details')).length;
    // the section's own background colour (EXTRA FILL: a built fill of that colour shows nothing)
    let bg = null; for (const x of [s.querySelector(':scope > .section-background'), s, ...(built ? [] : (() => { const up = []; for (let a = s.parentElement; a; a = a.parentElement) up.push(a); return up; })())].filter(Boolean)) { const c = rgba(cs(x).backgroundColor); if (c && c.a > 0.5) { bg = c; break; } }
    return { h: Math.round(q.height), y: Math.round(q.top + scrollY), bg, vbars, fills, spill, marks, anchors, ctl, label, words, texts, media, boxes, grads, photo: Math.round(photo * 100) / 100, sqsPhoto, overlay, code, shadows, photos, icons, circles, lines, cards, focal, links, corners };
  });
  // SPACE BETWEEN SECTIONS (2 Dec 2026, Wellness Aesthetics review round 1: the design's .close{margin-top:96px}, 64px
  // on phones, lay OUTSIDE both measured sections, so the gate never asked for it and the built provider panel touched
  // the closing band). A design gap between two sections shows the page background: in Squarespace that can only be
  // space at the bottom of the section above, so it is counted into that section's height (gapBelow = its size).
  if (!built) for (let i = 0; i < sections.length - 1; i++) { const g = sections[i + 1].y - (sections[i].y + sections[i].h); if (g > 1) { sections[i].h += g; sections[i].gapBelow = g; } }
  return { width: innerWidth, header, sections };
}

/**
 * Runs IN a blank page: the mean colour { r, g, b }, brightness l (0-255) and saturation s (0-1) of a picture given as
 * a data: URL, drawn 48x48 (gate batch 2 Dec 2026, PHOTO COLOUR).
 */
export async function photoStatsIn(arg) {
  const url = typeof arg === 'string' ? arg : arg.url; const k = typeof arg === 'string' ? null : arg.crop; // k: the shown part (fractions)
  const im = new Image(); im.src = url; await im.decode();
  const c = document.createElement('canvas'); c.width = 48; c.height = 48; const g = c.getContext('2d');
  if (k) { const W = im.naturalWidth; const H = im.naturalHeight; g.drawImage(im, k.x0 * W, k.y0 * H, Math.max(1, (k.x1 - k.x0) * W), Math.max(1, (k.y1 - k.y0) * H), 0, 0, 48, 48); } else g.drawImage(im, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data; let R = 0; let G = 0; let B = 0; let S = 0; let L = 0; let n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 128) continue; const r = d[i]; const gg = d[i + 1]; const b = d[i + 2];
    const mx = Math.max(r, gg, b); const mn = Math.min(r, gg, b);
    R += r; G += gg; B += b; S += mx ? (mx - mn) / mx : 0; L += 0.2126 * r + 0.7152 * gg + 0.0722 * b; n++;
  }
  return n ? { r: Math.round(R / n), g: Math.round(G / n), b: Math.round(B / n), l: Math.round(L / n), s: Math.round((S / n) * 100) / 100 } : null;
}

/**
 * PHOTO COLOUR stats of a picture address (a design file from disk, a built one from the image CDN), only the part the
 * photo SHOWS when crop { x0, y0, x1, y1 } is given (measureSections' photo.crop; 2 Dec 2026), drawn small in a
 * blank page of a clean browser as a data: URL (no cross-origin canvas block); one result per address. Used by the
 * gate run below and by review-page.mjs. Returns statsOf(src) -> { r, g, b, l, s } | null.
 */
export function photoStatsMaker(statPage) {
  const stats = new Map();
  return async (src, crop = null) => {
    const key = crop ? `${src} ${JSON.stringify(crop)}` : src;
    if (stats.has(key)) return stats.get(key);
    let v = null;
    try {
      let buf = null;
      if (src.startsWith('file:')) buf = fs.readFileSync(fileURLToPath(src));
      else if (/^https?:/.test(src)) { const r = await fetch(src, { signal: AbortSignal.timeout(30000) }); if (r.ok) buf = Buffer.from(await r.arrayBuffer()); }
      if (buf && buf.length < 30e6) {
        const mime = buf[0] === 0x89 ? 'image/png' : buf.slice(0, 4).toString() === 'RIFF' ? 'image/webp' : buf.slice(0, 3).toString() === 'GIF' ? 'image/gif' : buf.slice(0, 5).toString().startsWith('<') ? 'image/svg+xml' : 'image/jpeg';
        v = await statPage.evaluate(photoStatsIn, { url: `data:${mime};base64,${buf.toString('base64')}`, crop });
      }
    } catch { v = null; }
    stats.set(key, v); return v;
  };
}

/** Runs IN a page: every picture of the sections has finished loading the file it asked for. */
export function picturesLoaded() { return [...document.querySelectorAll('section img')].every((i) => i.complete || !i.getAttribute('src')); }
/** Runs IN the design page: every control that opens (a <details>, an aria-expanded button) opened. */
export function openDesignControls() {
  for (const x of document.querySelectorAll('details')) x.open = true;
  for (const x of document.querySelectorAll('[aria-expanded="false"]')) if (!x.closest('header, footer')) x.click();
  return true;
}
/**
 * Runs IN the built page: clicks every page control (Squarespace accordion buttons, a summary of a coded <details>)
 * that is closed ('open') or that it opened ('close'), the way a visitor taps it, ONE AT A TIME with a pause (gapMs)
 * after each tap (2 Dec 2026, Wellness Joint s2: a Squarespace accordion ignores a tap while its last item still
 * animates, so six taps in one go opened ONE item and the gate measured an open page no visitor sees: "design 1772px,
 * built 1258px"; with 450 ms between the taps all six open: 1774px). Returns the texts it clicked.
 */
export async function toggleBuiltControls(mode, gapMs = 450) {
  const pause = () => new Promise((r) => setTimeout(r, gapMs));
  const out = [];
  const inPage = (x) => !!x.closest('section[data-section-id]') && !x.closest('header, footer, #footer-sections');
  for (const x of document.querySelectorAll('button[aria-expanded], [role="button"][aria-expanded]')) {
    if (!inPage(x) || x.closest('details')) continue;
    const isOpen = x.getAttribute('aria-expanded') === 'true';
    if (mode === 'open' && !isOpen) { x.dataset.dmToggled = '1'; x.click(); out.push(x.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)); await pause(); }
    // close: tap only what is OPEN now (3 Dec 2026, W5a zz-w5a: an accordion with ONE row open at a time closes row 1
    // when row 2 opens; tapping every opened row again OPENED rows 1 and 2 and left row 3 open: a false DEAD CONTROL).
    // A row that stays open after its tap is still found by stillOpenControls.
    if (mode === 'close' && x.dataset.dmToggled === '1' && isOpen) { x.click(); out.push(x.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)); await pause(); }
  }
  for (const dt of document.querySelectorAll('details')) {
    if (!inPage(dt)) continue; const sm = dt.querySelector('summary'); if (!sm) continue;
    if (mode === 'open' && !dt.open) { dt.dataset.dmToggled = '1'; sm.click(); out.push(sm.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)); await pause(); }
    if (mode === 'close' && dt.dataset.dmToggled === '1') { sm.click(); out.push(sm.textContent.replace(/\s+/g, ' ').trim().slice(0, 40)); await pause(); }
  }
  return out;
}
/** Runs IN the built page after the 'close' taps: the controls that are still open (aria / their panel still shown). */
export function stillOpenControls() {
  const out = [];
  for (const x of document.querySelectorAll('[data-dm-toggled="1"]')) {
    let open = x.tagName === 'DETAILS' ? x.open : x.getAttribute('aria-expanded') === 'true';
    const pid = x.getAttribute?.('aria-controls'); const panel = pid ? document.getElementById(pid) : null;
    if (!open && panel && panel.getBoundingClientRect().height > 4 && getComputedStyle(panel).visibility !== 'hidden') open = true;
    if (open) out.push((x.tagName === 'DETAILS' ? x.querySelector('summary') : x).textContent.replace(/\s+/g, ' ').trim().slice(0, 40));
  }
  return out;
}

// ---------- pure parts (tested) ----------

/** Built sections matched to design sections by their WORDS in page order (Jaccard, LCS). pair[i] = design index or -1. */
export function pairSections(D, B) {
  const sim = (a, b) => { const A = new Set(a.words); const n = b.words.filter((w) => A.has(w)).length; return n / Math.max(1, new Set([...a.words, ...b.words]).size); };
  const S = Array.from({ length: B.length + 1 }, () => new Array(D.length + 1).fill(0));
  for (let i = 1; i <= B.length; i++) for (let j = 1; j <= D.length; j++) S[i][j] = Math.max(S[i - 1][j], S[i][j - 1], S[i - 1][j - 1] + sim(B[i - 1], D[j - 1]));
  const pair = new Array(B.length).fill(-1);
  for (let i = B.length, j = D.length; i > 0 && j > 0;) {
    if (S[i][j] === S[i - 1][j]) i--; else if (S[i][j] === S[i][j - 1]) j--; else { if (sim(B[i - 1], D[j - 1]) > 0.08) pair[i - 1] = j - 1; i--; j--; }
  }
  // 1 Dec 2026 (Wellness Home s4, a photo strip with no text, was "(no matching design section)" and never measured):
  // between two sections paired by words, the sections left over are paired BY ORDER when both sides have as many;
  // otherwise the text-less ones (photo strips, bands) are paired by order among themselves
  const anchors = [[-1, -1], ...pair.map((j, i) => [i, j]).filter(([, j]) => j >= 0), [B.length, D.length]];
  const noWords = (x) => !(x.words ?? []).length;
  for (let k = 0; k + 1 < anchors.length; k++) {
    const [i0, j0] = anchors[k]; const [i1, j1] = anchors[k + 1];
    const bi = []; for (let i = i0 + 1; i < i1; i++) bi.push(i);
    const dj = []; for (let j = j0 + 1; j < j1; j++) dj.push(j);
    if (!bi.length || !dj.length) continue;
    if (bi.length === dj.length) { bi.forEach((i, n) => { pair[i] = dj[n]; }); continue; }
    const bt = bi.filter((i) => noWords(B[i])); const dt = dj.filter((j) => noWords(D[j]));
    if (bt.length && bt.length === dt.length) bt.forEach((i, n) => { pair[i] = dt[n]; });
  }
  return pair;
}

const splitTop = (s) => { const out = []; let depth = 0; let cur = ''; for (const ch of String(s)) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; };
const SIDES = { top: 0, right: 90, bottom: 180, left: 270 };
const angleOf = (a) => {
  let m = /^(-?[\d.]+)(deg|turn|rad|grad)$/.exec(a);
  if (m) { const v = +m[1]; return ((m[2] === 'turn' ? v * 360 : m[2] === 'rad' ? (v * 180) / Math.PI : m[2] === 'grad' ? v * 0.9 : v) % 360 + 360) % 360; }
  m = /^to\s+(.+)$/.exec(a); if (!m) return null;
  const parts = m[1].split(/\s+/).map((x) => SIDES[x]); if (parts.some((x) => x == null)) return null;
  if (parts.length === 1) return parts[0];
  const [v, h] = parts.includes(0) || parts.includes(180) ? [parts.find((x) => x === 0 || x === 180), parts.find((x) => x === 90 || x === 270)] : parts;
  return v === 0 ? (h === 90 ? 45 : 315) : (h === 90 ? 135 : 225);
};
const colourOf = (s) => { const m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\)/.exec(s); if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4] }; if (/^transparent\b/.test(s)) return { r: 0, g: 0, b: 0, a: 0 }; const h = /^#([0-9a-f]{6}|[0-9a-f]{3})\b/i.exec(s); if (h) { const x = h[1].length === 3 ? h[1].split('').map((c) => c + c).join('') : h[1]; return { r: parseInt(x.slice(0, 2), 16), g: parseInt(x.slice(2, 4), 16), b: parseInt(x.slice(4, 6), 16), a: 1 }; } return null; };

/** A computed background-image -> its gradient layers [{ type, angle, stops: [{ c, p }] }] (url() layers left out).
 * box { w, h } (the painted box, px): a stop in px becomes its share of the gradient line (15 Dec 2026, Northwind phone
 * hero: the design's stops at 220px / 370px were read as evenly spread, so a built gradient with the same stops in %
 * was called too strong). Without a box a px stop is spread evenly as before. */
const lineLength = (angle, box) => { const a = (angle * Math.PI) / 180; return Math.abs(box.w * Math.sin(a)) + Math.abs(box.h * Math.cos(a)); };
export const boxOf = (g) => (g && g.r != null && g.l != null && g.b != null && g.t != null ? { w: g.r - g.l, h: g.b - g.t } : null);
export function parseGradients(css, box = null) {
  const out = [];
  for (const layer of splitTop(css)) {
    const m = /^(?:repeating-)?(linear|radial|conic)-gradient\(([\s\S]*)\)$/.exec(layer.trim()); if (!m) continue;
    const args = splitTop(m[2]); let angle = m[1] === 'linear' ? 180 : null;
    if (args.length && !colourOf(args[0])) { const a = m[1] === 'linear' ? angleOf(args[0].trim()) : null; if (a != null) angle = a; args.shift(); }
    const stops = [];
    const len = m[1] === 'linear' && box && box.w > 0 && box.h > 0 ? lineLength(angle, box) : 0;
    for (const a of args) { const c = colourOf(a.trim()); if (!c) continue; const rest = a.replace(/rgba?\([^)]*\)/, ''); const p = /(-?[\d.]+)%/.exec(rest); const px = !p && len ? /(-?[\d.]+)px/.exec(rest) : null; stops.push({ c, p: p ? +p[1] / 100 : px ? Math.min(1, Math.max(0, +px[1] / len)) : null }); }
    if (stops.length < 2) continue;
    if (stops[0].p == null) stops[0].p = 0; if (stops[stops.length - 1].p == null) stops[stops.length - 1].p = 1;
    for (let i = 1; i < stops.length - 1; i++) if (stops[i].p == null) { let j = i; while (stops[j].p == null) j++; for (let k = i; k < j; k++) stops[k].p = stops[i - 1].p + ((stops[j].p - stops[i - 1].p) * (k - i + 1)) / (j - i + 1); }
    out.push({ type: m[1], angle, stops });
  }
  return out;
}
/** The gradient's colour at t (0..1), alpha times op. */
export function sampleGradient(g, t, op = 1) {
  const s = g.stops; let c;
  if (t <= s[0].p) c = s[0].c; else if (t >= s[s.length - 1].p) c = s[s.length - 1].c;
  else { const i = s.findIndex((x) => x.p >= t); const a = s[i - 1]; const b = s[i]; const k = b.p === a.p ? 1 : (t - a.p) / (b.p - a.p); c = { r: a.c.r + (b.c.r - a.c.r) * k, g: a.c.g + (b.c.g - a.c.g) * k, b: a.c.b + (b.c.b - a.c.b) * k, a: a.c.a + (b.c.a - a.c.a) * k }; }
  return { ...c, a: c.a * op };
}
const T = [0, 0.25, 0.5, 0.75, 1];
const angleGap = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
/** Is built gradient b (opacity ob) like design gradient d (opacity od)? -> { ok, why } */
export function gradientsAlike(d, od, b, ob) {
  if (d.type !== b.type) return { ok: false, why: `${b.type} instead of ${d.type}` };
  const colours = (flip) => {
    for (const t of T) {
      const x = sampleGradient(d, t, od); const y = sampleGradient(b, flip ? 1 - t : t, ob);
      if (Math.abs(x.a - y.a) > 0.25) return `strength at ${t * 100}%: alpha ${x.a.toFixed(2)} vs ${y.a.toFixed(2)}`;
      if (x.a >= 0.25 && y.a >= 0.25 && Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b) >= 80) return `colour at ${t * 100}%: rgb(${Math.round(x.r)},${Math.round(x.g)},${Math.round(x.b)}) vs rgb(${Math.round(y.r)},${Math.round(y.g)},${Math.round(y.b)})`;
    }
    return null;
  };
  if (d.type !== 'linear') { const w = colours(false); return w ? { ok: false, why: w } : { ok: true }; }
  const gap = angleGap(d.angle, b.angle);
  if (gap <= 30) { const w = colours(false); return w ? { ok: false, why: w } : { ok: true }; }
  if (Math.abs(gap - 180) <= 30) { const w = colours(true); return w ? { ok: false, why: w } : { ok: true }; }
  return { ok: false, why: `direction ${Math.round(b.angle)}deg instead of ${Math.round(d.angle)}deg` };
}
const a2 = (x) => String(Math.round(x * 100) / 100).replace(/^0\./, '.');
export const describeGradient = (g, op = 1) => { const f = sampleGradient(g, 0, op); const l = sampleGradient(g, 1, op); const c = (x) => `rgba(${Math.round(x.r)},${Math.round(x.g)},${Math.round(x.b)},${a2(x.a)})`; return `${g.type}${g.type === 'linear' ? ` ${Math.round(g.angle)}deg` : ''} ${c(f)} -> ${c(l)}`; };
const maxAlpha = (g, op) => Math.max(...T.map((t) => sampleGradient(g, t, op).a));
const sec = (i, s) => `s${i + 1} "${s.label}"`;

/** GRADIENT and BACKGROUND PHOTO items of one width. */
export function backgroundItems(D, B, pair, width) {
  const out = [];
  const usedD = new Set(pair.filter((j) => j >= 0));
  for (let i = 0; i < B.length; i++) {
    const b = B[i]; const d = D[pair[i]]; if (!d) continue;
    const want = d.grads.filter((g) => g.cov >= 0.5).flatMap((g) => parseGradients(g.css, boxOf(g)).map((x) => ({ x, op: g.op }))).filter(({ x, op }) => maxAlpha(x, op) >= 0.1);
    const have = b.grads.filter((g) => !g.small).flatMap((g) => parseGradients(g.css, boxOf(g)).map((x) => ({ x, op: g.op })));
    for (const { x, op } of want) {
      if (have.some((h) => gradientsAlike(x, op, h.x, h.op).ok)) continue;
      const near = have.map((h) => ({ h, r: gradientsAlike(x, op, h.x, h.op) }));
      const flat = b.overlay?.color && b.overlay.op > 0 && b.overlay.color.a > 0 ? `a flat tint rgb(${b.overlay.color.r},${b.overlay.color.g},${b.overlay.color.b}) at ${a2(b.overlay.op * b.overlay.color.a)}` : null;
      const builtSays = near.length ? `${describeGradient(near[0].h.x, near[0].h.op)} (${near[0].r.why})${flat ? ` + ${flat}` : ''}` : flat ? `only ${flat}, no gradient` : 'no gradient';
      out.push(`GRADIENT MISSING ${width}px ${sec(i, b)}: the design has ${describeGradient(x, op)}; built: ${builtSays}`);
    }
    if ((b.sqsPhoto || b.photo >= 0.8) && d.photo < 0.5) out.push(`BACKGROUND PHOTO ${width}px ${sec(i, b)}: the built section has a photo behind it, the design section has none${d.grads.length ? ' (the design has a gradient / colour there)' : ''}`);
  }
  D.forEach((d, j) => {
    if (usedD.has(j) || !d.grads.some((g) => g.cov >= 0.5)) return;
    out.push(`GRADIENT MISSING ${width}px design section ${j + 1} "${d.label}" (a gradient band) has no matching built section`);
  });
  return out;
}

/**
 * SPACE items of one width: section height, top and bottom space, and the gap between two stacked blocks (the same
 * texts on both pages, nothing between them), each over max(24px, 10%) of the design's value. headerAdd: the
 * design's header height when the built header lies over the first section.
 */
export function spaceItems(D, B, pair, width, { headerAdd = 0, builtOverlay = false } = {}) {
  const out = [];
  const flag = (d, b) => Math.abs(b - d) > spaceLimit(d);
  const sign = (x) => (x > 0 ? `+${x}` : `${x}`);
  // SECTION GAP (owner, 3 Dec 2026, Wellness Hair: the design's 96px between the "Your provider" panel and the closing
  // band was a MARGIN between two sections, in neither section, so no check saw that the built panel touched the band):
  // where the design has empty space BETWEEN two sections, the space from the last block above to the first block below
  // is compared as ONE space (the builder adds it natively with section padding, in either section); that section's
  // SPACE BOTTOM and the next one's SPACE TOP are judged inside it, and their heights may hold the gap
  const sg = sectionGaps(D, B, pair);
  for (const g of sg.items) {
    const de = contentEdges(D[g.j], g.i === 0 && pair[0] === 0 ? headerAdd : 0); const dn = contentEdges(D[g.j + 1]);
    const be = contentEdges(B[g.i]); const bn = contentEdges(B[g.i + 1]);
    if (!de || !dn || !be || !bn) continue;
    const ds = de.bottom + g.d + dn.top; const bs = be.bottom + g.b + bn.top;
    if (Math.abs(bs - ds) > gapLimit(ds)) out.push(`SECTION GAP ${width}px ${sec(g.i, B[g.i])} -> ${sec(g.i + 1, B[g.i + 1])}: the design has ${g.d}px of empty space between the two sections; the space from the last block above to the first block below design ${ds}px, built ${bs}px (${sign(bs - ds)}px)`);
  }
  for (let i = 0; i < B.length; i++) {
    const b = B[i]; let d = D[pair[i]]; if (!d) continue;
    const add = i === 0 && pair[i] === 0 ? headerAdd : 0;
    const ext = contentEdges;
    const dh = d.h + add;
    const room = sg.room.get(i) ?? 0; // a section next to a design gap may hold that gap (its section padding)
    if (flag(dh, b.h) && !(room && b.h > dh && b.h <= dh + room + spaceLimit(dh))) out.push(`SPACE HEIGHT ${width}px ${sec(i, b)}: design ${dh}px${room ? ` (+ up to ${room}px of the design's space between sections)` : ''}, built ${b.h}px (${sign(b.h - dh)}px; allowed ${Math.round(spaceLimit(dh))}px)`);
    const de = ext(d, add); const be = ext(b, 0);
    if (de && be) {
      // 2nd review (1 Dec 2026): the space above / under the content follows the owner's 8px rule like the gaps
      const topOff = !sg.top.has(i) && Math.abs(be.top - de.top) > gapLimit(de.top); const botOff = !sg.bottom.has(i) && Math.abs(be.bottom - de.bottom) > gapLimit(de.bottom);
      if (topOff) out.push(`SPACE TOP ${width}px ${sec(i, b)}: space above the first block design ${de.top}px, built ${be.top}px (${sign(be.top - de.top)}px)`);
      if (botOff) out.push(`SPACE BOTTOM ${width}px ${sec(i, b)}: space under the last block design ${de.bottom}px, built ${be.bottom}px (${sign(be.bottom - de.bottom)}px)`);
      // gate batch 2 Dec 2026 (Locations s1 1440: a band reaching the section edge made both spaces 0 and hid the trust
      // texts -> section end 44 vs 34px): the first / last TEXT to the section edge too, when a box / picture is the edge
      const tx = (s, extra) => (s.texts.length ? { top: Math.min(...s.texts.map((x) => x.t)) + extra, bottom: s.h - Math.max(...s.texts.map((x) => x.b)) } : null);
      const dt = tx(d, add); const bt = tx(b, 0);
      if (dt && bt) {
        if (!topOff && !sg.top.has(i) && (dt.top !== de.top || bt.top !== be.top) && Math.abs(bt.top - dt.top) > gapLimit(dt.top)) out.push(`SPACE TOP ${width}px ${sec(i, b)}: space above the first TEXT design ${dt.top}px, built ${bt.top}px (${sign(bt.top - dt.top)}px; a band / box at the section edge hid it)`);
        if (!botOff && !sg.bottom.has(i) && (dt.bottom !== de.bottom || bt.bottom !== be.bottom) && Math.abs(bt.bottom - dt.bottom) > gapLimit(dt.bottom)) out.push(`SPACE BOTTOM ${width}px ${sec(i, b)}: space under the last TEXT design ${dt.bottom}px, built ${bt.bottom}px (${sign(bt.bottom - dt.bottom)}px; a band / box at the section edge hid it)`);
      }
    }
    if (i === 0 && pair[0] === 0 && builtOverlay) out.push(...heroTopItems(d, b, width, { add }));
    for (const g of gapPairs(d, b)) out.push(`SPACE GAP ${width}px ${sec(i, b)}: "${g.a}" -> "${g.b}" design ${g.d}px, built ${g.x}px (${sign(g.x - g.d)}px)`);
  }
  return out;
}

/**
 * The design's empty space BETWEEN two sections (a margin: the next section starts below the end of this one) for each
 * pair of built sections i, i+1 matched to design sections j, j+1: { items: [{ i, j, d, b }], top, bottom, room }.
 * Only gaps of SECTION_GAP_MIN px and more (smaller ones are rounding).
 */
export const SECTION_GAP_MIN = 8;
export function sectionGaps(D, B, pair) {
  const gapAt = (S, k) => (S[k] && S[k + 1] && Number.isFinite(S[k].y) && Number.isFinite(S[k + 1].y) ? Math.round(S[k + 1].y - S[k].y - S[k].h) : 0);
  const out = { items: [], top: new Set(), bottom: new Set(), room: new Map() };
  for (let i = 0; i + 1 < B.length; i++) {
    const j = pair[i]; if (!(j >= 0) || pair[i + 1] !== j + 1) continue;
    const d = gapAt(D, j); if (d < SECTION_GAP_MIN) continue;
    out.items.push({ i, j, d, b: Math.max(0, gapAt(B, i)) });
    out.bottom.add(i); out.top.add(i + 1);
    out.room.set(i, Math.max(out.room.get(i) ?? 0, d)); out.room.set(i + 1, Math.max(out.room.get(i + 1) ?? 0, d));
  }
  return out;
}

/** The space above the first and under the last content (texts, pictures, boxes) of a section: { top, bottom } or null. */
export function contentEdges(s, extra = 0) { const all = [...s.texts, ...s.media, ...s.boxes]; if (!all.length) return null; return { top: Math.min(...all.map((x) => x.t)) + extra, bottom: s.h - Math.max(...all.map((x) => x.b)) }; }

/** Gaps between stacked blocks that differ: [{ a, b, d, x }]. all (review-page.mjs): every gap, with off = over the limit. */
export function gapPairs(d, b, { all = false } = {}) {
  const used = new Set(); const pairs = [];
  for (const x of b.texts) { const j = d.texts.findIndex((y, n) => !used.has(n) && y.k === x.k); if (j >= 0) { used.add(j); pairs.push([d.texts[j], x]); } }
  const over = (p, q) => Math.min(p.r, q.r) - Math.max(p.l, q.l) > 0;
  const below = (p, q) => q.t >= p.b - 2 && over(p, q);
  // nothing (another text or a picture) starts between p and q in their column
  const clear = (s, p, q) => ![...s.texts, ...s.media].some((z) => z !== p && z !== q && z.t >= p.b - 2 && z.t < q.t - 1 && over(z, p) && over(z, q));
  const out = [];
  for (const [d1, b1] of pairs) {
    const next = pairs.filter(([, b2]) => b2 !== b1 && below(b1, b2)).sort((x, y) => x[1].t - y[1].t)[0];
    if (!next) continue;
    const [d2, b2] = next;
    if (!below(d1, d2) || !clear(b, b1, b2) || !clear(d, d1, d2)) continue;
    const gd = d2.t - d1.b; const gb = b2.t - b1.b;
    const off = Math.abs(gb - gd) > gapLimit(gd);
    if (off || all) out.push({ a: b1.text.slice(0, 30), b: b2.text.slice(0, 30), d: gd, x: gb, ...(all ? { off } : {}) });
  }
  return out;
}

// ---------- THE DETAIL CHECKS (1 Dec 2026 evening) ----------
// A separate reviewer found 17 faults on Wellness Home that the gate had passed with 0: no card / tag shadows, square
// photo corners, buttons and headings on more lines than the design, a quote bar code block that drew nothing, a lotus
// icon half size, a round icon tile that became an oval, icons not lined up with their titles, a card title lower than
// its siblings, a label not level with its chips, card gaps 11px where the design has 18-30px, terracotta 25% dividers
// where the design has navy 12%. Each is now an item at every width the gate measures (1440 and 390).

/** The same texts on both pages (by their words, in order): [[design text, built text], ...]. */
export function textPairs(d, b) {
  const used = new Set(); const out = [];
  // the same words twice in the design (1 Dec 2026, Wellness Regenerative Medicine: the breadcrumb "Regenerative Medicine"
  // over the h1 "Regenerative Medicine"): the NEAREST unused copy, not the first (the h1 was paired with the breadcrumb
  // and reported as a WRAP); one copy -> as before
  const dist = (p, q) => Math.abs((p.t + p.b) / 2 - (q.t + q.b) / 2) + Math.abs((p.l + p.r) / 2 - (q.l + q.r) / 2) / 4;
  // (2 Dec 2026, Wellness Integrative Psychiatry s1: a hero BUTTON "Services & Therapies" and the in-page menu's
  // "Services & Therapies" 130px under it; the built hero is 92px lower under the overlaid header, so the nearest copy
  // of the built button was the design's MENU link: ALIGN / WRAP / TEXT SIZE / LINK COLOUR / HERO TOP items) the same words
  // as many times on both pages: the copies pair in READING ORDER (top to bottom, then left to right)
  const count = (xs, k) => (xs ?? []).filter((z) => z.k === k).length;
  const order = (xs, k) => (xs ?? []).map((z, n) => [z, n]).filter(([z]) => z.k === k).sort((p, q) => (Math.abs(p[0].t - q[0].t) > 12 ? p[0].t - q[0].t : p[0].l - q[0].l));
  for (const x of b.texts ?? []) {
    let j = -1;
    const nd = count(d.texts, x.k);
    if (nd > 1 && nd === count(b.texts, x.k)) { const i = order(b.texts, x.k).findIndex(([z]) => z === x); j = order(d.texts, x.k)[i][1]; if (used.has(j)) j = -1; }
    else (d.texts ?? []).forEach((y, n) => { if (!used.has(n) && y.k === x.k && (j < 0 || dist(y, x) < dist(d.texts[j], x))) j = n; });
    if (j >= 0) { used.add(j); out.push([d.texts[j], x]); }
  }
  return out;
}
const mid = (x) => [(x.l + x.r) / 2, (x.t + x.b) / 2];
/** Greedy nearest pairs of two rect lists (centres within dx / dy): [[a, b], ...]. */
export function pairNearest(A, Bs, { dx, dy }) {
  const cand = [];
  (A ?? []).forEach((a, i) => (Bs ?? []).forEach((b, j) => { const [ax, ay] = mid(a); const [bx, by] = mid(b); const x = Math.abs(ax - bx); const y = Math.abs(ay - by); if (x <= dx && y <= dy) cand.push([x / dx + y / dy, i, j]); }));
  cand.sort((p, q) => p[0] - q[0]);
  const ua = new Set(); const ub = new Set(); const out = [];
  for (const [, i, j] of cand) if (!ua.has(i) && !ub.has(j)) { ua.add(i); ub.add(j); out.push([A[i], Bs[j]]); }
  return out;
}
/** Rects in reading order: rows (tops within 12px), each row left to right. */
export function readingOrder(xs) {
  const rows = []; for (const x of [...(xs ?? [])].sort((p, q) => p.t - q.t)) { const r = rows[rows.length - 1]; if (r && x.t - r[0].t <= 12) r.push(x); else rows.push([x]); }
  return rows.flatMap((r) => r.sort((p, q) => p.l - q.l));
}
/**
 * Parts of the two pages: by reading order when both have as many (a section shifted down 70px kept its icons in
 * order, nearest-pairing mixed them up: Wellness s1 at 390), else greedy nearest.
 */
export function pairParts(A, Bs, lim) {
  if ((A ?? []).length && (A ?? []).length === (Bs ?? []).length) { const b = readingOrder(Bs); return readingOrder(A).map((x, i) => [x, b[i]]); }
  return pairNearest(A, Bs, lim);
}
const inter = (p, q) => Math.max(0, Math.min(p.r, q.r) - Math.max(p.l, q.l)) * Math.max(0, Math.min(p.b, q.b) - Math.max(p.t, q.t));
const areaOf = (p) => Math.max(1, (p.r - p.l) * (p.b - p.t));
const rgbaText = (c) => `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${a2(c.a)})`;
const quoted = (t) => `"${String(t).slice(0, 34)}"`;

/** SHADOW MISSING: a card / tag / photo with a shadow in the design and no shadow at that place on the built page. */
export function shadowItems(d, b, label, width) {
  const miss = (d.shadows ?? []).filter((x) => !(b.shadows ?? []).some((y) => inter({ l: x.l - 40, r: x.r + 40, t: x.t - 80, b: x.b + 80 }, y) > 0.3 * Math.min(areaOf(x), areaOf(y))));
  const by = new Map(); for (const x of miss) by.set(x.css, [...(by.get(x.css) ?? []), x]);
  return [...by].map(([css, xs]) => `SHADOW MISSING ${width}px ${label}: ${xs.length} card(s) / tag(s) / photo(s) have a shadow in the design (${css}), the built page has none there (${xs.map((x) => `${x.r - x.l}x${x.b - x.t} at y${x.t}`).slice(0, 4).join(', ')})`);
}

/** PHOTO CORNERS: a photo's corner radius against the design's (more than 3px off). */
export function photoCornerItems(d, b, label, width) {
  const pairs = pairParts(d.photos, b.photos, { dx: Math.max(60, 0.15 * width), dy: Math.max(120, 0.15 * Math.max(d.h ?? 0, b.h ?? 0)) });
  const by = new Map();
  for (const [x, y] of pairs) if (Math.abs(y.rad - x.rad) > Math.max(DETAIL.radiusOff, 0.25 * x.rad)) { const k = `${y.rad}|${x.rad}`; by.set(k, (by.get(k) ?? 0) + 1); }
  return [...by].map(([k, n]) => { const [br, dr] = k.split('|'); return `PHOTO CORNERS ${width}px ${label}: ${n} photo(s) have ${br}px corners, the design ${dr}px`; });
}

/** The tolerance of the "last choice" proof: a block whose place WITHOUT its Offset is this close to the design's
 * did not need the Offset (owner D6: "only where there is no chance of setting up"; the 8px gap tolerance). */
export const OFFSET_NOT_NEEDED_PX = NATIVE_TOLERANCE.gap;
/** OFFSET NOT NEEDED (W2 B, owner D6): a built text moved by a Design > Transforms Offset (t.off = [x, y] as drawn) whose
 * place without the Offset is within OFFSET_NOT_NEEDED_PX of the design's (top and left): the Offset goes back to 0.
 * Measured, never read from the job's reason. */
export function offsetNotNeededItems(d, b, label, width) {
  const out = [];
  for (const [x, y] of textPairs(d, b)) {
    if (!Array.isArray(y.off)) continue;
    const [ox, oy] = y.off; const dt = Math.abs((y.t - oy) - x.t); const dl = Math.abs((y.l - ox) - x.l);
    if (dt <= OFFSET_NOT_NEEDED_PX && dl <= OFFSET_NOT_NEEDED_PX) out.push(`OFFSET NOT NEEDED ${width}px ${label}: ${quoted(y.text)}${y.blk ? ` [block ${y.blk}]` : ''} has an Offset ${ox}/${oy}px; without it the text is ${Math.round(Math.max(dt, dl))}px from the design's place (accepted up to ${OFFSET_NOT_NEEDED_PX}px) -> set the Offset back to 0 (an Offset is the last choice, owner D6)`);
  }
  return out;
}

/** WRAP: a text or button on MORE lines than in the design (headings, titles, buttons: 1 line more; long texts: 2+ and 25%). */
export function wrapItems(d, b, label, width) {
  const out = [];
  for (const [x, y] of textPairs(d, b)) {
    if (!x.n || !y.n || y.n <= x.n) continue;
    if (x.n > 3 && y.n - x.n < Math.max(2, Math.ceil(0.25 * x.n))) continue;
    out.push(`WRAP ${width}px ${label}: ${y.btn || x.btn ? 'button / link' : 'text'} ${quoted(y.text)} is on ${y.n} lines, the design ${x.n} (built ${y.r - y.l}px wide, design ${x.r - x.l}px)`);
  }
  return out;
}

/** ICON SIZE / ICON SHAPE: an icon off by more than 20% in width or height; a round circle that became an oval. */
// a pill (a tag 125x38 with round ends) is no circle: only frames up to 2:1 (an oval 37x64 still counts)
export const roundish = (xs) => (xs ?? []).filter((x) => x.w / x.h >= 0.5 && x.w / x.h <= 2);
export function iconItems(d, b, label, width) {
  const lim = { dx: Math.max(40, 0.08 * width), dy: Math.max(80, 0.08 * Math.max(d.h ?? 0, b.h ?? 0)) };
  const out = []; const off = (p, q) => Math.abs(q - p) / Math.max(1, p) > DETAIL.iconOff;
  for (const [x, y] of pairParts(roundish(d.circles), roundish(b.circles), lim)) {
    const rd = x.w / x.h; const rb = y.w / y.h;
    if (rd >= 0.85 && rd <= 1.18 && Math.abs(rb / rd - 1) > DETAIL.roundOff) out.push(`ICON SHAPE ${width}px ${label}: a round circle (${x.w}x${x.h} in the design) is an oval ${y.w}x${y.h} on the built page`);
    else if (off(x.w, y.w) || off(x.h, y.h)) out.push(`ICON SIZE ${width}px ${label}: a circle / icon tile is ${y.w}x${y.h}, the design ${x.w}x${x.h} (more than 20% off)`);
  }
  for (const [x, y] of pairParts(d.icons, b.icons, lim)) {
    if (off(x.w, y.w) || off(x.h, y.h)) out.push(`ICON SIZE ${width}px ${label}: an icon is ${y.w}x${y.h}, the design ${x.w}x${x.h} (more than 20% off)`);
  }
  return out;
}

/**
 * ALIGN: parts lined up in the design (the same left edge, stacked within 160px; or level: the same top / middle /
 * bottom side by side) must be lined up on the built page within 6px. Parts: the same texts, icons and circles.
 */
export function alignItems(d, b, label, width) {
  const lim = { dx: Math.max(40, 0.08 * width), dy: Math.max(80, 0.08 * Math.max(d.h ?? 0, b.h ?? 0)) };
  const parts = [
    ...textPairs(d, b).map(([x, y]) => ({ name: quoted(y.text), x, y, text: true, fs: x.fs, left: !/center|right|end/.test(x.ta ?? '') })),
    ...pairParts(roundish(d.circles), roundish(b.circles), lim).map(([x, y]) => ({ name: `circle ${y.w}x${y.h}`, x, y, left: true, icon: true })),
    ...pairParts(d.icons, b.icons, lim).map(([x, y]) => ({ name: `icon ${y.w}x${y.h}`, x, y, left: true, icon: true })),
  ];
  const tol = DETAIL.alignDesign; const out = [];
  const groups = (link, measure) => {
    const up = parts.map((_, i) => i); const find = (i) => (up[i] === i ? i : (up[i] = find(up[i])));
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (link(parts[i], parts[j]) === measure) up[find(i)] = find(j);
    const g = new Map(); parts.forEach((p, i) => { const r = find(i); g.set(r, [...(g.get(r) ?? []), p]); });
    return [...g.values()].filter((x) => x.length > 1);
  };
  const vgap = (p, q) => Math.max(p.t, q.t) - Math.min(p.b, q.b);
  const hgap = (p, q) => Math.max(p.l, q.l) - Math.min(p.r, q.r);
  const leftLink = (p, q) => (p.left && q.left && Math.abs(p.x.l - q.x.l) <= tol && vgap(p.x, q.x) >= -2 && vgap(p.x, q.x) <= 160 ? 'l' : null);
  // level: tops or middles (bottoms matched by chance too often); texts within 20% of the width of each other (the
  // next card's title, a chip beside its label), an icon within 60px of its text (s3 1440: a button and a list title
  // 372px apart were level by chance)
  const M = { t: (r) => r.t, c: (r) => (r.t + r.b) / 2 };
  const levelLink = (p, q) => {
    const g = hgap(p.x, q.x); if (g <= 0 || g > ((p.icon || q.icon) && !(p.icon && q.icon) ? 60 : 0.2 * width)) return null;
    if (p.text && q.text && Math.max(p.fs, q.fs) / Math.max(1, Math.min(p.fs, q.fs)) > 1.3) return null;
    return Object.keys(M).find((m) => Math.abs(M[m](p.x) - M[m](q.x)) <= tol) ?? null;
  };
  const report = (g, val, what) => {
    const v = g.map((p) => val(p.y)); if (Math.max(...v) - Math.min(...v) <= DETAIL.alignTol) return;
    const sorted = [...v].sort((p, q) => p - q); const med = sorted[Math.floor((sorted.length - 1) / 2)];
    const offs = g.map((p, i) => ({ p, o: Math.round(v[i] - med) })).filter((z) => Math.abs(z.o) > DETAIL.alignTol);
    const ref = g.find((p, i) => Math.abs(v[i] - med) <= DETAIL.alignTol) ?? g[0];
    out.push(`ALIGN ${width}px ${label}: ${what} in the design, not on the built page: ${offs.slice(0, 4).map((z) => `${z.p.name} ${z.o > 0 ? '+' : ''}${z.o}px`).join(', ')} against ${ref.name} (allowed ${DETAIL.alignTol}px)`);
  };
  for (const g of groups(leftLink, 'l')) report(g, (r) => r.l, 'the same left edge');
  for (const m of Object.keys(M)) for (const g of groups(levelLink, m)) report(g, M[m], `level (${{ t: 'tops', c: 'middles' }[m]})`);
  return out;
}

/** The outermost cards of a section (a photo inside a card is the card). */
export function outerCards(list) {
  const xs = list ?? []; const inside = (p, q) => p.l >= q.l - 4 && p.r <= q.r + 4 && p.t >= q.t - 4 && p.b <= q.b + 4;
  return xs.filter((p, i) => !xs.some((q, j) => j !== i && inside(p, q) && (!inside(q, p) || j < i)));
}
/** SPACE GAP between cards side by side / stacked (the 8px rule, gapLimit). */
/** The cards of both pages paired: { D, B, pairs }. */
export function cardPairs(d, b, width) {
  const D = outerCards(d.cards); const B = outerCards(b.cards);
  const pairs = D.length === B.length ? readingOrder(D).map((x, i) => [x, readingOrder(B)[i]]) : pairNearest(D, B, { dx: Math.max(60, 0.15 * width), dy: Math.max(120, 0.1 * Math.max(d.h ?? 0, b.h ?? 0)) });
  return { D, B, pairs };
}
export function cardGapItems(d, b, label, width) {
  return cardGapRows(d, b, width).filter((r) => r.off).map((r) => `SPACE GAP ${width}px ${label}: card gap (${r.dir === 'side' ? 'side by side' : 'stacked'}, ${r.size} at y${r.y} -> next) design ${r.d}px, built ${r.x}px (${r.x - r.d > 0 ? '+' : ''}${r.x - r.d}px; allowed ${Math.round(gapLimit(r.d))}px)`);
}
/** Every gap between two cards side by side / stacked (review-page.mjs shows them all): [{ dir, size, y, d, x, off }]. */
export function cardGapRows(d, b, width) {
  const { D, B, pairs } = cardPairs(d, b, width);
  const twin = new Map(pairs);
  const vov = (p, q) => Math.min(p.b, q.b) - Math.max(p.t, q.t); const hov = (p, q) => Math.min(p.r, q.r) - Math.max(p.l, q.l);
  const textBetween = (s, p, q, dir) => (s.texts ?? []).some((z) => (dir === 'side' ? z.l >= p.r - 1 && z.r <= q.l + 1 && vov(z, p) > 0 : z.t >= p.b - 1 && z.b <= q.t + 1 && hov(z, p) > 0 && hov(z, q) > 0));
  const next = (xs, p, dir) => xs.filter((q) => q !== p && (dir === 'side' ? q.l >= p.r - 2 && vov(p, q) >= 0.5 * Math.min(p.b - p.t, q.b - q.t) : q.t >= p.b - 2 && hov(p, q) >= 0.5 * Math.min(p.r - p.l, q.r - q.l)))
    .sort((u, v) => (dir === 'side' ? u.l - v.l : u.t - v.t))[0];
  const out = []; const seen = new Set();
  for (const p of D) for (const dir of ['side', 'stacked']) {
    const q = next(D, p, dir); if (!q) continue;
    const gd = dir === 'side' ? q.l - p.r : q.t - p.b; if (gd > 200 || textBetween(d, p, q, dir)) continue;
    const p2 = twin.get(p); const q2 = twin.get(q); if (!p2 || !q2 || next(B, p2, dir) !== q2) continue;
    const gb = dir === 'side' ? q2.l - p2.r : q2.t - p2.b;
    const key = `${dir}|${dir === 'side' ? q2.l : q2.t}|${gb}`; if (seen.has(key)) continue; seen.add(key); // the same gap once
    out.push({ dir, size: `${p2.r - p2.l}x${p2.b - p2.t}`, y: p2.t, d: gd, x: gb, off: Math.abs(gb - gd) > gapLimit(gd) });
  }
  return out;
}

/**
 * A colour AS SEEN over the section background (13 Dec 2026, alexmorgan: the site kit sets a theme's line colour as a
 * site colour + alpha, e.g. blue at 20% on white = the design's pale #CFE3F1; the check compared the raw blue + alpha
 * with the solid pale colour and called every line OFF). No background known = the colour unchanged.
 */
export function seenOver(c, bg) {
  if (!c || !bg || (c.a ?? 1) >= 0.999) return c;
  const a = c.a ?? 1; const mix = (k) => Math.round(a * c[k] + (1 - a) * bg[k]);
  return { r: mix('r'), g: mix('g'), b: mix('b'), a: 1 };
}
/** LINE COLOUR: a built line (line block, divider) against the nearest design line: colour (RGB 60+) or strength (alpha 0.1+), both as seen over their section background. */
export function lineColourItems(d, b, label, width) {
  const by = new Map();
  for (const y of b.lines ?? []) {
    const near = (d.lines ?? []).filter((x) => Math.min(x.r, y.r) - Math.max(x.l, y.l) > 0 && Math.abs(x.t - y.t) <= Math.max(60, 0.12 * Math.max(d.h ?? 0, b.h ?? 0))).sort((p, q) => Math.abs(p.t - y.t) - Math.abs(q.t - y.t))[0];
    if (!near) continue;
    const x = near.c; const z = y.c; const xs = seenOver(x, near.u ?? d.bg ?? y.u ?? b.bg); const zs = seenOver(z, y.u ?? b.bg ?? near.u ?? d.bg); // behind the line itself, else the section's; one side unmeasured: the other side
    if (Math.hypot(xs.r - zs.r, xs.g - zs.g, xs.b - zs.b) < 60 && Math.abs((xs.a ?? 1) - (zs.a ?? 1)) <= 0.1) continue;
    const k = `${rgbaText(z)}|${rgbaText(x)}`; by.set(k, (by.get(k) ?? 0) + 1);
  }
  return [...by].map(([k, n]) => { const [bc, dc] = k.split('|'); return `LINE COLOUR ${width}px ${label}: ${n} line(s) / divider(s) are ${bc}, the design's ${dc} (colour and strength as seen, opacity included)`; });
}

/** CODE EMPTY: a code block (a coded decoration) that draws nothing (built page). */
export function codeEmptyItems(b, label, width) {
  return (b.code ?? []).filter((x) => x.code && x.empty).map((x) => `CODE EMPTY ${width}px ${label} [${x.id}]: a code block that draws NOTHING (no visible pixel or no size): the coded decoration (bar, line, icon) does not show`);
}

// ---------- THE DETAIL CHECKS, part 2 (1 Dec 2026, the second review: Wellness Regenerative Medicine) ----------
const inside = (p, q, tol = 2) => p.l >= q.l - tol && p.r <= q.r + tol && p.t >= q.t - tol && p.b <= q.b + tol;
const sameRect = (p, q) => Math.abs(p.l - q.l) <= 2 && Math.abs(p.r - q.r) <= 2 && Math.abs(p.t - q.t) <= 2 && Math.abs(p.b - q.b) <= 2;

/**
 * SPACE GAP between an icon / a card and a text stacked above or under it (the lotus -> heading, a note -> the cards
 * below). Text -> text gaps are gapPairs; card -> card gaps are cardGapItems.
 */
export function partGapItems(d, b, label, width) {
  return partGapRows(d, b, width).filter((r) => r.off).map((r) => `SPACE GAP ${width}px ${label}: ${r.a} -> ${r.b} design ${r.d}px, built ${r.x}px (${r.x - r.d > 0 ? '+' : ''}${r.x - r.d}px; allowed ${Math.round(gapLimit(r.d))}px)`);
}
/** Every icon / card / line <-> text gap (review-page.mjs shows them all): [{ a, b, d, x, off }]. */
export function partGapRows(d, b, width) {
  const lim = { dx: Math.max(40, 0.08 * width), dy: Math.max(80, 0.08 * Math.max(d.h ?? 0, b.h ?? 0)) };
  const parts = [
    ...textPairs(d, b).map(([x, y]) => ({ k: 'text', name: quoted(y.text), x, y })),
    ...pairParts(d.icons, b.icons, lim).map(([x, y]) => ({ k: 'icon', name: `icon ${y.w}x${y.h}`, x, y })),
    ...pairParts(roundish(d.circles), roundish(b.circles), lim).map(([x, y]) => ({ k: 'icon', name: `circle ${y.w}x${y.h}`, x, y })), // 3rd review: icon circle -> label
    ...cardPairs(d, b, width).pairs.filter(([, y]) => y).map(([x, y]) => ({ k: 'card', name: `card ${y.r - y.l}x${y.b - y.t}`, x, y })),
    // gate batch 2 Dec 2026: rules and dividers too (rule -> text, heading -> rule, rule -> eyebrow 23 vs 29px)
    ...pairParts(d.lines, b.lines, lim).filter(([, y]) => y).map(([x, y]) => ({ k: 'line', name: `line ${y.r - y.l}px`, x, y })),
  ];
  const hov = (p, q) => Math.min(p.r, q.r) - Math.max(p.l, q.l) > 0;
  const below = (p, q) => q.t >= p.b - 2 && hov(p, q) && !inside(q, p) && !inside(p, q);
  const clear = (s, p, q, side) => ![...(s.texts ?? []), ...(s.media ?? []), ...parts.map((z) => z[side])].some((z) => z !== p && z !== q && !sameRect(z, p) && !sameRect(z, q) && !inside(z, p) && !inside(z, q)
    && z.t >= p.b - 2 && z.t < q.t - 1 && hov(z, p) && hov(z, q));
  const next = (p, side) => parts.filter((q) => q !== p && below(p[side], q[side])).sort((u, v) => u[side].t - v[side].t)[0];
  const out = [];
  for (const p of parts) {
    const q = next(p, 'x'); if (!q || (p.k === 'text' && q.k === 'text') || (p.k === 'card' && q.k === 'card') || (p.k === 'line' && q.k === 'line')) continue;
    if (!clear(d, p.x, q.x, 'x') || next(p, 'y') !== q || !clear(b, p.y, q.y, 'y')) continue;
    const gd = q.x.t - p.x.b; const gb = q.y.t - p.y.b; if (gd > 200) continue;
    out.push({ a: p.name, b: q.name, d: gd, x: gb, off: Math.abs(gb - gd) > gapLimit(gd) });
  }
  return out;
}

/**
 * WHY a text breaks at other words (2 Dec 2026, TEST SITE Quillmoor: the owner kept Squarespace's Fraunces, whose
 * wider cut breaks 2 phone headings at other words on the same number of lines). 'site font' ONLY when nothing but
 * the letters' own widths can be the cause: the same font name, size (the owner's 2px), weight and letter spacing (0.2px), and
 * a built text width at least the design's (2px); else the first thing that differs.
 */
export function lineBreakCause(x, y) {
  if (x.fs == null || y.fs == null || x.cw == null || y.cw == null) return 'not measured';
  if (Math.abs(x.fs - y.fs) > NATIVE_TOLERANCE.text) return `the size (built ${y.fs}px, design ${x.fs}px)`; // the owner's text tolerance (before: 0.5px)
  if (Math.abs((x.ls ?? 0) - (y.ls ?? 0)) > 0.2) return `the letter spacing (built ${y.ls}px, design ${x.ls}px)`;
  if (x.ff && y.ff && x.ff !== y.ff) return `another font (built ${y.ff}, design ${x.ff})`;
  if (x.fw && y.fw && String(x.fw) !== String(y.fw)) return `the weight (built ${y.fw}, design ${x.fw})`;
  if (y.cw < x.cw - 2) return `a narrower text (built ${y.cw}px, design ${x.cw}px)`;
  return `the site font (same size, spacing and font name; text ${y.cw}px wide, design ${x.cw}px)`;
}

/** LINE BREAK: a heading on as many lines as the design, but broken at other words. Ends with "[cause: ...]". */
export function lineBreakItems(d, b, label, width) {
  const out = [];
  for (const [x, y] of textPairs(d, b)) {
    if (!x.lw || !y.lw || x.lw.length !== y.lw.length || x.lw.length < 2 || x.lw.join('|') === y.lw.join('|')) continue;
    if (x.lw.join(' ') !== y.lw.join(' ')) continue; // other words: a parts matter
    out.push(`${`LINE BREAK ${width}px ${label}: ${quoted(y.text)} breaks as "${y.lw.join(' / ')}", the design "${x.lw.join(' / ')}"`.slice(0, 400)} [cause: ${lineBreakCause(x, y)}]`);
  }
  return out;
}

/**
 * CARD PADDING: the space from the card's top to its first text and from its last text to the card's bottom (shape,
 * box or a photo card made of an image block), against the design (8px rule), and the same in repeated cards (cards
 * of one size whose design spaces are equal must match each other within 6px).
 */
/** The cards of both pages with the space above their first / under their last text: [{ x, y, dt, bt, db, bb }]. */
export function cardPaddingRows(d, b, width) {
  const { pairs } = cardPairs(d, b, width); const tp = textPairs(d, b); const rows = [];
  for (const [x, y] of pairs) {
    if (!y) continue;
    const inn = tp.filter(([u, v]) => inside(u, x) && inside(v, y)); if (!inn.length) continue;
    // ft / lt (3 Dec 2026): the built card's first / last text, named in the item so finish-page.mjs nativeComponentSplit
    // can tell a card whose texts are all inside a native accordion (Wellness research-education study boxes)
    const bv = inn.map(([, v]) => v);
    rows.push({ x, y, dt: Math.min(...inn.map(([u]) => u.t)) - x.t, bt: Math.min(...bv.map((v) => v.t)) - y.t, db: x.b - Math.max(...inn.map(([u]) => u.b)), bb: y.b - Math.max(...bv.map((v) => v.b)),
      ft: bv.reduce((p, v) => (v.t < p.t ? v : p)).text, lt: bv.reduce((p, v) => (v.b > p.b ? v : p)).text });
  }
  return rows;
}
export function cardPaddingItems(d, b, label, width) {
  const rows = cardPaddingRows(d, b, width);
  const out = [];
  for (const [dk, bk, what] of [['dt', 'bt', 'space from the card top to its first text'], ['db', 'bb', 'space from its last text to the card bottom']]) {
    const off = rows.filter((r) => Math.abs(r[bk] - r[dk]) > gapLimit(r[dk]));
    // repeated cards: same size (10%) and equal design spaces (2px) -> the built spaces within 6px of each other
    // 2 Dec 2026 (Wellness Healthy Aging s2, every panel open: three white panels 28px and three research cards 49px,
    // built 27 / 49, were "uneven" because the two GROUPS were compared with each other): each card only with its own
    // repeated cards (same size, equal design space)
    const sibOf = (r) => rows.filter((o) => o !== r && Math.abs((o.x.r - o.x.l) - (r.x.r - r.x.l)) <= 0.1 * (r.x.r - r.x.l) && Math.abs((o.x.b - o.x.t) - (r.x.b - r.x.t)) <= 0.1 * (r.x.b - r.x.t) && Math.abs(o[dk] - r[dk]) <= 2);
    const uneven = rows.some((r) => sibOf(r).some((o) => Math.abs(o[bk] - r[bk]) > DETAIL.alignTol));
    if (!off.length && !uneven) continue;
    out.push(`CARD PADDING ${width}px ${label}: ${what}: built ${rows.map((r) => r[bk]).join('/')}px, design ${rows.map((r) => r[dk]).join('/')}px (${rows.length} card(s); allowed ${NATIVE_TOLERANCE.gap}px${uneven ? `; the repeated cards differ from each other by more than ${DETAIL.alignTol}px` : ''}) - card text(s): ${[...new Set(rows.map((r) => r[dk === 'dt' ? 'ft' : 'lt']).filter(Boolean))].map(quoted).join(', ')}`);
  }
  return out;
}

/** GRADIENT MISSING for SMALL gradients (a card's tint, under half the section) at the same place. */
export function smallGradientItems(d, b, label, width) {
  const miss = [];
  for (const g of (d.grads ?? []).filter((z) => z.cov < 0.5 && z.l != null)) {
    const ls = parseGradients(g.css, boxOf(g)).filter((x) => maxAlpha(x, g.op) >= 0.1); if (!ls.length) continue;
    const near = (b.grads ?? []).filter((h) => h.l != null && inter({ l: g.l - 40, r: g.r + 40, t: g.t - 80, b: g.b + 80 }, h) > 0.3 * Math.min(areaOf(g), areaOf(h)));
    const have = near.flatMap((h) => parseGradients(h.css, boxOf(h)).map((x) => ({ x, op: h.op })));
    for (const x of ls) if (!have.some((h) => gradientsAlike(x, g.op, h.x, h.op).ok)) miss.push({ g, x });
  }
  const by = new Map(); for (const m of miss) { const k = describeGradient(m.x, m.g.op); by.set(k, [...(by.get(k) ?? []), m.g]); }
  return [...by].map(([k, gs]) => `GRADIENT MISSING ${width}px ${label}: ${gs.length} small gradient(s) / card tint(s) of the design (${k}) have no like gradient there on the built page (${gs.slice(0, 4).map((g) => `${g.r - g.l}x${g.b - g.t} at y${g.t}`).join(', ')})`);
}

/** TEXT SHADOW: a text with a shadow in the design and none built. */
export function textShadowItems(d, b, label, width) {
  const by = new Map();
  for (const [x, y] of textPairs(d, b)) if (x.tsh && !y.tsh) by.set(x.tsh, [...(by.get(x.tsh) ?? []), y.text]);
  return [...by].map(([css, ts]) => `TEXT SHADOW ${width}px ${label}: ${ts.length} text(s) have a text shadow in the design (${css}), none on the built page: ${ts.slice(0, 5).map(quoted).join(', ')}`);
}

/** UNDERLINE: a text underlined where the design has none, or the other way round. */
export function underlineItems(d, b, label, width) {
  const out = [];
  const lp = []; const used = new Set();
  void used; lp.push(...textPairs({ texts: d.links ?? [] }, { texts: b.links ?? [] })); // (2 Dec 2026) repeated words in reading order
  const pairs = [...lp, ...textPairs(d, b).filter(([x, y]) => !x.btn && !y.btn)].filter(([x, y]) => x.ul != null && y.ul != null && !!x.ul !== !!y.ul);
  const on = pairs.filter(([, y]) => y.ul).map(([, y]) => quoted(y.text)); const off = pairs.filter(([, y]) => !y.ul).map(([, y]) => quoted(y.text));
  if (on.length) out.push(`UNDERLINE ${width}px ${label}: ${on.length} text(s) / link(s) are underlined, the design has no underline: ${on.slice(0, 5).join(', ')}`);
  if (off.length) out.push(`UNDERLINE ${width}px ${label}: ${off.length} text(s) / link(s) have no underline, the design underlines them: ${off.slice(0, 5).join(', ')}`);
  return out;
}

/** HAIRLINE MISSING: the design's line along the section's top / bottom edge (its border) has no built line there. */
export function hairlineItems(d, b, label, width) {
  const out = [];
  for (const x of (d.lines ?? []).filter((z) => z.edge || ((z.t <= 4 || z.b >= (d.h ?? 0) - 4) && z.r - z.l >= 0.8 * width))) {
    const top = x.edge ? x.edge === 'top' : x.t <= 4;
    const ok = (b.lines ?? []).some((y) => y.r - y.l >= 0.5 * width && (top ? y.t <= 24 : y.b >= (b.h ?? 0) - 24));
    if (!ok) out.push(`HAIRLINE MISSING ${width}px ${label}: the design's ${x.b - x.t}px line ${rgbaText(x.c)} along the section ${top ? 'top' : 'bottom'} is missing on the built page`);
  }
  return [...new Set(out)];
}

/** FOCAL POINT: a cropped photo placed differently in its frame (object-position) than in the design: more than 8px. */
export function focalItems(d, b, label, width) {
  const lim = { dx: Math.max(80, 0.2 * width), dy: Math.max(160, 0.2 * Math.max(d.h ?? 0, b.h ?? 0)) };
  const out = [];
  for (const [x, y] of pairParts(d.focal, b.focal, lim)) {
    // the object-position % against the design's, on the axis where the built picture can move (its slack): the same
    // % is the same view, also on pictures / frames of other sizes (Regenerative Medicine cards 50% / 50%; a hero
    // made taller by the header over it, 3rd review)
    const dx = (Math.abs(y.fx - x.fx) / 100) * y.sx; const dy = (Math.abs(y.fy - x.fy) / 100) * y.sy;
    if (Math.max(dx, dy) <= 8) continue;
    out.push(`FOCAL POINT ${width}px ${label}: the photo ${y.r - y.l}x${y.b - y.t} is placed at ${y.fx}% ${y.fy}%, the design ${x.fx}% ${x.fy}%: the picture is about ${Math.round(Math.max(dx, dy))}px off ${dx >= dy ? 'sideways' : 'up / down'}`);
  }
  return out;
}

// ---------- THE DETAIL CHECKS, part 3 (1 Dec 2026, the third review: Wellness Locations & Telehealth) ----------

/** A computed box-shadow / drop-shadow -> its first layer { x, y, blur, spread, c } (null: none / inset). */
export function parseShadow(css) {
  const v = String(css ?? '').trim(); if (!v || v === 'none') return null;
  const inner = /drop-shadow\(([\s\S]*)\)/.exec(v)?.[1] ?? v;
  const layer = splitTop(inner)[0] ?? ''; if (/\binset\b/.test(layer)) return null;
  const c = colourOf((/rgba?\([^)]*\)/.exec(layer) ?? [])[0] ?? '') ?? { r: 0, g: 0, b: 0, a: 1 };
  const n = layer.replace(/rgba?\([^)]*\)/, '').match(/-?[\d.]+(?=px)|(?<![\w.])0(?![\w.])/g)?.map(Number) ?? [];
  return { x: n[0] ?? 0, y: n[1] ?? 0, blur: n[2] ?? 0, spread: n[3] ?? 0, c, drop: /drop-shadow/.test(v) };
}
/**
 * The blur as a box-shadow blur. Gate batch 2 Dec 2026 (Wellness Home s5 name card, 3rd review: "a grey haze along the
 * card's right side"): a drop-shadow() blur is a standard deviation, a box-shadow blur twice that (measured in Chrome:
 * drop-shadow(0 0 20px) reaches 40px, box-shadow 0 0 20px 20px), so the native shape's drop-shadow(0 24px 34px) shows
 * like a box-shadow blur of 68px.
 */
export const boxBlur = (h) => (h.drop ? 2 * h.blur : h.blur);
/** How far a shadow shows past the element: above, below and at the sides (blur + spread - offset). */
export const shadowReach = (h) => ({ up: boxBlur(h) + h.spread - h.y, down: boxBlur(h) + h.spread + h.y, side: boxBlur(h) + h.spread - Math.abs(h.x) });

/**
 * SHADOW SHAPE: a built shadow at the place of the design's that shows where the design's does not (a haze above or at
 * the sides: the native shape shadow drop-shadow(0 18px 40px) against 0 30px 60px -40px "below only"), or drops /
 * blurs very differently.
 */
export function shadowShapeItems(d, b, label, width) {
  const by = new Map();
  for (const x of d.shadows ?? []) {
    // the best match by overlap against the bigger of the two (2 Dec 2026: a small name card over a big portrait took the
    // portrait's shadow, which overlaps its window more in area)
    const near = (b.shadows ?? []).map((y) => ({ y, o: inter({ l: x.l - 40, r: x.r + 40, t: x.t - 80, b: x.b + 80 }, y) })).filter((z) => z.o > 0.3 * Math.min(areaOf(x), areaOf(z.y))).sort((p, q) => q.o / Math.max(areaOf(x), areaOf(q.y)) - p.o / Math.max(areaOf(x), areaOf(p.y)))[0];
    if (!near) continue; // SHADOW MISSING
    const ds = parseShadow(x.css); const bs = parseShadow(near.y.css); if (!ds || !bs) continue;
    const dr = shadowReach(ds); const br = shadowReach(bs); const why = [];
    if (br.up > Math.max(0, dr.up) + 8) why.push(`shows ${Math.round(br.up)}px ABOVE (design ${Math.max(0, Math.round(dr.up))}px)`);
    if (br.side > Math.max(0, dr.side) + 8) why.push(`shows ${Math.round(br.side)}px at the SIDES (design ${Math.max(0, Math.round(dr.side))}px)`);
    if (Math.abs(bs.y - ds.y) > 8) why.push(`drops ${bs.y}px (design ${ds.y}px)`);
    if (Math.abs(boxBlur(bs) - boxBlur(ds)) > Math.max(8, 0.5 * boxBlur(ds))) why.push(`blur ${boxBlur(bs)}px${bs.drop ? ' as a box-shadow (a drop-shadow blur counts twice)' : ''} (design ${boxBlur(ds)}px)`);
    if (!why.length) continue;
    const k = `${x.css} | ${near.y.css} | ${why.join(', ')}`; by.set(k, (by.get(k) ?? 0) + 1);
  }
  return [...by].map(([k, n]) => { const [dc, bc, why] = k.split(' | '); return `SHADOW SHAPE ${width}px ${label}: ${n} shadow(s) ${why}: built ${bc}, design ${dc}`; });
}

/** CORNER: a painted part (a card's top bar) sticking out past a card's round corner with square ends. */
export function cornerItems(d, b, label, width) {
  const bc = b.corners ?? []; if (!bc.length || (d.corners ?? []).length >= bc.length) return [];
  return [`CORNER ${width}px ${label}: ${bc.length} part(s) stick out past a card's ${bc[0].cr}px round corners with square ends (up to ${Math.max(...bc.map((c) => c.out))}px; the design's follow the curve): ${bc.slice(0, 4).map((c) => `${c.r - c.l}x${c.b - c.t} at y${c.t}`).join(', ')}`];
}

/**
 * PLACE IN CARD: a text / button inside a card placed off from the design within that card: the edge it keeps in the
 * design (left, right, or centred) more than 8px off, and a part centred up / down in the design more than 8px off
 * the middle (the telehealth button 38px left and 19px high in its panel).
 */
export function placeInCardItems(d, b, label, width) {
  const { pairs } = cardPairs(d, b, width); const tp = textPairs(d, b); const out = [];
  for (const [x, y] of pairs) {
    if (!y) continue;
    for (const [u, v] of tp) {
      if (!inside(u, x) || !inside(v, y)) continue;
      const why = [];
      const dl = u.l - x.l; const dr = x.r - u.r; const bl = v.l - y.l; const br = y.r - v.r;
      if (Math.abs(dl - dr) <= 4) { const dc = (u.l + u.r) / 2 - (x.l + x.r) / 2; const bcx = (v.l + v.r) / 2 - (y.l + y.r) / 2; if (Math.abs(bcx - dc) > 8) why.push(`${Math.round(Math.abs(bcx - dc))}px off the card's middle sideways (design centred)`); }
      else if (/right|end/.test(u.ta ?? '') || (dr < dl && u.r - u.l < 0.6 * (x.r - x.l))) { if (Math.abs(br - dr) > 8) why.push(`right edge ${Math.round(br)}px inside the card (design ${Math.round(dr)}px)`); }
      else if (Math.abs(bl - dl) > 8) why.push(`left edge ${Math.round(bl)}px inside the card (design ${Math.round(dl)}px)`);
      const dm = (u.t + u.b) / 2 - (x.t + x.b) / 2; const bm = (v.t + v.b) / 2 - (y.t + y.b) / 2;
      if (Math.abs(dm) <= 4 && Math.abs(bm - dm) > 8) why.push(`${Math.round(Math.abs(bm))}px ${bm < 0 ? 'above' : 'under'} the card's middle (design centred)`);
      if (why.length) out.push(`${quoted(v.text)} ${why.join(', ')}`);
    }
  }
  return out.length ? [`PLACE IN CARD ${width}px ${label}: ${out.length} part(s) placed off inside their card: ${out.slice(0, 4).join('; ')}`] : [];
}

/**
 * CARD GAPS: repeated cards (same width, same number of parts) whose gaps between their inner parts differ card to
 * card by more than 6px where the design has them equal (hours -> Book 42 / 27px, design 34 / 34).
 */
export function cardInnerGapItems(d, b, label, width) {
  const { pairs } = cardPairs(d, b, width); const tp = textPairs(d, b);
  const lim = { dx: Math.max(40, 0.08 * width), dy: Math.max(80, 0.08 * Math.max(d.h ?? 0, b.h ?? 0)) };
  const ic = [...pairParts(d.icons, b.icons, lim), ...pairParts(roundish(d.circles), roundish(b.circles), lim)].map(([u, v]) => [u, v, `icon`]);
  const rows = [];
  for (const [x, y] of pairs) {
    if (!y) continue;
    const inn = [...tp.map(([u, v]) => [u, v, quoted(String(v.text).slice(0, 18))]), ...ic].filter(([u, v]) => inside(u, x) && inside(v, y)).sort((p, q) => p[0].t - q[0].t);
    const gaps = []; for (let i = 0; i + 1 < inn.length; i++) { const [u1, v1, n1] = inn[i]; const [u2, v2, n2] = inn[i + 1]; if (u2.t < u1.b - 2 || v2.t < v1.b - 2) { gaps.push(null); continue; } gaps.push({ d: u2.t - u1.b, b: v2.t - v1.b, name: `${n1} -> ${n2}` }); }
    rows.push({ w: x.r - x.l, n: inn.length, gaps });
  }
  const out = [];
  const groups = new Map(); for (const r of rows) { const k = `${r.n}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  for (const g of groups.values()) {
    const sib = g.filter((r) => g.some((o) => o !== r && Math.abs(o.w - r.w) <= 0.1 * r.w)); if (sib.length < 2) continue;
    for (let i = 0; i < sib[0].gaps.length; i++) {
      const gs = sib.map((r) => r.gaps[i]); if (gs.some((z) => !z)) continue;
      const dv = gs.map((z) => z.d); const bv = gs.map((z) => z.b);
      if (Math.max(...dv) - Math.min(...dv) <= 2 && Math.max(...bv) - Math.min(...bv) > DETAIL.alignTol) out.push(`CARD GAPS ${width}px ${label}: the gap ${gs[0].name} differs card to card: built ${bv.join('/')}px, design ${dv.join('/')}px (repeated cards must match within ${DETAIL.alignTol}px)`);
    }
  }
  return out;
}

/** LINK COLOUR and UNDERLINE COLOUR: a link's colour (as seen) and its underline's colour / strength against the design. */
export function linkColourItems(d, b, label, width) {
  const used = new Set(); const pairs = [];
  // (2 Dec 2026) the same words in 2+ links: paired like the texts (reading order when both pages have as many)
  void used; pairs.push(...textPairs({ texts: d.links ?? [] }, { texts: b.links ?? [] }));
  const col = []; const ulc = [];
  for (const [x, y] of pairs) {
    if (x.c && y.c && (Math.hypot(x.c.r - y.c.r, x.c.g - y.c.g, x.c.b - y.c.b) >= 40 || Math.abs(x.c.a - y.c.a) >= 0.1)) col.push(`${quoted(y.text)} ${rgbaText(y.c)} (design ${rgbaText(x.c)})`);
    if (x.ulc && y.ulc && (Math.hypot(x.ulc.r - y.ulc.r, x.ulc.g - y.ulc.g, x.ulc.b - y.ulc.b) >= 60 || Math.abs(x.ulc.a - y.ulc.a) >= 0.15)) ulc.push(`${quoted(y.text)} ${rgbaText(y.ulc)} (design ${rgbaText(x.ulc)})`);
  }
  const out = [];
  if (col.length) out.push(`LINK COLOUR ${width}px ${label}: ${col.length} link(s) in another colour / strength than the design: ${col.slice(0, 4).join(', ')}`);
  if (ulc.length) out.push(`UNDERLINE COLOUR ${width}px ${label}: ${ulc.length} underline(s) in another colour / strength than the design: ${ulc.slice(0, 4).join(', ')}`);
  return out;
}

// ---------- THE DETAILS, part 4: THE GATE BATCH (2 Dec 2026) ----------
// The reviews of 1-2 Dec 2026 (Wellness Regenerative Medicine, Locations & Telehealth, Home: 3-6 rounds each) found
// kinds of faults the gate did not measure. They waited in STATUS.md "GATE CHECK IDEAS" while the gate was frozen and
// are added here in ONE batch. From now on a new idea is added at once BETWEEN pages, never in the middle of a page.
// PHASE 2 (3 Dec 2026, knowledge/CHECKS.md): every place / space limit is the owner's gap tolerance (8px) and every
// block size limit his size tolerance (16px); before: hairEdge 4, rowMid 6, barEnd 4, cardEq 4, ulEnd 4, ulGap 3,
// control end 6 and an unused sizeOff 0.5. spill (2px into the next section) is an OVERLAP (always a fault), not a space.
export const BATCH = { hairEdge: NATIVE_TOLERANCE.gap, heroTop: NATIVE_TOLERANCE.gap, lineEnd: NATIVE_TOLERANCE.gap, rowMid: NATIVE_TOLERANCE.gap, barEnd: NATIVE_TOLERANCE.gap, cardEq: NATIVE_TOLERANCE.gap, cardOff: NATIVE_TOLERANCE.size, spill: 2, ulEnd: NATIVE_TOLERANCE.gap, ulGap: NATIVE_TOLERANCE.gap, ctlEnd: NATIVE_TOLERANCE.gap, lum: 20, sat: 0.1, rgb: 35 };
const vov = (p, q) => Math.min(p.b, q.b) - Math.max(p.t, q.t);
const hgapOf = (p, q) => Math.max(p.l, q.l) - Math.min(p.r, q.r);
const midY = (p) => (p.t + p.b) / 2;
const r1 = (x) => Math.round(x * 10) / 10;
export const partLim = (d, b, width) => ({ dx: Math.max(40, 0.08 * width), dy: Math.max(80, 0.08 * Math.max(d.h ?? 0, b.h ?? 0)) });
/** The section-edge lines of the design (a section border, or a wide line at its top / bottom). */
const edgeLines = (d, width) => (d.lines ?? []).filter((z) => z.edge || ((z.t <= 4 || z.b >= (d.h ?? 0) - 4) && z.r - z.l >= 0.8 * width));

/**
 * HAIRLINE PLACE: the design's line ON a section edge (border-top) built 5-13px inside the section, or drawn ABOVE /
 * below it in the next section (regen s3 13px inside; Home s9 390 5px below, then 5px above the top): the line's
 * distance to the edge against the design's, 4px.
 */
export function hairlinePlaceItems(d, b, label, width) {
  const out = [];
  for (const x of edgeLines(d, width)) {
    const top = x.edge ? x.edge === 'top' : x.t <= 4; const dOff = top ? x.t : (d.h ?? 0) - x.b;
    const off = (y) => (top ? y.t : (b.h ?? 0) - y.b);
    const near = (b.lines ?? []).filter((y) => y.r - y.l >= 0.5 * width && Math.abs(off(y)) <= 24).sort((p, q) => Math.abs(off(p) - dOff) - Math.abs(off(q) - dOff))[0];
    if (!near) continue; // HAIRLINE MISSING
    const bOff = off(near);
    if (Math.abs(bOff - dOff) > BATCH.hairEdge) out.push(`HAIRLINE PLACE ${width}px ${label}: the line along the section ${top ? 'top' : 'bottom'} is ${Math.abs(bOff)}px ${bOff >= 0 ? 'inside' : 'OUTSIDE (in the next section)'} the edge, the design's ${dOff}px (allowed ${BATCH.hairEdge}px)`);
  }
  return [...new Set(out)];
}

/** CARD HEIGHTS: repeated cards (one width, equal design heights) must be equal (4px) and each within 8px of the design. */
export function cardHeightItems(d, b, label, width) {
  const { pairs } = cardPairs(d, b, width); const groups = [];
  for (const [x, y] of pairs) {
    if (!y) continue; const w = x.r - x.l; const h = x.b - x.t;
    const g = groups.find((z) => Math.abs((z[0][0].r - z[0][0].l) - w) <= 0.1 * w && Math.abs((z[0][0].b - z[0][0].t) - h) <= 2);
    if (g) g.push([x, y]); else groups.push([[x, y]]);
  }
  const out = [];
  for (const g of groups.filter((z) => z.length >= 2)) {
    const hd = g.map(([x]) => x.b - x.t); const hb = g.map(([, y]) => y.b - y.t);
    const uneven = Math.max(...hb) - Math.min(...hb) > BATCH.cardEq; const off = hb.some((v, i) => Math.abs(v - hd[i]) > BATCH.cardOff);
    if (uneven || off) out.push(`CARD HEIGHTS ${width}px ${label}: ${g.length} repeated cards are ${hb.join('/')}px tall, the design ${hd.join('/')}px (equal within ${BATCH.cardEq}px, each within ${BATCH.cardOff}px of the design)`);
  }
  return out;
}

/**
 * HERO TOP: under a built header that lies over section 1, every hero part measured from the PAGE TOP against the
 * design (regen 1440: breadcrumb -> kicker 75 vs 87px passed, because SPACE TOP allows 10% of a 200px+ space): 8px.
 * add = the design's header height when the design's header does not lie over its hero.
 */
// Tuned on the finished Locations page: its hero parts drift 6 -> 11px down over 800px while every gap between them
// keeps the rule, which the reviewers passed; so the FIRST part from the page top (8px) and then each gap from one hero
// part to the next (gapLimit), also between parts the text pairing of SPACE GAP leaves out (a breadcrumb built as one
// text: the regen kicker was then never measured).
export function heroTopItems(d, b, width, { add = 0 } = {}) {
  const tp = textPairs(d, b).sort((p, q) => p[0].t - q[0].t || p[0].l - q[0].l); if (!tp.length) return [];
  const out = []; const [x0, y0] = tp[0];
  if (Math.abs(y0.t - (x0.t + add)) > BATCH.heroTop) out.push(`${quoted(y0.text)} starts ${y0.t}px from the page top (design ${x0.t + add}px)`);
  for (let i = 0; i + 1 < tp.length; i++) {
    const [x1, y1] = tp[i]; const nx = tp.slice(i + 1).find(([x2]) => x2.t >= x1.b - 2); if (!nx) continue; const [x2, y2] = nx;
    if (y2.t < y1.b - 2) continue;
    const gd = x2.t - x1.b; const gb = y2.t - y1.b;
    if (Math.abs(gb - gd) > gapLimit(gd)) out.push(`${quoted(y1.text)} -> ${quoted(y2.text)} ${gb}px (design ${gd}px)`);
  }
  return out.length ? [`HERO TOP ${width}px ${sec(0, b)}: under the header the hero parts sit unlike the design, from the page top down: ${[...new Set(out)].slice(0, 4).join(', ')} (first part ${BATCH.heroTop}px; gaps by the gap rule)`] : [];
}

/**
 * EXTRA FILL: a built fill (native shape, a box's colour) where the design has no fill, photo or gradient (the
 * rgba(14,42,59,.22) band under the Home hero trust strip, whose design part has only a 1px border). A fill of the
 * section's own colour or under a photo shows nothing and is left out.
 */
export function extraFillItems(d, b, label, width) {
  const dp = [...(d.fills ?? []), ...(d.grads ?? []).filter((g) => g.l != null), ...(d.photos ?? []), ...(d.cards ?? [])];
  const miss = [];
  for (const f of (b.fills ?? []).filter((z) => (z.kind === 'shape' || z.kind === 'box') && z.c && z.c.a >= 0.04)) {
    if (b.bg && f.c.a >= 0.9 && Math.hypot(f.c.r - b.bg.r, f.c.g - b.bg.g, f.c.b - b.bg.b) < 12) continue;
    // a filler painted in the section gradient's own colour at its place shows nothing (Locations 390: the phone-only
    // last-row filler rgba(14,42,59,.96) = the hero gradient at 100%; the reviewer's pixel rows were flat)
    if (sameAsBackground(b, f) || sameAsBackground(d, f)) continue;
    if ((b.photos ?? []).some((p) => inside(f, p, 4))) continue;
    if (dp.some((x) => x !== f && inter(x, f) >= 0.5 * areaOf(f))) continue;
    miss.push(f);
  }
  return miss.length ? [`EXTRA FILL ${width}px ${label}: ${miss.length} filled part(s) where the design has no fill: ${miss.slice(0, 4).map((f) => `${f.kind} ${rgbaText(f.c)} ${f.r - f.l}x${f.b - f.t} at y${f.t}`).join(', ')}`] : [];
}

/** Is fill f the colour of section s's own gradient (top-down / bottom-up, covering half the section+) at f's height? */
export function sameAsBackground(s, f) {
  for (const g of (s.grads ?? []).filter((z) => z.cov >= 0.5)) {
    for (const x of parseGradients(g.css, boxOf(g))) {
      if (x.type !== 'linear' || ![0, 180].includes(Math.round(x.angle))) continue;
      const k = Math.min(1, Math.max(0, ((f.t + f.b) / 2) / Math.max(1, s.h ?? 1))); const c = sampleGradient(x, x.angle === 180 ? k : 1 - k, g.op);
      if (Math.hypot(c.r - f.c.r, c.g - f.c.g, c.b - f.c.b) < 12 && Math.abs(c.a - f.c.a) <= 0.06) return true;
    }
  }
  return false;
}

/** CSS DROPPED: a code block's style rule the browser drops (its selector cannot be read): the rule does nothing. */
export function cssDroppedItems(b, label, width) {
  return (b.code ?? []).filter((x) => x.dropped?.length).map((x) => `CSS DROPPED ${width}px ${label} [${x.id}]: the browser drops ${x.dropped.length} rule(s) of this code block, so they do nothing: ${x.dropped.map((t) => `"${t}"`).join(', ')}`);
}

/**
 * SPACE GAP side by side (the 4px rule for small gaps also BESIDE each other: Book button -> Get Directions 17 vs 22px):
 * short texts / buttons / links of up to 2 lines in one row, nothing between, a design gap up to 80px.
 */
export function sideGapItems(d, b, label, width) {
  const tp = textPairs(d, b).filter(([x, y]) => (x.n ?? 1) <= 2 && (y.n ?? 1) <= 2);
  const level = (p, q) => vov(p, q) >= 0.5 * Math.min(p.b - p.t, q.b - q.t);
  const between = (s, p, q) => (s.texts ?? []).some((z) => z !== p && z !== q && z.l >= p.r - 1 && z.r <= q.l + 1 && vov(z, p) > 0);
  const out = [];
  for (const [x, y] of tp) {
    const nx = tp.filter(([u]) => u !== x && u.l >= x.r - 1 && level(x, u)).sort((p, q) => p[0].l - q[0].l)[0]; if (!nx) continue;
    const [x2, y2] = nx; const gd = x2.l - x.r; if (gd > 80 || between(d, x, x2)) continue;
    const ny = tp.filter(([, v]) => v !== y && v.l >= y.r - 1 && level(y, v)).sort((p, q) => p[1].l - q[1].l)[0];
    if (!ny || ny[1] !== y2 || between(b, y, y2)) continue;
    const gb = y2.l - y.r;
    if (Math.abs(gb - gd) > gapLimit(gd)) out.push(`SPACE GAP ${width}px ${label}: side by side ${quoted(y.text)} -> ${quoted(y2.text)} design ${gd}px, built ${gb}px (${gb - gd > 0 ? '+' : ''}${gb - gd}px; allowed ${Math.round(gapLimit(gd))}px)`);
  }
  return out;
}

/**
 * UNDERLINE SPAN: the design's link line (a 1px border-bottom 3px under the words AND the arrow) against the built one
 * (a text underline under the words only): its ends against the words / the words + arrow (4px) and, for border lines,
 * its distance under the words (3px).
 */
export function underlineSpanItems(d, b, label, width) {
  const used = new Set(); const out = [];
  const desc = (u) => `${u.r - u.l}px ${u.r >= u.cr - 2 ? 'under the words and the arrow' : 'under the words only'} (${u.kind === 'border' ? 'a line under the link' : 'a text underline'})`;
  for (const y of b.links ?? []) {
    const j = (d.links ?? []).findIndex((x, n) => !used.has(n) && x.k === y.k); if (j < 0) continue; used.add(j);
    const x = d.links[j]; if (!x.us || !y.us) continue;
    const why = [];
    if (Math.abs((y.us.l - y.us.tl) - (x.us.l - x.us.tl)) > BATCH.ulEnd || Math.abs((y.us.r - y.us.cr) - (x.us.r - x.us.cr)) > BATCH.ulEnd) why.push(`runs ${desc(y.us)}, the design ${desc(x.us)}`);
    if (x.us.kind === 'border' && y.us.kind === 'border' && x.us.y != null && y.us.y != null && Math.abs((y.us.y - y.us.tb) - (x.us.y - x.us.tb)) > BATCH.ulGap) why.push(`${r1(y.us.y - y.us.tb)}px under the words (design ${r1(x.us.y - x.us.tb)}px)`);
    if (why.length) out.push(`${quoted(y.text)} ${why.join(', ')}`);
  }
  return out.length ? [`UNDERLINE SPAN ${width}px ${label}: ${out.length} link line(s) unlike the design: ${out.slice(0, 4).join('; ')}`] : [];
}

/** Where a section's parts and shadows paint past its edges: [{ kind, edge, out, t, b }]. */
export function spillOfSection(s) {
  const out = [...(s.spill ?? [])];
  for (const x of s.shadows ?? []) {
    const h = parseShadow(x.css); if (!h) continue;
    const vis = 0.5 * boxBlur(h) + h.spread; // where a box shadow still shows (about 16% of its strength)
    const bot = Math.min(x.b + h.y + vis, x.cb ?? Infinity); const top = Math.max(x.t + h.y - vis, x.ct ?? -Infinity);
    if (bot - (s.h ?? 0) > BATCH.spill) out.push({ kind: 'shadow', edge: 'bottom', out: r1(bot - (s.h ?? 0)), t: x.t, b: x.b, l: x.l, r: x.r });
    if (-top > BATCH.spill) out.push({ kind: 'shadow', edge: 'top', out: r1(-top), t: x.t, b: x.b, l: x.l, r: x.r });
  }
  return out.filter((z) => z.out > BATCH.spill - 0.5);
}
/**
 * SPILL: a built part or shadow that paints past its section's top / bottom into the next section (Home s1: the native
 * trust band 4px into s2; s2 390: the card shadows past the section end), where the design's does not.
 */
export function spillItems(d, b, label, width) {
  const ds = spillOfSection(d);
  const bs = spillOfSection(b).filter((z) => !ds.some((w) => w.kind === z.kind && w.edge === z.edge && w.out >= z.out - 4));
  return bs.length ? [`SPILL ${width}px ${label}: ${bs.length} part(s) / shadow(s) paint past the section edge into the next section: ${bs.slice(0, 4).map((z) => `${z.kind} ${z.r - z.l}x${z.b - z.t} at y${z.t} ${z.out}px past the ${z.edge}`).join(', ')}`] : [];
}

/**
 * ROW CENTRING: a text in a list row against the icon circle of its row (any distance across the row): its middle
 * against the circle's middle like the design, 6px (Home s3: built 9px above the circle centre). Level parts within
 * 60px of each other are ALIGN items already.
 */
export function rowCentringItems(d, b, label, width) {
  const lim = partLim(d, b, width);
  const ic = [...pairParts(roundish(d.circles), roundish(b.circles), lim), ...pairParts(d.icons, b.icons, lim)];
  const out = [];
  for (const [u, v] of textPairs(d, b)) {
    if ((u.n ?? 1) > 3) continue;
    const c = ic.filter(([x]) => vov(u, x) >= 0.5 * Math.min(u.b - u.t, x.b - x.t) && !inside(x, u) && hgapOf(u, x) <= 0.8 * width).sort((p, q) => hgapOf(u, p[0]) - hgapOf(u, q[0]))[0];
    if (!c || !c[1]) continue; const [x, y] = c;
    if (hgapOf(u, x) <= 60 && Math.abs(midY(u) - midY(x)) <= DETAIL.alignDesign) continue; // ALIGN
    const dd = midY(u) - midY(x); const db = midY(v) - midY(y);
    if (Math.abs(db - dd) > BATCH.rowMid) out.push(`${quoted(v.text)} ${r1(Math.abs(db))}px ${db < 0 ? 'above' : 'under'} the circle's middle (design ${r1(Math.abs(dd))}px ${dd < 0 ? 'above' : 'under'})`);
  }
  return out.length ? [`ROW CENTRING ${width}px ${label}: ${out.length} text(s) not centred on their row's icon / circle like the design: ${out.slice(0, 4).join('; ')} (allowed ${BATCH.rowMid}px)`] : [];
}

/**
 * DECORATION LENGTH: a bar beside a text (a quote bar) starts and ends with its text and keeps its gap like the
 * design (Home s5 390: the bar starts 4px BELOW the first line, the design 4px above; it runs 16px past the last line,
 * the design 6px; earlier 13px from the text, the design 28).
 */
export function decorationItems(d, b, label, width) {
  const tw = new Map(textPairs(d, b)); const out = [];
  const lim = { dx: Math.max(60, 0.1 * width), dy: Math.max(120, 0.1 * Math.max(d.h ?? 0, b.h ?? 0)) };
  for (const [x, y] of pairParts(d.vbars, b.vbars, lim)) {
    if (!y) continue;
    const right = (d.texts ?? []).filter((z) => vov(z, x) > 0 && z.l >= x.r - 2 && z.l - x.r <= 80);
    const left = (d.texts ?? []).filter((z) => vov(z, x) > 0 && z.r <= x.l + 2 && x.l - z.r <= 80);
    const side = right.length ? 'right' : 'left'; const dt = right.length ? right : left; if (!dt.length) continue;
    const bt = dt.map((z) => tw.get(z)); if (bt.some((z) => !z)) continue;
    const U = (zs) => ({ t: Math.min(...zs.map((z) => z.t)), b: Math.max(...zs.map((z) => z.b)), l: Math.min(...zs.map((z) => z.l)), r: Math.max(...zs.map((z) => z.r)) });
    const du = U(dt); const bu = U(bt);
    const gap = (bar, u) => (side === 'right' ? u.l - bar.r : bar.l - u.r);
    const why = [];
    if (Math.abs((y.t - bu.t) - (x.t - du.t)) > BATCH.barEnd) why.push(`starts ${Math.abs(y.t - bu.t)}px ${y.t > bu.t ? 'below' : 'above'} the text's first line (design ${Math.abs(x.t - du.t)}px ${x.t > du.t ? 'below' : 'above'})`);
    if (Math.abs((y.b - bu.b) - (x.b - du.b)) > BATCH.barEnd) why.push(`ends ${Math.abs(y.b - bu.b)}px ${y.b > bu.b ? 'past' : 'before'} the text's last line (design ${Math.abs(x.b - du.b)}px ${x.b > du.b ? 'past' : 'before'})`);
    if (Math.abs(gap(y, bu) - gap(x, du)) > gapLimit(gap(x, du))) why.push(`${gap(y, bu)}px from the text (design ${gap(x, du)}px)`);
    if (why.length) out.push(`the ${y.b - y.t}px bar beside ${quoted(bt[0].text)} ${why.join(', ')}`);
  }
  return out.length ? [`DECORATION LENGTH ${width}px ${label}: ${out.slice(0, 3).join('; ')}`] : [];
}

/** TEXT SIZE: the size of a text against the design's, exact (only rounding, 0.5px): 22.6 vs 24, 15 vs 16, 13 vs 14px. */
export function textSizeItems(d, b, label, width) {
  const off = textPairs(d, b).map(([x, y]) => ({ y, ds: x.fsx ?? x.fs, bs: y.fsx ?? y.fs })).filter((z) => z.ds && z.bs && Math.abs(z.bs - z.ds) > NATIVE_TOLERANCE.text);
  return off.length ? [`TEXT SIZE ${width}px ${label}: ${off.length} text(s) more than ${NATIVE_TOLERANCE.text}px from the design's size (the owner accepts up to ${NATIVE_TOLERANCE.text}px natively): ${off.slice(0, 5).map((z) => `${quoted(z.y.text)} ${z.bs}px (design ${z.ds}px)`).join(', ')}`] : [];
}

/**
 * PHOTO COLOUR: a photo's colours against the design's photo at that place (a "sharp copy" came out much brighter and
 * more orange: Wellness Brain & Body): mean brightness 20 (of 255), saturation 0.1, or mean colour 35 apart.
 */
export function photoColourItems(d, b, label, width) {
  const out = [];
  for (const [x, y] of pairParts(d.photos, b.photos, { dx: Math.max(60, 0.15 * width), dy: Math.max(120, 0.15 * Math.max(d.h ?? 0, b.h ?? 0)) })) {
    if (!x?.pc || !y?.pc) continue; const p = x.pc; const q = y.pc;
    const why = [];
    if (Math.abs(q.l - p.l) > BATCH.lum) why.push(`${q.l > p.l ? 'brighter' : 'darker'} (${q.l} vs ${p.l})`);
    if (Math.abs(q.s - p.s) > BATCH.sat) why.push(`${q.s > p.s ? 'more' : 'less'} saturated (${q.s} vs ${p.s})`);
    if (!why.length && Math.hypot(q.r - p.r, q.g - p.g, q.b - p.b) > BATCH.rgb) why.push(`another colour (mean rgb(${q.r},${q.g},${q.b}) vs rgb(${p.r},${p.g},${p.b}))`);
    if (why.length) out.push(`the photo ${y.r - y.l}x${y.b - y.t} at y${y.t} is ${why.join(', ')}`);
  }
  return out.length ? [`PHOTO COLOUR ${width}px ${label}: ${out.length} photo(s) unlike the design's colours: ${out.slice(0, 3).join('; ')}`] : [];
}

/**
 * LINE LENGTH: a divider / rule reaches as far as the design's: its left and right ends within 8px (Home s3: the row
 * lines end at x1349, the design's x1360, so the arrow circles stick out past the line ends).
 */
export function lineLengthItems(d, b, label, width) {
  const out = [];
  for (const [x, y] of pairParts(d.lines, b.lines, partLim(d, b, width))) {
    if (!y) continue;
    const dl = y.l - x.l; const dr = y.r - x.r;
    if (Math.abs(dl) > BATCH.lineEnd || Math.abs(dr) > BATCH.lineEnd) out.push(`the line at y${y.t} runs x${y.l}-${y.r}, the design x${x.l}-${x.r}`);
  }
  return out.length ? [`LINE LENGTH ${width}px ${label}: ${out.length} line(s) / divider(s) end elsewhere than the design's (${BATCH.lineEnd}px): ${out.slice(0, 4).join('; ')}`] : [];
}

// ----- the gate batch, Root & Rise review (2 Dec 2026 07:38) -----
/** How many file pixels per CSS pixel... inverted: CSS px drawn per file px times the screen's device scale. */
export function photoStretch(p) {
  if (!(p?.nw > 0 && p?.nh > 0 && p?.bw > 0 && p?.bh > 0)) return null;
  const sx = p.bw / p.nw; const sy = p.bh / p.nh;
  const k = p.fit === 'contain' || p.fit === 'scale-down' ? Math.min(sx, sy) : Math.max(sx, sy); // cover / fill
  return k * (p.dpr || 1);
}
/**
 * LOADED PHOTO FILE: the file the browser really loads (Squarespace's ?format=500w variant) against the size it is
 * DRAWN at times the screen's device scale (Root & Rise s5 1440: 473px for 906px, x1.9, soft; About s5: 750px x1.75).
 * photo-sharpness.mjs judged only the original. More than x1.15 is an item (the design's own photo stretched as much
 * is left out).
 */
export function loadedPhotoItems(d, b, label, width) {
  const tw = new Map(pairParts(d.photos, b.photos, { dx: Math.max(60, 0.15 * width), dy: Math.max(120, 0.15 * Math.max(d.h ?? 0, b.h ?? 0)) }).map(([x, y]) => [y, x]));
  const out = [];
  for (const y of b.photos ?? []) {
    const k = photoStretch(y); if (!k || k <= 1.15) continue;
    const kd = photoStretch(tw.get(y)); if (kd && kd >= k - 0.1) continue;
    out.push(`a ${y.nw}px file${/format=(\w+)/.exec(y.src ?? '')?.[1] ? ` (?format=${/format=(\w+)/.exec(y.src)[1]})` : ''} drawn ${y.r - y.l}x${y.b - y.t} at y${y.t}: stretched x${Math.round(k * 100) / 100}`);
  }
  return out.length ? [`LOADED PHOTO FILE ${width}px ${label}: ${out.length} photo(s) loaded too small for the size they are drawn at (soft): ${out.slice(0, 3).join('; ')}`] : [];
}

/** The fill of a card: the coloured fill with the card's own box (3px). */
const fillOf = (s, c) => (s.fills ?? []).filter((f) => f.c && Math.abs(f.l - c.l) <= 3 && Math.abs(f.r - c.r) <= 3 && Math.abs(f.t - c.t) <= 3 && Math.abs(f.b - c.b) <= 3).sort((p, q) => q.c.a - p.c.a)[0]?.c ?? null;
/** CARD FILL COLOUR: a card / shape fill against the design card's (Root & Rise s2: #1D2E38 vs #0E2A3B, visibly greyer). */
export function cardFillItems(d, b, label, width) {
  const out = [];
  for (const [x, y] of cardPairs(d, b, width).pairs) {
    if (!y) continue; const p = fillOf(d, x); const q = fillOf(b, y); if (!p || !q) continue;
    if (Math.hypot(p.r - q.r, p.g - q.g, p.b - q.b) >= 12 || Math.abs(p.a - q.a) >= 0.08) out.push(`card ${y.r - y.l}x${y.b - y.t} at y${y.t} is ${rgbaText(q)} (design ${rgbaText(p)})`);
  }
  return out.length ? [`CARD FILL COLOUR ${width}px ${label}: ${out.length} card(s) in another colour than the design: ${[...new Set(out)].slice(0, 4).join(', ')}`] : [];
}

/**
 * CONNECTOR SHAPE: the drawing between two stacked cards (a 20px line + a 7px head in the design) against the built one
 * (14px arrow icons; a head on the last connector where the design has a plain line): its size, 4px.
 */
export function connectorItems(d, b, label, width) {
  const { D, pairs } = cardPairs(d, b, width); const twin = new Map(pairs);
  const hov = (p, q) => Math.min(p.r, q.r) - Math.max(p.l, q.l);
  const next = (xs, p) => xs.filter((q) => q !== p && q.t >= p.b - 2 && hov(p, q) >= 0.5 * Math.min(p.r - p.l, q.r - q.l)).sort((u, v) => u.t - v.t)[0];
  const band = (s, p, q) => { const ms = (s.marks ?? []).filter((m) => m.t >= p.b - 2 && m.b <= q.t + 2 && hov(m, p) > 0 && hov(m, q) > 0); return ms.length ? { t: Math.min(...ms.map((m) => m.t)), b: Math.max(...ms.map((m) => m.b)), l: Math.min(...ms.map((m) => m.l)), r: Math.max(...ms.map((m) => m.r)), n: ms.length } : null; };
  const B = outerCards(b.cards); const out = [];
  for (const p of D) {
    const q = next(D, p); if (!q || q.t - p.b > 160) continue;
    const p2 = twin.get(p); const q2 = twin.get(q); if (!p2 || !q2 || next(B, p2) !== q2) continue;
    const u = band(d, p, q); const v = band(b, p2, q2); if (!u && !v) continue;
    const sz = (z) => (z ? `${z.r - z.l}x${z.b - z.t}` : 'nothing');
    // phase 2 (3 Dec 2026): a connector's length is a line length, the owner's 8px (BATCH.lineEnd; before: 4px)
    if (!u || !v || Math.abs((v.b - v.t) - (u.b - u.t)) > BATCH.lineEnd || Math.abs((v.r - v.l) - (u.r - u.l)) > BATCH.lineEnd) out.push(`between the cards at y${p2.b}: built ${sz(v)}, design ${sz(u)}`);
  }
  return out.length ? [`CONNECTOR SHAPE ${width}px ${label}: ${out.length} connector(s) / arrow(s) between cards unlike the design (length and head, ${BATCH.lineEnd}px): ${out.slice(0, 4).join('; ')}`] : [];
}

/**
 * SHADOW HELPER REACH: a separate shadow box under a photo / card must end with the part (Root & Rise s5: 17px below
 * the photo, a pale strip). A built shadow box inside the part's width that reaches past its top / bottom by 3px+.
 */
export function shadowBoxItems(d, b, label, width) {
  const parts = [...(b.photos ?? []), ...(b.cards ?? [])]; const out = [];
  // a shadowed box that CARRIES WORDS is a card, not a shadow helper (14 Dec 2026, a new site's quote card laid over
  // the lower part of its photo on the phone, both full width: "ends 210px past the part")
  const carries = (y) => (b.texts ?? []).some((t) => t.l >= y.l - 2 && t.r <= y.r + 2 && t.t >= y.t - 2 && t.b <= y.b + 2);
  for (const y of b.shadows ?? []) {
    if (carries(y)) continue;
    const p = parts.filter((z) => !sameRect(z, y) && Math.abs(z.l - y.l) <= 6 && Math.abs(z.r - y.r) <= 6 && vov(z, y) > 0 && (z.b - z.t) >= 0.5 * (y.b - y.t)).sort((u, v) => vov(v, y) - vov(u, y))[0];
    if (!p) continue; const past = Math.max(y.b - p.b, p.t - y.t);
    if (past > 3) out.push(`the shadow box ${y.r - y.l}x${y.b - y.t} at y${y.t} ends ${past}px past the part ${p.r - p.l}x${p.b - p.t}`);
  }
  return out.length ? [`SHADOW HELPER REACH ${width}px ${label}: ${[...new Set(out)].slice(0, 3).join('; ')} (it must end with the part)`] : [];
}

/**
 * FOCAL POINT by the picture's CONTENT: where the design's frame middle falls in the picture, and where that picture
 * point is DRAWN on the built page (Root & Rise s1: the built hero 901px tall vs 808 also covers the header, so the
 * same 50% shows the picture ~55px higher). More than max(24px, 5% of the frame).
 */
export function focalContentItems(d, b, label, width) {
  const out = [];
  for (const [x, y] of pairParts(d.focal, b.focal, { dx: Math.max(80, 0.2 * width), dy: Math.max(160, 0.2 * Math.max(d.h ?? 0, b.h ?? 0)) })) {
    if (!y || x.r - x.l < 300) continue;
    // 2 Dec 2026 (Wellness About s5): a built picture of ANOTHER aspect ratio is another cut of the photo (a fresh upload
    // cut to the design's own crop so Squarespace loads a sharp variant): its % places cannot be compared with the
    // design picture's, so the content check is left out (the plain FOCAL POINT, LOADED PHOTO FILE, PHOTO COLOUR stay)
    if (x.ar && y.ar && Math.abs(y.ar / x.ar - 1) > 0.05) continue;
    if (Math.max((Math.abs(y.fx - x.fx) / 100) * y.sx, (Math.abs(y.fy - x.fy) / 100) * y.sy) > 8) continue; // FOCAL POINT says it
    const geo = (z) => ({ l: z.l - (z.fx / 100) * z.sx, t: z.t - (z.fy / 100) * z.sy, w: z.r - z.l + z.sx, h: z.b - z.t + z.sy });
    const gd = geo(x); const gb = geo(y); const cx = (x.l + x.r) / 2; const cy = (x.t + x.b) / 2;
    const px = (cx - gd.l) / gd.w; const py = (cy - gd.t) / gd.h;
    const dx = gb.l + px * gb.w - cx; const dy = gb.t + py * gb.h - cy;
    const lim = Math.max(24, 0.05 * (y.b - y.t));
    if (Math.max(Math.abs(dx), Math.abs(dy)) > lim) out.push(`FOCAL POINT ${width}px ${label}: the photo ${y.r - y.l}x${y.b - y.t} shows its picture about ${Math.round(Math.abs(Math.abs(dy) >= Math.abs(dx) ? dy : dx))}px ${Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? 'higher' : 'lower') : (dx < 0 ? 'more left' : 'more right')} than the design (same object-position ${y.fx}% ${y.fy}%, another frame: judge it by the content)`);
  }
  return out;
}

// ----- the gate batch, About review (2 Dec 2026 07:41) -----
/** IN-PAGE ANCHOR: a link to #id lands where the design's does (its target's place in its section, 8px). */
export function anchorItems(d, b, label, width, { D = null, B = null, pair = null } = {}) {
  const used = new Set(); const out = [];
  for (const y of b.anchors ?? []) {
    const j = (d.anchors ?? []).findIndex((x, n) => !used.has(n) && x.k === y.k); if (j < 0) continue; used.add(j); const x = d.anchors[j];
    if (!x.found) continue;
    if (!y.found) { out.push(`${quoted(y.text)} -> #${y.id}: no such target on the built page`); continue; }
    if (pair && B && D && x.tsi >= 0 && y.tsi >= 0 && pair[y.tsi] !== x.tsi) { out.push(`${quoted(y.text)} -> #${y.id} lands in another section (s${y.tsi + 1})`); continue; }
    if (Math.abs(y.off - x.off) > 8) out.push(`${quoted(y.text)} -> #${y.id} lands ${y.off}px into its section (design ${x.off}px)`);
  }
  return out.length ? [`IN-PAGE ANCHOR ${width}px ${label}: ${out.slice(0, 3).join('; ')}`] : [];
}
/** DEAD CONTROL: the design's section has controls that open / close (details) the built one does not have. */
export function deadControlItems(d, b, label, width) {
  return (d.ctl ?? 0) > (b.ctl ?? 0) ? [`DEAD CONTROL ${width}px ${label}: the design has ${d.ctl} control(s) that open / close (a <details> row, a +/- button), the built section ${b.ctl ?? 0}: a static title / minus does nothing`] : [];
}
/**
 * CONTROL PAST ITS LINE: a +/- circle or icon at the end of a row line sits inside the line's end like the design
 * (About s2 / s4: built 3-12px PAST the line end, 9-15px right of the design): its right edge to the line's right end, 6px.
 */
export function controlLineItems(d, b, label, width) {
  const lim = partLim(d, b, width);
  const ic = [...pairParts(roundish(d.circles), roundish(b.circles), lim), ...pairParts(d.icons, b.icons, lim)];
  const lp = pairParts(d.lines, b.lines, lim); const out = [];
  for (const [x, y] of ic) {
    if (!y) continue;
    const near = lp.filter(([u]) => Math.abs(u.t - (x.t + x.b) / 2) <= 60 && x.l >= u.l + 0.5 * (u.r - u.l) && Math.abs(u.r - x.r) <= 40).sort((p, q) => Math.abs(p[0].t - x.t) - Math.abs(q[0].t - x.t))[0];
    if (!near || !near[1]) continue; const [u, v] = near;
    const dd = u.r - x.r; const db = v.r - y.r;
    if (Math.abs(db - dd) > BATCH.ctlEnd) out.push(`the ${y.w}x${y.h} control at y${y.t} ends ${Math.abs(db)}px ${db < 0 ? 'PAST' : 'inside'} its line's end (design ${Math.abs(dd)}px ${dd < 0 ? 'past' : 'inside'})`);
  }
  return out.length ? [`CONTROL PAST LINE ${width}px ${label}: ${[...new Set(out)].slice(0, 4).join('; ')} (${BATCH.ctlEnd}px)`] : [];
}

/**
 * ACCORDION OPEN STATE (About s2: the phone title + minus jumped 261px onto the opened text; the bottom line stayed
 * above the text; the text 874 vs 820 wide): the page with every control open against the design's open state, in the
 * sections that have controls; only the items the closed page does not have, as "ACCORDION OPEN <item>". DEAD CONTROL:
 * a second tap that does not close.
 */
export function openStateItems(D2, B2, width, { headerAdd = 0, closedItems = [], stuck = [] } = {}) {
  const pair = pairSections(D2.sections, B2.sections);
  const labels = B2.sections.map((b, i) => (b.ctl ? sec(i, b) : null)).filter(Boolean);
  const closed = new Set(closedItems);
  const all = [...spaceItems(D2.sections, B2.sections, pair, width, { headerAdd, builtOverlay: B2.header?.overlay }), ...detailItems(D2.sections, B2.sections, pair, width, { headerAdd })];
  const out = all.filter((t) => labels.some((l) => t.includes(` ${l}`)) && !closed.has(t)).map((t) => `ACCORDION OPEN ${t}`);
  if (stuck.length) out.push(`DEAD CONTROL ${width}px: a second tap does not close ${stuck.length} control(s) (the design's close again): ${stuck.slice(0, 4).map(quoted).join(', ')}`);
  return out;
}

/** The design section moved down by the header height (s1 under a built header that lies over it). */
export function shiftSec(s, add) {
  if (!add) return s;
  const mv = (xs) => (xs ?? []).map((z) => (z && typeof z.t === 'number' ? { ...z, t: z.t + add, b: z.b + add } : z));
  const o = { ...s, h: (s.h ?? 0) + add };
  for (const k of ['texts', 'media', 'boxes', 'grads', 'shadows', 'photos', 'icons', 'circles', 'lines', 'cards', 'focal', 'fills', 'vbars', 'marks', 'corners']) if (Array.isArray(s[k])) o[k] = mv(s[k]);
  return o;
}

/** Every detail item of one width (paired sections). */
export function detailItems(D, B, pair, width, { headerAdd = 0 } = {}) {
  const out = [];
  for (let i = 0; i < B.length; i++) {
    const b = B[i]; const label = sec(i, b);
    out.push(...codeEmptyItems(b, label, width), ...cssDroppedItems(b, label, width));
    const d = D[pair[i]]; if (!d) continue;
    // gate batch: the checks that compare places use s1 moved down by the design's header when the built header lies
    // over s1 (regen 1440: a false EXTRA FILL on the hero button 95px lower than the design's)
    const ds = i === 0 && pair[i] === 0 ? shiftSec(d, headerAdd) : d;
    out.push(...loadedPhotoItems(ds, b, label, width), ...cardFillItems(ds, b, label, width), ...connectorItems(ds, b, label, width), ...shadowBoxItems(ds, b, label, width),
      ...focalContentItems(ds, b, label, width), ...anchorItems(d, b, label, width, { D, B, pair }), ...deadControlItems(d, b, label, width), ...controlLineItems(ds, b, label, width));
    // 2 Dec 2026 (Wellness About hero): shadows are compared at their place too, so with s1 moved by the header (the
    // name card 92px lower than the design's section coordinates was paired with the portrait's shadow)
    out.push(...shadowItems(ds, b, label, width), ...photoCornerItems(d, b, label, width), ...wrapItems(d, b, label, width), ...iconItems(d, b, label, width), ...offsetNotNeededItems(d, b, label, width),
      ...alignItems(d, b, label, width), ...cardGapItems(d, b, label, width), ...lineColourItems(d, b, label, width),
      ...partGapItems(d, b, label, width), ...lineBreakItems(d, b, label, width), ...cardPaddingItems(d, b, label, width), ...smallGradientItems(d, b, label, width),
      ...textShadowItems(d, b, label, width), ...underlineItems(d, b, label, width), ...hairlineItems(d, b, label, width), ...focalItems(d, b, label, width),
      ...shadowShapeItems(ds, b, label, width), ...cornerItems(d, b, label, width), ...placeInCardItems(d, b, label, width), ...cardInnerGapItems(d, b, label, width), ...linkColourItems(d, b, label, width),
      // part 4, the gate batch (2 Dec 2026)
      ...hairlinePlaceItems(d, b, label, width), ...cardHeightItems(d, b, label, width), ...extraFillItems(ds, b, label, width), ...sideGapItems(d, b, label, width),
      ...underlineSpanItems(d, b, label, width), ...spillItems(d, b, label, width), ...rowCentringItems(d, b, label, width), ...decorationItems(d, b, label, width),
      ...textSizeItems(d, b, label, width), ...photoColourItems(ds, b, label, width), ...lineLengthItems(ds, b, label, width));
  }
  return [...new Set(out)]; // a repeated text ("DESSERT-INSPIRED" on 3 cards) is one item
}

/**
 * CODE SHARE and CODE TEXT items (built sections at 1440). ownerCoded: { <section n>: "<owner's words>" } - left out
 * of both. Returns { items, share, per, accepted }.
 */
export function codeItems(B, { ownerCoded = {}, limit = CODE_LIMIT } = {}) {
  const items = []; const accepted = []; const per = [];
  let code = 0; let all = 0;
  B.forEach((s, i) => {
    const c = s.code.filter((x) => x.code).reduce((n, x) => n + x.area, 0); const a = s.code.reduce((n, x) => n + x.area, 0);
    const pct = a ? Math.round((100 * c) / a) : 0;
    if (ownerCoded[i + 1]) { accepted.push(`CODE s${i + 1} "${s.label}" (${pct}% code) is coded by the owner's word: ${ownerCoded[i + 1]}`); per.push({ n: i + 1, pct, owner: true }); return; }
    code += c; all += a; per.push({ n: i + 1, pct });
    for (const x of s.code.filter((y) => y.code && (y.heading || y.para))) {
      items.push(`CODE TEXT s${i + 1} "${s.label}" [${x.id}]: ${[x.heading && `heading "${x.heading}"`, x.para && `text of 2+ sentences "${x.para}"`].filter(Boolean).join(' and ')} is inside a code block (must be a native block)`);
    }
  });
  const share = all ? Math.round((100 * code) / all) : 0;
  if (share > limit) items.unshift(`CODE SHARE 1440px: ${share}% of the page's block area is code blocks (the owner's limit is ${limit}%); most coded: ${per.filter((p) => !p.owner && p.pct > limit).sort((x, y) => y.pct - x.pct).slice(0, 8).map((p) => `s${p.n} ${p.pct}%`).join(', ') || '-'}`);
  return { items, share, per, accepted };
}

/** Owner-named coded sections from finish/accepted.json: { n: words } (an entry needs page, section and ownerNamedCoded). */
export function ownerCodedOf(list, page) {
  const out = {};
  for (const a of list ?? []) {
    if (!a || (a.page && a.page !== page) || !String(a.ownerNamedCoded ?? '').trim()) continue;
    for (const n of [].concat(a.section ?? [])) if (Number(n) > 0) out[Number(n)] = String(a.ownerNamedCoded).trim();
  }
  return out;
}

/** "SPACE GAP 7, WRAP 3, ..." for a list of items (card gaps counted apart from text gaps). */
export function kindCounts(items) {
  const m = new Map();
  for (const t of items) { const k = /^SPACE GAP .*card gap/.test(t) ? 'SPACE GAP (cards)' : (/^(ACCORDION OPEN|LOADED PHOTO FILE|CARD FILL COLOUR|CONNECTOR SHAPE|SHADOW HELPER REACH|IN-PAGE ANCHOR|DEAD CONTROL|CONTROL PAST LINE|CODE SHARE|CODE TEXT|CODE EMPTY|CSS DROPPED|HAIRLINE PLACE|CARD HEIGHTS|HERO TOP|EXTRA FILL|UNDERLINE SPAN|SPILL|ROW CENTRING|DECORATION LENGTH|TEXT SIZE|PHOTO COLOUR|LINE LENGTH|GRADIENT MISSING|GRADIENT|BACKGROUND PHOTO|SPACE \w+|SECTION GAP|SHADOW MISSING|PHOTO CORNERS|WRAP|ICON SIZE|ICON SHAPE|ALIGN|LINE COLOUR|LINE BREAK|CARD PADDING|TEXT SHADOW|UNDERLINE COLOUR|UNDERLINE|HAIRLINE MISSING|FOCAL POINT|SHADOW SHAPE|CORNER|PLACE IN CARD|CARD GAPS|LINK COLOUR)/.exec(t)?.[1] ?? t.split(' ')[0]); m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m].map(([k, n]) => `${k} ${n}`).join(', ') || '-';
}

// ---------- the run ----------
async function main() {
  const require = createRequire(path.join(HERE, '..', 'package.json'));
  const { chromium } = require('playwright-core');
  const { DATA } = await import('../server/util.js');
  const { designFileFor } = await import('./design-file.mjs');
  const args = process.argv.slice(2);
  const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const pathArg = opt('--path'); const only = opt('--only'); const dump = opt('--dump'); const widths = (opt('--widths') ?? '1440,390').split(',').map(Number);
  const [site, clientId, pageArg] = args;
  if (!site || !clientId || !pageArg) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(6, 9).join('\n')); process.exit(2); }
  const origin = new URL(site).origin;
  const accFile = path.join(DATA, 'clients', clientId, 'pages', 'finish', 'accepted.json');
  // W2 F (owner D7): only entries with his real "OK ACCEPT" board comment, or listed before W2, count
  const accList = fs.existsSync(accFile) ? (await import('./approvals.mjs')).approvedEntries(clientId, 'accepted.json').ok : [];
  const scroll = async (p) => p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 700)); });
  const shared = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 });
  const clean = only === 'code' ? null : await chromium.launch({ channel: 'chrome', headless: true });
  const v = await shared.contexts()[0].newPage(); // OUR OWN TAB (closed at the end); read only
  // the built page in a same-origin frame of the real width (signed in: works on password-protected sites)
  const builtAt = async (urlPath, width) => {
    const H = width < 600 ? 844 : 900;
    await v.setViewportSize({ width, height: H });
    await v.evaluate(({ src, w, h }) => { document.documentElement.innerHTML = '<head><style>html,body{margin:0;overflow:hidden}</style></head><body></body>'; const f = document.createElement('iframe'); f.id = 'v'; f.src = src; f.style.cssText = `border:0;display:block;width:${w}px;height:${h}px`; document.body.appendChild(f); }, { src: `${origin}/${urlPath}?nocache=${Date.now()}`, w: width, h: H });
    let fr = null; for (let i = 0; i < 120 && !fr; i++) { await v.waitForTimeout(500); fr = v.frames().find((f) => f !== v.mainFrame() && f.url().startsWith(origin) && !f.url().endsWith('robots.txt')); }
    if (!fr) throw new Error('the built page did not load');
    await fr.waitForLoadState('load', { timeout: 90000 }).catch(() => {}); await fr.waitForSelector('section[data-section-id]', { timeout: 60000 }); await v.waitForTimeout(1500); await scroll(fr);
    await fr.evaluate(() => document.fonts.ready.then(() => document.fonts.status)).catch(() => {}); // FONTS READY (2 Dec 2026), like the design
    // gate batch (LOADED PHOTO FILE): wait until every picture has loaded the file it asked for (Regen 390: a 1500w
    // file was still loading and the small placeholder was measured)
    await fr.waitForFunction(picturesLoaded, null, { timeout: 25000 }).catch(() => {});
    lastFrame = fr;
    return fr.evaluate(measureSections, { built: true });
  };
  let total = 0; const all = []; let lastFrame = null;
  try {
    await v.goto(`${origin}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    if (only === 'code') {
      for (const page of pageArg.split(',')) {
        const B = await builtAt(pathArg ?? `new-${page}`, 1440);
        const r = codeItems(B.sections, { ownerCoded: ownerCodedOf(accList, page) });
        console.log(`CODE SHARE ${page}: ${r.share}% | ${r.per.map((p) => `s${p.n}:${p.pct}%${p.owner ? '(owner)' : ''}`).join(' ')}`);
        for (const t of r.items) console.log(`ITEM ${t}`); for (const t of r.accepted) console.log(`ACCEPTED ${t}`);
        total += r.items.length;
      }
      console.log(`items: ${total}`);
      return;
    }
    const page = pageArg; const urlPath = pathArg ?? `new-${page}`;
    const designUrl = pathToFileURL(await designFileFor(clientId, page)).href;
    // photo colours: the picture's bytes (a design file from disk, a built one from the image CDN) drawn small in a
    // blank page of the clean browser as a data: URL (no cross-origin canvas block); one result per address
    const statPage = await clean.newPage(); const statsOf = photoStatsMaker(statPage);
    for (const width of widths) {
      const phone = width < 600;
      const ctx = await clean.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone });
      const dt = await ctx.newPage(); await dt.goto(designUrl, { waitUntil: 'load', timeout: 120000 }); await dt.waitForTimeout(1200); await scroll(dt);
      // FONTS READY (2 Dec 2026, Wellness Aesthetics: on a busy PC the design was measured before its Google fonts had
      // loaded - the fallback font set every line and gap differently: false LINE BREAK / WRAP / SPACE GAP items)
      await dt.evaluate(() => document.fonts.ready.then(() => document.fonts.status)).catch(() => {});
      // W4 (3 Dec 2026): a design made from a block list (meta layout-list) IS Squarespace's own markup in the site's
      // own frame: it is measured exactly like the built page (the same sections, blocks and parts on both sides)
      const listMade = await dt.evaluate(() => !!document.querySelector('meta[name="layout-list"]'));
      const D = await dt.evaluate(measureSections, { built: listMade });
      // ACCORDION OPEN STATE (gate batch, About s2): the design with every <details> open, measured again
      const D2 = D.sections.some((x) => x.ctl) ? await dt.evaluate(openDesignControls).then(() => dt.waitForTimeout(600)).then(() => dt.evaluate(measureSections, { built: listMade })) : null;
      await ctx.close();
      const B = await builtAt(urlPath, width);
      const pair = pairSections(D.sections, B.sections);
      // PHOTO COLOUR (gate batch 2 Dec 2026): each photo's mean colour, brightness and saturation (the part it shows)
      for (const p of [...D.sections, ...B.sections].flatMap((s) => s.photos ?? [])) if (p.src) p.pc = await statsOf(p.src, p.crop);
      if (dump) fs.writeFileSync(dump.replace(/(\.json)?$/, `-${width}.json`), JSON.stringify({ D, B, pair }, null, 1)); // --dump <file>: the measures, for a look
      const headerAdd = B.header.overlay && !D.header.overlay ? D.header.h : 0;
      console.log(`\n=== ${page} at ${width}px: ${D.sections.length} design section(s), ${B.sections.length} built${headerAdd ? ` (the built header lies over s1: the design's header ${headerAdd}px counts into s1)` : ''}`);
      B.sections.forEach((b, i) => { const d = D.sections[pair[i]]; console.log(`  s${i + 1} ${b.label.padEnd(34)} ${d ? `design #${pair[i] + 1} h ${d.h} / built ${b.h}; gradients ${d.grads.length}/${b.grads.length}; photo ${d.photo}/${b.sqsPhoto ? 'section' : b.photo}` : '(no matching design section)'}`); });
      const items = [...backgroundItems(D.sections, B.sections, pair, width), ...spaceItems(D.sections, B.sections, pair, width, { headerAdd, builtOverlay: B.header.overlay }), ...detailItems(D.sections, B.sections, pair, width, { headerAdd })];
      // ACCORDION OPEN STATE + DEAD CONTROL (second tap): open every built control, measure, close them again
      if (D2 && B.sections.some((x) => x.ctl)) {
        const opened = await lastFrame.evaluate(toggleBuiltControls, 'open'); await v.waitForTimeout(1500);
        const B2 = await lastFrame.evaluate(measureSections, { built: true });
        const shut = await lastFrame.evaluate(toggleBuiltControls, 'close'); await v.waitForTimeout(1500);
        const stuck = await lastFrame.evaluate(stillOpenControls);
        items.push(...openStateItems(D2, B2, width, { headerAdd, closedItems: items, stuck, opened, shut }));
      }
      if (width === 1440) {
        const r = codeItems(B.sections, { ownerCoded: ownerCodedOf(accList, page) });
        console.log(`  code share ${r.share}% | ${r.per.map((p) => `s${p.n}:${p.pct}%${p.owner ? '(owner)' : ''}`).join(' ')}`);
        items.push(...r.items); for (const t of r.accepted) console.log(`ACCEPTED ${t}`);
        console.log(`SECTIONS ${B.sections.length}`);
      }
      for (const t of items) console.log(`ITEM ${t}`);
      total += items.length; all.push(...items);
    }
    console.log(`KINDS ${kindCounts(all)}`);
    console.log(`items: ${total}`);
  } finally { await v.close().catch(() => {}); await shared.close().catch(() => {}); await clean?.close().catch(() => {}); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.log(`DESIGN MATCH DID NOT RUN: ${e.message}`); process.exit(2); });
}
