// REVIEW PAGE: the MEASURING a separate reviewer does, ready-made (owner, 2 Dec 2026: "cut AI use without lowering
// quality"). Before this, every reviewer (a fresh AI session) wrote its own measuring scripts and looked at many
// pictures: 150,000-270,000 tokens per review. This tool measures; the reviewer only reads the sheet, looks at the few
// crops it makes, judges and writes <page>-review.json. The BUILDER runs it too, before it hands the page over, and
// fixes every OFF line first (knowledge/WORKFLOW.md sections 8 and 9).
//
//   node squarespace/review-page.mjs <siteUrl> <clientId> <page> [--path new-<page>] [--password 123]
//        [--widths 1440,390] [--out <folder>]
//
// READ-ONLY on the site. It works for ANY site: everything comes from the arguments, the design file
// (data/clients/<id>/design/free-design-<page>.html, with its photos: design-file.mjs) and the card folder.
// The built page is read in the tool's OWN headless Chrome AS A VISITOR (the visitor password typed on the lock
// screen, finish-page.mjs unlock); a PRIVATE site (a trial site) is read signed in, in the shared browser, like
// finish-page.mjs. The design is opened in its own page at the same width.
//
// WHAT IT MEASURES (per section, at each width; the measuring code is design-match.mjs measureSections, the limits are
// the finish gate's own; THE definition: knowledge/CHECKS.md, check version 1 of 3 Dec 2026):
//   section  height (max(24px, 10%)), space above the first / under the last part (8px: the owner's native tolerance, 2 Dec 2026)
//   texts    size (2px), weight, font, italics, colour (RGB 35 / alpha 0.1), line height (0.1 on wrapping texts),
//            the words on each line, the place (8px); a design text not on the page
//   gaps     text -> text, icon / card / line <-> text, card -> card (8px, 10% over 120px: the owner's native tolerance, 2 Dec 2026)
//   cards    size (16px), corner radius (3px), repeated cards equal (8px), padding top / bottom (gap rule; repeated 8px)
//   photos   box size (16px), place (8px), corner radius, crop by content (8px), the LOADED file against the shown size (x1.15),
//            shadow, colour (brightness 20 / saturation 0.1)
//   shadows  shape: how far each shadow reaches up / down / sideways (8px)
//   lines    place of both ends (8px), thickness (1px), colour (RGB 60 / alpha 0.1), an edge hairline on its edge (8px)
//   links    colour (RGB 40 / alpha 0.1), underline yes / no, the underline span (words + arrow, 8px), its colour
//   icons    size (20%), roundness (15%), place (8px)
//   buttons  place in their panel / card (8px)
//   clicks   every in-page ANCHOR clicked at each width on both pages: where the target section lands (8px); every
//            ACCORDION / open-close control tapped open and closed again on both pages: opens, closes, the section
//            growth (max(8px, 10%)), and the open state against the design's (design-match openStateItems)
//   code     the code share of the page (25%) and per section, text inside code blocks (headings, 2+ sentences)
//   + every item the finish gate's design-match checks give for that section and width
// OUTPUT: data/clients/<id>/pages/finish/<page>-review-sheet.md: one table per section and width, design value
// against built value, "ok" or "OFF by N", OFF lines first (most important first), and small design | built crops
// ONLY for the sections and widths with an OFF line, plus one whole-page picture per width, in
// pages/finish/<page>-review-crops/. It never writes <page>-review.json and never runs `looked` (the reviewer does).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  measureSections, pairSections, textPairs, gapPairs, partGapRows, cardGapRows, cardPairs, cardPaddingRows, pairParts,
  partLim, roundish, contentEdges, photoStretch, parseShadow, shadowReach, gapLimit, spaceLimit, BATCH, DETAIL, NATIVE_TOLERANCE,
  backgroundItems, spaceItems, detailItems, openStateItems, codeItems, ownerCodedOf, picturesLoaded, openDesignControls,
  toggleBuiltControls, stillOpenControls, photoStatsMaker, CODE_LIMIT, shiftSec, seenOver,
} from './design-match.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

// ---------- small helpers (pure) ----------
const r1 = (x) => Math.round(x * 10) / 10;
const hex = (c) => (c ? `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}${c.a != null && c.a < 0.99 ? ` a${Math.round(c.a * 100) / 100}` : ''}` : '-');
const rgbGap = (p, q) => Math.hypot(p.r - q.r, p.g - q.g, p.b - q.b);
const colourOff = (p, q, rgb, alpha) => !!p && !!q && (rgbGap(p, q) >= rgb || Math.abs((p.a ?? 1) - (q.a ?? 1)) > alpha);
const q = (t, n = 34) => `"${String(t ?? '').replace(/\|/g, '/').slice(0, n)}"`;
const size = (z) => `${z.r - z.l}x${z.b - z.t}`;
const cell = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\n/g, ' ');
const normFont = (f) => String(f ?? '').toLowerCase().replace(/["']/g, '').trim();
const wt = (w) => String(w ?? '').replace(/^normal$/, '400').replace(/^bold$/, '700');

/** The importance of a row kind: lower = shown first (a missing part and a broken click before a 2px gap). */
export const RANK = { missing: 0, click: 0, code: 1, gate: 1, section: 2, gap: 3, card: 4, text: 5, button: 5, photo: 6, shadow: 7, line: 7, link: 7, icon: 7 };

/** A sheet row. off = null (ok) or the words after "OFF" ("by 6px", "lines 3 vs 2"). */
export const row = (kind, what, design, built, off = null) => ({ kind, what, design, built, off: off || null });
const by = (n, unit = 'px') => `by ${r1(Math.abs(n))}${unit}`;

/** A text's look in one short string (size weight font italic colour line height, lines). */
export function textLook(t) {
  const it = /italic|oblique/.test(t.rst ?? t.st ?? '') ? ' italic' : '';
  return `${t.fsx ?? t.fs}px ${wt(t.rfw ?? t.fw)} ${normFont(t.rff ?? t.ff)}${it} ${hex(t.tc)} lh${t.lh ?? '-'}, ${t.n} line${t.n === 1 ? '' : 's'}`;
}

/** TEXT rows: every text of the design section against the built one. */
export function textRows(d, b) {
  const out = []; const pairs = textPairs(d, b);
  for (const [x, y] of pairs) {
    const off = [];
    const ds = x.fsx ?? x.fs; const bs = y.fsx ?? y.fs;
    if (ds && bs && Math.abs(bs - ds) > NATIVE_TOLERANCE.text) off.push(`size ${by(bs - ds)}`);
    if (wt(x.rfw ?? x.fw) && wt(y.rfw ?? y.fw) && wt(x.rfw ?? x.fw) !== wt(y.rfw ?? y.fw)) off.push(`weight ${wt(y.rfw ?? y.fw)} vs ${wt(x.rfw ?? x.fw)}`);
    if (normFont(x.rff ?? x.ff) && normFont(y.rff ?? y.ff) && normFont(x.rff ?? x.ff) !== normFont(y.rff ?? y.ff)) off.push('font');
    if (/italic|oblique/.test(x.rst ?? x.st ?? '') !== /italic|oblique/.test(y.rst ?? y.st ?? '')) off.push('italics');
    if (colourOff(x.tc, y.tc, BATCH.rgb, 0.1)) off.push(`colour by RGB ${Math.round(rgbGap(x.tc, y.tc))}`);
    if (x.lh && y.lh && Math.max(x.n, y.n) >= 2 && Math.abs(y.lh - x.lh) >= 0.1) off.push(`line height by ${r1(Math.abs(y.lh - x.lh))}`);
    if (x.n && y.n && x.n !== y.n) off.push(`lines ${y.n} vs ${x.n}`);
    else if (x.lw && y.lw && x.lw.length >= 2 && x.lw.join('|') !== y.lw.join('|')) { const n = x.lw.findIndex((w, i) => w !== y.lw[i]); off.push(`line break at line ${n + 1}: "${String(y.lw[n] ?? '').slice(0, 60)}" vs "${String(x.lw[n] ?? '').slice(0, 60)}"`); }
    const centred = /center/.test(x.ta ?? ''); const right = /right|end/.test(x.ta ?? '');
    const dx = centred ? (y.l + y.r) / 2 - (x.l + x.r) / 2 : right ? y.r - x.r : y.l - x.l;
    if (Math.abs(dx) > 8) off.push(`place ${by(dx)} ${dx > 0 ? 'right' : 'left'}`);
    const dl = textLook(x); const bl = textLook(y);
    out.push(row(y.btn || x.btn ? 'button' : 'text', `${y.btn || x.btn ? 'button' : 'text'} ${q(y.text)} x${centred ? Math.round((y.l + y.r) / 2) : y.l}`, `${dl} x${centred ? Math.round((x.l + x.r) / 2) : x.l}`, bl === dl ? 'same' : bl, off.join(', ')));
  }
  // a design text with no built text holding its words (a breadcrumb built inside one text block is found)
  const used = new Set(pairs.map(([x]) => x));
  for (const x of d.texts ?? []) {
    if (used.has(x) || (b.texts ?? []).some((y) => y.k.includes(x.k) || x.k.includes(y.k))) continue;
    out.push(row('missing', `text ${q(x.text)}`, `${x.fsx ?? x.fs}px at y${x.t}`, 'not on the page', 'MISSING'));
  }
  return out;
}

/** SECTION rows: height, space above the first and under the last part. add = the design header over s1. */
export function sectionRows(d, b, { add = 0 } = {}) {
  const out = []; const dh = d.h + add;
  out.push(row('section', 'section height', dh, b.h, Math.abs(b.h - dh) > spaceLimit(dh) ? by(b.h - dh) : null));
  const de = contentEdges(d, add); const be = contentEdges(b, 0);
  if (de && be) {
    out.push(row('section', 'space above the first part', de.top, be.top, Math.abs(be.top - de.top) > gapLimit(de.top) ? by(be.top - de.top) : null));
    out.push(row('section', 'space under the last part', de.bottom, be.bottom, Math.abs(be.bottom - de.bottom) > gapLimit(de.bottom) ? by(be.bottom - de.bottom) : null));
  }
  return out;
}

/** GAP rows: every text -> text, part <-> text and card -> card gap. */
export function gapRows(d, b, width) {
  const lim = (g) => `${g.x - g.d > 0 ? '+' : ''}${g.x - g.d}`;
  return [
    ...gapPairs(d, b, { all: true }).map((g) => row('gap', `gap ${q(g.a, 24)} -> ${q(g.b, 24)}`, g.d, g.x, g.off ? `by ${Math.abs(g.x - g.d)}px (${lim(g)}; allowed ${Math.round(gapLimit(g.d))})` : null)),
    ...partGapRows(d, b, width).map((g) => row('gap', `gap ${g.a.slice(0, 28)} -> ${g.b.slice(0, 28)}`, g.d, g.x, g.off ? `by ${Math.abs(g.x - g.d)}px (allowed ${Math.round(gapLimit(g.d))})` : null)),
    ...cardGapRows(d, b, width).map((g) => row('gap', `card gap ${g.dir === 'side' ? 'side by side' : 'stacked'} (${g.size} at y${g.y})`, g.d, g.x, g.off ? `by ${Math.abs(g.x - g.d)}px (allowed ${Math.round(gapLimit(g.d))})` : null)),
  ];
}

/** CARD rows: size and corners per card, repeated cards equal, padding top / bottom. */
export function cardRows(d, b, width) {
  const out = []; const { pairs } = cardPairs(d, b, width);
  for (const [x, y] of pairs) {
    if (x.kind === 'photo' || y?.kind === 'photo') continue; // a photo card has its own photo row
    if (!y) { out.push(row('missing', `card ${size(x)} at y${x.t}`, `${size(x)} r${x.rad}`, 'not on the page', 'MISSING')); continue; }
    const off = [];
    if (Math.abs((y.r - y.l) - (x.r - x.l)) > BATCH.cardOff) off.push(`width ${by((y.r - y.l) - (x.r - x.l))}`);
    if (Math.abs((y.b - y.t) - (x.b - x.t)) > BATCH.cardOff) off.push(`height ${by((y.b - y.t) - (x.b - x.t))}`);
    if (Math.abs((y.rad ?? 0) - (x.rad ?? 0)) > Math.max(DETAIL.radiusOff, 0.25 * (x.rad ?? 0))) off.push(`corners ${y.rad} vs ${x.rad}px`);
    out.push(row('card', `card (${x.kind}) at y${y.t}`, `${size(x)} r${x.rad} x${x.l}`, `${size(y)} r${y.rad} x${y.l}`, off.join(', ')));
  }
  // repeated cards (same design width 10%, height 2px): built heights equal within 4px
  const groups = [];
  for (const [x, y] of pairs) { if (!y) continue; const g = groups.find((z) => Math.abs((z[0][0].r - z[0][0].l) - (x.r - x.l)) <= 0.1 * (x.r - x.l) && Math.abs((z[0][0].b - z[0][0].t) - (x.b - x.t)) <= 2); if (g) g.push([x, y]); else groups.push([[x, y]]); }
  for (const g of groups.filter((z) => z.length >= 2)) {
    const hb = g.map(([, y]) => y.b - y.t); const spread = Math.max(...hb) - Math.min(...hb);
    out.push(row('card', `${g.length} repeated cards: heights equal`, g.map(([x]) => x.b - x.t).join('/'), hb.join('/'), spread > BATCH.cardEq ? `by ${spread}px between them (allowed ${BATCH.cardEq})` : null));
  }
  const pad = cardPaddingRows(d, b, width);
  for (const p of pad) {
    const off = [];
    if (Math.abs(p.bt - p.dt) > gapLimit(p.dt)) off.push(`top ${by(p.bt - p.dt)}`);
    if (Math.abs(p.bb - p.db) > gapLimit(p.db)) off.push(`bottom ${by(p.bb - p.db)}`);
    out.push(row('card', `card padding top/bottom (${size(p.y)} at y${p.y.t})`, `${p.dt}/${p.db}`, `${p.bt}/${p.bb}`, off.join(', ')));
  }
  for (const [dk, bk, what] of [['dt', 'bt', 'top'], ['db', 'bb', 'bottom']]) {
    const sib = pad.filter((r) => pad.some((o) => o !== r && Math.abs((o.x.r - o.x.l) - (r.x.r - r.x.l)) <= 0.1 * (r.x.r - r.x.l) && Math.abs((o.x.b - o.x.t) - (r.x.b - r.x.t)) <= 0.1 * (r.x.b - r.x.t) && Math.abs(o[dk] - r[dk]) <= 2));
    if (sib.length < 2) continue;
    const spread = Math.max(...sib.map((r) => r[bk])) - Math.min(...sib.map((r) => r[bk]));
    out.push(row('card', `${sib.length} repeated cards: padding ${what} equal`, sib.map((r) => r[dk]).join('/'), sib.map((r) => r[bk]).join('/'), spread > DETAIL.alignTol ? `by ${spread}px between them (allowed ${DETAIL.alignTol})` : null));
  }
  // buttons / texts in their panel: the edge they keep in the design (left / right / centred) and the vertical middle
  const tp = textPairs(d, b); const inside = (p, c) => p.l >= c.l - 2 && p.r <= c.r + 2 && p.t >= c.t - 2 && p.b <= c.b + 2;
  for (const [x, y] of pairs) {
    if (!y) continue;
    for (const [u, v] of tp) {
      if (!(u.btn || v.btn) || !inside(u, x) || !inside(v, y)) continue;
      const dl = u.l - x.l; const dr = x.r - u.r; const bl = v.l - y.l; const br = y.r - v.r;
      let dv; let bv; let what;
      if (Math.abs(dl - dr) <= 4) { what = 'middle'; dv = Math.round((u.l + u.r) / 2 - (x.l + x.r) / 2); bv = Math.round((v.l + v.r) / 2 - (y.l + y.r) / 2); }
      else if (dr < dl) { what = 'right edge'; dv = Math.round(dr); bv = Math.round(br); } else { what = 'left edge'; dv = Math.round(dl); bv = Math.round(bl); }
      const dm = Math.round((u.t + u.b) / 2 - (x.t + x.b) / 2); const bm = Math.round((v.t + v.b) / 2 - (y.t + y.b) / 2);
      const off = [];
      if (Math.abs(bv - dv) > 8) off.push(`${what} ${by(bv - dv)}`);
      if (Math.abs(dm) <= 4 && Math.abs(bm - dm) > 8) off.push(`vertical middle ${by(bm - dm)}`);
      out.push(row('button', `button ${q(v.text, 24)} in its panel (${what}, middle)`, `${dv}, ${dm}`, `${bv}, ${bm}`, off.join(', ')));
    }
  }
  return out;
}

const shadowText = (css) => { const h = parseShadow(css); if (!h) return 'none'; const r = shadowReach(h); return `${h.drop ? 'drop ' : ''}${h.x} ${h.y} ${h.blur} ${h.spread} (reach up ${Math.round(r.up)}, down ${Math.round(r.down)}, side ${Math.round(r.side)})`; };
const overlaps = (p, z) => Math.min(p.r, z.r) - Math.max(p.l, z.l) > 0.5 * Math.min(p.r - p.l, z.r - z.l) && Math.min(p.b, z.b) - Math.max(p.t, z.t) > 0.5 * Math.min(p.b - p.t, z.b - z.t);
const shadowAt = (s, p) => (s.shadows ?? []).find((z) => overlaps(p, z))?.css ?? null;

/** PHOTO rows: box, corners, crop by content, loaded file, shadow, colour. */
export function photoRows(d, b, width) {
  const out = []; const lim = { dx: Math.max(60, 0.15 * width), dy: Math.max(120, 0.15 * Math.max(d.h ?? 0, b.h ?? 0)) };
  const pairs = pairParts(d.photos, b.photos, lim); const seen = new Set();
  const focal = pairParts(d.focal, b.focal, { dx: Math.max(80, 0.2 * width), dy: Math.max(160, 0.2 * Math.max(d.h ?? 0, b.h ?? 0)) });
  for (const [x, y] of pairs) {
    seen.add(x);
    if (!y) continue;
    const off = [];
    // a photo's box: the owner's block SIZE tolerance (16px; phase 2, 3 Dec 2026, knowledge/CHECKS.md; before: 8px, while
    // cards had 16px) at every size; its PLACE: his gap tolerance (8px)
    if (Math.abs((y.r - y.l) - (x.r - x.l)) > NATIVE_TOLERANCE.size) off.push(`width ${by((y.r - y.l) - (x.r - x.l))}`);
    if (Math.abs((y.b - y.t) - (x.b - x.t)) > NATIVE_TOLERANCE.size) off.push(`height ${by((y.b - y.t) - (x.b - x.t))}`);
    if (Math.abs(y.l - x.l) > NATIVE_TOLERANCE.gap) off.push(`place ${by(y.l - x.l)}`);
    if (Math.abs(y.rad - x.rad) > Math.max(DETAIL.radiusOff, 0.25 * x.rad)) off.push(`corners ${y.rad} vs ${x.rad}px`);
    const k = photoStretch(y); const kd = photoStretch(x);
    if (k && k > 1.15 && !(kd && kd >= k - 0.1)) off.push(`loaded file stretched x${Math.round(k * 100) / 100}`);
    const sd = shadowAt(d, x); const sb = shadowAt(b, y);
    if (!!sd !== !!sb) off.push(sd ? 'shadow missing' : 'extra shadow');
    if (x.pc && y.pc && (Math.abs(y.pc.l - x.pc.l) > BATCH.lum || Math.abs(y.pc.s - x.pc.s) > BATCH.sat)) off.push(`colour (brightness ${y.pc.l} vs ${x.pc.l}, saturation ${y.pc.s} vs ${x.pc.s})`);
    const fd = focal.find(([u]) => overlaps(u, x)); const f = fd?.[1] && overlaps(fd[1], y) ? fd : null;
    if (f) { const [u, v] = f; const px = Math.max((Math.abs(v.fx - u.fx) / 100) * v.sx, (Math.abs(v.fy - u.fy) / 100) * v.sy); if ((!u.ar || !v.ar || Math.abs(v.ar / u.ar - 1) <= 0.05) && px > 8) off.push(`crop ${by(px)} (${v.fx}% ${v.fy}% vs ${u.fx}% ${u.fy}%)`); }
    const file = (p) => (p.nw ? `${p.nw}px file x${r1(photoStretch(p) ?? 0)}` : 'file ?');
    out.push(row('photo', `photo at y${y.t}`, `${size(x)} r${x.rad} x${x.l}, ${file(x)}${sd ? ', shadow' : ''}`, `${size(y)} r${y.rad} x${y.l}, ${file(y)}${sb ? ', shadow' : ''}`, off.join(', ')));
  }
  for (const x of d.photos ?? []) if (!seen.has(x)) out.push(row('missing', `photo ${size(x)} at y${x.t}`, size(x), 'not on the page', 'MISSING'));
  return out;
}

/** Shadows of both pages paired by their BOX (the most overlap; a shadow belongs to its card, not to a neighbour). */
export function shadowPairs(D, Bs) {
  const iou = (p, z) => { const i = Math.max(0, Math.min(p.r, z.r) - Math.max(p.l, z.l)) * Math.max(0, Math.min(p.b, z.b) - Math.max(p.t, z.t)); const u = (p.r - p.l) * (p.b - p.t) + (z.r - z.l) * (z.b - z.t) - i; return u > 0 ? i / u : 0; };
  // 2 Dec 2026 (Wellness Research & Education s2 / s6: "shadow MISSING" for cards that show the design's shadow): a
  // SHADOW HELPER (a strip at the card's bottom carrying the same box-shadow, the writers' shadowAt) shares the card's
  // sides and bottom edge (8px) but not its height, so its overlap was under 0.3; it is paired as that card's shadow
  const helper = (x, y) => Math.abs(x.l - y.l) <= 8 && Math.abs(x.r - y.r) <= 8 && Math.abs(x.b - y.b) <= 8 && y.t >= x.t - 8;
  const cand = []; (D ?? []).forEach((x, i) => (Bs ?? []).forEach((y, j) => { const v = iou(x, y); if (v > 0.3) cand.push([v, i, j]); else if (helper(x, y)) cand.push([0.3, i, j]); }));
  cand.sort((p, z) => z[0] - p[0]); const ui = new Set(); const uj = new Set(); const out = [];
  for (const [, i, j] of cand) if (!ui.has(i) && !uj.has(j)) { ui.add(i); uj.add(j); out.push([D[i], Bs[j]]); }
  return out;
}
/** SHADOW rows: every design shadow and the built one at its place (its shape: reach up / down / sideways). */
export function shadowRows(d, b) {
  const out = []; const pairs = shadowPairs(d.shadows, b.shadows);
  for (const [x, y] of pairs) {
    if (!y) continue;
    const hx = parseShadow(x.css); const hy = parseShadow(y.css); const off = [];
    if (hx && hy) { const a = shadowReach(hx); const c = shadowReach(hy); for (const k of ['up', 'down', 'side']) if (Math.abs(c[k] - a[k]) > 8) off.push(`reach ${k} ${by(c[k] - a[k])}`); }
    out.push(row('shadow', `shadow on ${size(y)} at y${y.t}`, shadowText(x.css), shadowText(y.css), off.join(', ')));
  }
  const used = new Set(pairs.map(([x]) => x));
  for (const x of d.shadows ?? []) if (!used.has(x)) out.push(row('shadow', `shadow on ${size(x)} at y${x.t}`, shadowText(x.css), 'none there', 'MISSING'));
  return out;
}

/** LINE rows: rules, dividers, hairlines: both ends, thickness, colour, an edge hairline on its edge. */
export function lineRows(d, b, width) {
  const out = []; const pairs = pairParts(d.lines, b.lines, partLim(d, b, width)); const used = new Set();
  for (const [x, y] of pairs) {
    if (!y) continue; used.add(x);
    const off = [];
    if (Math.abs(y.l - x.l) > BATCH.lineEnd) off.push(`start ${by(y.l - x.l)}`);
    if (Math.abs(y.r - x.r) > BATCH.lineEnd) off.push(`end ${by(y.r - x.r)}`);
    if (Math.abs((y.b - y.t) - (x.b - x.t)) > 1) off.push(`thickness ${y.b - y.t} vs ${x.b - x.t}px`);
    if (colourOff(seenOver(x.c, x.u ?? d.bg ?? y.u ?? b.bg), seenOver(y.c, y.u ?? b.bg ?? x.u ?? d.bg), 60, 0.1)) off.push(`colour ${hex(y.c)} vs ${hex(x.c)}`); // as seen over the section (13 Dec 2026)
    const edge = x.edge || x.t <= 4 || x.b >= (d.h ?? 0) - 4;
    if (edge) { const top = x.edge ? x.edge === 'top' : x.t <= 4; const dist = top ? y.t : (b.h ?? 0) - y.b; if (Math.abs(dist) > BATCH.hairEdge) off.push(`${dist}px off the section ${top ? 'top' : 'bottom'} edge`); }
    out.push(row('line', `line at y${y.t}`, `x${x.l}-${x.r} ${x.b - x.t}px ${hex(x.c)}`, `x${y.l}-${y.r} ${y.b - y.t}px ${hex(y.c)}`, off.join(', ')));
  }
  for (const x of d.lines ?? []) if (!used.has(x)) out.push(row('missing', `line x${x.l}-${x.r} at y${x.t}`, `${x.b - x.t}px ${hex(x.c)}`, 'not on the page', 'MISSING'));
  return out;
}

/** LINK rows: colour, underline yes / no, the underline span (words + arrow) and its colour. */
export function linkRows(d, b) {
  const out = []; const used = new Set();
  const span = (z) => (z.us ? `${z.us.kind} line ${z.us.l - z.us.tl}/${z.us.r - z.us.cr}px past words/arrow` : 'no line');
  for (const y of b.links ?? []) {
    const j = (d.links ?? []).findIndex((x, n) => !used.has(n) && x.k === y.k); if (j < 0) continue; used.add(j); const x = d.links[j];
    const off = [];
    if (colourOff(x.c, y.c, 40, 0.1)) off.push(`colour by RGB ${Math.round(rgbGap(x.c, y.c))}`);
    if (!!x.ul !== !!y.ul || !!x.us !== !!y.us) off.push(x.ul || x.us ? 'underline missing' : 'extra underline');
    else if (x.us && y.us && (Math.abs((y.us.l - y.us.tl) - (x.us.l - x.us.tl)) > BATCH.ulEnd || Math.abs((y.us.r - y.us.cr) - (x.us.r - x.us.cr)) > BATCH.ulEnd)) off.push('underline span');
    if (x.ulc && y.ulc && colourOff(x.ulc, y.ulc, 60, 0.15)) off.push(`underline colour ${hex(y.ulc)} vs ${hex(x.ulc)}`);
    out.push(row('link', `link ${q(y.text, 28)}`, `${hex(x.c)}, ${span(x)}`, `${hex(y.c)}, ${span(y)}`, off.join(', ')));
  }
  return out;
}

/** ICON rows: icons and round frames: size, roundness, place. */
export function iconRows(d, b, width) {
  const out = []; const lim = partLim(d, b, width);
  const all = [...pairParts(roundish(d.circles), roundish(b.circles), lim).map((p) => ['circle', ...p]), ...pairParts(d.icons, b.icons, lim).map((p) => ['icon', ...p])];
  for (const [kind, x, y] of all) {
    if (!y) continue;
    const off = []; const big = (p, z) => Math.abs(z - p) / Math.max(1, p) > DETAIL.iconOff;
    if (big(x.w, y.w) || big(x.h, y.h)) off.push(`size ${y.w}x${y.h} vs ${x.w}x${x.h}`);
    const rd = x.w / x.h; if (kind === 'circle' && rd >= 0.85 && rd <= 1.18 && Math.abs((y.w / y.h) / rd - 1) > DETAIL.roundOff) off.push('not round');
    const dx = (y.l + y.r) / 2 - (x.l + x.r) / 2; if (Math.abs(dx) > DETAIL.alignTol) off.push(`place ${by(dx)} ${dx > 0 ? 'right' : 'left'}`);
    out.push(row('icon', `${kind} at y${y.t}`, `${x.w}x${x.h} x${x.l}-${x.r}`, `${y.w}x${y.h} x${y.l}-${y.r}`, off.join(', ')));
  }
  return out;
}

/** Every measured row of one paired section (the gate items added by the caller). */
export function sectionSheet(d, b, width, { add = 0 } = {}) {
  return [...sectionRows(d, b, { add }), ...textRows(d, b), ...gapRows(d, b, width), ...cardRows(d, b, width), ...photoRows(d, b, width),
    // 2 Dec 2026 (Wellness About hero): the shadows of s1 at the design's place moved down by the header that lies over
    // the built s1 (the name card 92px lower was paired with nothing: "none there")
    ...shadowRows(shiftSec(d, add), b), ...lineRows(d, b, width), ...linkRows(d, b), ...iconRows(d, b, width)];
}

/** ANCHOR rows: the clicks on both pages. A = design clicks, Bc = built clicks, pair = built section -> design section. */
export function anchorRows(A, Bc, pair) {
  const out = []; const used = new Set();
  for (const y of Bc) {
    const j = A.findIndex((x, n) => !used.has(n) && x.k === y.k); const x = j >= 0 ? A[j] : null; if (j >= 0) used.add(j);
    const land = (z) => (z.sec < 0 ? 'no target' : `s${z.sec + 1} top at ${z.top}px from the window top`);
    let off = null;
    if (!x) off = null;
    else if (y.sec < 0 && x.sec >= 0) off = 'no target on the page';
    else if (x.sec >= 0 && pair[y.sec] !== x.sec) off = `lands in another section (s${y.sec + 1})`;
    else if (x.sec >= 0 && Math.abs(y.top - x.top) > 8) off = by(y.top - x.top);
    out.push({ sec: y.from, r: row('click', `anchor ${q(y.text, 28)} -> #${y.id}`, x ? land(x) : '(not in the design)', land(y), off) });
  }
  return out;
}

/**
 * CONTROL rows (accordions): opens, closes again, section growth, against the design's control of the same words; a
 * control with no words (a native accordion whose title is a separate text) takes the next unused design control of
 * its paired section (pair = built section -> design section).
 */
export function controlRows(A, Bc, pair = []) {
  const out = []; const used = new Set();
  const say = (z) => `${z.opens ? 'opens' : 'does NOT open'}, ${z.closes ? 'closes' : 'does NOT close'}, section ${z.grow >= 0 ? '+' : ''}${z.grow}px`;
  for (const y of Bc) {
    let j = y.k ? A.findIndex((x, n) => !used.has(n) && x.k && (x.k === y.k || x.k.includes(y.k) || y.k.includes(x.k))) : -1;
    if (j < 0) j = A.findIndex((x, n) => !used.has(n) && x.sec === pair[y.sec] && !Bc.some((z) => z !== y && z.k && z.k === x.k));
    const x = j >= 0 ? A[j] : null; if (j >= 0) used.add(j);
    const off = [];
    if (x) {
      if (x.opens && !y.opens) off.push('does not open');
      if (x.closes && !y.closes) off.push('does not close again');
      const lim = Math.max(8, 0.1 * Math.abs(x.grow)); if (Math.abs(Math.abs(y.grow) - Math.abs(x.grow)) > lim) off.push(`section growth ${by(Math.abs(y.grow) - Math.abs(x.grow))}`);
    }
    out.push({ sec: y.sec, r: row('click', `control ${q(y.text || x?.text || '(no words)', 28)} tapped`, x ? say(x) : '(not in the design)', say(y), off.join(', ')) });
  }
  A.forEach((x, n) => { if (!used.has(n)) out.push({ sec: -1, dsec: x.sec, r: row('click', `control ${q(x.text, 28)} tapped`, say(x), 'no such control on the page', 'MISSING') }); });
  return out;
}

/** Gate items the sheet's own rows already show (the same check, the same limit): left out so nothing shows twice. */
export const GATE_SHOWN = /^(SPACE GAP|LINE BREAK|TEXT SIZE|WRAP|SPACE HEIGHT|LOADED PHOTO FILE|PHOTO CORNERS|ICON SIZE|ICON SHAPE|LINE LENGTH) /;
/** The section number ("s3") an item of the gate names, or 0. */
export const itemSection = (t) => Number(/\bs(\d+) "/.exec(t)?.[1] ?? 0);

/** OFF rows first, most important first; then the ok rows in their order. */
export function sortRows(rows) {
  const k = (x) => (RANK[x.kind] ?? 9);
  return [...rows.filter((x) => x.off).sort((p, z) => k(p) - k(z)), ...rows.filter((x) => !x.off)];
}

/** The review sheet (markdown). blocks: [{ n, label, width, rows, crop }]. */
export function renderSheet({ page, url, designFile, mode, started, seconds, widths, code, blocks, whole, notes = [] }) {
  const offAll = blocks.flatMap((x) => x.rows.filter((r) => r.off));
  const L = [`# Review sheet: ${page}`, `Made ${started} by squarespace/review-page.mjs in ${seconds}s. Built: ${url} (${mode}). Design: ${designFile}.`, '',
    `**${offAll.length} OFF line(s)** in ${blocks.filter((x) => x.rows.some((r) => r.off)).length} section table(s) of ${blocks.length}. Widths ${widths.join(', ')}.`,
    code ? `Code share at 1440: ${code.share}% of the block area (limit ${CODE_LIMIT}%); per section ${code.per.map((p) => `s${p.n} ${p.pct}%${p.owner ? ' (owner)' : ''}`).join(', ')}.` : '',
    ...notes.map((t) => `- ${t}`), '',
    'THE REVIEWER: read the OFF lines, look at the crops named under each table with an OFF line and at the whole-page pictures, judge, then write <page>-review.json. Header and footer are the end step (not measured here).',
    `Whole pages: ${whole.map((w) => w).join(', ') || '-'}`, ''];
  for (const x of blocks) {
    const off = x.rows.filter((r) => r.off).length;
    L.push(`## s${x.n} ${q(x.label)} at ${x.width}px: ${off ? `${off} OFF` : 'all ok'} (${x.rows.length} measured)`);
    if (x.crop) L.push(`Crop: ${x.crop}`);
    if (x.note) L.push(x.note);
    L.push('| What | Design | Built | Result |', '|---|---|---|---|');
    for (const r of sortRows(x.rows)) L.push(`| ${cell(r.what)} | ${cell(r.design)} | ${cell(r.built)} | ${r.off ? `OFF ${cell(r.off)}` : 'ok'} |`);
    L.push('');
  }
  return `${L.filter((t, i) => t !== '' || L[i - 1] !== '').join('\n')}\n`;
}

/**
 * Adds the CSS-drawn list parts (cssListParts) to the measured sections: a number not yet there as a text at that place,
 * a rule line not yet there. sections = measureSections(..).sections, extra = cssListParts(..) (the same order).
 * -> the count added { texts, lines }.
 */
export function mergeCssListParts(sections, extra) {
  const n = { texts: 0, lines: 0 };
  (sections ?? []).forEach((s, i) => {
    const x = extra?.[i]; if (!s || !x) return;
    s.texts ??= []; s.lines ??= [];
    for (const t of x.texts ?? []) {
      if (s.texts.some((y) => y.k === t.k && Math.abs(y.t - t.t) <= 4 && y.l <= t.r + 4 && y.r >= t.l - 4)) continue;
      s.texts.push(t); n.texts++;
    }
    for (const l of x.lines ?? []) {
      if (s.lines.some((y) => Math.abs(y.t - l.t) <= 1 && Math.abs(y.l - l.l) <= 2 && Math.abs(y.r - l.r) <= 2)) continue;
      s.lines.push(l); n.lines++;
    }
    s.texts.sort((a, b) => a.t - b.t || a.l - b.l);
  });
  return n;
}

/**
 * THE APPROVED FREE DESIGN'S UNDERLINES (14 Dec 2026, a client site, Services s1): the sheet's design is the grid redraw
 * (drawing-<page>.html), which draws every link with the browser's default underline; the approved free design had
 * none (".jump h3 a{text-decoration:none}", the owner's "OK CSS heading links"), so the sheet said "underline missing"
 * and "UNDERLINE: 6 text(s) / link(s) have no underline" for links that are right. The underline of a design link /
 * text is taken from the free design (F, measured the same way) where it has the same words: the same section when
 * both have as many sections, else anywhere on the page. Only an underline the free design does NOT have is taken away
 * (the redraw's default); a line the free design draws and the redraw left out stays as the redraw has it (the redraw's
 * native way, e.g. a Tertiary button for a bordered text link). -> the number of links / texts changed.
 */
export function takeFreeUnderlines(D, F) {
  if (!Array.isArray(D) || !Array.isArray(F) || !F.length) return 0;
  const same = D.length === F.length; let n = 0;
  D.forEach((d, i) => {
    const pool = same ? [F[i]] : F;
    for (const x of d.links ?? []) {
      const f = pool.flatMap((s) => s?.links ?? []).find((z) => z.k === x.k); if (!f) continue;
      if ((x.ul || x.us) && !f.ul && !f.us) { x.ul = false; x.ulc = null; delete x.us; n++; }
    }
    for (const x of d.texts ?? []) {
      const f = pool.flatMap((s) => s?.texts ?? []).find((z) => z.k === x.k); if (!f || f.ul == null) continue;
      if (x.ul && !f.ul) { x.ul = false; n++; }
    }
  });
  return n;
}

// ---------- in-page parts (run in the design page or the built page) ----------
/**
 * Runs IN a page: the parts a site-wide LIST STYLE draws with CSS only (14 Dec 2026, a client site, Services s2 / s4: the
 * owner's "number circles" part on a native numbered list draws each number with li > *:first-child::before
 * { content: counter(rte-list) } and the rules between the points with li + li { border-top: 1px solid color-mix(..) }).
 * The measure reads text NODES and rgb() colours only, so the sheet said "text 3".."9" and 8 lines "not on the page"
 * (MISSING) where the page shows them. Per section: { texts: [the numbers, measured like a text], lines: [the li
 * top / bottom borders, any colour syntax: rgb(), color(srgb ..)] }, in measureSections' section order.
 */
export function cssListParts({ built }) {
  const secs = built
    ? [...document.querySelectorAll('section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections') && !e.parentElement.closest('section[data-section-id]'))
    : [...document.querySelectorAll('section')].filter((e) => !e.parentElement.closest('section') && !e.closest('header, footer'));
  const num = (v) => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
  const alpha = (v) => (v == null ? 1 : /%$/.test(v) ? parseFloat(v) / 100 : +v);
  const colour = (s) => {
    let m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/.exec(String(s ?? ''));
    if (m) return { r: +m[1], g: +m[2], b: +m[3], a: alpha(m[4]) };
    m = /color\(srgb\s+([-\d.e]+)\s+([-\d.e]+)\s+([-\d.e]+)(?:\s*\/\s*([\d.e]+%?))?\s*\)/.exec(String(s ?? ''));
    return m ? { r: Math.round(+m[1] * 255), g: Math.round(+m[2] * 255), b: Math.round(+m[3] * 255), a: alpha(m[4]) } : null;
  };
  const opacityUpTo = (e, top) => { let a = 1; for (let x = e; x && x.nodeType === 1; x = x.parentElement) { a *= Number(getComputedStyle(x).opacity); if (x === top) break; } return a; };
  // the point's number: the li's place in its list (start / value kept)
  const ordinal = (li) => {
    const list = li.parentElement; if (!list) return null;
    let n = list.hasAttribute('start') ? (parseInt(list.getAttribute('start'), 10) || 1) : 1;
    for (const x of list.children) { if (x.tagName !== 'LI') continue; if (x.hasAttribute('value')) n = parseInt(x.getAttribute('value'), 10) || n; if (x === li) return n; n++; }
    return null;
  };
  const numberOf = (ct, li) => {
    if (!ct || ct === 'none' || ct === 'normal') return null; let ok = true;
    const t = [...String(ct).matchAll(/"([^"]*)"|'([^']*)'|counters?\(\s*[\w-]+\s*(?:,\s*(?:"[^"]*"\s*,\s*)?([\w-]+))?\s*\)/g)].map((m) => {
      if (!m[0].startsWith('counter')) return m[1] ?? m[2] ?? '';
      const v = ordinal(li); if (v == null) { ok = false; return ''; }
      return m[3] === 'decimal-leading-zero' ? String(v).padStart(2, '0') : String(v);
    }).join('').trim();
    return ok && /^\d{1,3}\.?$/.test(t) ? t : null;
  };
  const canvas = document.createElement('canvas').getContext('2d');
  const behind = (li, s) => {
    for (let x = li.parentElement; x && x !== s.parentElement; x = x.parentElement) { const c = colour(getComputedStyle(x).backgroundColor); if (c && c.a > 0.5) return c; }
    const bg = s.querySelector('.section-background'); if (bg) for (const x of [bg, ...bg.querySelectorAll('*')]) { const c = colour(getComputedStyle(x).backgroundColor); if (c && c.a > 0.5) return c; }
    return null;
  };
  return secs.map((s) => {
    const sT = s.getBoundingClientRect().top; const texts = []; const lines = [];
    for (const li of s.querySelectorAll('li')) {
      const ls = getComputedStyle(li); if (ls.display === 'none' || ls.visibility === 'hidden' || li.closest('details:not([open])')) continue;
      const op = opacityUpTo(li, s); if (op < 0.05) continue;
      const lr = li.getBoundingClientRect(); if (lr.width < 1 || lr.height < 1) continue;
      // the number: drawn by the li's own ::before / ::after or by its first child's (the owner's number circles part)
      for (const host of [li, li.firstElementChild].filter(Boolean)) {
        let found = false;
        for (const pe of ['::before', '::after']) {
          const ps = getComputedStyle(host, pe); if (ps.display === 'none') continue;
          const t = numberOf(ps.content, li); if (!t) continue;
          const fz = num(ps.fontSize) ?? 16;
          canvas.font = `${ps.fontStyle} ${ps.fontWeight} ${ps.fontSize} ${ps.fontFamily}`;
          const gw = canvas.measureText(t).width; const gh = fz * 1.25;
          const hr = host.getBoundingClientRect(); let L; let T; let W = num(ps.width); let H = num(ps.height);
          if (/absolute|fixed/.test(ps.position)) {
            // its containing block: the host when positioned, else the nearest positioned parent (its padding box)
            let cb = host; while (cb && cb !== document.body && getComputedStyle(cb).position === 'static') cb = cb.parentElement;
            const cr = (cb ?? host).getBoundingClientRect(); const cst = getComputedStyle(cb ?? host);
            L = cr.left + (num(cst.borderLeftWidth) ?? 0) + (num(ps.left) ?? 0); T = cr.top + (num(cst.borderTopWidth) ?? 0) + (num(ps.top) ?? 0);
          } else { L = pe === '::before' ? hr.left : hr.right - (W ?? gw); T = hr.top; }
          W = W ?? gw; H = H ?? gh;
          const midX = /center/.test(`${ps.justifyContent} ${ps.textAlign}`); const midY = /center/.test(ps.alignItems);
          const gl = midX ? L + (W - gw) / 2 : L; const gt = midY ? T + (H - gh) / 2 : T;
          const c = colour(ps.color); const lhp = num(ps.lineHeight);
          texts.push({ k: t.replace(/[^0-9]+/g, ' ').trim(), text: t, t: Math.round(gt - sT), b: Math.round(gt + gh - sT), l: Math.round(gl), r: Math.round(gl + gw),
            n: 1, ta: midX ? 'center' : ps.textAlign, btn: false, ul: false, tsh: null, lw: null,
            tc: c ? { ...c, a: Math.round(c.a * op * 100) / 100 } : null, rfw: ps.fontWeight, rst: ps.fontStyle, rff: String(ps.fontFamily).split(',')[0].replace(/["']/g, '').trim().toLowerCase(),
            fs: Math.round(fz * 10) / 10, fsx: Math.round(fz * 10) / 10, lh: lhp ? Math.round((lhp / fz) * 100) / 100 : null, ls: Math.round((num(ps.letterSpacing) ?? 0) * 10) / 10, st: ps.fontStyle,
            cw: Math.round(W), ff: String(ps.fontFamily).split(',')[0].replace(/["']/g, '').trim().toLowerCase(), fw: ps.fontWeight, css: `li${host === li ? '' : ' > child'}${pe}` });
          found = true; break;
        }
        if (found) break;
      }
      // the rules: the li's own top / bottom border (0.5-4px), whatever colour syntax the browser gives
      if (lr.width >= 60) {
        for (const side of ['Top', 'Bottom']) {
          const bw = num(ls[`border${side}Width`]); if (!(bw >= 0.5 && bw <= 4) || ls[`border${side}Style`] === 'none' || ls[`border${side}Style`] === 'hidden') continue;
          const c = colour(ls[`border${side}Color`]); if (!c || c.a * op <= 0.02) continue;
          const y = side === 'Top' ? lr.top : lr.bottom - bw;
          lines.push({ t: Math.round(y - sT), b: Math.round(y + bw - sT), l: Math.round(lr.left), r: Math.round(lr.right), c: { ...c, a: Math.round(c.a * op * 100) / 100 }, u: behind(li, s), css: `li border-${side.toLowerCase()}` });
        }
      }
    }
    return { texts, lines };
  });
}

/** Runs IN a page: the in-page anchor links of the sections and the open / close controls, with their section. */
export function clickables({ built }) {
  const secs = built
    ? [...document.querySelectorAll('section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections') && !e.parentElement.closest('section[data-section-id]'))
    : [...document.querySelectorAll('section')].filter((e) => !e.parentElement.closest('section') && !e.closest('header, footer'));
  const k = (t) => String(t ?? '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60);
  const secOf = (el) => secs.findIndex((s) => s.contains(el));
  const anchors = []; const controls = [];
  for (const a of document.querySelectorAll('a[href*="#"]')) {
    if (secOf(a) < 0) continue; let u = null; try { u = new URL(a.getAttribute('href'), location.href); } catch { continue; }
    if (!u.hash || u.hash === '#' || u.pathname !== location.pathname) continue;
    // a link the visitor cannot see at this width is not clicked (14 Dec 2026: a Squarespace button block keeps its
    // desktop copy hidden on the phone, 0x0 inside a display:none container; clicking it moved nothing = a false OFF)
    { const r = a.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue; }
    a.dataset.rvA = String(anchors.length); anchors.push({ i: anchors.length, k: k(a.textContent), text: a.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), id: decodeURIComponent(u.hash.slice(1)), from: secOf(a) });
  }
  // a control's words: its own text, its aria-label, or the title of its accordion row (a Squarespace accordion button
  // holds no words of its own); a control that is not shown (the other device's twin) is left out
  const labelOf = (x) => { for (const t of [x.textContent, x.getAttribute('aria-label'), x.closest('[class*="accordion-item"]')?.querySelector('[class*="title"]')?.textContent, x.parentElement?.textContent]) if (String(t ?? '').trim()) return String(t).replace(/\s+/g, ' ').trim(); return ''; };
  for (const x of [...document.querySelectorAll('details > summary'), ...document.querySelectorAll('button[aria-expanded], [role="button"][aria-expanded]')]) {
    if (secOf(x) < 0 || (x.tagName !== 'SUMMARY' && x.closest('details'))) continue;
    const r = x.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || getComputedStyle(x).visibility === 'hidden') continue;
    x.dataset.rvC = String(controls.length); controls.push({ i: controls.length, k: k(labelOf(x)), text: labelOf(x).slice(0, 40), sec: secOf(x) });
  }
  return { anchors, controls };
}
/** Runs IN a page: clicks anchor i from the page top, waits until the scroll stops, says where its target section lies. */
export async function tapAnchor({ i, built }) {
  const secs = built
    ? [...document.querySelectorAll('section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections') && !e.parentElement.closest('section[data-section-id]'))
    : [...document.querySelectorAll('section')].filter((e) => !e.parentElement.closest('section') && !e.closest('header, footer'));
  const a = document.querySelector(`[data-rv-a="${i}"]`); if (!a) return { sec: -1, top: null };
  // THE PAGE AT REST AT THE TOP FIRST (14 Dec 2026, orla In Sync at 390: the 1st anchor's smooth scroll started after
  // the wait and landed during the 2nd anchor's measure: "#stories s2 top at -3082px" = the page at #share's place):
  // back to the top until it stays there 0.45 s (a late scroll of the click before is waited out, up to 6 s)
  for (let n = 0, calm = 0; n < 40 && calm < 3; n++) { if (Math.abs(scrollY) > 1) { window.scrollTo({ top: 0, behavior: 'instant' }); calm = 0; } else calm++; await new Promise((r) => setTimeout(r, 150)); }
  const y0 = scrollY;
  const id = decodeURIComponent(new URL(a.getAttribute('href'), location.href).hash.slice(1));
  // a real click when the link resolves to THIS document; a design page with a <base> sends "#id" elsewhere, so there
  // the browser's own jump to the fragment is used (location.hash), which is what the link does on the built page
  let same = false; try { const u = new URL(a.href); same = u.origin === location.origin && u.pathname === location.pathname; } catch { same = false; }
  if (same) a.click(); else location.hash = `#${id}`;
  const tg = document.getElementById(id) ?? document.getElementsByName(id)[0] ?? null;
  const sec = tg ? secs.findIndex((s) => s.contains(tg)) : -1;
  // WAIT FOR THE SCROLL TO START, then to stop (14 Dec 2026: a phone link's smooth scroll started after 0.6 s, on a
  // busy page later than the old fixed 1.5 s): up to 5 s for the first move; then until still 0.6 s. No move needed when
  // the target already lies at the window top or the page cannot scroll further.
  const atRest = () => (sec >= 0 && Math.abs(secs[sec].getBoundingClientRect().top) <= 2) || scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  let last = y0; let still = 0; let moved = false;
  for (let n = 0; n < 60; n++) {
    await new Promise((r) => setTimeout(r, 150));
    if (Math.abs(scrollY - y0) >= 1) moved = true;
    if (Math.abs(scrollY - last) < 1) still++; else still = 0; last = scrollY;
    if (moved ? still >= 4 : (n >= 9 && atRest()) || n >= 33) break;
  }
  const out = { sec, top: sec >= 0 ? Math.round(secs[sec].getBoundingClientRect().top) : null, y: Math.round(scrollY) };
  history.replaceState(null, '', location.pathname + location.search); window.scrollTo({ top: 0, behavior: 'instant' });
  return out;
}
/** Runs IN a page: taps control i (a summary or an aria-expanded button); returns its state and its section height. */
export async function tapControl({ i, built, tap }) {
  const secs = built
    ? [...document.querySelectorAll('section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections') && !e.parentElement.closest('section[data-section-id]'))
    : [...document.querySelectorAll('section')].filter((e) => !e.parentElement.closest('section') && !e.closest('header, footer'));
  const x = document.querySelector(`[data-rv-c="${i}"]`); if (!x) return null;
  if (tap) { x.click(); await new Promise((r) => setTimeout(r, 900)); }
  let open = x.tagName === 'SUMMARY' ? !!x.parentElement.open : x.getAttribute('aria-expanded') === 'true';
  const pid = x.getAttribute('aria-controls'); const panel = pid ? document.getElementById(pid) : null;
  if (!open && panel && panel.getBoundingClientRect().height > 4 && getComputedStyle(panel).visibility !== 'hidden' && getComputedStyle(panel).display !== 'none') open = true;
  const s = secs.find((z) => z.contains(x));
  return { open, h: s ? Math.round(s.getBoundingClientRect().height) : 0 };
}

/** The click results of one page: anchors [{ k, text, id, from, sec, top }], controls [{ k, text, sec, opens, closes, grow }]. */
async function clickAll(T, built) {
  const { anchors, controls } = await T.evaluate(clickables, { built });
  const A = [];
  for (const a of anchors) A.push({ ...a, ...(await T.evaluate(tapAnchor, { i: a.i, built })) });
  const C = [];
  for (const c of controls) {
    const s0 = await T.evaluate(tapControl, { i: c.i, built, tap: false }); const s1 = await T.evaluate(tapControl, { i: c.i, built, tap: true }); const s2 = await T.evaluate(tapControl, { i: c.i, built, tap: true });
    if (!s0 || !s1 || !s2) continue;
    C.push({ ...c, opens: s1.open !== s0.open || Math.abs(s1.h - s0.h) > 4, closes: s2.open === s0.open && Math.abs(s2.h - s0.h) <= 4, grow: s1.h - s0.h });
  }
  return { A, C };
}

const scrollAll = (T) => T.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } scrollTo(0, 0); await new Promise((r) => setTimeout(r, 700)); });

// ---------- the run ----------
// ---------------------------------------------------------------- LINE BREAKS AT 1000 (owner 15 Dec 2026, rule F2)
// "Full checks at 1440 and 390. At 1000, check one thing only: does a text or button break onto a second line when it
// fits on one line at 1440? Nothing else at 1000." The built page is read at 1440 and at 1000; a text line (heading,
// paragraph, list line, label) or a button label that is ONE line at 1440 and 2+ lines at 1000 is an OFF line.
export const BREAK_WIDTH = 1000;

/** In the page: every text line and button label of every page section (header / footer left out; the same sections as
 *  design-match measureSections built): { sections: [{ n, y, h, units: [{ key, kind, words, lines }] }] }. */
export function lineBreakUnits() {
  const secs = [...document.querySelectorAll('section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections') && !e.parentElement.closest('section[data-section-id]'));
  const linesOf = (el) => { const r = document.createRange(); r.selectNodeContents(el); const tops = [];
    for (const b of r.getClientRects()) { if (b.width < 1 || b.height < 1) continue; if (!tops.some((y) => Math.abs(y - b.top) < Math.max(4, b.height / 2))) tops.push(b.top); } return tops.length; };
  const seen = new Map();
  return { sections: secs.map((s, i) => { const box = s.getBoundingClientRect(); const units = [];
    const add = (kind, el) => { const words = (el.innerText ?? '').replace(/\s+/g, ' ').trim(); if (!words) return; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const base = `${i + 1}|${kind}|${words.slice(0, 80)}`; const k = (seen.get(base) ?? 0) + 1; seen.set(base, k); units.push({ key: `${base}|${k}`, kind, words: words.slice(0, 80), lines: linesOf(el) }); };
    for (const el of s.querySelectorAll('.sqs-block-html h1, .sqs-block-html h2, .sqs-block-html h3, .sqs-block-html h4, .sqs-block-html p, .sqs-block-html li, .sqs-block-html pre')) if (!el.querySelector('p, li')) add('text', el);
    for (const el of s.querySelectorAll('.sqs-block-button-element, a.sqs-button-element--primary, a.sqs-button-element--secondary, a.sqs-button-element--tertiary')) add('button', el);
    return { n: i + 1, y: Math.round(box.top + scrollY), h: Math.round(box.height), units }; }) };
}

/** The OFF lines (pure): every unit ONE line at 1440 (wide) and 2+ lines at 1000 (narrow), by section.
 *  -> [{ n, rows: [row] }] (only sections with a break). */
export function lineBreakRows(wide, narrow, width = BREAK_WIDTH) {
  const at = new Map((wide?.sections ?? []).flatMap((s) => s.units.map((u) => [u.key, u])));
  return (narrow?.sections ?? []).map((s) => ({ n: s.n, rows: s.units.filter((u) => at.get(u.key)?.lines === 1 && u.lines > 1)
    .map((u) => row(u.kind, `"${u.words}"`, '1 line at 1440', `${u.lines} lines at ${width}`, `LINE BREAK AT ${width} (less room; F2)`)) })).filter((s) => s.rows.length);
}

export async function reviewPage({ site, clientId, page, pathArg, password, widths = [1440, 390], breakWidth = BREAK_WIDTH, out }) {
  const t0 = Date.now();
  const require = createRequire(path.join(ROOT, 'package.json'));
  const { chromium } = require('playwright-core');
  const { DATA } = await import('../server/util.js');
  const { designFileFor } = await import('./design-file.mjs');
  const { unlock, signedInView, settlePage, stitchFrame, finishDir, pageAddress } = await import('./finish-page.mjs');
  // W5a (3 Dec 2026): a page made from a block list is found at its own address (as the finish check does)
  const { pageDesignFile } = await import('./design-file.mjs');
  const designNow = (() => { try { return fs.readFileSync(pageDesignFile(path.join(DATA, 'clients', clientId, 'design'), page), 'utf8'); } catch { return ''; } })();
  const origin = new URL(site).origin; const urlPath = pageAddress(page, designNow, pathArg); const url = `${origin}/${urlPath}`;
  const dir = out ?? finishDir(clientId); const sheetFile = path.join(dir, `${page}-review-sheet.md`); const cropDir = path.join(dir, `${page}-review-crops`);
  fs.mkdirSync(cropDir, { recursive: true });
  for (const f of fs.readdirSync(cropDir)) if (/\.(jpg|html)$/.test(f)) fs.rmSync(path.join(cropDir, f));
  const designFile = await designFileFor(clientId, page); const designUrl = pathToFileURL(designFile).href;
  // the approved FREE design (never a list drawing), read for its link underlines when the sheet's design is the drawing
  const freeFile = await (async () => {
    try {
      const { originalDesignFile, LIST_MARK } = await import('../scripts/design-vs-built.mjs');
      const f = originalDesignFile(path.join(DATA, 'clients', clientId, 'design'), page);
      if (!f || path.resolve(f) === path.resolve(designFile) || LIST_MARK.test(fs.readFileSync(f, 'utf8'))) return null;
      return f;
    } catch { return null; }
  })();
  const accFile = path.join(DATA, 'clients', clientId, 'pages', 'finish', 'accepted.json');
  const accList = fs.existsSync(accFile) ? JSON.parse(fs.readFileSync(accFile, 'utf8')) : [];
  const say = (s) => console.log(`${new Date().toTimeString().slice(0, 8)} ${s}`);
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const blocks = []; const notes = []; let code = null; let mode = 'visitor'; const whole = []; let sv = null; let wideUnits = null;
  try {
    const statPage = await browser.newPage(); const statsOf = photoStatsMaker(statPage);
    const bctx = await browser.newContext({ viewport: { width: widths[0], height: 900 } });
    for (const width of widths) {
      const phone = width < 600; const H = phone ? 844 : 900;
      // the DESIGN at this width, in its own page
      const dctx = await browser.newContext({ viewport: { width, height: H }, isMobile: phone, hasTouch: phone });
      const dt = await dctx.newPage(); await dt.goto(designUrl, { waitUntil: 'load', timeout: 120000 }); await dt.waitForTimeout(1200); await scrollAll(dt);
      const D = await dt.evaluate(measureSections, { built: false, allLines: true });
      mergeCssListParts(D.sections, await dt.evaluate(cssListParts, { built: false }));
      if (freeFile) {
        const ft = await dctx.newPage();
        try {
          await ft.goto(pathToFileURL(freeFile).href, { waitUntil: 'load', timeout: 120000 }); await ft.waitForTimeout(800);
          const F = await ft.evaluate(measureSections, { built: false });
          const n = takeFreeUnderlines(D.sections, F.sections);
          if (n) notes.push(`${width}px: ${n} link / text underline(s) taken from the approved free design ${path.basename(freeFile)} (the drawing draws default link underlines)`);
        } catch (e) { notes.push(`${width}px: the free design's underlines were not read (${String(e.message).split('\n')[0].slice(0, 120)}); UNDERLINE lines follow the drawing`); } finally { await ft.close().catch(() => {}); }
      }
      // the design is a static page: one full-page picture (a stitch canvas in the phone context would lay out at 980px)
      const dShot = await dt.screenshot({ fullPage: true, type: 'jpeg', quality: 70 });
      const dClicks = await clickAll(dt, false);
      const D2 = D.sections.some((x) => x.ctl) ? await dt.evaluate(openDesignControls).then(() => dt.waitForTimeout(600)).then(() => dt.evaluate(measureSections, { built: false })) : null;
      await dctx.close();
      // the BUILT page as a visitor (or signed in: a private site)
      let T; let view;
      if (!sv) {
        const p = await bctx.newPage(); await p.setViewportSize({ width, height: H });
        await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 });
        const lock = await unlock(p, url, password);
        if (lock === 'private') { await p.close(); mode = 'signed in: private site'; sv = await signedInView(url, { width }); T = sv.frame; view = sv.view; }
        else { if (lock === 'unlocked') mode = 'visitor, password typed'; T = p; view = p; }
      } else { await sv.setWidth(width); T = sv.frame; view = sv.view; }
      await settlePage(T); await scrollAll(T);
      await T.waitForFunction(picturesLoaded, null, { timeout: 25000 }).catch(() => {});
      const B = await T.evaluate(measureSections, { built: true, allLines: true });
      { const n = mergeCssListParts(B.sections, await T.evaluate(cssListParts, { built: true })); if (n.texts || n.lines) notes.push(`${width}px: ${n.texts} list number(s) and ${n.lines} list rule(s) drawn by the site's CSS (li ::before / borders) read on the built page`); }
      const bShot = await stitchFrame(view, T, { quality: 70 });
      const bClicks = await clickAll(T, true);
      const pair = pairSections(D.sections, B.sections);
      for (const p of [...D.sections, ...B.sections].flatMap((s) => s.photos ?? [])) if (p.src) p.pc = await statsOf(p.src, p.crop);
      const headerAdd = B.header.overlay && !D.header.overlay ? D.header.h : 0;
      // the gate's own items (design-match), per section
      const items = [...backgroundItems(D.sections, B.sections, pair, width), ...spaceItems(D.sections, B.sections, pair, width, { headerAdd, builtOverlay: B.header.overlay }), ...detailItems(D.sections, B.sections, pair, width, { headerAdd })];
      if (D2 && B.sections.some((x) => x.ctl)) {
        await T.evaluate(toggleBuiltControls, 'open'); await view.waitForTimeout(1500);
        const B2 = await T.evaluate(measureSections, { built: true });
        await T.evaluate(toggleBuiltControls, 'close'); await view.waitForTimeout(1500);
        const stuck = await T.evaluate(stillOpenControls);
        items.push(...openStateItems(D2, B2, width, { headerAdd, closedItems: items, stuck }));
      }
      if (breakWidth && width === Math.max(...widths)) wideUnits = await T.evaluate(lineBreakUnits).catch(() => null);
      if (width === Math.max(...widths)) {
        code = codeItems(B.sections, { ownerCoded: ownerCodedOf(accList, page) });
        items.push(...code.items);
      }
      const clicks = [...anchorRows(dClicks.A, bClicks.A, pair), ...controlRows(dClicks.C, bClicks.C, pair)];
      const wb = [];
      B.sections.forEach((b, i) => {
        const d = D.sections[pair[i]];
        const rows = d ? sectionSheet(d, b, width, { add: i === 0 && pair[i] === 0 ? headerAdd : 0 }) : [row('missing', 'section', '(no matching design section)', `${b.h}px tall`, 'NOT IN THE DESIGN')];
        if (code && width === Math.max(...widths)) { const c = code.per.find((x) => x.n === i + 1); if (c) rows.push(row('code', 'code share of the section', '-', `${c.pct}%${c.owner ? ' (owner named it coded)' : ''}`, null)); }
        rows.push(...items.filter((t) => itemSection(t) === i + 1 && !GATE_SHOWN.test(t)).map((t) => row('gate', t.replace(/^(\S+(?: \S+)?) \d+px s\d+ "[^"]*":?\s*/, '$1: ').slice(0, 260), '', '', 'see What')));
        rows.push(...clicks.filter((c) => c.sec === i).map((c) => c.r));
        wb.push({ n: i + 1, label: b.label, width, rows, b, d });
      });
      // design parts with no built section, page-wide gate items, controls of the design with no built twin
      D.sections.forEach((d, j) => { if (!pair.includes(j)) wb.push({ n: `-design ${j + 1}`, label: d.label, width, rows: [row('missing', 'design section', `${d.h}px tall`, 'no built section has its words', 'MISSING')], d }); });
      const loose = [...items.filter((t) => !itemSection(t)).map((t) => row('gate', t.slice(0, 260), '', '', 'see What')), ...clicks.filter((c) => c.sec < 0).map((c) => c.r)];
      if (loose.length) wb.push({ n: 0, label: 'the whole page', width, rows: loose });
      // pictures: crops of the sections with an OFF line, and one whole page per width (design | built)
      const shots = { d: path.join(cropDir, `_design-${width}.jpg`), b: path.join(cropDir, `_built-${width}.jpg`) };
      fs.writeFileSync(shots.d, dShot); fs.writeFileSync(shots.b, bShot);
      const S = phone ? 0.75 : 0.4; const W = Math.round(width * S);
      const box = (img, y, h, title) => `<div><div class="t">${title}</div><div style="position:relative;overflow:hidden;width:${W}px;height:${Math.round(h * S)}px"><img src="${img}" style="position:absolute;left:0;top:${-Math.round(y * S)}px;width:${W}px"></div></div>`;
      const want = wb.filter((x) => x.rows.some((r) => r.off) && (x.b || x.d));
      const html = ['<html><head><style>body{margin:0;background:#333;font:12px sans-serif;color:#fff}.c{display:inline-flex;gap:8px;padding:4px;align-items:flex-start}.t{padding:2px 0}</style></head><body>'];
      want.forEach((x, n) => { const cap = 2600; html.push(`<div class="c" id="c${n}">${x.d ? box(path.basename(shots.d), x.d.y, Math.min(x.d.h, cap), `DESIGN s${pair[x.n - 1] >= 0 && x.b ? pair[x.n - 1] + 1 : String(x.n).replace('-design ', '')} ${width}`) : ''}${x.b ? box(path.basename(shots.b), x.b.y, Math.min(x.b.h, cap), `BUILT s${x.n} ${width}`) : ''}</div><br>`); });
      const WS = phone ? 0.5 : 0.22; const WW = Math.round(width * WS);
      html.push(`<div class="c" id="whole"><div><div class="t">DESIGN ${width}</div><img src="${path.basename(shots.d)}" style="width:${WW}px"></div><div><div class="t">BUILT ${width}</div><img src="${path.basename(shots.b)}" style="width:${WW}px"></div></div></body></html>`);
      const hf = path.join(cropDir, `_crops-${width}.html`); fs.writeFileSync(hf, html.join(''));
      const cp = await browser.newPage({ viewport: { width: Math.max(1200, W * 2 + 40), height: 900 } });
      await cp.goto(pathToFileURL(hf).href, { waitUntil: 'load' });
      for (let n = 0; n < want.length; n++) { const f = path.join(cropDir, `s${want[n].n}-${width}.jpg`.replace(/ /g, '')); await cp.locator(`#c${n}`).screenshot({ path: f, type: 'jpeg', quality: 70 }); want[n].crop = f; }
      const wf = path.join(cropDir, `whole-${width}.jpg`); await cp.locator('#whole').screenshot({ path: wf, type: 'jpeg', quality: 65 }); whole.push(wf);
      await cp.close();
      for (const f of [shots.d, shots.b, hf]) fs.rmSync(f, { force: true });
      for (const x of wb) { delete x.b; delete x.d; }
      blocks.push(...wb);
      if (!sv) await T.close?.().catch(() => {});
      say(`${width}px: ${B.sections.length} built section(s), ${D.sections.length} design; ${wb.reduce((n, x) => n + x.rows.filter((r) => r.off).length, 0)} OFF line(s); ${bClicks.A.length} anchor(s), ${bClicks.C.length} control(s) clicked`);
    }
    // LINE BREAKS AT 1000 (owner 15 Dec 2026, F2): only the built page, only one question per text / button
    if (breakWidth && wideUnits) {
      let T; let view; let p = null;
      if (sv) { await sv.setWidth(breakWidth); T = sv.frame; view = sv.view; }
      else { p = await bctx.newPage(); await p.setViewportSize({ width: breakWidth, height: 900 }); await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 120000 }); await unlock(p, url, password); T = p; view = p; }
      await settlePage(T); await scrollAll(T);
      const narrow = await T.evaluate(lineBreakUnits);
      const found = lineBreakRows(wideUnits, narrow, breakWidth);
      const shot = await stitchFrame(view, T, { quality: 70 });
      const wf = path.join(cropDir, `whole-${breakWidth}.jpg`); fs.writeFileSync(wf, shot); whole.push(wf);
      for (const s of found) blocks.push({ n: s.n, label: `line breaks only`, width: breakWidth, rows: s.rows, crop: wf });
      notes.push(`${breakWidth}px: line breaks ONLY (owner 15 Dec 2026, F2): ${found.reduce((n, s) => n + s.rows.length, 0)} text(s) / button(s) on one line at 1440 break onto 2+ lines here; picture ${path.basename(wf)}`);
      say(`${breakWidth}px: ${found.reduce((n, s) => n + s.rows.length, 0)} line break(s) (one line at 1440)`);
      await p?.close().catch(() => {});
    }
  } finally { await sv?.close(); await browser.close().catch(() => {}); }
  const order = [...widths, breakWidth];
  blocks.sort((p, z) => Number(String(p.n).replace(/\D/g, '') || 0) - Number(String(z.n).replace(/\D/g, '') || 0) || order.indexOf(p.width) - order.indexOf(z.width));
  // the tables of one section, widths side by side in the order given; sections in page order
  const seconds = Math.round((Date.now() - t0) / 1000);
  const md = renderSheet({ page, url, designFile, mode, started: new Date(t0).toISOString(), seconds, widths: breakWidth && wideUnits ? [...widths, `${breakWidth} (line breaks only)`] : widths, code, blocks, whole, notes });
  fs.writeFileSync(sheetFile, md);
  return { sheetFile, cropDir, seconds, off: blocks.reduce((n, x) => n + x.rows.filter((r) => r.off).length, 0), crops: blocks.filter((x) => x.crop).map((x) => x.crop), whole };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : undefined; };
  const pathArg = opt('--path'); const password = opt('--password') ?? process.env.SITE_PASSWORD ?? '123'; const out = opt('--out');
  const widths = (opt('--widths') ?? '1440,390').split(',').map(Number).filter(Boolean);
  const [site, clientId, page] = args;
  if (!site || !clientId || !page) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(6, 8).join('\n')); process.exit(2); }
  // CHECK QUEUE (plan A, owner 16 Dec 2026): in an AI session of a queue card the sheet is made by scripts/check-queue.mjs
  if (process.env.CHECK_QUEUE_ONLY && !process.env.CHECK_QUEUE_RUNNER && !out) { console.log('REFUSED (check queue, owner 16 Dec 2026): this site\'s review sheets are made by scripts/check-queue.mjs, not in an AI session. Read the sheet your line names, or mark your line DONE: the queue makes it after. Nothing was done.'); process.exit(3); }
  reviewPage({ site, clientId, page, pathArg, password, widths, out: out ? path.resolve(out) : undefined })
    .then((r) => { console.log(`REVIEW SHEET ${r.sheetFile}\nOFF lines: ${r.off}\nCROPS ${r.crops.length}: ${r.crops.join(', ') || '-'}\nWHOLE ${r.whole.join(', ')}\nTIME ${r.seconds}s`); })
    .catch((e) => { console.log(`REVIEW PAGE DID NOT RUN: ${e.message}`); process.exit(2); });
}
