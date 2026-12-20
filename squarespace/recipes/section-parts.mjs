// RECIPE: THE NATIVE SECTION PARTS (rewritten 3 Dec 2026, TOOL-FIX-PLAN phase 3 "hidden styling cannot be saved").
// The 2 Dec version placed parts at the design's exact pixel with small CODE blocks (codeAt, hairAt, edgeHair, shadowAt,
// quoteBar, phoneFiller, arrowLink) and with Design > Transforms (exactShape / cardPhoto scale, surplusSplit offsets):
// seven of its nine patterns were hidden styling, which the save step now refuses (squarespace/code-rules.mjs). The old
// file is in archive/phase3-2026-12-03/section-parts-OLD-code-and-scale.mjs.
//
// NOW every part is a NATIVE block, by the owner's decisions (knowledge/archive/owner-rules/section-pattern-decisions.md):
//   - a line / divider            -> a native LINE block; its colour is the section THEME's line colour (a colour the
//                                    theme does not give = assign a theme with that line colour, never CSS);
//   - a vertical thin line        -> a native line block turned a quarter turn (the one allowed transform);
//   - a card / panel / band       -> a native SHAPE on whole grid rows; its shadow = the NATIVE shape shadow (accepted
//                                    3 Dec 2026), a coloured card EDGE = the shape shadow with 0 blur (his own method);
//   - a photo / photo card        -> a native IMAGE block on whole rows with native corners and link;
//   - a button                    -> a native BUTTON block; its look = the ONE site-wide button style (no own CSS);
//   - a text link                 -> a native text link (<a> in a native text block, the site's link style);
//   - texts                       -> native text blocks in the site's text styles (recipes/native-text.mjs nearestStyle);
//   - a part native cannot draw   -> ONLY when it is on the owner's list (design/allowed-code.json, his words):
//                                    approvedCode() refuses anything else.
// Spacing = whole grid rows (a difference up to 8px gaps / 16px sizes is accepted: design-match.mjs NATIVE_TOLERANCE).
// Guide with one example per pattern: knowledge/archive/work-orders/native-section-library.md.
//
// Pure functions, no browser, no site. A grid is { g0, pitch, gap } per width (g0 = px from the section top to the
// first grid row, e.g. the header height in section 1; pitch = row height + row gap), as in recipes/direct-grid.mjs:
//   grid = { d: { g0: 0, pitch: 38.5156, gap: 11 }, m: { g0: 0, pitch: 35, gap: 11 } }
// A design box is { t, b } in px from the SECTION top. Every maker returns ONE part { kind: 'add' | 'block', e } (or a
// list) in the quick.mjs job form (squarespace/layout-changes.mjs): e.d / e.m = [c1, c2, r1, r2], dva / va, z, html,
// value, dvis / mvis.
import { rowsFrom, sectionRows } from './direct-grid.mjs';
import { inlineTextStyleFaults, codeRuleItems } from '../code-rules.mjs';

export { sectionRows };

// ---------------------------------------------------------------- rows
/**
 * The LINE BOX of a design text from its text rect: the half-leading is added above and below.
 * st = { fs, lh, ff }; ca(ff) = the font's content area / size (one line's rect height): 1.333 Playfair, 1.21 Inter.
 */
export const lineBox = (rect, st, { ca = (ff) => (/playfair/i.test(ff ?? '') ? 1.333 : 1.21) } = {}) => {
  const hl = (((st.lh ?? 1.2) - ca(st.ff)) * st.fs) / 2;
  return { t: rect.t - hl, b: rect.b + hl };
};

/** A box on the NEAREST whole grid rows (top and bottom each to the nearest row line; at least one row). */
export function nearRows({ g0 = 0, pitch, gap }, top, bot) {
  const r = Math.max(0, Math.round((top - g0) / pitch));
  const k = Math.max(1, Math.round((bot - top + gap) / pitch));
  return [r + 1, r + 1 + k];
}

/** The px the section's whole rows are TALLER (+) or shorter (-) than the design height H (for the report only). */
export const rowError = (G, rows, H) => (G.g0 ?? 0) + rows * G.pitch - G.gap - H;

// ---------------------------------------------------------------- texts
/**
 * A TEXT shown only on desktop + its PHONE COPY, each on the rows of its design line box (top aligned; the text sits at
 * its first row's top - no margin, no size inline). html(w) returns the NATIVE block html for 'd' / 'm' (site text
 * styles only: refused when it holds an inline style other than the editor's). spare = extra rows.
 * W2 C (work order 3, owner answer 16, 3 Dec 2026): NO DEFAULT any more. A phone copy is the VERY LAST choice, only when
 * the words or the text style really must differ on the phone: `why` is required (it goes into the job's reasons and the
 * report), and the same words + the same style are refused (one block, `text`, does that).
 */
export function textTwins({ grid, dc, mc, d, m, html, z = 50, value = null, mvalue = value, spare = 0, why = '' }) {
  if (!String(why ?? '').trim()) throw new Error('textTwins: a phone copy is the very last choice (owner answer 16): give its why, or use ONE text block (text)');
  const hd = nativeHtml(html('d')); const hm = nativeHtml(html('m'));
  if (hd === hm) throw new Error('textTwins: the phone copy has the same words and style: use ONE text block (text)');
  const D = rowsFrom(grid.d, d.t, d.b, spare); const M = rowsFrom(grid.m, m.t, m.b, spare);
  const e = { type: 'text', d: [...dc, ...D.rows], m: [...mc, ...M.rows], dva: 'top', va: 'top', z };
  const parts = [
    { kind: 'add', why, e: { ...e, ...(value ? { value } : {}), html: hd, mvis: false } },
    { kind: 'add', why, e: { ...e, ...(mvalue ? { value: mvalue } : {}), html: hm, dvis: false } },
  ];
  return parts;
}
/** One text block for both layouts (the same words and style on desktop and phone). */
export function text({ grid, dc, mc, d, m, html, z = 50 }) {
  return { kind: 'add', e: { type: 'text', d: [...dc, ...rowsFrom(grid.d, d.t, d.b).rows], m: [...mc, ...rowsFrom(grid.m, m.t, m.b).rows], dva: 'top', va: 'top', z, html: nativeHtml(html) } };
}
/** The html of a native text block, refused when it carries hidden styling (code-rules.mjs inlineTextStyleFaults). */
export function nativeHtml(h) {
  // 3 Dec 2026 (phase 3 proof on the practice site, editor vs live pictures): a colour span INSIDE Monospace
  // (<pre><code>) shows on the live page but NOT in the editor - a hidden difference. A coloured label = Paragraph 3.
  if (/<pre[^>]*>(?:(?!<\/pre>)[\s\S])*sqsrte-text-color--/i.test(String(h))) throw new Error('section-parts: no colour span inside Monospace (<pre><code>): the editor does not show it; use Paragraph 3 (<p class="sqsrte-small">) for a coloured label');
  const bad = inlineTextStyleFaults(h);
  if (bad.length) throw new Error(`section-parts: a native text may not carry inline ${bad.join(', ')} (use the site text styles: Heading 1-4, Paragraph 1-3, Monospace; recipes/native-text.mjs)`);
  return String(h);
}
/** The editor's own COLOUR span (the one inline style the owner allows: colour only), e.g. light words in a section
 * whose theme gives dark text. */
export const colorSpan = (words, color) => { if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`colorSpan: #RRGGBB needed (got ${color})`); return `<span class="sqsrte-text-color--custom" style="color: ${color.toUpperCase()};">${words}</span>`; };
/** A native TEXT LINK: <a> inside a native paragraph (the site's own link style). align 'left' | 'center' | 'right'. */
export function textLink({ text: words, href, align = '', tag = 'p', cls = '' }) {
  const ext = /^https?:/.test(href) ? ' target="_blank"' : '';
  const style = `${align && align !== 'left' ? `text-align:${align};` : ''}white-space:pre-wrap;`;
  return `<${tag}${cls ? ` class="${cls}"` : ''} style="${style}" data-rte-preserve-empty="true"><a href="${href}"${ext}>${words}</a></${tag}>`;
}

// ---------------------------------------------------------------- buttons
/** A native BUTTON block (its look = the ONE site-wide button style; size primary / secondary / tertiary). */
export function button({ grid, dc, mc, d, m, text: words, href, style = 'primary', z = 60 }) {
  return { kind: 'add', e: { type: 'button', text: words, href, style, d: [...dc, ...nearRows(grid.d, d.t, d.b)], m: [...mc, ...nearRows(grid.m, m.t, m.b)], dva: 'center', va: 'center', z } };
}

// ---------------------------------------------------------------- colours and shadows (native settings)
const hsla = (r, g, b, a) => {
  const R = r / 255; const G = g / 255; const B = b / 255; const max = Math.max(R, G, B); const min = Math.min(R, G, B);
  const l = (max + min) / 2; let h = 0; let s = 0;
  if (max !== min) {
    const dd = max - min; s = l > 0.5 ? dd / (2 - max - min) : dd / (max + min);
    h = max === R ? (G - B) / dd + (G < B ? 6 : 0) : max === G ? (B - R) / dd + 2 : (R - G) / dd + 4; h *= 60;
  }
  const r4 = (x) => Math.round(x * 10000) / 10000;
  return { hue: Math.round(h * 100) / 100, saturation: r4(s), lightness: r4(l), alpha: a };
};
/** A colour in the editor's own form: "#BF602E", "rgba(14,42,59,.12)" -> CUSTOM_COLOR; { palette: 'accent', alpha } ->
 * the site palette colour (preferred: it follows the site's colours). */
export function nativeColor(c) {
  if (c && typeof c === 'object' && c.palette) return { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: c.palette, alphaModifier: c.alpha ?? 1 } };
  const s = String(c ?? '').trim();
  let m = /^#?([0-9a-f]{6})$/i.exec(s);
  if (m) { const n = parseInt(m[1], 16); return { type: 'CUSTOM_COLOR', customColor: { userFormat: 'rgb', hslaValue: hsla(n >> 16, (n >> 8) & 255, n & 255, 1) } }; }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s);
  if (m) return { type: 'CUSTOM_COLOR', customColor: { userFormat: 'rgb', hslaValue: hsla(+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]) } };
  throw new Error(`nativeColor: "#RRGGBB", "rgba(r,g,b,a)" or { palette } needed (got ${c})`);
}
/** The NATIVE shape shadow (owner 3 Dec 2026: "accept the native shadow"). angle = where the LIGHT comes from, counted
 * counter-clockwise from the right (measured on the practice site 3 Dec 2026: angle 0 put the shadow on the LEFT edge;
 * the editor's default 145 puts it lower right): shadow down = 90, up = 270, left = 0, right = 180. */
export const SHADOW_ANGLE = { left: 0, bottom: 90, right: 180, top: 270 };
export function nativeShadow({ blur = 30, distance = 12, angle = SHADOW_ANGLE.bottom, color = 'rgba(14,42,59,.18)' } = {}) {
  return { showDropShadow: true, dropShadow: { angle, blur: { unit: 'px', value: blur }, distance: { unit: 'px', value: distance }, color: nativeColor(color) } };
}
/** A coloured EDGE on one side of a card (e.g. a 4px copper top): the native shape shadow with 0 blur, offset to that
 * side (owner, Wellness About 2 Dec 2026: "I was using shape shadows with 0% blur, which give the exact same look"). */
export function edgeShadow({ side = 'top', px = 4, color }) {
  const angle = SHADOW_ANGLE[side];
  if (angle == null) throw new Error(`edgeShadow: side top / right / bottom / left (got ${side})`);
  if (!color) throw new Error('edgeShadow: the edge colour is needed');
  return nativeShadow({ blur: 0, distance: px, angle, color });
}

// ---------------------------------------------------------------- shapes, photos, lines
const radii = (r) => ({ borderRadii: Object.fromEntries(['topLeft', 'topRight', 'bottomLeft', 'bottomRight'].map((k) => [k, { unit: 'px', value: r }])) });

/** A card / panel / band: ONE native shape on the nearest whole rows (desktop and phone), with its native fill, corners,
 * and optionally the native shadow (shadow) or a coloured edge (edge = edgeShadow(...)). No scale, no offset. */
export function shape({ grid, dc, mc, d, m, value = {}, fill = null, radius = null, shadow = null, edge = null, z = 10 }) {
  if (shadow && edge) throw new Error('shape: one native shadow per shape (a shadow OR a coloured edge)');
  const v = { ...value, ...(fill ? { backgroundColor: nativeColor(fill) } : {}), ...(radius != null ? radii(radius) : {}), ...(shadow ? nativeShadow(shadow) : {}), ...(edge ?? {}) };
  return { kind: 'add', e: { type: 'shape', d: [...dc, ...nearRows(grid.d, d.t, d.b)], m: [...mc, ...nearRows(grid.m, m.t, m.b)], z, value: v } };
}

/** A PHOTO (or photo card) on the nearest whole rows, filling its block, with native corners and an optional link.
 * id = an existing picture block (moved), else imageId = a library picture for a new block. */
export function photo({ grid, dc, mc, d, m, id = null, imageId = null, href = null, radius = null, z = 16 }) {
  const value = { stretch: true, ...(href ? { imageLink: 'image', linkTo: href, newwindow: /^https?:/.test(href) } : {}), ...(radius != null ? radii(radius) : {}) };
  const D = nearRows(grid.d, d.t, d.b); const M = nearRows(grid.m, m.t, m.b);
  if (id) return { kind: 'block', e: { id, d: [...dc, ...D], m: [...mc, ...M], dz: z, mz: z, value } };
  if (!imageId) throw new Error('photo: an id (existing block) or an imageId (new block) is needed');
  return { kind: 'add', e: { type: 'image', imageId, d: [...dc, ...D], m: [...mc, ...M], z, value } };
}

/** The grid row (1-based) whose MIDDLE is nearest y (a native line is drawn in its row's middle). */
export const lineRow = ({ g0 = 0, pitch, gap }, y) => Math.max(1, Math.round((y - g0 - (pitch - gap) / 2) / pitch) + 1);

/** A thin LINE / divider at design y (desktop yd, phone ym): a native line block one row tall, on the row whose middle
 * is nearest the line. Its colour is the section theme's line colour (a colour the theme does not give = a colour theme
 * assigned to that section with that line colour; owner, Wellness About 2 Dec 2026). */
export function line({ grid, dc, mc, yd, ym, z = 35, dvis, mvis }) {
  const rd = lineRow(grid.d, yd); const rm = lineRow(grid.m, ym);
  return { kind: 'add', e: { type: 'line', d: [...dc, rd, rd + 1], m: [...mc, rm, rm + 1], z, ...(dvis === false ? { dvis: false } : {}), ...(mvis === false ? { mvis: false } : {}) } };
}

/** A VERTICAL thin line (a quote's side bar, a divider between columns): a native line block turned a quarter turn
 * (the one Design > Transforms change the owner allows). The turned line is as long as the block is WIDE: give dc / mc
 * the columns whose width is the bar's length, and d / m the rows around the bar's middle. */
export function verticalLine({ dc, mc, d, m, z = 41 }) {
  const t = { offset: { x: { unit: 'px', value: 0 }, y: { unit: 'px', value: 0 } }, opacity: { unit: '%', value: 100 }, origin: { x: { unit: '%', value: 50 }, y: { unit: '%', value: 50 } },
    rotation: { z: { unit: 'deg', value: 90 } }, scale: { x: { unit: '%', value: 100 }, y: { unit: '%', value: 100 } }, skew: { x: { unit: 'deg', value: 0 }, y: { unit: 'deg', value: 0 } } };
  return { kind: 'add', e: { type: 'line', d: [...dc, ...d], m: [...mc, ...m], z, value: { transforms: t, breakpointOverrides: { system_mobile: { transforms: structuredClone(t) } } } } };
}

// ---------------------------------------------------------------- no two texts on the same rows
/**
 * 3 Dec 2026 (tool fix phase 8, zz-quillmoor-v2 round 1 pictures): texts placed on their NEAREST rows can share a row
 * with the text above them (a title ending in row 12 and its text starting in row 12): the two blocks overlap, worst on
 * phones where the site font is bigger than the design's. This pass moves a later text / button / line DOWN (keeping its
 * row count) until it shares no row with an earlier one whose columns it shares, per layout ('d' / 'm'), in reading
 * order; the parts below in the same columns follow. Shapes and photos (backgrounds of cards) are not moved and do not
 * push. A part hidden on a layout is skipped there. A part marked { beside: true } (an eyebrow's short line LEFT of its
 * label, inside the corner of the text block under it) is neither moved nor counted. Returns the number of moves.
 */
// A block's TEXT span in columns: the block's own side padding (% of its width) taken off, so two texts whose blocks
// share a grid column but whose texts sit side by side (a 3-column row of short texts) do not count as overlapping.
const textSpan = (e, k) => {
  const [c1, c2] = e[k]; const p = e.value?.containerStyles?.padding; const w = c2 - c1;
  const pl = p?.left?.unit === '%' ? p.left.value / 100 : 0; const pr = p?.right?.unit === '%' ? p.right.value / 100 : 0;
  return [c1 + w * pl, c2 - w * pr];
};
export function noRowOverlap(parts, { kinds = ['text', 'button', 'line', 'code'], fixed = ['line'] } = {}) {
  let moves = 0;
  for (const k of ['d', 'm']) {
    const vis = (e) => (k === 'd' ? e.dvis !== false : e.mvis !== false);
    const list = parts.filter((p) => !p.beside).map((p) => p.e ?? p).filter((e) => kinds.includes(e.type) && vis(e) && Array.isArray(e[k]) && !e.value?.transforms?.rotation?.z?.value);
    list.sort((a, b) => a[k][2] - b[k][2] || a[k][0] - b[k][0]);
    // lines (dividers at the design's y) stay where they are; texts move below them
    const placed = list.filter((e) => fixed.includes(e.type));
    for (const e of list.filter((x) => !fixed.includes(x.type))) {
      const [c1, c2] = e[k];
      for (;;) {
        const [x1, x2] = textSpan(e, k);
        const hit = placed.find((o) => { const [o1, o2] = textSpan(o, k); return o1 < x2 - 0.05 && x1 < o2 - 0.05 && o[k][2] < e[k][3] && e[k][2] < o[k][3]; });
        if (!hit) break;
        const by = hit[k][3] - e[k][2]; e[k] = [c1, c2, e[k][2] + by, e[k][3] + by]; moves++;
      }
      placed.push(e);
    }
  }
  return moves;
}

// ---------------------------------------------------------------- a part native cannot draw
/**
 * A part native cannot draw (an icon in a circle, a number circle, a name card over a photo ...): ONLY when the owner put
 * it on his list (design/allowed-code.json: { page?, match, ownerDecision }). Its style must stay inside itself. The
 * same rules as the save step (code-rules.mjs codeRuleItems): anything else throws.
 */
export function approvedCode({ grid, dc, mc, d, m, html, page = '', allowed = [], z = 40 }) {
  const items = codeRuleItems([{ id: 'new', html, code: true }], { page, allowedScripts: (allowed ?? []).map((a) => ({ kind: 'code', ...a })) });
  if (items.length) throw new Error(`approvedCode: not on the owner's list or not self-contained: ${items[0].slice(0, 200)}`);
  return { kind: 'add', e: { type: 'code', d: [...dc, ...nearRows(grid.d, d.t, d.b)], m: [...mc, ...nearRows(grid.m, m.t, m.b)], dva: 'top', va: 'top', z, html } };
}
