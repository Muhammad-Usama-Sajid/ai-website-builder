// READ A LIVE PAGE BACK INTO ITS GRID PAGE AND LIST (owner, Q-P4-LIVE-BACK, 11 Dec 2026: "build now"). The owner edits
// pages by hand in Squarespace; a list older than the live page makes change-only STOP (live-seen.mjs, Phase 4). This
// reads the LIVE page (read-only: one GET of its page data, nothing is ever saved on the site) and makes its list and
// grid page again, so the list equals the live page, the stop is cleared and change-only works on that page again.
//
// EXACT OR NOTHING: the list is made in the list's own fields (kinds, places, layers, Align, hidden on a device, Scale /
// offset / opacity as design + mdesign, text styles and words, buttons, shapes, photos, forms, Scheduling, section rows,
// theme, anchor, photo, overlay). A stored setting the list has no field for (an animation, a shadow, a form's button
// alignment, a section's height setting ...) rides in the block's / section's "keep" (merged UNDER the list's own
// fields by the builder, so a later grid-page change still wins). Then the list is built IN MEMORY with the builder's
// own code (build-from-layout jobFor + layout-changes applyLayoutChanges + change-only changeOnlySpec) on a copy of the
// live page: every block must come out the SAME (content and place) and every section setting equal. Anything else is
// a fault: nothing is written (the website chat keeps the Phase 4 stop; the fault names what the tool cannot read yet).
//
//   SQSP_SITE_URL=<site> node squarespace/live-back.mjs <clientId> <page> [--doc <page data.json>] [--write | --check]
//     without --write: reads, makes the list in memory, proves it exact, prints the result (nothing written anywhere)
//     --write: backs up the grid page, list, site.json and the edits log, writes the grid page (the starter page of
//              grid-design.mjs from this list), converts it with html-to-layout.mjs --write (the stamped list), proves
//              the converted list is the same list and exact again, then writes the live record (the stop is cleared)
//     --check: is the list on disk still the live page? (the builder's change-only code + the Phase 4 stop; read only)
//     --doc: a page data file read before (restore-page-data.mjs save), instead of the GET (tests, a slow site)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { canon, gridSections } from './page-data-blocks.mjs';
import { withoutIds, changeOnlySpec } from './change-only.mjs';
import { applyLayoutChanges, toLines } from './layout-changes.mjs';
import { expandPage, textHtml, PALETTE, normalTextHtml, codeHtml, accordionBodyHtml, strokeValue } from './layout-list.mjs';
export { mergeUnder } from './layout-list.mjs';
import { nativeWrap } from './recipes/native-text.mjs';
import { transformSig, declaredSig } from './design-options.mjs';
import { nativeColor } from './recipes/section-parts.mjs';
import { alignOf } from './layout-list.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const kindOf = (g) => String(g.content?.value?.definitionName ?? '').replace('website.components.', '');
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const short = (v) => String(JSON.stringify(v) ?? 'undefined').slice(0, 90);

// ------------------------------------------------------------------ texts
const TEXT_EL = /<(h[1-4]|p|pre|ul|ol)\b([^>]*)>/y;
const styleOf = (tag, attrs) => (/^h[1-4]$/.test(tag) ? tag : tag === 'pre' ? 'mono' : /\bclass="[^"]*sqsrte-large/.test(attrs) ? 'p1' : /\bclass="[^"]*sqsrte-small/.test(attrs) ? 'p3' : 'p2');
const alignIn = (attrs) => /\bstyle="[^"]*text-align:\s*(left|center|right)/.exec(attrs)?.[1] ?? '';
/** The top-level text elements of a stored text html (pure): [{ tag, attrs, inner, whole }] or null (not native). */
export function textElements(html) {
  const h = String(html ?? ''); const out = []; let i = 0;
  while (i < h.length) {
    TEXT_EL.lastIndex = i; const m = TEXT_EL.exec(h); if (!m) return null;
    const close = h.indexOf(`</${m[1]}>`, i + m[0].length); if (close < 0) return null;
    out.push({ tag: m[1], attrs: m[2], inner: h.slice(i + m[0].length, close), whole: h.slice(i, close + m[1].length + 3) });
    i = close + m[1].length + 3;
  }
  return out;
}
/** A stored text html -> the list's text fields (pure): { fields } or { why }. The fields give EXACTLY this html back
 *  (layout-list.mjs textHtml); colour words stay Squarespace's own palette spans inside the words. */
export function textFieldsOf(html) {
  let h = normalTextHtml(html); let scale = false;
  const sc = /^<div class="sqsrte-scaled-text-container"><span class="sqsrte-scaled-text">([\s\S]*)<\/span><\/div>$/.exec(h);
  if (sc) { scale = true; h = sc[1]; }
  const els = textElements(h);
  if (!els?.length) return { why: `a text that is not one of the native text styles (${short(h)})` };
  const one = (e) => {
    const style = styleOf(e.tag, e.attrs); const align = alignIn(e.attrs);
    if (style === 'mono') { const c = /^<code>([\s\S]*)<\/code>$/.exec(e.inner); if (!c) return null; return { style, align, words: c[1] }; }
    return { style, align, words: e.inner };
  };
  let f;
  if (els.length === 1 && /^(ul|ol)$/.test(els[0].tag)) {
    const lis = [...els[0].inner.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => textElements(m[1]));
    if (!lis.length || lis.some((x) => x?.length !== 1 || x[0].tag !== 'p')) return { why: 'a list whose points are not one paragraph each' };
    const pts = lis.map((x) => one(x[0]));
    if (new Set(pts.map((p) => `${p.style}|${p.align}`)).size !== 1) return { why: 'a list whose points have different styles or alignment' };
    f = { style: pts[0].style, items: pts.map((p) => p.words), ...(els[0].tag === 'ol' ? { ordered: true } : {}), ...(pts[0].align ? { align: pts[0].align } : {}) };
  } else if (els.length === 1) {
    const p = one(els[0]); if (!p) return { why: 'a Monospace text without its <code>' };
    f = { style: p.style, words: p.words, ...(p.align ? { align: p.align } : {}), ...(scale ? { scale: true } : {}) };
  } else {
    if (scale) return { why: 'Scale text around more than one paragraph' };
    const ps = els.map(one); if (ps.some((p) => !p)) return { why: 'a list or a Monospace without <code> among other paragraphs' };
    if (new Set(ps.map((p) => p.align)).size !== 1) return { why: 'paragraphs with different alignment in one text block' };
    f = { style: ps[0].style, parts: ps.map((p) => ({ style: p.style, words: p.words })), ...(ps[0].align ? { align: ps[0].align } : {}) };
  }
  const back = textHtml(f);
  // typed in the editor: the same html in the editor's own spacing = "stored" (the exact html, layout-list.mjs textHtml)
  if (back !== String(html) && back === normalTextHtml(html)) f.stored = String(html);
  if (textHtml(f) !== String(html)) return { why: `the text is not in the native form the list writes (live ${short(html)} | list ${short(back)})` };
  return { fields: f };
}

// ------------------------------------------------------------------ code parts
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A code part's vars from a live code block's html (pure): the part file's {{name}} / {{name|default}} places read
 *  out of the html; {} = the part with no vars (or all at their defaults); null = not this part. Proved by making the
 *  html again with layout-list.mjs codeHtml. */
export function codeVarsOf(partText, html) {
  const t = String(partText ?? ''); const h = String(html ?? ''); const re = /\{\{\s*([a-zA-Z][\w-]*)\s*(?:\|\s*([^}]*?)\s*)?\}\}/g;
  const names = []; let src = '^'; let at = 0; let m;
  while ((m = re.exec(t))) { src += `${reEsc(t.slice(at, m.index))}([^<>"]*?)`; names.push({ k: m[1], dflt: m[2] }); at = m.index + m[0].length; }
  const got = new RegExp(`${src}${reEsc(t.slice(at))}$`).exec(h);
  if (!got) return null;
  const un = (x) => x.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  const vars = {};
  for (const [i, n] of names.entries()) { const val = un(got[i + 1]); if (n.k in vars && vars[n.k] !== val) return null; if (n.dflt == null || val !== n.dflt) vars[n.k] = val; }
  try { return codeHtml(t, vars) === h ? vars : null; } catch { return null; }
}

// ------------------------------------------------------------------ design (transforms)
const num = (x, d) => (typeof x?.value === 'number' ? x.value : d);
/** One stored transform -> its design values (pure): only what differs from neutral. */
export function designOfTransform(t) {
  if (!isObj(t)) return {};
  const d = {};
  const ox = num(t.offset?.x, 0); const oy = num(t.offset?.y, 0); if (ox || oy) d.offset = [ox, oy];
  const op = num(t.opacity, 100); if (op !== 100) d.opacity = op;
  const ax = num(t.origin?.x, 50); const ay = num(t.origin?.y, 50); if (ax !== 50 || ay !== 50) d.anchor = [ax, ay];
  const rot = num(t.rotation?.z, 0); if (rot) d.rotate = rot;
  const sx = num(t.scale?.x, 100); const sy = num(t.scale?.y, 100); if (sx !== 100 || sy !== 100) d.scale = sx === sy ? sx : [sx, sy];
  const kx = num(t.skew?.x, 0); const ky = num(t.skew?.y, 0); if (kx || ky) d.skew = kx === ky ? kx : [kx, ky];
  return d;
}
/** A block value's desktop + phone transforms -> { design, mdesign } (pure); mdesign = only what the phone changes. */
export function designsOf(v) {
  const d = designOfTransform(v?.transforms);
  const pt = v?.breakpointOverrides?.system_mobile?.transforms;
  const out = {}; if (Object.keys(d).length) out.design = d;
  // a phone override of the WHOLE transform = mdesign; a partial one (e.g. an opacity alone, as the editor stores it) is
  // kept as it is (keepOf; only while the save's transform check sees the same as the list declares)
  if (isObj(pt) && ['offset', 'opacity', 'origin', 'rotation', 'scale', 'skew'].every((k) => k in pt)) {
    const m = designOfTransform(pt); const md = {};
    for (const k of new Set([...Object.keys(d), ...Object.keys(m)])) if (!same(d[k], m[k])) md[k] = m[k] ?? NEUTRAL[k];
    out.mdesign = md;
  }
  return out;
}
const NEUTRAL = { offset: [0, 0], opacity: 100, anchor: [50, 50], rotate: 0, scale: 100, skew: 0 };

// ------------------------------------------------------------------ colours
const colourName = (c) => (c?.type === 'SITE_PALETTE_COLOR' && PALETTE.includes(c.sitePaletteColor?.colorName) ? c.sitePaletteColor.colorName : null);
const alphaOf = (c) => (c?.type === 'CUSTOM_COLOR' ? c.customColor?.hslaValue?.alpha ?? 1 : c?.sitePaletteColor?.alphaModifier ?? 1);
/** HSL (0-360, 0-1, 0-1) -> #RRGGBB (pure). */
export function hexOfHsl(h, s, l) {
  const f = (n) => { const k = (n + h / 30) % 12; const a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}
/** A stored colour -> the list's colour (pure): a site colour name (alpha 1), a #RRGGBB (a custom colour at alpha 1 that
 *  the builder's own nativeColor makes again exactly), "theme" (the colour follows the section theme), or null. */
export function listColourOf(c) {
  if (c?.type === 'THEME_COLOR') return 'theme';
  const name = colourName(c); if (name) return alphaOf(c) === 1 ? name : null;
  const v = c?.type === 'CUSTOM_COLOR' ? c.customColor?.hslaValue : null; if (!v || (v.alpha ?? 1) !== 1) return null;
  const hex = hexOfHsl(v.hue, v.saturation, v.lightness);
  return same(nativeColor(hex), c) ? hex : null;
}
/** A SEE-THROUGH CUSTOM LINE COLOUR (20 Dec 2026, Northwind 2 Home s9: the owner's hand-made frame line rgb at 15%):
 *  -> { color: '#RRGGBB', alpha } when the builder's own strokeValue writes exactly the same colour again, else null (pure). */
export function seeThroughStroke(st) {
  const v = st?.color?.type === 'CUSTOM_COLOR' ? st.color.customColor?.hslaValue : null;
  if (!v || !((v.alpha ?? 1) < 1) || !((v.alpha ?? 1) > 0)) return null;
  const cand = { color: hexOfHsl(v.hue, v.saturation, v.lightness), alpha: v.alpha };
  return same(strokeValue({ ...cand, w: 1 }, nativeColor).color, st.color) ? cand : null;
}
const radiusOf = (r) => { if (!isObj(r)) return undefined; const v = ['topLeft', 'topRight', 'bottomRight', 'bottomLeft'].map((k) => num(r[k], 0)); return v.every((x) => x === v[0]) ? (v[0] || undefined) : v; };
const padOf = (p) => { if (!isObj(p)) return null; const v = ['top', 'right', 'bottom', 'left'].map((k) => num(p[k], 0)); return v.every((x) => x === v[0]) ? v[0] : null; };

// ------------------------------------------------------------------ blocks
/**
 * One live block (a gridContents entry) -> one list block in the list's own fields (pure). ctx = { imgName(id) -> name
 * | null, formName(id) -> name | null, codeParts: [{ name, html }] }. -> { block } or { why } (the tool cannot read it).
 * The fields the list has no place for are found later by the exact check (keepOf).
 */
export function blockOf(g, ctx = {}) {
  const k = kindOf(g); const v = g.content?.value?.value ?? {}; const L = g.layout ?? {}; const D = L.desktop ?? {}; const M = L.mobile ?? {};
  const d = toLines(D); const m = toLines(M);
  if (!d || !m) return { why: `${k} without a desktop or phone place` };
  const z = D.zIndex ?? 30;
  if ((M.zIndex ?? 30) !== z) return { why: `${k}: another layer on the phone (${M.zIndex}) than on desktop (${D.zIndex}): the list has one layer` };
  const b = { type: null, d, m, ...(z !== 30 ? { z } : {}) };
  const va = { d: D.verticalAlignment, m: M.verticalAlignment }; // (set after the kind: only an Align that is not its default)
  if (D.visible === false) b.dvis = false;
  if (M.visible === false) b.mvis = false;
  const pin = [D, M].map((x) => x.stickyScroll?.enabled === true); if (pin[0] !== pin[1]) return { why: `${k}: pinned on one device only` };
  if (pin[0]) b.pin = true;
  const lock = [D, M].map((x) => x.isLocked === true); if (lock[0] !== lock[1]) return { why: `${k}: locked on one device only` };
  if (lock[0]) b.lock = true;
  Object.assign(b, designsOf(v));
  if (k === 'html') {
    const t = textFieldsOf(v.html); if (t.why) return { why: t.why };
    b.type = 'text'; Object.assign(b, t.fields);
    const cs = v.containerStyles;
    if (cs?.backgroundEnabled) {
      const fill = listColourOf(cs.backgroundColor); const pd = padOf(cs.padding); const pm = padOf(v.breakpointOverrides?.system_mobile?.containerStyles?.padding);
      if (!fill || fill === 'theme' || pd == null) return { why: 'a text card whose colour is not a site / custom colour or whose padding differs per side' };
      b.card = { fill, ...(radiusOf(cs.borderRadii) ? { radius: radiusOf(cs.borderRadii) } : {}), pad: { d: pd, m: pm ?? pd } };
      // a NAMED PILL VARIANT (15 Dec 2026): its name is only in the page CSS the build wrote (ctx.pillOf = block id -> name)
      { const n = ctx.pillOf?.(String(g.content?.value?.id ?? '')); if (n) b.pill = n; }
    }
  } else if (k === 'button') {
    const style = { medium: 'primary', large: 'secondary', small: 'tertiary' }[v.buttonSize];
    if (!style) return { why: `a button of size "${v.buttonSize}"` };
    Object.assign(b, { type: 'button', text: String(v.buttonText ?? ''), href: String(v.buttonLink ?? ''), style });
    if (v.buttonAlignment) b.align = v.buttonAlignment;
    if (typeof v.containerStyles?.stretchedToFill === 'boolean') b.fill = v.containerStyles.stretchedToFill;
    // the phone Fill only when it differs from the desktop's (the phone takes the desktop Fill; the converter writes it the
    // same way: html-to-layout keeps mfill only when it differs). Before, Fill on at both widths never round-tripped
    // (Brightleaf Portfolio 19 Dec 2026: "the converted list is not the read-back list", s5 wanted mfill true).
    const mf = v.breakpointOverrides?.system_mobile?.containerStyles?.stretchedToFill; if (typeof mf === 'boolean' && mf !== (b.fill ?? false)) b.mfill = mf;
  } else if (k === 'horizontalrule') b.type = 'line';
  else if (k === 'shape') {
    const bc = v.backgroundColor; const fa = alphaOf(bc);
    // a see-through fill (list fillAlpha, 15 Dec 2026): the same colour at alpha 1 + its alpha
    const opaque = fa > 0 && fa < 1 && bc?.type !== 'THEME_COLOR' ? (bc.type === 'CUSTOM_COLOR' ? { ...bc, customColor: { ...bc.customColor, hslaValue: { ...bc.customColor.hslaValue, alpha: 1 } } } : { ...bc, sitePaletteColor: { ...bc.sitePaletteColor, alphaModifier: 1 } }) : null;
    const fill = colourName(bc) === 'white' && fa === 0 ? 'none' : listColourOf(opaque ?? bc);
    if (!fill) return { why: `a shape colour the list cannot hold (${short(v.backgroundColor)})` };
    Object.assign(b, { type: 'shape', fill, ...(opaque ? { fillAlpha: fa } : {}) });
    if (v.shape && v.shape !== 'rectangle') b.outline = v.shape;
    if (b.outline !== 'circle' && radiusOf(v.borderRadii)) b.radius = radiusOf(v.borderRadii);
    const st = v.containerStyles?.stroke;
    if (st && st.style && st.style !== 'none') {
      const seeThrough = seeThroughStroke(st);
      const c = seeThrough ? seeThrough.color : colourName(st.color) ?? listColourOf(st.color); if (!c || c === 'theme') return { why: `a shape line colour the list cannot hold (${short(st.color)})` };
      // (as the converter writes it: a #hex line always with its alpha; a site colour with its alpha only when not 1)
      b.stroke = seeThrough ? { ...seeThrough, w: num(st.thickness, 1) } : { color: c, ...(!colourName(st.color) ? { alpha: 1 } : alphaOf(st.color) !== 1 ? { alpha: alphaOf(st.color) } : {}), w: num(st.thickness, 1) };
    }
    if (typeof v.containerStyles?.stretchedToFill === 'boolean') b.stretch = v.containerStyles.stretchedToFill;
  } else if (k === 'imageFluid') {
    const img = ctx.imgName?.(v.imageId); if (!img) return { why: `a photo whose library picture ${v.imageId} has no name on this site` };
    Object.assign(b, { type: 'image', img, alt: String(v.altText ?? '') });
    if (v.stretch === false) b.fit = 'fit';
    if (v.imageCropType === 'mask' && v.imageMask) b.mask = v.imageMask; else if (radiusOf(v.borderRadii)) b.radius = radiusOf(v.borderRadii);
    if (v.imageLink === 'image' && v.linkTo) b.href = v.linkTo;
    const ov = v.imageOverlay; if (ov?.enabled) { if (colourName(ov.color) !== 'black') return { why: 'a photo overlay that is not black' }; b.overlay = Math.round(alphaOf(ov.color) * 100); }
    // a LIVE photo to the page edge (a band the build made from the approved design, or the owner's own hand edit) is
    // "bleed" there (layout-check.mjs marginFaults; Q-P2-MARGINS): the read-back gives the live page as it is (18 Dec 2026)
    const bleed = ['d', 'm'].filter((x) => Array.isArray(b[x]) && b[x === 'd' ? 'dvis' : 'mvis'] !== false && (b[x][0] <= 1 || b[x][1] >= (x === 'd' ? 27 : 11)));
    if (bleed.length) b.bleed = bleed;
  } else if (k === 'form') {
    const form = ctx.formName?.(v.formId); if (!form) return { why: `a form (${v.formId}) that is not in site.json forms` };
    Object.assign(b, { type: 'form', form });
  } else if (k === 'acuity') {
    // the site's OWN Acuity account (layout-list.mjs schedulingValue): read from the live block when site.json has none yet
    if (!Number.isInteger(v.userId) || v.userId <= 0) return { why: 'a Scheduling block without its Acuity account' };
    if (ctx.found) ctx.found.schedulingUserId = ctx.found.schedulingUserId ?? v.userId;
    if (ctx.found?.schedulingUserId !== v.userId) return { why: 'two Scheduling blocks with different Acuity accounts' };
    b.type = 'scheduling';
  }
  else if (k === 'code') {
    const hit = (ctx.codeParts ?? []).map((p) => ({ name: p.name, vars: codeVarsOf(p.html, v.html), template: /\{\{/.test(p.html) })).find((x) => x.vars);
    if (!hit) return { why: 'a code block that is not one of the look kit\'s code parts as the kit file is now (the kit file is older or newer than the live block: bring the kit part to the live code first)' };
    // a part with {{places}} always carries its vars (also {} at its defaults): html-to-layout keeps such a part file as
    // its template (without vars it would write the drawn code over the shared kit file)
    Object.assign(b, { type: 'code', part: hit.name, ...(Object.keys(hit.vars).length || hit.template ? { vars: hit.vars } : {}) });
  } else if (k === 'accordion') {
    const items = [];
    for (const it of v.accordionItems ?? []) {
      const body = /^<p style="white-space:pre-wrap;" data-rte-preserve-empty="true">([\s\S]*)<\/p>$/.exec(String(it.description ?? ''))?.[1];
      if (body == null || accordionBodyHtml(body) !== it.description) return { why: 'an accordion answer that is not one paragraph' };
      items.push({ title: String(it.title ?? ''), body });
    }
    Object.assign(b, { type: 'accordion', items });
    const tf = /^heading-([1-4])$/.exec(String(v.accordionTitleFont ?? ''))?.[1]; if (tf) b.titleStyle = `h${tf}`;
    if (v.shouldAllowMultipleOpenItems === true) b.multiple = true;
    if (v.isExpandedFirstItem === true) b.firstOpen = true;
  } else return { why: `a ${k} block (the read-back cannot read this kind yet)` };
  // as the converter writes it (html-to-layout.mjs): middle and bottom always, top only where the kind's default is not top
  for (const [dev, key] of [['d', 'dva'], ['m', 'va']]) if (va[dev] && (va[dev] !== 'top' || alignOf({ type: b.type }, dev) !== 'top')) b[key] = va[dev];
  return { block: b };
}

// ------------------------------------------------------------------ sections
/** The builder's fixed section settings (build-from-layout jobFor), the rest of a live section's styles = its keep. */
export const BUILD_STYLES = { backgroundWidth: 'background-width--full-bleed', horizontalAlignment: 'horizontal-alignment--center', verticalAlignment: 'vertical-alignment--middle', contentWidth: 'content-width--wide', customContentWidth: 50, sectionAnimation: 'none', backgroundMode: 'image', sectionHeight: 'section-height--custom', customSectionHeight: 0 };
/** One live grid section -> its list section (without blocks) (pure): { section } or { why }. */
export function sectionOf(s, ctx = {}) {
  const st = s.styles ?? {}; const gs = s.fluidEngineContext?.gridSettings ?? {}; const bp = gs.breakpointSettings ?? {};
  const sec = { theme: st.sectionTheme ?? null, rows: { d: bp.desktop?.rows, m: bp.mobile?.rows } };
  if (!Number.isInteger(sec.rows.d) || !Number.isInteger(sec.rows.m)) return { why: 'a section without its row counts' };
  const gap = num(gs.rowGap, 11); if (gap !== 11) sec.gap = gap;
  if (num(gs.columnGap, 11) !== 11) return { why: `a section with a column gap of ${num(gs.columnGap)}px (the list has none)` };
  if (!s.customId) return { why: 'a section without an anchor (the grid page always writes one)' };
  sec.anchor = s.customId;
  if (s.backgroundImageId) {
    const img = ctx.imgName?.(s.backgroundImageId); if (!img) return { why: `a section photo ${s.backgroundImageId} with no name on this site` };
    sec.background = { img, overlay: Math.round((st.imageOverlayOpacity ?? 0) * 100) };
  } else if (st.imageOverlayOpacity) return { why: 'a section overlay without a photo' };
  if (s.divider?.enabled) return { why: 'a section divider (the read-back cannot read it yet)' };
  const keep = {}; for (const [k, val] of Object.entries(st)) if (!['sectionTheme', 'imageOverlayOpacity'].includes(k) && !same(val, BUILD_STYLES[k])) keep[k] = val;
  for (const k of Object.keys(BUILD_STYLES)) if (!(k in st)) return { why: `a section without its "${k}" setting` };
  if (Object.keys(keep).length) sec.keep = { styles: keep };
  return { section: sec };
}

// ------------------------------------------------------------------ the list
/** A live page document -> its list (pure). ctx as blockOf (+ page, title). -> { list, faults } (keep not yet found). */
export function listFromLive(doc, ctx0 = {}) {
  const faults = []; const sections = []; const ctx = { ...ctx0, found: {} };
  gridSections(doc).forEach((s, i) => {
    const r = sectionOf(s, ctx); if (r.why) { faults.push(`s${i + 1}: ${r.why}`); return; }
    r.section.blocks = s.fluidEngineContext.gridContents.map((g, j) => {
      const x = blockOf(g, ctx); if (x.why) { faults.push(`s${i + 1} b${j + 1} (${String(g.content?.value?.id ?? '').slice(-6)}): ${x.why}`); return null; }
      return { key: `b${j + 1}`, ...x.block };
    }).filter(Boolean);
    sections.push(r.section);
  });
  const all = (doc.regions ?? []).flatMap((r) => r.sections ?? []);
  if (all.length !== gridSections(doc).length) faults.push(`the page has ${all.length - gridSections(doc).length} section(s) that are not grid sections (a list section, a gallery ...): the read-back reads grid sections only`);
  return { list: { about: `READ BACK from the live page by squarespace/live-back.mjs, ${new Date().toISOString().slice(0, 10)}.`, page: ctx.page, title: ctx.title ?? ctx.page, sections }, faults, found: ctx.found };
}
/** What the read-back adds to site.json (pure): the Scheduling account when the site has none yet (else it must match). */
export function siteAddsOf(site, found) {
  const adds = {}; const faults = [];
  if (found?.schedulingUserId) {
    const have = Number(site?.scheduling?.userId);
    if (!have) adds.scheduling = { ...(site?.scheduling ?? {}), userId: found.schedulingUserId };
    else if (have !== found.schedulingUserId) faults.push(`the live Scheduling block uses Acuity account ${found.schedulingUserId}, site.json says ${have}`);
  }
  return { adds, faults };
}

// ------------------------------------------------------------------ the exact check (the builder's own code)
/** Every leaf path of a value (pure). */
const leaves = (v, p = '', out = []) => { if (isObj(v) && Object.keys(v).length) { for (const [k, x] of Object.entries(v)) leaves(x, p ? `${p}.${k}` : k, out); } else out.push(p); return out; };
/** The paths the list's own fields always write (never kept: the list owns them). */
export const OWNED = ['html', 'source', 'wysiwyg', 'buttonText', 'buttonLink', 'buttonSize', 'imageId', 'altText', 'formId', 'userId', 'accordionItems'];
/** The block's value paths the builder writes from the list's own fields (pure): OWNED + the part value's leaves. */
export const ownedPaths = (part) => [...OWNED, ...leaves(part?.value ?? {}).filter(Boolean)];
const under = (p, q) => p === q || p.startsWith(`${q}.`) || q.startsWith(`${p}.`);
/** The keep of one block (pure): the parts of the live value that the build does not give, outside the owned paths.
 *  -> { keep, why: [] } (why = an owned path that differs: the list's own field does not give the live value). */
export function keepOf(live, built, owned, sig = { live: '', declared: '' }) {
  const keep = {}; const why = [];
  const walk = (lv, bv, p, into) => {
    for (const k of new Set([...Object.keys(lv ?? {}), ...Object.keys(bv ?? {})])) {
      const path = p ? `${p}.${k}` : k; const a = lv?.[k]; const b = bv?.[k];
      if (same(a, b)) continue;
      const hit = owned.filter((o) => under(o, path));
      // a transform the list's design cannot say (e.g. a phone opacity alone): kept only when the save's transform check
      // sees the same signature as the list declares (design-options.mjs transformSig / declaredSig)
      const tf = /(^|\.)transforms(\.|$)/.test(path);
      // A BLOCK MADE IN THE EDITOR (orla Home, owner's hand edits 16 Dec 2026) lacks fields the builder writes (an image's
      // title / layout / aspectRatio, a shape's backgroundEnabled, a text's textAttributes): the field stays ABSENT, kept as
      // "$drop" (layout-changes.mjs dropKept takes it out after the value is written), never added to his block
      if (a === undefined && !tf && (!hit.length || b === '')) { (into.$drop ??= []).push(k); continue; }
      if (!hit.length && !(tf && sig.live !== sig.declared)) { if (a === undefined) why.push(`${path}: the build adds ${short(b)}, the live page has none`); else into[k] = structuredClone(a); continue; }
      if (hit.some((o) => o === path || path.startsWith(`${o}.`)) || !isObj(a) || !isObj(b)) { why.push(`${path}: live ${short(a)}, the list gives ${short(b)}`); continue; }
      const sub = {}; walk(a, b, path, sub); if (Object.keys(sub).length) into[k] = sub;
    }
  };
  walk(live, built, '', keep);
  return { keep, why };
}
const SECTION_FIELDS = (s) => ({ styles: s.styles ?? null, customId: s.customId ?? null, divider: s.divider ?? null, backgroundImageId: s.backgroundImageId ?? null, grid: s.fluidEngineContext?.gridSettings ?? null });
/**
 * THE EXACT CHECK (pure but for the builder modules it imports): the list built in memory on a copy of the live page with
 * the builder's own code; every block must come out the same (content without ids, place) and every section setting
 * equal; change-only must find nothing to do. B = { jobFor, partOf } (build-from-layout.mjs); ctx = the builder's ctx.
 * -> { faults: [...], blocks: [{ s, k, live, built, part }], counts } (blocks: to find the keep).
 */
export function exactCheck(doc, list, site, B, ctx) {
  const faults = []; const x = expandPage(list, site);
  if (x.problems.length) return { faults: x.problems, blocks: [], counts: null };
  const grids = gridSections(doc);
  if (x.sections.length !== grids.length) return { faults: [`the list has ${x.sections.length} sections, the live page ${grids.length} grid sections`], blocks: [], counts: null };
  const secs = grids.map((s) => ({ id: s.id, blockIds: s.fluidEngineContext.gridContents.map((g) => String(g.content.value.id)), doc: s }));
  let job;
  try { job = B.jobFor(x, site, { step: 'all', secs, ctx, client: 'live-back', designRel: '' }); } catch (e) { return { faults: [`the builder cannot make the list: ${e.message}`], blocks: [], counts: null }; }
  const want = structuredClone(doc);
  try { applyLayoutChanges(want, job.changes); } catch (e) { return { faults: [`the builder's change cannot be applied: ${e.message}`], blocks: [], counts: null }; }
  const W = gridSections(want); const blocks = [];
  grids.forEach((s, i) => {
    const lv = s.fluidEngineContext.gridContents; const wv = W[i].fluidEngineContext.gridContents; const parts = job.changes.sections[i].add ?? [];
    if (wv.length !== lv.length) { faults.push(`s${i + 1}: the list makes ${wv.length} blocks, the live page has ${lv.length}`); return; }
    lv.forEach((g, k) => {
      const w = wv[k]; const at = `s${i + 1} b${k + 1} ${kindOf(g)}`;
      blocks.push({ s: i, k, live: g, built: w, part: parts[k], at });
      if (!same(withoutIds(g.content.value), withoutIds(w.content.value))) faults.push(`${at}: content differs`);
      // a switched-off pin (the editor writes stickyScroll { enabled: false }) is the same as none (18 Dec 2026)
      const unpinned = (l) => { const c = structuredClone(l ?? {}); for (const dev of ['desktop', 'mobile']) if (c[dev]?.stickyScroll && c[dev].stickyScroll.enabled !== true) delete c[dev].stickyScroll; return c; };
      if (!same(unpinned(g.layout), unpinned(w.layout))) for (const dev of ['desktop', 'mobile']) for (const f of new Set([...Object.keys(g.layout?.[dev] ?? {}), ...Object.keys(w.layout?.[dev] ?? {})])) if (!(f === 'stickyScroll' && g.layout?.[dev]?.[f]?.enabled !== true && w.layout?.[dev]?.[f]?.enabled !== true) && !same(g.layout?.[dev]?.[f], w.layout?.[dev]?.[f])) faults.push(`${at}: ${dev} ${f} live ${short(g.layout?.[dev]?.[f])}, the list gives ${short(w.layout?.[dev]?.[f])}`);
    });
    const a = SECTION_FIELDS(s); const b = SECTION_FIELDS(W[i]);
    for (const f of Object.keys(a)) if (!same(a[f], b[f])) faults.push(`s${i + 1}: section ${f} live ${short(a[f])}, the list gives ${short(b[f])}`);
  });
  let counts = null;
  try { counts = changeOnlySpec(doc, job.changes).counts; } catch (e) { faults.push(`change-only: ${e.message}`); }
  if (counts && (counts.moved || counts.changed || counts.removed || counts.added)) faults.push(`change-only would touch blocks (${JSON.stringify(counts)})`);
  return { faults, blocks, counts };
}

/**
 * The list from the live page WITH its keep, proven exact (pure but for the builder): two rounds (the list's own fields,
 * then the keep found by the first build). -> { list, faults, counts }.
 */
export function readBack(doc, site0, B, ctx0, lctx) {
  const r = listFromLive(doc, lctx);
  if (r.faults.length) return { list: r.list, faults: r.faults, counts: null, siteAdds: {} };
  const sa = siteAddsOf(site0, r.found); if (sa.faults.length) return { list: r.list, faults: sa.faults, counts: null, siteAdds: {} };
  // the site with the read-back's additions (in memory; written only by --write); not-enumerable fields (__slots) kept
  const site = Object.keys(sa.adds).length ? Object.defineProperties(Object.assign(structuredClone(site0), sa.adds), Object.getOwnPropertyDescriptors(Object.fromEntries(Object.getOwnPropertyNames(site0).filter((k) => !Object.keys(site0).includes(k)).map((k) => [k, site0[k]])))) : site0;
  const ctx = { ...ctx0, site };
  // UP TO 3 KEEP ROUNDS (18 Dec 2026, orla Home): a new text block is a copy of another block of the page, so a keep
  // found for one block can show in the next one built from it; each round keeps what still differs (merged, "$drop"
  // lists joined), then checks again
  let check = exactCheck(doc, r.list, site, B, ctx);
  for (let round = 0; round < 3; round++) {
    const faults = []; const content = new Set(check.faults.filter((f) => / content differs$/.test(f)).map((f) => f.replace(/: content differs$/, '')));
    if (!content.size) break;
    for (const c of check.blocks) {
      if (!content.has(c.at)) continue;
      const lb = r.list.sections[c.s].blocks[c.k];
      const lv = withoutIds(c.live.content.value); const bv = withoutIds(c.built.content.value);
      // the kind itself (definitionName, type) is the list's: never kept
      for (const f of ['definitionName', 'type']) if (!same(lv[f], bv[f])) faults.push(`${c.at}: block kind ${short(lv[f])} built as ${short(bv[f])}`);
      const sig = { live: transformSig(c.live.content.value.value?.transforms, c.live.content.value.value?.breakpointOverrides?.system_mobile?.transforms), declared: declaredSig(lb) };
      const kp = keepOf(lv.value ?? {}, bv.value ?? {}, ownedPaths(c.part), sig);
      for (const w of kp.why) faults.push(`${c.at}: ${w}`);
      if (Object.keys(kp.keep).length) lb.keep = joinKeeps(lb.keep, kp.keep);
    }
    if (faults.length) return { list: r.list, faults, counts: null, siteAdds: sa.adds };
    check = exactCheck(doc, r.list, site, B, ctx);
  }
  return { list: r.list, faults: check.faults, counts: check.counts, siteAdds: sa.adds };
}
/** Two keeps of one block as one (pure): b over a, objects merged, "$drop" lists joined. */
export function joinKeeps(a, b) {
  if (!isObj(a)) return structuredClone(b);
  const out = structuredClone(a);
  for (const [k, v] of Object.entries(b)) {
    if (k === '$drop') out.$drop = [...new Set([...(out.$drop ?? []), ...v])];
    else out[k] = isObj(v) && isObj(out[k]) ? joinKeeps(out[k], v) : structuredClone(v);
  }
  return out;
}

// ------------------------------------------------------------------ what a keep may hold (the list check)
/** A block's keep (pure): an object of stored settings, never the list's own fields (OWNED) nor a desktop transform
 *  (Scale, offset ... are design / mdesign). -> faults. */
export function keepFaults(keep, at) {
  if (!isObj(keep)) return [`${at}: keep is an object of stored settings (read back from the live page)`];
  const f = [];
  for (const k of Object.keys(keep)) if (OWNED.includes(k) || k === 'transforms' || k === 'definitionName') f.push(`${at}: keep may not hold "${k}" (the list's own field / design writes it)`);
  return f;
}
/** A section's keep (pure): { styles: { ... } } without the theme and the overlay (the list's own theme / background). */
export function sectionKeepFaults(keep, where) {
  if (!isObj(keep) || Object.keys(keep).some((k) => k !== 'styles') || !isObj(keep.styles)) return [`${where}: keep is { styles: { ... } } (section settings read back from the live page)`];
  return Object.keys(keep.styles).filter((k) => ['sectionTheme', 'imageOverlayOpacity'].includes(k)).map((k) => `${where}: keep.styles may not hold "${k}" (the list's theme / background overlay)`);
}

// ------------------------------------------------------------------ the command (reads the site; writes only local files)
/** The read-back's context from the client's files (pictures by library id, forms by id, the kit's code parts). */
export function localContext(client, site, root = ROOT) {
  const cdir = path.join(root, 'data', 'clients', client); const dir = path.join(cdir, 'design');
  const read = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  const img = read(path.join(cdir, 'build', 'images.json'), {});
  const byId = Object.fromEntries(Object.entries(img).map(([n, id]) => [id, n]));
  const codeParts = Object.entries(site.look?.code ?? {}).flatMap(([name, f]) => { try { return [{ name, html: fs.readFileSync(path.join(dir, f), 'utf8') }]; } catch { return []; } });
  return { cdir, dir, img, byId, codeParts, templates: read(path.join(dir, 'layout', 'shell', 'templates.json'), {}) };
}
/** The pictures a page document uses: [library id] (blocks and section photos; pure). */
export const pictureIdsOf = (doc) => [...new Set(gridSections(doc).flatMap((s) => [s.backgroundImageId, ...s.fluidEngineContext.gridContents.map((g) => (kindOf(g) === 'imageFluid' ? g.content.value.value?.imageId : null))]).filter(Boolean))];
/** The site.json picture changes (pure): a new name for a library picture the site has no name for (its file is
 *  downloaded), and the live focal point for every picture of the page whose site.json point differs (the builder sets
 *  the library point from site.json: it must be the live one). items = id -> { focal: {x, y}, file?: <design-relative> }. */
export function pictureAddsOf(site, byId, items, page) {
  const images = {}; const names = {};
  for (const [id, it] of Object.entries(items)) {
    let n = byId[id];
    if (!n) { if (!it.file) continue; n = `${page}-live-${id.slice(-6)}`; names[id] = n; images[n] = { file: it.file }; }
    if (!it.focal) continue; // (a picture gone from the library: its site.json point stays)
    const want = [Math.round((it.focal?.x ?? 0.5) * 1000) / 1000, Math.round((it.focal?.y ?? 0.5) * 1000) / 1000];
    const have = site.images?.[n]?.focal ?? [0.5, 0.5];
    if (Math.abs(have[0] - want[0]) > 0.004 || Math.abs(have[1] - want[1]) > 0.004 || (images[n] && (want[0] !== 0.5 || want[1] !== 0.5))) images[n] = { ...(site.images?.[n] ?? {}), ...(images[n] ?? {}), focal: want };
  }
  return { images, names };
}

async function main(args) {
  const { execFileSync } = await import('node:child_process');
  const B = await import('./build-from-layout.mjs');
  const P = await import('./recipes/section-parts.mjs');
  const { readSite, readPage, layoutDir } = await import('./layout-list.mjs');
  const LS = await import('./live-seen.mjs');
  const { listFingerprint, listBody } = await import('./list-origin.mjs');
  const flag = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
  const [client, page] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--doc');
  if (!client || !page) { console.log('usage: SQSP_SITE_URL=<site> node squarespace/live-back.mjs <clientId> <page> [--doc <page data.json>] [--write]'); process.exit(2); }
  const write = args.includes('--write');
  const { assertNotOwnerManaged } = await import('./hard-rules.mjs'); assertNotOwnerManaged(client, page);
  const site0 = readSite(client); const SITE = String(site0.site ?? '').replace(/\/+$/, '');
  if (!SITE) throw new Error('site.json has no "site" address');
  const L = localContext(client, site0);
  const bdir = path.join(layoutDir(client), 'build'); fs.mkdirSync(bdir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  // 1. THE LIVE PAGE: one read-only GET (restore-page-data.mjs save), kept as evidence beside the build records
  let docFile = flag('--doc');
  if (!docFile) {
    const tmp = path.join(bdir, 'live-back'); fs.mkdirSync(tmp, { recursive: true });
    execFileSync(process.execPath, [path.join(ROOT, 'squarespace', 'restore-page-data.mjs'), 'save', SITE, tmp, page], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, SQSP_SITE_URL: SITE } });
    docFile = path.join(tmp, `${page}-${stamp}.json`); fs.renameSync(path.join(tmp, `${page}.json`), docFile);
  }
  const doc = JSON.parse(fs.readFileSync(docFile, 'utf8'));
  console.log(`live page /${page}: ${gridSections(doc).length} grid section(s), ${gridSections(doc).reduce((n, s) => n + s.fluidEngineContext.gridContents.length, 0)} blocks (${path.relative(ROOT, docFile)})`);
  // 2. THE PICTURES: each library item read (read-only GET): its focal point; a picture with no name here is downloaded
  const ids = pictureIdsOf(doc); const items = {};
  if (ids.length) {
    const { chromium } = await import('playwright-core'); const { openSite } = await import('./page-data-blocks.mjs');
    const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', { timeout: 120000 });
    try {
      const { tab } = await openSite(browser.contexts()[0], SITE, page);
      try {
        for (const id of ids) {
          const r = await tab.evaluate(async (u) => { const x = await fetch(u, { credentials: 'include', cache: 'no-store' }); return { status: x.status, text: await x.text() }; }, `/api/content-items/${id}`);
          // a picture GONE from the library (a broken photo on the live page): its name and point stay as the site has them
          if (r.status === 404) { items[id] = { focal: null, gone: true }; console.log(`  picture ${id}: gone from the library (404): the live page shows a broken photo here`); continue; }
          if (r.status !== 200) throw new Error(`the library gave HTTP ${r.status} for picture ${id}`);
          const it = JSON.parse(r.text); items[id] = { focal: it.mediaFocalPoint ?? { x: 0.5, y: 0.5 }, url: it.assetUrl ?? null };
        }
      } finally { await tab.close().catch(() => {}); }
    } finally { await browser.close().catch(() => {}); }
  }
  for (const [id, it] of Object.entries(items)) if (!L.byId[id]) {
    if (!it.url) throw new Error(`picture ${id} has no name on this site and the library gave no address${it.gone ? ' (it is gone from the library)' : ''}`);
    const ext = (/\.(jpe?g|png|webp|gif)(?:\?|$)/i.exec(it.url)?.[1] ?? 'jpg').toLowerCase();
    it.file = `img/${page}/live-${id}.${ext}`;
  }
  const pics = pictureAddsOf(site0, L.byId, items, page);
  const byId = { ...L.byId, ...pics.names };
  // 3. THE LIST, proven exact with the builder's own code
  const site = Object.defineProperties(structuredClone(site0), Object.getOwnPropertyDescriptors(Object.fromEntries(Object.getOwnPropertyNames(site0).filter((k) => !Object.keys(site0).includes(k)).map((k) => [k, site0[k]]))));
  site.images = { ...(site.images ?? {}), ...pics.images };
  const img = { ...L.img, ...Object.fromEntries(Object.entries(pics.names).map(([id, n]) => [n, id])) };
  const samples = JSON.parse(fs.readFileSync(path.join(ROOT, 'knowledge', 'page-data-study', 'samples', 'block-templates.json'), 'utf8'));
  const ctx = B.buildCtx({ site, dir: L.dir, img, templates: L.templates, samples, P });
  let old = null; try { old = readPage(client, page); } catch { /* no list yet */ }
  // --check: is the list on disk still the live page? (read only: the builder's change-only code + the Phase 4 stop)
  if (args.includes('--check')) {
    if (!old) { console.log(`no list for ${page}`); process.exit(1); }
    const ex = exactCheck(doc, old, site, B, ctx);
    const v = LS.staleListCheck(LS.readLiveRecord(client, page), { live: LS.liveFingerprint(doc), list: listFingerprint(old), listAt: fs.statSync(path.join(layoutDir(client), `${page}.json`)).mtimeMs });
    console.log(ex.faults.length ? `THE LIST IS NOT THE LIVE PAGE: ${ex.faults.length} difference(s):\n  - ${ex.faults.slice(0, 30).join('\n  - ')}` : `THE LIST IS THE LIVE PAGE: change-only finds ${ex.counts.same} the same, nothing to do`);
    console.log(v.stop ? `change-only would STOP: ${v.stop}` : 'the "older list" stop: clear (a change-only from this list goes on)');
    process.exit(ex.faults.length || v.stop ? 1 : 0);
  }
  // the named pill variants the build wrote for this page (block id -> name; squarespace/pill-variants.mjs pillNamesOf)
  const { pillNamesOf } = await import('./pill-variants.mjs');
  let pillNames = {}; try { pillNames = pillNamesOf(fs.readFileSync(path.join(bdir, `${page}-pill-variants.css`), 'utf8')); } catch { /* no named pills on this page */ }
  const lctx = { page, title: old?.title ?? page, pillOf: (id) => pillNames[id] ?? null, codeParts: L.codeParts, imgName: (id) => byId[id] ?? null, formName: (id) => Object.entries(site.forms ?? {}).find(([, f]) => f.id === id)?.[0] ?? null };
  const r = readBack(doc, site, B, ctx, lctx);
  if (r.faults.length) {
    console.log(`NOT EXACT: ${r.faults.length} part(s) of the live page the read-back cannot give back exactly (nothing written):`);
    for (const f of r.faults) console.log(`  - ${f}`);
    process.exit(1);
  }
  const nb = r.list.sections.reduce((n, s) => n + s.blocks.length, 0); const nk = r.list.sections.reduce((n, s) => n + s.blocks.filter((b) => b.keep).length, 0);
  console.log(`EXACT: ${nb} blocks in ${r.list.sections.length} sections; change-only finds ${r.counts.same} the same, nothing to do (${nk} block(s) with kept settings; ${Object.keys(pics.names).length} new picture name(s), ${Object.keys(pics.images).length} focal / picture entr(ies), ${Object.keys(r.siteAdds).length ? Object.keys(r.siteAdds).join(', ') : 'no other'} site.json addition(s))`);
  if (!write) { console.log('(no --write: nothing written)'); return; }
  // 4. WRITE (local files only): never while another chat holds the page (a save may be on its way)
  const { otherClaim } = await import('./page-claim.mjs');
  const oc = otherClaim(SITE, page); if (oc) throw new Error(`another chat holds /${page} (${oc.by}, ${oc.what}, ${oc.at}): read back after its save`);
  const { gridFile, roundsDir, start } = await import('../scripts/grid-design.mjs');
  const back = path.join(L.cdir, 'backups', `live-back-${page}-${stamp}`); fs.mkdirSync(back, { recursive: true });
  const lf = path.join(layoutDir(client), `${page}.json`); const sf = path.join(layoutDir(client), 'site.json'); const gf = gridFile(client, page);
  const imf = path.join(L.cdir, 'build', 'images.json'); const iff = path.join(L.cdir, 'build', 'images-files.json'); const ef = path.join(roundsDir(client), `${page}-edits.jsonl`);
  const saved = [lf, sf, gf, imf, iff, ef].filter((f) => fs.existsSync(f));
  for (const f of saved) fs.copyFileSync(f, path.join(back, path.basename(f)));
  const created = []; // files that did not exist before (removed again on a failure)
  const restore = () => { for (const f of saved) fs.copyFileSync(path.join(back, path.basename(f)), f); for (const f of created) fs.rmSync(f, { force: true }); };
  try {
    for (const [id, it] of Object.entries(items)) if (it.file) {
      const res = await fetch(it.url); if (!res.ok) throw new Error(`downloading picture ${id} gave HTTP ${res.status}`);
      fs.mkdirSync(path.join(L.dir, 'img', page), { recursive: true }); const to = path.join(L.dir, it.file); if (!fs.existsSync(to)) created.push(to); fs.writeFileSync(to, Buffer.from(await res.arrayBuffer()));
    }
    const raw = fs.readFileSync(sf, 'utf8'); const sj = JSON.parse(raw);
    sj.images = { ...(sj.images ?? {}), ...pics.images }; Object.assign(sj, r.siteAdds);
    fs.writeFileSync(sf, `${JSON.stringify(sj, null, raw.includes('\n  "') ? 2 : 1)}\n`);
    if (Object.keys(pics.names).length) {
      for (const f of [imf, iff]) if (!fs.existsSync(f)) created.push(f);
      fs.mkdirSync(path.dirname(imf), { recursive: true }); fs.writeFileSync(imf, JSON.stringify(img));
      const files = (() => { try { return JSON.parse(fs.readFileSync(iff, 'utf8')); } catch { return {}; } })();
      for (const [id, n] of Object.entries(pics.names)) files[n] = items[id].file; fs.writeFileSync(iff, JSON.stringify(files, null, 1));
    }
    // the grid page: the page's own measured-from-approved proof is kept (its origin), + where this version came from
    const oldGrid = fs.existsSync(gf) ? fs.readFileSync(gf, 'utf8') : '';
    const metas = [...(/<meta name="grid-origin"[^>]*>/.exec(oldGrid) ?? []), `<meta name="grid-live-back" content="read back from the live page ${SITE}/${page} on ${new Date().toISOString()} (live ${LS.liveFingerprint(doc)})">`];
    if (!fs.existsSync(gf)) created.push(gf);
    start(client, page, { list: r.list, title: r.list.title, metas });
    // the old look-round edits belong to the old grid page: a replay must not put them on the read-back page
    if (fs.existsSync(ef)) fs.renameSync(ef, `${ef}.before-live-back-${stamp}`);
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'html-to-layout.mjs'), client, gf, page, '--title', r.list.title, '--write'], { cwd: ROOT, stdio: 'inherit' });
    // 5. THE CONVERTED LIST must be the same list, and exact again
    const conv = readPage(client, page); const strip = (l) => { const { about, ...rest } = listBody(l); return rest; };
    const want = strip(r.list);
    if (!same(strip(conv), want)) {
      const diffs = []; conv.sections.forEach((s, i) => { const w = want.sections[i]; if (!w) return; const { blocks: cb, ...cs } = s; const { blocks: wb, ...ws } = w; if (!same(cs, ws)) diffs.push(`s${i + 1}: section ${short(cs)} | wanted ${short(ws)}`); (cb ?? []).forEach((b, k) => { if (!same(b, wb?.[k])) diffs.push(`s${i + 1} ${b.key}: ${short(Object.fromEntries(Object.entries(b).filter(([f, v]) => !same(v, wb?.[k]?.[f]))))} | wanted ${short(Object.fromEntries(Object.entries(wb?.[k] ?? {}).filter(([f, v]) => !same(v, b[f]))))}`); }); });
      throw new Error(`the converted list is not the read-back list (${diffs.length} difference(s)):\n  ${diffs.slice(0, 25).join('\n  ')}`);
    }
    const again = exactCheck(doc, conv, { ...site, ...r.siteAdds }, B, { ...ctx, site: Object.assign(site, r.siteAdds) });
    if (again.faults.length) throw new Error(`the converted list is not exact: ${again.faults.slice(0, 5).join(' | ')}`);
    // 6. THE STOP IS CLEARED: the live record names this list (live-seen.mjs: a change-only from it goes on)
    LS.writeLiveRecord(client, page, LS.savedRecord(doc, { by: `live-back.mjs (read only, ${path.basename(docFile)})`, list: listFingerprint(conv) }));
    console.log(`WRITTEN: ${path.relative(ROOT, gf)}, ${path.relative(ROOT, lf)} (stamped by html-to-layout), the live record; backup ${path.relative(ROOT, back)}`);
    console.log('next: a change-only from this list finds nothing to do; make the change in the grid page (grid-design.mjs edit / look), done, then build-from-layout --change-only');
  } catch (e) { restore(); console.log(`NOTHING KEPT (the files are back as before): ${e.message}`); process.exit(1); }
}
// (no top-level await: scripts/layout-check.mjs imports this module, and the command imports modules that import it)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((e) => { console.log(`STOPPED: ${e.message}`); process.exit(1); });
