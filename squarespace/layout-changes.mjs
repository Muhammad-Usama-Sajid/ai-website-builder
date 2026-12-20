// LAYOUT CHANGE LISTS ON A PAGE DOCUMENT (27 Nov 2026): the one place that applies a reviewed change list to a page
// document (used by layout-edit.mjs and quick.mjs). Native Squarespace data only: desktop and phone grid places,
// vertical alignment, phone visibility, layer order, section rows, block html and block values. Never CSS.
//
// Grid lines as the editor shows them: [c1, c2, r1, r2] (desktop columns 1-27 with 2-26 the content width; phone
// columns 1-11 with 2-10 the content width). Stored as start {x: c1-1, y: r1-1}, end {x: c2-2, y: r2-2}.
// spec: { "sections": [ { "n": <1-based grid section, 0 = look in every section>, "id": "<section id start>",
//   "mobileRows": N, "desktopRows": N, "styles": { "sectionTheme": "light" } (28 Nov), "backgroundImageId": "<id>" | null (photo on / off), "blocks": [ { "id": "<end of block id>", "m": [c1,c2,r1,r2], "d": [...],
//   "va": "top|center|bottom" (phone), "dva": "..." (desktop), "mvis": true|false, "mz": N, "dz": N,
//   "dpin"/"mpin": true|false|{position,offset} (the block Pin = sticky while its section scrolls; 6 Dec 2026),
//   "html": "<new html>", "value": { ...fields },
//   "scale": { "d": [x%, y%], "m": [x%, y%] (phone; left out = the same as desktop), "why": "..." },  (14 Dec 2026)
//   "fill": true | false (a BUTTON's own Fill / Fit, desktop; the phone keeps its own; 14 Dec 2026) } ],
//   "remove": [ "<end of block id>", ... ],                         (27 Nov: blocks taken off the section)
//   "add": [ { "type": "text|line|code|shape|image" ("imageId" for a picture), "html": "...", "mvis"/"dvis": false to hide on phone/desktop (default: visible on both), "d": [c1,c2,r1,r2], "m": [...], "dva": "...", "va": "...",
//              "z": N, "opacity": 0-100, "scale": [x%, y%], "value": { ...fields } } ] } ] }   (27 Nov: new native blocks)
// Added and removed blocks are saved and read back like everything else; quick.mjs's try cannot show them (they appear
// in the pictures after the save).
import crypto from 'node:crypto';
import { buildBlock, canon, gridSections, newId } from './page-data-blocks.mjs';
import { embedRefusal } from './embed-value.mjs';
import { transformSig } from './design-options.mjs';

/** PIN AND LOCK (native survey 9 Dec 2026; map rows block.toolbar.pin, block.lock): "pin" true = the block stays at the top
 *  while the page scrolls (layout.<device>.stickyScroll enabled, position top); "lock" true = locked in the editor
 *  (layout.<device>.isLocked). Desktop and phone alike. Changes the layout in place (pure otherwise). */
export function pinLock(layout, a) {
  for (const dev of ['desktop', 'mobile']) { const l = layout?.[dev]; if (!l) continue;
    if (a?.pin === true) l.stickyScroll = { ...(l.stickyScroll ?? {}), enabled: true, position: l.stickyScroll?.position ?? 'top' };
    if (a?.lock === true) l.isLocked = true; }
}

/** A KEEP'S "$drop" (live-back.mjs keepOf, 18 Dec 2026): a block made in the editor lacks fields the builder writes; every
 *  key a "$drop" list names is taken out at its level, and the "$drop" itself (changes v in place; returns v). */
export function dropKept(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  for (const k of Array.isArray(v.$drop) ? v.$drop : []) delete v[k];
  delete v.$drop;
  for (const x of Object.values(v)) dropKept(x);
  return v;
}

export const toLines = (l) => (l?.start && l?.end ? [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2] : null);
export const toLayout = ([c1, c2, r1, r2]) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
/** NATIVE SCALE ON A BLOCK (owner's video rule 11, 14 Dec 2026: "something sticks out a little: use the block's Scale,
 *  Design tab"). Before, an in-place fix could not save a Scale at all: the change list had no field for it and the
 *  save's hidden-styling guard refused the transform as UNDECLARED. Now "scale" sets the block's own Scale (desktop,
 *  and the phone's own value) and the change list DECLARES it, like a build's block list (design / mdesign), so the
 *  save and the gate accept exactly this one. Offset / rotation / skew are not touched (offset stays the last choice
 *  with its own rules; skew never). 50-150% only. Changes v in place; returns its transform signature. */
export function setBlockScale(v, sc) {
  // An axis given as null KEEPS the block's own value (14 Dec 2026, alexmorgan Home stats divider: a 1px divider is a
  // shape at x 3% from its build; only y may change, and 3% is outside 50-150, so [x, y] could never be written).
  const ok = (p) => Array.isArray(p) && p.length === 2 && p.some((x) => x != null) && p.every((x) => x == null || (Number.isFinite(Number(x)) && Number(x) >= 50 && Number(x) <= 150));
  if (!ok(sc?.d) || (sc.m != null && !ok(sc.m))) throw new Error(`scale needs "d": [x%, y%] (and "m" for the phone) between 50 and 150 (null = keep that axis), got ${JSON.stringify(sc)}`);
  if (!String(sc.why ?? '').trim()) throw new Error('scale needs "why" (what sticks out, owner video rule 11)');
  const pct = (x) => ({ unit: '%', value: Number(x) });
  const axis = (want, old) => (want == null ? (old ? structuredClone(old) : pct(100)) : pct(want));
  const base = v.transforms && typeof v.transforms === 'object' ? v.transforms : { offset: { x: { unit: 'px', value: 0 }, y: { unit: 'px', value: 0 } }, opacity: { unit: '%', value: 100 }, origin: { x: pct(50), y: pct(50) }, rotation: { z: { unit: 'deg', value: 0 } }, skew: { x: { unit: 'deg', value: 0 }, y: { unit: 'deg', value: 0 } } };
  v.transforms = { ...base, scale: { x: axis(sc.d[0], base.scale?.x), y: axis(sc.d[1], base.scale?.y) } };
  const bo = v.breakpointOverrides && typeof v.breakpointOverrides === 'object' ? v.breakpointOverrides : {};
  const phone = bo.system_mobile?.transforms;
  if (sc.m != null || phone) {
    const m = sc.m ?? sc.d; const pb = phone ?? structuredClone(v.transforms);
    v.breakpointOverrides = { ...bo, system_mobile: { ...(bo.system_mobile ?? {}), transforms: { ...pb, scale: { x: axis(m[0], pb.scale?.x), y: axis(m[1], pb.scale?.y) } } } };
  }
  return transformSig(v.transforms, v.breakpointOverrides?.system_mobile?.transforms);
}

/** A BUTTON's native Fill / Fit (map row button.fit-fill: containerStyles.stretchedToFill), desktop; merged into the
 *  block's own containerStyles (its other styles stay); the phone override is not touched. Not a button = refused. */
export function setButtonFill(g, on) {
  const kind = String(g?.content?.value?.definitionName ?? '');
  if (!/button/i.test(kind)) throw new Error(`"fill" is for a button block, not ${kind || 'this block'}`);
  const v = g.content.value.value; v.containerStyles = { ...(v.containerStyles && typeof v.containerStyles === 'object' ? v.containerStyles : {}), stretchedToFill: on === true };
}

const matches = (g, id) => String(g.content.value.id).endsWith(`_${id}`) || String(g.content.value.id) === id;

/**
 * Applies `spec` to `doc` in place. Returns { changed (sections changed), expected (canonical grid sections, for the
 * read-back check), touched: [{ id (full block id), section, kind, html?, d?, m? }] } (touched = what a trial shows).
 * Throws on a block that is not found exactly once, or a section that is not the one named.
 */
// 2 Dec 2026 (Wellness Research & Education part 3): a block vertical alignment Squarespace does not know ("middle")
// made the WHOLE page save fail with HTTP 400 (the page was put back, the queue stopped). Squarespace knows top / center /
// bottom: "middle" is turned into "center", anything else stops the job here with a clear message (test/layout-valign.test.js).
/**
 * 6 Dec 2026 (Wellness overnight, About + Healthy Aging built): a NEW block is a copy of a block on the page, and it
 * carried that block's Design options: after a gold glow (Design > Blur 60px) was added, the plum card and the name card
 * copied from it were blurred too, with the sample's drop shadow. Like the transforms and animations, the copied Design
 * options start neutral (blur off, blend normal, no border line, no drop shadow); the change declares its own (a.value).
 */
export function neutralDesign(v) {
  if (!v || typeof v !== 'object') return v;
  if (v.containerStyles && typeof v.containerStyles === 'object') {
    const cs = { ...v.containerStyles };
    if (cs.blur && typeof cs.blur === 'object') cs.blur = { ...cs.blur, enabled: false };
    if ('blendMode' in cs) cs.blendMode = 'normal';
    // the border OFF, never deleted: without a stroke setting Squarespace draws its DEFAULT 1px dark stroke on a shape
    // (6 Dec 2026, helpers C + D: a dark outline on every new card, the owner's "borders too dark")
    cs.stroke = { ...(cs.stroke && typeof cs.stroke === 'object' ? cs.stroke : {}), style: 'none' };
    v.containerStyles = cs;
  }
  if ('showDropShadow' in v) v.showDropShadow = false;
  return v;
}

export function vAlign(v) {
  const x = String(v).toLowerCase(); if (x === "middle") return "center";
  if (!["top", "center", "bottom"].includes(x)) throw new Error(`vertical alignment "${v}" is not a Squarespace value (top / center / bottom)`);
  return x;
}

// 14 Dec 2026: the TRY shows a block's vertical alignment the way Squarespace draws it on the live page (its own grid CSS:
// ".fe-block-<id> .sqs-block { justify-content }" + ".sqs-block-alignment-wrapper { align-items }"; phone = the base rule,
// desktop inside min-width 768px). Before, va / dva were "not shown in the try": a compact card job (texts centred in a
// card) showed false box-edge faults at the card top and could not be saved.
const FLEX = { top: 'flex-start', center: 'center', bottom: 'flex-end' };
export function trialAlignCss({ id, va = null, dva = null }) {
  const sel = `.fe-block-${String(id).replace(/[^\w-]/g, (c) => `\\${c}`)}`;
  const rule = (v) => `${sel} .sqs-block { justify-content: ${FLEX[vAlign(v)]} !important; } ${sel} .sqs-block-alignment-wrapper { align-items: ${FLEX[vAlign(v)]} !important; }`;
  let css = '';
  if (va) css += `@media screen and (max-width: 767px) { ${rule(va)} }\n`;
  if (dva) css += `@media screen and (min-width: 768px) { ${rule(dva)} }\n`;
  return css;
}

// alexmorgan fix round, 14 Dec 2026 ~18:00: the TRY shows a button's Fill (desktop, as the save writes it: the button
// as wide as its block). Before, quick.mjs said "not shown in the try: fill" and every Fill save ended "matches the try:
// false". Fill off is not drawn (the button keeps the width the page shows).
export function trialFillCss({ id, fill = null }) {
  if (fill !== true) return '';
  const sel = `.fe-block-${String(id).replace(/[^\w-]/g, (c) => `\\${c}`)}`;
  return `@media screen and (min-width: 768px) { ${sel} :is(a, button) { width: 100% !important; box-sizing: border-box !important; display: block !important; } }\n`;
}

/** A TEXT block's own Align (the editor's text alignment = style="text-align:..." on each paragraph, heading and
 *  label of its html, as Squarespace stores it; fix-ladders.mjs centring, 14 Dec 2026). Pure. */
export function textAlignHtml(html, align) {
  if (!['left', 'center', 'right'].includes(align)) throw new Error(`text align "${align}" is not left / center / right`);
  return String(html).replace(/<(p|h[1-6]|pre)\b([^>]*)>/gi, (m, tag, attrs) => {
    const st = /\sstyle="([^"]*)"/i.exec(attrs);
    if (!st) return `<${tag}${attrs} style="text-align:${align};">`;
    const rest = st[1].replace(/text-align\s*:\s*[^;"]*;?/i, '').trim();
    return `<${tag}${attrs.replace(st[0], ` style="text-align:${align};${rest}"`)}>`;
  });
}

export function applyLayoutChanges(doc, spec, { log = () => {} } = {}) {
  const secs = gridSections(doc); let changed = 0; const touched = []; const declared = [];
  const note = (g, s, b) => touched.push({ id: String(g.content.value.id), section: s?.id ?? null, kind: String(g.content.value.definitionName ?? '').replace('website.components.', ''),
    html: b.html ?? (b.talign ? g.content.value.value.html : null), d: b.d ? toLines(g.layout.desktop) : null, m: b.m ? toLines(g.layout.mobile) : null,
    va: b.va ? vAlign(b.va) : null, dva: b.dva ? vAlign(b.dva) : null, fill: b.fill ?? null });
  for (const sc of spec.sections ?? []) {
    if (sc.n === 0) { // each block is looked up in every section (for block style changes like corner radius)
      for (const b of sc.blocks ?? []) {
        const hits = secs.flatMap((s) => s.fluidEngineContext.gridContents.map((g) => [g, s])).filter(([g]) => String(g.content.value.id).endsWith(`_${b.id}`));
        if (hits.length !== 1) { log(`  (block ${b.id}: ${hits.length} on this page; skipped)`); continue; }
        const [g, s] = hits[0]; const v = g.content.value.value; const was = JSON.stringify(canon(v));
        if (b.value) dropKept(Object.assign(v, b.value));
        if (b.scale) declared.push(setBlockScale(v, b.scale));
        if (JSON.stringify(canon(v)) !== was) { changed++; note(g, s, b); }
      }
      continue;
    }
    const s = secs[sc.n - 1];
    if (!s) throw new Error(`no grid section ${sc.n}`);
    if (sc.id && !s.id.startsWith(sc.id)) throw new Error(`section ${sc.n} is ${s.id}, not ${sc.id}`);
    const before = JSON.stringify(canon(s));
    const bp = s.fluidEngineContext.gridSettings.breakpointSettings;
    if (sc.mobileRows) bp.mobile.rows = sc.mobileRows;
    if (sc.desktopRows) bp.desktop.rows = sc.desktopRows;
    // 1 Dec 2026 (Wellness Regenerative Medicine review: phone card gaps 11px vs the design's 18, cards 8-9px taller):
    // the section's ROW GAP (px, both devices; the gap between blocks on next rows and part of every row step), as the
    // builds set it (build-sections-data.mjs). "rowGap": N
    if (sc.rowGap != null) { const gs = s.fluidEngineContext.gridSettings; gs.rowGap = { unit: 'px', ...(gs.rowGap ?? {}), value: Number(sc.rowGap) }; }    // 28 Nov (Umbrella revision): native section settings, e.g. { "styles": { "sectionTheme": "light" } } (colour theme)
    // 6 Dec 2026 (owner: "nothing old left" on a page copied from another): the COLUMN gap too, as the design's grid draws it
    if (sc.columnGap != null) { const gs = s.fluidEngineContext.gridSettings; gs.columnGap = { unit: 'px', ...(gs.columnGap ?? {}), value: Number(sc.columnGap) }; }
    if (sc.styles) Object.assign(s.styles, sc.styles);
    // 6 Dec 2026 (owner): the NATIVE section divider (Section settings), as the editor stores it (design-options.mjs)
    // { enabled: false } keeps the old divider's settings and only switches it off (the editor's own way)
    if (sc.divider) s.divider = sc.divider.enabled === false ? (s.divider ? { ...s.divider, enabled: false } : undefined) : sc.divider;
    if (s.divider === undefined) delete s.divider;
    // 30 Nov 2026: a section's background photo by page data: "backgroundImageId": "<library item id>" (from
    // upload-image-data2.mjs), with styles.backgroundMode "image"; the saved page is read back like every change
    if (sc.backgroundImageId) { s.backgroundImageId = sc.backgroundImageId; s.styles = { ...s.styles, backgroundMode: 'image' }; }
    // 1 Dec 2026 (Wellness Home s9, owner: "the CTA has a background photo the design does not have"): the photo OFF by
    // page data: "backgroundImageId": null takes the section's photo away (the section shows its theme colour, or a
    // gradient from the CSS); the saved page is read back like every change. Before, null was ignored silently.
    if (sc.backgroundImageId === null && 'backgroundImageId' in s) delete s.backgroundImageId;
    // 2 Dec 2026 (Wellness Aesthetics round 3, owner's NO HIDDEN CODE rule): the section's own ANCHOR by page data,
    // "customId": "skin" -> the section renders id="skin" and /page#skin lands on the section top (the editor's
    // section anchor; knowledge/page-data-study/FINDINGS.md). Replaces a <span id> inside a code block. "" / null = off
    if (sc.customId !== undefined) { if (sc.customId) s.customId = String(sc.customId).replace(/^#/, ''); else delete s.customId; }
    for (const b of sc.blocks ?? []) {
      const hits = s.fluidEngineContext.gridContents.filter((g) => matches(g, b.id));
      if (hits.length !== 1) throw new Error(`section ${sc.n}: ${hits.length} blocks end with ${b.id}`);
      const g = hits[0];
      if (b.m) Object.assign(g.layout.mobile, toLayout(b.m));
      if (b.d) Object.assign(g.layout.desktop, toLayout(b.d));
      if (b.va) g.layout.mobile.verticalAlignment = vAlign(b.va);
      if (b.dva) g.layout.desktop.verticalAlignment = vAlign(b.dva);
      if (b.mz != null) g.layout.mobile.zIndex = b.mz;
      if (b.dz != null) g.layout.desktop.zIndex = b.dz;
      pinLock(g.layout, b);
      if (b.mvis === false) g.layout.mobile.visible = false;
      if (b.mvis === true) g.layout.mobile.visible = true; // 28 Nov: deleting the field made Squarespace refuse the save (HTTP 500)
      // 6 Dec 2026 (WRK HRD revision, "Meet your coach"): the editor's block Pin = layout.<device>.stickyScroll
      // (sqsp-map block.toolbar.pin, proven 3 Dec 2026). "dpin": true | false | { position: "top", offset: px }; "mpin" the same
      for (const [key, dev] of [['dpin', 'desktop'], ['mpin', 'mobile']]) {
        if (b[key] == null) continue;
        const on = b[key] !== false;
        const o = typeof b[key] === 'object' ? b[key] : {};
        g.layout[dev].stickyScroll = { enabled: on, position: o.position ?? g.layout[dev].stickyScroll?.position ?? 'top', offset: { unit: 'px', value: Number(o.offset ?? g.layout[dev].stickyScroll?.offset?.value ?? 0) } };
      }
      // 1 Dec 2026: a code block keeps its editor copy too (wysiwyg.source); before, only html changed, so the editor
      // showed the OLD code and a save there would have put the old code back (Wellness Home: 12 icon blocks differed)
      if (b.html != null) { const v = g.content.value.value; v.html = b.html; if ('source' in v) v.source = b.html; if (v.wysiwyg && typeof v.wysiwyg === 'object' && 'source' in v.wysiwyg) v.wysiwyg = { ...v.wysiwyg, source: b.html }; }
      // 14 Dec 2026 (fix-ladders.mjs centring): "talign": "center" = the text block's own Align, written into its html
      if (b.talign) { const v = g.content.value.value; if (v?.html == null) throw new Error(`section ${sc.n}: "talign" is for a text block (${b.id})`); const h = textAlignHtml(v.html, b.talign); v.html = h; if ('source' in v) v.source = h; }
      if (b.value) dropKept(Object.assign(g.content.value.value, b.value));
      if (b.scale) declared.push(setBlockScale(g.content.value.value, b.scale));
      if (b.fill != null) setButtonFill(g, b.fill);
      note(g, s, b);
    }
    // blocks taken off the section (each must exist exactly once)
    for (const id of sc.remove ?? []) {
      const hits = s.fluidEngineContext.gridContents.filter((g) => matches(g, id));
      if (hits.length !== 1) throw new Error(`section ${sc.n}: cannot remove ${id} (${hits.length} blocks end with it)`);
      s.fluidEngineContext.gridContents = s.fluidEngineContext.gridContents.filter((g) => g !== hits[0]);
      log(`  removed block ${id}`);
    }
    // new native blocks (copies of a block of the same kind, new id; html kept exactly as written)
    for (const a of sc.add ?? []) {
      // 30 Nov 2026: an ACCORDION ({ "type": "accordion", "template": <a gridContents entry of an accordion, e.g. from
      // another page of the site>, "items": [{ "title", "description" (html) }], d, m, z }): a deep copy of the template
      // with a new id, its own items (new item ids) and places. Used where a converted FAQ / directory came out as text.
      if (a.type === 'accordion') {
        if (!a.template?.content?.value || !Array.isArray(a.items) || !a.items.length || !a.d || !a.m) throw new Error(`section ${sc.n}: an added accordion needs template, items, d and m`);
        const g = structuredClone(a.template); const id = newId(); g.content.value.id = id;
        const v = g.content.value.value;
        v.accordionItems = a.items.map((it) => ({ title: String(it.title), description: String(it.description ?? ''), id: crypto.randomUUID() }));
        if (a.value) Object.assign(v, a.value);
        g.layout = { desktop: { ...(g.layout?.desktop ?? {}), ...toLayout(a.d), zIndex: a.z ?? 30, visible: a.dvis !== false }, mobile: { ...(g.layout?.mobile ?? {}), ...toLayout(a.m), zIndex: a.z ?? 30, visible: a.mvis !== false } };
        // W5a (block list): its Align on each device, as every other added block (before: the template's kept)
        if (a.dva) g.layout.desktop.verticalAlignment = vAlign(a.dva);
        if (a.va) g.layout.mobile.verticalAlignment = vAlign(a.va);
        s.fluidEngineContext.gridContents.push(g);
        log(`  added accordion block ${id} (${a.items.length} items)`);
        continue;
      }
      // 2 Dec 2026 (Umbrella revision 2: a Sales section on Services made of the Sales page's own blocks, incl. its
      // native BUTTON, which the kinds below cannot add): a COPY of ANY block ({ "type": "copy", "template": <a
      // gridContents entry, e.g. from another page of the site>, d, m, z, "html"?, "value"?, "dva"?, "va"? }): a deep copy
      // with a new id and its own places; the look (styles, hover animations) is kept, only the offsets start at 0 on
      // both devices (the source's offsets belong to its own grid; same reason as the 2 Dec phone-override rule below).
      if (a.type === 'copy') {
        if (!a.template?.content?.value || !a.d || !a.m) throw new Error(`section ${sc.n}: an added copy needs template, d and m`);
        const g = structuredClone(a.template); const id = newId(); g.content.value.id = id;
        const v = g.content.value.value ?? (g.content.value.value = {});
        const zero = (t) => { if (t?.offset) t.offset = { x: { unit: 'px', value: 0 }, y: { unit: 'px', value: 0 } }; };
        zero(v.transforms);
        for (const bo of Object.values(v.breakpointOverrides ?? {})) if (bo && typeof bo === 'object') delete bo.transforms;
        if (a.html != null) { v.html = a.html; if ('source' in v) v.source = a.html; if (v.wysiwyg?.engine === 'code') v.wysiwyg = { ...v.wysiwyg, source: a.html }; }
        if (a.value) dropKept(Object.assign(v, a.value, a.value.containerStyles && v.containerStyles && typeof v.containerStyles === 'object' ? { containerStyles: { ...v.containerStyles, ...a.value.containerStyles } } : {}));
        g.layout = { desktop: { ...(g.layout?.desktop ?? {}), ...toLayout(a.d), zIndex: a.z ?? g.layout?.desktop?.zIndex ?? 30, visible: a.dvis !== false }, mobile: { ...(g.layout?.mobile ?? {}), ...toLayout(a.m), zIndex: a.z ?? g.layout?.mobile?.zIndex ?? 30, visible: a.mvis !== false } };
        if (a.dva) g.layout.desktop.verticalAlignment = vAlign(a.dva);
        if (a.va) g.layout.mobile.verticalAlignment = vAlign(a.va);
        s.fluidEngineContext.gridContents.push(g);
        log(`  added copy block ${id} (${g.content.definitionName ?? g.content.value.type ?? 'block'})`);
        continue;
      }
      // 30 Nov 2026: also a PICTURE already in the site's library ({ "type": "image", "imageId": "...", "fit": "fill" }),
      // e.g. a replacement photo uploaded first (upload-image-data.mjs): a new picture block, never a swap of a shared one
      // 3 Dec 2026 (phase 3, recipes/section-parts.mjs button): a native BUTTON ({ "type": "button", "text", "href", "style":
      // primary | secondary | tertiary }); its look is the ONE site-wide button style
      // 10 Dec 2026 (owner, Stacy's calendars): the native SCHEDULING (Acuity) block ({ "type": "scheduling", "value": the
      // whole proven value, layout-list.mjs schedulingValue with the site's own Acuity account)
      const kind = { text: 'text', html: 'text', line: 'line', horizontalrule: 'line', code: 'code', shape: 'shape', image: 'image', button: 'button', scheduling: 'scheduling', embed: 'embed' }[a.type];
      if (!kind || !a.d || !a.m) throw new Error(`section ${sc.n}: an added block needs type (text/line/code/shape/image/button/scheduling/embed), d and m`);
      // 14 Dec 2026 (owner: "videos on the website are never playable"): a native EMBED block ({ "type": "embed", "value":
      // embed-value.mjs embedValue(<video link>) }): one player <iframe> of TikTok / YouTube / Vimeo, no script
      if (kind === 'embed') { const why = embedRefusal(a.value); if (why) throw new Error(`section ${sc.n}: ${why}`); }
      if (kind === 'scheduling' && !(Number.isInteger(a.value?.userId) && a.value.userId > 0)) throw new Error(`section ${sc.n}: an added Scheduling block needs its whole value with the site's own Acuity account (layout-list.mjs schedulingValue)`);
      if (kind === 'image' && !a.imageId) throw new Error(`section ${sc.n}: an added picture needs the imageId of a library picture`);
      const nb = buildBlock(doc, { type: kind, html: a.html ?? '', text: a.text ?? '', href: a.href ?? '', style: a.style, fit: a.fit ?? 'fill', alt: a.alt ?? '', col: [a.d[0], a.d[1]], row: [a.d[2], a.d[3]], valign: a.dva, phoneExact: { col: [a.m[0], a.m[1]], row: [a.m[2], a.m[3]] } }, { clientId: 'layout-changes', z: a.z ?? 30, imageId: a.imageId ?? null });
      if (!nb) throw new Error(`section ${sc.n}: no ${kind} block to copy from on this page or in the samples`);
      const v = nb.g.content.value.value;
      if (a.html != null && kind !== 'line' && kind !== 'button') { v.html = a.html; if ('source' in v) v.source = a.html; if (kind === 'code') v.wysiwyg = { ...(v.wysiwyg ?? {}), engine: 'code', isSource: false, mode: 'htmlmixed', source: a.html }; }
      // a copied block may carry its source's offset / scale / opacity / animations: always start neutral
      v.transforms = { offset: { x: { unit: 'px', value: 0 }, y: { unit: 'px', value: 0 } }, opacity: { unit: '%', value: a.opacity ?? 100 },
        origin: { x: { unit: '%', value: 50 }, y: { unit: '%', value: 50 } }, rotation: { z: { unit: 'deg', value: 0 } },
        scale: { x: { unit: '%', value: a.scale?.[0] ?? 100 }, y: { unit: '%', value: a.scale?.[1] ?? 100 } }, skew: { x: { unit: 'deg', value: 0 }, y: { unit: 'deg', value: 0 } } };
      if ('animations' in v) v.animations = [];
      neutralDesign(v);
      // 2 Dec 2026 (TEST SITE Quillmoor): the copied block's PHONE transforms too (value.breakpointOverrides): new code
      // blocks of sections 4-5 copied a section-1 block that had a 9px phone offset, and every one sat 9px low on phones
      if (v.breakpointOverrides && typeof v.breakpointOverrides === 'object') v.breakpointOverrides = {};
      // 4 Dec 2026 (shape lines): a containerStyles in the change is MERGED into the block's own (its blend, blur ...
      // stay); before, the change replaced the whole object
      if (a.value) dropKept(Object.assign(v, a.value, a.value.containerStyles && v.containerStyles && typeof v.containerStyles === 'object' ? { containerStyles: { ...v.containerStyles, ...a.value.containerStyles } } : {}));
      if (a.dva) nb.g.layout.desktop.verticalAlignment = vAlign(a.dva);
      if (a.va) nb.g.layout.mobile.verticalAlignment = vAlign(a.va);
      // a copied block can carry its source's "hidden" on a device (28 Nov, Bloom Teams: added blocks came out hidden
      // on phones): a new block is visible on both unless the change says otherwise (mvis / dvis false)
      nb.g.layout.mobile.visible = a.mvis !== false;
      nb.g.layout.desktop.visible = a.dvis !== false;
      pinLock(nb.g.layout, a);
      s.fluidEngineContext.gridContents.push(nb.g);
      log(`  added ${kind} block ${nb.id}`);
    }
    if (JSON.stringify(canon(s)) !== before) changed++;
  }
  return { changed, expected: JSON.stringify(canon(gridSections(doc))), touched, declared: [...new Set(declared.filter(Boolean))] };
}

/**
 * The FULL ids of the blocks a change list removes (1 Dec 2026, Wellness Home s1: the try could not show removals, so
 * the old buttons still stood in the trial page, overlapped the blocks moved into their place, and the save was refused
 * for 33 false "new" overlaps). quick.mjs hides these blocks in the try. Unknown ids are left out (the apply throws).
 */
/**
 * What quick.mjs's TRY must show besides html and places so the try is the saved page (3 Dec 2026, Wellness native
 * text: the try showed neither the section ROW counts, nor a block's phone / desktop HIDE, nor an added COPY of a block,
 * so a good job was refused for faults that would not be there (texts past a section's end, a phone twin's desktop
 * html tried at 360px) and two extra saves were needed). -> { rows: [{ fe (the section's fluid-engine id), d?, m? }],
 * hide: [{ id (full), d?: true|false, m?: true|false }] (true = hidden there), copies: [{ template (full id), html?,
 * d, m, dvis, mvis, dva?, va?, pad? }], pads: [{ id, pad (css) }] (a text block's own padding, background on),
 * holds: [{ fe, type, d, m, dvis, mvis }] (an added block the try cannot draw: it holds its cells) }
 */
const padOf = (cs) => ['top', 'right', 'bottom', 'left'].map((k) => `${cs.padding?.[k]?.value ?? 0}${cs.padding?.[k]?.unit ?? '%'}`).join(' ');
/** Is an added block drawn in quick.mjs's try (a copy, or an accordion, of a template block with an id)? (pure) */
/** The first words of an added block (a button's text, a text's html without tags), as the measure names a block (pure). */
export const heldLabel = (a) => String(a?.text ?? a?.html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim().slice(0, 30).trim();
/** The declared offset of an added block in px (pure; 15 Dec 2026, Northwind Home number circles): { d: [x, y], m: [x, y] }
 *  from value.transforms.offset (desktop) and breakpointOverrides.system_mobile.transforms.offset (phone; none = the
 *  desktop one, as Squarespace draws it); null when both are 0 or not in px. */
export function heldOffsets(a) {
  const px = (o) => (o && (o.x?.unit ?? 'px') === 'px' && (o.y?.unit ?? 'px') === 'px' ? [Number(o.x?.value ?? 0) || 0, Number(o.y?.value ?? 0) || 0] : [0, 0]);
  const d = px(a?.value?.transforms?.offset);
  const mo = a?.value?.breakpointOverrides?.system_mobile?.transforms?.offset;
  const m = mo ? px(mo) : d;
  return d.some(Boolean) || m.some(Boolean) ? { d, m } : null;
}
/** The declared SCALE of an added block in % (pure; 16 Dec 2026, Miss Coincidence About: the thin red label lines are
 *  shapes with Scale y 3% (phone 4%); held over their whole cells WITHOUT it they were big boxes across the label texts,
 *  "sits across its box's edge" x4 at 390, and the try refused a good save): { d: [x, y], m: [x, y] } from
 *  value.transforms.scale (desktop) and breakpointOverrides.system_mobile.transforms.scale (phone; none = the desktop
 *  one); null when both are 100% (or not in %). */
export function heldScales(a) {
  const pc = (s) => (s && (s.x?.unit ?? '%') === '%' && (s.y?.unit ?? '%') === '%' ? [Number(s.x?.value ?? 100) || 100, Number(s.y?.value ?? 100) || 100] : [100, 100]);
  const d = pc(a?.value?.transforms?.scale);
  const ms = a?.value?.breakpointOverrides?.system_mobile?.transforms?.scale;
  const m = ms ? pc(ms) : d;
  return [...d, ...m].some((v) => v !== 100) ? { d, m } : null;
}
export const trialDrawn = (a) => (a?.type === 'copy' || (a?.type === 'accordion' && Array.isArray(a.items) && a.items.length > 0)) && !!a.template?.content?.value?.id;

/** The section style CLASSES a change writes (pure; 14 Dec 2026, Miss Coincidence The Book: the try measured the new
 *  blocks in the page's blank "medium" sections, 6.6vmax = 59px phone padding + 66vh height, while the save writes
 *  section-height--custom with 0 padding, like the drawing; the try refused the save for a 126px phone space that the
 *  saved page would not have). -> ['section-height--custom', ...] (only the class-valued styles). */
export const SECTION_CLASS_STYLES = ['sectionHeight', 'verticalAlignment', 'horizontalAlignment', 'contentWidth', 'backgroundWidth'];
export const sectionStyleClasses = (styles) => SECTION_CLASS_STYLES.map((k) => styles?.[k]).filter((v) => typeof v === 'string' && /^[a-z]+(?:-[a-z]+)*--[\w-]+$/.test(v));
export function trialExtras(doc, spec) {
  const secs = gridSections(doc); const out = { rows: [], hide: [], copies: [], pads: [], holds: [] };
  // the block ids ON THIS PAGE: a copy whose template lives on ANOTHER page (a form from /zz-layout-samples) cannot be
  // cloned in the try (15 Dec 2026, Miss Coincidence Home: the newsletter form copy was not drawn, its 6 phone rows looked
  // empty and the try refused the save for a false 256px phone space); it HOLDS its cells instead, as a block the try
  // cannot draw
  const onPage = new Set(secs.flatMap((x) => (x.fluidEngineContext?.gridContents ?? []).map((g) => String(g?.content?.value?.id ?? ''))));
  for (const sc of spec?.sections ?? []) {
    if (!sc.n) continue;
    const s = secs[sc.n - 1]; if (!s) continue;
    // the section's new style classes (height, alignment, width), shown in the try as the save will write them
    const cls = sectionStyleClasses(sc.styles); if (cls.length && s.id) (out.sections ??= []).push({ id: String(s.id), classes: cls });
    // the section's BACKGROUND PHOTO the save writes (19 Dec 2026, samleedesign Home: the closing section gets its hall photo
    // in the save, the try showed it without one and refused the build for a false "197px under the last part" bottom-room;
    // a section with a background photo does not count there): on = a photo after the save, off = none
    if ('backgroundImageId' in sc && s.id) (out.bgPhotos ??= []).push({ id: String(s.id), on: !!sc.backgroundImageId });
    if (sc.desktopRows || sc.mobileRows) out.rows.push({ fe: s.fluidEngineContext.id, ...(sc.desktopRows ? { d: sc.desktopRows } : {}), ...(sc.mobileRows ? { m: sc.mobileRows } : {}) });
    for (const b of sc.blocks ?? []) {
      const hits = s.fluidEngineContext.gridContents.filter((g) => matches(g, b.id));
      if (hits.length !== 1) continue;
      if (b.mvis != null) out.hide.push({ id: String(hits[0].content.value.id), m: b.mvis === false });
      // a text block's own padding (Design: background on, see-through), in % of its width
      const cs = b.value?.containerStyles;
      if (cs?.padding && cs.backgroundEnabled) out.pads.push({ id: String(hits[0].content.value.id), pad: padOf(cs) });
    }
    for (const a of sc.add ?? []) {
      // an added ACCORDION is drawn as its template block too, with the new item titles (Wellness revision 11 Dec 2026,
      // Q-WT-ADD: the try did not show it, saw the rows it fills as an empty phone space and refused a good save)
      const tid = trialDrawn(a) && onPage.has(String(a.template.content.value.id)) ? String(a.template.content.value.id) : '';
      // AN ADDED BLOCK THE TRY CANNOT DRAW (14 Dec 2026, alexmorgan Home: 3 TikTok pictures off, 3 native Embed players
      // added; the try hid the pictures, did not draw the players and refused the save for a 2260px "empty" phone space):
      // it HOLDS its grid cells in the try (counts as its whole block, like a map that has not drawn); its real look is
      // checked on the live page after the save
      // A HELD BLOCK KEEPS ITS WORDS (15 Dec 2026, Northwind exploration-in-action: a new heading and button over the approved
      // faint delta picture were held as "(media)", the try named the overlap "(media)" x "(media)" and the page's exception
      // for "(media)" x "Join Our Research" could not match): label = its first words, used only in the fault text
      // A HELD BLOCK KEEPS ITS DECLARED SHIFT (15 Dec 2026, Northwind Home: the number circles 01-03 have a phone offset of
      // 13-16px into their card; held without it they "touched" the card edge, "(media) 0px from its box's edge" x6, and
      // the try refused a good save): off = the block's own offset (desktop, phone), as the saved page draws it
      // A HELD BLOCK KEEPS ITS DECLARED SCALE (16 Dec 2026, Miss Coincidence About: thin label-line shapes, Scale y 3%)
      // A HELD FIT BUTTON (19 Dec 2026, samleedesign Book: a centred Fit button spans its card's columns; the card's offset
      // gold frame is moved 12px / 8px, so the button held over its WHOLE cells "sat across" the frame's edge, 68px, and
      // the try refused the first build; the real button is ~200px in the middle): fit = Fit on desktop AND phone
      if (!tid && a.d && a.m) { const label = heldLabel(a); const off = heldOffsets(a); const sc = heldScales(a); out.holds.push({ fe: s.fluidEngineContext.id, type: a.type, d: a.d, m: a.m, dvis: a.dvis !== false, mvis: a.mvis !== false, ...(label ? { label } : {}), ...(off ? { off } : {}), ...(sc ? { sc } : {}), ...(heldFitButton(a) ? { fit: true } : {}) }); continue; }
      if (!tid || !a.d || !a.m) continue;
      if (a.type === 'accordion') { out.copies.push({ template: tid, html: null, items: a.items.map((it) => String(it.title ?? '')), d: a.d, m: a.m, dvis: a.dvis !== false, mvis: a.mvis !== false }); continue; }
      const cs = a.value?.containerStyles;
      out.copies.push({ template: tid, ...(a.card ? { card: String(a.card) } : {}), html: a.html ?? null, d: a.d, m: a.m, dvis: a.dvis !== false, mvis: a.mvis !== false, ...(a.dva ? { dva: a.dva } : {}), ...(a.va ? { va: a.va } : {}), ...(cs?.padding && cs.backgroundEnabled ? { pad: padOf(cs) } : {}) });
    }
  }
  return out;
}

/** A HELD BUTTON's box-edge room in the try (pure; 15 Dec 2026, Miss Coincidence Home: a left-aligned card button the try
 *  holds over its whole cells "touched" the card edge, the real ~200px button does not). The try marks held buttons
 *  (quick.mjs data-quick-hold); their "in <card>" box-edge items are dropped from the TRY only. The measure itself (the
 *  locked check set) is unchanged; the live check after the save measures the real button. */
export const withoutHeldButtonEdges = (faults, held, fit) => (faults ?? []).filter((f) => !(f?.type === 'box-edge' && / in /.test(String(f.ids)) && held?.has(String(f.ids).split(' in ')[0]))
  && !(f?.type === 'box-edge' && / on /.test(String(f.ids)) && fit?.has(String(f.ids).split(' on ')[0])));
/** A held FIT button (pure; 19 Dec 2026, samleedesign Book): a button with Squarespace's Fit on desktop and phone (not
 *  Fill) is narrower than its cells, so its "on <box>" (across a box's edge) items in the TRY are not its own: they are
 *  dropped there too (withoutHeldButtonEdges fit); the live check after the save measures the real button. */
export const heldFitButton = (a) => a?.type === 'button' && a?.value?.containerStyles?.stretchedToFill === false
  && a?.value?.breakpointOverrides?.system_mobile?.containerStyles?.stretchedToFill !== true;

/** The cards of the try (pure; owner W5H, 4 Dec 2026): the added copies with the same card key (build-from-layout's
 * "<unit>#<copy>"), by the ids quick.mjs gives them in the try (quick-trial-copy-<n>, n = place in copies + 1). */
export function trialCards(copies) {
  const by = new Map();
  (copies ?? []).forEach((c, i) => { if (!c?.card) return; if (!by.has(c.card)) by.set(c.card, []); by.get(c.card).push(`quick-trial-copy-${i + 1}`); });
  return [...by.values()];
}

export function removedIds(doc, spec) {
  const secs = gridSections(doc); const out = [];
  for (const sc of spec?.sections ?? []) {
    const s = secs[sc.n - 1]; if (!s) continue;
    for (const id of sc.remove ?? []) {
      const hits = s.fluidEngineContext.gridContents.filter((g) => matches(g, id));
      if (hits.length === 1) out.push(String(hits[0].content.value.id));
    }
  }
  return out;
}

/** CHANGE-ONLY (owner 8 Dec 2026, item 15: "only the blocks with the error change; a before/after check fails if an
 * unchanged block changed"): the blocks found on the page before AND after the save that the job did not name, but
 * that changed (pure). named = the full ids of the blocks the job changed (applyLayoutChanges touched). */
export function unchangedBlockFaults(before, after, named = []) {
  const all = (doc) => new Map(gridSections(doc).flatMap((s) => Object.values(s.fluidEngineContext?.gridContents ?? {}))
    .filter((g) => g?.content?.value?.id).map((g) => [String(g.content.value.id), JSON.stringify(canon(g))]));
  const a = all(before); const b = all(after); const ok = new Set(named.map(String));
  return [...a].filter(([id, v]) => b.has(id) && !ok.has(id) && b.get(id) !== v).map(([id]) => id);
}
/** The read-back check for saveDocument: null when the saved page equals what was sent, and (plan.named given) no block
 * the job did not name changed. */
export const readBackCheck = (before, after, plan) => {
  if (JSON.stringify(canon(gridSections(after))) !== plan.expected) return 'the page did not read back as sent';
  if (!plan.named) return null;
  const moved = unchangedBlockFaults(before, after, plan.named);
  return moved.length ? `CHANGE-ONLY FAULT: ${moved.length} block(s) the job did not name changed (${moved.slice(0, 3).join(', ')})` : null;
};
