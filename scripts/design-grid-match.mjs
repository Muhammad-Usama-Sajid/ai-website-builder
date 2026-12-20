// THE APPROVED DESIGN, MEASURED AND SNAPPED TO THE GRID (owner 8 Dec 2026, tool consolidation item 14): "Grid redraw:
// make it measure the APPROVED design automatically (positions, sizes, fonts, every element) and snap it to the grid,
// instead of redrawing by eye. Then the design-vs-grid check compares against the approved design with tolerance (text
// +-2px, gaps +-8px) and fails on missing elements, a different font, a changed shape or colour."
//   measureElements()   runs IN a page (the approved design or a grid drawing): every section's texts (with font, size,
//                       colour, lines), buttons, pictures, shapes (painted boxes, cards, glows) and lines, as boxes
//                       relative to their section
//   gridGeometry()      runs IN a grid page: the real Fluid Engine column lines and row pitch of its first section
//   snapPlace(box, geo) the grid place [c1, c2, r1, r2] nearest to a measured box (pure)
//   compareMeasures()   the approved design vs the grid drawing at one width: the items (pure)
//   designSections()    the measured design (1440 + 390) as starter-page sections (pure): grid-design.mjs start --from-design
//   compareFiles()      both files rendered at 1440 and 390 and compared (grid-design.mjs look runs it every round)
// The approved design = the LATEST approved design of the page (design-vs-built.mjs originalDesignFile: the highest
// free-design-<page>[-vN].html, also in design/approved/, never a list drawing), never a grid redraw.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { embedValue } from '../squarespace/embed-value.mjs';
import { youtubeId } from '../squarespace/layout-list.mjs';
import { replacingCode, replacedBy, allowedScriptsOf } from '../squarespace/code-rules.mjs';

/** A list marker's kind for the compare (pure). Squarespace's own bullet list draws the sign "•" by ::before at the text
 * size; a design's native disc (::marker, also at the text size) is a "dot": the same look, not a fault (15 Dec 2026, a
 * contact page: 12 false "design dot, built sign •" items). */
export const markerKind = (k) => (/^sign [•●∙·]$/.test(String(k ?? '')) ? 'dot' : k);

/** The ALIGN lines of a section (pure; 14 Dec 2026): the pairs off their shared line, ONE line per group of parts
 *  joined by such pairs (before: a line per pair, so one moved part gave up to n-1 lines). The line names the WORST
 *  pair in the old words (so blockingFault's PHONE ALIGN reads the same numbers), then the group's other parts. */
export function alignLines(offPairs, found, lineOf, label, at) {
  const out = [];
  for (const edge of Object.keys(lineOf)) {
    const ps = offPairs.filter((p) => p.edge === edge); const f = lineOf[edge];
    const up = new Map(); const find = (x) => { while (up.has(x) && up.get(x) !== x) x = up.get(x); return x; };
    for (const { i, j } of ps) { if (!up.has(i)) up.set(i, i); if (!up.has(j)) up.set(j, j); up.set(find(j), find(i)); }
    const groups = new Map();
    for (const p of ps) { const r = find(p.i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(p); }
    for (const g of groups.values()) {
      const off = (p) => Math.abs(f(found[p.i][1]) - f(found[p.j][1]));
      const w = g.reduce((m, p) => (off(p) > off(m) ? p : m), g[0]);
      const [a1, b1] = found[w.i]; const [a2, b2] = found[w.j];
      const rest = [...new Set(g.flatMap((p) => [p.i, p.j]))].filter((k) => k !== w.i && k !== w.j).sort((x, y) => x - y);
      out.push(`${at} ALIGN ${label(a1)} + ${label(a2)}: the same ${edge} line in the design (${Math.round(f(a1))}px), ${Math.round(f(b1))}px and ${Math.round(f(b2))}px in the grid${rest.length ? ` (on that line too: ${rest.map((k) => `${label(found[k][0])} at ${Math.round(f(found[k][1]))}`).join('; ')})` : ''}`);
    }
  }
  return out;
}

export const TOL = { text: 2, gap: 8, size: 8, radius: 4, colour: 40, align: 2, section: 12 }; // item 14 strict (owner 8 Dec 2026): text +-2px, gaps and boxes +-8px
// (section: a SECTION's background colour, owner 9 Dec 2026 root causes: the MassHealth band was grey #D7D9D6 where the
// approved light green #E9EFE5 was, 22 apart, and 40 let it pass; text and parts keep 40)
/** A CSS radius as px (pure): "50%" = half the box's short side (the measure's own copy runs in the page). */
export const radiusPx = (v, w, h) => { const s = String(v ?? '').trim().split(/\s+/)[0]; const n = parseFloat(s) || 0; return /%$/.test(s) ? (n / 100) * Math.min(w, h) : n; };
/** A box drawn round (pure): its radius reaches half its short side. */
export const isRound = (rad, w, h) => Math.min(w, h) >= 8 && rad >= Math.min(w, h) / 2 - 1;
// OK GRID STEP (owner 8 Dec 2026, Stacy's card): a part drawn on the grid may be off the approved design by LESS THAN
// HALF A GRID STEP (its place across: half a column; a gap: half a row; a size: one step, half a step at each edge),
// because the grid cannot place it between lines. The step is the page's own grid (measureElements: section.step); a
// page without a grid keeps +-8px. His 3 safety rules: text stays +-2px (size, line height); parts that share a
// left / top / centre line in the design share it in ours (+-align px); a centred part stays centred (+-align px), and
// a section's height may differ by at most ONE grid row (snaps never add up to a big gap).
export const stepTol = (tol, step) => (step ? { place: Math.max(tol.gap, step.col / 2), gap: Math.max(tol.gap, step.row / 2), w: Math.max(tol.size, step.col), h: Math.max(tol.size, step.row), height: Math.max(tol.gap, step.row), step } : { place: tol.gap, gap: tol.gap, w: tol.size, h: tol.size, height: tol.gap, step: null });
export const WIDTHS = [1440, 390];

/** Runs IN a page. { sections: [{ i, w, h, bg, els: [{ kind, k, x, y, w, h, text?, font?, color?, fill?, radius?, src?, lines? }] }] } */
export function measureElements() {
  // a form: a real <form>, or the design's own form mark (form-design.mjs reads <div data-native="css:form">)
  const FORM_SEL = 'form, [data-native="css:form"]';
  // (0.5px: a 1-column shape at Scale 2% is a 0.9px divider in the drawing; at "1px" it was never seen: MISSING line, 14 Dec 2026)
  const vis = (e) => { const r = e.getBoundingClientRect(); const c = getComputedStyle(e); return r.width >= 0.5 && r.height >= 0.5 && Math.max(r.width, r.height) > 2 && c.visibility !== 'hidden' && c.display !== 'none' && Number(c.opacity) > 0.05; };
  // (14 Dec 2026, alexmorgan Services: a rule in color-mix(..) is computed as color(srgb r g b / a); read as no colour, the
  // list rules were "built none")
  // THE INK OF A LINK (19 Dec 2026, Northwind 2 Research Library): the words a visitor sees take the colour of the deepest
  // element holding them, e.g. the editor's colour span INSIDE the <a> (CURRENT-METHODS "Text"), not the <a>'s own
  const linkInk = (a) => { let e = a; for (;;) { const k = [...e.children].find((c) => String(c.textContent).trim() === String(e.textContent).trim()); if (!k) return e; e = k; } };
  const rgb = (s) => { const m =/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(String(s)); if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]]; const c = /color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([\d.e]+))?\s*\)/.exec(String(s)); return c ? [Math.round(+c[1] * 255), Math.round(+c[2] * 255), Math.round(+c[3] * 255), c[4] == null ? 1 : +c[4]] : null; };
  const painted = (c) => { const v = rgb(c.backgroundColor); return !!v && v[3] > 0.02; };
  // THE COLOUR SEEN (9 Dec 2026, Stacy Services s6 / s8: a theme "light with deep sage 11.5%" was read as the full deep
  // sage, so 32 CONTRAST and 4 SECTION COLOUR faults were false): a see-through background is mixed over every painted
  // background under it, up to the page (white at the end)
  // A GRADIENT BACKGROUND (Wellness Root & Rise, 11 Dec 2026: the plum hero, a linear-gradient with no colour of its
  // own, was read as the page's #F8F8F4): its colour = the average of its stops, laid over the element's own colour
  const gradOf = (c) => { const im = String(c.backgroundImage ?? ''); if (!/linear-gradient/.test(im) || /url\(/.test(im)) return null;
    const st = [...im.matchAll(/rgba?\([^)]*\)/g)].map((m) => rgb(m[0])).filter(Boolean); if (!st.length) return null;
    const v = [0, 1, 2, 3].map((i) => st.reduce((n, x) => n + x[i], 0) / st.length); return v[3] > 0.02 ? [...v.slice(0, 3).map(Math.round), v[3]] : null; };
  // a section gradient's direction and stops (one linear-gradient, no picture): { angle, stops: [{ c: [r, g, b, a], at }] }
  const gradStops = (c) => { const im = String(c.backgroundImage ?? '').trim(); if (!gradOf(c) || (im.match(/linear-gradient\(/g) ?? []).length !== 1) return null;
    const body = im.replace(/^linear-gradient\(/, '').replace(/\)$/, ''); const first = body.split(',')[0].trim();
    const ways = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270 }; const angle = /deg$/.test(first) ? Math.round(parseFloat(first)) : ways[first] ?? 180;
    const stops = [...body.matchAll(/(rgba?\([^)]*\))\s*(-?[\d.]+%)?/g)].map((m) => ({ c: rgb(m[1]), at: m[2] ? Math.round(parseFloat(m[2])) : null }));
    return stops.length >= 2 ? { angle, stops } : null; };
  const seenBg = (e) => { const layers = []; for (let p = e; p; p = p.parentElement) { const pc = getComputedStyle(p); const g = gradOf(pc); if (g) { layers.push(g); if (g[3] >= 1) break; } const v = rgb(pc.backgroundColor); if (v && v[3] > 0.02) { layers.push(v); if (v[3] >= 1) break; } }
    let out = [255, 255, 255, 1]; for (const v of layers.reverse()) out = [0, 1, 2].map((i) => Math.round(v[i] * v[3] + out[i] * (1 - v[3]))).concat(1); return out; };
  // THE FRAME COLOUR SEEN (19 Dec 2026, Northwind 2 Research Library: the design's solid hairline #D6CEC0 and the built
  // petrol frame at 18% look the same on ivory, but the compare read the petrol at 100% = 13 "SHAPE frame" items): a
  // see-through frame mixed over what is behind it. Only the compare uses it (strokeSeen); the converter keeps "stroke".
  const seenStroke = (s, a, under) => (s && a < 0.98 && under ? [0, 1, 2].map((i) => Math.round(s[i] * a + under[i] * (1 - a))).concat(1) : s);
  const sides = (c) => ['Top', 'Right', 'Bottom', 'Left'].filter((s) => parseFloat(c[`border${s}Width`]) > 0 && c[`border${s}Style`] !== 'none' && (rgb(c[`border${s}Color`])?.[3] ?? 0) > 0.02);
  // where a thin ::before / ::after line is drawn: an absolute one at its left / top (or right / bottom; % of its box),
  // else in the middle of its box (the grid page's line block)
  // AN IN-FLOW LINE OF A FLEX ROW (19 Dec 2026, samleedesign Home closing section: the ornament ".orn" = a 64px gold line,
  // the star, a 64px gold line, as ::before / ::after of a centred flex row; the measure read only the ::before and put it
  // at the box's LEFT edge (x 100 at 1440, 24 at 390) = a false "MISSING line" every round, and lost the ::after): the
  // ::before ends one gap before the first item, the ::after starts one gap after the last (null = not a flex row /
  // nothing in it: the grid page's own line block, a flex box with only its ::before, stays as before)
  const flowLineLeft = (pc, r, pw) => {
    const e = r.el; if (!e) return null; const c = getComputedStyle(e);
    if (!/flex/.test(c.display) || /column/.test(c.flexDirection)) return null;
    const kids = [...e.children].map((k) => k.getBoundingClientRect()).filter((k) => k.width > 0 || k.height > 0);
    let L; let R;
    if (kids.length) { L = Math.min(...kids.map((k) => k.left)); R = Math.max(...kids.map((k) => k.right)); } else { const rg = document.createRange(); rg.selectNodeContents(e); const tr = rg.getBoundingClientRect(); if (!(tr.width > 0)) return null; L = tr.left; R = tr.right; }
    const gap = parseFloat(c.columnGap) || 0;
    return r.which === '::after' ? R + gap + (parseFloat(pc.marginLeft) || 0) : L - gap - pw - (parseFloat(pc.marginRight) || 0);
  };
  const pseudoLineAt = (pc, r, pw, ph) => {
    const len = (v, of) => { const s = String(v ?? ''); if (s === 'auto' || s === '') return NaN; return /%$/.test(s) ? (parseFloat(s) / 100) * of : parseFloat(s); };
    if (pc.position !== 'absolute') return { left: flowLineLeft(pc, r, pw) ?? r.left, top: r.top + (r.height - ph) / 2 };
    const l = len(pc.left, r.width); const rt = len(pc.right, r.width); const t = len(pc.top, r.height); const b = len(pc.bottom, r.height);
    return { left: r.left + (Number.isFinite(l) ? l : Number.isFinite(rt) ? r.width - pw - rt : 0), top: r.top + (Number.isFinite(t) ? t : Number.isFinite(b) ? r.height - ph - b : (r.height - ph) / 2) };
  };
  const norm = (t) => String(t ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const fam = (f) => String(f ?? '').split(',')[0].replace(/["']/g, '').trim().toLowerCase();
  // item 14 (owner 8 Dec 2026): line height, letter spacing and CAPITALS (text-transform / small caps) are part of a font
  const fontOf = (c) => { const size = parseFloat(c.fontSize) || 0; const lh = c.lineHeight === 'normal' ? size * 1.2 : parseFloat(c.lineHeight) || size * 1.2;
    return { family: fam(c.fontFamily), size: Math.round(size * 10) / 10, weight: +c.fontWeight || 400, italic: c.fontStyle === 'italic', lineHeight: Math.round(lh * 10) / 10, letterSpacing: c.letterSpacing === 'normal' ? 0 : Math.round((parseFloat(c.letterSpacing) || 0) * 10) / 10, caps: c.textTransform === 'uppercase' || /small-caps/.test(c.fontVariant + c.fontVariantCaps) }; };
  // THE SEEN SIZE (Stacy Contact, 9 Dec 2026: a heading with Transforms > Scale 75 (owner methods 1-2) was read at its
  // unscaled 29px): "seen" = the vertical scale of every transform above a text; the compare's TEXT SIZE uses font size
  // x seen. (font.size stays the style's own size: the starter picks the text style from it, and its card method's
  // Scale 90 must not turn p2 into p3 on a second read.)
  const seenScale = (e) => { let s = 1; for (let p = e; p && p.nodeType === 1; p = p.parentElement) { const t = getComputedStyle(p).transform; if (t && t !== 'none') { const m = new DOMMatrix(t); s *= Math.hypot(m.c, m.d) || 1; } } return s; };
  const seenOf = (e) => { const s = seenScale(e); return Math.abs(s - 1) < 0.01 ? {} : { seen: Math.round(s * 1000) / 1000 }; };
  // THE SEEN OPACITY (Stacy Home, 9 Dec 2026: the big "01" in berry at Design > Opacity 12 shows as blush on cream, the
  // check read plain berry): the opacity of the text and every box above it in its section; COLOUR mixes it over the
  // colour behind
  const seenOpOf = (e) => { let o = 1; for (let p = e; p && p.nodeType === 1 && p.tagName !== 'SECTION'; p = p.parentElement) { const v = parseFloat(getComputedStyle(p).opacity); o *= Number.isNaN(v) ? 1 : v; } return o < 0.99 ? { seenOp: Math.round(o * 1000) / 1000 } : {}; };
  // A PERCENT RADIUS (owner 9 Dec 2026, root causes: the MassHealth seal's "50%" was read as 50px, so a round badge was
  // drawn as a card with corners): "50%" is half the box; the same as radiusPx below (this runs in the page)
  const rpx = (v, w, h) => { const s = String(v ?? '').trim().split(/\s+/)[0]; const n = parseFloat(s) || 0; return /%$/.test(s) ? (n / 100) * Math.min(w, h) : n; };
  // all four corners (an ARCH is two round corners, one big corner is one), the clipping parent's too
  const radiiOf = (c, w, h) => ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((k) => Math.round(Math.min(rpx(c[`border${k}Radius`], w, h), w / 2, h / 2)));
  const roundOf = (rad, w, h) => (Math.min(w, h) >= 8 && rad >= Math.min(w, h) / 2 - 1 ? { round: true } : {});
  // a list point's marker: a tick / cross / dot / circle drawn by ::before, or the list's own marker
  const markerOf = (li) => {
    const b = getComputedStyle(li, '::before'); const txt = String(b.content ?? '').replace(/^["']|["']$/g, '').replace(/counter\(\s*[\w-]+\s*(?:,\s*([\w-]+)\s*)?\)/g, (m, st) => `counter(${st ?? 'decimal'})`);
    if (b.content && b.content !== 'none' && b.content !== 'normal' && (txt.trim() || parseFloat(b.width) > 0)) {
      const kind = /[✓✔✅]/.test(txt) ? 'tick' : /[✕✖✗×xX]/.test(txt) ? 'cross' : txt.trim() ? `sign ${txt.trim()}` : (parseFloat(b.borderTopWidth) > 0 && (rgb(b.backgroundColor)?.[3] ?? 0) < 0.99) || (parseFloat(b.borderTopWidth) > 0 && rgb(b.borderTopColor)?.join() !== rgb(b.backgroundColor)?.join()) ? 'circle' : 'dot';
      return { kind, color: rgb(txt.trim() ? b.color : (parseFloat(b.borderTopWidth) > 0 ? b.borderTopColor : b.backgroundColor)), size: Math.round(txt.trim() ? parseFloat(b.fontSize) : parseFloat(b.width) || 0) };
    }
    const lc = getComputedStyle(li); if (lc.display !== 'list-item' || lc.listStyleType === 'none') return { kind: 'none' };
    const m = getComputedStyle(li, '::marker');
    return { kind: /circle/.test(lc.listStyleType) ? 'circle' : /decimal|alpha|roman/.test(lc.listStyleType) ? 'number' : 'dot', color: rgb(m.color || lc.color), size: Math.round(parseFloat(m.fontSize || lc.fontSize)) };
  };
  // A ROW OF MARKED POINTS (8 Dec 2026, Stacy Services: <div class="pts"><span>MassHealth accepted</span>... with a
  // tick ::before) = ONE list, like a <ul>: two or more sibling elements of one tag, each only words + a mark, in a
  // parent with no words of its own (BAD-HABITS #3: never one text block per point)
  const pointRow = (u) => {
    const p = u.parentElement; if (!p || u.tagName === 'LI' || [...p.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
    const kids = [...p.children];
    return kids.length >= 2 && kids.every((k) => k.tagName === u.tagName && k.children.length === 0 && norm(k.textContent) && markerOf(k).kind !== 'none');
  };
  // A NUMBERED STEP'S PARTS (owner, Phase 1 item 4, 10 Dec 2026: "numbered steps = a starter kind: number + title +
  // text"; Stacy Contact / Services / MassHealth: an <ol> drawn as ONE list with mixed fonts per line, split by hand
  // every time): a point's number drawn by ::before (a literal or a CSS counter; a round painted one is a number circle,
  // found below), its parts (2+ children with words, each starting under the one before: title, text), its own box and
  // the colour of its rule. The starter decides whether the list is steps (designSections).
  const stepBits = (u, uc, S) => {
    const out = { lb: (() => { const r = u.getBoundingClientRect(); return { x: Math.round(r.left - S.left), y: Math.round(r.top - S.top), w: Math.round(r.width), h: Math.round(r.height) }; })(), last: order.get(u) + u.getElementsByTagName('*').length };
    const rc = ruleOf(uc)[0]; if (rc) out.ruleColor = rgb(uc[`border${rc[0].toUpperCase()}${rc.slice(1)}Color`]);
    const wordsBox = (n) => { const rg = document.createRange(); rg.selectNodeContents(n); const rs = [...rg.getClientRects()].filter((q) => q.width > 1 && q.height > 1); if (!rs.length) return null;
      const L = Math.min(...rs.map((q) => q.left)); const T = Math.min(...rs.map((q) => q.top)); return { x: L - S.left, y: T - S.top, w: Math.max(...rs.map((q) => q.right)) - L, h: Math.max(...rs.map((q) => q.bottom)) - T, lines: new Set(rs.map((q) => Math.round(q.top / 4))).size }; };
    const b = getComputedStyle(u, '::before'); const ct = String(b.content ?? '');
    if (ct && ct !== 'none' && ct !== 'normal' && !(painted(b) || sides(b).length >= 3)) {
      const idx = [...(u.parentElement?.children ?? [])].filter((x) => x.tagName === u.tagName).indexOf(u) + 1;
      const txt = [...ct.matchAll(/"([^"]*)"|'([^']*)'|counter\([^)]*\)/g)].map((m) => (m[0].startsWith('counter') ? String(idx) : m[1] ?? m[2] ?? '')).join('').trim();
      const first = wordsBox(u);
      if (/^\d{1,3}\.?$/.test(txt) && first) { const f = fontOf(b); const w = parseFloat(b.width) || f.size * 1.4; out.num = { text: txt, x: Math.round(first.x - w - (parseFloat(getComputedStyle(u).columnGap) || 0)), y: Math.round(first.y), w: Math.round(w), h: Math.round(f.lineHeight), font: f, color: rgb(b.color) }; }
    }
    let host = u; while (host.children.length === 1 && ![...host.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) host = host.children[0];
    const kids = [...host.childNodes].filter((n) => n.textContent.trim());
    if (kids.length >= 2 && kids.every((n) => n.nodeType === 1)) {
      const bxs = kids.map(wordsBox);
      if (bxs.every(Boolean) && bxs.slice(1).every((q, i) => q.y >= bxs[i].y + bxs[i].h - 2)) {
        const lead = (n) => [n, ...n.querySelectorAll('*')].find((d) => [...d.childNodes].some((t) => t.nodeType === 3 && t.textContent.trim())) ?? n;
        out.parts = kids.map((n, i) => { const c = getComputedStyle(lead(n)); return { text: norm(n.innerText), html: n.innerHTML, x: Math.round(bxs[i].x), y: Math.round(bxs[i].y), w: Math.round(bxs[i].w), h: Math.round(bxs[i].h), lines: bxs[i].lines, font: fontOf(c), color: rgb(c.color), upper: c.textTransform === 'uppercase' }; });
      }
    }
    return out;
  };
  const ruleOf = (c) => ['Top', 'Bottom'].filter((s) => parseFloat(c[`border${s}Width`]) > 0 && c[`border${s}Style`] !== 'none' && (rgb(c[`border${s}Color`])?.[3] ?? 0) > 0.02).map((s) => s.toLowerCase());
  const order = new WeakMap(); [...document.querySelectorAll('*')].forEach((e, i) => order.set(e, i));
  const TEXT = 'h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,figcaption,dt,dd,label';
  // A SQUARESPACE PAGE: its own sections (section[data-section-id]), as every other check finds them (Stacy Services,
  // 9 Dec 2026: a newer page wraps its 8 sections in article#page-regions > section.region, and "the top sections" were
  // that one wrapper: "the built page 1, s2..s8 MISSING SECTION"). A design or drawing has none: its top sections.
  const sqs = document.querySelector('section[data-section-id]') ? 'section[data-section-id]' : 'section';
  // THE FOOTER (owner, Phase 2 item 11, 10 Dec 2026: "footer vs the approved footer"): with window.__measurePart =
  // 'footer' the page's footer is measured as ONE section (the approved design's <footer> and the built page's
  // #footer-sections hold a different number of inner sections), else the page's sections without header and footer
  const FOOT = typeof window !== 'undefined' && window.__measurePart === 'footer';
  const footEl = FOOT ? [...document.querySelectorAll('#footer-sections, footer')].filter((f) => !f.closest('section') && vis(f)).pop() : null;
  const secs = FOOT ? (footEl ? [footEl] : []) : [...document.querySelectorAll(sqs)].filter((s) => !s.closest('header, footer, #footer-sections') && !s.parentElement?.closest(sqs) && vis(s) && s.getBoundingClientRect().height >= 40);
  // THE HEADER OVER THE FIRST SECTION (owner 8 Dec 2026, Stacy's hero top: design 83px, grid 219px = a real fault): on
  // a Squarespace page the header lies OVER the first section (its grid starts under it); in a design it usually sits
  // above. A section's places are measured from UNDER a header that covers its top, so both mean "under the header".
  const hdrEl = [...document.querySelectorAll('header')].find((h) => !h.closest('section') && vis(h) && h.getBoundingClientRect().top <= 1);
  const hdr = hdrEl ? hdrEl.getBoundingClientRect() : null;
  return { width: innerWidth, ...(hdrEl ? { header: true } : {}), sections: secs.map((sec, i) => {
    const S0 = sec.getBoundingClientRect();
    const under = hdr && hdr.bottom > S0.top + 1 && hdr.top <= S0.top + 1 ? Math.round(hdr.bottom - S0.top) : 0;
    const S = { left: S0.left, top: S0.top + under, width: S0.width, height: S0.height - under, right: S0.right, bottom: S0.bottom };
    // A SECTION'S WAVE EDGE (Wellness Root & Rise, 11 Dec 2026): a full-width svg at the section's foot, a curve filled with
    // the next section's colour = Squarespace's own section divider: its height and whether its middle rises (up)
    const edgeOf = (sv, r) => { if (r.width < S.width - 4 || r.height < 2 || r.height > S.width * 0.12 || Math.abs(r.bottom - S0.bottom) > 3) return null;
      const p = sv.querySelector('path'); const vb = sv.viewBox?.baseVal; if (!p?.isPointInFill || !vb?.width || !vb?.height) return null;
      const top = (fx) => { for (let i = 0; i <= 60; i++) { const pt = sv.createSVGPoint(); pt.x = vb.x + fx * vb.width; pt.y = vb.y + (i / 60) * vb.height; if (p.isPointInFill(pt)) return i / 60; } return 1; };
      const mid = top(0.5); const ends = (top(0.02) + top(0.98)) / 2; if (Math.abs(mid - ends) < 0.08) return null;
      return { h: Math.round(r.height), w: Math.round(r.width), up: mid < ends, fill: rgb(getComputedStyle(p).fill) }; };
    const divider = [...sec.querySelectorAll('svg')].map((sv) => edgeOf(sv, sv.getBoundingClientRect())).find(Boolean) ?? null;
    const box = (r) => ({ x: Math.round(r.left - S.left), y: Math.round(r.top - S.top), w: Math.round(r.width), h: Math.round(r.height) });
    const els = []; const done = new Set();
    // THE SECTION'S OWN BACKGROUND PICTURE (14 Dec 2026, Miss Coincidence Home: the hero's "background: url(hero.jpg)
    // center bottom/cover" on the <section> was never measured, so the grid lost the hero picture and the closing band's):
    // a picture as big as the section, behind everything (k -1), with its CSS place as the focal point
    { const sc = getComputedStyle(sec); const su = /url\(["']?([^"')]+)/.exec(sc.backgroundImage)?.[1];
      const base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, ''); const rel = su && su.startsWith(base) ? su.slice(base.length) : su; // (img/x.jpg, as an <img src>)
      // A BAND, NOT A COVER (14 Dec 2026, About built: "url(quote-thread.jpg) left bottom/100% auto" is a 312px strip
      // at the section's foot; as a native section background it was scaled to cover the section, the heart grew over
      // the words): the painted picture's own box (its natural size from bgSizesLoad); under 85% of the section's
      // height = an ordinary picture block at that place (the starter gives it the page edges when it touches them)
      // THE PICTURE'S OWN LAYER (19 Dec 2026, Northwind About s7 / Home s8 s10: "linear-gradient(...), url(canal.jpg) 50% 50%
      // /cover" computes as position "0% 0%, 50% 50%": the first layer is the overlay gradient's, so the photo got focal 0,0
      // instead of the design's centre): the position and size of the first url() layer
      const layers = (v) => { const out = []; let d = 0; let cur = ''; for (const ch of String(v ?? '')) { if (ch === '(') d += 1; if (ch === ')') d -= 1; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
      const li = Math.max(0, layers(sc.backgroundImage).findIndex((l) => /^url\(/.test(l)));
      const layerOf = (v) => { const p = String(v ?? '').split(','); return (p[li] ?? p[0] ?? '').trim(); };
      const bgPos = layerOf(sc.backgroundPosition); const bgSize = layerOf(sc.backgroundSize);
      const nat = window.__bgSizes?.[su]; let pr = null;
      if (su && nat?.[0] > 0 && nat?.[1] > 0) {
        const [nw, nh] = nat; const bs = bgSize.split(/\s+/); let w; let h;
        if (bs[0] === 'cover' || bs[0] === 'contain') { const k = (bs[0] === 'cover' ? Math.max : Math.min)(S.width / nw, S.height / nh); w = nw * k; h = nh * k; }
        else { const len = (v, ref) => (!v || v === 'auto' ? null : /%$/.test(v) ? (parseFloat(v) / 100) * ref : parseFloat(v)); w = len(bs[0], S.width); h = len(bs[1], S.height); if (w == null && h == null) { w = nw; h = nh; } else if (w == null) w = (h * nw) / nh; else if (h == null) h = (w * nh) / nw; }
        const ps = bgPos.split(/\s+/); const at = (v, free) => (/%$/.test(v ?? '') ? (parseFloat(v) / 100) * free : parseFloat(v) || 0);
        const x = at(ps[0], S.width - w); const y = at(ps[1] ?? '50%', S.height - h);
        const x0 = Math.max(0, x); const y0 = Math.max(0, y); pr = { x: x0, y: y0, w: Math.min(S.width, x + w) - x0, h: Math.min(S.height, y + h) - y0 };
      }
      const src0 = String(su ?? '').split(/[?#]/)[0].split('/').pop();
      if (su && !FOOT && pr && pr.w > 0 && pr.h > 0 && pr.h < 0.85 * S.height) els.push({ kind: 'image', k: -1, x: Math.round(pr.x), y: Math.round(pr.y), w: Math.round(pr.w), h: Math.round(pr.h), src: src0, url: rel, radius: 0, radii: [0, 0, 0, 0], bgBand: true });
      else if (su && !FOOT) els.push({ kind: 'image', k: -1, ...box(S), src: src0, url: rel, radius: 0, radii: [0, 0, 0, 0], sectionBg: true, pos: bgPos }); }
    let bg = painted(getComputedStyle(sec)) || gradOf(getComputedStyle(sec)) ? seenBg(sec) : null; let gradient = gradStops(getComputedStyle(sec));
    // A SEE-THROUGH CARD ON ITS SECTION (15 Dec 2026, Northwind Afterglow s7: white at 5% on ink): with no opaque layer between
    // it and the section, it is mixed over the SECTION's colour (the grid page paints that colour on a sibling
    // .section-background, so mixing up the parents only gave white on the page: #FCF8F5 instead of #2B2534)
    const seenIn = (e) => { const layers = []; for (let p = e; p && p !== sec; p = p.parentElement) { const pc = getComputedStyle(p); const g = gradOf(pc); if (g) { layers.push(g); if (g[3] >= 1) return seenBg(e); } const v = rgb(pc.backgroundColor); if (v && v[3] > 0.02) { layers.push(v); if (v[3] >= 1) return seenBg(e); } }
      if (!bg || !layers.length) return seenBg(e); let out = [bg[0], bg[1], bg[2], 1]; for (const v of layers.reverse()) out = [0, 1, 2].map((i) => Math.round(v[i] * v[3] + out[i] * (1 - v[3]))).concat(1); return out; };
    // (a footer of several painted sections: the colour of the biggest painted part inside it)
    if (FOOT && !bg) { const big = [...sec.querySelectorAll('section, div')].filter((x) => painted(getComputedStyle(x))).map((x) => [x, x.getBoundingClientRect()]).filter(([, r]) => r.width * r.height >= 0.4 * S0.width * S0.height).sort((p, q) => q[1].width * q[1].height - p[1].width * p[1].height)[0]; if (big) bg = seenBg(big[0]); }
    // ONE-SIDE BORDERS (owner 9 Dec 2026, root causes: the step strip's dividers were a border-right on each step and
    // were never measured, so the strip had no lines): a box (with words or not) or its ::before / ::after with one or
    // two bordered sides = a LINE along each such side (3-4 sides = a frame: a button or a card, measured below)
    const lined = new Set();
    for (const e of sec.querySelectorAll('*')) {
      // A LIST'S OWN LINES are never line blocks (owner method, Stacy chat 9 Dec 2026: the li borders crossed the list
      // words at 1440 and floated at 390): the list's own CSS draws them after the build
      // (an ACCORDION's dividers are the native component's own, MassHealth FAQ 9 Dec 2026: never loose line blocks)
      if (e.tagName === 'HR' || e.closest('svg') || e.closest('li, ul, ol') || e.closest('details, .acc-draw, .sqs-block-accordion') || !vis(e)) continue;
      // (the ACCORDION BOX itself, the parent of 2+ <details>: its border-top is the accordion's top line, drawn by the native
      // accordion's look kit part, never a loose line block; 19 Dec 2026, samleedesign Book FAQ: the line block ran through
      // the first question; test/accordion-box-border-not-line)
      if ([...e.children].filter((x) => x.tagName === 'DETAILS').length >= 2) continue;
      // (a LINK's underline drawn as a bottom border (only) under a link in the words is the link's look, not a divider: the
      // native link draws its own; Stacy Contact round 14, the "Coverage" link)
      // (Stacy Home: an inline-block link, and a link in a grid, which is shown as a block: the border hugs its words)
      if (e.closest('a[href]') && sides(getComputedStyle(e)).join() === 'Bottom' && (() => { const rg = document.createRange(); rg.selectNodeContents(e); const tw = rg.getBoundingClientRect().width; return tw > 0 && e.getBoundingClientRect().width <= tw + 24; })()) continue;
      // (a link STYLED AS A BUTTON with only a bottom border = the native Tertiary button's own underline, also when the card
      // stretches it wider than its words: Miss Coincidence Home 14 Dec 2026, 3 card links got a loose line over their words)
      if (e.matches('a[href]') && /\b(btn|button)/i.test(String(e.className)) && sides(getComputedStyle(e)).join() === 'Bottom' && norm(e.innerText)) continue;
      const r = e.getBoundingClientRect();
      const put =(c, R) => { const sd = sides(c); if (!sd.length || sd.length > 2 || Math.max(R.width, R.height) < 12) return false;
        for (const s of sd) { const bw = Math.max(1, parseFloat(c[`border${s}Width`]) || 1); const col = rgb(c[`border${s}Color`]);
          const L = s === 'Right' ? R.left + R.width - bw : R.left; const T = s === 'Bottom' ? R.top + R.height - bw : R.top; const across = s === 'Top' || s === 'Bottom';
          if ((across ? R.width : R.height) >= 12) els.push({ kind: 'line', k: order.get(e), x: Math.round(L - S.left), y: Math.round(T - S.top), w: Math.round(across ? R.width : bw), h: Math.round(across ? bw : R.height), color: col, side: s.toLowerCase() }); }
        return true; };
      if (Math.min(r.width, r.height) > 4 && put(getComputedStyle(e), r)) lined.add(e);
      for (const p of ['::before', '::after']) { const pc = getComputedStyle(e, p); if (pc.content === 'none' || pc.content === 'normal' || pc.display === 'none') continue;
        const num = (v, d) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : d);
        const pw = num(pc.width, r.width); const ph = num(pc.height, r.height);
        const L = pc.position === 'absolute' ? r.left + num(pc.left, num(pc.right, NaN) >= 0 ? r.width - pw - num(pc.right, 0) : 0) : r.left; const T = pc.position === 'absolute' ? r.top + num(pc.top, num(pc.bottom, NaN) >= 0 ? r.height - ph - num(pc.bottom, 0) : 0) : r.top;
        put(pc, { left: L, top: T, width: pw, height: ph }); }
    }
    // A STEP CONNECTOR (owner, Phase 1 item 4: "the native connector shape"): a thin upright bar a list draws with
    // ::before / ::after (between its step circles) = a vertical line (the starter makes it a thin 1-column shape)
    for (const e of sec.querySelectorAll('ol, ul, li')) {
      if (!vis(e)) continue; const r = e.getBoundingClientRect();
      for (const p of ['::before', '::after']) { const pc = getComputedStyle(e, p); if (pc.content === 'none' || pc.content === 'normal' || pc.display === 'none' || pc.position !== 'absolute' || !painted(pc)) continue;
        const w = parseFloat(pc.width) || 0; const top = parseFloat(pc.top); const bot = parseFloat(pc.bottom); const h = parseFloat(pc.height) || (Number.isFinite(top) && Number.isFinite(bot) ? r.height - top - bot : 0);
        if (w > 4 || h < 12) continue;
        const L = r.left + (Number.isFinite(parseFloat(pc.left)) ? parseFloat(pc.left) : r.width - w - (parseFloat(pc.right) || 0)); const T = r.top + (Number.isFinite(top) ? top : r.height - h - (Number.isFinite(bot) ? bot : 0));
        els.push({ kind: 'line', k: order.get(e) + 0.05, x: Math.round(L - S.left), y: Math.round(T - S.top), w: Math.max(1, Math.round(w)), h: Math.round(h), color: rgb(pc.backgroundColor), side: 'left', connector: true }); }
    }
    for (const e of sec.querySelectorAll('*')) {
      if (done.has(e) || e.parentElement?.closest('svg') || !vis(e)) continue;
      const c = getComputedStyle(e); const r = e.getBoundingClientRect();
      // ICONS: a drawn svg (its parts are not measured one by one) (a full-width svg, a section's wave edge, at any height: Wellness Root & Rise 11 Dec 2026, thinner on phones)
      if (e.tagName.toLowerCase() === 'svg') { if (((r.width >= 12 && r.height >= 12) || (r.width >= S.width - 4 && r.height >= 2)) && !e.closest('a, button')) els.push({ kind: 'icon', k: order.get(e), ...box(r), ...(edgeOf(e, r) ? { edge: true } : {}) }); continue; }
      // a background as big as the section is the section's colour, not a shape
      const whole = r.width >= S.width - 4 && r.height >= S.height - 4;
      // (a gradient as big as the section lies over the section's colour: the grid page's .section-background)
      if (whole) { if ((!bg && painted(c)) || gradOf(c)) bg = seenBg(e); if (gradOf(c)) gradient = gradStops(c) ?? gradient; if (e.tagName !== 'IMG') continue; }
      // BUTTONS: a link / button with a fill or a frame; a Squarespace button of any style; an UNDERLINED LINK STANDING
      // ALONE (owner, Phase 1 item 1, 10 Dec 2026: "underlined link = the native TERTIARY button (Squarespace's 3rd button
      // style is the underline), never text + a line block"; Stacy Home "About prenatal support", "Am I covered?"): the
      // only words of its text, underlined (text-decoration or a bottom border); a phone / email link stays a text link
      const styled = /sqs-button-element--(primary|secondary|tertiary)/.test(String(e.className));
      const alone = !styled && e.matches('a[href]') && !/^(tel|mailto):/i.test(e.getAttribute('href') ?? '') && !e.closest('li, nav, details, form, [data-code], .sqs-block-code, .sqs-block-accordion') && norm(e.innerText)
        && (() => { const p = e.closest(TEXT); return !p || !sec.contains(p) || norm(p.innerText) === norm(e.innerText); })()
        && [e, ...e.querySelectorAll('*')].some((d) => /underline/.test(getComputedStyle(d).textDecorationLine) || sides(getComputedStyle(d)).join() === 'Bottom');
      // (a FORM'S SUBMIT BUTTON is a button even with no fill or frame: owner, Phase 2 item 11, 10 Dec 2026, "the form
      // button compared again"; Stacy Contact "Send my review" showed pale with no fill and nothing saw it)
      const submit = e.matches('button') && !!e.closest('form') && e.type === 'submit';
      if (e.matches('a, button') && (painted(c) || sides(c).length >= 3 || styled || alone || submit) && norm(e.innerText)) {
        // the words' own font (a button's words may sit in a span) and how many lines they take (a button never wraps)
        const inner = [...e.querySelectorAll('*')].find((d) => [...d.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) ?? e;
        const brg = document.createRange(); brg.selectNodeContents(e); const blines = new Set([...brg.getClientRects()].filter((q) => q.width > 1 && q.height > 1).map((q) => Math.round(q.top / 6))).size;
        // the button's own Squarespace style on a drawing / built page (order e: the wrong style is a fault)
        const bst = /sqs-button-element--(primary|secondary|tertiary)/.exec(String(e.className))?.[1] ?? e.closest('[data-button-type]')?.getAttribute('data-button-type') ?? null;
        els.push({ kind: 'button', k: order.get(e), ...(bst ? { style: bst } : {}), ...(alone ? { alone: true } : {}), text: norm(e.innerText), label: String(e.textContent).replace(/\s+/g, ' ').trim(), href: e.getAttribute('href') ?? null, ...box(r), font: fontOf(getComputedStyle(inner)), color: rgb(getComputedStyle(inner).color), fill: painted(c) ? rgb(c.backgroundColor) : null, stroke: sides(c).length >= 3 ? rgb(c.borderTopColor) : null, strokeW: sides(c).length >= 3 ? Math.round(parseFloat(c.borderTopWidth) * 10) / 10 : 0, radius: Math.min(rpx(c.borderTopLeftRadius, r.width, r.height), r.height / 2), lines: blines, native: e.closest('[data-native]')?.getAttribute('data-native') ?? null, underline: /underline/.test(c.textDecorationLine + getComputedStyle(inner).textDecorationLine) || sides(c).join() === 'Bottom' || sides(getComputedStyle(inner)).join() === 'Bottom', ...(alone ? { link: true } : {}) });
        for (const d of e.querySelectorAll('*')) done.add(d); continue;
      }
      // PICTURES: an <img>, or a box painted with a url() picture
      const bgUrl = /url\(["']?([^"')]+)/.exec(c.backgroundImage)?.[1];
      if ((e.tagName === 'IMG' || (bgUrl && !whole)) && r.width >= 20 && r.height >= 20) {
        let rad = rpx(c.borderTopLeftRadius, r.width, r.height); let radii = radiiOf(c, r.width, r.height);
        let mask = (c.clipPath && c.clipPath !== 'none') || (c.maskImage && c.maskImage !== 'none') || (c.webkitMaskImage && c.webkitMaskImage !== 'none') ? 'mask' : null;
        for (let p = e.parentElement, n = 0; p && n < 3 && p !== sec; p = p.parentElement, n++) { const pc = getComputedStyle(p); if (pc.overflow === 'hidden' && Math.abs(p.getBoundingClientRect().width - r.width) < 4) { rad = Math.max(rad, rpx(pc.borderTopLeftRadius, r.width, r.height)); const pr = radiiOf(pc, r.width, r.height); radii = radii.map((v, i) => Math.max(v, pr[i])); } if (!mask && ((pc.clipPath && pc.clipPath !== 'none') || (pc.maskImage && pc.maskImage !== 'none') || (pc.webkitMaskImage && pc.webkitMaskImage !== 'none')) && Math.abs(p.getBoundingClientRect().width - r.width) < 4) mask = 'mask'; }
        // (a picture cut by clip-path circle(closest-side) = a round picture the size of its shorter side, centred: Squarespace's
        // Fit + circle, as the grid page and the drawing draw it; 11 Dec 2026)
        const cut = /^circle\((\s*closest-side)?(\s*at 50% 50%)?\s*\)$/.test(String(c.clipPath).trim()) ? (() => { const d = Math.min(r.width, r.height); const L = r.left + (r.width - d) / 2; const T = r.top + (r.height - d) / 2; return { left: L, top: T, width: d, height: d, right: L + d, bottom: T + d }; })() : null;
        if (cut) { rad = cut.width / 2; radii = [rad, rad, rad, rad].map(Math.round); mask = null; }
        const src = String(e.currentSrc || e.src || bgUrl || '').split(/[?#]/)[0];
        const rb = cut ?? r;
        // THE ALT TEXT IS KEPT (19 Dec 2026, Brightleaf Portfolio: the starter wrote alt "" on every photo, so the design's
        // alt words were lost on the built page)
        // ROUND = ALL FOUR corners round (19 Dec 2026, Brightleaf Home: an ARCH 999px 999px 0 0 was read by its top-left
        // corner only, so it became "round" and the converter gave it the oval mask: 7 arch photos drawn as ovals)
        els.push({ kind: 'image', k: order.get(e), ...box(rb), src: src.split('/').pop(), url: e.getAttribute?.('src') || bgUrl || '', alt: e.getAttribute?.('alt') || '', radius: Math.min(rad, rb.height / 2, rb.width / 2), radii, ...roundOf(Math.min(rad, ...radii), rb.width, rb.height), ...(mask ? { mask } : {}) });
        continue;
      }
      // TEXTS: the block text element (h1-h6, p, li, ...) of every own text, measured at its words
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own) {
        const u = e.closest(TEXT) && sec.contains(e.closest(TEXT)) ? e.closest(TEXT) : e;
        if (done.has(u) || u.closest('a, button') && els.some((x) => x.kind === 'button' && x.text === norm(u.closest('a, button').innerText))) continue;
        done.add(u); for (const d of u.querySelectorAll('*')) done.add(d);
        const t = norm(u.innerText); if (!t) continue;
        // A LABEL'S SHORT SIDE LINE (look kit K3; 14 Dec 2026: "WELCOME ----" on Miss Coincidence Home lost its red line, The
        // Book's 4 were put in by hand): a thin ::before / ::after IN THE FLOW of a flex text = a line block beside the words
        if (/flex/.test(getComputedStyle(u).display)) for (const [pn, end] of [['::before', false], ['::after', true]]) {
          const pc = getComputedStyle(u, pn); const pw = parseFloat(pc.width); const ph = parseFloat(pc.height);
          if (pc.content === 'none' || pc.content === 'normal' || pc.display === 'none' || /absolute|fixed/.test(pc.position) || !painted(pc) || !(ph <= 4 && pw >= 24)) continue;
          const tr = document.createRange(); tr.selectNodeContents(u); const rs = [...tr.getClientRects()].filter((q) => q.width > 1 && q.height > 1); if (!rs.length) continue;
          const gap = parseFloat(getComputedStyle(u).columnGap) || 0; const ur = u.getBoundingClientRect();
          const left = end ? Math.max(...rs.map((q) => q.right)) + gap : Math.min(...rs.map((q) => q.left)) - gap - pw;
          els.push({ kind: 'line', k: (order.get(u) ?? 0) + (end ? 0.5 : -0.5), x: Math.round(left - S.left), y: Math.round(ur.top + (ur.height - ph) / 2 - S.top), w: Math.round(pw), h: Math.round(ph), color: rgb(pc.backgroundColor), labelLine: true });
        }
        const rg = document.createRange(); rg.selectNodeContents(u);
        // HANGING SPACES (19 Dec 2026, samleedesign Home phone: 4 centred texts "3-5px right of the middle"): Squarespace
        // text is white-space: pre-wrap, so the space at the end of a wrapped line HANGS past the line's right edge as its
        // own box or at the end of the line's box (by font); it has no ink, but it widened the text's box on the right
        // (middle +half a space). A whitespace run at either END of a line box is trimmed off; a box that is only
        // whitespace goes (test/hanging-space-centre).
        const wsBoxes = []; const tw = document.createTreeWalker(u, NodeFilter.SHOW_TEXT);
        for (let tn = tw.nextNode(); tn; tn = tw.nextNode()) for (const wm of tn.data.matchAll(/\s+/g)) { const wr = document.createRange(); wr.setStart(tn, wm.index); wr.setEnd(tn, wm.index + wm[0].length); wsBoxes.push(...[...wr.getClientRects()].filter((w) => w.width > 0)); }
        const inkOnly = (q) => { let l = q.left; let r = q.right; for (const w of wsBoxes) { if (!(w.top < q.bottom - 1 && w.bottom > q.top + 1)) continue; if (Math.abs(w.right - r) < 0.5 && w.left >= l - 0.5) r = w.left; else if (Math.abs(w.left - l) < 0.5 && w.right <= r + 0.5) l = w.right; } return { left: l, right: r, top: q.top, bottom: q.bottom, width: r - l, height: q.height }; };
        const rs = [...rg.getClientRects()].map(inkOnly).filter((q) => q.width > 1 && q.height > 1); if (!rs.length) continue;
        const L = Math.min(...rs.map((q) => q.left)); const T = Math.min(...rs.map((q) => q.top)); const R = Math.max(...rs.map((q) => q.right)); const B = Math.max(...rs.map((q) => q.bottom));
        const uc = getComputedStyle(u); const lead = [...u.querySelectorAll('*')].find((d) => [...d.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) ?? u;
        const lc = getComputedStyle([...u.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) ? u : lead);
        // the text's own box (inside its padding): the width its words wrap in
        // (a LIST POINT's left padding holds the design's own marker: Squarespace's list block draws its markers inside the
        // block, so the block starts at the point's left edge; MassHealth draft, 9 Dec 2026: the list stood one column in)
        const padL = u.tagName === 'LI' ? 0 : (parseFloat(uc.paddingLeft) || 0);
        const ub = u.getBoundingClientRect(); const bx = ub.left + padL; const bw = ub.width - padL - (parseFloat(uc.paddingRight) || 0);
        // INLINE SCRIPT WORDS (owner 8 Dec 2026, order c): a span in a handwriting font inside a text = an ITALIC word
        // (<em>); one site-wide CSS part makes italic words in headings the script font (the client can edit them)
        const SCRIPTF = /script|vibes|allura|parisienne|tangerine|sacramento|brush|signature|handwrit|cursive|calligra|satisfy|yellowtail|kaushan|pacifico|italianno|petit formal|pinyon|marck|meddon|rouge|qwigley|cookie|mea culpa|ballet|birthstone|corinthia|ephesis|licorice|luxurious|ms madi|send flowers|whisper|windsong/i;
        // A PART SHOWN AS A BLOCK starts a new line (8 Dec 2026, Stacy Home: <b>Book or call</b><span> (a block by CSS)
        // Pick a time</span> was built as "Book or callPick a time"): a <br> before it, as the design shows it
        // (an inline tag that starts below the words before it; real blocks (p, h1-6, div) are split already)
        const rectOf = (s) => { if (s.nodeType !== 3) return s.getBoundingClientRect(); const rg = document.createRange(); rg.selectNodeContents(s); return rg.getBoundingClientRect(); };
        const brk = [...u.querySelectorAll('span,b,strong,em,i,a,small,label,mark,u')].filter((d) => d.textContent.trim() && (() => { for (let s = d.previousSibling; s; s = s.previousSibling) if (s.textContent.trim()) return rectOf(s).bottom <= d.getBoundingClientRect().top + 1; return false; })());
        for (const d of brk) d.setAttribute('data-brk', '1');
        // WORDS IN THEIR OWN COLOUR (19 Dec 2026, samleedesign Home: the gold / emerald italic words of every heading
        // were built in the heading's colour): an inline part whose colour differs from its parent's is marked
        // \u0003r,g,b\u0004 ... \u0005 in the html; textOf turns it into the editor's own colour span (textColourSpans)
        const tcCopy = u.cloneNode(true); { const IN = 'em,i,strong,b,span,mark,u,small'; const o = [...u.querySelectorAll(IN)]; const c = [...tcCopy.querySelectorAll(IN)];
          o.forEach((d, i) => { const a = rgb(getComputedStyle(d).color); const p = rgb(getComputedStyle(d.parentElement).color); if (!a || !p || !c[i] || !norm(d.textContent) || Math.max(...[0, 1, 2].map((j) => Math.abs(a[j] - p[j]))) < 24) return; c[i].insertAdjacentText('afterbegin', `\u0003${a.slice(0, 3).join(',')}\u0004`); c[i].insertAdjacentText('beforeend', '\u0005'); }); }
        const leadFam = fontOf(lc).family; let html = tcCopy.innerHTML.replace(/<([a-z][a-z0-9]*)([^>]*?)\sdata-brk="1"/gi, '<br><$1$2'); let scriptWords = null;
        for (const d of brk) d.removeAttribute('data-brk');
        if (!SCRIPTF.test(leadFam)) {
          const cl = u.cloneNode(true); const orig = [...u.querySelectorAll('*')]; const copy = [...cl.querySelectorAll('*')];
          orig.forEach((d, i) => {
            const f = fontOf(getComputedStyle(d)).family;
            if (!SCRIPTF.test(f) || SCRIPTF.test(fontOf(getComputedStyle(d.parentElement)).family) || !norm(d.textContent)) return;
            const em = document.createElement('em'); em.innerHTML = copy[i].innerHTML; copy[i].replaceWith(em);
            scriptWords = scriptWords ?? { family: f, color: rgb(getComputedStyle(d).color), ratio: Math.round((fontOf(getComputedStyle(d)).size / (fontOf(lc).size || 1)) * 100) / 100 };
          });
          if (scriptWords) html = cl.innerHTML;
        }
        // A WORD BROKEN IN THE MIDDLE (owner 8 Dec 2026, order d): a word whose letters sit on two lines (a word with a
        // hyphen or a slash may break there)
        const broken = [];
        { const tw = document.createTreeWalker(u, NodeFilter.SHOW_TEXT); let n;
          while ((n = tw.nextNode())) for (const mm of n.textContent.matchAll(/[^\s\-\/]{2,}/g)) {
            const wr = document.createRange(); wr.setStart(n, mm.index); wr.setEnd(n, mm.index + mm[0].length);
            if (new Set([...wr.getClientRects()].filter((q) => q.width > 1 && q.height > 1).map((q) => Math.round(q.top / 4))).size > 1) broken.push(mm[0]);
          } }
        // A LIST POINT WHOSE WORDS SIT IN A <p> (14 Dec 2026, a new site's numbered list: Squarespace's list block writes
        // <li><p>words</p></li>, the site's number part draws the number on the p's ::before and the line on the li;
        // the measure took the p as a plain text: 14 "LIST ... built none" + 12 "line: built none" for a list that shows
        // both): the point is the li, its marker the li's own or else the p's ::before
        const pli = u.tagName === 'P' && u.parentElement?.tagName === 'LI' && u.parentElement.firstElementChild === u ? u.parentElement : null;
        const pu = pli ?? u; const puc = pli ? getComputedStyle(pli) : uc;
        const pmark = () => { const m = markerOf(pu); return m.kind === 'none' && pli ? markerOf(u) : m; };
        // A TEXT THAT IS A LINK (19 Dec 2026, Brightleaf Services: the strip's 4 anchor links "Makeup" ... were
        // "MISSING text": no underline in the design = a text, the site's link style underlines them here = a button)
        const linkOf = u.matches('a[href]') ? u : u.closest('a[href]') ?? u.querySelector('a[href]');
        const isLink = !!linkOf && norm(linkOf.innerText) === t;
        els.push({ kind: 'text', k: order.get(u), blk: order.get(u.closest('.fe-block, .fe > .b')) ?? null, tag: u.tagName.toLowerCase(), ...(isLink ? { textLink: true } : {}), ...(scriptWords ? { scriptWords } : {}), ...(broken.length ? { broken } : {}), cls: `${u.className || ''} ${u.parentElement?.className || ''}`.replace(/\s+/g, ' ').trim().slice(0, 120), text: t, html, x: Math.round(L - S.left), y: Math.round(T - S.top), w: Math.round(R - L), h: Math.round(B - T), bx: Math.round(bx - S.left), bw: Math.round(bw), font: fontOf(lc), ...seenOf(u), ...seenOpOf(u), color: rgb(lc.color), align: uc.textAlign, lines: new Set(rs.map((q) => Math.round(q.top / 4))).size, upper: lc.textTransform === 'uppercase' || (/[A-Za-z].*[A-Za-z]/.test(u.innerText) && u.innerText === u.innerText.toUpperCase()), native: u.closest('[data-native]')?.getAttribute('data-native') ?? null,
          // a LINK in the words keeps its own colour (owner 9 Dec 2026, root causes: a berry "Home" link on dark green)
          ...(u.querySelector('a[href]') ? { link: rgb(getComputedStyle(linkInk(u.querySelector('a[href]'))).color) } : u.closest('a[href]') ? { link: rgb(lc.color) } : {}),
          // a word in ANOTHER style inside this text (an inline script word: "What we *do*") = a joined line
          mixed: [...u.querySelectorAll('*')].some((d) => [...d.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && (() => { const f = fontOf(getComputedStyle(d)); const o = fontOf(lc); return !SCRIPTF.test(f.family) && (f.family !== o.family || Math.abs(f.size - o.size) > 2 || f.italic !== o.italic); })()),
          ...(pu.tagName === 'LI' || pointRow(u) ? { marker: pmark(), rule: ruleOf(puc), list: order.get(pu.parentElement) ?? null, ordered: pu.parentElement?.tagName === 'OL', ...stepBits(pu, puc, S),
            // points SIDE BY SIDE (Stacy chat 9 Dec 2026, G: the MassHealth ticks flow in a row, 2 then 1): an inline list
            ...((() => { const tops = [...pu.parentElement.children].map((k) => Math.round(k.getBoundingClientRect().top / 3)); return new Set(tops).size < tops.length; })() ? { inline: true } : {}) } : {}) });
        continue;
      }
      // a LINE drawn by ::before / ::after (the grid page's line block: a 1px bar across its box)
      // (also a VERTICAL one, 1-4px wide and 12px+ tall: the gold dividers between Home's 4 pillars, .pillar+.pillar::before,
      // Miss Coincidence 14 Dec 2026, were never measured)
      const pseudo = ['::before', '::after'].map((p) => getComputedStyle(e, p)).find((pc) => pc.content !== 'none' && pc.content !== 'normal' && pc.display !== 'none' && painted(pc) && ((parseFloat(pc.height) <= 4 && parseFloat(pc.width) >= 12) || (parseFloat(pc.width) <= 4 && parseFloat(pc.height) >= 12)));
      // (an ABSOLUTE line sits where its left / top / right / bottom put it, not in the box's middle: Wellness Root & Rise
      // 11 Dec 2026, .cyc::before top:31px across a tall step strip was read ~40px too low)
      // (a LABEL'S SIDE LINE belongs to the label path above: 17 Dec 2026, orla Contact round 41: the live site writes a
      // label as <pre><code>words</code></pre>, so the flex <pre> has no own words and this path ALSO took its in-flow
      // ::after, at the label's LEFT edge = a false "BASIC LINE OVER TEXT"; test/label-line-pre-code.test.js)
      const labelSide = pseudo && e.matches(TEXT) && /flex/.test(c.display) && !/absolute|fixed/.test(pseudo.position) && parseFloat(pseudo.height) <= 4 && parseFloat(pseudo.width) >= 24 && norm(e.innerText);
      if (pseudo && !own && !labelSide) {
        // (BOTH lines of a flex row, each at its place: flowLineLeft above; 19 Dec 2026)
        const both = ['::before', '::after'].map((p) => [p, getComputedStyle(e, p)]).filter(([, pc]) => pc.content !== 'none' && pc.content !== 'normal' && pc.display !== 'none' && painted(pc) && ((parseFloat(pc.height) <= 4 && parseFloat(pc.width) >= 12) || (parseFloat(pc.width) <= 4 && parseFloat(pc.height) >= 12)));
        const pairRow = both.length === 2 && both.every(([, pc]) => !/absolute|fixed/.test(pc.position)) && flowLineLeft(both[0][1], { el: e, which: '::before', left: r.left, top: r.top, width: r.width, height: r.height }, parseFloat(both[0][1].width)) !== null;
        // (one line only, e.g. the hero's ".orn::before{display:none}" = only its ::after: that one, on ITS side; both[0] is the
        // same pseudo as "pseudo" above, the same test; getComputedStyle gives a new object each call, so never compare them)
        (pairRow ? both : both.slice(0, 1)).forEach(([p, pc], i) => {
          const ph = parseFloat(pc.height); const pw = parseFloat(pc.width); const at = pseudoLineAt(pc, { el: e, which: p, left: r.left, top: r.top, width: r.width, height: r.height }, pw, ph);
          els.push({ kind: 'line', k: order.get(e) + i * 0.01, x: Math.round(at.left - S.left), y: Math.round(at.top - S.top), w: Math.round(pw), h: Math.round(ph), color: rgb(pc.backgroundColor) }); });
        continue;
      }
      // a PANEL drawn by ::before / ::after (15 Dec 2026, Northwind Home: a gold block peeking out behind the mission photos
      // and an aubergine block behind the founder's book, .collage::before / .book-wrap::before, were never measured: the
      // starter lost both and the "photo over card" check could not see them in the design): an ABSOLUTE filled box of
      // 24px+ that does not cover its whole box (a full cover is an overlay / tint) = a shape just behind its box
      for (const p of ['::before', '::after']) {
        const pc = getComputedStyle(e, p);
        // (an OFFSET FRAME, 19 Dec 2026, samleedesign Book: the rose card's ".card::after{inset:-12px -12px 12px 12px;
        // border:1px solid gold}" has no fill, so it was never measured: the drawing's frame shape then took the card's
        // place in the compare = "COLOUR fill: design #E8C4C0, grid none" + "SHAPE frame: design none, grid gold"; a frame
        // of 3+ sides that does not lie exactly on its box is a shape too, a frame with no fill)
        const framed = !painted(pc) && sides(pc).length >= 3;
        if (pc.content === 'none' || pc.content === 'normal' || pc.display === 'none' || pc.position !== 'absolute' || !(painted(pc) || framed)) continue;
        const pw = parseFloat(pc.width); const ph = parseFloat(pc.height);
        if (!(pw >= 24 && ph >= 24)) continue;
        const at = pseudoLineAt(pc, { left: r.left, top: r.top, width: r.width, height: r.height }, pw, ph);
        if (framed ? Math.abs(at.left - r.left) < 4 && Math.abs(at.top - r.top) < 4 && Math.abs(pw - r.width) < 4 && Math.abs(ph - r.height) < 4 : (pw >= r.width * 0.9 && ph >= r.height * 0.9)) continue;
        if (framed) { els.push({ kind: 'shape', k: order.get(e) + 0.3, x: Math.round(at.left - S.left), y: Math.round(at.top - S.top), w: Math.round(pw), h: Math.round(ph), fill: null, stroke: rgb(pc.borderTopColor), radius: 0, blur: false, radii: [0, 0, 0, 0], shadow: null, pseudo: p }); continue; }
        const rad = Math.min(rpx(pc.borderTopLeftRadius, pw, ph), pw / 2, ph / 2);
        els.push({ kind: 'shape', k: order.get(e) - 0.2, x: Math.round(at.left - S.left), y: Math.round(at.top - S.top), w: Math.round(pw), h: Math.round(ph), fill: rgb(pc.backgroundColor), stroke: null, radius: Math.round(rad), ...roundOf(rad, pw, ph), blur: false, radii: [0, 0, 0, 0].map(() => Math.round(rad)), shadow: null, pseudo: true });
      }
      // LINES and SHAPES: painted boxes (a fill or a frame) with no words of their own (a one-side border: lined above)
      if (lined.has(e) && !painted(c)) continue;
      if (!painted(c) && sides(c).length && sides(c).length < 3 && e.closest('li, ul, ol')) continue; // a list's own line (above)
      if (e.tagName === 'HR' || ((painted(c) || sides(c).length) && !own)) {
        const thin = Math.min(r.width, r.height) <= 4 && Math.max(r.width, r.height) >= 12;
        if (e.tagName === 'HR' || thin || (sides(c).length === 1 && Math.min(r.width, r.height) <= 12)) { els.push({ kind: 'line', k: order.get(e), ...box(r), color: rgb(painted(c) ? c.backgroundColor : c[`border${sides(c)[0] ?? 'Top'}Color`]) }); continue; }
        if (r.width < 8 || r.height < 8 || (!painted(c) && sides(c).length < 3)) continue;
        // a PHOTO FRAME wholly covered by its own photo (15 Dec 2026, Northwind Collaboration: .img{background:white} under an
        // object-fit:cover <img>): its colour is never seen, so it is no shape (else the drawing kept a hidden shape exactly
        // under the photo and the live check refused it as stacked). A frame with a border, a shadow or a visible edge stays.
        const only = e.children.length === 1 ? e.firstElementChild : null;
        if (only && only.tagName === 'IMG' && !sides(c).length && (!c.boxShadow || c.boxShadow === 'none') && (() => { const ir = only.getBoundingClientRect(); return ir.left <= r.left + 1 && ir.top <= r.top + 1 && ir.right >= r.right - 1 && ir.bottom >= r.bottom - 1; })()) continue;
        els.push({ kind: 'shape', k: order.get(e), ...box(r), fill: painted(c) ? seenIn(e) : null, stroke: sides(c).length >= 3 ? rgb(c.borderTopColor) : null, ...(sides(c).length >= 3 && rgb(c.borderTopColor)?.[3] < 0.98 ? { strokeSeen: seenStroke(rgb(c.borderTopColor), rgb(c.borderTopColor)[3], seenBg(e)) } : {}), radius: Math.min(rpx(c.borderTopLeftRadius, r.width, r.height), r.height / 2, r.width / 2), ...roundOf(rpx(c.borderTopLeftRadius, r.width, r.height), r.width, r.height), blur: /blur\((?!0px)/.test(c.filter), radii: radiiOf(c, r.width, r.height), shadow: c.boxShadow && c.boxShadow !== 'none' ? c.boxShadow : (() => { for (let p = e.parentElement; p && p !== sec; p = p.parentElement) { const fl = getComputedStyle(p).filter; if (/drop-shadow\(/.test(fl ?? '')) return fl; if (p.classList?.contains('fe-block')) break; } return null; })() });
      }
    }
    // A LIVE SQUARESPACE SHAPE BLOCK (14 Dec 2026, alexmorgan Contact: the 3 hero cards were "MISSING shape 383x296" and
    // their texts "OUTSIDE ITS CARD", although the cards are on the page): on the live site a shape block draws its card
    // as an SVG <path> (fill / stroke on the path, the corners as arcs), not a CSS background like the grid drawing, so
    // the painted-box rule above never saw it. Read the container's box, the path's fill / stroke and the arc radius.
    // its shadow: a drop-shadow() filter on the block's .fe-block box (its data-desktop-drop-shadow is on EVERY shape
    // block, also with no shadow seen: never read)
    // (every box from the shape up to its .fe-block: the list DRAWING puts the filter on .sqs-block-content, so the drawn
    // cards were "SHADOW design a shadow, grid none" in every round: The Book + Home, 14 Dec 2026)
    const liveShadow = (C) => { for (let p = C; p; p = p.parentElement) { const fl = getComputedStyle(p).filter; if (/drop-shadow\(/.test(fl ?? '')) return fl; if (p.classList?.contains('fe-block')) break; } return null; };
    for (const C of sec.querySelectorAll('.sqs-shape-block-container')) {
      const c = getComputedStyle(C); if (painted(c) || sides(c).length >= 3) continue; // a drawing's shape: read above
      const P = C.querySelector('svg path, svg rect, svg circle, svg ellipse'); if (!P || !vis(C)) continue;
      const pc = getComputedStyle(P); const f = rgb(pc.fill); const s = pc.stroke && pc.stroke !== 'none' ? rgb(pc.stroke) : null;
      const filled = !!f && f[3] > 0.02 && (parseFloat(pc.fillOpacity) || 0) > 0.02; const ringed = !!s && s[3] > 0.02 && parseFloat(pc.strokeWidth) > 0;
      if (!filled && !ringed) continue;
      const r = C.getBoundingClientRect();
      // a THIN shape (one side under 8px, the other 12px+) is a LINE: a 1-column shape at Scale 2% is the native way to
      // draw a vertical divider (0.9px wide); it was skipped, so the built dividers were "MISSING line" (15 Dec 2026, a
      // stats card + a timeline line, built and seen at their places)
      if (Math.min(r.width, r.height) < 8 && Math.max(r.width, r.height) >= 12 && filled) { els.push({ kind: 'line', k: order.get(C), ...box(r), color: f, live: true }); continue; }
      if (r.width < 8 || r.height < 8) continue;
      const arc = /A\s*([\d.]+)[ ,]+([\d.]+)/.exec(P.getAttribute('d') ?? ''); const rx = P.tagName.toLowerCase() === 'rect' ? parseFloat(P.getAttribute('rx')) || 0 : arc ? parseFloat(arc[1]) : 0;
      const circle = P.tagName.toLowerCase() === 'circle' || /^(circle|oval|ellipse)$/i.test(C.getAttribute('data-shape-name') ?? '');
      const rad = circle ? Math.min(r.width, r.height) / 2 : Math.min(rx, r.width / 2, r.height / 2);
      // A SEE-THROUGH LIVE SHAPE (15 Dec 2026, Northwind Afterglow s5/s7: white at 6% on aubergine read as solid #FFFFFF =
      // 26 false "CONTRAST #FFFFFF on #FFFFFF" + "COLOUR fill" items): the colour SEEN = the fill mixed over the section
      const fa = filled ? f[3] * (pc.fillOpacity === '' ? 1 : parseFloat(pc.fillOpacity)) : 1;
      const base = bg ?? seenBg(sec);
      const seenFill = filled && fa < 0.98 && base ? [0, 1, 2].map((i) => Math.round(f[i] * fa + base[i] * (1 - fa))).concat(1) : f;
      const sa = ringed ? s[3] * (pc.strokeOpacity === '' ? 1 : parseFloat(pc.strokeOpacity)) : 1;
      els.push({ kind: 'shape', k: order.get(C), ...box(r), fill: filled ? seenFill : null, stroke: ringed ? s : null, ...(ringed && sa < 0.98 ? { strokeSeen: seenStroke(s, sa, filled && fa >= 0.98 ? f : (seenFill && filled ? seenFill : base)) } : {}), radius: Math.round(rad), ...roundOf(rad, r.width, r.height), blur: false, radii: [0, 0, 0, 0].map(() => Math.round(rad)), shadow: liveShadow(C), live: true });
    }
    // a picture / shape that fills the section from its very top: only its part under the header counts
    if (under) for (const x of els) if ((x.kind === 'image' || x.kind === 'shape') && x.y < 0) { x.h += x.y; x.y = 0; }
    // a section without its own colour shows the colour behind it (the page / body), never white by default (item 14 gap)
    if (!bg) for (let p = sec.parentElement; p && !bg; p = p.parentElement) { const c = getComputedStyle(p); if (painted(c) || gradOf(c)) bg = seenBg(p); }
    // GROUPS (item 14 gap 9): a <form> and a part marked data-code="<code part>" are ONE block each, not loose texts;
    // their parts are the elements with k in (k, last]
    const group = (g, kind) => ({ kind, k: order.get(g), last: order.get(g) + g.getElementsByTagName('*').length, ...box(g.getBoundingClientRect()),
      ...(kind === 'form' ? { fields: g.querySelectorAll('input:not([type=hidden]):not([type=submit]),select,textarea').length, name: g.getAttribute('data-form') || g.getAttribute('name') || g.id || null } : kind === 'accordion' ? accOf(g) : kind === 'video' ? { url: vidUrl(g) } : { part: g.getAttribute('data-code') }) });
    // AN ACCORDION (MassHealth FAQ, 9 Dec 2026: the design's open / close questions became loose headings and lines): 2+
    // <details> side by side = Squarespace's own Accordion block (its questions and answers; the first one open when
    // the design opens it)
    const accOf = (g) => { const ds2 = [...g.children].filter((x) => x.tagName === 'DETAILS'); const norm2 = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
      return { items: ds2.map((d) => ({ title: norm2(d.querySelector('summary')?.textContent), body: norm2([...d.children].filter((x) => x.tagName !== 'SUMMARY').map((x) => x.textContent).join(' ')) })), ...(ds2[0]?.open ? { firstOpen: true } : {}), ...(ds2[0]?.querySelector('summary') ? { titleFont: fontOf(getComputedStyle(ds2[0].querySelector('summary'))) } : {}) }; };
    const accs = [...new Set([...sec.querySelectorAll('details')].map((d) => d.parentElement))].filter((p) => [...p.children].filter((x) => x.tagName === 'DETAILS').length >= 2);
    // NUMBERED CIRCLES (owner method 4, 9 Dec 2026: "the starter finds a round element holding a number and builds it as a
    // native circle shape with Stretch OFF + a text block with the number on top, centred"): a round box (16-160px,
    // about as tall as wide, fully rounded, a fill or a ring) that shows only a number, as an element of its own or a
    // ::before / ::after (a CSS counter too: the number = its place among its siblings) = a shape marked "circle" + its
    // number as a text marked "numberIn" on the same box
    {
      const seen = new Set();
      const circle = (c, R, n, e, own) => {
        const w = R.width; const h = R.height; if (!(w >= 16 && w <= 160 && Math.abs(w - h) <= 0.15 * Math.max(w, h))) return;
        if (rpx(c.borderTopLeftRadius, w, h) < Math.min(w, h) / 2 - 1) return;
        const fill = rgb(c.backgroundColor); const bw = parseFloat(c.borderTopWidth) || 0; const ring = bw > 0 && c.borderTopStyle !== 'none' ? rgb(c.borderTopColor) : null;
        const hasFill = !!(fill && fill[3] > 0.02); const hasRing = !!(ring && ring[3] > 0.02); if (!hasFill && !hasRing) return;
        const k = order.get(e); const bx = box({ left: R.left, top: R.top, width: w, height: h });
        if (own) {
          // (a box holding its words is measured as a text: its circle is added as a shape of its own)
          const sh = els.find((x) => x.k === k && x.kind === 'shape');
          if (sh) sh.circle = true; else if (!seen.has(k)) { seen.add(k); els.push({ kind: 'shape', k: k - 0.1, ...bx, fill: hasFill ? fill : null, stroke: hasRing ? ring : null, strokeW: Math.round(bw * 10) / 10, radius: Math.round(Math.min(w, h) / 2), circle: true }); }
          for (const x of els) if (x.kind === 'text' && x.k >= k && x.k <= k + e.getElementsByTagName('*').length) Object.assign(x, { numberIn: true, align: 'center', bx: bx.x, bw: bx.w });
          return;
        }
        if (seen.has(k)) return; seen.add(k);
        els.push({ kind: 'shape', k: k + 0.1, ...bx, fill: hasFill ? fill : null, stroke: hasRing ? ring : null, strokeW: Math.round(bw * 10) / 10, radius: Math.round(Math.min(w, h) / 2), circle: true });
        els.push({ kind: 'text', k: k + 0.2, numberIn: true, tag: 'p', text: n, html: n, ...bx, bx: bx.x, bw: bx.w, font: fontOf(c), color: rgb(c.color), align: 'center', lines: 1, upper: false });
      };
      for (const e of sec.querySelectorAll('*')) {
        if (!vis(e) || e.closest('[data-code], .fe > .b.code, .sqs-block-code, svg')) continue;
        const t = String(e.innerText ?? '').trim();
        if (/^\d{1,3}\.?$/.test(t) && !e.querySelector('img, svg, video') && e.children.length <= 1) circle(getComputedStyle(e), e.getBoundingClientRect(), t.replace('.', ''), e, true);
        for (const p of ['::before', '::after']) {
          const pc = getComputedStyle(e, p); const ct = String(pc.content ?? ''); if (ct === 'none' || ct === 'normal' || pc.display === 'none') continue;
          const lit = /^["'](\d{1,3})\.?["']$/.exec(ct)?.[1];
          // (14 Dec 2026, alexmorgan Services s2 / s4: the number circles part draws li > *:first-child::before counter(); the
          // number is the LI's place in its list, not the child's (always 1: "MISSING text 2".."9")
          const li = e.tagName === 'LI' ? e : (e.parentElement?.tagName === 'LI' && e.parentElement.firstElementChild === e ? e.parentElement : null); const place = (x) => [...(x.parentElement?.children ?? [])].filter((y) => y.tagName === x.tagName).indexOf(x) + 1;
          const n = lit ?? (/counter\(/.test(ct) ? String(li ? place(li) + (parseInt(li.parentElement?.getAttribute('start'), 10) || 1) - 1 : place(e)) : null); if (!n) continue;
          const r = e.getBoundingClientRect(); const pw = parseFloat(pc.width) || 0; const ph = parseFloat(pc.height) || 0; const abs = pc.position === 'absolute';
          const L = abs ? r.left + (parseFloat(pc.left) || 0) : p === '::before' ? r.left : r.right - pw; const T = abs ? r.top + (parseFloat(pc.top) || 0) : p === '::before' ? r.top : r.bottom - ph;
          circle(pc, { left: L, top: T, width: pw, height: ph }, n, e, false);
        }
      }
    }
    // A CALENDAR PICTURE (owner, Phase 1 item 2, 10 Dec 2026: "calendar picture = the native SCHEDULING (Acuity) block,
    // never code"; Stacy Contact s2 / Home s7 drew a month grid as code): a box with 20 or more day numbers (1-31) as
    // separate words = ONE calendar group, the whole code part / code block around it when there is one
    const days = (g) => [...g.querySelectorAll('*')].filter((x) => !x.children.length && /^\d{1,2}$/.test(x.textContent.trim()) && +x.textContent.trim() >= 1 && +x.textContent.trim() <= 31).length;
    const cals = [...new Set([...sec.querySelectorAll('*')].filter((x) => vis(x) && days(x) >= 20 && ![...x.children].some((k) => days(k) >= 20)).map((x) => { const r = x.closest('[data-code], .sqs-block-code'); return r && sec.contains(r) ? r : x; }))];
    const isCal = (P) => cals.some((x) => x === P || P.contains(x) || x.contains(P));
    // A ROUND BADGE (owner, Phase 1 item 3, 10 Dec 2026: "ANY round badge / seal / circle = a native circle shape (Stretch
    // OFF) + text (method 4), not only number circles"; Stacy's seal and MassHealth badge stayed code): a code part
    // whose main box (60% of its width or more) is a circle with a fill or a ring and holds only words is no code part:
    // its circle and words are measured one by one (the starter makes them native)
    const badge = (P) => !isCal(P) && !P.querySelector('img, video, iframe, canvas') && [P, ...P.querySelectorAll('*')].some((x) => {
      const r = x.getBoundingClientRect(); const pr = P.getBoundingClientRect(); const xc = getComputedStyle(x);
      return r.width >= 0.6 * pr.width && r.width >= 16 && Math.abs(r.width - r.height) <= 0.15 * Math.max(r.width, r.height) && rpx(xc.borderTopLeftRadius, r.width, r.height) >= Math.min(r.width, r.height) / 2 - 1 && (painted(xc) || sides(xc).length >= 3);
    });
    const badges = new Set([...sec.querySelectorAll('[data-code], .sqs-block-code')].filter(badge));
    // (KNOWLEDGE USE, owner Phase 2 point 16b, 10 Dec 2026: a calendar or a round badge drawn by a REAL code block of the
    // drawing / the built page, never the design's own data-code marks, is marked "code")
    const realCode = (g) => !!g.closest('.sqs-block-code, .fe > .b.code');
    // A VIDEO PLACE (owner 14 Dec 2026: "videos on the website are never playable"; alexmorgan's TikToks were drawn as a
    // box with a play mark and built as flat pictures): a player frame (an iframe of TikTok / YouTube / Vimeo), a part
    // marked data-video="<link>", or a box holding a PLAY MARK (an img / svg / element named "play", or a ▶ sign) = ONE
    // video group; its parts (cover, mark, caption) are not drawn one by one. Its link: data-video / data-url, the frame's
    // src, or a player link inside / around it
    const PLAYER = /tiktok\.com|youtube(-nocookie)?\.com|youtu\.be|vimeo\.com/i;
    const attrs = (x) => `${x.getAttribute('class') ?? ''} ${x.getAttribute('src') ?? ''} ${x.getAttribute('alt') ?? ''} ${x.getAttribute('aria-label') ?? ''}`;
    const playMark = (x) => vis(x) && (/(^|[\s/_-])play([\s._-]|$|icon)|icon-play|play-?(btn|button|icon|mark)/i.test(attrs(x)) || (!x.children.length && /^[▶►⏵]︎?$/.test(x.textContent.trim())));
    const vidRoot = (m) => { if (m.matches('iframe')) return m; let root = m.parentElement ?? m;
      for (let p = m.parentElement, i = 0; p && p !== sec && i < 4; p = p.parentElement, i += 1) { const pc = getComputedStyle(p); if (p.matches('[data-video]') || /vid|video|reel|tiktok|player|media/i.test(p.getAttribute('class') ?? '') || painted(pc) || /url\(/.test(pc.backgroundImage)) { root = p; break; } }
      return root; };
    const vidUrl = (g) => g.getAttribute('data-video') || g.getAttribute('data-url') || (g.matches('iframe') ? g.src : g.querySelector('iframe')?.src) || [...g.querySelectorAll('a[href]')].map((a) => a.href).find((h) => PLAYER.test(h)) || (PLAYER.test(g.closest('a[href]')?.href ?? '') ? g.closest('a[href]').href : null) || null;
    const vids = [...new Set([...sec.querySelectorAll('[data-video], iframe'), ...[...sec.querySelectorAll('img, svg, span, i, div, button')].filter(playMark)]
      .filter((x) => x.matches('[data-video]') || !x.matches('iframe') || PLAYER.test(x.src)).map((x) => (x.matches('[data-video]') ? x : vidRoot(x))))]
      .filter((x, _, a) => vis(x) && !isCal(x) && !x.closest(FORM_SEL) && !a.some((y) => y !== x && y.contains(x)));
    const groups = [...vids.map((g) => group(g, 'video')), ...[...sec.querySelectorAll(FORM_SEL)].filter((g) => !g.parentElement?.closest(FORM_SEL)).map((g) => group(g, 'form')), ...[...sec.querySelectorAll('[data-code]')].filter((g) => !isCal(g) && !badges.has(g)).map((g) => group(g, 'code')), ...cals.map((g) => ({ ...group(g, 'calendar'), part: g.getAttribute('data-code') ?? null, ...(realCode(g) ? { code: true } : {}) })), ...accs.map((g) => group(g, 'accordion'))].filter((g) => g.w > 0 && g.h > 0);
    const codeBadges = [...sec.querySelectorAll('.sqs-block-code, .fe > .b.code')].filter((P) => !isCal(P) && badge(P) && !P.querySelector('textPath')).map((P) => box(P.getBoundingClientRect())).filter((b) => b.w > 0 && b.h > 0);
    // THE REAL CODE BLOCKS (owner 19 Dec 2026, "his OK CODE replaces native parts"): place, html (no style / script
    // bodies) and words of each, so an approved coded part can stand for the design's native parts (compareMeasures)
    const codes = [...sec.querySelectorAll('.sqs-block-code, .fe > .b.code')].filter((P, _, a) => !isCal(P) && !badge(P) && !a.some((Q) => Q !== P && Q.contains(P))).map((P) => { const mark = P.innerHTML.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '').replace(/\s+/g, ' ').slice(0, 4000);
      return { ...box(P.getBoundingClientRect()), mark, words: mark.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 800) }; }).filter((b) => b.w > 0 && b.h > 0);
    const scheduling = [...sec.querySelectorAll('[data-scheduling], .sqs-block-scheduling, .sqs-block-acuity, iframe[src*="acuityscheduling"]')].filter((x) => !x.parentElement?.closest('[data-scheduling], .sqs-block-scheduling, .sqs-block-acuity')).map((x) => box(x.getBoundingClientRect())).filter((b) => b.w > 0 && b.h > 0);
    // IN A CODE PART (8 Dec 2026, Stacy Services: the seal's "MassHealth accepted" took the place of the tick list's first
    // point, and each fit round pushed the list further down): an element inside a code part (the design's data-code,
    // the drawing's code block, a built code block) pairs only with an element inside a code part
    for (const P of sec.querySelectorAll('[data-code], .fe > .b.code, .sqs-block-code, .acc-draw, .sqs-block-accordion, details')) {
      const k0 = order.get(P); if (k0 == null || badges.has(P) || (P.matches('.fe > .b.code') && badge(P))) continue; const k1 = k0 + P.getElementsByTagName('*').length;
      for (const x of els) if (x.k > k0 && x.k <= k1) x.inPart = true;
    }
    // IN A NATIVE FORM (Stacy Contact, 9 Dec 2026: 144 blocking items, most of them the form's own labels, fields,
    // chips and button): the design's <form>, the drawing's form sample, a built Form block
    // (14 Dec 2026, alexmorgan Contact: the design draws its form as <div data-native="css:form">, no <form>; its 42
    // labels were "MISSING text" and every fix round chased them)
    for (const P of sec.querySelectorAll(`${FORM_SEL}, [data-form], .sqs-block-form`)) {
      const k0 = order.get(P); if (k0 == null) continue; const k1 = k0 + P.getElementsByTagName('*').length;
      for (const x of els) if (x.k > k0 && x.k <= k1) x.inForm = true;
    }
    // IN A VIDEO PLACE (14 Dec 2026, alexmorgan Home s3: the design's placeholder caption "TikTok 1", its wave picture and
    // play mark were MISSING next to the built TikTok players): the player is the content; its inner parts are not page
    // parts and are not compared one by one (a video built as a picture: video-spots.mjs)
    for (const g of groups) if (g.kind === 'video') for (const x of els) if (x.k > g.k && x.k <= g.last) x.inVideo = true;
    // THE SECTION OVERLAY (owner, Phase 1 item 5, 10 Dec 2026: "MEASURE the design's overlay strength, no fixed 40%";
    // Stacy Home s9: a sage-to-berry gradient at .72 was built at 40%): the strongest see-through layer as big as the
    // section (a colour, a gradient's colour stops, a ::before / ::after, a box's opacity) -> { pct, color }
    const overlay = (() => {
      let best = null;
      const take = (cs, w, h, op) => {
        if (w < S.width * 0.9 || h < S.height * 0.8) return;
        const stops = []; const bgc = rgb(cs.backgroundColor); if (bgc && bgc[3] > 0.02) stops.push(bgc);
        if (/gradient/.test(cs.backgroundImage)) for (const m of String(cs.backgroundImage).matchAll(/rgba?\([^)]*\)/g)) { const v = rgb(m[0]); if (v) stops.push(v); }
        if (!stops.length) return;
        const a = (stops.reduce((s, v) => s + v[3], 0) / stops.length) * op;
        if (a <= 0.02 || a >= 0.995) return;
        if (!best || a > best.a) best = { a, color: [0, 1, 2].map((i) => Math.round(stops.reduce((s, v) => s + v[i], 0) / stops.length)) };
      };
      for (const e of [sec, ...sec.querySelectorAll('*')]) {
        if (e.closest('svg') || e.closest('[data-code], .sqs-block-code')) continue;
        const r = e.getBoundingClientRect(); const ec = getComputedStyle(e); let op = 1; for (let p = e; p && p !== sec.parentElement; p = p.parentElement) op *= parseFloat(getComputedStyle(p).opacity) || 1;
        if (e.tagName !== 'IMG') take(ec, r.width, r.height, op);
        for (const p of ['::before', '::after']) { const pc = getComputedStyle(e, p); if (pc.content === 'none' || pc.content === 'normal' || pc.display === 'none') continue;
          take(pc, pc.position === 'absolute' || pc.position === 'fixed' ? r.width : parseFloat(pc.width) || 0, pc.position === 'absolute' || pc.position === 'fixed' ? r.height : parseFloat(pc.height) || 0, op * (parseFloat(pc.opacity) || 1)); }
      }
      return best ? { pct: Math.round(best.a * 100), color: best.color } : null;
    })();
    // the section's own grid step (OK GRID STEP): one column + its gap, one row (its smallest) + its gap
    const fe = sec.querySelector('.fluid-engine'); let step = null;
    if (fe) { const c = getComputedStyle(fe); const nums = (s) => String(s).split(' ').map(parseFloat).filter((x) => !Number.isNaN(x) && x > 0); const cols = nums(c.gridTemplateColumns); const rows = nums(c.gridTemplateRows);
      if (cols.length && rows.length) step = { col: Math.round((cols.reduce((a, b) => a + b, 0) / cols.length + (parseFloat(c.columnGap) || 0)) * 10) / 10, row: Math.round((Math.min(...rows) + (parseFloat(c.rowGap) || 0)) * 10) / 10, rgap: Math.round((parseFloat(c.rowGap) || 0) * 10) / 10 }; }
    // THE GRID'S INNER EDGES (owner, Phase 2 items 8 + 9, 10 Dec 2026): the first and the last column of a Fluid Engine
    // grid are the page margins; a block's room runs from line 2 to the second-last line (minus its gap)
    let inner = null;
    if (fe) { const c = getComputedStyle(fe); const F = fe.getBoundingClientRect(); const cols = String(c.gridTemplateColumns).split(' ').map(parseFloat).filter((x) => !Number.isNaN(x)); const gap = parseFloat(c.columnGap) || 0;
      if (cols.length >= 3) { const L = [F.left - S.left]; cols.forEach((w, k) => L.push(L[L.length - 1] + w + (k < cols.length - 1 ? gap : 0))); inner = { l: Math.round(L[1]), r: Math.round(L[L.length - 2] - gap) }; } }
    return { i, w: Math.round(S.width), h: Math.round(S.height), bg: bg ?? [255, 255, 255, 1], ...(gradient ? { gradient } : {}), ...(divider ? { divider } : {}), id: sec.id || null, els, ...(groups.length ? { groups } : {}), ...(step ? { step } : {}), ...(inner ? { inner } : {}), ...(under ? { under } : {}), ...(overlay ? { overlay } : {}), ...(codeBadges.length ? { codeBadges } : {}), ...(codes.length ? { codes } : {}), ...(scheduling.length ? { scheduling } : {}) };
  }) };
}

/** Runs IN a grid page (the site's real Fluid Engine): the column lines (x from the section's left), the row pitch and
 * the first row's top, of the first section's grid. */
export function gridGeometry() {
  const fes = [...document.querySelectorAll('section .fluid-engine')]; const fe = fes[0]; if (!fe) return null;
  // the FIRST section's grid starts under the header; every other section's grid starts at its own padding (item 14
  // gap, 8 Dec 2026: 216px vs 95px at 1440): topNext = the second section's grid top
  const topOf = (x) => { const w = x.style.alignContent; x.style.alignContent = 'start'; const t = Math.round(x.getBoundingClientRect().top - x.closest('section').getBoundingClientRect().top); x.style.alignContent = w; return t; };
  const topNext = fes[1] ? topOf(fes[1]) : null;
  // rows at their own height: a section's minimum height stretches empty rows (align-content), so it is off here
  const was = fe.style.alignContent; fe.style.alignContent = 'start';
  const sec = fe.closest('section'); const S = sec.getBoundingClientRect(); const F = fe.getBoundingClientRect(); const c = getComputedStyle(fe);
  // measured from under a header that lies over the section (as measureElements does)
  const H = [...document.querySelectorAll('header')].find((h) => !h.closest('section') && h.getBoundingClientRect().height > 0 && h.getBoundingClientRect().top <= 1)?.getBoundingClientRect();
  const under = H && H.bottom > S.top + 1 && H.top <= S.top + 1 ? Math.round(H.bottom - S.top) : 0;
  const cols = c.gridTemplateColumns.split(' ').map(parseFloat).filter((x) => !Number.isNaN(x));
  const gap = parseFloat(c.columnGap) || 0; const lines = [F.left - S.left];
  cols.forEach((w, i) => lines.push(lines[lines.length - 1] + w + (i < cols.length - 1 ? gap : 0)));
  const rows = c.gridTemplateRows.split(' ').map(parseFloat).filter((x) => !Number.isNaN(x));
  const rowGap = parseFloat(c.rowGap) || 0;
  fe.style.alignContent = was;
  return { lines: lines.map((x) => Math.round(x * 10) / 10), colGap: gap, rowH: rows[0] ?? 24, rowGap, pitch: (rows[0] ?? 24) + rowGap, top: Math.round(F.top - S.top) - under, topNext, ...(under ? { under } : {}), width: Math.round(S.width) };
}

/** The grid place [c1, c2, r1, r2] (lines) nearest to a box measured from its section (pure). */
export function snapPlace(b, geo, { text = false } = {}) {
  // a text block's words sit inside its own room (geo.inset): the block reaches that far past the words
  if (text && geo.inset) b = { ...b, x: b.x - geo.inset.left, w: b.w + geo.inset.left + geo.inset.right };
  // a block starts ON a line and ends one column gap BEFORE its end line (the gap belongs to the grid)
  const g = geo.colGap ?? 0; const end = (l, i) => (i === 0 || i === geo.lines.length - 1 ? l : l - g);
  const near = (x, at = (l) => l) => { let best = 0; geo.lines.forEach((l, i) => { if (Math.abs(at(l, i) - x) < Math.abs(at(geo.lines[best], best) - x)) best = i; }); return best + 1; };
  // words never get less room than they had: a text's right edge goes to the next line out (else it wraps once more)
  const out = (x) => { const i = geo.lines.findIndex((l, k) => end(l, k) >= x - 1); return (i < 0 ? geo.lines.length - 1 : i) + 1; };
  let c1 = near(b.x); let c2 = text ? out(b.x + b.w) : near(b.x + b.w, end);
  if (c2 <= c1) c2 = Math.min(c1 + 1, geo.lines.length); if (c2 <= c1) c1 = c2 - 1;
  // a text whose START snapped to the right keeps its words' width (8 Dec 2026, Stacy "I do" at 390: one column for
  // 46px of words, so it wrapped): one more column while the room is narrower than the words
  if (text && (b.lines ?? 1) <= 1 && !b.items && geo.lines[c1 - 1] > b.x + 1) while (c2 < geo.lines.length && end(geo.lines[c2 - 1], c2 - 1) - geo.lines[c1 - 1] < b.w - 1) c2 += 1;
  const r1 = Math.max(1, 1 + Math.round((b.y - geo.top) / geo.pitch));
  const r2 = Math.max(r1 + 1, 1 + (text ? Math.ceil : Math.round)((b.y + b.h - geo.top + geo.rowGap) / geo.pitch - (text ? 0.05 : 0)));
  return [c1, c2, r1, r2];
}

const dist = (a, b) => (a && b ? Math.max(...[0, 1, 2].map((i) => Math.abs(a[i] - b[i]))) : (a || b ? 255 : 0));
const hex = (c) => (c ? `#${c.slice(0, 3).map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()}` : 'none');
const words = (t) => new Set(String(t).split(' ').filter(Boolean));
const overlap = (a, b) => { const A = words(a); const B = words(b); if (!A.size || !B.size) return 0; let n = 0; for (const w of A) if (B.has(w)) n += 1; return n / Math.max(A.size, B.size); };
const iou = (a, b) => { const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)); const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)); const i = x * y; return i / (a.w * a.h + b.w * b.h - i || 1); };

/** Pairs the design's elements with the grid drawing's in one section (pure): [[d, g|null], ...]. */
export function pairSection(ds, gs) {
  const used = new Set(); const out = [];
  // (a design LINE pairs with a THIN SHAPE too: the starter draws a vertical divider as a thin 1-column shape, so the drawn
  // pillar / column dividers were "MISSING line 1x96": Miss Coincidence Home, 14 Dec 2026)
  const thin = (x) => x.kind === 'shape' && Math.min(x.w, x.h) <= 4 && Math.max(x.w, x.h) >= 12;
  // (a design TEXT that is a link, with no underline, pairs with the same words drawn as an UNDERLINED LINK standing
  // alone (the site's link style): the underline is a listed small difference (CURRENT-METHODS 'A text link in the
  // design's own colour / weight / underline'), not a lost text; 19 Dec 2026, Brightleaf Services strip links)
  const linkAsUnderlined = (d, x) => d.kind === 'text' && !!d.textLink && x.kind === 'button' && !!x.alone && x.text === d.text;
  const take = (d, pick) => { const g = pick(gs.filter((x) => !used.has(x) && (x.kind === d.kind || (d.kind === 'line' && thin(x)) || linkAsUnderlined(d, x)) && (d.kind !== 'text' || !!x.inPart === !!d.inPart))); if (g) used.add(g); out.push([d, g ?? null]); };
  const byY = (a, b) => a.y - b.y || a.x - b.x;
  // (the SAME WORDS twice: the NEAREST one, not the first in the page; 19 Dec 2026, Northwind 2 Research Library: the card
  // pill "Research paper" paired with the side list's link "Research Paper" = OUTSIDE ITS CARD + LINK LOST)
  const nearestOf = (list, d) => list.sort((p, q) => (Math.abs(p.x - d.x) + Math.abs(p.y - d.y)) - (Math.abs(q.x - d.x) + Math.abs(q.y - d.y)))[0];
  for (const d of ds.filter((x) => x.kind === 'text' || x.kind === 'button').sort(byY)) {
    // (one text inside the other: both at least 8 characters; MassHealth step 1, 9 Dec 2026: the number "1" on its
    // circle sat inside "...call (617) 905-9861..." and took the step's place in the compare)
    take(d, (c) => nearestOf(c.filter((g) => g.text === d.text), d) ?? c.find((g) => d.text.length >= 16 && Math.min(g.text.length, d.text.length) >= 8 && (g.text.includes(d.text) || d.text.includes(g.text))) ?? c.map((g) => [g, overlap(g.text, d.text)]).filter(([, s]) => s >= 0.8).sort((a, b) => b[1] - a[1])[0]?.[0]);
  }
  const pics = ds.filter((x) => x.kind === 'image').sort(byY);
  for (const d of pics) take(d, (c) => c.find((g) => g.src && g.src === d.src) ?? c.sort(byY)[0]);
  for (const d of ds.filter((x) => x.kind === 'shape' || x.kind === 'line' || x.kind === 'icon').sort((a, b) => b.w * b.h - a.w * a.h)) {
    // (a line: within 48px; else the nearest line of the same direction and a like length within 120px, so a dash moved
    // with its card is a PLACE fault, not MISSING: Wellness Root & Rise 11 Dec 2026, story dashes 54px off = MISSING)
    const lineScore = (g) => { const dd = Math.abs(g.x + g.w / 2 - d.x - d.w / 2) + Math.abs(g.y + g.h / 2 - d.y - d.h / 2); if (dd < 48) return 1;
      const len = (e) => Math.max(e.w, e.h); const flat = (e) => e.w >= e.h;
      return flat(g) === flat(d) && len(g) >= 0.5 * len(d) && len(g) <= 2 * len(d) && dd < 120 ? 0.9 - dd / 1000 : 0; };
    // (a WIDE icon, a section's wave edge: the one of the same width, wherever the section's height put it)
    const wide = (g) => (d.kind === 'icon' && d.w >= 300 && Math.abs(g.w - d.w) <= 8 ? 0.35 : 0);
    // (a small ROUND shape: the nearest round shape within its own size, also when its whole-row size gives it little
    // overlap; 19 Dec 2026, samleedesign Book: the 64px step circles, drawn 91px on 2 rows and 18px to the side, were
    // "MISSING shape 64x64" although they are there: now a SIZE / PLACE note)
    const roundOne = (e) => e.kind === 'shape' && !!(e.circle || isRound(e.radius ?? 0, e.w, e.h)) && Math.max(e.w, e.h) <= 200;
    // (whole rows move a row of step circles apart from the design's tighter steps: within 3 sizes, the nearest first)
    const near = (g) => { if (!(roundOne(d) && roundOne(g) && g.w <= 2 * d.w && g.w >= d.w / 2)) return 0; const lim = 3 * Math.max(d.w, d.h);
      const dd = Math.abs(g.x + g.w / 2 - d.x - d.w / 2) + Math.abs(g.y + g.h / 2 - d.y - d.h / 2); return dd <= lim ? 0.3 + 0.1 * (1 - dd / lim) : 0; };
    // (a FILLED shape pairs with a filled one, a bare FRAME with a frame first, 19 Dec 2026, samleedesign Book phone: the
    // rose card and its offset gold frame overlap each other almost wholly; the frame won by a hair and the compare said
    // "COLOUR fill: design #E8C4C0, grid none" + "design none, grid #E8C4C0")
    const sameKind = (g) => (d.kind === 'shape' && g.kind === 'shape' && !!d.fill === !!g.fill ? 0.05 : 0);
    take(d, (c) => c.map((g) => [g, d.kind === 'line' ? lineScore(g) : Math.max(iou(d, g), wide(g), near(g))]).filter(([, s]) => s >= 0.3).map(([g, sc]) => [g, sc + sameKind(g)]).sort((a, b) => b[1] - a[1])[0]?.[0]);
  }
  return out;
}

const label = (e) => (e.kind === 'text' || e.kind === 'button' ? `${e.kind} "${String(e.text).slice(0, 40)}"` : e.kind === 'image' ? `picture ${e.src || ''} ${e.w}x${e.h}` : `${e.kind} ${e.w}x${e.h} at ${e.x},${e.y}`);

/** The approved design (d) vs the grid drawing (g) at width w (pure): the items, each a fault. */
// LIST MARKS (owner 8 Dec 2026, the Stacy compare): ticks / crosses / circles / lines from CSS have no place in the list
// format, so the DRAWING compare leaves them out (lists: false); the BUILT page compare checks them (lists: true).
/**
 * BASIC CHECKS (owner 8 Dec 2026, order d: "BASIC CHECKS that FAIL the gate, before any pixel tolerance, on the drawing
 * AND the built page, desktop and phone: a word broken in the middle; text outside its card / shape; overlapping blocks;
 * a big empty band compared with the approved design; a heading whose script word is not script"). Pure. ds / gs = one
 * measured section of the design / the other page, pairs = pairSection(ds.els, gs.els). -> fault lines
 */
/**
 * BUTTON STYLES (owner 8 Dec 2026, order e): "map the design's button looks to the 3 native styles (primary / secondary
 * / tertiary); extra looks (e.g. a light pink button) via section CSS. The wrong button style is a fault." Pure.
 * EACH SITE ITS OWN MAP (owner 8 Dec 2026: "the order of the three doesn't matter, but ALL three looks must be
 * native ... Only extra looks beyond three use section CSS. The TOOL sets the site's three button styles automatically
 * from the measured design"): the site kit measures the approved designs (scripts/site-kit.mjs buttonLooksOf) and
 * keeps the map in design/site-kit.json "buttons": { primary: { kind, colour }, ... } (kind fill / outline / text;
 * colour = the fill's #hex). A look goes to the style of its kind (two fills: the nearest colour); no style of its
 * kind: the nearest kind. No map: a filled button = primary, a framed one = secondary, a text one = tertiary.
 */
export const BUTTON_STYLES = ['primary', 'secondary', 'tertiary'];
/** A design card's CSS box-shadow -> the native drop shadow at the site's "lift" level in the shadow's own tint (pure),
 *  or null (no visible shadow). Levels: squarespace/look-rules.mjs SHADOW_LEVELS (owner 6 Dec 2026: soft, light, tinted). */
export function cardShadowOf(css) {
  const s = String(css ?? ''); if (!s || s === 'none') return null;
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)/.exec(s); if (!m) return null;
  if (m[4] != null && Number(m[4]) <= 0.02) return null;
  const hx = (v) => Number(v).toString(16).padStart(2, '0').toUpperCase();
  return { angle: 90, distance: 14, blur: 44, color: `#${hx(m[1])}${hx(m[2])}${hx(m[3])}`, alpha: 0.14 };
}
/** A CSS background-position ("50% 100%", "left bottom", "0px 0px") as a focal point [x, y] 0..1, or null (pure). */
export function bgFocal(pos) {
  const w = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 };
  const p = String(pos ?? '').trim().split(/\s+/).slice(0, 2); if (!p[0]) return null;
  const v = p.map((x) => (x in w ? w[x] : /%$/.test(x) ? parseFloat(x) / 100 : parseFloat(x) === 0 ? 0 : NaN));
  if (v.length === 1) v.push(0.5);
  return v.every((x) => Number.isFinite(x)) ? v.map((x) => Math.min(1, Math.max(0, Math.round(x * 100) / 100))) : null;
}
export const buttonKindOf = (e) => (e.fill ? 'fill' : e.stroke && (e.strokeW ?? 1) > 0 ? 'outline' : 'text');
const rgbOfHex = (h) => (/^#[0-9A-Fa-f]{6}$/.test(String(h)) ? [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16)) : null);
/** The kit's measured button looks next to a design file (design/site-kit.json; a file in design/approved/ looks one up). */
export function kitButtonsNear(file) {
  for (const d of [path.dirname(path.resolve(file)), path.dirname(path.dirname(path.resolve(file)))]) {
    try { const k = JSON.parse(fs.readFileSync(path.join(d, 'site-kit.json'), 'utf8')); if (k?.buttons) return k.buttons; } catch { /* none here */ }
  }
  return null;
}
/** The kit's "buttons" (design/site-kit.json) -> { primary: { kind, colour? }, ... } or null (pure). */
export function buttonMapOf(kit) {
  if (!kit || typeof kit !== 'object') return null;
  const out = {};
  for (const s of BUTTON_STYLES) if (kit[s] && ['fill', 'outline', 'text'].includes(kit[s].kind)) out[s] = { kind: kit[s].kind, ...(kit[s].kind === 'fill' && kit[s].colour ? { colour: kit[s].colour } : {}) };
  return Object.keys(out).length ? out : null;
}
const NEAR_KIND = { fill: ['fill', 'outline', 'text'], outline: ['outline', 'text', 'fill'], text: ['text', 'outline', 'fill'] };
/** The native style of a measured button (pure): map = buttonMapOf(site.buttons) or null, pal = site palette. */
export function buttonStyleOf(e, map = null, pal = {}) {
  const kind = buttonKindOf(e);
  // (a text button, an underlined link included, is always Tertiary: Squarespace's 3rd style IS the underline; owner,
  // Phase 1 item 1, 10 Dec 2026)
  if (kind === 'text') return 'tertiary';
  if (!map) return kind === 'fill' ? 'primary' : kind === 'outline' ? 'secondary' : 'tertiary';
  for (const k of NEAR_KIND[kind]) {
    const cands = BUTTON_STYLES.filter((s) => map[s]?.kind === k);
    if (!cands.length) continue;
    if (cands.length === 1) return cands[0];
    const mine = kind === 'fill' ? e.fill : e.color;
    const near = (s) => { const c = rgbOfHex(pal[map[s].colour] ?? map[s].colour); return c && mine ? dist(mine, c) : 1e9; };
    return [...cands].sort((a, b) => near(a) - near(b))[0];
  }
  return kind === 'fill' ? 'primary' : kind === 'outline' ? 'secondary' : 'tertiary';
}
/** An extra look (pure): a button whose colours are not its style's colours -> { fill?, text } (the build writes them
 *  as section CSS: owner-allowed kind "button look"); null = the native look. With a site map: a style with a colour
 *  must match it; a style without one takes the theme's colours (never an extra look). No map: the theme's button. */
export function extraButtonLook(e, theme, pal, map = null) {
  if (!theme || !e.color) return null;
  const st = buttonStyleOf(e, map, pal); const kind = buttonKindOf(e);
  if (map?.[st]) {
    const c = rgbOfHex(pal[map[st].colour] ?? map[st].colour);
    const sameKind = map[st].kind === kind;
    if (sameKind && !c) return null;
    if (sameKind && dist(kind === 'fill' ? e.fill : e.color, c) <= TOL.colour) return null;
    return { ...(kind === 'fill' ? { fill: hex(e.fill) } : {}), text: hex(e.color) };
  }
  const want = rgbOfHex(pal[theme.button] ?? theme.button); const wantText = rgbOfHex(pal[theme.buttonText] ?? theme.buttonText);
  const native = st === 'primary' ? want && wantText && dist(e.fill, want) <= TOL.colour && dist(e.color, wantText) <= TOL.colour : want && dist(e.color, want) <= TOL.colour;
  if (native) return null;
  return { ...(st === 'primary' ? { fill: hex(e.fill) } : {}), text: hex(e.color) };
}

export const BASIC_KINDS = ['BROKEN WORD', 'OUTSIDE ITS CARD', 'OVERLAP', 'EMPTY BAND', 'SCRIPT WORD', 'WRAPPED BUTTON'];
// (owner 9 Dec 2026, root causes: a text that no longer reads on its section; too much room under a text on the phone)
export const BASIC_KINDS_MORE = ['CONTRAST', 'TOO MUCH ROOM', 'LINE OVER TEXT', 'BUTTON WIDTH', 'BUTTONS APART', 'PHOTO OVER CARD', 'BUTTON OFF CENTRE', 'SQUASHED BUTTON'];
/** A SQUASHED BUTTON (14 Dec 2026, orla The Book phone hero: design 342x50, drawing 343x24 and no fault, as SIZE allows
 *  one grid step; Squarespace's stretched (Fill) button fills its block's height with padding 0, so a 1-row Fill block
 *  draws a 24px button). Pure: dh = the design button's height, gh = the drawn / built one. Squashed = at least 10px
 *  lower than the design AND under 3/4 of it, or a framed / filled button under BUTTON_MIN_H where the design's is not. */
export const BUTTON_MIN_H = 30;
export const squashedButton = (dh, gh, { text = false } = {}) => Number.isFinite(dh) && Number.isFinite(gh) && dh - gh >= 10 && (gh < dh * 0.75 || (!text && gh < BUTTON_MIN_H && dh >= BUTTON_MIN_H));
export const EMPTY_BAND_PX = 120;
/** THE OWNER'S DECIDED SPLIT (9 Dec 2026, MassHealth steps: "one text block, the title line in its native style, the
 *  text line below, no two fonts in one line"): the texts of the grid block of b whose words are in the design's
 *  mixed-font line a (pure; [] unless a is such a line and 2+ parts of one block hold it). */
export function splitParts(a, b, gs) {
  if (!a || !b || !(a.mixed || a.scriptWords) || b.blk == null) return [];
  const ps = (gs?.els ?? []).filter((x) => x.kind === 'text' && x.blk === b.blk && x.text && String(a.text).includes(x.text));
  return ps.length >= 2 ? ps : [];
}
const unionBox = (xs) => { const L = Math.min(...xs.map((x) => x.x)); const T = Math.min(...xs.map((x) => x.y)); return { ...xs[0], x: L, y: T, w: Math.max(...xs.map((x) => x.x + x.w)) - L, h: Math.max(...xs.map((x) => x.y + x.h)) - T }; };
/** The colour a part SHOWS (pure): a text under Design > Opacity mixed over the smallest filled shape around it, else
 *  the section's colour. */
export function seenColour(sec, e) {
  if (!e?.color || !e.seenOp) return e?.color ?? null;
  const card = (sec?.els ?? []).filter((s) => s.kind === 'shape' && s.fill && e.x >= s.x - 2 && e.y >= s.y - 2 && e.x + e.w <= s.x + s.w + 2 && e.y + e.h <= s.y + s.h + 2).sort((p, q) => p.w * p.h - q.w * q.h)[0];
  const under = (card?.fill ?? sec?.bg ?? [255, 255, 255]).slice(0, 3);
  return [...[0, 1, 2].map((i) => Math.round(e.color[i] * e.seenOp + under[i] * (1 - e.seenOp))), 1];
}
/** A DECIDED SPLIT (owner 9 Dec 2026: a line in two fonts = ONE text block, its title line in its own style and the
 *  text below; Stacy Contact round 14: the design's line was paired with the text below only, so its font, size and
 *  the room above it were measured against the wrong part): the pair's grid side becomes the whole block, its title
 *  line's font, decided = the number of parts (pure). */
export function decidedSplits(pairs, els) {
  return pairs.map(([a, b]) => {
    if (!b || a.kind !== 'text') return [a, b];
    const ps = splitParts(a, b, { els }).sort((p, q) => p.y - q.y || p.x - q.x);
    if (ps.length < 2 || ps.map((x) => x.text).join(' ').split(' ').length < String(a.text).split(' ').length) return [a, b];
    return [a, { ...unionBox(ps), text: ps.map((x) => x.text).join(' '), lines: ps.reduce((n, x) => n + (x.lines ?? 1), 0), mixed: true, decided: ps.length }];
  });
}
export function basicFaults(ds, gs, pairs, at, step = null) {
  const out = [];
  const lbl = (e) => `${e.kind} "${String(e.text ?? e.src ?? `${e.w}x${e.h}`).slice(0, 40)}"`;
  const inside = (a, s) => a.x >= s.x - 2 && a.y >= s.y - 2 && a.x + a.w <= s.x + s.w + 2 && a.y + a.h <= s.y + s.h + 2;
  const cards = (sec) => sec.els.filter((s) => s.kind === 'shape' && s.w < sec.w * 0.95);
  const cut = (p, q) => Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 2 && Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 2;
  const of = new Map(pairs.filter(([, b]) => b).map(([a, b]) => [b, a]));
  // 1 a word broken in the middle
  for (const b of gs.els) if (b.broken?.length && !(of.get(b)?.broken?.length)) out.push(`${at} BASIC BROKEN WORD ${lbl(b)}: "${b.broken[0]}" breaks in the middle (a word never breaks: a wider text box, or the design's size)`);
  // 2 a text / button that sits in a card in the design sits in a card here too
  const gc = cards(gs); const dc = cards(ds);
  for (const [a, b] of pairs) if (b && (a.kind === 'text' || a.kind === 'button') && dc.some((s) => inside(a, s)) && !gc.some((s) => inside(b, s))) out.push(`${at} BASIC OUTSIDE ITS CARD ${lbl(a)}: inside its card in the design, ${gc.some((s) => cut(b, s)) ? 'over the card\'s edge' : 'outside every card'} here`);
  // 3 blocks that overlap here but not in the design
  const solid = pairs.filter(([a, b]) => b && /^(text|button|image)$/.test(a.kind));
  for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
    const [a1, b1] = solid[i]; const [a2, b2] = solid[j];
    if (cut(b1, b2) && !cut(a1, a2)) out.push(`${at} BASIC OVERLAP ${lbl(a1)} + ${lbl(a2)}: apart in the design, over each other here`);
  }
  // 3b A CARD TOO (owner 9 Dec 2026, root causes: at 390 the photos ran 24px over the card tops and the check skipped
  // shapes): a text, button or photo apart from a card in the design that is over (or inside) that card here
  const cardPairs = pairs.filter(([a, b]) => b && a.kind === 'shape' && a.w < ds.w * 0.95);
  // (inside a card here and inside a card of the same size in the design = on its own card both times, only the pairing
  // took a neighbour twin: Wellness Root & Rise 11 Dec 2026, 4 like number circles paired one off at 390)
  const twinCard = (a1, b1, a2, b2) => inside(b1, b2) && dc.some((c) => inside(a1, c) && Math.abs(c.w - a2.w) <= 6 && Math.abs(c.h - a2.h) <= 6);
  for (const [a1, b1] of solid) for (const [a2, b2] of cardPairs) if (cut(b1, b2) && !cut(a1, a2) && !twinCard(a1, b1, a2, b2)) out.push(`${at} BASIC OVERLAP ${lbl(a1)} + card ${a2.w}x${a2.h}: apart in the design, ${inside(b1, b2) ? 'inside that card' : 'over that card\'s edge'} here`);
  // 4 a big empty band: the largest empty height between the parts (and above the first) against the design's
  const band = (sec) => { const iv = sec.els.filter((e) => e.h > 0).map((e) => [e.y, e.y + e.h]).sort((p, q) => p[0] - q[0]); let top = 0; let best = 0;
    for (const [y0, y1] of iv) { best = Math.max(best, y0 - top); top = Math.max(top, y1); } return best; };
  const limit = Math.max(EMPTY_BAND_PX, 2 * (step?.row ?? 0));
  if (ds.els.length && gs.els.length && band(gs) - band(ds) > limit) out.push(`${at} BASIC EMPTY BAND: an empty band of ${Math.round(band(gs))}px, the design's largest is ${Math.round(band(ds))}px (more than ${Math.round(limit)}px more)`);
  // 5 a heading's script words stay script
  for (const [a, b] of pairs) if (b && a.kind === 'text' && a.scriptWords && !b.scriptWords) out.push(`${at} BASIC SCRIPT WORD ${lbl(a)}: its script words ("${a.scriptWords.family}") are not script here (an italic word + the site kit's "heading script words" part)`);
  // 6 a button never breaks onto 2 lines (owner 8 Dec 2026: "widen them, count it as a basic fault")
  for (const b of gs.els) if (b.kind === 'button' && (b.lines ?? 1) > 1) out.push(`${at} BASIC WRAPPED BUTTON ${lbl(b)}: ${b.lines} lines (a button never wraps: a wider button block)`);
  // 7 CONTRAST (owner 9 Dec 2026, root causes: the hero's script line and the "Home" link were berry on dark green): a
  // text or link that reads in the design (3:1 against what is behind it) reads here too
  const behind = (sec, e) => { const c = sec.els.filter((s) => s.kind === 'shape' && s.fill && inside(e, s)).sort((p, q) => p.w * p.h - q.w * q.h)[0]; return (c?.fill ?? sec.bg ?? [255, 255, 255]).slice(0, 3); };
  for (const [a, b] of pairs) {
    if (!b || a.kind !== 'text') continue;
    for (const [what, ca, cb] of [['its words', a.color, b.color], ['its link', a.link, b.kind === 'text' ? b.link : null]]) {
      if (!ca || !cb) continue;
      const da = contrastOf(ca.slice(0, 3), behind(ds, a)); const db = contrastOf(cb.slice(0, 3), behind(gs, b));
      if (da >= 3 && db < 3) { out.push(`${at} BASIC CONTRAST ${lbl(a)}: ${what} ${hex(cb)} on ${hex(behind(gs, b))} = ${Math.round(db * 10) / 10}:1 (design ${Math.round(da * 10) / 10}:1; at least 3:1: a colour that reads on this section's theme)`); break; }
    }
  }
  // 9 STARTER GAPS (Stacy chat 9 Dec 2026, after the root-cause batch the gate still passed these):
  // 9a a LINE THROUGH A TEXT: a line crossing a text's box (not at its edge) where the design's line crosses no text
  const crosses = (l, t) => Math.min(l.x + l.w, t.x + t.w) - Math.max(l.x, t.x) > 2 && l.y + l.h > t.y + 3 && l.y < t.y + t.h - 3 && (l.w >= l.h || (l.x > t.x + 3 && l.x < t.x + t.w - 3));
  const words = (sec) => sec.els.filter((t) => t.kind === 'text' || t.kind === 'button');
  for (const b of gs.els.filter((x) => x.kind === 'line')) {
    const t = words(gs).find((x) => crosses(b, x)); if (!t) continue;
    const a = of.get(b); if (a ? words(ds).some((x) => crosses(a, x)) : ds.els.some((l) => l.kind === 'line' && words(ds).some((x) => crosses(l, x)))) continue;
    out.push(`${at} BASIC LINE OVER TEXT ${lbl(t)}: a line ${b.w}x${b.h} runs through its words (a list's own lines come from its CSS; a divider sits beside the text)`);
  }
  // 9b a BUTTON'S WIDTH: drawn far wider or narrower than approved (Fill where the design is natural, Fit where it fills)
  for (const [a, b] of pairs) if (b && a.kind === 'button' && Math.abs(b.w - a.w) > Math.max(40, a.w * 0.2)) out.push(`${at} BASIC BUTTON WIDTH ${lbl(a)}: ${Math.round(b.w)}px wide, the design ${Math.round(a.w)}px (${b.w > a.w ? 'Fill where the design is its natural width' : 'Fit where the design fills its width'})`);
  // 9b2 A BUTTON'S HEIGHT: drawn / built much lower than approved = squashed (squashedButton)
  for (const [a, b] of pairs) if (b && a.kind === 'button' && squashedButton(a.h, b.h, { text: !a.fill && !a.stroke })) out.push(`${at} BASIC SQUASHED BUTTON ${lbl(a)}: ${Math.round(b.h)}px high, the design ${Math.round(a.h)}px (a Fill button fills its block's height with no padding: give its block the design's height, e.g. one more row)`);
  // 9c TWO BUTTONS SIDE BY SIDE stay together: their gap here at most 24px more than the design's
  const dbs = ds.els.filter((x) => x.kind === 'button').sort((p, q) => p.x - q.x); const gOf = new Map(pairs.filter(([, b]) => b));
  for (let i = 0; i + 1 < dbs.length; i++) {
    const a1 = dbs[i]; const a2 = dbs[i + 1]; const ga = a2.x - (a1.x + a1.w); if (!sameLine(a1, a2) || ga < -2 || ga > 48) continue;
    const b1 = gOf.get(a1); const b2 = gOf.get(a2); if (!b1 || !b2) continue; const gb = b2.x - (b1.x + b1.w);
    if (!sameLine(b1, b2) || gb - ga > 24) out.push(`${at} BASIC BUTTONS APART ${lbl(a1)} + ${lbl(a2)}: side by side ${Math.round(ga)}px apart in the design, ${sameLine(b1, b2) ? `${Math.round(gb)}px apart` : 'not on one line'} here (neighbouring blocks, the pair aligned towards each other)`);
  }
  // 9e A BUTTON CENTRED IN ITS CARD stays centred in it (Stacy Services H, 9 Dec 2026: the phone card buttons sat to
  // the right, 1 column in on the left and none on the right): middles within 4px in the design -> within 12px here
  for (const [a, b] of pairs) {
    if (!b || a.kind !== 'button') continue;
    const ca = cards(ds).filter((c) => inside(a, c)).sort((p, q) => p.w * p.h - q.w * q.h)[0]; const cb = ca && gOf.get(ca); if (!cb) continue;
    const da = a.x + a.w / 2 - (ca.x + ca.w / 2); const db = b.x + b.w / 2 - (cb.x + cb.w / 2);
    if (Math.abs(da) <= 4 && Math.abs(db) > 12) out.push(`${at} BASIC BUTTON OFF CENTRE ${lbl(a)}: centred in its card in the design, ${Math.round(Math.abs(db))}px to the ${db > 0 ? 'right' : 'left'} of its card's middle here (a Fill button widens on both sides; the card's full width + Scale)`);
  }
  // 9d A PHOTO OVER A CARD even when the pair is not found: more photo-over-card overlaps here than in the design
  const photoCard = (sec) => { let n = 0; for (const p of sec.els.filter((x) => x.kind === 'image')) for (const c of cards(sec)) if (!inside(p, c) && !inside(c, p) && cut(p, c)) n += 1; return n; };
  if (photoCard(gs) > photoCard(ds) && !out.some((l) => /BASIC OVERLAP .*card/.test(l))) out.push(`${at} BASIC PHOTO OVER CARD: ${photoCard(gs)} photo(s) run over a card's edge here, the design ${photoCard(ds)} (apart stays apart)`);
  // 8 TOO MUCH ROOM (owner 9 Dec 2026, root causes: at 390 the card headings' rows were sized for the design's 28-30px,
  // Squarespace draws them at 24px, so ~115px stood under them where the design has ~20px): the space under a text before
  // the next part in its column is at most 2 grid rows (48px) more than in the design, at EVERY width (the Stacy chat,
  // 9 Dec 2026: ~50px too much under the card headings at 1440 too)
  {
    const lim = Math.max(48, 2 * (step?.row ?? 0)); const live = pairs.filter(([, b]) => b);
    const below = (sec, e, side) => live.map((p) => p[side]).filter((x) => x !== e && x.kind !== 'shape' && x.y >= e.y + e.h - 2 && Math.min(x.x + x.w, e.x + e.w) - Math.max(x.x, e.x) > 2).sort((p, q) => p.y - q.y)[0];
    for (const [a, b0] of live) {
      if (a.kind !== 'text') continue;
      // (a decided split: the room is measured under the whole block, not under its title line)
      const ps = splitParts(a, b0, gs); const b = ps.length >= 2 ? unionBox(ps) : b0;
      const na = below(ds, a, 0); const nb = below(gs, b, 1); if (!na || !nb || of.get(nb) !== na) continue;
      const ga = na.y - (a.y + a.h); const gb = nb.y - (b.y + b.h);
      // (a NATIVE FORM between the two: its height is the site's Form block, not rows; 14 Dec 2026, orla In Sync: the
      // note under the story form was counted as 200px too far from the text above the form)
      if ((gs.groups ?? []).some((x) => x.kind === 'form' && x.y >= b.y + b.h - 2 && x.y + x.h <= nb.y + 2 && Math.min(x.x + x.w, b.x + b.w) - Math.max(x.x, b.x) > 2)) continue;
      if (gb - ga > lim) out.push(`${at} BASIC TOO MUCH ROOM under ${lbl(a)}: ${Math.round(gb)}px before ${lbl(na)}, the design ${Math.round(ga)}px (rows from the real text size: fewer rows)`);
    }
  }
  return out;
}

// ---------------------------------------------------------------- PHASE 2: THE CHECKS (owner, 10 Dec 2026)
// Each is a BASIC kind (blocks the test build, the look round and the gate), on the drawing and the built page.
// (the measure's colour marks \u0003r,g,b\u0004 ... \u0005 are not words: a link with its colour span INSIDE the <a>,
// the method of CURRENT-METHODS "Text", read as "142 47 61 consciousness" = LINK LOST; Northwind 2 Research Library 19 Dec)
const wordsOf = (h) => String(h ?? '').replace(/\u0003[^\u0004]*\u0004/g, '').replace(/\u0005/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** The words of every link in a text's html (pure). */
export const linkWordsOf = (html) => [...String(html ?? '').matchAll(/<a\b[^>]*\bhref=[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => wordsOf(m[1])).filter(Boolean);
/** THE KNOWLEDGE THE CHECK USES (owner, Phase 2 point 16b a, 10 Dec 2026: "for each design element, look up the
 *  knowledge; when it names a native way and the build used something else (code, CSS, text + line) = a fault, unless
 *  the owner allowed it"). Each rule names its row in knowledge/NATIVE-PLAYBOOK.md "Owner methods". */
export const KNOWLEDGE_RULES = [
  { row: 'An underlined link standing alone', native: 'the native Tertiary button with its own link' },
  { row: 'A calendar picture', native: 'the native Scheduling (Acuity) block' },
  { row: 'A round badge / seal / circle with words', native: 'a native circle shape (Stretch OFF) + its words as text blocks' },
];
const KN = Object.fromEntries(KNOWLEDGE_RULES.map((r) => [r.row, r]));
const notUsed = (at, row, what) => `${at} BASIC KNOWLEDGE NOT USED (playbook: ${row}): ${what} -> ${KN[row].native} (an owner exception only with his OK ACCEPT)`;
/** 16b a: the knowledge use check of one section (pure). ds / gs = the design / the other page measured; pairs = their
 *  pairs. The other page's own flags: groups[].code (a calendar inside a real code block), codeBadges (a round badge
 *  drawn by a code block), scheduling (a native Scheduling block). */
export function knowledgeFaults(ds, gs, pairs, at) {
  const out = [];
  // 1 an underlined link standing alone in the design, a TEXT (a text link, + a line) here
  for (const [a, b] of pairs) if (!b && a.kind === 'button' && a.link) {
    const t = gs.els.find((x) => x.kind === 'text' && (x.text === a.text || linkWordsOf(x.html).includes(a.text)));
    if (t) out.push(notUsed(at, 'An underlined link standing alone', `"${a.text}" is a text${gs.els.some((l) => l.kind === 'line' && Math.abs(l.y - (t.y + t.h)) <= 12) ? ' + a line' : ''} here`));
  }
  // 2 a calendar picture in the design: a native Scheduling block here, never a calendar drawn by code or as a picture
  if ((ds.groups ?? []).some((x) => x.kind === 'calendar') && !(gs.scheduling ?? []).length) {
    const cal = (gs.groups ?? []).find((x) => x.kind === 'calendar');
    out.push(notUsed(at, 'A calendar picture', cal ? `the calendar is drawn ${cal.code ? 'by a code block' : 'as a picture of days'} here` : 'no Scheduling block here'));
  }
  // 3 a round badge drawn by a code block (a code part kept as a default; curved words are the one exception)
  for (const c of gs.codeBadges ?? []) out.push(notUsed(at, 'A round badge / seal / circle with words', `a code block draws a round badge ${c.w}x${c.h} at x ${c.x}, y ${c.y}`));
  return out;
}
/** Item 11 (owner, Phase 2): A LINK CHECK BEFORE "DONE" (Stacy Home: 4 texts lost their links to /services and
 *  /masshealth, found after the publish): every link of the design (a text's linked words, a button's address) is a
 *  link here too (pure). */
export function linkFaults(pairs, at) {
  const out = [];
  for (const [a, b] of pairs) {
    if (!b) continue;
    // (a text link paired with an underlined link: its address is the link; 19 Dec 2026)
    if (a.kind === 'text' && b.kind === 'button') { if (!b.href) out.push(`${at} BASIC LINK LOST ${label(a)}: a link in the design, here it has no address`); continue; }
    if (a.kind === 'text') { const have = new Set(linkWordsOf(b.html)); for (const l of linkWordsOf(a.html)) if (!have.has(l)) out.push(`${at} BASIC LINK LOST "${l.slice(0, 40)}": a link in the design (in ${label(a)}), plain words here (every link of the design stays a link: its page or section)`); }
    if (a.kind === 'button' && a.href && !b.href) out.push(`${at} BASIC LINK LOST ${label(a)}: the design's button opens ${a.href}, here it has no address`);
  }
  return out;
}
/** A PHOTO AT THE PAGE EDGE (owner, Phase 2 answer Q-P2-MARGINS, 10 Dec 2026: "photos / image blocks may touch the page
 *  edge ONLY when the approved design shows it"): a photo touching the section's left / right side here whose design
 *  photo stays inside is a fault (pure; ds / gs = the design / the other page's section, pairs = their pairs). */
export function edgePhotoFaults(ds, gs, pairs, at) {
  const edge = (x, sw) => x.x <= 1 || x.x + x.w >= sw - 1;
  return pairs.filter(([a, b]) => b && a.kind === 'image' && b.kind === 'image' && edge(b, gs.w) && !edge(a, ds.w))
    .map(([a, b]) => `${at} BASIC PHOTO AT THE PAGE EDGE ${label(a)}: it touches the page edge here (x ${Math.round(b.x)}, ${Math.round(b.w)}px wide), the approved design keeps it inside the grid margins`);
}
/** Item 11 (owner, Phase 2: "the form button compared again", undoing the effect of b7af381): the design form's button
 *  is on the page, with the design's fill (pure; ds0 / gs0 = the sections WITH their form parts). */
export function formButtonFaults(ds0, gs0, at, tol = TOL) {
  const out = [];
  const mine = (s) => (s?.els ?? []).filter((x) => x.inForm && x.kind === 'button');
  const built = mine(gs0);
  for (const a of mine(ds0)) {
    const b = built.find((x) => x.text === a.text) ?? built[0];
    if (!b) { out.push(`${at} BASIC FORM BUTTON ${label(a)}: the design's form button is not on the page`); continue; }
    if (a.fill && !b.fill) out.push(`${at} BASIC FORM BUTTON ${label(a)}: no fill here, the design ${hex(a.fill)} (the Form block's button style: a filled site button)`);
    else if (a.fill && dist(a.fill, b.fill) > tol.colour) out.push(`${at} BASIC FORM BUTTON ${label(a)} fill: design ${hex(a.fill)}, here ${hex(b.fill)}`);
  }
  return out;
}
/** Item 9 (owner, Phase 2: "Squarespace can't size text separately on the phone. Widen the block as far as the grid
 *  allows and let the text wrap: NOT a fault. Never shrink / Scale text to match the design on the phone"): at a phone
 *  width a text that wraps more than the design while its block could be wider (a column or more of free room up to its
 *  card's edge, its neighbours or the grid's inner edges) is a fault; the wrap itself is not (pure). */
export function phoneTextFaults(gs, pairs, at, w, { version } = {}) {
  if (w >= 768 || !gs?.inner) return [];
  const out = []; const col = gs.step?.col ?? 40;
  const inside = (e, s) => e.x >= s.x - 2 && e.y >= s.y - 2 && e.x + e.w <= s.x + s.w + 2 && e.y + e.h <= s.y + s.h + 2;
  for (const [a, b] of pairs) {
    if (!b || a.kind !== 'text' || b.inPart || b.inForm || !(b.lines > (a.lines ?? 1))) continue;
    const bx = b.bx ?? b.x; const bw = b.bw ?? b.w;
    const card = gs.els.filter((s) => s.kind === 'shape' && s.w < gs.w * 0.95 && inside(b, s)).sort((p, q) => p.w * p.h - q.w * q.h)[0];
    // CHECK VERSION 10 (owner 14 Dec 2026, question Q-PHONE-TEXT-IN-CARD): in a card the room ends ONE grid column inside
    // the card's edge (the text keeps off the "wall"); before v10 the room ran up to the card's edge
    const inset = card && Number(version) >= 10 ? col : 0;
    let L = card ? card.x + inset : gs.inner.l; let R = card ? card.x + card.w - inset : gs.inner.r;
    for (const x of gs.els) {
      if (x === b || x === card || x.kind === 'shape' || x.kind === 'line' || Math.min(x.y + x.h, b.y + b.h) - Math.max(x.y, b.y) <= 2) continue;
      if (x.x + x.w <= bx + 2) L = Math.max(L, x.x + x.w); else if (x.x >= bx + bw - 2) R = Math.min(R, x.x);
    }
    if (R - L - bw >= col) out.push(`${at} BASIC PHONE TEXT NARROW ${label(a)}: ${b.lines} lines here, the design ${a.lines ?? 1}; its block is ${Math.round(bw)}px of ${Math.round(R - L)}px free (widen the block as far as the grid allows and let it wrap; never a smaller text or Scale on the phone)`);
  }
  return out;
}
/** Item 11 (owner, Phase 2: "the minimum hero space (96px)", blocking; Stacy Contact: the hero's words 83px under the
 *  header): the space above the hero's first words (under the header) and, on a drawing, below its last part to the
 *  next section's first part: at least 96px at a desktop width, 64px at a phone width (pure; d / g = measured pages).
 *  The built page's space below is the gate's own hero check (design-vs-built.mjs heroSpaceItems). */
export const HERO_MIN = { desktop: 96, phone: 64 };
export function heroSpaceFaults(g, w, { below = true } = {}) {
  const s1 = g?.sections?.[0]; if (!s1 || !g.header) return []; // (a real page: the site's header above its first section)
  const min = w < 768 ? HERO_MIN.phone : HERO_MIN.desktop; const out = [];
  const words = (s) => (s?.els ?? []).filter((e) => (e.kind === 'text' || e.kind === 'button') && !e.inPart && e.h > 0);
  const ws = words(s1);
  if (ws.length) { const top = Math.min(...ws.map((e) => e.y)); if (top < min) out.push(`${w}px s1 BASIC HERO SPACE: the hero's first words are ${Math.round(top)}px under the ${s1.under ? 'header' : 'section top'} (at least ${min}px)`); }
  const s2 = g.sections[1]; const all1 = (s1.els ?? []).filter((e) => e.h > 0 && e.w < s1.w * 0.95); const all2 = (s2?.els ?? []).filter((e) => e.h > 0 && e.w < s2.w * 0.95);
  if (below && all1.length && all2.length) { const sp = s1.h - Math.max(...all1.map((e) => e.y + e.h)) + Math.min(...all2.map((e) => e.y)); if (sp < min) out.push(`${w}px s1 BASIC HERO SPACE below: ${Math.round(sp)}px between the hero's last part and the next section's first part (at least ${min}px)`); }
  return out;
}

/** Item 11 (owner, Phase 2, 10 Dec 2026: "footer vs the approved footer"; she wants her LOGO PICTURE, as live now):
 *  the approved design's footer against the built site's footer, both measured as ONE section (measureElements with
 *  window.__measurePart = 'footer'). Every compare fault is an item "SITE FOOTER <w>px ..."; a design picture (her logo)
 *  shown as words on the site is named on its own. A phone text wrap stays a native limit (item 9). Pure. */
export function footerItems(d, b, w, tol = TOL) {
  if (!d?.sections?.length) return [];
  if (!b?.sections?.length) return [`SITE FOOTER ${w}px: the built site has no footer (the approved design has one)`];
  const out = [];
  const pics = (m) => m.sections[0].els.filter((e) => e.kind === 'image').length;
  if (pics(b) < pics(d)) out.push(`SITE FOOTER ${w}px LOGO PICTURE: the approved footer has ${pics(d)} picture(s), the built footer ${pics(b)} (the footer plan keeps the brand as its picture, never as words)`);
  const { faults } = splitNativeLimits(compareMeasures({ sections: d.sections.slice(0, 1) }, { sections: b.sections.slice(0, 1) }, w, tol, { other: 'built' }));
  out.push(...faults.filter((x) => !/FORM INSIDE/.test(x)).map((x) => `SITE FOOTER ${x}`));
  return out;
}

/** A corner at (about) half the element's short side: a full round end (arch / pill / circle). Pure. */
export const fullEnd = (o, r) => !!o?.w && !!o?.h && (r ?? 0) >= Math.min(o.w, o.h) / 2 - 1.5;
export function compareMeasures(d, g, w, tol = TOL, { other = 'grid', lists = other !== 'grid', buttons = null, version, replaced = [] } = {}) {
  const said = (list) => (other === 'grid' ? list : list.map((t) => t.replace(/the grid drawing/g, `the ${other} page`).replace(/\bthe grid\b/g, `the ${other} page`).replace(/\bgrid\b/g, other)));
  const out = [];
  if (d.sections.length !== g.sections.length) out.push(`${w}px SECTIONS: the approved design has ${d.sections.length}, the grid drawing ${g.sections.length}`);
  // A NATIVE FORM (Stacy Contact, 9 Dec 2026): its inside (labels, fields, chips, its button) is the site's Form block
  // with the site-wide form style and the section theme; the page cannot change it, so its parts are not compared one
  // by one. A form in the design with none in the other page stays a fault (MISSING FORM).
  const hasForm = (s) => !!s && (s.els.some((x) => x.inForm) || (s.groups ?? []).some((x) => x.kind === 'form'));
  const noForm = (s) => (s && s.els.some((x) => x.inForm) ? { ...s, els: s.els.filter((x) => !x.inForm) } : s);
  d.sections.forEach((ds0, si) => {
    const ds = noForm(ds0); const gs = noForm(g.sections[si]); const at = `${w}px s${si + 1}`;
    if (!gs) { out.push(`${at} MISSING SECTION (${ds.els.length} element(s))`); return; }
    if (hasForm(ds0)) out.push(hasForm(g.sections[si]) ? `${at} FORM INSIDE: the native Form block; its labels, fields and chips follow the site-wide form style and the section theme (not compared part by part; a change there is site-wide: ask the owner); its button is compared` : `${at} MISSING FORM: the design has a form, the grid has none`);
    if (hasForm(ds0) && hasForm(g.sections[si])) out.push(...formButtonFaults(ds0, g.sections[si], at, tol));
    { const dbg = sectionSeenColour(ds); const gbg = sectionSeenColour(gs); if (dist(dbg, gbg) > (tol.section ?? TOL.section)) out.push(`${at} SECTION COLOUR: design ${hex(dbg)}, grid ${hex(gbg)}`); }
    const st = stepTol(tol, gs.step ?? ds.step); const why = (k) => (st.step ? `under ${k === 'height' ? 'one grid row' : k === 'w' || k === 'h' ? 'one grid step' : 'half a grid step'}: ${Math.round(st[k])}px` : `+-${Math.round(st[k])}px`);
    // PHONE SPACING INSIDE A CARD (owner 8 Dec 2026): the phone grid's columns (~40px) cannot give a card's small inner
    // room; the snap already takes the nearest line, so a part inside a card at a phone width is accepted within ONE step
    const inCard = (a) => ds.els.some((s) => s.kind === 'shape' && s !== a && s.w < ds.w * 0.95 && a.x >= s.x - 2 && a.y >= s.y - 2 && a.x + a.w <= s.x + s.w + 2 && a.y + a.h <= s.y + s.h + 2);
    const placeTol = (a) => (w < 768 && st.step && inCard(a) ? [st.w, `under one grid step inside a card at a phone width: ${Math.round(st.w)}px`] : [st.place, why('place')]);
    const pairs = decidedSplits(pairSection(ds.els, gs.els), gs.els);
    // BASIC CHECKS FIRST (owner 8 Dec 2026, order d): they fail before any pixel tolerance, on the drawing and the built
    // page, desktop and phone
    out.push(...basicFaults(ds, gs, pairs, at, gs.step ?? ds.step));
    // PHASE 2 (owner, 10 Dec 2026): the knowledge use check, the link check, the phone text width
    out.push(...knowledgeFaults(ds, gs, pairs, at), ...linkFaults(pairs, at), ...phoneTextFaults(gs, pairs, at, w, { version }), ...edgePhotoFaults(ds, gs, pairs, at));
    // AN ICON ON A CIRCLE AS ONE PICTURE (Wellness Root & Rise, 11 Dec 2026: the design's svg icon on a 52px painted
    // circle; the native list draws each item's picture, the icon in its circle, as ONE image): the design's icons (each
    // with the small circle it lies on) are there when the grid has as many loose pictures of that size (+-8px), none
    // of them paired with a design picture
    const onePicture = (() => {
      const pairedG = new Set(pairs.map((p) => p[1]).filter(Boolean)); const small = (e) => Math.max(e.w, e.h) <= 160;
      const within = (a, s) => a.x >= s.x - 2 && a.y >= s.y - 2 && a.x + a.w <= s.x + s.w + 2 && a.y + a.h <= s.y + s.h + 2;
      const lost = new Set(pairs.filter(([, b]) => !b).map(([a]) => a));
      const groups = ds.els.filter((i) => i.kind === 'icon' && lost.has(i) && small(i)).map((i) => { const c = ds.els.filter((s) => s.kind === 'shape' && small(s) && within(i, s)).sort((p, q) => p.w * p.h - q.w * q.h)[0]; return { parts: c && lost.has(c) ? [i, c] : [i], box: c ?? i }; });
      if (!groups.length) return new Set();
      const pics = gs.els.filter((g) => g.kind === 'image' && !pairedG.has(g) && small(g));
      const fits = groups.every((gr) => pics.filter((p) => Math.abs(p.w - gr.box.w) <= 8 && Math.abs(p.h - gr.box.h) <= 8).length >= groups.length);
      return fits ? new Set(groups.flatMap((gr) => gr.parts)) : new Set();
    })();
    for (const [a, b] of pairs) {
      if (!b && (onePicture.has(a) || a.inVideo)) continue;
      if (b?.decided) { out.push(`${at} DECIDED SPLIT ${label(a)}: one line in two fonts in the design, ${b.decided} lines of ONE text block here (owner 9 Dec 2026: no two fonts in one line; the title line in its own style, the text below)`); }
      if (!b) {
        // a line with a word in another style, drawn as separate texts ("What we" + "do" on two lines) = a split, not a loss
        const parts = a.kind === 'text' && (a.mixed || a.scriptWords) ? gs.els.filter((x) => x.kind === 'text' && x.text && a.text.includes(x.text) && x.text.length >= 2) : [];
        const oneBlock = parts.length >= 2 && parts[0].blk != null && parts.every((x) => x.blk === parts[0].blk);
        if (parts.length >= 2 && parts.map((x) => x.text).join(' ').split(' ').length >= a.text.split(' ').length) out.push(oneBlock ? `${at} DECIDED SPLIT ${label(a)}: one line in two fonts in the design, ${parts.length} lines of ONE text block here (owner 9 Dec 2026: no two fonts in one line; the title line in its own style, the text below)` : `${at} JOINED ${label(a)}: one line with a word in another style in the design; split into ${parts.length} texts in the grid`);
        else if (!(a.kind === 'shape' && a.blur && a.w * a.h < 400)) {
          // HIS OK CODE REPLACES NATIVE PARTS (owner 19 Dec 2026, B3): a part an approved code block stands for = a note
          const by = replaced.length ? replacedBy(a, label(a), gs.codes, replaced, Math.max(24, gs.step?.col ?? 0)) : null;
          out.push(by ? `${at} REPLACED ${label(a)}: replaced by approved code "${by.name ?? by.match}" (his OK CODE, comment ${by.commentId}; allowed-code.json replaces: ${by.replaces.join(', ')})` : `${at} MISSING ${label(a)}: in the approved design, not in the grid drawing`);
        }
        continue;
      }
      if (a.kind === 'text' && b.kind === 'button') out.push(`${at} LINK UNDERLINE ${label(a)}: a text link with no underline in the design, underlined here by the site's link style (a listed small difference, CURRENT-METHODS 'A text link in the design's own colour')`);
      if (a.font && b.font && !b.decided) {
        if (a.font.family !== b.font.family) out.push(`${at} FONT ${label(a)}: design ${a.font.family}, grid ${b.font.family}`);
        else if (a.font.italic !== b.font.italic || Math.abs(a.font.weight - b.font.weight) >= 100) out.push(`${at} FONT ${label(a)}: design ${a.font.weight}${a.font.italic ? ' italic' : ''}, grid ${b.font.weight}${b.font.italic ? ' italic' : ''}`);
        // (the SEEN size: a text under Transforms > Scale is the size it shows; Stacy Contact, 9 Dec 2026)
        const seenPx = (x) => Math.round(x.font.size * (x.seen ?? 1) * 10) / 10; const sa = seenPx(a); const sb = seenPx(b);
        if (Math.abs(sa - sb) > tol.text) out.push(`${at} TEXT SIZE ${label(a)}: design ${sa}px, grid ${sb}px${b.seen ? ` (Scale ${Math.round(b.seen * 100)}%)` : ''} (+-${tol.text}px)`);
        // item 14 (owner 8 Dec 2026): capitals, line height (texts of 2+ lines), letter spacing
        const capsA = !!(a.font.caps || a.upper); const capsB = !!(b.font.caps || b.upper);
        if (capsA !== capsB) out.push(`${at} CAPITALS ${label(a)}: design ${capsA ? 'capitals' : 'typed case'}, grid ${capsB ? 'capitals' : 'typed case'}`);
        if (a.kind === 'text' && a.lines > 1 && a.font.lineHeight && b.font.lineHeight && Math.abs(a.font.lineHeight - b.font.lineHeight) > tol.text) out.push(`${at} LINE HEIGHT ${label(a)}: design ${a.font.lineHeight}px, grid ${b.font.lineHeight}px (+-${tol.text}px)`);
        if (a.font.letterSpacing != null && b.font.letterSpacing != null && Math.abs(a.font.letterSpacing - b.font.letterSpacing) > 1) out.push(`${at} LETTER SPACING ${label(a)}: design ${a.font.letterSpacing}px, grid ${b.font.letterSpacing}px`);
      }
      if (a.kind === 'button') {
        // order e: the native style the design's look maps to (filled = primary, framed = secondary, text = tertiary)
        if (b.style && b.style !== buttonStyleOf(a, buttons)) out.push(`${at} BUTTON STYLE ${label(a)}: the design's look is ${buttonStyleOf(a, buttons)}, here ${b.style}`);
        if ((a.stroke || b.stroke) && (dist(a.stroke, b.stroke) > tol.colour || Math.abs((a.strokeW ?? 0) - (b.strokeW ?? 0)) > 0.5)) out.push(`${at} BUTTON ${label(a)} frame: design ${hex(a.stroke)} ${a.strokeW ?? 0}px, grid ${hex(b.stroke)} ${b.strokeW ?? 0}px`);
        if (!!a.underline !== !!b.underline) out.push(`${at} BUTTON ${label(a)}: design ${a.underline ? 'underlined' : 'not underlined'}, grid ${b.underline ? 'underlined' : 'not underlined'}`);
      }
      if ((a.kind === 'image' || a.kind === 'shape') && a.radii) {
        const br = b.radii ?? [b.radius ?? 0, b.radius ?? 0, b.radius ?? 0, b.radius ?? 0];
        if (b.mask && !br.some(Boolean) && a.radii.some(Boolean)) out.push(`${at} SHAPE ${label(a)} corners: design ${a.radii.join('/')}px, grid drawn by a mask (its corners cannot be measured: draw them as corners)`);
        // (a corner at half the short side = a FULL round end on both: an arch of a 286px design picture (143) and of a
        // 268px built one (134) is the same arch; 19 Dec 2026, Brightleaf Home s4 - the size is judged by SIZE)
        else if (a.radii.some((v, i) => !(fullEnd(a, v) && fullEnd(b, br[i])) && Math.abs(v - br[i]) > tol.radius)) out.push(`${at} SHAPE ${label(a)} corners (top-left/top-right/bottom-right/bottom-left): design ${a.radii.join('/')}px, grid ${br.join('/')}px${shapeName(a.radii)}`);
      }
      if (a.kind === 'shape' && !!a.shadow !== !!b.shadow) out.push(`${at} SHADOW ${label(a)}: design ${a.shadow ? 'a shadow' : 'none'}, grid ${b.shadow ? 'a shadow' : 'none'}`);
      // LIST LOOK: the marker (dot / circle / tick / cross), its colour and size, the line under / over each point
      if (a.marker && lists) {
        const m = b.marker ?? { kind: 'none' };
        if (markerKind(m.kind) !== markerKind(a.marker.kind)) out.push(`${at} LIST ${label(a)}: design ${a.marker.kind}, grid ${m.kind}`);
        else if (a.marker.color && m.color && dist(a.marker.color, m.color) > tol.colour) out.push(`${at} LIST ${label(a)} marker colour: design ${hex(a.marker.color)}, grid ${hex(m.color)}`);
        else if (a.marker.size && m.size && Math.abs(a.marker.size - m.size) > tol.text) out.push(`${at} LIST ${label(a)} marker size: design ${a.marker.size}px, grid ${m.size}px`);
        if ((a.rule ?? []).join() !== (b.rule ?? []).join()) out.push(`${at} LIST ${label(a)} line: design ${(a.rule ?? []).join('+') || 'none'}, grid ${(b.rule ?? []).join('+') || 'none'}`);
      }
      // CENTRING: a centred text stays centred on the same axis
      if (a.kind === 'text' && a.align === 'center' && (b.align !== 'center' || Math.abs(a.x + a.w / 2 - b.x - b.w / 2) > tol.align)) out.push(`${at} CENTRE ${label(a)}: centred in the design, ${b.align} in the grid (its middle ${Math.round(b.x + b.w / 2)}px, design ${Math.round(a.x + a.w / 2)}px)`);
      if (a.kind === 'text' && (a.mixed || a.scriptWords) && !(b.mixed || b.scriptWords) && !gs.els.some((x) => x !== b && x.kind === 'text' && sameLine(x, b))) out.push(splitParts(a, b, gs).length >= 2 ? `${at} DECIDED SPLIT ${label(a)}: one line in two fonts in the design, lines of ONE text block here (owner 9 Dec 2026: no two fonts in one line; the title line in its own style, the text below)` : `${at} JOINED ${label(a)}: one line with a word in another style in the design; split in the grid`);
      if (a.kind === 'text' && a.lines && b.lines && a.lines !== b.lines) out.push(`${at} LINE BREAKS ${label(a)}: design ${a.lines} line(s), grid ${b.lines}`);
      // (a text under Design > Opacity: the colour it shows, mixed over the colour behind it)
      { const ca = seenColour(ds, a); const cb = seenColour(gs, b);
        if (ca && cb && dist(ca, cb) > tol.colour) out.push(`${at} COLOUR ${label(a)}: design ${hex(ca)}, grid ${hex(cb)}${b.seenOp ? ` (${hex(b.color)} at opacity ${Math.round(b.seenOp * 100)}%)` : ''}`); }
      if ((a.kind === 'shape' || a.kind === 'button') && dist(a.fill, b.fill) > tol.colour) out.push(`${at} COLOUR ${label(a)} fill: design ${hex(a.fill)}, grid ${hex(b.fill)}`);
      if (a.kind === 'shape' && (a.stroke || b.stroke) && dist(a.strokeSeen ?? a.stroke, b.strokeSeen ?? b.stroke) > tol.colour) out.push(`${at} SHAPE ${label(a)} frame: design ${hex(a.strokeSeen ?? a.stroke)}, grid ${hex(b.strokeSeen ?? b.stroke)}${b.strokeSeen ? ` (${hex(b.stroke)} see-through)` : ''}`);
      // (a corner past half the short side draws the same round end: an 84px circle of radius 42 and of 50 are ONE circle;
      // 19 Dec 2026, Brightleaf Home s7 step circles "design 42px, built 50px")
      const capR = (o) => Math.min(o.radius ?? 0, Math.min(o.w || Infinity, o.h || Infinity) / 2);
      if (a.kind !== 'text' && a.kind !== 'line' && !a.radii && !(fullEnd(a, a.radius) && fullEnd(b, b.radius)) && Math.abs(capR(a) - capR(b)) > tol.radius) out.push(`${at} SHAPE ${label(a)} corners: design ${Math.round(a.radius ?? 0)}px, grid ${Math.round(b.radius ?? 0)}px`);
      if (a.kind !== 'text' && (Math.abs(a.w - b.w) > st.w || Math.abs(a.h - b.h) > st.h)) out.push(`${at} SIZE ${label(a)}: design ${a.w}x${a.h}, grid ${b.w}x${b.h} (${st.step ? `under one grid step: ${Math.round(st.w)}x${Math.round(st.h)}px` : `+-${tol.size}px`})`);
      const [pt, pw] = placeTol(a);
      if (Math.abs(a.x - b.x) > pt && !(a.align === 'center' && Math.abs(a.x + a.w / 2 - b.x - b.w / 2) <= tol.align)) out.push(`${at} PLACE ${label(a)}: design x ${a.x}, grid x ${b.x} (${pw})`);
    }
    // GAPS: the space above each element (from the one before it, in the design's order top to bottom) +-tol.gap
    const found = pairs.filter(([, b]) => b).sort((p, q) => p[0].y - q[0].y);
    found.forEach(([a, b], n) => {
      const prev = n ? found[n - 1] : null;
      const dg0 = prev ? a.y - (prev[0].y + prev[0].h) : a.y; let dg = dg0; const gg = prev ? b.y - (prev[1].y + prev[1].h) : b.y;
      // THE OWNER'S HERO MINIMUM WINS (14 Dec 2026: the design's hero words 40px under the header on the phone, the owner's
      // minimum 64px (HERO_MIN); the grid at 75px was a blocking gap fault and at 40px a BASIC HERO SPACE fault): the space
      // above the hero's first part counts from the minimum when the design has less
      { const hm = w < 768 ? HERO_MIN.phone : HERO_MIN.desktop; if (!prev && si === 0 && g.header && (a.kind === 'text' || a.kind === 'button') && dg < hm && gg >= hm) dg = hm; }
      // THE OWNER'S ONE EMPTY ROW ABOVE A BUTTON WINS (14 Dec 2026, orla In Sync: the design's phone buttons 25px under
      // their text, the button-gap rule wants one empty row (a row and its two gaps, 46px): at 60px a blocking gap
      // fault, at 25px a button-gap fault): the space above a button under a text counts from that row when the design has less
      let bmin = 0; { const sp = gs.step; if (prev && a.kind === 'button' && prev[0].kind === 'text' && sp?.row) { const bm = Math.round(sp.row + (sp.rgap ?? 0)); if (dg < bm && gg >= bm) { dg = bm; bmin = bm; } } }
      // (a NATIVE FORM between the two: its height is the site's Form block, not rows; 14 Dec 2026)
      if (prev && (gs.groups ?? []).some((x) => x.kind === 'form' && x.y >= prev[1].y + prev[1].h - 2 && x.y + x.h <= b.y + 2 && Math.min(x.x + x.w, b.x + b.w) - Math.max(x.x, b.x) > 2)) return;
      if (Math.abs(dg - gg) > st.gap && !(prev && (a.y < prev[0].y + prev[0].h || b.y < prev[1].y + prev[1].h))) out.push(`${at} GAP above ${label(a)}: design ${dg0}px, grid ${gg}px (${why('gap')}${bmin ? `; the owner's one empty row above a button ${bmin}px` : dg !== dg0 ? `; the owner's hero minimum ${dg}px` : ''})`);
    });
    // ALIGNED PARTS (owner 8 Dec 2026, safety rule 2): parts that share a left, top or centre line in the design share
    // it in ours (+-tol.align); CENTRED parts (safety rule 3): a part centred on the section stays centred
    const lineOf = { left: (e) => e.x, top: (e) => e.y, centre: (e) => e.x + e.w / 2 };
    const centreOk = (e) => e.kind !== 'text' || e.align === 'center';
    const offPairs = [];
    for (let i = 0; i < found.length; i++) for (let j = i + 1; j < found.length; j++) {
      const [a1, b1] = found[i]; const [a2, b2] = found[j];
      for (const [edge, f] of Object.entries(lineOf)) {
        if (edge === 'centre' && (!centreOk(a1) || !centreOk(a2))) continue;
        if (edge === 'left' && a1.align === 'center' && a2.align === 'center') continue; // centred texts: their centre counts
        if (Math.abs(f(a1) - f(a2)) <= tol.align && Math.abs(f(b1) - f(b2)) > tol.align) { offPairs.push({ edge, i, j }); break; }
      }
    }
    out.push(...alignLines(offPairs, found, lineOf, label, at));
    for (const [a, b] of found) if (a.kind !== 'text' && Math.abs(a.x + a.w / 2 - ds.w / 2) <= tol.align && a.w < ds.w - 2 && Math.abs(b.x + b.w / 2 - gs.w / 2) > tol.align) out.push(`${at} CENTRE ${label(a)}: centred in the design, its middle ${Math.round(b.x + b.w / 2)}px in the grid (the section's middle ${Math.round(gs.w / 2)}px)`);
    // JOINED PARTS (item 14): two texts on ONE line in the design ("01" + "Before birth") stay on one line; two shapes
    // that touch (a card of two halves) still touch
    // (the words INSIDE a code part are its drawing, never a line of the page's texts: MassHealth draft, 9 Dec 2026, the
    // hero paragraph and the badge's "MassHealth accepted" sat at one height in the design)
    // (a NUMBER IN ITS CIRCLE counts with its circle's box in the grid, 19 Dec 2026, samleedesign Book: the design's
    // 64px circle "1" sits beside a title AND its text, close together; Squarespace's own paragraph space puts the two
    // lines further apart, so the number's own line could never touch both = "JOINED '1' + 'pick your service'" that no
    // place can fix; the circle beside both lines is the design's look)
    const inCircle = (b) => { if (b.kind !== 'text' || !/^\d{1,2}$/.test(String(b.text ?? '').trim())) return b; const cx = b.x + b.w / 2; const cy = b.y + b.h / 2;
      const c = gs.els.find((x) => x.kind === 'shape' && !!(x.circle || isRound(x.radius ?? 0, x.w, x.h)) && Math.max(x.w, x.h) <= 200 && cx >= x.x && cx <= x.x + x.w && cy >= x.y && cy <= x.y + x.h);
      return c ? { ...b, x: c.x, y: c.y, w: c.w, h: c.h } : b; };
    const texts = found.filter(([a]) => a.kind === 'text' && !a.inPart);
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const [a1, b1] = texts[i]; const [a2, b2] = texts[j];
      // (and a number's circle beside ONE line of a text block is beside that whole block: its title and its text)
      const besideBlock = (n, t) => n !== inCircle(n) && t.blk != null && gs.els.some((x) => x !== t && x.kind === 'text' && x.blk === t.blk && sameLine(inCircle(n), x));
      if (sameLine(a1, a2) && !sameLine(inCircle(b1), inCircle(b2)) && !besideBlock(b1, b2) && !besideBlock(b2, b1)) out.push(`${at} JOINED ${label(a1)} + ${label(a2)}: one line in the design, split in the grid`);
    }
    const shapes = found.filter(([a]) => a.kind === 'shape');
    for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) {
      const [a1, b1] = shapes[i]; const [a2, b2] = shapes[j];
      if (touching(a1, a2) && !touching(b1, b2)) out.push(`${at} JOINED CARD ${label(a1)} + ${label(a2)}: one card of two parts in the design, apart in the grid`);
    }
    // SECTION HEIGHT and the space under the last element (the section's padding)
    if (Math.abs(ds.h - gs.h) > st.height) out.push(`${at} SECTION HEIGHT: design ${ds.h}px, grid ${gs.h}px (${why('height')})`);
    // (14 Dec 2026: a design picture that runs past its section's bottom (-62px, cut off there) is 0px: a block on the
    // grid never runs out of its section, so the old "design -62px, grid 0px" could never be met)
    const under = (s) => (s.els.length ? Math.max(0, s.h - Math.max(...s.els.map((e) => e.y + e.h))) : 0);
    if (ds.els.length && gs.els.length && Math.abs(under(ds) - under(gs)) > st.gap) out.push(`${at} SPACE BELOW the last element: design ${under(ds)}px, grid ${under(gs)}px (${why('gap')})`);
    out.push(...offCentreFaults(ds, gs, at, w, other));
  });
  return said(out);
}
// OFF CENTRE (owner review, Root & Rise fitting, 11 Dec 2026, REPEAT: "text + button are not vertically centred in short
// sections (the closing CTA, the one-line note strip); the section is far too tall under the button and no check says
// so"). The space under the last element was compared alone, and at a desktop width only as a note. Now: a SHORT
// section (design height <= 640px desktop / 720px phone) whose content the design CENTRES top to bottom (its space
// above and under differ by at most 16px or 12% of the section) must be centred in the grid too: the grid's space above
// and under may differ by under 40px (desktop) / 24px (phone, one phone row). Judged against the design, so a section
// the design draws off-centre on purpose is never a fault. A full-section background part (90%+ of the height) is not
// content.
/** The section's space above its first and under its last content part, or null (pure). */
export const contentSpace = (s) => {
  const els = (s?.els ?? []).filter((e) => e.h > 0 && e.h < 0.9 * s.h);
  if (!els.length) return null;
  const top = Math.min(...els.map((e) => e.y)); const bottom = s.h - Math.max(...els.map((e) => e.y + e.h));
  return { top: Math.round(top), bottom: Math.round(bottom) };
};
/** OFF CENTRE lines of one section pair (pure). */
export function offCentreFaults(ds, gs, at, w, other = 'grid') {
  const phone = Number(w) <= 480;
  if (!ds?.h || !gs?.h || ds.h > (phone ? 720 : 640)) return [];
  const d = contentSpace(ds); const g = contentSpace(gs);
  if (!d || !g || d.top < 0 || d.bottom < 0) return [];
  if (Math.abs(d.top - d.bottom) > Math.max(16, 0.12 * ds.h)) return []; // the design is not centred: nothing to keep
  // judged as how much MORE uneven than the design (a grid exactly like the design is never a fault)
  const off = Math.abs(g.top - g.bottom); const more = off - Math.abs(d.top - d.bottom);
  if (more < (phone ? 24 : 40)) return [];
  return [`${at} OFF CENTRE: the design centres this short section's content top to bottom (above ${d.top}px, under ${d.bottom}px), the ${other} has above ${g.top}px, under ${g.bottom}px (${more}px more uneven than the design; allowed ${phone ? 24 : 40}px): move the content to the middle or set the section's rows so the space is even`];
}
/** Two boxes on one line (pure): they share most of their height and sit side by side (at most 60px apart). */
export const sameLine = (a, b) => { const ov = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); const gap = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w); return ov >= 0.5 * Math.min(a.h, b.h) && gap <= 60 && gap >= -Math.min(a.w, b.w) * 0.2; };
/** Two shapes that touch along an edge (pure): a card of two halves. */
export const touching = (a, b) => { const hx = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x); const vy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  // (16 Dec 2026, Northwind Home s6: the left half of a two-part card runs one column UNDER the right half so they join on
  // the grid; an edge that runs past the other's edge, up to half of the smaller part, still joins them)
  const meets = (e, s0, s1) => e >= s0 - 2 && e <= s0 + 0.5 * (s1 - s0);
  return (meets(a.x + a.w, b.x, b.x + Math.min(b.w, a.w)) && a.x < b.x || meets(b.x + b.w, a.x, a.x + Math.min(a.w, b.w)) && b.x < a.x) && vy >= 0.8 * Math.min(a.h, b.h)
    || (meets(a.y + a.h, b.y, b.y + Math.min(b.h, a.h)) && a.y < b.y || meets(b.y + b.h, a.y, a.y + Math.min(a.h, b.h)) && b.y < a.y) && hx >= 0.8 * Math.min(a.w, b.w); };

const fam = (s) => String(s ?? '').split(',')[0].replace(/["']/g, '').trim().toLowerCase();
/** The site style nearest to a measured font (pure): the same family first, then the nearest size. styles = { h1: { family, size }, ... } */
/** A BIG NUMBER ("01", "02."; 40px or more): owner method 2 (knowledge/NATIVE-PLAYBOOK.md "Owner methods", 9 Dec 2026):
 *  its own block, in the text style with the approved font, built-in Scale text, Opacity for a pale look (pure). */
export const bigNumber = (x) => /^\s*\d{1,3}\.?\s*$/.test(String(x?.text ?? '')) && (x?.font?.size ?? 0) >= 40;
/** The heading style whose font IS the number's (same family, then the same slant, then the nearest weight, then size;
 *  MassHealth draft, 9 Dec 2026: the 400 italic "01" took Heading 2 at 500 upright inside its card's text block; owner:
 *  "the number in the text style with the approved font (Stacy: Heading 4)"). null = no heading style in its family. */
export function numberStyleOf(font, styles) {
  const hs = ['h1', 'h2', 'h3', 'h4'].filter((k) => styles?.[k]?.family); const all = hs.filter((k) => fam(styles[k].family) === fam(font?.family));
  const score = (s) => (!!s.italic === !!font.italic ? 0 : 1000) + Math.abs((s.weight ?? 400) - (font.weight ?? 400)) + Math.abs((s.size ?? 0) - (font.size ?? 0)) / 100;
  // (an ITALIC number and no italic style in its own font: the site's italic / script heading style, as the owner builds
  // Stacy's pale numbers in Heading 4, her script style: "visually almost the same")
  if (font?.italic && !all.some((k) => styles[k].italic)) { const slanted = hs.filter((k) => styles[k].italic || SCRIPT_FONT.test(String(styles[k].family))); if (slanted.length) return slanted[0]; }
  return all.sort((a, b) => score(styles[a]) - score(styles[b]))[0] ?? null;
}
export function pickStyle(font, styles) {
  const all = Object.entries(styles ?? {}).filter(([k]) => !k.startsWith('_')); if (!all.length) return 'p1';
  const same = all.filter(([, s]) => fam(s.family) === fam(font.family));
  return (same.length ? same : all).sort((a, b) => Math.abs(a[1].size - font.size) - Math.abs(b[1].size - font.size))[0][0];
}
/** The palette name nearest to a colour (pure). palette = { name: '#RRGGBB' } */
// LIGHTNESS FIRST (owner 9 Dec 2026, root causes: the design's dark berry #6E2A43 "Call" button became the mid berry
// accent by plain RGB distance, where the approved look is ink): a colour keeps its lightness band (dark / mid / light,
// by CIE L*), then the nearest by RGB inside that band; no palette colour in its band: the nearest of all
export const lightnessOf = (c) => { const y = lumOf(c.slice(0, 3)); return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y; };
export const lightBand = (c) => { const l = lightnessOf(c); return l < 35 ? 'dark' : l > 75 ? 'light' : 'mid'; };
export function nearestColour(c, palette, { byLightness = true } = {}) {
  const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16));
  const all = Object.entries(palette ?? {}).filter(([, h]) => /^#[0-9A-Fa-f]{6}$/.test(String(h))).map(([n, h]) => [n, rgbOf(h)]);
  const near = (xs) => { let best = null; let bd = Infinity; for (const [n, v] of xs) { const d = dist(c, v); if (d < bd) { bd = d; best = n; } } return { name: best, dist: bd }; };
  const plain = near(all);
  // (a DARK or a LIGHT colour only; a mid one takes the plain nearest; and only a band colour not much further away)
  const band = byLightness && c && plain.name ? lightBand(c) : 'mid';
  if (band === 'mid') return plain;
  const inBand = near(all.filter(([, v]) => lightBand(v) === band));
  return inBand.name && inBand.dist <= plain.dist + TOL.colour ? inBand : plain;
}
/**
 * THE CLIENT'S COLOUR RULES (owner 8 Dec 2026: "APPLY the client's OWNER-DECISIONS.md colour rules while measuring (not
 * only read them)"; pure): decision texts -> Map(palette name or #HEX -> 'theme' | 'nearest' | a site colour name).
 * A clause "<colours> -> <target>": the colours by the site list's palette names or #hex; the target "the theme's
 * paragraph / body / text colour" = 'theme', "the nearest site colour" = 'nearest', else a named colour. A clause about
 * backgrounds or fills is not a text colour.
 */
export function colourRules(texts, palette = {}, slots = {}) {
  const out = new Map(); const names = Object.keys(palette ?? {}); const named = (n, t) => new RegExp(`(^|[^\\w-])${n}([^\\w-]|$)`, 'i').test(t);
  for (const t of texts ?? []) for (const clause of String(t).split(/[;.]\s+|\n/)) {
    const m = /^(.*?)(?:->|→|=>)(.*)$/.exec(clause); if (!m) continue;
    const [, left, right] = m;
    if (/background|fill/i.test(left) || !/colou?r|paragraph|text|word|gr[ae]y|#[0-9a-f]{6}/i.test(`${left} ${right}`)) continue;
    const keys = [...names.filter((n) => named(n, left)), ...(left.match(/#[0-9a-f]{6}\b/gi) ?? []).map((h) => h.toUpperCase())];
    const target = /theme/i.test(right) && /paragraph|body|text/i.test(right) ? 'theme' : /nearest/i.test(right) ? 'nearest' : [...Object.keys(slots ?? {}), ...names].find((n) => named(n, right)) ?? null;
    if (target) for (const k of keys) out.set(k, target);
  }
  return out;
}
const lumOf = (c) => { const [r, g, b] = c.map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrastOf = (a, b) => { const [x, y] = [lumOf(a), lumOf(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Does the theme's LABEL colour fail to read (under 3:1) on what is behind a text (pure)? bg = [r, g, b] (a card's fill
 *  or the section's colour). No label colour known: false. */
export function labelUnreadable(theme, bg, site) {
  const t = site?.colours?.themes?.[theme] ?? {}; const pal = site?.colours?.palette ?? {}; const slots = site?.__slots ?? {};
  const v = rgbOfHex(pal[t.label] ?? slots[t.label]); return !!(v && bg && contrastOf(v, bg.slice(0, 3)) < 3);
}
/**
 * A TEXT COLOUR OUTSIDE THE SITE'S 5 (owner 8 Dec 2026, every site; pure): the client's decided mapping (rules from
 * colourRules), else a muted blend of the theme's text colour (a grey paragraph) = no colour of its own (the theme's
 * paragraph colour), else the nearest site colour that READS on the section's background (4.5:1, 3:1 for large words).
 * bg = what is really behind the words when it is not the section (a card's fill; MassHealth draft, 9 Dec 2026: pale
 * words on a dark berry card became berry, 1.6:1); a decided colour that does not read there (3:1) gives way to the
 * nearest readable one (safety before a wish).
 * -> null (a site colour: as before) | { to: 'theme' } | { to: <palette name or slot>, hex } with why.
 */
export function textColourTo(c, { theme, site, rules = null, large = false, bg: under = null } = {}) {
  const pal = site?.colours?.palette ?? {}; const slots = site?.__slots;
  if (!c || !slots || nearestColour(c, slots).dist <= 6) return null; // (one of the 5 itself; a colour only NEAR one, as blush
  // #F2DADF near cream, is still another colour: the list takes only the 5)
  const t = site?.colours?.themes?.[theme] ?? {};
  const bg = under ? under.slice(0, 3) : rgbOfHex(pal[t.background] ?? slots.white) ?? [255, 255, 255]; const body = rgbOfHex(pal[t.body] ?? pal[t.heading] ?? slots.black) ?? [0, 0, 0];
  const own = nearestColour(c, pal); const key = own.dist <= 12 ? own.name : null;
  let rule = (key && rules?.get(key)) ?? rules?.get(hex(c)) ?? null;
  if (rule && rule !== 'theme' && rule !== 'nearest') { const v = rgbOfHex(slots[rule] ?? pal[rule]); if (v && contrastOf(v, bg) < 3) rule = null; }
  // (on a card: "the theme's colour" only when the theme's text colours read on that card)
  const themeReads = !under || [t.body, t.label, t.heading].every((n) => { const v = rgbOfHex(pal[n] ?? slots[n]); return !v || contrastOf(v, bg) >= 3; });
  if (rule === 'theme' && !themeReads) rule = null;
  const muted = Array.from({ length: 51 }, (_, i) => 0.45 + i * 0.01).some((a) => dist(c, body.map((v, j) => Math.round(v * a + bg[j] * (1 - a)))) <= 20);
  const to = rule ?? (muted && themeReads ? 'theme' : 'nearest'); const why = rule ? "the client's decision" : muted ? 'a muted shade of the theme text colour' : 'the nearest site colour that reads on the section';
  if (to === 'theme') return { to: 'theme', why };
  const nameOf = (h) => Object.entries(pal).find(([, v]) => String(v).toUpperCase() === String(h).toUpperCase())?.[0] ?? Object.entries(slots).find(([, v]) => String(v).toUpperCase() === String(h).toUpperCase())?.[0];
  let h = null;
  if (to === 'nearest') {
    const all = Object.values(slots).map((x) => rgbOfHex(x)).filter(Boolean);
    const ok = all.filter((x) => contrastOf(x, bg) >= (large ? 3 : 4.5));
    const cand = Object.fromEntries((ok.length ? ok : all).map((x, i) => [`c${i}`, hex(x)])); h = cand[nearestColour(c, cand).name]; // (lightness first)
  } else h = String(slots[to] ?? pal[to] ?? '').toUpperCase() || null;
  return h ? { to: nameOf(h) ?? h, hex: h, why } : null;
}
/**
 * NATIVE PHOTO SHAPES (Squarespace's image Shape setting: value.imageCropType "mask" + value.imageMask; the clip paths
 * of its own code, read 8 Dec 2026): circle / vertical-oval / horizontal-oval are the same box-filling ellipse; the
 * arched window is a half ellipse a third of the height high on top; the bottom-left curve a quarter ellipse.
 * inside(u, v) in the box's 0-1 units; css = the same shape as a border-radius (the drawing).
 */
export const PHOTO_MASKS = {
  ellipse: { inside: (u, v) => ((u - 0.5) / 0.5) ** 2 + ((v - 0.5) / 0.5) ** 2 <= 1, css: '50%' },
  'arched-window': { inside: (u, v) => v >= 0.333 || ((u - 0.5) / 0.5) ** 2 + ((v - 0.333) / 0.333) ** 2 <= 1, css: '50% 50% 0 0 / 33.3% 33.3% 0 0' },
  'bottom-left-curve': { inside: (u, v) => (u - 1) ** 2 + v ** 2 <= 1, css: '0 0 0 100% / 0 0 0 100%' },
};
export const MASK_NAMES = ['circle', 'vertical-oval', 'horizontal-oval', 'arched-window', 'bottom-left-curve'];
export const maskCss = (name) => PHOTO_MASKS[/oval|circle/.test(name) ? 'ellipse' : name]?.css ?? null;
const maskName = (n, w, h) => (n !== 'ellipse' ? n : Math.abs(w - h) <= Math.max(4, 0.03 * Math.max(w, h)) ? 'circle' : h > w ? 'vertical-oval' : 'horizontal-oval');
/** Inside a w x h box with corner radii [tl, tr, br, bl] (circular corners, scaled down as CSS does). */
const insideRounded = (radii, w, h) => {
  const [tl, tr, br, bl] = radii; const f = Math.min(1, ...[[tl, tr, w], [bl, br, w], [tl, bl, h], [tr, br, h]].map(([p, q, s]) => (p + q > 0 ? s / (p + q) : 1)));
  const [a, b, c, d] = [tl, tr, br, bl].map((r) => r * f); const round = (r, cx, cy, x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
  return (x, y) => (x < a && y < a ? round(a, a, a, x, y) : x > w - b && y < b ? round(b, w - b, b, x, y) : x > w - c && y > h - c ? round(c, w - c, h - c, x, y) : x < d && y > h - d ? round(d, d, h - d, x, y) : true);
};
/** The largest gap (px) between two shapes' edges in a w x h box (pure): every 2px along each side, the first point
 * inside each shape seen from that side. */
export function shapeGap(inA, inB, w, h) {
  let worst = 0;
  const first = (f, n, at) => { for (let i = 0; i <= n; i += 1) if (f(...at(i))) return i; return n; };
  for (let x = 1; x < w; x += 2) for (const at of [(i) => [x, i], (i) => [x, h - i]]) worst = Math.max(worst, Math.abs(first(inA, h, at) - first(inB, h, at)));
  for (let y = 1; y < h; y += 2) for (const at of [(i) => [i, y], (i) => [w - i, y]]) worst = Math.max(worst, Math.abs(first(inA, w, at) - first(inB, w, at)));
  return worst;
}
/**
 * A PHOTO'S SHAPE (owner 8 Dec 2026, every site: "photos with arched / rounded / leaf corners use the image block's
 * native Shape setting if it has that shape; a code part only if none fits"; pure). d / m = the measured photo
 * ({ radii [tl, tr, br, bl], w, h }) at 1440 / 390 (m may be null). Even corners = the native corner radius (null).
 * Uneven: the native corner radius PER CORNER when it meets the design at both widths -> { radii };
 * Else a native mask whose edge is within TOL.gap of the design's at both widths -> { mask }; else a NATIVE image block + the page's "photo corners"
 * CSS (owner 8 Dec 2026: "do NOT put photos in code blocks (the client can't swap the photo there) ... border-radius per
 * corner ... allowed under OWNER-PERMISSIONS") -> { corners: { d, m } } (px [tl, tr, br, bl] at 1440 and 390).
 */
export function photoShapeOf(d, m = null) {
  const rr = (x) => (x?.radii ?? [x?.radius ?? 0, x?.radius ?? 0, x?.radius ?? 0, x?.radius ?? 0]).map((v) => Math.round(v));
  const R = rr(d); if (R.every((v) => v === R[0])) return null;
  const sizes = [d, m].filter((x) => x?.w >= 20 && x?.h >= 20);
  // FIRST the image block's own Design setting (owner 8 Dec 2026: "If Squarespace lets you set each corner separately
  // there, use that (fully native, no CSS)"; map row image.corner-radius, value.borderRadii): ONE px value per corner at
  // every width (a phone value of its own is not proven), so it is used when the browser's own scaling of those corners
  // meets the design at 1440 AND 390 within TOL.gap
  if (sizes.every((s) => shapeGap(insideRounded(R, s.w, s.h), insideRounded(rr(s), s.w, s.h), s.w, s.h) <= TOL.gap)) return { radii: R };
  for (const [n, M] of Object.entries(PHOTO_MASKS)) if (sizes.every((s) => shapeGap(insideRounded(rr(s), s.w, s.h), (x, y) => M.inside(x / s.w, y / s.h), s.w, s.h) <= TOL.gap)) return { mask: maskName(n, d.w, d.h) };
  return { corners: { d: R, m: m ? rr(m) : R } };
}
/** Words typed in capitals (pure): the text between tags, entities kept. */
export const upperWords = (h) => String(h).replace(/(^|>)([^<]+)/g, (m, a, t) => a + t.replace(/&[a-z#0-9]+;|[^&]+/gi, (x) => (x.startsWith('&') ? x : x.toUpperCase())));

/**
 * THE NATIVE MAP (owner 8 Dec 2026, item 14 b): each measured element -> the nearest native Squarespace setting; what
 * has no native way is named for the owner's list (never simplified silently). Pure. e = a measured element,
 * styles = { d: { h1: { family, size, weight, caps, lineHeight, letterSpacing } ... } } (the site's styles measured in
 * the real shell), site = the site list (colours). -> [{ native: true|false, line }]
 */
export function nativeWays(e, si, styles, site, { body = 17, colourTo = null, photo } = {}) {
  const out = []; const label = `s${si + 1} ${e.kind} "${String(e.text ?? `${e.w}x${e.h}`).slice(0, 30)}"`;
  const yes = (how) => out.push({ native: true, line: `${label} -> ${how}` }); const no = (why) => out.push({ native: false, line: `${label}: ${why}` });
  const pal = site?.colours?.palette ?? {}; const themes = site?.colours?.themes ?? {};
  const rgbOf = (h) => (/^#[0-9A-Fa-f]{6}$/.test(String(h)) ? [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16)) : null);
  if (e.kind === 'text') {
    const style = textStyleOf(e, styles?.d, { body }); const s = styles?.d?.[style];
    const caps = e.font.caps || e.upper;
    yes(`text style ${style}${caps && !s?.caps ? ', the words typed in capitals' : ''}${/center|right/.test(e.align ?? '') ? `, aligned ${e.align}` : ''}`);
    if (s) {
      if (fam(s.family) !== e.font.family) no(`font ${e.font.family}; the site's ${style} is ${fam(s.family)} (a site style font, or Scale text cannot change a font)`);
      if (Math.abs(s.size - e.font.size) > TOL.text) no(`${e.font.size}px; the site's ${style} is ${s.size}px (one line: Scale text; else a site style size or the nearest style)`);
      if (s.weight && e.font.weight !== s.weight && e.font.weight < 700) no(`weight ${e.font.weight}; the site's ${style} is ${s.weight} (only bold = 700 is a native mark)`);
      if (e.lines > 1 && s.lineHeight && e.font.lineHeight && Math.abs(s.lineHeight * e.font.size - e.font.lineHeight) > TOL.text) no(`line height ${e.font.lineHeight}px; the site's ${style} gives ${Math.round(s.lineHeight * e.font.size * 10) / 10}px`);
      if (s.letterSpacing != null && e.font.letterSpacing != null && Math.abs(s.letterSpacing * e.font.size - e.font.letterSpacing) > 1) no(`letter spacing ${e.font.letterSpacing}px; the site's ${style} gives ${Math.round(s.letterSpacing * e.font.size * 10) / 10}px`);
    }
    const slots = site?.__slots; if (colourTo) yes(colourTo.to === 'theme' ? `colour ${hex(e.color)}: no colour of its own, the section theme's text colour (${colourTo.why})` : `colour ${hex(e.color)} -> the site colour ${colourTo.to} ${colourTo.hex} (${colourTo.why})`); else if (slots && e.color) { const near = nearestColour(e.color, slots); if (near.dist > TOL.colour) no(`colour ${hex(e.color)} is not one of the site's 5 colours (nearest ${near.name} ${slots[near.name]}): a text colour by code (the owner's OK) or the nearest site colour`); }
    if (e.mixed) no('a word in another style inside one line (no native inline font): two text blocks on one row, or one style');
    if (e.marker && /circle|tick|cross|sign/.test(e.marker.kind)) yes(`owner-allowed CSS "bullets" (${e.marker.kind} markers${(e.rule ?? []).length ? ', a line between points' : ''})`);
    else if (e.marker?.kind === 'number') yes('owner-allowed CSS "number circles"');
    else if ((e.rule ?? []).length) yes('owner-allowed CSS "bullets" (a line between points)');
  } else if (e.kind === 'button') {
    const st = e.fill ? 'primary' : e.stroke ? 'secondary' : 'tertiary'; yes(`button ${st}`);
    const ok = Object.values(themes).some((t) => { const f = rgbOf(pal[t.button] ?? t.button); const tx = rgbOf(pal[t.buttonText] ?? t.buttonText); return e.fill ? dist(e.fill, f) <= TOL.colour && dist(e.color, tx) <= TOL.colour : dist(e.color, f) <= TOL.colour; });
    if (!ok) no(`colours ${e.fill ? `fill ${hex(e.fill)} + ` : ''}text ${hex(e.color)}: not a button colour of any section theme (a theme's button colour, or another theme for this section)`);
  } else if (e.kind === 'image' || e.kind === 'shape') {
    const r = (e.radii ?? [e.radius ?? 0, e.radius ?? 0, e.radius ?? 0, e.radius ?? 0]).map((v) => Math.round(v));
    const ps = e.kind === 'image' && !r.every((v) => v === r[0]) ? (photo !== undefined ? photo : photoShapeOf(e)) : null; // (photo: the shape the measure chose at 1440 + 390)
    if (r.every((v) => v === r[0])) yes(r[0] ? `${e.kind} corner radius ${r[0]}px` : `${e.kind}, square corners`);
    else if (ps?.radii) yes(`photo corners ${r.join('/')}px${shapeName(r)} -> the image block's native corner radius, each corner its own (Design; value.borderRadii)`);
    else if (ps?.mask) yes(`photo corners ${r.join('/')}px${shapeName(r)} -> the image block's native Shape "${ps.mask}"`);
    else if (ps?.corners) yes(`photo corners ${r.join('/')}px${shapeName(r)}: no native corner radius or Shape fits at 1440 AND 390 -> a native image block + the page's "photo corners" CSS (border-radius per corner; OWNER-PERMISSIONS)`);
    else no(`corners ${r.join('/')}px${shapeName(r)}: no native setting gives uneven corners (image masks seen: circle, pills); a small round-photo code block (no OK) or even corners: the owner's choice`);
    if (e.kind === 'shape' && e.shadow) yes('shape drop shadow (native)');
    if (e.kind === 'image' && e.shadow) no('a photo shadow: no native image shadow (a shape with a drop shadow behind it)');
  }
  return out;
}

// a link keeps its own href (item 14 gap 8b: text links in a paragraph were dropped)
const cleanHtml = (h) => String(h ?? '').replace(/<a\b[^>]*?\bhref="([^"]*)"[^>]*>/gi, (m, href) => `\u0001a href="${href}"\u0002`).replace(/<\/a>/gi, '\u0001/a\u0002')
  .replace(/<(\/?)(em|i|strong|b|br)\b[^>]*>/gi, (m, s, t) => `\u0001${s}${{ i: 'em', b: 'strong' }[t.toLowerCase()] ?? t.toLowerCase()}\u0002`)
  .replace(/<[^>]+>/g, '').replace(/\u0001/g, '<').replace(/\u0002/g, '>').replace(/\s+/g, ' ').trim(); // (coloured-words marks stay: textColourSpans / noColourMarks)
const noColourMarks = (h) => String(h ?? '').replace(/\u0003[^\u0004]*\u0004/g, '').replace(/\u0005/g, '');
/** WORDS IN THEIR OWN COLOUR (19 Dec 2026, pure): the measure's marks \u0003r,g,b\u0004 ... \u0005 -> the editor's own
 *  colour span (sqsrte-text-color--<palette name>); a colour that is not in the palette, or the block's own colour, keeps
 *  plain words (and a note). own = the block's colour name (or null), notes = an array for the owner list. */
export function textColourSpans(html, palette, { own = null, notes = null, at = '' } = {}) {
  let h = String(html ?? ''); let guard = 0;
  const re = /\u0003(\d+),(\d+),(\d+)\u0004([^\u0003\u0005]*)\u0005/;
  while (re.test(h) && guard++ < 50) h = h.replace(re, (m, r, g, b, inner) => {
    const n = nearestColour([+r, +g, +b], palette);
    if (!n.name || n.dist > TOL.colour) { notes?.push(`${at}"${inner.replace(/<[^>]+>/g, '').slice(0, 30)}": its own colour rgb(${r},${g},${b}) is not in the palette (nearest ${n.name}): plain words`); return inner; }
    return n.name === own ? inner : `<span class="sqsrte-text-color--${n.name}">${inner}</span>`;
  });
  return noColourMarks(h);
}

const WORDS = (b) => b.type === 'text' || b.type === 'button';
// a picture: an image block, or a PHOTO code part (arch photos, owner 8 Dec 2026: a code block with "img")
const PICTURE = (b) => b.type === 'image' || (b.type === 'code' && !!b.img);
const sameCells = (p, q) => p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3];
/** A list point's words (pure): a title in it (a heading) = bold + a line break; paragraphs joined by a line break. */
/** POINTS SIDE BY SIDE AS ONE PARAGRAPH (pure; Stacy chat 9 Dec 2026, G: the MassHealth ticks flow in a row, 2 then 1,
 *  never a stacked list with lines): each point's mark (tick / cross / its sign / a dot) before its words, the points
 *  joined by wide spaces, so the paragraph wraps the way the design's row does. */
export const markChar = (m) => (m?.kind === 'tick' ? '✓' : m?.kind === 'cross' ? '✕' : /^sign /.test(m?.kind ?? '') ? m.kind.slice(5) : '•');
export const inlinePointsHtml = (pts) => pts.map((p) => `${markChar(p.marker)}&nbsp;${noColourMarks(cleanHtml(p.html))}`).join('&nbsp;&nbsp;&nbsp; ');
export const listItemHtml = (h) => noColourMarks(cleanHtml(String(h ?? '').replace(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>\s*/gi, '<strong>$1</strong><br>').replace(/<\/p>\s*<p\b[^>]*>/gi, '<br>'))).replace(/(\s*<br>\s*)+$/i, '');
/**
 * TEXT STYLES BY ROLE, NOT BY NEAREST SIZE (owner 8 Dec 2026, order b): "label -> Monospace (capitals, letter spacing);
 * page heading -> Heading 1; section heading -> Heading 2; card / small heading -> Heading 3; script line -> Heading 4
 * or Scale text; body -> Paragraph 2; small notes -> Paragraph 3. The design step uses the same roles."
 * (+ a lead paragraph clearly bigger than the body -> Paragraph 1, the "large text" style.)
 */
export const ROLE_STYLE = { label: 'mono', page: 'h1', section: 'h2', card: 'h3', script: 'h4', lead: 'p1', body: 'p2', note: 'p3' };
/** A handwriting (script) font family (pure). */
export const SCRIPT_FONT = /script|vibes|allura|parisienne|tangerine|sacramento|brush|signature|handwrit|cursive|calligra|satisfy|yellowtail|kaushan|pacifico|italianno|petit formal|mrs saint|monsieur|herr von|la belle|pinyon|alex brush|marck|meddon|rouge|qwigley|cookie|mea culpa|ballet|birthstone|corinthia|ephesis|imperial|licorice|luxurious|ms madi|send flowers|whisper|windsong/i;
/**
 * The role of a measured text (pure). e = a measured text (tag, cls, font, upper, items); opts.body = the page's body
 * text size (px; default 17), opts.headingFamily = the site's heading font (a bold short text in it is a card heading).
 */
export function textRole(e, { body = 17, headingFamily = null } = {}) {
  const cls = String(e.cls ?? ''); const tag = String(e.tag ?? '').toLowerCase(); const f = e.font ?? {};
  if (SCRIPT_FONT.test(f.family ?? '') || /(^|\s)script(\s|$)/i.test(cls)) return 'script';
  const small = (f.size ?? 0) <= Math.max(18, body + 1);
  if (/(^|[\s-])(eyebrow|kicker|overline|label|tagline-caps)([\s-]|$)/i.test(cls) && small) return 'label';
  if ((e.upper || f.caps) && small && ((f.letterSpacing ?? 0) >= 0.5 || (f.size ?? 0) <= 15)) return 'label';
  if (!e.items) {
    if (tag === 'h1') return 'page';
    if (tag === 'h2') return 'section';
    if (/^h[3-6]$/.test(tag)) return 'card';
    // a short bold text in the heading font, not a paragraph tag (<b> in a card): a card heading
    if (headingFamily && fam(headingFamily) === f.family && !/^(p|li|blockquote|figcaption|dd|label)$/.test(tag) && (f.size ?? 0) >= body + 2 && (e.lines ?? 1) <= 2) return 'card';
  }
  if ((f.size ?? 0) <= body - 1.5 || /(^|[\s-])(small|note|fine|caption|meta|legal|footnote|disclaimer)([\s-]|$)/i.test(cls)) return 'note';
  if (!e.items && (f.size ?? 0) >= body + 4) return 'lead';
  return 'body';
}
/** The page's body size (pure): the size most paragraph words are set in (default 17). */
export function bodySize(texts) {
  const n = new Map();
  for (const e of texts ?? []) if (/^(p|li)$/.test(String(e.tag ?? '')) && !SCRIPT_FONT.test(e.font?.family ?? '')) { const k = Math.round(e.font?.size ?? 0); n.set(k, (n.get(k) ?? 0) + String(e.text ?? '').length); }
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 17;
}
/** The site style of a measured text (pure): BY ROLE (textRole); a style the site lacks -> the nearest one. */
export function textStyleOf(e, styles, opts = {}) {
  if (bigNumber(e)) { const n = numberStyleOf(e.font, styles); if (n) return n; } // (owner method 2: the approved font's style)
  const headingFamily = styles?.h3?.family ?? styles?.h2?.family ?? null;
  const role = textRole(e, { headingFamily, ...opts });
  // IN THE HEADING FONT (owner 8 Dec 2026: "step titles and card intros (24-26px, Cormorant) come out as Paragraph
  // (Karla 19px)"): the paragraph styles use the body font, so a text in the heading font (not a list, not h1 / h2) is
  // the heading style nearest its size (Heading 1-3; Heading 4 is the script line)
  if (headingFamily && !e.items && !/^h[1-6]$/.test(String(e.tag ?? '')) && fam(e.font?.family) === fam(headingFamily) && ['card', 'lead', 'body', 'note'].includes(role)) {
    const near = ['h1', 'h2', 'h3'].filter((k) => styles?.[k]?.size).sort((a, b) => Math.abs(styles[a].size - e.font.size) - Math.abs(styles[b].size - e.font.size))[0];
    // NEVER SILENTLY A HEADING (owner 9 Dec 2026, root causes: the 22px italic "Compassionate..." note became Heading 3 at
    // 29px, ran over its card's edge): more than 15% off the nearest heading = one short line goes on as Scale text,
    // anything else takes its role's paragraph style (nativeWays notes the font for the owner list)
    const short = (e.lines ?? 1) <= 1 && String(e.text ?? '').split(/\s+/).length <= 6;
    if (near && (Math.abs(styles[near].size - e.font.size) <= 0.15 * styles[near].size || short)) return near;
  }
  const st = ROLE_STYLE[role];
  if (st && (!styles || styles[st] || !Object.keys(styles).length)) return st;
  return pickStyle(e.font, styles);
}
/**
 * TEXTS ON THE SAME CELLS (item 14 gap 6, 8 Dec 2026): texts closer than one grid row snap onto the same row and print
 * over each other. In reading order (measured top, then left), a text or button that shares cells with an earlier one
 * starts on that one's end row; every part after it in its columns moves down the same rows, and a shape that held it
 * grows. Changes the blocks in place (pure otherwise). -> the moves, for the owner list.
 */
export function resolveOverlaps(blocks, which, measured, geo = null) {
  // SIDE BY SIDE (8 Dec 2026, Stacy Services: the big "01" and "Before birth" stand next to each other; snapping gave
  // them one shared column and "Before birth" went 2 rows down): texts apart in the design that share only snapped
  // columns get the column boundary between them (the one whose words still fit), never a move down
  const g = geo?.[which] ?? null;
  const box = (b) => { const m = measured.get(b); return which === 'm' ? (m?.xm != null ? { x: m.xm, w: m.wm } : null) : (m?.x != null && m?.w != null ? { x: m.x, w: m.w } : null); };
  const sideBySide = (a, b) => {
    if (!g?.lines?.length) return false;
    const A = box(a); const B = box(b); if (!A || !B || A.x + A.w > B.x + 2) return false;
    // one word never wraps: it may reach into the column gap
    const oneWord = (x) => !/\s/.test(String(measured.get(x)?.text ?? ' ').trim());
    const line = (c) => g.lines[c - 1]; const gap = g.colGap ?? 0; const ins = g.inset ?? { left: 0, right: 0 };
    const pa = a[which]; const pb = b[which];
    if (pb[0] > pa[0] && line(pb[0]) != null && A.x + A.w + (ins.right ?? 0) <= line(pb[0]) - (oneWord(a) ? 0 : gap) + 4) { a[which] = [pa[0], pb[0], pa[2], pa[3]]; return true; }
    if (pa[1] < pb[1] && line(pa[1]) != null && B.x - (ins.left ?? 0) >= line(pa[1]) - 4) { b[which] = [pa[1], pb[1], pb[2], pb[3]]; return true; }
    return false;
  };
  const vbox = (b) => { const m = measured.get(b); const y = m?.[which] ?? null; const h = which === 'm' ? m?.hm : m?.h; return y != null && h != null ? { y, h } : null; };
  const live = blocks.filter((b) => which !== 'm' || b.mvis !== false);
  const at = (b) => measured.get(b)?.[which] ?? measured.get(b)?.d ?? 0;
  const order = [...live].sort((a, b) => at(a) - at(b) || (measured.get(a)?.x ?? 0) - (measured.get(b)?.x ?? 0));
  const cols = (p, q) => p[0] < q[1] && q[0] < p[1];
  const orig = new Map(live.map((b) => [b, [...b[which]]])); const shiftOf = new Map(); const out = [];
  order.forEach((b, i) => {
    const p0 = orig.get(b);
    // a part keeps its place under what is above it in its columns: it takes the LARGEST shift above it (never a sum)
    let s = 0;
    for (const a of order.slice(0, i)) if (a.type !== 'shape' && cols(orig.get(a), p0) && orig.get(a)[2] <= p0[2]) s = Math.max(s, shiftOf.get(a) ?? 0);
    const put = () => { b[which] = [p0[0], p0[1], p0[2] + s, p0[3] + s]; };
    put();
    // A PICTURE UNDER A TEXT (8 Dec 2026, Stacy Services at 390: the intro's last rows and the photo's first rows were the
    // same rows after snapping, so the words ran over the photo): a picture that was BELOW a text in the design starts
    // under that text's rows (what is under the picture moves with it)
    if (PICTURE(b)) {
      const vb = vbox(b);
      for (let guard = 0; guard < 50; guard++) {
        const a = order.slice(0, i).find((x) => WORDS(x) && sameCells(x[which], b[which]) && (() => { const va = vbox(x); return va && vb && va.y + va.h <= vb.y + 2; })()); if (!a) break;
        const dr = a[which][3] - b[which][2]; if (dr <= 0) break;
        s += dr; put();
        out.push(`picture "${measured.get(b)?.text ?? ''}": moved down ${dr} row(s) under "${measured.get(a)?.text ?? ''}"`);
      }
    }
    if (WORDS(b)) {
      for (let guard = 0; guard < 50; guard++) {
        const a = order.slice(0, i).find((x) => WORDS(x) && sameCells(x[which], b[which])); if (!a) break;
        if (sideBySide(a, b)) continue;
        const dr = a[which][3] - b[which][2]; if (dr <= 0) break;
        s += dr; put();
        out.push(`"${measured.get(b)?.text ?? ''}": moved down ${dr} row(s) under "${measured.get(a)?.text ?? ''}"`);
      }
    }
    shiftOf.set(b, s);
  });
  // a shape (a card) grows with the parts it held, keeping its own room under them
  for (const sh of live.filter((x) => x.type === 'shape')) {
    const o = orig.get(sh);
    const held = live.filter((c) => c !== sh && cols(orig.get(c), o) && orig.get(c)[2] >= o[2] && orig.get(c)[2] < o[3]);
    if (!held.length) continue;
    const pad = Math.max(0, o[3] - Math.max(...held.map((c) => orig.get(c)[3])));
    const end = Math.max(...held.map((c) => c[which][3])) + pad;
    if (end > sh[which][3]) sh[which] = [sh[which][0], sh[which][1], sh[which][2], end];
  }
  return out;
}

/** ONE TEXT BLOCK (look kit T3 "label + heading + paragraph stacked close -> ONE text block; separate blocks only when
 * they sit apart", T4; owner 8 Dec 2026, Stacy Services: "number + title + small text" in one block so the strip is
 * compact; pure). Texts of one section, each under the one before: the same left edge (or both centred on the same
 * middle) within 6px, less than ONE GRID ROW apart at 1440 AND at 390 (hidden on the phone: both), inside the same
 * cards, not a list point, not inside a form / code part, not Scale text (alone(x): one big line stays its own block;
 * owner 8 Dec 2026 "the big 01/02/03 ... Scale text"). A big font's words box may reach into the next text: "under" =
 * its top below the middle of the text above. -> Map(first text's k -> [the texts, top to bottom]) */
export function textStacks(ds, ps, byK, geo, grouped = () => false, alone = () => false) {
  const inside = (x, s) => (s?.els ?? []).filter((A) => A.kind === 'shape' && x.x >= A.x - 2 && x.y >= A.y - 2 && x.x + x.w <= A.x + A.w + 2 && x.y + x.h <= A.y + A.h + 2).map((A) => A.k).join(',');
  const under = (a, b, g, s) => b.y > a.y + a.h / 2 && b.y - (a.y + a.h) < g.pitch && inside(a, s) === inside(b, s)
    && (Math.abs(a.x - b.x) <= 6 || (a.align === 'center' && b.align === 'center' && Math.abs(a.x + a.w / 2 - (b.x + b.w / 2)) <= 6));
  const joins = (a, b) => {
    if (!under(a, b, geo.d, ds)) return false;
    if (!ps) return true;
    const pa = byK.get(a.k); const pb = byK.get(b.k);
    return pa && pb ? under(pa, pb, geo.m, ps) : !pa && !pb;
  };
  const runs = [];
  for (const t of ds.els.filter((x) => x.kind === 'text' && x.list == null && !x.inPart && !grouped(x.k) && !alone(x)).sort((a, b) => a.y - b.y || a.x - b.x)) {
    // (the nearest open run above it: in a strip of columns each column is its own run)
    const r = runs.filter((q) => joins(q[q.length - 1], t)).sort((p, q) => (t.y - p[p.length - 1].y) - (t.y - q[q.length - 1].y))[0];
    if (r) r.push(t); else runs.push([t]);
  }
  return new Map(runs.filter((r) => r.length > 1).map((r) => [r[0].k, r]));
}

/** A BUTTON'S BLOCK HOLDS THE BUTTON (MassHealth draft, 9 Dec 2026: the hero's "Ask if you are covered", 262px, snapped
 *  down to 5 columns, 233px, and its words wrapped; the button beside it left no room to widen later). Pure. Every live
 *  button block narrower than its measured button widens (holdPart); a button after it on the same rows that it now
 *  runs into moves right by the same columns (never past the last column). measured = Map(block -> { w, wm }). -> notes */
/** A NUMBER ON ITS CIRCLE (owner method 4, 9 Dec 2026; pure): each number text block (its design element marked
 *  numberIn) takes the cells of the circle shape it sits on, centred both ways, over it. els = the design's elements. */
export function numberOnCircle(blocks, els) {
  const out = []; const elOf = (b) => (els ?? []).find((e) => e.k === b.dk);
  for (const b of blocks.filter((x) => x.type === 'text' && elOf(x)?.numberIn)) {
    const e = elOf(b); const cx = e.x + e.w / 2; const cy = e.y + e.h / 2;
    const sh = blocks.find((x) => x.type === 'shape' && x.outline === 'circle' && (() => { const s = elOf(x); return s && cx >= s.x - 2 && cx <= s.x + s.w + 2 && cy >= s.y - 2 && cy <= s.y + s.h + 2; })()); if (!sh) continue;
    Object.assign(b, { d: [...sh.d], m: [...sh.m], align: 'center', dva: 'center', va: 'center', z: Math.max((sh.z ?? 12) + 1, b.z ?? 0) });
    if (sh.mvis === false) b.mvis = false;
    out.push(`number "${String(e.text).slice(0, 4)}": a text block centred on its native circle (owner method 4)`);
  }
  return out;
}
export function buttonsHold(blocks, which, measured, geo) {
  const live = (b) => (which === 'm' ? b.mvis !== false : b.dvis !== false); const out = []; const N = geo?.lines?.length ?? 0;
  const rows = (p, q) => p[2] < q[3] && q[2] < p[3];
  const btns = blocks.filter((b) => live(b) && b.type === 'button').sort((a, b) => a[which][0] - b[which][0]);
  for (const b of btns) {
    const m = measured.get(b); const w = which === 'm' ? m?.wm : m?.w; if (!w) continue;
    const p = b[which]; const fill = b[which === 'm' ? 'mfill' : 'fill'];
    // (it grows away from the side it is aligned to: a left-aligned button keeps its left line)
    // (only on its free side: a left-aligned button never moves its left edge; with no room there it stays as it is and
    // the fit pass widens it only when it really wraps)
    const both = b.align === 'center' || fill; const width = (r) => geo.lines[r[1] - 1] - geo.lines[r[0] - 1] - (r[1] < N ? (geo.colGap ?? 0) : 0);
    let q = [...p];
    while (width(q) < w - 1) {
      const right = q[1] < N ? [q[0], q[1] + 1, q[2], q[3]] : null; const left = q[0] > 1 ? [q[0] - 1, q[1], q[2], q[3]] : null;
      const next = b.align === 'right' ? left : !both ? right : (q[1] - p[1] <= p[0] - q[0] ? right ?? left : left ?? right);
      if (!next) break; q = next;
    }
    if (width(q) < w - 1) q = p; // (no room on its side: as it was)
    if (q === p || (q[0] === p[0] && q[1] === p[1])) continue;
    b[which] = q; out.push(`button "${String(m?.text ?? '').slice(0, 30)}": ${q[1] - q[0]} columns at ${which === 'm' ? 390 : 1440}, as wide as the button (its words never wrap)`);
    for (const o of btns) { if (o === b || o[which][0] < p[0] || !rows(o[which], q)) continue; const d = q[1] - o[which][0]; if (d > 0 && o[which][1] + d <= N) o[which] = [o[which][0] + d, o[which][1] + d, o[which][2], o[which][3]]; }
  }
  // A PAIR STAYS TOGETHER (MassHealth draft, 9 Dec 2026: Squarespace drew "Ask if you are covered" 238px in its 282px
  // block, so "Call" stood 55px away where the design has 14px): a left-aligned button with another button right after
  // it on its rows takes Fill when its block is within the BUTTON WIDTH limit (40px or 20%) of the design's button width (the gap = the grid's gap)
  const fillKey = which === 'm' ? 'mfill' : 'fill'; const gap = geo?.colGap ?? 0;
  for (const b of btns) {
    if (b[fillKey] || b.align === 'right' || b.align === 'center') continue;
    const m = measured.get(b); const w = which === 'm' ? m?.wm : m?.w; const p = b[which]; if (!w || !N) continue;
    if (!btns.some((o) => o !== b && rows(o[which], p) && o[which][0] === p[1])) continue;
    const bw = geo.lines[p[1] - 1] - geo.lines[p[0] - 1] - (p[1] < N ? gap : 0);
    if (bw >= w - 1 && bw - w <= Math.max(40, w * 0.2)) { // (the BUTTON WIDTH check's own limit)
      b[fillKey] = true; out.push(`button "${String(m?.text ?? '').slice(0, 30)}": Fill at ${which === 'm' ? 390 : 1440}, so the button after it sits as close as in the design`); }
  }
  return out;
}
/** A CODE PART'S BLOCK HOLDS IT (MassHealth seal draft, 9 Dec 2026: a 126px phone badge snapped to 3 columns, 122px,
 *  and spilled; pure). p = the snapped place, el = the part's measured box, geo = the width's grid -> the place widened
 *  one column at a time, on the side nearer the part's middle, until its block is as wide as the part. */
export function holdPart(p, el, geo) {
  const L = geo?.lines; if (!L?.length || !el?.w) return p; const N = L.length; const g = geo.colGap ?? 0;
  const width = (q) => L[q[1] - 1] - L[q[0] - 1] - (q[1] < N ? g : 0); const cx = el.x + el.w / 2; let q = [...p];
  while (width(q) < el.w - 1) {
    const left = q[0] > 1 ? [q[0] - 1, q[1], q[2], q[3]] : null; const right = q[1] < N ? [q[0], q[1] + 1, q[2], q[3]] : null;
    const off = (x) => Math.abs((L[x[0] - 1] + L[x[1] - 1]) / 2 - cx); const next = left && right ? (off(left) <= off(right) ? left : right) : left ?? right;
    if (!next) break; q = next;
  }
  return q;
}
/** CENTRED STAYS CENTRED (owner 8 Dec 2026, OK GRID STEP safety rule 3; pure): a snapped place [c1, c2, r1, r2] moved
 * to the column span whose middle is nearest cx (the part's own middle), about as wide (a text never narrower; a part of
 * a FIXED size, a code part, keeps its width: the seal's 4 columns became 6, an empty card around the badge). */
export function centreSpan(p, cx, geo, { text = false, fixed = false } = {}) {
  const L = geo.lines; const N = L.length; const g = geo.colGap ?? 0; const endOf = (c) => (c === N ? L[c - 1] : L[c - 1] - g);
  const mid = (c1, c2) => (L[c1 - 1] + endOf(c2)) / 2; const w0 = p[1] - p[0]; let best = null;
  for (let c1 = 1; c1 < N; c1++) for (let w = Math.max(1, w0 - (text || fixed ? 0 : 1)); w <= w0 + (fixed ? 0 : 2) && c1 + w <= N; w++) {
    const off = Math.round(Math.abs(mid(c1, c1 + w) - cx) * 10) / 10; const dw = Math.abs(w - w0);
    if (!best || off < best.off || (off === best.off && dw < best.dw)) best = { c1, c2: c1 + w, off, dw };
  }
  return best && best.off < Math.abs(mid(p[0], p[1]) - cx) ? [best.c1, best.c2, p[2], p[3]] : p;
}

/**
 * A CENTRED ROW OF BUTTONS (owner 9 Dec 2026, root causes: "Let's connect" had two buttons side by side in a centred
 * row; each became a wide left-aligned block, so they stood far apart). Pure. Buttons on one line, at most 48px apart,
 * whose row's middle is a centring axis (the section's middle or a centred text's) -> neighbouring blocks over the row's
 * snapped and centred span, each about its own width; changes the blocks' places [which]. -> [[block, ...], ...]
 */
/** Does a button's one alignment setting (right / left, for a centred pair at 1440) look right on the phone too (pure)?
 *  b = the block, m = its measured place ({ wm } = the phone button's width), geoM = the phone grid. Yes when the phone
 *  button is hidden, Fill, or its phone block is at most one column wider than the button. */
export function phoneAlignHarmless(b, m, geoM) {
  if (b.mvis === false || b.mfill === true) return true;
  const pitch = placeWidth(geoM, [1, 2]); const w = placeWidth(geoM, b.m);
  return !!(m?.wm && pitch > 0 && w > 0 && w - m.wm <= pitch);
}
export function centreButtonGroups(blocks, els, which, geo, axes, { tol = 4 } = {}) {
  const btn = (els ?? []).filter((e) => e.kind === 'button').sort((a, b) => a.x - b.x); const groups = [];
  for (const e of btn) { const g = groups.find((G) => { const l = G[G.length - 1]; const gap = e.x - (l.x + l.w); return sameLine(l, e) && gap >= -2 && gap <= 48; }); if (g) g.push(e); else groups.push([e]); }
  const out = [];
  for (const g of groups.filter((G) => G.length >= 2)) {
    const L = g[0].x; const R = g[g.length - 1].x + g[g.length - 1].w; const mid = (L + R) / 2;
    if (!(axes ?? []).some((a) => Math.abs(a - mid) <= tol)) continue;
    const bs = g.map((e) => blocks.find((b) => b.dk === e.k)); if (bs.some((b) => !b || (which === 'm' && b.mvis === false))) continue;
    const T = Math.min(...g.map((e) => e.y)); const p = centreSpan(snapPlace({ x: L, y: T, w: R - L, h: Math.max(...g.map((e) => e.y + e.h)) - T }, geo), mid, geo);
    const N = geo.lines.length; const c1 = p[0]; const c2 = Math.min(N, Math.max(p[1], c1 + g.length)); const total = g.reduce((s, e) => s + e.w, 0); let at = c1;
    g.forEach((e, i) => { const b = bs[i]; const end = i === g.length - 1 ? c2 : Math.max(at + 1, Math.min(c2 - (g.length - 1 - i), at + Math.round(((c2 - c1) * e.w) / total))); b[which] = [at, end, b[which][2], b[which][3]]; at = end; });
    out.push(bs);
  }
  return out;
}
/**
 * APART STAYS APART (owner 9 Dec 2026, root causes: at 390 each photo ended one row INSIDE the card under it, where
 * the design has a 40px gap; each box was snapped on its own). Pure. Two blocks apart in the design (one above the
 * other, 2px or more) that share columns and overlap after snapping: the lower one, and every block that starts on
 * or under its row and was not above it in the design, move down. measured = Map(block -> { d, h, m, hm }). -> moves
 */
export function keepApart(blocks, which, measured) {
  const live = blocks.filter((b) => which !== 'm' || b.mvis !== false);
  const vb = (b) => { const m = measured.get(b); const y = m?.[which]; const h = which === 'm' ? m?.hm : m?.h; return y != null && h != null ? { y, h } : null; };
  const cols = (p, q) => p[0] < q[1] && q[0] < p[1]; const out = [];
  for (let guard = 0; guard < 100; guard++) {
    let hit = null;
    for (const a of live) for (const b of live) {
      if (a === b) continue; const A = vb(a); const B = vb(b); if (!A || !B || A.y + A.h > B.y - 2 || !cols(a[which], b[which])) continue;
      if (a[which][3] > b[which][2] && (!hit || b[which][2] < hit.b[which][2])) hit = { a, b, dr: a[which][3] - b[which][2] };
    }
    if (!hit) break;
    const { a, b, dr } = hit; const r0 = b[which][2]; const y0 = vb(b).y;
    for (const x of live) if (x !== a && x[which][2] >= r0 && (vb(x)?.y ?? Infinity) >= y0 - 2) x[which] = [x[which][0], x[which][1], x[which][2] + dr, x[which][3] + dr];
    out.push(`"${measured.get(b)?.text ?? ''}": moved down ${dr} row(s), apart from "${measured.get(a)?.text ?? ''}" as in the design`);
  }
  return out;
}
/**
 * EVEN INNER SPACE IN A CARD (owner method, 9 Dec 2026, knowledge/NATIVE-PLAYBOOK.md "Owner methods": "stretch the
 * block + Transforms Scale ~90% X/Y + alignment"). Pure. A text or button that has room on both sides inside its card
 * in the design but touches the card's edge column after snapping (the phone's 8 columns give one column, on one side
 * only) takes the card's full columns and Scale [90, 90] (design at 1440, mdesign at 390). A FILL button (the button is
 * its block's width) with room on both sides takes it too when that room is nearer the design's room than the snapped
 * columns' (geo = that width's grid; Stacy Services H, 9 Dec 2026: the phone buttons sat 1 column in from each side,
 * ~45px where the design has 24px, then widened to one side only). -> moves
 */
/** Is the owner's card method (full card + Scale) nearer the design's inner room than a Fill button's snapped columns
 *  (pure)? p = the button's place, c = its card's, room = the design's room per side (px), geo = that width's grid. */
export function fillRoomNearer(b, which, p, c, room, scale, geo) {
  if (b.type !== 'button' || !b[which === 'm' ? 'mfill' : 'fill'] || !geo?.lines) return false;
  const snapped = Math.min(placeWidth(geo, [c[0], p[0]]), placeWidth(geo, [p[1], c[1]]));
  const scaled = (placeWidth(geo, c) * (100 - scale)) / 200;
  return Math.abs(scaled - room) < Math.abs(snapped - room);
}
export function cardInnerSpace(blocks, els, which, secW, { scale = 90, minRoom = 8, geo = null } = {}) {
  const live = blocks.filter((b) => which !== 'm' || b.mvis !== false); const out = [];
  const inside = (a, s) => a.x >= s.x - 2 && a.y >= s.y - 2 && a.x + a.w <= s.x + s.w + 2 && a.y + a.h <= s.y + s.h + 2;
  for (const b of live) {
    if (!WORDS(b)) continue;
    const e = (els ?? []).find((x) => x.k === b.dk); if (!e) continue;
    const box = { x: e.bx ?? e.x, y: e.y, w: e.bw ?? e.w, h: e.h };
    const card = (els ?? []).filter((s) => s.kind === 'shape' && s.w < secW * 0.95 && inside(box, s)).sort((p, q) => p.w * p.h - q.w * q.h)[0];
    const cb = card && live.find((x) => x.type === 'shape' && x.dk === card.k); if (!cb) continue;
    const room = Math.min(box.x - card.x, card.x + card.w - (box.x + box.w));
    if (room < minRoom) continue; // (no inner room in the design)
    const p = b[which]; const c = cb[which];
    if (p[0] > c[0] && p[1] < c[1] && !fillRoomNearer(b, which, p, c, room, scale, geo)) continue; // (room on both sides already)
    // A PHONE TEXT never takes Scale (owner Phase 2 item 9: Squarespace has no phone text size; layout-check refuses a
    // phone Scale on a text, so every start stopped at round 1 (Miss Coincidence In Sync + Home, 14 Dec 2026)): it keeps
    // the even inner room natively, ONE column in from each card side, and wraps.
    if (which === 'm' && b.type === 'text') {
      if (c[1] - c[0] < 4) continue; // (a card too narrow for a column each side: left as it is)
      b[which] = [c[0] + 1, c[1] - 1, p[2], p[3]];
      out.push(`"${String(e.text ?? '').slice(0, 30)}": one column in from each card side at 390 (even inner space; never a phone Scale on a text)`);
      continue;
    }
    b[which] = [c[0], c[1], p[2], p[3]];
    const key = which === 'm' ? 'mdesign' : 'design'; b[key] = { ...(b[key] ?? {}), scale: [scale, scale] };
    out.push(`"${String(e.text ?? '').slice(0, 30)}": the card's full width + Scale ${scale}% at ${which === 'm' ? 390 : 1440} (owner method: even inner space)`);
  }
  return out;
}
/**
 * A PALE DECORATIVE TEXT (owner method, 9 Dec 2026: "big pale number next to a script word: approved font style +
 * Opacity"; root causes: the pale #F2DADF numbers became a darker nearest colour). Pure. c = the measured colour, bg =
 * what is behind it, palette = { name: '#hex' }. A text that barely stands off its background (under 1.6:1) -> the site
 * colour nearest in hue + the opacity that blends it to the measured colour over bg: { name, opacity } | null.
 */
export function paleTextColour(c, bg, palette) {
  if (!c || !bg) return null; const m = c.slice(0, 3); const B = bg.slice(0, 3);
  if (contrastOf(m, B) >= 1.6) return null;
  const hsl = (v) => { const [r, g, b] = v.map((x) => x / 255); const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const l = (mx + mn) / 2; const d = mx - mn; if (!d) return [0, 0, l];
    let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; return [h, d / (1 - Math.abs(2 * l - 1)), l]; };
  const [hm, sm] = hsl(m); let best = null;
  for (const [n, h] of Object.entries(palette ?? {})) {
    const v = rgbOfHex(h); if (!v) continue; const [hc, sc] = hsl(v); if (sc < 0.15 || contrastOf(v, B) < 1.6) continue;
    const den = [0, 1, 2].reduce((s, i) => s + (v[i] - B[i]) ** 2, 0); if (!den) continue;
    const a = Math.max(0.05, Math.min(1, [0, 1, 2].reduce((s, i) => s + (m[i] - B[i]) * (v[i] - B[i]), 0) / den));
    const res = dist(m, B.map((x, i) => Math.round(v[i] * a + x * (1 - a))));
    const dh = sm < 0.08 ? 0 : Math.min(Math.abs(hm - hc), 360 - Math.abs(hm - hc)); const score = dh + 2 * res;
    if (!best || score < best.score) best = { name: n, opacity: Math.round(a * 100), score, res };
  }
  return best && best.res <= TOL.colour / 2 ? { name: best.name, opacity: best.opacity } : null;
}
/**
 * SMALLER NATIVE STYLES FOR A PARTS BLOCK (owner 9 Dec 2026, root causes: a strip's 24-26px lines became Heading 3 and
 * the block did not fit its rows). Pure: the parts' Heading 3 -> Paragraph 1 (bold words when the heading is set
 * heavier than regular). For the fit pass when a parts block "does not fit its rows". -> the number of parts changed
 */
/**
 * A VERTICAL LINE AS A THIN 1-COLUMN SHAPE (pure; Stacy chat 9 Dec 2026, E). e = a measured line { x, y, w, h, color }
 * at one width; geo = that width's grid. A line at least 3x as tall as wide (24px or more) -> { place, fill, design }:
 * the column nearest the line, the line's rows, Design > Scale X down to the line's width, an Offset to the line's own
 * x, the line's colour as a site colour (+ Opacity when it is a pale tint of one). null = not a vertical line.
 */
export function verticalLine(e, geo, { bg = null, palette = {}, shiftY = 0 } = {}) {
  if (!e || !(e.h >= 3 * Math.max(1, e.w) && e.h >= 24) || !geo?.lines?.length) return null;
  const L = geo.lines; const gap = geo.colGap ?? 0; const cx = e.x + e.w / 2;
  let j = 1; let best = Infinity;
  for (let i = 1; i < L.length; i++) { const c = (L[i - 1] + L[i] - (i < L.length - 1 ? gap : 0)) / 2; if (Math.abs(c - cx) < best) { best = Math.abs(c - cx); j = i; } }
  const colW = L[j] - L[j - 1] - (j < L.length - 1 ? gap : 0); const centre = L[j - 1] + colW / 2;
  const rows = snapPlace({ x: e.x, y: e.y + shiftY, w: Math.max(2, e.w), h: e.h }, geo);
  const sx = Math.max(1, Math.min(100, Math.round((Math.max(1, e.w) / colW) * 100)));
  const dx = Math.round(cx - centre);
  // (a site colour that IS the line's colour wins over a tint: Stacy Services E, 9 Dec 2026: the strip's sand lines
  // #E6DAD2 became gold at 30% because the pale step ran first)
  const exact = e.color ? nearestColour(e.color, palette, { byLightness: false }) : null;
  const pale = e.color && bg && !(exact?.dist <= 8) ? paleTextColour(e.color, bg, palette) : null;
  const fill = pale?.name ?? (e.color ? (exact?.dist <= 8 ? exact.name : nearestColour(e.color, palette).name) : 'black');
  return { place: [j, j + 1, rows[2], rows[3]], fill, design: { scale: [sx, 100], ...(Math.abs(dx) >= 2 ? { offset: [dx, 0] } : {}), ...(pale ? { opacity: pale.opacity } : {}) } };
}
/** A place's width in px from a grid geometry (lines = the column lines; pure). */
export const placeWidth = (g, p) => (g?.lines && p ? (g.lines[Math.min(p[1], g.lines.length) - 1] ?? 0) - (g.lines[p[0] - 1] ?? 0) : 0);
/** The width a design element sits in (pure): its smallest card (a shape under 95% of the section that holds it), else
 *  the section's content (the span of all its parts). */
export function containerWidth(el, sec) {
  if (!el || !sec?.els?.length) return 0;
  const inside = (a, s) => a.x >= s.x - 2 && a.y >= s.y - 2 && a.x + a.w <= s.x + s.w + 2 && a.y + a.h <= s.y + s.h + 2;
  const card = sec.els.filter((s) => s !== el && s.kind === 'shape' && s.w < sec.w * 0.95 && inside(el, s)).sort((p, q) => p.w * p.h - q.w * q.h)[0];
  if (card) return card.w;
  const xs = sec.els.filter((x) => x.kind !== 'shape' || x.w < sec.w * 0.95);
  return Math.max(...xs.map((x) => x.x + x.w)) - Math.min(...xs.map((x) => x.x));
}
/** FILL BUTTONS (root cause 9 Dec 2026, Stacy Services: the approved phone buttons were full width, Squarespace built
 *  them Fit). A design button at 80% or more of the width it sits in (its card, else the section's content; never its
 *  own snapped place, which is always about its own size: Stacy chat 9 Dec 2026, B) = Squarespace's Fill (fill at
 *  1440, mfill at 390). cont = { d, m } container widths. Pure; sets b.fill / b.mfill only when true. */
export function starterFill(b, e, pe, cont, { share = 0.8 } = {}) {
  for (const [el, w, key] of [[e, cont?.d, 'fill'], [pe, cont?.m, 'mfill']]) if (el?.w && w > 0 && el.w >= share * w) b[key] = true;
  return b;
}
export function smallerPartStyles(b, styles) {
  if (!Array.isArray(b?.parts) || !styles?.p1) return 0; let n = 0;
  const bold = (styles.h3?.weight ?? 400) >= 500;
  b.parts = b.parts.map((p) => { if (p.style !== 'h3') return p; n += 1; return { ...p, style: 'p1', words: bold && !/<(strong|b)\b/i.test(p.words) ? `<strong>${p.words}</strong>` : p.words }; });
  if (n && b.style === 'h3') b.style = b.parts[0].style;
  return n;
}

/** LAYER ORDER (owner, Phase 1 item 6, 10 Dec 2026) (pure; blocks change): photos = layer 20, a shape lying on a photo
 *  (half its cells or more, at 1440 or 390, and smaller than the photo) = 25; words, buttons, code, forms keep the
 *  builder's 30; other shapes 12. -> lines for the owner list. */
/** A SMALL ORNAMENT PICTURE (14 Dec 2026: Home 3x, About 2x, the gold infinity PNG 96x45 came out CROPPED in a Fill
 *  block whose grid box is wider / taller than the ornament): a transparent kind of file (png, svg, gif, webp) at most
 *  240x160 in the design, no rounding = Fit (the whole drawing shows, never cut). Pure. */
export function ornamentFit(e) {
  const f = String(e?.src || e?.url || '').split(/[?#]/)[0].toLowerCase();
  return /\.(png|svg|gif|webp)$/.test(f) && e.w > 0 && e.h > 0 && e.w <= 240 && e.h <= 160 && !e.round && !(e.radius > 0);
}
export const PHOTO_LAYER = 20; export const ON_PHOTO_LAYER = 25; export const CARD_PICTURE_LAYER = 27;
export function layerOrder(blocks) {
  const cells = (p) => (p ? Math.max(0, p[1] - p[0]) * Math.max(0, p[3] - p[2]) : 0);
  const both = (p, q) => (p && q ? Math.max(0, Math.min(p[1], q[1]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[2], q[2])) : 0);
  const out = []; const photos = blocks.filter((b) => b.type === 'image');
  for (const p of photos) p.z = PHOTO_LAYER;
  for (const s of blocks.filter((b) => b.type === 'shape')) {
    const on = photos.find((p) => ['d', 'm'].some((w) => (w === 'd' || s.mvis !== false) && cells(s[w]) && both(s[w], p[w]) >= 0.5 * cells(s[w]) && cells(s[w]) < cells(p[w])));
    if (on) { s.z = ON_PHOTO_LAYER; out.push(`layers: the shape ${s.key} lies on the photo ${on.key}: shape over photo (layer ${ON_PHOTO_LAYER} over ${PHOTO_LAYER}; words stay on top at 30)`); continue; }
    // A CARD DRAWN OVER A PHOTO (14 Dec 2026: Home s3, About s3, The Book: the quote card that overlaps the photo's
    // corner came out UNDER the photo; hand fixes three times): a shape that comes after a photo in the design (DOM
    // order) and overlaps it at 1440, without holding the whole photo (a backdrop card stays under), is over the photo;
    // the pictures inside that card (later in the design) go above the card
    const over = s.dk != null && photos.find((p) => p.dk != null && s.dk > p.dk && both(s.d, p.d) > 0 && both(s.d, p.d) < cells(p.d));
    if (!over) continue;
    s.z = ON_PHOTO_LAYER; out.push(`layers: the card ${s.key} is drawn over the photo ${over.key} in the design: card over photo (layer ${ON_PHOTO_LAYER} over ${PHOTO_LAYER})`);
    for (const p of photos.filter((q) => q !== over && q.dk != null && q.dk > s.dk && cells(q.d) && both(q.d, s.d) >= cells(q.d))) { p.z = CARD_PICTURE_LAYER; out.push(`layers: the picture ${p.key} sits inside the card ${s.key}: over the card (layer ${CARD_PICTURE_LAYER})`); }
  }
  if (photos.length) out.push(`layers: ${photos.length} photo(s) at layer ${PHOTO_LAYER}, under every text, button, code and form block (30)`);
  return out;
}

/** INSIDE THE GRID MARGINS (owner, Phase 2 item 8, 10 Dec 2026: "no text / button / content block outside the grid
 *  margins, desktop AND phone. Only a full-width section's BACKGROUND may go edge to edge"): every block's place is
 *  kept inside lines 2-26 (desktop) and 2-10 (phone); a Scrolling band may run across (layout-check
 *  EDGE_TO_EDGE_KINDS). Pure; blocks change. -> lines for the owner list. */
/** THE SCHEDULING BLOCK'S REAL HEIGHT (tool faults inbox, 10 Dec 2026: the Acuity block is ~1275px tall at 1440 and
 *  ~1450px at 390, but it sat on the design calendar's 5-9 rows, so Fluid Engine stretched those rows and the steps beside
 *  it spread far apart; fixed by hand with 33 / 43 rows): the block gets rows for its real height on that device, and
 *  the blocks under it (same columns) move down by the rows it grew (pure; b and blocks change). -> notes */
export const SCHEDULING_HEIGHT = { d: 1275, m: 1450 };
export function schedulingRows(b, blocks, k, geo) {
  const p = b[k]; if (!Array.isArray(p) || p.length !== 4 || !(geo?.pitch > 0)) return [];
  const want = Math.ceil(SCHEDULING_HEIGHT[k] / geo.pitch); const grow = want - (p[3] - p[2]); if (grow <= 0) return [];
  const oldEnd = p[3]; p[3] = p[2] + want;
  const below = blocks.filter((x) => x !== b && Array.isArray(x[k]) && x[k][2] >= oldEnd && x[k][0] < p[1] && p[0] < x[k][1]);
  for (const x of below) { x[k][2] += grow; x[k][3] += grow; }
  return [`the Scheduling block gets ${want} ${k === 'd' ? 'desktop' : 'phone'} rows for its real height (~${SCHEDULING_HEIGHT[k]}px; the design's calendar had ${want - grow})${below.length ? `; ${below.length} block(s) under it move down ${grow} rows` : ''}`];
}
/** Where a design photo touches the page edge (pure): ['d'] / ['m'] / both (its box within 1px of the section's left or
 *  right side; e / pe = the photo at 1440 / 390, w / pw = the section widths). */
export function photoBleed(e, w, pe = null, pw = null) {
  const edge = (x, sw) => !!x && sw > 0 && (x.x <= 1 || x.x + x.w >= sw - 1);
  return [...(edge(e, w) ? ['d'] : []), ...(edge(pe, pw) ? ['m'] : [])];
}
export function insideMargins(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.type === 'scrolling') continue;
    for (const [k, lo, hi] of [['d', 2, 26], ['m', 2, 10]]) {
      // (a photo the approved design shows to the page edge keeps its edge column on that device: b.bleed)
      if (b.type === 'image' && (b.bleed ?? []).includes(k)) continue;
      const p = b[k]; if (!Array.isArray(p) || p.length !== 4 || (p[0] >= lo && p[1] <= hi)) continue;
      const was = JSON.stringify(p); p[0] = Math.min(Math.max(p[0], lo), hi - 1); p[1] = Math.max(Math.min(p[1], hi), p[0] + 1);
      out.push(`${b.key ?? b.type}: inside the grid margins on ${k === 'd' ? 'desktop' : 'phone'} ${was} -> ${JSON.stringify(p)} (only a section background goes to the page edge)`);
    }
  }
  return out;
}

/** NUMBERED STEPS (owner, Phase 1 item 4, 10 Dec 2026: "numbered steps = a starter kind: number circle + title + text,
 *  the owner's 2-line method + the native connector shape"; Stacy Contact s2, Services s3, MassHealth s2 / s7: the
 *  starter drew ONE list with mixed fonts per line and every step was split by hand). Pure. A list whose points each
 *  have a number (drawn by ::before, or a number circle inside the point) and 2+ parts (a title, a text) is STEPS: each
 *  point becomes its number (a text of its own; a number circle stays its native circle + number, method 4), its parts
 *  (texts stacked close: the starter makes them ONE text block, title line + text line) and its rule (a line between
 *  the steps). ds / ps = one measured section at 1440 / 390 -> { ds, ps, lists } (copies; lists = the steps' points). */
/** NUMBERED STEPS BY LAYOUT (owner 15 Dec 2026, rule E3 + his answer on gap 1: "The layout decides the block count.
 *  Steps in a column: one text block with a native Squarespace numbered list ... Steps in a row: one text block per step,
 *  so 3 steps = 3 blocks. Each block uses the native Squarespace numbered list, and the circles come from the same
 *  number-circles CSS. Native list first, always ... Never build numbers as separate blocks."). Pure. A numbered list (2+
 *  points, each numbered: an <ol>, a ::before counter or a number circle inside) stays a NATIVE list; its number circles
 *  and number texts are no blocks (the CSS draws them). In a COLUMN the list is ONE block; in a ROW (points side by side)
 *  each point is a list of its own: one item, `start` = its number. ds / ps = one measured section at 1440 / 390.
 *  -> { ds, ps, column: [[k]], row: [[k]] } (copies). The old split (one block per number, 10 Dec) = splitSteps below. */
export function stepsByLayout(ds, ps) {
  const lists = new Map(); for (const e of ds?.els ?? []) if (e.kind === 'text' && e.list != null) { if (!lists.has(e.list)) lists.set(e.list, []); lists.get(e.list).push(e); }
  const inPoint = (c, x) => c.k > x.k && c.k <= Math.max(x.last ?? x.k, x.k + 0.2);
  const circled = (x) => ds.els.some((c) => c.numberIn && inPoint(c, x));
  const numbered = [...lists.values()].filter((pts) => pts.length >= 2 && pts.every((x) => x.ordered || x.num || circled(x)));
  if (!numbered.length) return { ds, ps, column: [], row: [] };
  const side = (pts) => pts.every((x) => x.inline) || pts.some((a, i) => i && Math.abs(a.y - pts[i - 1].y) < Math.min(a.h, pts[i - 1].h) / 2 && Math.abs(a.x - pts[i - 1].x) > 20);
  const row = numbered.filter(side); const column = numbered.filter((p) => !row.includes(p));
  const drop = new Set(); const point = new Map();
  for (const pts of numbered) {
    const isRow = row.includes(pts);
    pts.forEach((x, i) => {
      for (const c of ds.els) if ((c.numberIn || (c.kind === 'shape' && c.circle)) && inPoint(c, x)) drop.add(c.k);
      const n = Number.parseInt(String(x.num?.text ?? ''), 10);
      point.set(x.k, { ordered: true, ...(isRow ? { list: `${x.list}~${i + 1}`, start: Number.isFinite(n) && n > 0 ? n : i + 1 } : {}) });
    });
  }
  const redo = (sec) => (sec ? { ...sec, els: sec.els.filter((e) => !drop.has(e.k)).map((e) => (point.has(e.k) ? { ...e, ...point.get(e.k) } : e)) } : sec);
  return { ds: redo(ds), ps: redo(ps), column: column.map((p) => p.map((x) => x.k)), row: row.map((p) => p.map((x) => x.k)) };
}

/** OLD (owner Phase 1 item 4, 10 Dec 2026), NOT USED since 15 Dec 2026 (E3: numbers are never separate blocks; the layout
 *  decides the block count: stepsByLayout above). Kept for history only. */
export function splitSteps(ds, ps) {
  const lists = new Map(); for (const e of ds?.els ?? []) if (e.kind === 'text' && e.list != null) { if (!lists.has(e.list)) lists.set(e.list, []); lists.get(e.list).push(e); }
  const circled = (x) => ds.els.some((c) => c.numberIn && c.k > x.k && c.k <= (x.last ?? x.k));
  const steps = [...lists.values()].filter((pts) => pts.length >= 2 && !pts.every((x) => x.inline) && pts.every((x) => (x.parts?.length ?? 0) >= 2 && (x.num || circled(x))));
  if (!steps.length) return { ds, ps, lists: [] };
  const ks = new Set(steps.flat().map((x) => x.k));
  const split = (x) => {
    const out = [];
    for (const s of x.lb ? x.rule ?? [] : []) out.push({ kind: 'line', k: x.k + (s === 'bottom' ? 0.011 : 0.01), x: x.lb.x, y: s === 'bottom' ? x.lb.y + x.lb.h - 1 : x.lb.y, w: x.lb.w, h: 1, color: x.ruleColor ?? x.color, side: s, step: true });
    if (x.num) out.push({ kind: 'text', k: x.k + 0.02, tag: 'p', text: x.num.text.replace('.', ''), html: x.num.text, x: x.num.x, y: x.num.y, w: x.num.w, h: x.num.h, bx: x.num.x, bw: x.num.w, font: x.num.font, color: x.num.color, align: 'left', lines: 1, upper: false, stepNumber: true });
    const right = x.lb ? x.lb.x + x.lb.w : null;
    (x.parts ?? []).forEach((p, i) => out.push({ kind: 'text', k: x.k + 0.03 + i * 0.001, tag: 'p', text: p.text, html: p.html, x: p.x, y: p.y, w: p.w, h: p.h, bx: p.x, bw: right != null && p.lines > 1 ? Math.max(p.w, right - p.x) : p.w, font: p.font, color: p.color, align: x.align, lines: p.lines, upper: !!p.upper, stepPart: i }));
    return out;
  };
  const redo = (sec) => (sec ? { ...sec, els: sec.els.flatMap((e) => (ks.has(e.k) && e.parts?.length >= 2 ? split(e) : ks.has(e.k) ? [{ ...e, list: null }] : [e])) } : sec);
  return { ds: redo(ds), ps: redo(ps), lists: steps.map((pts) => pts.map((x) => x.k)) };
}

/** The measured design as starter-page sections (pure). desk / phone = measureElements() at 1440 / 390; geo = { d, m }
 * gridGeometry() at both widths; styles = { d: {h1: {family, size}, ...} }; site = the site list (palette, themes).
 * -> { sections, images: { key: url }, notes } */
/** A section gradient for the list (pure; owner 11 Dec 2026): g = the measured { angle, stops: [{ c: [r, g, b, a], at }] },
 *  pal = site.json colours.palette. Each stop becomes the nearest site colour (the list holds only site colours); one
 *  more than 24 off in a channel is named in a note for the owner (never changed silently). A see-through stop: no
 *  gradient, a note (a gradient over a photo is the photo's overlay). -> { gradient: { angle, stops } | null, notes } */
export function sectionGradientOf(g, pal, at) {
  const notes = []; const stops = g?.stops ?? [];
  if (stops.length < 2) return { gradient: null, notes };
  if (stops.some((x) => (x.c?.[3] ?? 1) < 0.99)) return { gradient: null, notes: [`NO NATIVE WAY ${at}: a see-through section gradient: drawn by hand (data-gradient) or the owner's choice`] };
  const named = Object.entries(pal ?? {}).map(([n, h]) => [n, rgbOfHex(h)]).filter(([, v]) => v);
  if (!named.length) return { gradient: null, notes: [`${at}: a section gradient but no site colours (site.json colours.palette)`] };
  const out = stops.map((x, i) => {
    const [n, v] = named.map(([nm, c]) => [nm, c, dist(c, x.c)]).sort((p, q) => p[2] - q[2])[0];
    const d = dist(v, x.c); if (d > 24) notes.push(`NOT A SITE COLOUR ${at}: gradient stop ${hex(x.c)} -> the nearest site colour ${n} ${hex(v)} (${d} off; the owner's list)`);
    const pct = x.at ?? Math.round((i / (stops.length - 1)) * 100);
    return `${hex(v)} ${pct}%`;
  });
  return { gradient: { angle: Math.round(g.angle ?? 180), stops: out }, notes };
}
/** The section's wave edge for the list (pure): Squarespace's own divider, rounded, its height in vw of the measured
 *  width (0.5-30); flipY = its middle rises into the section (the next colour as a hump). */
export const sectionDividerOf = (dv) => ({ type: 'rounded', height: Math.min(30, Math.max(0.5, Math.round((dv.h / dv.w) * 1000) / 10)), flipY: !!dv.up });
/** The colour theme of one measured design section (pure): the theme whose background is nearest to what is seen.
 *  A PHOTO SECTION with a strong colour layer over it (Northwind 2 Home, 19 Dec 2026: "linear-gradient(petrol .9), url(photo)"
 *  was measured as no colour at all, so the dark foundations and closing bands got the WHITE theme and their light words
 *  stood on ivory): Squarespace's overlay colour IS the section theme's background, so the overlay colour (50% or more)
 *  picks the theme. ds = { bg, w, h, els, overlay: { pct, color } }. */
/** The colour SEEN on a measured section (pure): a full-section photo with a colour layer of 50% or more shows that
 *  layer's colour, else the section background (Northwind 2 Home 19 Dec 2026: the compare read the dark photo bands as the
 *  page's ivory, a false SECTION COLOUR fault on every dark photo section; one rule with sectionThemeOf). */
export function sectionSeenColour(ds) {
  const photo = (ds?.els ?? []).some((x) => x.kind === 'image' && x.w >= (ds.w ?? 0) * 0.95 && x.h >= (ds.h ?? 0) * 0.85);
  return photo && ds?.overlay?.color && (ds.overlay.pct ?? 0) >= 50 ? ds.overlay.color : (ds?.bg ?? [255, 255, 255]);
}
export function sectionThemeOf(ds, site) {
  const pal = site?.colours?.palette ?? {}; const themes = site?.colours?.themes ?? {};
  const seen = sectionSeenColour(ds);
  return Object.entries(themes).map(([n, t]) => [n, dist(seen, (() => { const h = pal[t.background] ?? '#FFFFFF'; return [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16)); })())]).sort((a, b) => a[1] - b[1])[0]?.[0] ?? 'white';
}

export function designSections(desk, phone, geo, styles, site, { buttons = null, decisions = [], videos: vlist = [], kitEm = true } = {}) {
  const videos = [...vlist]; // (the client's video links for this page, in reading order: site.json "videos")
  const pal = site.colours?.palette ?? {}; const themes = site.colours?.themes ?? {};
  // the client's decided colour mapping (owner 8 Dec 2026: applied while measuring; decisions = the decision texts)
  const colourRuleMap = colourRules(decisions, pal, site.__slots ?? {});
  const notes = []; const images = {}; const mapped = [];
  // styles by role (order b): the page's body size decides body / note / lead
  const body = bodySize(desk.sections.flatMap((s) => s.els).filter((e) => e.kind === 'text'));
  const sections = desk.sections.map((ds0, si) => {
    const sg = (g) => (si === 0 || g?.topNext == null ? g : { ...g, top: g.topNext }); const geoS = { d: sg(geo.d), m: sg(geo.m) };
    const st = stepsByLayout(ds0, phone?.sections?.[si]); const { ds, ps } = st; const byK = new Map((ps?.els ?? []).map((e) => [e.k, e]));
    for (const l of st.column) mapped.push(`s${si + 1}: ${l.length} numbered steps in a COLUMN -> ONE text block, a native numbered list; the circles by the number-circles CSS (E3, owner 15 Dec)`);
    for (const l of st.row) mapped.push(`s${si + 1}: ${l.length} numbered steps in a ROW -> one text block per step, each a native numbered list (start = its number); the circles by the number-circles CSS (E3, owner 15 Dec)`);
    const theme = sectionThemeOf(ds, site);
    // item 14 (owner 8 Dec 2026: section padding as approved): each element is measured from the SECTION's top, so the
    // design's own top padding stays (empty rows); a padding SMALLER than the site's first row cannot be drawn natively:
    // it goes on the owner's list (never simplified silently)
    const y0 = Math.min(...ds.els.map((e) => e.y)); const p0 = Math.min(...(ps?.els ?? []).map((e) => e.y));
    if (y0 < geoS.d.top - TOL.gap) notes.push(`NO NATIVE WAY s${si + 1}: the design's top space ${y0}px is less than the site's section padding ${geoS.d.top}px at 1440 (a section padding setting or the owner's OK)`);
    if (ps && p0 < geoS.m.top - TOL.gap) notes.push(`NO NATIVE WAY s${si + 1}: the design's top space ${p0}px is less than the site's section padding ${geoS.m.top}px at 390`);
    // content that starts ABOVE the site's first grid row moves down AS A WHOLE (item 14 gap 5, 8 Dec 2026: each part
    // was clamped to row 1, so a hero's texts all stacked on one row); the extra top space is noted once above
    const shift = { d: Math.max(0, geoS.d.top - y0), m: ps && Number.isFinite(p0) ? Math.max(0, geoS.m.top - p0) : 0 };
    const blocks = []; let n = 0;
    // the points of ONE list (same <ul> / <ol>) become ONE text block with its items, in the box of all its points
    const listOf = new Map(); for (const e of ds.els) if (e.kind === 'text' && e.list != null) { if (!listOf.has(e.list)) listOf.set(e.list, []); listOf.get(e.list).push(e); }
    const union = (xs) => { const L = Math.min(...xs.map((x) => x.x)); const T = Math.min(...xs.map((x) => x.y)); const BL = Math.min(...xs.map((x) => x.bx ?? x.x));
      return { x: L, y: T, w: Math.max(...xs.map((x) => x.x + x.w)) - L, h: Math.max(...xs.map((x) => x.y + x.h)) - T, bx: BL, bw: Math.max(...xs.map((x) => (x.bx ?? x.x) + (x.bw ?? x.w))) - BL }; };
    const measured = new Map(); // block -> its measured place (reading order for the overlap pass)
    // GROUPS (item 14 gap 9): a <form> = the site's native Form block (site.json forms: by its name, else the one form
    // with the same number of fields, else the only form); a data-code part = one code block. Their own parts are not
    // drawn one by one. A form the site does not have goes on the owner list (its parts stay loose).
    const forms = site?.forms ?? {}; const fieldsOf = (k) => Number(/\((\d+) fields/.exec(forms[k]?.about ?? '')?.[1] ?? NaN);
    const groupBlocks = [];
    for (const g of ds.groups ?? []) {
      let what = null;
      if (g.kind === 'code' && g.part) what = { type: 'code', part: g.part };
      // (a CALENDAR PICTURE = the native Scheduling block, never code: owner, Phase 1 item 2)
      else if (g.kind === 'calendar') what = { type: 'scheduling' };
      // (a VIDEO PLACE = a real player, never a flat picture: owner 14 Dec 2026; YouTube = the native Video block, TikTok /
      // Vimeo = the native Embed block; the link from the design, else the next of the client's videos for this page,
      // site.json "videos": { "<page>": [links or TikTok ids] })
      else if (g.kind === 'video') {
        const url = g.url || videos.shift() || null;
        if (url && youtubeId(url)) what = { type: 'video', url };
        else if (url && embedValue(url)) what = { type: 'embed', url };
        else notes.push(`VIDEO WITHOUT A LINK s${si + 1}: a video place (a play mark / player) has no TikTok / YouTube / Vimeo link (${url ?? 'none'}); add it to site.json "videos" for this page (it becomes a real player; it is never built as a picture)`);
      }
      else if (g.kind === 'accordion' && g.items?.length) {
        // (its titles in the site's heading style of the design's question font: the native "title font"; MassHealth FAQ,
        // 9 Dec 2026: every accordion took Heading 4, Stacy's script style)
        const ts = g.titleFont ? textStyleOf({ kind: 'text', text: g.items[0].title, font: g.titleFont, lines: 1 }, styles.d, { body }) : null;
        what = { type: 'accordion', items: g.items, ...(g.firstOpen ? { firstOpen: true } : {}), ...(/^h[1-4]$/.test(ts ?? '') ? { titleStyle: ts } : {}) };
      }
      else if (g.kind === 'form') {
        const keys = Object.keys(forms); const same = keys.filter((k) => fieldsOf(k) === g.fields);
        const name = keys.find((k) => g.name && (g.name === k || String(g.name).toLowerCase().includes(k.toLowerCase()))) ?? (same.length === 1 ? same[0] : null) ?? (keys.length === 1 ? keys[0] : null);
        if (name) what = { type: 'form', form: name };
        else notes.push(`NO NATIVE WAY s${si + 1}: a form with ${g.fields} field(s) is not one of the site's forms (site.json forms: ${keys.join(', ') || 'none'}); its parts are drawn one by one (name it, or seed it: layout-shell.mjs --seed-form <name>)`);
      }
      if (what) groupBlocks.push({ g, pg: (ps?.groups ?? []).find((x) => x.k === g.k) ?? null, what });
    }
    const grouped = (k) => groupBlocks.some(({ g }) => (k > g.k || (g.kind === 'video' && k === g.k)) && k <= g.last); // (a video place: its own box too)
    // a part is CENTRED when it is a centred text, or its middle is the section's middle or a centred text's middle
    const axesOf = (s) => (s ? [s.w / 2, ...s.els.filter((x) => x.kind === 'text' && x.align === 'center').map((x) => x.x + x.w / 2)] : []);
    const axD = axesOf(ds); const axM = axesOf(ps);
    const centredOn = (x, ax) => (!x ? null : x.kind === 'text' ? (x.align === 'center' ? x.x + x.w / 2 : null) : ax.find((a) => Math.abs(x.x + x.w / 2 - a) <= TOL.align) ?? null);
    const centre = (p, x, ax, g, text, fixed = false) => { const cx = centredOn(x, ax); return cx == null ? p : centreSpan(p, cx, g, { text, fixed }); };
    // SCALE TEXT (owner 8 Dec 2026: "the big 01/02/03 ... Scale text at ~120px"; "Scale text on one-line big texts"):
    // ONE line of a few words whose size is far from its style's = Squarespace's own Scale text (it fills its block)
    const scaleText = (x) => { const size = styles.d?.[textStyleOf(x, styles.d, { body })]?.size ?? null; return !x.items && (x.lines ?? 1) <= 1 && String(x.text ?? '').split(/\s+/).length <= 6 && size != null && Math.abs(x.font.size - size) > Math.max(8, size * 0.25); };
    const stackOf = textStacks(ds, ps, byK, geoS, grouped, (x) => scaleText(x) || bigNumber(x)); /* (a big number: its own block, owner method 2) */ const inStack = new Set([...stackOf.values()].flatMap((r) => r.slice(1).map((x) => x.k)));
    const extra = []; // a block that comes with the one just made (a vertical divider's flat phone line)
    // A PHOTO AS BIG AS THE SECTION with words or buttons on it (Stacy Home, 9 Dec 2026: the closing band's photo was an
    // image block under the quote and its buttons, so they overlapped): the SECTION's own background photo with the
    // section overlay (owner: hero = section background + overlay; map section.background-image, section.overlay-opacity)
    const fullPhoto = ds.els.find((x) => x.kind === 'image' && x.w >= ds.w * 0.95 && x.h >= ds.h * 0.85 && ds.els.some((t) => t.kind === 'text' || t.kind === 'button')) ?? null;
    // (its overlay = the design's own, MEASURED: owner, Phase 1 item 5, 10 Dec 2026, "no fixed 40%"; none in the design = 0)
    const background0 = fullPhoto ? { img: `m${si + 1}-bg`, overlay: ds.overlay?.pct ?? 0, ...(fullPhoto.sectionBg && bgFocal(fullPhoto.pos) ? { focal: bgFocal(fullPhoto.pos) } : {}) } : null;
    // A GRADIENT SECTION and its WAVE EDGE (owner 11 Dec 2026, "do the gradients"): the section's own gradient (page CSS on
    // the section, each stop the nearest site colour) and Squarespace's own divider
    const grad = !fullPhoto && ds.gradient ? sectionGradientOf(ds.gradient, pal, `s${si + 1}`) : null;
    if (grad) { notes.push(...grad.notes); if (grad.gradient) mapped.push(`s${si + 1}: the design's gradient -> the section gradient ${grad.gradient.angle}deg ${grad.gradient.stops.join(', ')}`); }
    const background = grad?.gradient ? { ...(background0 ?? {}), gradient: grad.gradient } : background0;
    const divider = ds.divider ? sectionDividerOf(ds.divider) : null;
    if (divider) mapped.push(`s${si + 1}: the design's wave edge -> the native section divider (rounded, ${divider.height}vw${divider.flipY ? ', its middle up' : ''})`);
    if (fullPhoto) { images[background.img] = fullPhoto.url; mapped.push(`s${si + 1} photo ${fullPhoto.w}x${fullPhoto.h} -> the SECTION background + overlay ${background.overlay}% (measured from the design; the theme's overlay colour)`); if (ds.overlay?.color) { const oc = nearestColour(ds.overlay.color, pal); if (oc.dist > TOL.colour) notes.push(`NO NATIVE WAY s${si + 1}: the design's overlay colour ${hex(ds.overlay.color)} (a gradient's average) is not a palette colour (nearest ${oc.name}): a section overlay is one theme colour at ${background.overlay}%`); } }
    for (let e of ds.els) {
      if (grouped(e.k)) continue; // a part of a form / code part: inside its one block
      if (fullPhoto && e.k === fullPhoto.k) continue; // (the section's background photo: no block)
      if (e.list != null && listOf.get(e.list)?.[0] !== e) continue; // a later point: in the first point's block
      if (inStack.has(e.k)) continue; // a later part of stacked texts: in the first part's block
      let pe = byK.get(e.k);
      const pts = e.list != null ? listOf.get(e.list) : null;
      // (points side by side stay a NATIVE LIST too: owner, Phase 1 item 7, 10 Dec 2026, "bullet lists stay native lists";
      // the list stacks its points, the row look is the owner's choice)
      if (pts && pts.every((x) => x.inline)) notes.push(`s${si + 1} "${String(pts[0].text).slice(0, 30)}": ${pts.length} points side by side in the design: a NATIVE LIST (its points stacked; owner Phase 1 item 7)`);
      if (pts) { const pp = pts.map((x) => byK.get(x.k)).filter(Boolean); e = { ...e, ...union(pts), lines: 2, items: pts.map((x) => listItemHtml(x.html)) }; if (pe) pe = { ...pe, ...union(pp.length ? pp : [pe]), lines: 2 }; }
      const stack = stackOf.get(e.k) ?? null;
      if (stack) { const pp = stack.map((x) => byK.get(x.k)).filter(Boolean); e = { ...e, ...union(stack), lines: 2 }; if (pe) pe = { ...pe, ...union(pp), lines: 2 }; }
      n += 1;
      // a text of 2+ lines keeps the WIDTH IT WRAPS IN (its box), a one-line text its words' width (never narrower)
      const wrapBox = (x) => (x.kind === 'text' && x.lines > 1 && x.bw ? { ...x, x: x.bx, w: x.bw } : x);
      const tx = e.kind === 'text'; const d = centre(snapPlace({ ...wrapBox(e), y: e.y + shift.d }, geoS.d, { text: tx }), e, axD, geoS.d, tx); const m = pe ? centre(snapPlace({ ...wrapBox(pe), y: pe.y + shift.m }, geoS.m, { text: tx }), pe, axM, geoS.m, tx) : [2, 10, 1, 2];
      // (dks: every design element the block holds, a list's points too: the fit pass moves them with their block)
      const b = { key: `m${si + 1}-${n}`, at: `s${si + 1} measured#${n}`, d, m, dk: e.k, ...(pts ? { dks: pts.map((x) => x.k) } : {}), ...(pe ? {} : { mvis: false }) };
      // ONE TEXT (or one part of stacked texts): its style, words and colour, as the native text block writes them
      const textOf = (x, { alone = false } = {}) => {
        // A PALE DECORATIVE TEXT (owner method 9 Dec 2026): a big text that barely stands off what is behind it = the site
        // colour nearest in hue + an Opacity (Design) that blends it to the approved colour; never a darker colour
        const behindX = (ds.els.filter((s) => s.kind === 'shape' && s.fill && x.x >= s.x - 2 && x.y >= s.y - 2 && x.x + x.w <= s.x + s.w + 2 && x.y + x.h <= s.y + s.h + 2).sort((p, q) => p.w * p.h - q.w * q.h)[0]?.fill) ?? ds.bg;
        const pale = (x.font?.size ?? 0) >= 40 ? paleTextColour(x.color, behindX, { ...(site.__slots ?? {}), ...pal }) : null;
        if (pale && !alone) notes.push(`s${si + 1} "${String(x.text).slice(0, 30)}": a pale text (${hex(x.color)}) inside a block of several texts: its Opacity would fade the whole block (its own block, or the owner's choice)`);
        // a colour outside the site's 5: the client's decision, a muted text = the theme colour, else the nearest readable
        const colourTo = pale && alone ? { to: pale.name, hex: String(pal[pale.name] ?? site.__slots?.[pale.name] ?? '').toUpperCase(), why: `a pale text: ${pale.name} at ${pale.opacity}% opacity (Design)` } : textColourTo(x.color, { theme, site, rules: colourRuleMap, large: (x.font?.size ?? 0) >= 24, bg: behindX !== ds.bg ? behindX : null });
        for (const w of nativeWays(x, si, styles, site, { body, colourTo })) (w.native ? mapped : notes).push(w.native ? w.line : `NO NATIVE WAY ${w.line}`);
        let style = textStyleOf(x, styles.d, { body });
        const col = colourTo ? { name: colourTo.to === 'theme' ? null : colourTo.to, dist: 0 } : nearestColour(x.color, pal); if (col.dist > TOL.colour) notes.push(`s${si + 1} "${x.text.slice(0, 30)}": colour ${hex(x.color)} is not in the palette (nearest ${col.name})`);
        // A LABEL THAT MUST CHANGE COLOUR (MassHealth draft, 9 Dec 2026: the eyebrow on a dark card took the theme's berry
        // label colour, 1.6:1): Monospace takes no colour of its own (the editor does not show it), so a label whose theme
        // colour does not read on what is behind it is the small paragraph style in typed capitals, in its own colour
        if (style === 'mono' && col.name && labelUnreadable(theme, behindX, site)) { style = 'p3'; notes.push(`s${si + 1} "${String(x.text).slice(0, 30)}": a label on a card where the theme's label colour does not read: Paragraph 3 in capitals, ${col.name} (Monospace takes no colour; its letter spacing is the paragraph's)`); }
        // ITALIC (owner 9 Dec 2026, root causes: the italic "Compassionate..." note lost its italic): italic words = <em>
        // on a paragraph style; on a heading style italic words are the kit's script words, so it goes on the owner list
        const italic = !!x.font?.italic && !SCRIPT_FONT.test(x.font?.family ?? '') && !/<(em|i)\b/i.test(String(x.html ?? ''));
        // ITALIC HEADINGS ARE NATIVE (owner 8 Dec 2026 "Capitals and italics: native"; 14 Dec 2026, a quote line in a heading
        // style drew upright): only a site whose kit has the "heading script words" part (kitEm) turns an italic heading
        // word into the script font; on any other site (kitEm false) the heading's words are simply <em> (the editor's italic)
        if (italic && /^h[1-4]$/.test(style) && kitEm !== false) notes.push(`NO NATIVE WAY s${si + 1} "${String(x.text).slice(0, 30)}": italic on ${style} (italic words in a heading are the kit's script words): a paragraph style, or upright (the owner's choice)`);
        const em = (h) => (italic && (kitEm === false || !/^h[1-4]$/.test(style)) ? `<em>${h}</em>` : h);
        // capitals by CSS on a style without capitals: the words are TYPED in capitals (native; the look is the same)
        const typed = (x.font.caps || x.upper) && !styles.d?.[style]?.caps;
        // BOLD (owner 8 Dec 2026: "bold notes lose bold (700 -> 400)"): a bold text on a style that is not bold = bold words
        const bold = (x.font.weight ?? 400) >= 650 && (styles.d?.[style]?.weight ?? 400) < 600;
        // (words that already hold bold parts, as a list point's title, keep them: never bold inside bold)
        const strong = (h) => (bold && !/<(strong|b)\b/i.test(h) ? `<strong>${h}</strong>` : h);
        const scale = scaleText(x);
        return { style, ...(scale ? { scale: true } : {}), ...(x.items ? { items: (typed ? x.items.map(upperWords) : x.items).map(strong), ...(x.ordered ? { ordered: true } : {}), ...(x.ordered && x.start > 1 ? { start: x.start } : {}) } : { words: em(strong(((h) => (style === 'mono' ? noColourMarks(h) : (site.__slots ? textColourSpans(h, site.__slots, { own: col.name ? Object.entries(site.__slots).find(([, v]) => String(v).toUpperCase() === String(pal[col.name] ?? site.__slots[col.name] ?? '').toUpperCase())?.[0] ?? col.name : null, notes, at: `s${si + 1} ` }) : noColourMarks(h))))(typed ? upperWords(cleanHtml(x.html)) : cleanHtml(x.html)))) }), ...(col.name ? { color: col.name } : {}), ...(pale && alone ? { design: { opacity: pale.opacity } } : {}) };
      };
      if (e.kind !== 'text') for (const x of nativeWays(e, si, styles, site, { body, colourTo: null, ...(e.kind === 'image' ? { photo: photoShapeOf(e, pe) } : {}) })) (x.native ? mapped : notes).push(x.native ? x.line : `NO NATIVE WAY ${x.line}`);
      const align = /center|right/.test(e.align) ? { align: e.align } : {};
      if (e.kind === 'text' && stack) {
        // ONE TEXT BLOCK (look kit T3 / T4; owner 8 Dec 2026, Stacy Services "number + title + small text"): each stacked
        // text is one part with its own style and colour (Scale text is one line alone: a part keeps its style's size)
        const parts = stack.map((x) => { const t = textOf(x); return { style: t.style, words: t.words, ...(t.color ? { color: t.color } : {}) }; });
        Object.assign(b, { type: 'text', style: parts[0].style, parts, dks: stack.map((x) => x.k), ...align });
        mapped.push(`s${si + 1} "${String(stack[0].text ?? '').slice(0, 30)}": ${parts.length} texts stacked close -> ONE text block (${parts.map((p) => p.style).join(' + ')}; look kit T3)`);
      } else if (e.kind === 'text') {
        Object.assign(b, { type: 'text', ...textOf(e, { alone: !pts }), ...align });
        // ROWS FOR THE STYLE'S REAL SIZE (owner 9 Dec 2026, root causes: rows were sized for the design's 28-30px card
        // headings, Squarespace draws them at 24px on the phone, and ~115px stood empty under them): a text set in a style
        // more than 5% off its measured size gets the rows of that size, at 1440 and at 390 (Scale text fills its block)
        if (!pts && !b.scale) for (const [k, el, sty, g, ax, sh] of [['d', e, styles.d, geoS.d, axD, shift.d], ['m', pe, styles.m, geoS.m, axM, shift.m]]) {
          const sz = sty?.[b.style]?.size; const fs = el?.font?.size; if (!el || !sz || !fs || Math.abs(sz / fs - 1) <= 0.05) continue;
          b[k] = centre(snapPlace({ ...wrapBox(el), h: el.h * (sz / fs), y: el.y + sh }, g, { text: true }), el, ax, g, true);
        }
      }
      else if (e.kind === 'button') { Object.assign(b, { type: 'button', text: e.label || e.text.replace(/\b\w/g, (x) => x.toUpperCase()), href: e.href || '#', style: buttonStyleOf(e, buttons, pal), ...(extraButtonLook(e, themes[theme], pal, buttons) ? { look: extraButtonLook(e, themes[theme], pal, buttons) } : {}), ...(centredOn(e, axD) != null ? { align: 'center' } : {}) }); starterFill(b, e, pe, { d: containerWidth(e, ds), m: containerWidth(pe, ps) });
        // NO "#" LINKS (owner, Phase 1 item 2 / 7, 10 Dec 2026; Stacy Contact "Book this time" -> "#book", a broken link):
        // a button without a real address goes on the list (the layout check refuses "#")
        if (!e.href || /^#?$/.test(String(e.href).trim())) notes.push(`NO LINK s${si + 1}: the button "${b.text}" has no address in the design ("${e.href ?? ''}"): give it its page or section (a "#" link is refused)`); }
      else if (e.kind === 'image') {
        // ARCH PHOTOS (owner 8 Dec 2026): uneven corners = the native Shape mask that fits, else the photo's corners by CSS
        images[b.key] = e.url; const shape = photoShapeOf(e, pe);
        // A ROUND PHOTO (owner 9 Dec 2026, root causes): a measured circle / oval = the image block's native Shape mask,
        // never a corner radius (a radius stays a rounded rectangle when the block's shape changes on the phone)
        // A PHOTO TO THE PAGE EDGE (owner, Phase 2 answer Q-P2-MARGINS, 10 Dec 2026: "photos / image blocks may touch the
        // page edge ONLY when the approved design shows it"): the device(s) where the design photo touches the edge
        const bleed = photoBleed(e, ds.w, pe, ps?.w);
        if (bleed.length) b.bleed = bleed;
        // (a CIRCLE photo takes Fit = Squarespace's stretch off: the square picture keeps its proportions, so the circle
        // stays a circle at every width; with Fill the shape follows the block's box and turns oval: Wellness Root & Rise,
        // 11 Dec 2026, the hero photo 227x282 at 1024; 187 saved circle photos on her sites have stretch false)
        if (e.round) { const mk = maskName('ellipse', e.w, e.h); Object.assign(b, { type: 'image', img: b.key, alt: e.alt ?? '', mask: mk, ...(mk === 'circle' ? { fit: 'fit' } : {}) }); }
        else Object.assign(b, { type: 'image', img: b.key, alt: e.alt ?? '', ...(ornamentFit(e) ? { fit: 'fit' } : {}), ...(shape?.radii ? { radius: shape.radii } : shape?.mask ? { mask: shape.mask } : shape?.corners ? { corners: shape.corners } : e.radius ? { radius: Math.round(e.radius) } : {}) });
      }
      else if (e.kind === 'shape' && e.round && !e.circle && Math.abs(e.w - e.h) > 0.15 * Math.max(e.w, e.h)) {
        // AN OVAL / A PILL (owner: "a pill is never code"): a long one (2:1 or more) = the native Shape with a corner radius
        // of half its height; a near-round oval goes on the owner list (the native circle keeps its own proportions)
        if (Math.max(e.w, e.h) >= 2 * Math.min(e.w, e.h)) Object.assign(b, { type: 'shape', fill: e.fill ? nearestColour(e.fill, pal).name : 'none', radius: Math.round(Math.min(e.w, e.h) / 2), ...(e.stroke ? { stroke: { color: nearestColour(e.stroke, pal).name, alpha: 1, w: 1 } } : {}), z: 12 });
        else { notes.push(`NO NATIVE WAY s${si + 1}: an oval shape ${e.w}x${e.h} at ${e.x},${e.y}: the native circle (Stretch OFF) keeps its own proportions; a circle or a rounded rectangle (the owner's choice)`); n -= 1; continue; }
      }
      else if (e.kind === 'icon' && e.edge) { n -= 1; continue; } // (the section's wave edge: its native divider, below)
      else if (e.kind === 'icon') { notes.push(`s${si + 1}: an icon ${e.w}x${e.h} at ${e.x},${e.y}: draw it as a small code block (the measure cannot copy a drawing)`); n -= 1; continue; }
      else if (e.kind === 'line') {
        // A VERTICAL DIVIDER (Stacy chat 9 Dec 2026, E: the step strip's border-right dividers were drawn as short flat
        // lines beside the titles): a native line block is flat, and a turned line next to text is refused (layout-check
        // lineOverTextFaults: "a thin 1-column shape there") -> a thin 1-column shape; its phone counterpart, when flat,
        // is its own native line block (the approved phone has a flat line between the stacked items)
        const v = verticalLine(e, geoS.d, { bg: ds.bg, palette: { ...(site.__slots ?? {}), ...pal }, shiftY: shift.d });
        if (!v) Object.assign(b, { type: 'line' });
        else {
          Object.assign(b, { type: 'shape', fill: v.fill, d: v.place, design: v.design, z: 12 });
          const vm = pe ? verticalLine(pe, geoS.m, { bg: ps?.bg, palette: { ...(site.__slots ?? {}), ...pal }, shiftY: shift.m }) : null;
          if (vm) Object.assign(b, { m: vm.place, mdesign: vm.design });
          else if (pe) { b.mvis = false; extra.push({ key: `${b.key}p`, at: `${b.at} (phone line)`, type: 'line', d: b.d, m: b.m, dvis: false, dk: e.k }); }
        }
      }
      // (a NUMBER CIRCLE, owner method 4: the native circle outline with Stretch OFF, no corner radius)
      // (ANY ROUND SHAPE, a badge / seal too: owner, Phase 1 item 3, 10 Dec 2026; its words are their own text blocks on top)
      else if (e.circle || (e.kind === 'shape' && e.round)) Object.assign(b, { type: 'shape', fill: e.fill ? nearestColour(e.fill, pal).name : 'none', outline: 'circle', stretch: false, ...(e.stroke ? { stroke: { color: nearestColour(e.stroke, pal).name, alpha: 1, w: Math.max(1, Math.round(e.strokeW ?? 1)) } } : {}), z: 12 });
      else Object.assign(b, { type: 'shape', fill: e.fill ? nearestColour(e.fill, pal).name : 'none', ...(e.radius ? { radius: Math.round(e.radius) } : {}), ...(e.stroke ? { stroke: { color: nearestColour(e.stroke, pal).name, alpha: 1, w: 1 } } : {}), z: 12 });
      // (a CARD'S SHADOW = the native drop shadow at the site's "lift" level, tinted like the design's: The Book + In Sync
      // cards got theirs by hand, Home's quote card had none; 14 Dec 2026)
      if (b.type === 'shape' && e.kind === 'shape' && e.shadow && !b.design?.shadow) { const sh = cardShadowOf(e.shadow); if (sh) b.design = { ...(b.design ?? {}), shadow: sh }; }
      measured.set(b, { d: e.y, m: pe?.y ?? null, x: e.x, w: e.w, h: e.h, ...(pe ? { xm: pe.x, wm: pe.w, hm: pe.h } : {}), text: String(e.text ?? e.src ?? '').slice(0, 30) });
      blocks.push(b, ...extra.splice(0));
    }
    for (const { g, pg, what } of groupBlocks) {
      const fit = (p, el, geo) => (what.type === 'code' ? holdPart(p, el, geo) : p); // (a code part: its block holds it)
      n += 1;
      const b = { key: `m${si + 1}-${n}`, at: `s${si + 1} measured#${n}`, d: centre(fit(snapPlace({ ...g, y: g.y + shift.d }, geoS.d), g, geoS.d), g, axD, geoS.d, false, what.type === 'code'), m: pg ? centre(fit(snapPlace({ ...pg, y: pg.y + shift.m }, geoS.m), pg, geoS.m), pg, axM, geoS.m, false, what.type === 'code') : [2, 10, 1, 2], dk: g.k, ...(pg ? {} : { mvis: false }), ...what };
      mapped.push(what.type === 'video' || what.type === 'embed' ? `s${si + 1} a video place -> the native ${what.type === 'video' ? 'Video' : 'Embed'} block, a real player (${what.url})` : what.type === 'scheduling' ? `s${si + 1} a calendar picture${g.part ? ` (code part "${g.part}")` : ''} -> the native SCHEDULING (Acuity) block (owner, Phase 1 item 2; its calendar comes from the client's Acuity account)` : `s${si + 1} ${what.type} "${what.form ?? what.part}" -> ${what.type === 'form' ? `the site's native Form block (site.json forms.${what.form})` : `code part ${what.part}`}`);
      measured.set(b, { d: g.y, m: pg?.y ?? null, x: g.x, h: g.h, ...(pg ? { hm: pg.h } : {}), text: what.form ?? what.part }); blocks.push(b);
      if (what.type === 'scheduling') for (const [k, geo] of [['d', geoS.d], ['m', geoS.m]]) for (const x of schedulingRows(b, blocks, k, geo)) notes.push(`s${si + 1} ${x}`);
    }
    // NO DOUBLE DRAWING (owner 9 Dec 2026, root causes: the seal's code part sat on a native card on the same cells): a
    // shape on 80% or more of a code part's cells, not much bigger than it, is the code part's own look: dropped
    const cellsOf = (p) => Math.max(0, p[1] - p[0]) * Math.max(0, p[3] - p[2]);
    const shared = (p, q) => Math.max(0, Math.min(p[1], q[1]) - Math.max(p[0], q[0])) * Math.max(0, Math.min(p[3], q[3]) - Math.max(p[2], q[2]));
    for (const c of blocks.filter((x) => x.type === 'code')) for (const sh of blocks.filter((x) => x.type === 'shape' && shared(x.d, c.d) >= 0.8 * cellsOf(c.d) && cellsOf(x.d) <= 2.5 * cellsOf(c.d))) {
      blocks.splice(blocks.indexOf(sh), 1);
      notes.push(`s${si + 1}: a shape under code part "${c.part}" on the same cells: left out (the code part draws its own look; never two drawings of one thing)`);
    }
    // LAYER ORDER (owner, Phase 1 item 6, 10 Dec 2026: "the builder sets which block is on top: a photo never over a seal
    // / text"; Stacy Home: the photo covered the seal, both on the builder's default layer): a photo is layer 20 (under
    // words, buttons, code and forms at 30); a shape on a photo (half its cells or more on the photo, and smaller) is 25
    for (const x of layerOrder(blocks)) mapped.push(`s${si + 1} ${x}`);
    for (const x of insideMargins(blocks)) mapped.push(`s${si + 1} ${x}`);
    // a centred row of buttons: neighbouring blocks, the pair centred (left one right-aligned, right one left-aligned;
    // a row that stacks on the phone: each centred)
    for (const x of numberOnCircle(blocks, ds.els)) mapped.push(`s${si + 1} ${x}`);
    for (const [which, g] of [['d', geoS.d], ['m', geoS.m]]) for (const x of buttonsHold(blocks, which, measured, g)) mapped.push(`s${si + 1} ${x}`);
    const rowsD = centreButtonGroups(blocks, ds.els, 'd', geoS.d, axD); const rowsM = ps ? centreButtonGroups(blocks, ps.els, 'm', geoS.m, axM) : [];
    for (const g of rowsD) {
      // the alignment is one setting for both widths: right + left brings the pair together at 1440; it shows no harm on
      // the phone when each phone button is hidden, Fill (the button is its block's width) or its block is about its own
      // width (Stacy Services C, 9 Dec 2026: the phone stacked the pair full width, so both were centred in wide blocks
      // and stood far apart at 1440)
      const both = !ps || rowsM.some((h) => h.length === g.length && h.every((x, i) => x === g[i])) || g.every((x) => phoneAlignHarmless(x, measured.get(x), geoS.m));
      g.forEach((x, i) => { x.align = !both ? 'center' : i === 0 ? 'right' : i === g.length - 1 ? 'left' : 'center'; });
      mapped.push(`s${si + 1}: ${g.length} buttons in one centred row -> neighbouring blocks, the row centred (${g.map((x) => x.align).join(' + ')})`);
    }
    for (const which of ['d', 'm']) for (const x of resolveOverlaps(blocks, which, measured, geoS)) notes.push(`NO NATIVE WAY s${si + 1} ${x} at ${which === 'd' ? 1440 : 390} (the design's texts are closer than one grid row)`);
    for (const which of ['d', 'm']) for (const x of keepApart(blocks, which, measured)) mapped.push(`s${si + 1} ${x} at ${which === 'd' ? 1440 : 390}`);
    // the owner's method for inner space in a card (Scale ~90%)
    for (const [which, sec] of [['d', ds], ['m', ps]]) if (sec) for (const x of cardInnerSpace(blocks, sec.els, which, sec.w, { geo: geoS[which] })) mapped.push(`s${si + 1} ${x}`);
    for (const [which, sec] of [['d', ds], ['m', ps]]) if (sec) for (const x of linesOffText(blocks, sec.els, which)) mapped.push(`s${si + 1} ${x}`);
    // rows: down to the last element, plus the design's own room under it beyond the site's bottom padding
    const rows = (bs, k, g, sec) => { const last = Math.max(1, ...bs.filter((b) => k !== 'm' || b.mvis !== false).map((b) => b[k][3] - 1));
      const els = sec?.els ?? []; const under = els.length ? sec.h - Math.max(...els.map((e) => e.y + e.h)) : 0;
      return last + Math.max(0, Math.round((under - g.top) / g.pitch)); };
    return { theme, ...(ds.id ? { anchor: ds.id } : {}), rows: { d: rows(blocks, 'd', geoS.d, ds), m: rows(blocks, 'm', geoS.m, ps) }, blocks, ...(background ? { background } : {}), ...(divider ? { divider } : {}), ...(shift.d || shift.m ? { shift } : {}) };
  });
  return { sections, images, notes, mapped };
}

/** A BUTTON NEVER WRAPS (owner 8 Dec 2026: "buttons must never break onto 2 lines: widen them, count it as a basic
 * fault"; pure). sec = one starter section (blocks), ds / gs = that section measured in the design / on the drawing at
 * ANY width of the layout (which = 'd' for 1440 and 1024, 'm' for 390 and 360), N = the grid's columns. A drawn button on
 * 2+ lines gets one more column (a centred one on both sides; else to the right, at the edge to the left), never onto
 * the cells of another block, and a button in a card stays inside its card. Buttons are found by their words. -> moves */
// THE BUTTON KEEPS ITS SIDE (owner 9 Dec 2026, root causes: the hero's left-aligned button was widened one column to
// the LEFT into the page's edge column, so it stood at x 0 where the approved place is 140): a left-aligned button
// widens only to the right, a right-aligned one only to the left, a centred one on both sides; never into the edge
// columns (1 and the last) unless the design put it there; no room = a note (a shorter text or a smaller button
// style), never a move. notes (optional) collects the notes.
export function widenButtons(sec, ds, gs, which, N = 12, notes = null) {
  let moves = 0;
  const live = (o) => which !== 'm' || o.mvis !== false;
  for (const g of gs?.els ?? []) {
    if (g.kind !== 'button' || (g.lines ?? 1) <= 1) continue;
    const a = (ds?.els ?? []).find((x) => x.kind === 'button' && x.text === g.text); const b = a && sec.blocks.find((x) => x.dk === a.k); if (!b || !live(b)) continue;
    const p0 = b[which];
    const free = (q) => !sec.blocks.some((o) => o !== b && live(o) && o.type !== 'shape' && o.type !== 'line' && o[which][0] < q[1] && q[0] < o[which][1] && o[which][2] < q[3] && q[2] < o[which][3]);
    // (its cards: the shapes it sits in, in the design)
    const inDesign = new Set((ds?.els ?? []).filter((s) => s.kind === 'shape' && a.x >= s.x - 2 && a.y >= s.y - 2 && a.x + a.w <= s.x + s.w + 2 && a.y + a.h <= s.y + s.h + 2).map((s) => s.k));
    const cards = sec.blocks.filter((o) => o.type === 'shape' && live(o) && (inDesign.has(o.dk) || (o[which][0] <= p0[0] && p0[1] <= o[which][1] && o[which][2] <= p0[2] && p0[3] <= o[which][3])));
    const inCards = (q) => cards.every((o) => o[which][0] <= q[0] && q[1] <= o[which][1]);
    // (up to 3 columns a pass: the block's width never changes the button, which keeps the size of its words)
    const lo = 2; const hi = N - 1; // (never into the edge columns: owner, Phase 2 item 8, 10 Dec 2026)
    for (let i = 0; i < 3; i++) {
      const p = b[which];
      // (a Fill button is its block's width: it widens on both sides, so it stays where its middle is; Stacy H)
      const both = b.align === 'center' || b[which === 'm' ? 'mfill' : 'fill'];
      const tries = both ? [[p[0] - 1, p[1] + 1], [p[0], p[1] + 1], [p[0] - 1, p[1]]] : b.align === 'right' ? [[p[0] - 1, p[1]]] : [[p[0], p[1] + 1]];
      const to = tries.map(([c1, c2]) => [c1, c2, p[2], p[3]]).find((q) => q[0] >= lo && q[1] <= hi && free(q) && inCards(q));
      if (!to) break;
      b[which] = to;
    }
    if (b[which] !== p0) moves += 1;
    else notes?.push(`button "${String(g.label ?? g.text).slice(0, 40)}" at ${which === 'm' ? 'the phone' : 'desktop'}: on ${g.lines} lines and no room to widen on its side: a shorter button text or a smaller button style (native)`);
  }
  return moves;
}

/**
 * A MOVE ONTO A BLOCK THAT WAS APART (pure; Stacy chat 9 Dec 2026, F: at 390 the photos still ran ~24px over the card
 * tops: keepApart had pushed the card down, then the fit pass pulled each block back to its own design height, and only
 * texts were guarded). True when block b's new place np overlaps (columns and rows) a live block it did NOT overlap
 * before, and whose design element is apart from b's (2px or more). els = the design's elements at this width.
 */
export function movesOnto(b, np, blocks, which, els) {
  const cut = (p, q) => p && q && p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3];
  const elOf = (x) => (els ?? []).find((e) => e.k === x.dk); const eb = elOf(b); if (!eb) return false;
  const apart = (p, q) => !(Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 2 && Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 2);
  return (blocks ?? []).some((o) => { if (o === b || (which === 'm' ? o.mvis === false : o.dvis === false)) return false;
    const eo = elOf(o); return eo && cut(o[which], np) && !cut(o[which], b[which]) && apart(eb, eo); });
}
/**
 * A LINE NEVER SHARES ROWS WITH A TEXT (Stacy Services E, 9 Dec 2026: at 390 each strip divider and the next title
 * "02" / "04" snapped into the same row, so the line ran through the title). Pure. A live horizontal line block whose
 * rows cut a text's or button's rows in shared columns, while the design has it above (or below) that text, goes to the
 * row just above (below) it; when that row is taken by another text in its columns, the text and every block that
 * starts on or under its row move down one row first. els = the design's elements at this width. -> notes
 */
export function linesOffText(blocks, els, which) {
  const live = (b) => (which === 'm' ? b.mvis !== false : b.dvis !== false);
  const cols = (p, q) => p[0] < q[1] && q[0] < p[1]; const cut = (p, q) => cols(p, q) && p[2] < q[3] && q[2] < p[3];
  const elsOf = (b) => (els ?? []).filter((e) => e.k === b.dk || b.dks?.includes(e.k)); const out = [];
  for (const L of blocks.filter((b) => live(b) && b.type === 'line')) {
    const eL = elsOf(L)[0]; if (!eL || eL.h > eL.w) continue; // (horizontal lines only)
    for (let guard = 0; guard < 6; guard++) {
      const T = blocks.find((o) => o !== L && live(o) && WORDS(o) && cut(o[which], L[which])); if (!T) break;
      const eT = elsOf(T); if (!eT.length) break;
      const top = Math.min(...eT.map((e) => e.y)); const bottom = Math.max(...eT.map((e) => e.y + e.h)); const mid = eL.y + eL.h / 2;
      const above = mid <= top + 2; if (!above && mid < bottom - 2) break; // (the design's line crosses the text: left as it is)
      const p = L[which]; const q = T[which]; let r = above ? q[2] - 1 : q[3];
      const taken = (row) => row < 1 || blocks.some((o) => o !== L && o !== T && live(o) && WORDS(o) && cols(o[which], p) && o[which][2] <= row && o[which][3] > row);
      if (taken(r)) { const from = above ? q[2] : r; for (const o of blocks) if (o !== L && live(o) && o[which][2] >= from) o[which] = [o[which][0], o[which][1], o[which][2] + 1, o[which][3] + 1]; r = above ? q[2] : r; }
      L[which] = [p[0], p[1], r, r + 1];
      out.push(`a line ${above ? 'above' : 'below'} "${String(eT[0].text ?? '').slice(0, 30)}": its own row ${r} at ${which === 'm' ? 390 : 1440} (never through the words)`);
    }
  }
  return out;
}
/**
 * TEXTS SHORTER THAN IN THE DESIGN (Stacy Services D, 9 Dec 2026; pure). pairs = [design element, drawn element] of a
 * section, geo = the width's grid, sec = the starter section (its blocks change: a shorter text's block takes the rows
 * of its real height), cardOf = Map(design element -> its card's design element). A text 1 row or more shorter than in
 * the design "loses" those whole rows. -> { above(a): the px lost by shorter texts above element a in its columns (in
 * its own card, for a part of a card), end: the px lost at the section's bottom, any }
 */
const GROWN = new WeakMap(); // block -> { d, m }: the rows the fit passes gave it for its drawn words (one run)
export function shorterTexts(pairs, geo, sec, which, cardOf = new Map()) {
  const pushed = new Set(); // (blocks moved by cells in this pass: their measured place is from before the move)
  const lostOf = new Map(); const live = (o) => (which === 'm' ? o.mvis !== false : o.dvis !== false);
  for (const [a, g] of pairs) {
    if (a.kind !== 'text' || a.inPart || a.numberIn || !g || a.h - g.h < geo.pitch) continue;
    lostOf.set(a, Math.floor((a.h - g.h) / geo.pitch) * geo.pitch);
    const b = sec.blocks.find((x) => x.dk === a.k && live(x)); if (!b || b.dks?.length > 1) continue;
    const want = Math.max(1, Math.ceil((g.h + (geo.rowGap ?? 0)) / geo.pitch)); const p = b[which];
    if (p[3] - p[2] > want) b[which] = [p[0], p[1], p[2], p[2] + want];
  }
  // A TEXT TALLER THAN ITS ROWS (MassHealth draft, 9 Dec 2026: the hero's text stack needed 440px in 384px of rows, a
  // card text 167px in 133px: the rows came from the design's sizes, the site's styles draw them taller): its block takes
  // the rows its drawn words need, and what follows it in its columns moves down by them (a negative "lost")
  for (const b of sec.blocks.filter((x) => x.type === 'text' && live(x))) {
    const mine = pairs.filter(([a]) => a.kind === 'text' && !a.inPart && !a.numberIn && (a.k === b.dk || b.dks?.includes(a.k))); if (!mine.length) continue;
    const span = (k) => Math.max(...mine.map((m) => m[k].y + m[k].h)) - Math.min(...mine.map((m) => m[k].y)); // (0 = design, 1 = drawn)
    const p = b[which]; const has = (p[3] - p[2]) * geo.pitch - (geo.rowGap ?? 0); const drawn = span(1);
    if (drawn > has + 8) {
      const more = Math.ceil((drawn - has) / geo.pitch); b[which] = [p[0], p[1], p[2], p[3] + more]; GROWN.set(b, { ...(GROWN.get(b) ?? {}), [which]: (GROWN.get(b)?.[which] ?? 0) + more });
      // (by cells too: the grid page grows a row around tall words, so the next text is DRAWN lower already while its
      // cells still start inside the grown rows; MassHealth s6 at 390, 9 Dec 2026)
      for (const o of sec.blocks) if (o !== b && live(o) && o[which][0] < p[1] && p[0] < o[which][1] && o[which][2] >= p[3] && o[which][2] < p[3] + more) {
        const d = p[3] + more - o[which][2];
        for (const x of sec.blocks) if (x !== b && live(x) && x[which][2] >= o[which][2] && x !== o) { x[which] = [x[which][0], x[which][1], x[which][2] + d, x[which][3] + d]; pushed.add(x); }
        o[which] = [o[which][0], o[which][1], o[which][2] + d, o[which][3] + d]; pushed.add(o);
      }
    }
    // (the rows it gained over the design's own height push what follows; worked out from the heights every pass, so
    // the next pass keeps them)
    // (the extra height over the design's, to the nearest row: the cell push above keeps the cells apart; MassHealth s4
    // at 1440: 37px more pushed 2 rows, 72px, and left too much room)
    const gain = drawn - span(0); const rows = gain > 8 ? Math.max(1, Math.round(gain / geo.pitch)) : 0;
    if (!rows || mine.some(([a]) => lostOf.has(a))) continue;
    const last = mine.map(([a]) => a).sort((x, y) => (x.y + x.h) - (y.y + y.h)).pop(); lostOf.set(last, -rows * geo.pitch);
  }
  const xs = (p, q) => Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 2;
  const above = (a) => { let s = 0; const A = cardOf.get(a);
    for (const [t, L] of lostOf) if (t !== a && t.y + t.h / 2 <= a.y && xs(t, a) && (!A || cardOf.get(t) === A)) s += L; return s; };
  const inside = (A) => [...lostOf].filter(([t]) => cardOf.get(t) === A).reduce((s, [, L]) => s + L, 0);
  const bottom = Math.max(...pairs.map(([a]) => a.y + a.h));
  const lows = pairs.map(([a]) => a).filter((a) => a.y + a.h >= bottom - 2);
  const end = lostOf.size && lows.length ? Math.min(...lows.map((a) => above(a) + (lostOf.get(a) ?? 0) + (a.kind === 'shape' ? inside(a) : 0))) : 0;
  return { above, end, any: lostOf.size > 0, pushed };
}
/** THE FIT PASS (pure): the drawn grid page measured against the design; a block more than tol.gap off (rows that grew
 * around tall words push what follows) moves by whole rows. which = 'd' (1440) | 'm' (390). Returns the moves made. */
export function refineRows(sections, design, drawn, geo, which, tol = TOL) {
  let moves = 0;
  sections.forEach((sec, si) => {
    const ds = design.sections[si]; const gs = drawn.sections[si]; if (!ds || !gs) return;
    const pairs = pairSection(ds.els, gs.els).filter(([, g]) => g); if (!pairs.length) return;
    // item 14 (owner 8 Dec 2026: section padding and gaps as approved): places are measured from the SECTION's top, so
    // the design's own top padding is kept (empty rows above the first block)
    // A PART IN A CARD keeps its place IN THE CARD (8 Dec 2026, Stacy MassHealth: parts pulled back to their place from
    // the section top undid the card's growth each round): measured from its card's top, and it moves with the card
    const gOf0 = new Map(pairs); const cardOf = new Map(); const cardRows = new Map(); const movedRows = new Map();
    for (const A of ds.els.filter((e) => e.kind === 'shape' && e.w < ds.w * 0.95 && gOf0.get(e))) for (const e of ds.els) if ((e.kind === 'text' || e.kind === 'button') && !e.inPart && e.x >= A.x - 2 && e.y >= A.y - 2 && e.x + e.w <= A.x + A.w + 2 && e.y + e.h <= A.y + A.h + 2 && (!cardOf.has(e) || cardOf.get(e).h > A.h)) cardOf.set(e, A);
    const order = [...pairs].sort((p, q) => Number(cardOf.has(p[0])) - Number(cardOf.has(q[0])));
    // A TEXT SHORTER THAN IN THE DESIGN (Stacy Services D, 9 Dec 2026: the card headings are 30px in the design and the
    // site's style draws them at 24px, one line instead of two, so ~50px at 1440 and ~100px at 390 stood empty under
    // them): the text's rows follow its real height, and what follows it in its columns (in its card, for a part of a
    // card) moves up by the whole rows it lost; the section loses them too
    const lost = shorterTexts(pairs, geo, sec, which, cardOf);
    const pushed = lost.pushed ?? new Set();
    for (const [a, g] of order) {
      if (a.numberIn) continue; // (a number follows its circle: numberOnCircle)
      const b = sec.blocks.find((x) => x.dk === a.k && (which === 'm' ? x.mvis !== false : x.dvis !== false)) ?? sec.blocks.find((x) => x.dk === a.k); if (!b || (which === 'm' && b.mvis === false) || pushed.has(b)) continue;
      const A = cardOf.get(a); const sb = A && sec.blocks.find((x) => x.dk === A.k && x.type === 'shape' && (which !== 'm' || x.mvis !== false));
      const dy = (A && sb ? (g.y - gOf0.get(A).y) - (a.y - A.y) : g.y - (a.y + (sec.shift?.[which] ?? 0))) + lost.above(a); // a section moved down as a whole keeps its shift
      const rows = (Math.abs(dy) <= tol.gap ? 0 : Math.round(dy / geo.pitch)) - (sb ? cardRows.get(sb) ?? 0 : 0); if (!rows) continue;
      // (as far as it can: a move that would land on another text, or on a block it was apart from, tries one row less;
      // Stacy Services D, 9 Dec 2026: the list under a shorter card heading was 2 rows low, 2 rows up met the heading,
      // and the whole move was dropped)
      const p = b[which]; const step = Math.sign(rows); let np = null;
      for (let k = rows; k !== 0; k -= step) {
        const r1 = Math.max(1, p[2] - k); if (r1 === p[2]) break; const q = [p[0], p[1], r1, r1 + (p[3] - p[2])];
        if ((WORDS(b) || PICTURE(b)) && sec.blocks.some((o) => o !== b && WORDS(o) && (which !== 'm' || o.mvis !== false) && sameCells(o[which], q))) continue; // never onto another text (a picture neither)
        if (movesOnto(b, q, sec.blocks, which, ds.els)) continue; // never onto a block it was apart from in the design (a card too)
        np = q; break;
      }
      if (!np) continue;
      if (b.type === 'shape') cardRows.set(b, np[2] - p[2]);
      movedRows.set(b, np[2] - p[2]); b[which] = np; moves += 1;
    }
    moves += widenButtons(sec, ds, gs, which, geo.lines?.length ?? 12);
    // CARDS HOLD THEIR PARTS (8 Dec 2026, Stacy Services at 390: the lists wrapped to more lines than in the design, so
    // the words ran out of their cards): a card grows to its parts' drawn end + its own room under them, and what was
    // below the card in the design starts under it
    // (places as THIS round left them: the drawn place + the whole rows each block just moved; the stale drawn place of a
    // part that just moved back made its card grow again every round)
    const blockOf = (e) => sec.blocks.find((x) => x.dk === e.k || x.dks?.includes(e.k)); const now = (e, g) => g.y + (movedRows.get(blockOf(e)) ?? 0) * geo.pitch;
    const gOf = new Map(pairs); const inCard = (e, A) => e.x >= A.x - 2 && e.y >= A.y - 2 && e.x + e.w <= A.x + A.w + 2 && e.y + e.h <= A.y + A.h + 2;
    const live = (x) => which !== 'm' || x.mvis !== false; const colsOf = (p, q) => p[0] < q[1] && q[0] < p[1];
    for (const sh of sec.blocks.filter((x) => x.type === 'shape' && live(x))) {
      const A = ds.els.find((e) => e.k === sh.dk); const G = A && gOf.get(A); if (!G || A.w >= ds.w * 0.95) continue;
      const held = ds.els.filter((e) => (e.kind === 'text' || e.kind === 'button') && !e.inPart && inCard(e, A)); // (a code part's words move with their part) if (!held.length) continue;
      const pad = A.y + A.h - Math.max(...held.map((e) => e.y + e.h));
      const ends = held.filter((e) => gOf.get(e)).map((e) => now(e, gOf.get(e)) + gOf.get(e).h); if (!ends.length) continue;
      const Gy = now(A, G); const need = Math.max(...ends) + pad - (Gy + G.h);
      if (need > tol.gap) { const p = sh[which]; sh[which] = [p[0], p[1], p[2], p[3] + Math.ceil(need / geo.pitch)]; moves += 1; }
      else if (lost.any && need < -(geo.pitch + tol.gap)) { // (its parts moved up: shorter texts; never above a part's rows)
        const p = sh[which]; const parts = sec.blocks.filter((o) => o !== sh && live(o) && held.some((e) => o.dk === e.k || o.dks?.includes(e.k)));
        const end = Math.max(p[2] + 1, p[3] - Math.floor((-need - tol.gap) / geo.pitch), ...parts.map((o) => o[which][3]));
        if (end < p[3]) { sh[which] = [p[0], p[1], p[2], end]; moves += 1; }
      }
      // the TOP edge too (8 Dec 2026, Stacy MassHealth at 390: the big "01" on the card's first row stood 3px over the
      // card's top): a part over the top starts the card earlier by whole rows, when those rows are free in its columns
      const tops = held.filter((e) => gOf.get(e)).map((e) => now(e, gOf.get(e))); const topPad = Math.min(...held.map((e) => e.y)) - A.y;
      if (tops.length && topPad > 2 && Math.min(...tops) < Gy - 1) {
        const k = Math.ceil((Gy - Math.min(...tops) + Math.min(topPad, geo.pitch / 2)) / geo.pitch); const p = sh[which]; const r1 = p[2] - k;
        const mine = new Set(held.map((e) => e.k));
        const free = r1 >= 1 && !sec.blocks.some((o) => o !== sh && live(o) && !mine.has(o.dk) && colsOf(o[which], p) && o[which][2] < p[2] && o[which][3] > r1);
        if (free) { sh[which] = [p[0], p[1], r1, p[3]]; moves += 1; }
        else { // no room above (another card): its parts move down k rows inside it and the card grows at the bottom
          for (const o of sec.blocks) if (o !== sh && live(o) && mine.has(o.dk)) { const q = o[which]; o[which] = [q[0], q[1], q[2] + k, q[3] + k]; movedRows.set(o, (movedRows.get(o) ?? 0) + k); }
          sh[which] = [p[0], p[1], p[2], p[3] + k]; moves += 1;
        }
      }
      const under = sec.blocks.filter((o) => o !== sh && live(o) && colsOf(o[which], sh[which]) && (() => { const e = ds.els.find((x) => x.k === o.dk); return e && e.y >= A.y + A.h - 2; })());
      const first = Math.min(...under.map((o) => o[which][2]));
      if (under.length && first < sh[which][3]) { const d = sh[which][3] - first; for (const o of under) { const q = o[which]; o[which] = [q[0], q[1], q[2] + d, q[3] + d]; movedRows.set(o, (movedRows.get(o) ?? 0) + d); } moves += 1; }
    }
    moves += linesOffText(sec.blocks, ds.els, which).length; // (a move above may have put a text on a line's rows)
    numberOnCircle(sec.blocks, ds.els); // (a number stays on its circle when the circle moved)
    const last = Math.max(1, ...sec.blocks.filter((x) => which !== 'm' || x.mvis !== false).map((x) => x[which][3] - 1));
    // the SECTION HEIGHT as approved: whole rows more or fewer (never above its last block)
    const dh = Math.round((ds.h - gs.h) / geo.pitch) - Math.round(lost.end / geo.pitch); const want = Math.max(last, sec.rows[which] + dh);
    if (want !== sec.rows[which] && Math.abs(ds.h - gs.h) > tol.gap) { sec.rows[which] = want; moves += 1; } else sec.rows[which] = Math.max(sec.rows[which], last);
  });
  return moves;
}

/** NATIVE LIMITS (owner 8 Dec 2026, the Stacy compare; pure): items that Squarespace itself decides are not faults; they
 * are logged as "NATIVE LIMIT ...". (1) a TEXT SIZE at a phone width when the same text's size at 1440 matches (the phone
 * size comes from Squarespace's own formula for the style); (2) a FONT weight off by less than 200 with the same family
 * and slant (one font weight per text style; bold, 200+ heavier, is native and stays a fault). desk = 1440 was compared.
 * -> { faults, limits } */
export function splitNativeLimits(items) {
  // THE PHONE TEXT (owner, Phase 2 item 9, 10 Dec 2026: "Squarespace can't size text separately on the phone. Widen the
  // block as far as the grid allows and let the text wrap: NOT a fault. Never shrink / Scale text to match the design on
  // the phone"; before: only when the same text matched at 1440): a phone width's TEXT SIZE, LINE HEIGHT and LINE BREAKS
  // are Squarespace's own phone formula; the desktop widths judge the size, BASIC PHONE TEXT NARROW the block's width
  const PHONE = /^(?:STRICT )?(\d+)px s\d+ (TEXT SIZE|LINE HEIGHT|LINE BREAKS) /;
  const faults = []; const limits = [];
  for (const x of items) {
    const ph = PHONE.exec(x);
    if (ph && +ph[1] < 768) { limits.push(`NATIVE LIMIT ${x} (the phone text is Squarespace's own formula for the style: the block as wide as the grid allows, the words wrap)`); continue; }
    const fw = / FONT .+: design (\d+)( italic)?, \S+ (\d+)( italic)?$/.exec(x);
    if (fw && !!fw[2] === !!fw[4] && Math.abs(+fw[1] - +fw[3]) < 200) { limits.push(`NATIVE LIMIT ${x} (one font weight per text style)`); continue; }
    // (3) a BIG NUMBER ("01") in another font than the design's: owner method 2 puts it in the site's style with the
    // approved look (Stacy: Heading 4); its size and colour are still checked
    if (/ FONT text "\d{1,3}\.?":/.test(x)) { limits.push(`NATIVE LIMIT ${x} (owner method 2: a big number in the site's own number style)`); continue; }
    // (4) the inside of a native Form block (the site-wide form style; Stacy Contact, 9 Dec 2026)
    if (/^(?:STRICT )?\d+px s\d+ FORM INSIDE:/.test(x)) { limits.push(`NATIVE LIMIT ${x}`); continue; }
    // (5) a LINE block's colour: the section theme's line colour (owner rule: "line colour by theme, not CSS"; map
    // line.colour; Stacy Home, 9 Dec 2026)
    if (/^(?:STRICT )?\d+px s\d+ COLOUR line \d+x\d+/.test(x)) { limits.push(`NATIVE LIMIT ${x} (owner rule: a line block takes its section theme's line colour, not CSS)`); continue; }
    faults.push(x);
  }
  return { faults, limits };
}

/** Renders a file at each width and measures it (fn = measureElements by default). tab = a Playwright page. */
export async function measureFile(tab, file, { widths = WIDTHS, fn = measureElements } = {}) {
  const out = {};
  for (const w of widths) {
    await tab.setViewportSize({ width: w, height: w < 768 ? 844 : 900 }); // a phone = 390 x 844 (Squarespace's phone sizes use the screen height)
    // STYLES LOADED (owner 8 Dec 2026): a page without its styles is loaded once more, then the run stops
    for (let i = 0; ; i++) {
      await tab.goto(pathToFileURL(path.resolve(file)).href, { waitUntil: 'load', timeout: 120000 });
      await tab.evaluate(() => document.fonts.ready);
      await tab.waitForTimeout(300);
      const why = await tab.evaluate(stylesProblem);
      if (!why) break;
      if (i >= 1) throw new Error(stylesError(path.basename(file), w, why));
    }
    await tab.evaluate(bgSizesLoad);
    out[w] = await tab.evaluate(fn);
  }
  return out;
}

/** IN THE PAGE, before measureElements (async): the natural size of every section's CSS background picture ->
 *  window.__bgSizes { url: [w, h] } (measureElements is not async; it reads them to know a band from a cover). */
export async function bgSizesLoad() {
  const urls = [...new Set([...document.querySelectorAll('section, header, footer, [data-section]')].map((s) => /url\(["']?([^"')]+)/.exec(getComputedStyle(s).backgroundImage)?.[1]).filter(Boolean))];
  window.__bgSizes = window.__bgSizes ?? {};
  await Promise.all(urls.map((u) => new Promise((ok) => { const i = new Image(); i.onload = () => { window.__bgSizes[u] = [i.naturalWidth, i.naturalHeight]; ok(); }; i.onerror = () => ok(); i.src = u; })));
  return Object.keys(window.__bgSizes).length;
}

/**
 * STYLES LOADED GUARD (owner 8 Dec 2026: "if a measure or compare run finds the site's styles not loaded (fonts fall back
 * to Times / 16px, buttons missing), the run STOPS with an error and reports nothing as a result"; the Stacy chat's
 * broken 489-fault run). Runs IN the page: null, or why its styles are missing (a style sheet that did not load, a used
 * web font that did not load, every text in the browser's default font on a Squarespace page).
 */
export function stylesProblem() {
  const why = [];
  for (const l of document.querySelectorAll('link[rel~="stylesheet"]')) if (/squarespace|sqspcdn|fonts\.googleapis|typekit/i.test(l.href) && (!l.sheet || performance.getEntriesByName(l.href)[0]?.responseStatus >= 400)) why.push(`a style sheet did not load (${String(l.href).split('?')[0].slice(-70)})`);
  const famOf = (f) => String(f ?? '').split(',')[0].replace(/["']/g, '').trim().toLowerCase();
  const faces = [...(document.fonts ?? [])];
  const used = new Set();
  for (const e of document.querySelectorAll('h1,h2,h3,h4,p,li,a')) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && e.textContent.trim()) used.add(famOf(getComputedStyle(e).fontFamily)); }
  for (const f of used) { const mine = faces.filter((x) => famOf(x.family) === f); if (mine.length && !mine.some((x) => x.status === 'loaded')) why.push(`the font "${f}" did not load`); }
  if (used.size && [...used].every((f) => /^(times new roman|times|serif)$/.test(f)) && document.querySelector('.sqs-html-content, [data-section-id], .sqs-block')) why.push('every text is in the default font of the browser (Times): the site styles are missing');
  return why.length ? why.join('; ') : null;
}
export const stylesError = (what, w, why) => `STYLES NOT LOADED: ${what} at ${w}px: ${why}. The run stopped and reports nothing (owner 8 Dec 2026): load the page again, check the shared browser and the network`;

/** The approved design file vs a grid drawing file at 1440 and 390: the items (each a fault). */
/**
 * DECIDED COLOURS (Stacy MassHealth round 3, 9 Dec 2026: 27 COLOUR faults were colours her own decisions and the
 * owner's rule "text colours from the site's 5" produce; priority: the client's wishes before the checks). Pure.
 * -> ok(designHex, gridHex): true when the grid colour is what the decision gives (a named colour; "theme" = any theme
 * text colour; "nearest" = a site colour), or the design colour is not one of the 5 and the grid shows a site colour of
 * the same lightness band (a dark / mid one: a theme text colour too). Readability stays the CONTRAST check's job.
 */
export function decidedColours(site, decisions = []) {
  const pal = site?.colours?.palette ?? {}; const slots = site?.__slots ?? {}; const rules = colourRules(decisions, pal, slots);
  const H = (n) => String(pal[n] ?? slots[n] ?? '').toUpperCase();
  const themeText = new Set(Object.values(site?.colours?.themes ?? {}).flatMap((t) => [t.heading, t.body, t.label].map(H)).filter(Boolean));
  const slotHex = new Set(Object.values(slots).map((x) => String(x).toUpperCase()));
  // A BUTTON FRAME (owner 9 Dec 2026: "her site's own button style = nearest site colour, accepted"): the site colour
  // nearest the design's frame colour (by plain colour or by lightness) is the button style's own
  const frame = (dHex, gHex) => { const d = rgbOfHex(dHex); const G = String(gHex).toUpperCase(); if (!d || !slotHex.has(G)) return false;
    const pick = (o) => String(slots[nearestColour(d, slots, o).name] ?? '').toUpperCase(); return pick({ byLightness: false }) === G || pick({}) === G; };
  return Object.assign((dHex, gHex) => {
    const d = rgbOfHex(dHex); const G = String(gHex).toUpperCase(); if (!d || !rgbOfHex(G)) return false;
    const own = nearestColour(d, pal); const t = (own.dist <= 12 ? rules.get(own.name) : null) ?? rules.get(String(dHex).toUpperCase());
    if (t === 'theme' && themeText.has(G)) return true; if (t === 'nearest' && slotHex.has(G)) return true; if (t && H(t) === G) return true;
    if (nearestColour(d, slots).dist <= 6 || !slotHex.has(G)) return false; // (one of the 5 itself must match)
    return lightBand(d) === lightBand(rgbOfHex(G)) || (lightBand(d) !== 'light' && themeText.has(G));
  }, { frame });
}
/** The COLOUR items of texts that a decision explains -> "DECIDED COLOUR ..." notes (pure; ok = decidedColours()). */
export function splitDecided(items, ok) {
  const faults = []; const decided = [];
  for (const x of items) {
    const m = / COLOUR (?:text|button) "[^"]*": design (#[0-9A-Fa-f]{6}), grid (#[0-9A-Fa-f]{6})$/.exec(x);
    // (a button's frame in the site's own button colour, the same width: owner 9 Dec 2026)
    const fr = / BUTTON button "[^"]*" frame: design (#[0-9A-Fa-f]{6}) ([\d.]+)px, grid (#[0-9A-Fa-f]{6}) ([\d.]+)px$/.exec(x);
    if (m && ok?.(m[1], m[2])) decided.push(`DECIDED COLOUR ${x} (the client's decided colour / the site's own colours)`);
    else if (fr && fr[2] === fr[4] && ok?.frame?.(fr[1], fr[3])) decided.push(`DECIDED COLOUR ${x} (the site's own button style: the nearest site colour)`);
    else faults.push(x);
  }
  return { faults, decided };
}
/** The client of a file under data/clients/<id>/ (null elsewhere) and the page of a grid drawing (grid-look-<page>.html /
 * grid-<page>.html; null for another name). Pure. */
export const clientOfFile = (file) => { const p = String(file ?? '').split(/[\\/]/); const i = p.lastIndexOf('clients'); return i >= 0 && p[i + 1] ? p[i + 1] : null; };
export const pageOfDrawing = (file) => /^grid-(?:look-)?(.+)\.html$/.exec(path.basename(String(file ?? '')))?.[1] ?? null;
export const isReplaced = (x) => /^(?:STRICT )?\d+px s\d+ REPLACED /.test(x);
export async function compareFiles(tab, designFile, gridDrawing, { widths = WIDTHS, tol = TOL, limits = null, buttons, decided = null, version, allowed } = {}) {
  // the KIT'S BUTTON MAP by itself (owner 8 Dec 2026: "the COMPARE must use the kit's button mapping"): the site-kit.json
  // of the design's folder (design/ or design/approved/) when the caller gives none
  if (buttons === undefined) buttons = buttonMapOf(kitButtonsNear(designFile));
  // his OK CODE parts that replace native parts (owner 19 Dec 2026): the client's allowed-code.json, comments checked
  const replaced = replacingCode(allowed ?? allowedScriptsOf(clientOfFile(designFile)), pageOfDrawing(gridDrawing));
  const d = await measureFile(tab, designFile, { widths }); const g = await measureFile(tab, gridDrawing, { widths });
  // (+ the owner's hero space minimum on the drawing itself: Phase 2 item 11)
  const items = widths.flatMap((w) => [...compareMeasures(d[w], g[w], w, tol, { buttons, version, replaced }), ...heroSpaceFaults(g[w], w)]);
  // (a REPLACED part = a listed note, never a fault or a question; kept out of splitNativeLimits, whose code is in the check version)
  const r = splitNativeLimits(items.filter((x) => !isReplaced(x)));
  const s = splitDecided(r.faults, decided);
  if (limits) limits.push(...r.limits, ...s.decided, ...items.filter(isReplaced));
  return s.faults;
}

/** The name of a corner set (pure): [tl, tr, br, bl] -> ' (an arch)' (both top corners round), ' (one round corner)',
 * ' (two opposite round corners)', '' (all or none). */
export function shapeName(r) {
  const on = (r ?? []).map((v) => v > 0); const n = on.filter(Boolean).length;
  if (n === 2 && on[0] && on[1]) return ' (an arch)';
  if (n === 2 && ((on[0] && on[2]) || (on[1] && on[3]))) return ' (two opposite round corners)';
  if (n === 1) return ' (one round corner)';
  return '';
}
