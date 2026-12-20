// THE PAGE FROM THE BLOCK LIST (work order 3 W4 D, owner 3 Dec 2026): ONE generic script for every site and page.
// The page list (data/clients/<id>/design/layout/<page>.json, checked by scripts/layout-check.mjs, its design made by
// scripts/design-from-layout.mjs from the SAME list) -> the page: made if missing (a copy of the site's empty page),
// exactly as many sections as the list, the pictures uploaded when the library lacks them, and ONE quick.mjs job made
// with the makers the tool already has (layout-changes.mjs add kinds: text, line, image, button, shape, code, copy),
// saved through the save queue (quick-queue.sh: the save check, the try, read back, the compare with the design).
// UNITS: the FIRST copy of every unit is built first and looked at (1440 + 390 pictures); then `--copies` makes the
// other copies FROM the built first copy (a block copy keeps every value; only words, picture and link change).
// A FIX IS A CHANGE IN THE LIST: then the design and the page are both made again (a design older than its list is
// refused). No program per page: the job is written by this script only (job.madeBy = "build-from-layout");
// quick-queue.sh refuses any other job that adds blocks unless it is marked "revision": true (a revision of an
// existing site).
//   SQSP_SITE_URL=<site> node squarespace/build-from-layout.mjs <clientId> <page>            build (or the first copies)
//   SQSP_SITE_URL=<site> node squarespace/build-from-layout.mjs <clientId> <page> --copies   the other copies of units
//   SQSP_SITE_URL=<site> node squarespace/build-from-layout.mjs <clientId> <page> --change-only   FIX AN EXISTING PAGE IN
//                                                       PLACE: only the blocks that differ from the list (change-only.mjs)
//   SQSP_SITE_URL=<site> node squarespace/build-from-layout.mjs <clientId> <page> --clean-only  the old blocks and the
//                                                       leftover sections off, every section setting set; nothing added
//   SQSP_SITE_URL=<site> node squarespace/build-from-layout.mjs <clientId> <page> --look-except "<part heading words>"
//                                                       the site kit WITHOUT that one part (it waits for the owner's board
//                                                       OK); the finish gate keeps it open until it is saved (work order 6)
//   SQSP_SITE_URL=<site> node squarespace/build-from-layout.mjs <clientId> <page> --no-look  the whole kit waits (a hidden
//                                                       test page only; the gate fails "SITE KIT OFF" until it is saved)
// WORK ORDER 6 (8 Dec 2026): only a list the converter made is built (squarespace/list-origin.mjs); the build writes a
// METHOD STAMP in its record; the LIVE CHECK after the save (squarespace/live-check.mjs) FAILS the build on a new fault,
// stacked / doubled blocks, a block count other than the list's or a colour stored the wrong way; the save log keeps
// every run; a new page is copied ONLY from an EMPTY page (site.json copyFrom); "done" = a passed finish gate after it.
//   node squarespace/build-from-layout.mjs <clientId> <page> --dry        write the job only, save nothing
//   node squarespace/build-from-layout.mjs <clientId> <page> --record     (read only) the gate's record of a page built from THIS list
//   node squarespace/build-from-layout.mjs --queue-check <job.json ...>   (quick-queue.sh) exit 1 on a refused job
import { pacedEval } from './site-pace.mjs';
import { embedValue } from './embed-value.mjs';
import { docSpotItems } from './video-spots.mjs';
import { assertNotOwnerManaged } from './hard-rules.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { queueTotalMs } from './queue-steps.mjs';
import { accordionValue } from './look-rules.mjs';
import { textHtml, codeHtml, codeVars, codePartText, photoCornersRules, designDir, layoutDir, alignOf, focalOf, cardOf, kindOf, accordionBodyHtml, gradientCss, mapLocation, imageLinkValue, imageOverlayValue, buttonAlignValue, cardGradientCss, labelColoursPart, NO_FILL, strokeValue, videoValue, searchValue, scrollingValue, schedulingValue, mergeUnder } from './layout-list.mjs';
import { toLayout } from './layout-changes.mjs';
import { readGrid, editBlock } from '../scripts/grid-edit.mjs';
import { drawingOf, drawingPath } from './design-file.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
export const buildDir = (client) => path.join(layoutDir(client), 'build');
const KIND = { text: 'website.components.html', button: 'website.components.button', line: 'website.components.horizontalrule', image: 'website.components.imageFluid', shape: 'website.components.shape', code: 'website.components.code', accordion: 'website.components.accordion', form: 'website.components.form', map: 'website.components.map', video: 'website.components.video', search: 'website.components.search', scrolling: 'website.components.scrolling', scheduling: 'website.components.acuity', embed: 'website.components.embed' };
const pct = (n) => Object.fromEntries(['top', 'right', 'bottom', 'left'].map((k) => [k, { unit: '%', value: n }]));
import { designValue, declaredSig, offsetWhyOf, dividerValue, photoGradientCss, shapeGradientCss, listVariantCss, variantHeading } from './design-options.mjs';
// one px for every corner, or [tl, tr, br, bl] each its own (the image block's Design corner radius, owner 8 Dec 2026)
const CORNER_AT = { topLeft: 0, topRight: 1, bottomRight: 2, bottomLeft: 3 };
const radii = (r) => ({ borderRadii: Object.fromEntries(['topLeft', 'topRight', 'bottomLeft', 'bottomRight'].map((k) => [k, { unit: 'px', value: (Array.isArray(r) ? r[CORNER_AT[k]] : r) ?? 0 }])) });

/** quick-queue.sh: a job that ADDS blocks is a build job: only build-from-layout writes those (W4 E), or a revision. */
export function queueRefusal(job) {
  const adds = (job?.changes?.sections ?? []).some((s) => (s.add ?? []).length);
  if (!adds || job.madeBy === 'build-from-layout' || job.revision === true) return null;
  return 'a job that adds blocks comes only from squarespace/build-from-layout.mjs (a block list; work order 3 W4 E); a revision of an existing site is marked "revision": true';
}

/** The transforms of a block with an Offset (D6: the last choice; per device; the save check allows it up to 20px). */
function offsetValue(o) {
  if (!o) return {};
  const t = (xy) => ({ offset: { x: { unit: 'px', value: xy?.[0] ?? 0 }, y: { unit: 'px', value: xy?.[1] ?? 0 } }, opacity: { unit: '%', value: 100 }, origin: { x: { unit: '%', value: 50 }, y: { unit: '%', value: 50 } }, rotation: { z: { unit: 'deg', value: 0 } }, scale: { x: { unit: '%', value: 100 }, y: { unit: '%', value: 100 } }, skew: { x: { unit: 'deg', value: 0 }, y: { unit: 'deg', value: 0 } } });
  return { transforms: t(o.d), ...(o.m ? { breakpointOverrides: { system_mobile: { transforms: t(o.m) } } } : {}) };
}

/** A text card's container styles (pure; W1 trial real-card): the background ON with a visible fill, corners and
 *  padding in % of the block width; the phone padding in breakpointOverrides.system_mobile. */
export function cardStyles(textCS, c, nativeColor) {
  const cs = { ...structuredClone(textCS), backgroundEnabled: true, backgroundColor: nativeColor(/^[a-zA-Z][a-zA-Z0-9-]*$/.test(String(c.fill)) ? { palette: c.fill } : c.fill), ...radii(c.radius), padding: pct(c.pad.d) };
  return { containerStyles: cs, mobile: { ...structuredClone(cs), padding: pct(c.pad.m) } };
}

/**
 * One list block -> one add part of a quick.mjs job (pure). ctx = { img: name -> library id, textCS (a text block's
 * container styles: no background, no padding), nativeHtml, nativeColor, codeOf(name) -> html, accordion (the site's
 * sample accordion block, shell templates.json), formOf(name) -> the site's clean form block of that form }.
 */
/** One list block -> its add part WITH its general Design options (owner 6 Dec 2026; design-options.mjs): transforms
 *  (and the phone's own), blur, blend, stroke, drop shadow, corners merged into the block value; a gradient shape has no
 *  native fill (its gradient = a block CSS part written after the save, shapeGradientPart). Pure. */
export function partOf(b, ctx) {
  const p = designPartOf(b, ctx);
  // THE KEEP (owner Q-P4-LIVE-BACK, 11 Dec 2026; squarespace/live-back.mjs): the stored settings a page read back from the
  // live site has and the list has no field for (an animation, a shadow ...), merged UNDER the list's own fields (a
  // later grid-page change of a list field still wins)
  return b.keep && typeof b.keep === 'object' ? { ...p, value: mergeUnder(b.keep, p.value ?? {}) } : p;
}
function designPartOf(b, ctx) {
  const p = basePartOf(b, ctx);
  if (!b.design && !b.mdesign && !(b.type === 'shape' && b.gradient)) return p;
  const dv = designValue(b, ctx.nativeColor);
  const v = { ...(p.value ?? {}) };
  for (const [k, val] of Object.entries(dv)) {
    if (k === 'containerStyles') v.containerStyles = { ...(v.containerStyles ?? {}), ...val };
    else if (k === 'breakpointOverrides') {
      // the phone containerStyles are MERGED (a phone Fill button + a phone transform: the shallow merge dropped the Fill)
      const pm = v.breakpointOverrides?.system_mobile ?? {}; const add = val.system_mobile ?? {};
      const cs = (pm.containerStyles || add.containerStyles) ? { containerStyles: { ...(pm.containerStyles ?? {}), ...(add.containerStyles ?? {}) } } : {};
      v.breakpointOverrides = { ...(v.breakpointOverrides ?? {}), system_mobile: { ...pm, ...add, ...cs } };
    }
    else v[k] = val;
  }
  if (b.type === 'shape' && b.gradient) v.backgroundColor = ctx.nativeColor({ palette: 'white', alpha: 0 });
  return { ...p, value: v };
}

function basePartOf(b, ctx) {
  const base = { d: b.d, m: b.m, z: b.z ?? 30, dva: alignOf(b, 'd'), va: alignOf(b, 'm'), ...(b.dvis === false ? { dvis: false } : {}), ...(b.mvis === false ? { mvis: false } : {}), ...(b.pin === true ? { pin: true } : {}), ...(b.lock === true ? { lock: true } : {}) };
  const off = offsetValue(b.offset);
  if (b.type === 'text') {
    const c = cardOf(b);
    if (!c) return { type: 'text', ...base, html: ctx.nativeHtml(textHtml(b)), value: { containerStyles: ctx.textCS, ...off } };
    const st = cardStyles(ctx.textCS, c, ctx.nativeColor);
    const bo = { ...(off.breakpointOverrides ?? {}) }; bo.system_mobile = { ...(bo.system_mobile ?? {}), containerStyles: st.mobile };
    return { type: 'text', ...base, html: ctx.nativeHtml(textHtml(b)), value: { containerStyles: st.containerStyles, ...off, breakpointOverrides: bo } };
  }
  if (b.type === 'accordion') {
    if (!ctx.accordion) throw new Error(`${b.at}: the site has no sample accordion block (node scripts/layout-shell.mjs <id>)`);
    return { type: 'accordion', template: ctx.accordion, ...base, items: b.items.map((it) => ({ title: it.title, description: accordionBodyHtml(it.body) })), value: { ...accordionValue(), ...(b.titleStyle ? { accordionTitleFont: `heading-${String(b.titleStyle).slice(1)}` } : {}), shouldAllowMultipleOpenItems: !!b.multiple, isExpandedFirstItem: !!b.firstOpen, ...off } }; // the site accordion style (look-rules.mjs ACCORDION_STYLE; owner review 6 Dec 2026)
  }
  // the blocks proven by practice saves (native survey 9 Dec 2026): their whole value from layout-list.mjs
  // the native SCHEDULING (Acuity) block (owner, Phase 1 item 2; practice proof 10 Dec 2026): the site's own Acuity account
  if (b.type === 'scheduling') return { type: 'scheduling', ...base, value: { ...schedulingValue(ctx.site?.scheduling), ...off } };
  if (b.type === 'video') return { type: 'video', ...base, value: { ...videoValue(b.url), ...off } };
  // 14 Dec 2026 (owner: "videos on the website are never playable"): a TikTok / Vimeo video = the native EMBED block
  // with ONE player iframe (squarespace/embed-value.mjs; practice proof 14 Dec 2026), never a flat picture of the video
  if (b.type === 'embed') { const v = embedValue(b.url); if (!v) throw new Error(`${b.at}: an embed block takes a TikTok / YouTube / Vimeo link or TikTok id (url)`); return { type: 'embed', ...base, value: { ...v, ...off } }; }
  if (b.type === 'search') return { type: 'search', ...base, value: { ...searchValue(b), ...off } };
  if (b.type === 'scrolling') return { type: 'scrolling', ...base, value: { ...scrollingValue(b), ...off } };
  if (b.type === 'form') {
    const tpl = ctx.formOf(b.form);
    if (!tpl) throw new Error(`${b.at}: the site has no clean sample of form "${b.form}" (SQSP_SITE_URL=<site> node scripts/layout-shell.mjs <id> --seed-form ${b.form})`);
    return { type: 'copy', template: tpl, ...base, ...(b.offset ? { value: off } : {}) };
  }
  // W5 (4 Dec 2026): a MAP = a copy of the site's sample map block (its style, labels, controls) with the list's place
  if (b.type === 'map') {
    if (!ctx.map) throw new Error(`${b.at}: the site has no sample map block (put one on the samples page: node squarespace/editor-add-block.mjs zz-layout-samples 1 map; then node scripts/layout-shell.mjs <id>)`);
    return { type: 'copy', template: ctx.map, ...base, value: { location: mapLocation(b.place), ...off } };
  }
  if (b.type === 'line') return { type: 'line', ...base, ...(b.offset ? { value: off } : {}) };
  if (b.type === 'image') {
    if (!ctx.img[b.img]) throw new Error(`${b.at}: picture "${b.img}" is not in the site's library yet`);
    // the card-photo gradient (look kit 17; W4B-2, 5 Dec 2026): built as a photo shade in the page's gradient part
    // (gradientPart); then no flat native overlay under it, as the design draws it (one wash, not two)
    if (b.gradient && b.gradient !== 'card') throw new Error(`${b.at}: gradient "${b.gradient}" (only "card")`);
    return { type: 'image', imageId: ctx.img[b.img], alt: b.alt ?? '', ...base, value: { stretch: b.fit !== 'fit', ...(b.mask ? { imageCropType: 'mask', imageMask: b.mask } : radii(b.radius)), ...imageLinkValue(b.href), ...imageOverlayValue(b.gradient ? 0 : b.overlay, ctx.nativeColor, b.overlayColor), ...off } };
  }
  if (b.type === 'button') { const v = { ...(b.offset ? off : {}), ...buttonAlignValue(b.align, { fill: b.fill ?? null, mfill: b.mfill ?? null }) }; return { type: 'button', ...base, text: b.text, href: b.href, style: b.style ?? 'primary', ...(Object.keys(v).length ? { value: v } : {}) }; }
  if (b.type === 'shape') {
    // 4 Dec 2026: fill "none" = the palette white at 0 (transparent, as the editor writes it) + a native stroke (map row
    // shape.stroke): the owner's frame line over a photo. layout-changes merges containerStyles into the template's.
    // fill "theme" (live read-back, 11 Dec 2026): Squarespace's own shape colour that follows the section's theme
    // fillAlpha (15 Dec 2026, map row shape.colour "with see-through"): the palette colour's own alphaModifier / an rgba custom colour
    const see = (f) => (b.fillAlpha == null ? f : /^#[0-9a-f]{6}$/i.test(String(f)) ? `rgba(${[1, 3, 5].map((i) => parseInt(String(f).slice(i, i + 2), 16)).join(',')},${b.fillAlpha})` : { ...f, alpha: b.fillAlpha });
    const fill = b.fill === NO_FILL ? ctx.nativeColor({ palette: 'white', alpha: 0 }) : b.fill === 'theme' ? { type: 'THEME_COLOR' } : ctx.nativeColor(see(/^[a-zA-Z]+$/.test(String(b.fill)) ? { palette: b.fill } : b.fill));
    // the native outline (value.shape: rectangle / circle / arched-window) and Stretch (containerStyles.stretchedToFill;
    // false = the shape keeps its proportions, owner method 4: a number circle stays a true circle at every size)
    // EVERY SHAPE SETTING EXPLICIT (owner, 11 Dec 2026, Root & Rise build 4: 12 card shapes got no Stretch, Squarespace
    // saved stretchedToFill false and drew them as narrow squares): the outline and Stretch are always written; with no
    // value in the list a card / rectangle = Stretch ON, a circle or another outline = Stretch OFF (owner method 4)
    const outline = b.outline ?? 'rectangle';
    const stretch = typeof b.stretch === 'boolean' ? b.stretch : outline === 'rectangle';
    const cs = { ...(b.stroke ? { blendMode: 'normal', stroke: strokeValue(b.stroke, ctx.nativeColor) } : {}), stretchedToFill: stretch };
    return { type: 'shape', ...base, value: { backgroundColor: fill, shape: outline, containerStyles: cs, ...(outline === 'circle' ? {} : radii(b.radius)), ...off } };
  }
  // a PHOTO code part (arch photos, owner 8 Dec 2026): its picture's library address (src) + focal point (codeVars)
  if (b.type === 'code' && b.img && !ctx.imgUrl?.[b.img]) throw new Error(`${b.at}: picture "${b.img}" has no library address yet`);
  if (b.type === 'code') return { type: 'code', ...base, html: codeHtml(ctx.codeOf(b.part), b.img ? codeVars(b, ctx.site, `${ctx.imgUrl[b.img]}?format=1500w`) : b.vars), ...(b.offset ? { value: off } : {}) };
  throw new Error(`${b.at}: the build does not make a ${b.type} block`);
}

/** THE BUILDER'S CONTEXT for partOf (pure; one place, also used by the live read-back's exact check): img = picture
 *  name -> library id, imgUrl = name -> library address (photo code parts), templates = the shell's templates.json,
 *  samples = knowledge/page-data-study/samples/block-templates.json, P = recipes/section-parts.mjs. */
export function buildCtx({ site, dir, img = {}, imgUrl = {}, templates = {}, samples, P }) {
  const html = (Array.isArray(samples) ? samples : Object.values(samples ?? {})).find((g) => g.content?.value?.definitionName === 'website.components.html')?.content.value.value;
  const textCS = structuredClone(html.containerStyles); textCS.backgroundEnabled = false;
  const z = { unit: '%', value: 0 }; textCS.padding = { top: z, bottom: z, left: z, right: z };
  return { img, textCS, nativeHtml: P.nativeHtml, nativeColor: P.nativeColor, codeOf: (n) => codePartText(site, dir, n), site, imgUrl,
    accordion: templates.blocks?.accordion ?? null, map: templates.blocks?.map ?? null, formOf: (n) => templates.forms?.[site.forms?.[n]?.id] ?? null };
}

/** The site's foundation.json (its text style sizes), read from site.json "styles" (a file name next to the client). */
export function foundationOf(site, client) {
  try { const f = typeof site?.styles === 'string' ? site.styles : 'foundation.json'; return JSON.parse(fs.readFileSync(path.join(designDir(client), '..', f), 'utf8')); } catch { return null; }
}
/** Every transform signature the list declares (pure; design-options.mjs declaredSig). */
export const designSigs = (x) => [...new Set(x.sections.flatMap((s) => (s.blocks ?? []).map(declaredSig)).filter(Boolean))];

/** The card of a unit block (pure; owner W5H, 4 Dec 2026): "s<n> <unit entry>#<copy>", the build record's unit name + the
 * copy. quick.mjs groups the try's copies by it (the 14px empty-row rule is not used inside one card). */
export const cardKey = (s, b) => (b?.unit ? `s${s.n} ${b.unitEntry}#${b.copy}` : null);

/** A unit copy (2nd, 3rd ...) made FROM the built first copy (pure). first = its gridContents entry on the page. */
export function copyPartOf(b, first, ctx) {
  // A PICTURE is a new picture block with the SAME values as the first copy (partOf: the list gives every copy the
  // same radius, fit and place inside the unit), so its library picture is set the one proven way (buildBlock)
  if (b.type === 'image') return partOf(b, ctx);
  const p ={ type: 'copy', template: first, d: b.d, m: b.m, z: b.z ?? 30, dva: alignOf(b, 'd'), va: alignOf(b, 'm'), ...(b.dvis === false ? { dvis: false } : {}), ...(b.mvis === false ? { mvis: false } : {}) };
  if (b.type === 'text') p.html = ctx.nativeHtml(textHtml(b));
  if (b.type === 'button') p.value = { buttonText: b.text, buttonLink: b.href };
  return p;
}

/** May the build move a picture's focal point (pure)? Yes when it is still the upload's middle or the build set it
 *  itself (mine = what build/focal.json remembers). Else the reason it may not (a point another tool set). */
/** Is the uploaded picture of a name stale (pure)? im = site.json images.<name>, uploaded = the file recorded at its
 *  upload (build/images-files.json; none for uploads before 9 Dec 2026). Stale: the recorded file is not the site.json
 *  file, or nothing is recorded and the name points at a crop (list-photo-sharpness.mjs --write sets "uncropped"). */
export const staleUpload = (im, uploaded) => !!im?.file && (uploaded ? uploaded !== im.file : !!im.uncropped);
export function focalMoveRefusal(name, now, want, mine = null) {
  const near = (a, b) => Math.abs(a.x - b.x) <= 0.004 && Math.abs(a.y - b.y) <= 0.004;
  if (near(now, { x: 0.5, y: 0.5 }) || (mine && near(now, mine))) return null;
  return `picture ${name}: its library item has the focal point ${now.x},${now.y}, set by another tool or page (one picture = one focal point on the whole site), and site.json says ${want.x},${want.y}: put the right point in site.json, or give the other crop its own picture name (its own library item)`;
}

/** The built block of a list block on the page section (pure): same kind at the same place (desktop; a block hidden on
 *  desktop, a phone copy's twin: its phone place). null when not found exactly once. */
export function builtOf(section, b) {
  const desk = b.dvis !== false;
  const want = toLayout(desk ? b.d : b.m);
  const hits = (section?.fluidEngineContext?.gridContents ?? []).filter((g) => g.content?.value?.definitionName === KIND[b.type]
    && (g.layout?.desktop?.visible !== false) === desk
    && ['x', 'y'].every((k) => g.layout?.[desk ? 'desktop' : 'mobile']?.start?.[k] === want.start[k] && g.layout?.[desk ? 'desktop' : 'mobile']?.end?.[k] === want.end[k]));
  // two blocks of one kind on the SAME cells (a card and its offset frame, 19 Dec 2026 samleedesign Contact / Book: the
  // record found neither) are told apart by their layer: the build writes the list's z as the layout zIndex
  const side = desk ? 'desktop' : 'mobile';
  const byZ = hits.length > 1 && b.z != null ? hits.filter((g) => g.layout?.[side]?.zIndex === b.z) : hits;
  return byZ.length === 1 ? byZ[0] : null;
}

/**
 * ONE MORE TRY AFTER A WAIT (15 Dec 2026, Northwind /new-home 12:21): right after a save the side steps (fix-ladders, the
 * fit's places, video spots) said "the page /new-home gave no collection id" / "the signed-in view shows no page
 * sections"; a read a minute later worked. fn() again once after waitMs when its error is such a passing read error;
 * any other error, or the second failure, is thrown on.
 */
export const PASSING_READ = /gave no collection id|no collection id|shows no page sections/;
export async function oneMoreTry(fn, { what = 'the page read', waitMs = 60000, log = () => {}, when = PASSING_READ } = {}) {
  try { return await fn(); } catch (e) {
    if (!when.test(String(e?.message ?? e))) throw e;
    log(`${what}: ${String(e?.message ?? e).split('\n')[0].slice(0, 160)}; tried again in ${Math.round(waitMs / 1000)} s`);
    await new Promise((w) => setTimeout(w, waitMs));
    return fn();
  }
}

/**
 * The record of the built page that the gate reads (pure; W2: design/layout/<page>.built.json): the unit copies by
 * block id (REPEAT DRIFT compares every copy with the first ON THE PAGE) and the list's reasons for each Offset and
 * phone copy. x = the expanded list, doc = the page document after the save. -> { units, reasons, missing }
 */
export function builtRecordOf(x, doc) {
  const docSecs = (doc?.regions ?? []).flatMap((rg) => rg.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
  const units = []; const reasons = { offsets: {}, phoneCopies: {}, designs: designSigs(x) }; const missing = [];
  gridOnly(x).forEach((s, i) => {
    const idOf = (b) => { const g = builtOf(docSecs[i], b); if (!g) missing.push(b.at); return g ? String(g.content.value.id) : null; };
    const byEntry = new Map();
    for (const b of s.blocks) {
      const id = idOf(b);
      if (id && offsetWhyOf(b)) reasons.offsets[id] = offsetWhyOf(b); // list offset.why or the why next to a Design offset (16 Dec 2026)
      if (id && b.phoneCopyWhy) reasons.phoneCopies[id] = b.phoneCopyWhy;
      if (b.unit) {
        const name = `s${s.n} ${b.unitEntry}`;
        if (!byEntry.has(name)) byEntry.set(name, []);
        const copies = byEntry.get(name); (copies[b.copy] ??= []).push(id);
      }
    }
    for (const [name, copies] of byEntry) units.push({ name, copies });
  });
  return { units, reasons, missing };
}

/** Writes design/layout/<page>.built.json from the list and the page document (the WHOLE file: the list is the one
 *  truth). A list block not found once on the page is a fault: no record is written. */
export async function writeBuiltRecord(client, page, x, doc, log = console.log, stamp = null) {
  const { builtFile } = await import('./approvals.mjs');
  const rec = builtRecordOf(x, doc);
  if (rec.missing.length) throw new Error(`the record of the built page: ${rec.missing.length} list block(s) not found once on the page (${rec.missing.slice(0, 4).join('; ')})`);
  const f = builtFile(client, page);
  // work order 6: the record carries the METHOD STAMP (method, check version, tool commit, list fingerprint + origin, site
  // kit on / off / except, the live check result) and the gate result is added by finish-page.mjs when it passes
  fs.writeFileSync(f, `${JSON.stringify({ madeBy: 'build-from-layout', at: new Date().toISOString(), ...(stamp ? { stamp } : {}), gate: null, units: rec.units, reasons: rec.reasons }, null, 1)}\n`);
  log(`record for the gate: ${path.relative(ROOT, f)} (${rec.units.length} unit(s), ${Object.keys(rec.reasons.offsets).length} offset reason(s), ${Object.keys(rec.reasons.phoneCopies).length} phone copy reason(s))`);
  return f;
}

/**
 * THE FIT'S PLACES GO INTO THE GRID PAGE (14 Dec 2026, orla The Book: fit-short-texts widened 2 blocks after the
 * build; the grid page and the list still had the old places, so the next change-only STOPPED "LIVE PAGE CHANGED" and
 * the 2 widenings were put into the grid by hand). Pure. html = the grid page; fit = fit-short-texts.json ({ sections:
 * [{ n, blocks: [{ id, d, fill? }] }] }); x = the expanded list the build came from; doc = the page read BEFORE the fit
 * (its blocks stand at the list's places). Each widened block is found in the list by its id (builtOf), then in the
 * grid page by the list key (s<n> b<k>); it is moved only when the grid page still has the list's place there.
 * -> { html, edits: [log entries for grid-rounds/<page>-edits.jsonl], done: [lines], skipped: [lines] }
 */
export function fitIntoGrid(html, fit, x, doc) {
  const docSecs = (doc?.regions ?? []).flatMap((rg) => rg.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
  const secs = gridOnly(x); let h = html; const edits = []; const done = []; const skipped = [];
  const bare = (id) => String(id ?? '').replace(/^yui_3_17_2_1_/, '');
  for (const fs_ of fit?.sections ?? []) {
    const n = Number(fs_.n); const ls = secs[n - 1];
    for (const f of fs_.blocks ?? []) {
      const at = `s${n} block ${bare(f.id)}`;
      const b = ls?.blocks.find((lb) => { const g = builtOf(docSecs[n - 1], lb); return g && bare(g.content.value.id).endsWith(bare(f.id)); });
      if (!b) { skipped.push(`${at}: not found in the list at its list place (put its place [${f.d}] into the grid page by hand)`); continue; }
      const k = Number(/^b(\d+)$/.exec(b.key ?? '')?.[1]); const ref = `s${n} b${k}`;
      const gb = readGrid(h)[n - 1]?.blocks[k - 1];
      const already = gb && JSON.stringify(gb.d) === JSON.stringify(f.d);
      if (already && f.fill == null) { done.push(`${ref}: the grid page has the fit's place [${f.d}] already`); continue; }
      if (!gb || (!already && JSON.stringify(gb.d) !== JSON.stringify(b.d))) { skipped.push(`${ref}: the grid page has [${gb?.d ?? 'no block'}], not the list's [${b.d}] (put the fit's place [${f.d}] in by hand)`); continue; }
      try {
        const r = already ? { html: h, before: gb.d, after: f.d, ref: { section: n, block: k, words: gb.words.slice(0, 60) } } : editBlock(h, ref, 'place', 'd', f.d); h = r.html;
        if (!already) edits.push({ cmd: 'place', block: ref, ref: r.ref, dev: 'd', args: f.d, by: `${f.by ?? 'fit-short-texts'} after the build` });
        let note = '';
        if (typeof f.fill === 'boolean' && b.type === 'button') {
          // the fit's Fill is the desktop's; the phone keeps its own (data-mfill when it differs)
          const g2 = readGrid(h)[n - 1].blocks[k - 1]; const phone = b.mfill ?? b.fill ?? false;
          let tag = g2.tag.replace(/\sdata-(m?)fill="[^"]*"/g, '');
          tag = tag.replace(/>$/, ` data-fill="${f.fill}"${phone !== f.fill ? ` data-mfill="${phone}"` : ''}>`);
          h = h.slice(0, g2.at) + tag + h.slice(g2.at + g2.tag.length); note = ` + Fill ${f.fill ? 'on' : 'off'}`;
        }
        done.push(`${ref} "${r.ref.words.slice(0, 30)}" desktop [${r.before}] -> [${r.after}]${note}`);
      } catch (e) { skipped.push(`${ref}: ${e.message}`); }
    }
  }
  return { html: h, edits, done, skipped };
}

/** The fit's SAVED blocks (pure): fit-short-texts.json written since `since`, each block kept only when the page read
 *  after the fit has it at the fit's desktop place (a failed save = nothing). -> the fit with only those blocks */
export function fitSaved(fit, after, since = 0) {
  if (!fit || !(Date.parse(fit.at) >= since)) return { sections: [] };
  const secs = (after?.regions ?? []).flatMap((rg) => rg.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
  const bare = (id) => String(id ?? '').replace(/^yui_3_17_2_1_/, '');
  const at = (n, id) => (secs[n - 1]?.fluidEngineContext.gridContents ?? []).find((g) => bare(g.content?.value?.id).endsWith(bare(id)));
  const lines = (l) => (l?.start && l?.end ? [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2] : null);
  return { sections: (fit.sections ?? []).map((s) => ({ n: s.n, blocks: (s.blocks ?? []).filter((b) => JSON.stringify(lines(at(s.n, b.id)?.layout?.desktop)) === JSON.stringify(b.d)) })).filter((s) => s.blocks.length) };
}

/** Two saved change lists in one (pure): by section, a block of the later list replaces the same block of the earlier. */
export function mergeFitSections(a, b) {
  const by = new Map();
  for (const x of [a, b]) for (const sec of x?.sections ?? []) { const m = by.get(sec.n) ?? new Map(); for (const bl of sec.blocks ?? []) m.set(String(bl.id), bl); by.set(sec.n, m); }
  return { sections: [...by.entries()].sort((p, q) => p[0] - q[0]).map(([n, m]) => ({ n, blocks: [...m.values()] })).filter((x) => x.blocks.length) };
}

/** After the fit (build step): its saved places into the grid page + the edits log, and the live record from the page
 *  after the fit (written only when the page changed since the build's own save record). dirs = { design, layoutEdit,
 *  backups } (tests). -> { done, skipped, record } */
export async function fitIntoRecords({ client, page, site, x, before, after, since, log = console.log, dirs = {} }) {
  const LS = await import('./live-seen.mjs');
  const host = new URL(site).hostname.split('.')[0];
  const fitFile = path.join(dirs.layoutEdit ?? path.join(ROOT, 'data', 'layout-edit'), host, page, 'fit-short-texts.json');
  const ladFile = path.join(path.dirname(fitFile), 'fix-ladders.json');
  // the fit's and the fix ladders' saves (same layout-edit change list; the ladders ran last, so theirs win)
  // each block names the tool that moved it (15 Dec 2026: the ladders' moves were logged as "fit-short-texts after the
  // build" and the next session looked for the mover in the wrong tool)
  const by = (x, name) => ({ sections: x.sections.map((sc) => ({ ...sc, blocks: sc.blocks.map((b) => ({ ...b, by: name })) })) });
  const fit = mergeFitSections(by(fitSaved(readJson(fitFile, null), after, since), 'fit-short-texts'), by(fitSaved(readJson(ladFile, null), after, since), 'fix-ladders'));
  const out = { done: [], skipped: [], record: null };
  if (fit.sections.length) {
  const dDir = dirs.design ?? designDir(client); const gf = path.join(dDir, `grid-${page}.html`);
  if (!dirs.design) assertNotOwnerManaged(client, page);
  if (!fs.existsSync(gf)) out.skipped.push(`no grid page ${path.basename(gf)}`);
  else {
    const html = fs.readFileSync(gf, 'utf8'); const r = fitIntoGrid(html, fit, x, before);
    if (r.html !== html) {
      const bdir = dirs.backups ?? path.join(ROOT, 'data', 'clients', client, 'backups'); fs.mkdirSync(bdir, { recursive: true });
      fs.copyFileSync(gf, path.join(bdir, `grid-${page}-before-fit-${new Date().toISOString().replace(/[:.]/g, '-')}.html`));
      fs.writeFileSync(gf, r.html);
      const lf = path.join(dDir, 'grid-rounds', `${page}-edits.jsonl`); fs.mkdirSync(path.dirname(lf), { recursive: true });
      for (const e of r.edits) fs.appendFileSync(lf, `${JSON.stringify({ at: new Date().toISOString(), ...e })}\n`);
    }
    out.done = r.done; out.skipped = r.skipped;
  }
  }
  for (const l of out.done) log(`fit into the grid page: ${l}`);
  for (const l of out.skipped) log(`NEEDS A LOOK: the fit's place not put into the grid page: ${l}`);
  // the live record: the tool's own fit is no foreign change; the list does not have its places yet (the grid page
  // does: a look round + convert, then change-only goes on)
  const rec = LS.readLiveRecord(client, page, dirs.root ?? ROOT);
  if (!rec || rec.fingerprint !== LS.liveFingerprint(after)) {
    out.record = { ...LS.savedRecord(after, { by: 'fit-short-texts.mjs / fix-ladders.mjs after the build (layout-edit.mjs saves)', list: null }), note: `the short-text fit / fix ladders saved ${fit.sections.reduce((a, s) => a + s.blocks.length, 0)} block place(s) after the build; ${out.skipped.length ? 'NOT all are in the grid page (NEEDS A LOOK lines)' : 'they are in the grid page now'}: look at the grid page, convert the list again (grid-design.mjs done), then change-only goes on` };
    LS.writeLiveRecord(client, page, out.record, dirs.root ?? ROOT);
    log(`live record: the page after the fit (${out.record.fingerprint})`);
  }
  return out;
}

/** The list's GRID sections (a native list section has no blocks; the page's grid sections are counted apart). */
export const gridOnly = (x) => x.sections.filter((s) => kindOf(s) === 'grid');

/** The ONE page CSS part of a page's gradient backgrounds (pure): '' when the list has none. ids = the real section id
 *  of each list section (in the list's order). */
export const gradientPartHeading = (page) => `${page} > gradients (block list)`;
/** Did the TOOL make this page on this site (data/builder/own-pages.json, pages-data.mjs create)? Then any section the
 *  list does not have is a leftover of the page it was copied from (6 Dec 2026). */
/** Is this a NEW-SITE card (job.json kind "new-site")? Its template's demo pages get the design with no OK (14 Dec 2026). */
export function newSiteCard(client, root = ROOT) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'data', 'clients', client, 'job.json'), 'utf8')).kind === 'new-site'; } catch { return false; }
}
export function ownPageOf(page, site, file = path.join(ROOT, 'data', 'builder', 'own-pages.json')) {
  const list = readJson(file, []); const host = (u) => String(u ?? '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  return Array.isArray(list) && list.some((p) => p.urlId === page && p.site && host(p.site) === host(site));
}
/** The section layout the grid design is drawn with (the shell's section: full width background, wide content,
 *  centred, middle, no animation); written on every built section so none keeps a copied page's value (6 Dec 2026). */
export const SECTION_LAYOUT = { backgroundWidth: 'background-width--full-bleed', horizontalAlignment: 'horizontal-alignment--center', verticalAlignment: 'vertical-alignment--middle', contentWidth: 'content-width--wide', customContentWidth: 50, sectionAnimation: 'none', backgroundMode: 'image' };
export function gradientPart(x, ids, site = null) {
  const rules = x.sections.map((s, i) => {
    const g = s.background?.gradient; if (!g) return null;
    const sel = `section[data-section-id="${ids[i]}"]`;
    // owner 6 Dec 2026: a PHOTO + a gradient over it (the photo = the native background; the gradient on its ::after);
    // a gradient alone with layers / a phone version: the same layers on the background itself
    if (s.background.img || g.layers || g.m) return photoGradientCss(sel, g, { less: true, onBackground: !s.background.img });
    return gradientCss(sel, g, { less: true });
  }).filter(Boolean);
  // the card-photo gradients (W4B-2): one photo shade per card photo, found by its file name in its own section
  x.sections.forEach((s, i) => (s.blocks ?? []).forEach((b) => { if (b.type === 'image' && b.gradient === 'card') rules.push(cardGradientCss(ids[i], site?.images?.[b.img]?.file ?? b.img, b.overlayColor)); }));
  // list sections with a SECTION VARIANT (owner 6 Dec 2026: the site-wide list look + this section's variant)
  const variants = []; // after the gradient part, each its own part (its own heading; never inside the gradient part)
  x.sections.forEach((s, i) => { if (s.list?.variant && site?.readLook) variants.push(`/* ${variantHeading(x.page, s.n ?? i + 1)} */
${listVariantCss(site.readLook(s.list.variant), `section[data-section-id="${ids[i]}"]`)}`); });
  const own = rules.length ? `/* ${gradientPartHeading(x.page)} */\n${mergeSameRules(rules).join('\n')}\n` : '';
  const looks = buttonLookPart(x, ids, site);
  const corners = photoCornerPart(x, ids, site);
  return [own, ...variants.map((v) => `${v}\n`), looks, corners].filter(Boolean).join('\n');
}

/** PHOTO CORNERS (owner 8 Dec 2026, arch / leaf photos: "do NOT put photos in code blocks (the client can't swap the
 *  photo there). Use a NATIVE image block + block CSS for the corners (border-radius per corner) ... allowed under
 *  OWNER-PERMISSIONS ... CSS selectors that survive a rebuild"): ONE part per page, written at every build with the
 *  page's own section ids (never a block id, so no dead CSS). A section whose photos all have the same corners: every
 *  image block of the section (a swapped photo keeps its shape); else each photo by its file name in its section. Pure. */
export const photoCornerHeading = (page) => `photo corners: ${page} - arch and leaf photos by section (owner 8 Dec 2026)`;
export function photoCornerPart(x, ids, site = null) {
  const rules = [];
  x.sections.forEach((s, i) => {
    const imgs = (s.blocks ?? []).filter((b) => b.type === 'image'); const shaped = imgs.filter((b) => b.corners); if (!shaped.length || !ids[i]) return;
    const sec = `section[data-section-id="${ids[i]}"]`; const key = (b) => JSON.stringify(b.corners ?? null);
    if (imgs.every((b) => key(b) === key(shaped[0]))) { rules.push(...photoCornersRules(`${sec} .sqs-block-image .fluid-image-container`, shaped[0].corners)); return; }
    for (const b of shaped) {
      const stem = path.basename(String(site?.images?.[b.img]?.file ?? b.img)).replace(/\.[a-z0-9]+$/i, '').replace(/["\\]/g, '');
      rules.push(...photoCornersRules(['data-src', 'src'].map((a) => `${sec} .sqs-block-image:has(img[${a}*="${stem}"]) .fluid-image-container`).join(',\n'), b.corners));
    }
  });
  return rules.length ? `/* ${photoCornerHeading(x.page)} */\n${[...new Set(rules)].join('\n')}\n` : '';
}

/** EXTRA BUTTON LOOKS (owner 8 Dec 2026, order e: "extra looks (e.g. a light pink button) via section CSS"): ONE part per
 *  page, one shared rule per look (mergeSameRules), each scoped to its section and the button's native style. Pure. */
/** A button's own link as a CSS attribute test (pure): an outside link by its address without the scheme, a page link
 *  by its end ("/contact"); none = no test. */
export const buttonHrefSel = (href) => { const h = String(href ?? '').trim(); if (!h || h === '#') return ''; const q = h.replace(/^https?:\/\//, '').replace(/"/g, ''); return /^https?:\/\//.test(h) ? `[href*="${q}"]` : `[href$="${q}"]`; };
export const buttonLookHeading = (page) => `button look: ${page} - extra button looks by section (owner 8 Dec 2026, order e)`;
export function buttonLookPart(x, ids, site = null) {
  const pal = site?.colours?.palette ?? {}; const c = (v) => (pal[v] ? String(pal[v]).toUpperCase() : String(v));
  const rules = [];
  x.sections.forEach((s, i) => (s.blocks ?? []).forEach((b) => {
    if ((b.type !== 'button' && b.type !== 'form') || !b.look || !ids[i]) return;
    const decl = [b.look.fill ? `background-color: ${c(b.look.fill)} !important; border-color: ${c(b.look.fill)} !important;` : '', !b.look.fill && b.look.border ? `background-color: transparent !important; border-color: ${c(b.look.border)} !important;` : '', b.look.text ? `color: ${c(b.look.text)} !important;` : ''].filter(Boolean).join(' ');
    // (its OWN button: the style AND its link; the Stacy chat, 9 Dec 2026: a pale look of the mass.gov button also hit
    // "Book a free consultation", the other primary button of its section; the block ids are not known yet when the
    // CSS is written, the link is)
    // a WORDS-ONLY look (no fill) is kept off the hover (alexmorgan Services, 13 Dec 2026: "Book a call first" forced
    // blue with !important stayed blue on its own blue hover fill: contrast 1.0); the site's clean hover shows instead
    // ON A PAGE-ONLY LIVE SITE (15 Dec 2026, Northwind Afterglow "Research profile": gold words on a dark card went dark on
    // hover = contrast 1.3): the page kit's hovers have NO fill (outline: a ring in the words' colour; fill: opacity),
    // so the words keep their look on hover too
    // AN OUTLINE LOOK (a frame colour, no fill; 19 Dec 2026, Northwind 2 Research Library: petrol outline buttons on ivory,
    // the site's outline hover turned the words gold = contrast 3.9 -> 1.9) keeps its words and frame on hover too, with
    // NO fill: the hover shows the same readable words as the rest state, whatever the site's hover fill is
    const outline = !b.look.fill && !!b.look.border;
    const rest = b.look.fill || outline || site?.liveSite?.pageOnly === true ? '' : ':not(:hover):not(:focus)';
    // a FORM's look = its submit button (19 Dec 2026, samleedesign Contact: a filled Emerald submit; the native form button
    // takes the site's Primary, gold here)
    // takes the site's Primary, gold here). The live submit is a native button element (.sqs-button-element--<style> +
    // .form-submit-button), so the rule stays inside the owner's "button look" permission roots (a .sqs-block-form
    // selector was refused by the save queue as hidden styling, 19 Dec 2026)
    if (b.type === 'form') { rules.push(['primary', 'secondary', 'tertiary'].map((st) => `section[data-section-id="${ids[i]}"] .sqs-button-element--${st}.form-submit-button`).join(', ') + ` { ${decl} }`); return; }
    rules.push(`section[data-section-id="${ids[i]}"] .sqs-button-element--${b.style ?? 'primary'}${buttonHrefSel(b.href)}${rest} { ${decl} }`);
  }));
  return rules.length ? `/* ${buttonLookHeading(x.page)} */\n${mergeSameRules([...new Set(rules)]).join('\n')}\n` : '';
}

/** ONE RULE PER LOOK (work order 6, owner 8 Dec 2026; Stacy: 10 rules for 5 looks, one per section id): rules with the
 *  same declarations are written once with their selectors listed. A text holding more than one rule stays as it is.
 *  Pure. */
export function mergeSameRules(rules) {
  const out = []; const byBody = new Map();
  for (const r of rules) {
    const m = /^\s*([^{}]+?)\s*\{([^{}]*)\}\s*$/.exec(String(r));
    if (!m) { out.push(r); continue; }
    const body = m[2].trim().replace(/\s+/g, ' ');
    if (byBody.has(body)) { byBody.get(body).sels.push(m[1].trim()); continue; }
    const e = { sels: [m[1].trim()], body }; byBody.set(body, e); out.push(e);
  }
  return out.map((e) => (typeof e === 'string' ? e : `${e.sels.join(',\n')} { ${e.body} }`));
}

/** The GRADIENT CARDS of a page (owner 6 Dec 2026: "shape block + block-specific CSS gradient"): their block ids are
 *  known only after the save, so this ONE marked CSS block is written then (site-styles-data.mjs css-block). Pure.
 *  docSecs = the page's grid sections in order. -> the block text ('' = none). */
/** PAGE CSS SCOPED TO ITS PAGE (owner, 11 Dec 2026, Root & Rise: the build's rules, scoped by section id only, also hit
 *  the old page: a rebuild keeps the page's section ids, a page copy keeps them too, and the site's Custom CSS stays when
 *  a page is put back): every selector that names a section or a block gets the page's own body id first,
 *  #collection-<collection id> (Squarespace's <body id>). Pure. No collection id = the CSS as it was. */
export function scopeToPage(css, cid) {
  if (!css || !cid) return css;
  return String(css).replace(/(^|[{},]\s*)(section\[data-section-id=|\.fe-block-)/gm, `$1#collection-${cid} $2`);
}
export function shapeGradientPart(x, docSecs, page) {
  const rules = [];
  gridOnly(x).forEach((s, i) => (s.blocks ?? []).forEach((b) => {
    if (b.type !== 'shape' || !b.gradient) return;
    const g = builtOf(docSecs[i], b); const id = g?.content?.value?.id;
    if (!id) throw new Error(`${b.at}: the gradient card's shape was not found once on the saved page`);
    rules.push(shapeGradientCss(`.fe-block-${id}`, b.gradient, b.design?.radius ?? b.radius ?? 0, { less: true }));
  }));
  return rules.length ? `/* ${page} > gradient cards (block list) (start) */\n${rules.join('\n')}\n/* end: ${page} gradient cards (block list) */` : '';
}

/** The save-queue CSS job of a page's gradient cards (pure): replaces ONLY this page's own part (start + end marker). */
export const gradientCardsJob = (page, file, { pageOnly = false } = {}) => (pageOnly
  // LIVE-SITE PAGE-ONLY (15 Dec 2026): the page's own CSS (page header code injection), never the site Custom CSS
  ? { page, pageCss: { add: file }, widths: [1440, 390], shots: [] }
  : { page, css: { replace: [`${page} > gradient cards (block list)`, `end: ${page} gradient cards (block list)`], add: file }, widths: [1440, 390], shots: [] });

/** The built block of a unit's first copy that a later copy is made from: same kind, at the first copy's desktop place. */
export function firstBuilt(section, firstBlock) {
  const want = toLayout(firstBlock.d);
  const hits = (section.fluidEngineContext?.gridContents ?? []).filter((g) => g.content?.value?.definitionName === KIND[firstBlock.type]
    && ['x', 'y'].every((k) => g.layout?.desktop?.start?.[k] === want.start[k] && g.layout?.desktop?.end?.[k] === want.end[k]));
  if (hits.length !== 1) throw new Error(`${firstBlock.at}: the built first copy was found ${hits.length} times on the page (build the first copies again)`);
  return hits[0];
}

/**
 * The quick.mjs job (pure). step: 'all' (no units, or every copy at once is not allowed: units always go 'first' then
 * 'copies'), 'first' (everything but the 2nd+ copies of units), 'copies' (only the 2nd+ copies). secs = the page's grid
 * sections [{ id, blockIds, doc (the section) }], in order; extra = page sections after the list's (their blocks go).
 */
export function jobFor(x, site, { step, secs, ctx, designRel, client, css = null }) {
  const grids = gridOnly(x);
  const sections = grids.map((s, i) => {
    const sec = secs[i];
    const later = (b) => b.unit && b.copy > 0;
    let add;
    if (step === 'copies') {
      add = s.blocks.filter(later).map((b) => {
        const first = s.blocks.find((o) => o.unit && o.unitEntry === b.unitEntry && o.unitKey === b.unitKey && o.copy === 0);
        const p = copyPartOf(b, firstBuilt(sec.doc, first), ctx); return { ...p, card: cardKey(s, b) };
      });
    } else add = s.blocks.filter((b) => !later(b)).map((b) => partOf(b, ctx));
    const bg = s.background ?? {};
    return {
      n: i + 1, id: sec.id.slice(0, 12),
      ...(step === 'copies' ? {} : { remove: sec.blockIds }),
      add,
      ...(step === 'copies' ? {} : {
        desktopRows: s.rows.d, mobileRows: s.rows.m, rowGap: s.gap ?? 11, columnGap: s.colGap ?? 11,
        // EVERY section setting from the list / the design's grid (owner 6 Dec 2026: a page copied from another keeps
        // nothing old): height, overlay, theme, and the layout the grid design is drawn with (SECTION_LAYOUT)
        // (+ a section's kept settings, read back from the live page: live-back.mjs; the list's theme and overlay win)
        styles: { ...SECTION_LAYOUT, sectionHeight: 'section-height--custom', customSectionHeight: 0, ...(s.keep?.styles ?? {}), imageOverlayOpacity: (bg.overlay ?? 0) / 100, ...(s.theme ? { sectionTheme: s.theme } : {}) },
        customId: s.anchor ?? '', backgroundImageId: bg.img ? ctx.img[bg.img] : null,
        // the divider too: a section drawn WITHOUT one switches the old one off (6 Dec 2026, Wellness Home: the old page's
        // rounded divider stayed under the new flat hero)
        divider: dividerValue(s.divider),
      }),
    };
  });
  const extra = secs.slice(grids.length).filter((s) => s.blockIds.length).map((s, k) => ({ n: grids.length + k + 1, id: s.id.slice(0, 12), remove: s.blockIds, add: [] }));
  const full = step !== 'first' || !x.sections.some((s) => s.blocks.some((b) => b.unit && b.copy > 0));
  return {
    madeBy: 'build-from-layout', client, page: x.page,
    compare: full ? { design: designRel, sections: x.sections.map((s) => [s.n, s.n]), widths: [1440, 390] }
      : { none: 'build-from-layout: the first copies of the units only; the page is compared with its design after --copies' },
    ...(css ? { css } : {}),
    // the transforms the list DECLARES (design / mdesign): the save lets exactly these pass (code-rules.mjs)
    ...(designSigs(x).length ? { reasons: { designs: designSigs(x) } } : {}),
    changes: { sections: [...sections, ...extra] }, widths: [1440, 1024, 390], shots: [1440, 390],
  };
}

/** What the list must show on the live page at 1440, per section (pure): { image, text, button } counts. */
export function expectedShows(x, step) {
  return x.sections.map((s) => {
    if (kindOf(s) === 'list') { const it = s.list.items; return { image: it.filter((i) => i.img).length, text: it.length, button: it.filter((i) => i.button).length }; }
    const bs = s.blocks.filter((b) => b.dvis !== false && (step !== 'first' || !(b.unit && b.copy > 0)));
    return { image: bs.filter((b) => b.type === 'image').length, text: bs.filter((b) => b.type === 'text').length, button: bs.filter((b) => b.type === 'button').length };
  });
}
/** In the live page: what each page section really shows (pictures drawn, texts with words, buttons). Browser. */
function showsInPage() {
  const secs = [...document.querySelectorAll('section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections'));
  return secs.map((s) => {
    // a native LIST section: its items (a picture drawn, a title or text, a button)
    if (s.querySelector('.user-items-list')) {
      const li = [...s.querySelectorAll('li.list-item')];
      return {
        image: li.filter((l) => [...l.querySelectorAll('img')].some((i) => i.getBoundingClientRect().width > 10)).length,
        text: li.filter((l) => (l.querySelector('.list-item-content__title')?.innerText ?? '').trim() || (l.querySelector('.list-item-content__description')?.innerText ?? '').trim()).length,
        button: li.filter((l) => l.querySelector('a.list-item-content__button')?.innerText.trim()).length,
      };
    }
    const blocks = [...s.querySelectorAll('.fe-block')].filter((b) => getComputedStyle(b).display !== 'none');
    return {
      image: blocks.filter((b) => b.querySelector('[data-definition-name="website.components.imageFluid"]') && [...b.querySelectorAll('img')].some((i) => i.getBoundingClientRect().width > 10)).length,
      text: blocks.filter((b) => (b.querySelector('.sqs-html-content')?.innerText ?? '').trim()).length,
      button: blocks.filter((b) => b.querySelector('a.sqs-block-button-element')?.innerText.trim()).length,
    };
  });
}
/** The differences (pure): ['s2: 1 of 3 pictures show', ...]. */
export const showFaults = (want, got) => want.flatMap((w, i) => ['image', 'text', 'button'].filter((k) => (got[i]?.[k] ?? 0) !== w[k]).map((k) => `s${i + 1}: ${got[i]?.[k] ?? 0} of ${w[k]} ${k === 'image' ? 'pictures' : `${k}s`} show on the live page`));

// ------------------------------------------------------------------ the live run
/** ONE HEAVY RUN PER SITE (owner 9 Dec 2026, site-pace.mjs): a build waits for another heavy run on its site (up to 20
 *  min) or stops before doing anything; --dry / --record only read and do not wait. */
/** The library pictures a page's sections use (pure): every 24-hex imageId / backgroundImageId / contentItemId. */
export function libraryIdsIn(sections) {
  const out = new Set();
  (function walk(o) { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (/^(imageId|backgroundImageId|contentItemId)$/.test(k) && /^[0-9a-f]{24}$/.test(String(v))) out.add(String(v)); else walk(v); } })(sections);
  return out;
}
export async function buildPage(client, page, opts = {}) {
  assertNotOwnerManaged(client, page); // (owner-managed pages: never saved, re-measured or changed by the tool)
  if (opts.dry || opts.record || process.env.NODE_TEST_CONTEXT) return buildPageRun(client, page, opts);
  let site = null; try { site = JSON.parse(fs.readFileSync(path.join(layoutDir(client), 'site.json'), 'utf8')).site; } catch { /* the run says it */ }
  if (!site) return buildPageRun(client, page, opts);
  // (ONE CHAT PER PAGE: a save claims the page; another chat's save of it is refused for 15 min: page-claim.mjs)
  { const { claimPage } = await import('./page-claim.mjs'); claimPage(site, page, { what: `build-from-layout ${page}${opts.changeOnly ? ' (change-only)' : ''}` }); }
  const { heavyRun } = await import('./site-pace.mjs');
  return heavyRun(site, `build ${page}`, () => buildPageRun(client, page, opts), { log: opts.log ?? console.log });
}
async function buildPageRun(client, page, { changeOnly = false, copies = false, dry = false, record = false, noLook = false, lookExcept = [], cleanOnly = false, log = console.log, cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' } = {}) {
  // A QUESTION FOR THE OWNER IS A REAL STOP (work order 6): no build while one of this page or this site is open
  // (the owner's "OK FAULTS <page>", 9 Dec 2026: built as it is; his open questions are the faults fixed later)
  const asIs = (await import('./approvals.mjs')).faultsOk(client, page);
  if (asIs) log(`AS IS (the owner's comment ${asIs.id ?? '?'} "${String(asIs.text ?? '').slice(0, 60)}"): built with its open questions and faults left; fixed later (change-only)`);
  else (await import('./stop-tell.mjs')).assertNoOpenQuestion(client, page);
  const { checkPage } = await import('../scripts/layout-check.mjs');
  const { designHash, designCoreHash, designCoreHashV1, designMadeFrom } = await import('../scripts/design-from-layout.mjs');
  const r = checkPage(client, page);
  if (r.faults.length) throw new Error(`the list has ${r.faults.length} fault(s): ${r.faults.slice(0, 3).join(' | ')} (node scripts/layout-check.mjs ${client} ${page})`);
  // (a Scheduling block without the site's Acuity account stops the build BEFORE anything is read or saved)
  if ((r.x?.sections ?? []).some((s) => (s.blocks ?? []).some((b) => b.type === 'scheduling'))) schedulingValue(r.site?.scheduling);
  // PROOF OF ORIGIN (work order 6, owner 8 Dec 2026): only a list the converter made from a stored grid page is built
  const { pageOriginFaults } = await import('./list-origin.mjs');
  const originBad = pageOriginFaults(path.join(ROOT, 'data', 'clients', client), page);
  if (originBad.length) throw new Error(`REFUSED: ${originBad.slice(0, 3).join(' | ')}`);
  // THE METHOD STAMP (work order 6): which method, check version, tool commit, list and kit this build used; written in
  // the build record, read by the finish gate ("done" only with a passed gate newer than the build)
  const { listFingerprint, toolCommit } = await import('./list-origin.mjs');
  const { CHECK_VERSION } = await import('./check-version.mjs');
  const listRaw = readJson(path.join(layoutDir(client), `${page}.json`), {});
  const stamp = { method: changeOnly ? 'work order 6 (8 Dec 2026), CHANGE-ONLY (owner 9 Dec 2026)' : 'work order 6 (8 Dec 2026)', checkVersion: CHECK_VERSION, toolCommit: toolCommit(ROOT), listFingerprint: listFingerprint(listRaw), origin: listRaw.origin ?? null,
    kit: noLook ? 'off' : lookExcept.length ? { except: lookExcept } : 'on', startedAt: new Date().toISOString(),
    // a HELPER chat (only with the owner's OK) runs with SQSP_HELPER=<name>: the record notes it, the gate warns
    ...(process.env.SQSP_HELPER ? { helper: process.env.SQSP_HELPER } : {}),
    // a TEST BUILD (grid-design.mjs done --test, owner 8 Dec 2026): its fault record; the page stays hidden (the switch
    // needs a passed gate, and parts-check gatePassed never passes a TEST list)
    ...(listRaw.origin?.test ? { test: listRaw.origin.test } : {}) };
  if (stamp.test) log(`TEST BUILD: a hidden page for a test only, never published (faults left: ${stamp.test.record ?? '?'}); "done" for real needs grid-design.mjs done without --test`);
  // THE GATE (owner 9 Dec 2026, root causes: Services was test-built with the hero button at x 0, the numbers dark, the
  // band grey, all known in its record): a TEST list whose record still has BLOCKING faults (grid-design.mjs
  // blockingFault: place, colour, font, size, fit, missing, spill, overlap, a text on its card edge ...) is refused
  if (stamp.test) {
    const { testRecordRefusal } = await import('../scripts/grid-design.mjs');
    const recFile = stamp.test.record ? path.join(ROOT, 'data', 'clients', client, stamp.test.record) : null;
    const { readExceptions, applyExceptions } = await import('./exceptions.mjs');
    const why = testRecordRefusal(recFile && fs.existsSync(recFile) ? readJson(recFile, null) : null, { exceptions: readExceptions(client), page, apply: applyExceptions, version: (await import('./check-version.mjs')).judgeVersion(client) });
    if (why) throw new Error(`REFUSED (TEST BUILD): ${why}`);
  }
  log(`METHOD STAMP: ${stamp.method}; check version ${stamp.checkVersion}; tool ${stamp.toolCommit}; list ${stamp.listFingerprint} (from ${stamp.origin?.grid ?? '?'}); site kit ${typeof stamp.kit === 'string' ? stamp.kit : `on except ${lookExcept.join(', ')}`}`);
  const dir = designDir(client);
  const designFile = drawingOf(dir, page) ?? drawingPath(dir, page);
  // the full hash, or the hash without the exceptions list (another page's new exception does not change this drawing);
  // the build state is written with the core hash and matches either
  const hash = designCoreHash(r); const sameList = (h) => h === hash || h === designHash(r) || h === designCoreHashV1(r);
  if (!designMadeFrom(fs.existsSync(designFile) ? fs.readFileSync(designFile, 'utf8') : '', r)) throw new Error(`the design of ${page} is not made from this list (a fix is a change in the list: node scripts/design-from-layout.mjs ${client} ${page} first)`);
  const SITE = String(r.site.site ?? '').replace(/\/$/, '');
  if (!SITE) throw new Error('site.json has no "site"');
  if (!dry && !record && String(process.env.SQSP_SITE_URL ?? '').replace(/\/$/, '') !== SITE) throw new Error(`writes need SQSP_SITE_URL=${SITE} (no site is written by accident)`);
  const { assertNoHold, assertPageShape } = await import('./stop-tell.mjs');
  assertNoHold();
  const bdir = buildDir(client); fs.mkdirSync(bdir, { recursive: true });
  const stateFile = path.join(bdir, `${page}.json`);
  const state = readJson(stateFile, {});
  const hasUnits = r.x.sections.some((s) => s.blocks.some((b) => b.unit && b.copy > 0));
  if (copies && !(sameList(state.hash) && state.step === 'first')) throw new Error(`--copies: the first copies of THIS list are not built yet (run without --copies first; state: ${state.step ?? 'none'})`);
  // CHANGE-ONLY (owner 9 Dec 2026, "no rebuild"): an existing page, the list's sections, no unit copies (built in two
  // steps from the first copy: not a change-only job yet)
  if (changeOnly && copies) throw new Error('--change-only and --copies do not go together');
  if (changeOnly && hasUnits) throw new Error('CHANGE-ONLY CANNOT: the list has unit copies (built in two steps): STOP and tell the owner');
  const step = changeOnly ? 'change' : copies ? 'copies' : hasUnits ? 'first' : 'all';
  const env = { ...process.env, SQSP_SITE_URL: SITE, SQSP_SHARED_CDP: cdp, MSYS_NO_PATHCONV: '1' };
  let stepOneBackup = null; // the section step's backup (a failed main save puts it back)
  const node = (args, timeout = 900000) => execFileSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8', timeout, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const outOf = (e) => `${e.stdout ?? ''}${e.stderr ?? ''}${e.message ?? ''}`;

  // 1. the page (made once, as a copy of the site's EMPTY page; work order 6: one page per page)
  const { chromium } = await import('playwright-core');
  const { openSite, pageDoc } = await import('./page-data-blocks.mjs');
  const R = await import('./page-rules.mjs');
  // 0. SIGN-IN PRE-FLIGHT (owner 8 Dec 2026): signed in, steady, and long enough for the build; else stop BEFORE making
  // anything (site-signin.mjs preflightProblem)
  if (!record) {
    const { signInPreflight, closeSiteEditorTabs } = await import('./site-signin.mjs');
    // a left-over editor tab of this site (a killed build) slows every call or answers 503: closed first, nothing saved
    { const n = await closeSiteEditorTabs(cdp, SITE); if (n) log(`sign-in pre-flight: closed ${n} left-over editor tab(s) of ${new URL(SITE).host} (nothing saved)`); }
    const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
    try {
      const ctx = browser.contexts()[0]; const tab = await ctx.newPage();
      try { await tab.goto(`${SITE}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {}); await signInPreflight(ctx, tab, SITE, { sections: r.x.sections.length, log, clientId: client }); } finally { await tab.close().catch(() => {}); }
    } finally { await browser.close().catch(() => {}); }
  }
  const pages = node(['squarespace/pages-data.mjs', 'list', SITE], 180000);
  const pageList = R.parsePageList(pages);
  // FIX IN PLACE, NEVER A NEW COPY (owner 8 Dec 2026, item 15): no new copy of an existing page, no rebuild of a page the
  // tool did not build or of a finished page, without his board comment "OK REBUILD <page>"
  // CHANGE-ONLY fixes an EXISTING page in place (not a rebuild: no "OK REBUILD" needed; a missing page is a build)
  if (changeOnly && !new RegExp(`\\t/${page}\\t`).test(pages)) throw new Error(`CHANGE-ONLY: page /${page} does not exist (change-only fixes an existing page; a new page is a build)`);
  if (!record && !changeOnly) {
    const exists = new RegExp(`\\t/${page}\\t`).test(pages);
    const A = await import('./approvals.mjs'); const { gatePassed } = await import('./parts-check.mjs');
    const why = R.rebuildRefusal({ page, title: r.x.title, pages: pageList, pageExists: exists,
      empty: exists ? !R.emptyShellProblem(await readDocOf(page)) : false,
      // a build that stopped part way CONTINUES on the same page (owner 8 Dec 2026): a page the tool made itself from the
      // empty shell (own-pages.json, pages-data.mjs create) counts as the tool's even before its built record
      madeByTool: fs.existsSync(A.builtFile(client, page)) || ownPageOf(page, SITE), finished: exists && gatePassed(client, page),
      // 14 Dec 2026: built once = fixed in place only; a template demo page of a NEW-SITE card needs no OK REBUILD
      built: fs.existsSync(A.builtFile(client, page)), newSiteDemo: newSiteCard(client),
      // the quick full test's own practice page (scripts/full-test.mjs sets SQSP_FULL_TEST=1 for its build)
      fullTest: process.env.SQSP_FULL_TEST === '1',
      // a live page-only site builds a redesigned existing page once as its hidden new-<slug> page (15 Dec 2026)
      pageOnly: !!(await import('./live-page-only.mjs')).pageOnlyOf(r.site),
      approved: !!A.rebuildApproval(A.cardComments(client), page) });
    if (why) throw new Error(why);
  }
  if (!new RegExp(`\\t/${page}\\t`).test(pages)) {
    if (dry || record) throw new Error(`--${dry ? 'dry' : 'record'}: page /${page} does not exist yet`);
    if (!r.site.copyFrom) throw new Error('site.json has no "copyFrom" (the EMPTY page a new page is copied from)');
    const clash = R.titleClash(pageList, r.x.title, page);
    if (clash) throw new Error(`REFUSED: a page titled "${r.x.title}" already exists (/${clash.url}): one page per page; title the new build "${R.baseTitle(r.x.title)} (new build)" in the grid page (the old one goes on the switch list)`);
    const shellProblem = R.emptyShellProblem(await readDocOf(r.site.copyFrom, { shell: true }));
    if (shellProblem) throw new Error(`REFUSED: site.json copyFrom /${r.site.copyFrom} is not an empty page: ${shellProblem}`);
    log(`page /${page} is missing: made from the empty page /${r.site.copyFrom}`);
    node(['squarespace/pages-data.mjs', 'create', SITE, r.x.title, page, '--copy-from', r.site.copyFrom], 300000);
    // the older pages of the same page go on the switch list (the tool never deletes a client page)
    for (const p of R.samePageCopies(pageList, r.x.title, page)) if (p.group === '_hidden' && R.addToSwitchList(path.join(ROOT, 'data', 'clients', client, 'switch-list.json'), { site: SITE, url: p.url, title: p.title, why: `an older copy of "${R.baseTitle(r.x.title)}"; the new build is /${page}` })) log(`switch list: /${p.url} ("${p.title}") added (the owner decides at the switch)`);
  }
  // 2. the page document; as many grid sections as the list
  const readDoc = async () => readDocOf(page);
  async function readDocOf(urlId, { shell = false } = {}) {
    const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
    try {
      const { tab, cid } = await openSite(browser.contexts()[0], SITE, urlId);
      try { const g = await pacedEval(tab, pageDoc, { id: cid }); if (g.status !== 200) throw new Error(`reading the page gave HTTP ${g.status}`); const doc = JSON.parse(g.text); const noRegion = shell && R.shellRegionProblem(doc, urlId); if (noRegion) throw new Error(noRegion); assertPageShape(doc, { where: `${urlId}`, site: SITE }); doc._cid = cid; return doc; } finally { await tab.close().catch(() => {}); }
    } finally { await browser.close().catch(() => {}); }
  };
  const gridSecs = (d) => (d.regions ?? []).flatMap((rg) => rg.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
  if (record) {
    if (!(sameList(state.hash) && state.step === 'done')) throw new Error(`--record: the page is not built from THIS list (state: ${state.step ?? 'none'}${state.hash && !sameList(state.hash) ? ', another list' : ''})`);
    return { record: await writeBuiltRecord(client, page, r.x, await readDoc(), log) };
  }
  let doc = await readDoc();
  const needGrids = gridOnly(r.x).length;
  if (changeOnly && gridSecs(doc).length !== needGrids) throw new Error(`CHANGE-ONLY CANNOT: the page has ${gridSecs(doc).length} grid section(s), the list ${needGrids}: STOP and tell the owner`);
  // A LIST OLDER THAN THE LIVE PAGE STOPS (owner, Phase 4, 11 Dec 2026; live-seen.mjs): the owner's hand edits are never
  // overwritten; checked BEFORE anything is saved (a --dry run says it too)
  if (changeOnly) {
    const LS = await import('./live-seen.mjs');
    const lf = path.join(layoutDir(client), `${page}.json`);
    const v = LS.staleListCheck(LS.readLiveRecord(client, page), { live: LS.liveFingerprint(doc), list: stamp.listFingerprint, listAt: fs.statSync(lf).mtimeMs });
    if (v.record) LS.writeLiveRecord(client, page, v.record);
    if (v.stop && dry) log(`--dry: a real run would STOP here: ${v.stop}`);
    else if (v.stop) throw new Error(`CHANGE-ONLY STOPPED: ${v.stop}`);
  }
  while (!copies && gridSecs(doc).length < needGrids) {
    if (dry) throw new Error(`--dry: the page has ${gridSecs(doc).length} grid sections, the list ${needGrids}`);
    node(['squarespace/add-section-data.mjs', SITE, doc._cid, '--real-page'], 300000);
    log('one blank section added'); doc = await readDoc();
  }

  // 3. the pictures: the library ids (build/images.json); a missing one is uploaded once
  const imgFile = path.join(ROOT, 'data', 'clients', client, 'build', 'images.json');
  const img = readJson(imgFile, {});
  const names = [...new Set(r.x.sections.flatMap((s) => [...s.blocks.filter((b) => b.type === 'image' || (b.type === 'code' && b.img)).map((b) => b.img), ...(s.background?.img ? [s.background.img] : []), ...(s.list?.items ?? []).filter((it) => it.img).map((it) => it.img)]))];
  // A PICTURE WHOSE FILE CHANGED IS UPLOADED AGAIN (9 Dec 2026, Stacy Services: list-photo-sharpness.mjs --write points
  // a picture name at a sharper crop; the build kept the old upload of that name): the file of each upload is recorded
  // (build/images-files.json); a name whose site.json file is not the uploaded one (or a crop not uploaded yet) is new
  const imgFilesFile = path.join(ROOT, 'data', 'clients', client, 'build', 'images-files.json');
  const imgFiles = readJson(imgFilesFile, {});
  for (const n of names.filter((k) => img[k] && staleUpload(r.site.images?.[k], imgFiles[k]))) { log(`picture ${n}: its file is now ${r.site.images[n].file} (uploaded: ${imgFiles[n] ?? r.site.images[n].uncropped ?? '?'}): uploaded again`); delete img[n]; }
  // AN SVG UPLOADED AS A TOO SMALL PNG IS UPLOADED AGAIN (15 Dec 2026, Northwind new-home s5: an 800x700 drawing went up as
  // a 512px PNG, soft; svg-raster.mjs now makes it at its own size): the fresh PNG gets a fresh library item
  { const sr = await import('./svg-raster.mjs');
    for (const n of names.filter((k) => img[k] && sr.isSvg(r.site.images?.[k]?.file ?? '') && fs.existsSync(path.join(dir, r.site.images[k].file)) && sr.rasterTooSmall(path.join(dir, r.site.images[k].file)))) { log(`picture ${n}: its PNG is smaller than the SVG's own size (${sr.rasterPx(fs.readFileSync(path.join(dir, r.site.images[n].file), 'utf8'))}px): made again and uploaded again`); delete img[n]; } }
  // a library item can be deleted (3 Dec 2026, practice site: 2 of the 4 pictures of zz-proof2 answered 404, and their
  // blocks were saved but drawn EMPTY): every id is asked for first; a missing one is uploaded again. The cause, seen
  // the same day: a library picture goes when the blocks that use it are removed (a new build's first step removes
  // the old copies, so at the copies step their pictures answer 404)
  // the focal point of each picture is site.json's (the design draws it there): set NATIVELY on the picture's library
  // item, read back (3 Dec 2026, zz-proof2: the gate found the stair photo at 50% 50%, the design 50% 45%: the build
  // never set it). A picture whose focal point quick.mjs "faces" set keeps the faces' point (the faces win; put that
  // point in site.json so the design shows it too).
  const facesFile = path.join(ROOT, 'data', 'faces', `set-by-faces-${new URL(SITE).host}.json`);
  const facesSet = readJson(facesFile, {});
  const library = async (fn) => {
    const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
    try {
      const { tab } = await openSite(browser.contexts()[0], SITE, page);
      const api = (u, method = 'GET', body = null) => tab.evaluate(async ([u, method, body]) => {
        const crumb = (document.cookie.match(/(?:^|;\s*)crumb=([^;]+)/) || [])[1] || '';
        const res = await fetch(u, { method, credentials: 'include', headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': crumb } : {}, body });
        return { status: res.status, text: await res.text() };
      }, [u, method, body]);
      try { return await fn(api); } finally { await tab.close().catch(() => {}); }
    } finally { await browser.close().catch(() => {}); }
  };
  // PICTURES LOST ON A REBUILD (owner, 11 Dec 2026, Root & Rise: the rebuild removed the old sections and Squarespace
  // deleted 3 of their library pictures, which the new blocks used): a rebuild removes every old block, and a library
  // picture goes with the blocks that use it. Before any save: the pictures the old blocks use are LISTED, and one the
  // new page still uses is uploaded again first (a fresh library item the removal cannot take)
  if (!changeOnly) {
    const old = libraryIdsIn((await import('./list-section-data.mjs')).mainRegion(doc)?.sections ?? []);
    if (old.size) log(`this rebuild removes the old blocks; their ${old.size} library picture(s) go with them: ${[...old].map((id) => { const n = Object.keys(img).find((k) => img[k] === id); return n ? `${id} (${n}${names.includes(n) ? ', still used: uploaded again first' : ''})` : id; }).join(', ')}`);
    for (const n of names.filter((k) => img[k] && old.has(img[k]))) { log(`picture ${n}: library item ${img[n]} goes with an old block this rebuild removes: ${dry ? 'a real run uploads it again first' : 'uploaded again first'}`); if (!dry) delete img[n]; }
  }
  if (names.some((k) => img[k])) await library(async (api) => {
    for (const n of names.filter((k) => img[k])) {
      const st = (await api(`/api/content-items/${img[n]}`)).status;
      if (st === 404) { log(`picture ${n}: library item ${img[n]} is gone (404): uploaded again`); delete img[n]; }
      else if (st !== 200) throw new Error(`asking the library for picture ${n} gave HTTP ${st}`);
    }
  });
  for (const n of names.filter((k) => !img[k])) {
    if (dry) throw new Error(`--dry: picture ${n} is not uploaded yet`);
    // an SVG (a design icon) goes up as its transparent PNG: the library takes no SVG (svg-raster.mjs, 13 Dec 2026)
    const upFile = await (await import('./svg-raster.mjs')).uploadFileFor(path.join(dir, r.site.images[n].file));
    const out = node(['squarespace/upload-image-data2.mjs', SITE, upFile], 600000);
    const id = /imageId["':\s]+([0-9a-f]{24})/.exec(out)?.[1];
    if (!id) throw new Error(`uploading ${n} gave no library id: ${out.split('\n').slice(-3).join(' ')}`);
    img[n] = id; fs.mkdirSync(path.dirname(imgFile), { recursive: true }); fs.writeFileSync(imgFile, JSON.stringify(img));
    imgFiles[n] = r.site.images[n].file; fs.writeFileSync(imgFilesFile, JSON.stringify(imgFiles, null, 1));
    log(`picture ${n} uploaded (${id})`);
  }
  // ONE picture = ONE focal point on the whole site (its library item is shared by every page that uses it). The build
  // moves a point only when it is still the upload's middle or the build set it itself (build/focal.json); a point set
  // by another tool (another page's design) stops the build (3 Dec 2026: zz-unit3 moved work-door from the practice
  // home design's 50% 35% to site.json's made-up 50% 50%).
  const focalFile = path.join(ROOT, 'data', 'clients', client, 'build', 'focal.json');
  const focalSet = readJson(focalFile, {});
  // the library ADDRESS of each picture a photo code part shows (arch photos, owner 8 Dec 2026)
  const imgUrl = {}; const partPics = [...new Set(r.x.sections.flatMap((s) => s.blocks.filter((b) => b.type === 'code' && b.img).map((b) => b.img)))];
  if (!dry && partPics.length) await library(async (api) => { for (const n of partPics) { const item = JSON.parse((await api(`/api/content-items/${img[n]}`)).text); if (!item.assetUrl) throw new Error(`picture ${n}: the library gave no address`); imgUrl[n] = String(item.assetUrl).split('?')[0]; } });
  if (dry) for (const n of partPics) imgUrl[n] = `https://library.invalid/${n}`; // (--dry: no library call)
  if (!dry && names.length) await library(async (api) => {
    const { withSaveLock } = await import('./runtime.js');
    for (const n of names) {
      const want = focalOf(r.site, n);
      if (facesSet[img[n]]) { log(`picture ${n}: focal point set on the faces (quick.mjs faces): kept`); continue; }
      const item = JSON.parse((await api(`/api/content-items/${img[n]}`)).text);
      const now = item.mediaFocalPoint ?? { x: 0.5, y: 0.5 };
      if (Math.abs(now.x - want.x) <= 0.004 && Math.abs(now.y - want.y) <= 0.004) continue;
      const why = focalMoveRefusal(n, now, want, focalSet[img[n]]);
      if (why) throw new Error(why);
      item.mediaFocalPoint = { ...now, x: want.x, y: want.y };
      for (const k of ['pushedServices', 'pendingPushedServices', 'internalContentNode']) delete item[k];
      const put = await withSaveLock(() => api(`/api/content-items/${img[n]}`, 'PUT', JSON.stringify(item)));
      const back = JSON.parse((await api(`/api/content-items/${img[n]}`)).text).mediaFocalPoint ?? {};
      if (put.status >= 300 || Math.abs((back.x ?? 0.5) - want.x) > 0.01 || Math.abs((back.y ?? 0.5) - want.y) > 0.01) throw new Error(`picture ${n}: focal point not saved (HTTP ${put.status} ${put.text.slice(0, 120)})`);
      log(`picture ${n}: focal point ${now.x},${now.y} -> ${want.x},${want.y} (library item, read back)`);
      focalSet[img[n]] = want; fs.writeFileSync(focalFile, JSON.stringify(focalSet, null, 1));
    }
  });

  // 3b. THE SECTIONS IN THE LIST'S ORDER AND KINDS (W5a): native list sections are written by page data (a copy of the
  // site's sample list section of that layout, with this list's items: list-section-data.mjs), grid sections kept in
  // their order; saved through the editor's call (backup, save lock, read back, put back on a fault)
  const { shellDir } = await import('../scripts/layout-shell.mjs');
  const templates = readJson(path.join(shellDir(client), 'templates.json'), { blocks: {}, forms: {}, lists: {} });
  const kinds = r.x.sections.map(kindOf);
  const L = await import('./list-section-data.mjs');
  const listJsonOf = (i) => {
    const s = r.x.sections[i]; const tpl = templates.lists?.[s.list.layout];
    if (!tpl) throw new Error(`s${s.n}: the site has no sample ${s.list.layout} list section (SQSP_SITE_URL=${SITE} node scripts/layout-shell.mjs ${client} --seed-list ${s.list.layout})`);
    return L.listJson(tpl, s.list, { theme: s.theme ?? null, img, sizes: L.styleSizesOf(foundationOf(r.site, client)) }); // the list's own style settings (owner review 6 Dec 2026)
  };
  const items = kinds.map((k, i) => (k === 'list' ? r.x.sections[i].list.items.length : 0));
  if (!copies) {
    const now = L.mainRegion(doc)?.sections ?? [];
    const listsNow = now.filter(L.isListSection).length;
    // a page the tool made (own-pages.json: a copy of another page): its extra sections are leftovers (owner 6 Dec 2026)
    const own = ownPageOf(page, SITE); const extra = own && now.filter(L.isGridSection).length > kinds.filter((k) => k === 'grid').length;
    if (changeOnly && (kinds.includes('list') || listsNow || extra)) throw new Error('CHANGE-ONLY CANNOT: the page or the list has native list sections or leftover sections (the section order is rebuilt): STOP and tell the owner');
    if (kinds.includes('list') || listsNow || extra) {
      if (dry) L.arrangeSections(doc, kinds, { listJsonOf, dropExtra: own });
      else {
        const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
        try {
          const { tab, cid } = await openSite(browser.contexts()[0], SITE, page);
          try {
            const { saveDocument } = await import('./page-data-blocks.mjs');
            const { withSaveLock } = await import('./runtime.js');
            const res = await saveDocument(tab, cid, { withSaveLock, log, backupDir: path.join(bdir, 'backups', page), change: (d) => L.arrangeSections(d, kinds, { listJsonOf, dropExtra: own }), check: (_b, after) => L.arrangeFault(after, kinds, { items, dropExtra: own }) });
            if (res.saved && res.backup) stepOneBackup = res.backup; // (put back by itself if the main save fails, below)
            log(res.saved ? `sections: ${kinds.join(', ')} (${res.made ?? 0} list section(s) made, ${res.dropped ?? 0} dropped; read back)` : `sections: already ${kinds.join(', ')}`);
          } finally { await tab.close().catch(() => {}); }
        } finally { await browser.close().catch(() => {}); }
        doc = await readDoc();
      }
    }
  }
  const secs = gridSecs(doc).map((s) => ({ id: s.id, blockIds: s.fluidEngineContext.gridContents.map((g) => String(g.content.value.id)), doc: s }));
  const allIds = (L.mainRegion(doc)?.sections ?? []).map((s) => s.id);

  // 4. the job (the look kit CSS once per site: again only when its files changed; the page's gradient part)
  const P = await import('./recipes/section-parts.mjs');
  const samples = readJson(path.join(ROOT, 'knowledge', 'page-data-study', 'samples', 'block-templates.json'));
  const ctx = buildCtx({ site: r.site, dir, img, imgUrl, templates, samples, P });
  const siteState = readJson(path.join(bdir, 'site.json'), {});
  const lookFiles = r.site.look?.css ?? [];
  // + the label colours made from the colour plan (owner W4B-3): one site-wide part, never a file that can go stale
  // the SAME text the site kit saves (scripts/site-kit.mjs lookKitText; its record build/site.json look = this hash)
  let lookText = (await import('../scripts/site-kit.mjs')).lookKitText(r.site, dir);
  // --look-except "<words of a part heading>" (work order 6): the site kit is saved WITH every part but the named one
  // (a part that waits for the owner's board OK, e.g. a font part); never the whole kit off for one part
  if (lookExcept.length) {
    const { removeParts } = await import('./css-parts.mjs');
    for (const w of lookExcept) { const r2 = removeParts(lookText, w); if (!r2.removed.length) throw new Error(`--look-except "${w}": no site kit part has these words in its heading`); lookText = r2.css; log(`site kit: part "${r2.removed.map((p) => p.heading).join('", "')}" waits (--look-except); every other kit part is saved`); }
  }
  const { listHash, lessSafeCss } = await import('./layout-list.mjs');
  const lookHash = lookFiles.length ? listHash(lookText) : null;
  let css = null;
  // the page's gradients: ONE part, replaced on every build (quick.mjs replaces a part of the same heading); taken off
  // when the list has none any more
  // (scoped to THIS page: its collection id, owner 11 Dec 2026; a section id alone also hit the old page)
  const grad = step === 'copies' ? '' : scopeToPage(gradientPart(r.x, allIds, { ...r.site, readLook: (f) => fs.readFileSync(path.join(dir, f), 'utf8') }), doc._cid);
  // --no-look (owner 6 Dec 2026: "while testing, keep each new look's CSS for that section only"; a hidden page must not
  // change the live pages): the site-wide look kit parts wait; only this page's own parts are saved
  // LIVE-SITE PAGE-ONLY (15 Dec 2026, site.json liveSite.pageOnly; squarespace/live-page-only.mjs): the site-wide kit is
  // NEVER saved; the design's buttons, labels, hover and this page's gradients go into the page's OWN CSS (its header
  // code injection, one labelled element), scoped to this page
  const { pageOnlyOf } = await import('./live-page-only.mjs');
  const pageOnly = pageOnlyOf(r.site);
  const lookNew = !pageOnly && !!(lookHash && siteState.look !== lookHash && step !== 'copies' && !noLook);
  let pageCss = null;
  if (pageOnly && step !== 'copies') {
    const { pageKitCss } = await import('./live-page-only.mjs');
    const pf = path.join(bdir, `${page}-page-css.css`);
    fs.writeFileSync(pf, await pageKitCss(client, doc._cid, { extra: grad ? [grad] : [], page })); // (+ the page's own list look: page-bullets.mjs)
    // (a list with no named pill variant any more: their old page part goes; else the save after this one writes it again)
    const { pillVariantsHeading, DEFAULT_PILL } = await import('./pill-variants.mjs');
    const pillsNow = r.x.sections.some((s) => (s.blocks ?? []).some((b) => b.type === 'text' && b.pill && b.pill !== DEFAULT_PILL));
    const drop = [...(grad ? [] : [gradientPartHeading(page)]), ...(pillsNow ? [] : [pillVariantsHeading(page)])];
    pageCss = { add: path.basename(pf), ...(drop.length ? { replace: drop } : {}) };
    log(`LIVE SITE, PAGE-ONLY: the design's buttons, labels, hover${grad ? ' and gradients' : ''} go into this page's own CSS (${path.relative(ROOT, pf)}; page header code injection); the site-wide kit is not saved`);
  }
  // THE PAGE'S OWN LIST LOOK ON A NORMAL SITE (19 Dec 2026, Brightleaf Home: measured, but only a page-only site saved it;
  // the built list showed plain dots and no lines): "native component: bullets - <page>" scoped to this page's id, in the
  // site Custom CSS (owner-allowed page variant, CSS kind "bullets"); quick.mjs replaces the old part of the same heading
  const bulPart = !pageOnly && step !== 'copies' && doc._cid ? (await import('./page-bullets.mjs')).pageBulletsPart(client, page, { scope: `#collection-${doc._cid} #page ` }) : ''; // (#page: never the footer's lists)
  if (bulPart) log(`the page's own list look (squarespace/page-bullets.mjs) goes into the site Custom CSS, scoped to this page`);
  const cssText = [lookNew ? lessSafeCss(lookText) : '', !pageOnly && grad ? lessSafeCss(grad) : '', bulPart ? lessSafeCss(bulPart) : ''] /* (the page parts too: a list variant's mixed calc(), Wellness build 6) */.filter(Boolean).join('\n\n');
  if (cssText) { const f = path.join(bdir, `${page}-css.css`); fs.writeFileSync(f, cssText); css = { add: path.basename(f) }; }
  // a REBUILD IN PLACE keeps the section ids: every older CSS part naming only this page's sections goes (quick.mjs
  // css.replaceSections; Wellness Root & Rise build 6, 11 Dec 2026: the old -v2 parts kept hitting the new page)
  if (!changeOnly && step !== 'copies' && !cleanOnly && allIds.length) css = { ...(css ?? {}), replaceSections: allIds };
  if (!grad && state.gradient && step !== 'copies' && !pageOnly) css = { ...(css ?? {}), replace: [gradientPartHeading(page)] };
  const jobFile = path.join(bdir, `${page}-${step}-job.json`);
  const job = jobFor(r.x, r.site, { step: changeOnly ? 'all' : step, secs, ctx, client, css: cleanOnly ? null : css, designRel: path.relative(bdir, designFile).replace(/\\/g, '/') });
  // (the save's live record names the list it came from: quick.mjs writes it after the save, live-seen.mjs)
  if (!cleanOnly) job.fromList = stamp.listFingerprint;
  if (pageCss && !cleanOnly) job.pageCss = pageCss;
  // CHANGE-ONLY: only the blocks that differ from the live page (squarespace/change-only.mjs); the rest stays, read back
  if (changeOnly) {
    const { changeOnlySpec } = await import('./change-only.mjs');
    const co = changeOnlySpec(doc, job.changes);
    job.changes = { sections: co.sections }; job.changeOnly = co.counts;
    log(`CHANGE-ONLY: ${co.counts.same} block(s) stay as they are, ${co.counts.moved} moved, ${co.counts.changed} changed in place, ${co.counts.removed} taken off, ${co.counts.added} added`);
    for (const l of co.lines) log(`  ${l}`);
  }
  // --clean-only (owner 6 Dec 2026: "nothing old left", before he OKs the new blocks): the page's old blocks off, the
  // leftover sections off (step 3b), every section setting from the list; NO new block, NO CSS
  if (cleanOnly) for (const sc of job.changes.sections) sc.add = [];
  fs.writeFileSync(jobFile, JSON.stringify(job, null, 1));
  const added = job.changes.sections.reduce((a, s) => a + (s.add ?? []).length, 0);
  log(`job ${path.relative(ROOT, jobFile)}: step ${step}, ${added} blocks to add in ${secs.length} grid sections${lookNew ? ', the look kit CSS' : ''}${grad ? ', the gradient part' : ''}`);
  if (dry) return { step, jobFile, saved: false };

  // 5. saved through the queue; then the live check with pictures
  let out = '';
  try { out = execFileSync('sh', ['squarespace/quick-queue.sh', SITE, jobFile], { cwd: ROOT, env, encoding: 'utf8', timeout: queueTotalMs(env), windowsHide: true, maxBuffer: 64 * 1024 * 1024 }); } catch (e) { out = outOf(e); }
  // THE SAVE LOG KEEPS EVERY SAVE (work order 6): each run is appended with its time and stamp, never overwritten
  fs.appendFileSync(path.join(bdir, `${page}-${step}-save.log`), `\n===== ${new Date().toISOString()} build run (tool ${stamp.toolCommit}, list ${stamp.listFingerprint}, kit ${JSON.stringify(stamp.kit)})\n${out}\n`);
  // A BUILD THAT FAILS AFTER ITS SECTION STEP PUTS THE PAGE BACK BY ITSELF (Wellness Root & Rise, 11 Dec 2026: the
  // sections were saved, then the main save was refused, and the page was restored by hand): the section step's own
  // backup, through restore-page-data.mjs (the save queue, read back, compared field by field)
  if (!/page saved/.test(out) && stepOneBackup) {
    let ro = ''; try { ro = execFileSync(process.execPath, ['squarespace/restore-page-data.mjs', 'restore', SITE, page, stepOneBackup, '--write'], { cwd: ROOT, env: { ...env, SQSP_SITE_URL: SITE }, encoding: 'utf8', timeout: 900000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 }); } catch (e) { ro = `RESTORE FAILED: ${outOf(e)}`; }
    fs.appendFileSync(path.join(bdir, `${page}-${step}-save.log`), `
===== ${new Date().toISOString()} the section step put back (${path.relative(ROOT, stepOneBackup)})
${ro}
`);
    log(/RESTORE FAILED/.test(ro) ? `THE PAGE WAS NOT PUT BACK: ${ro.slice(0, 300)} (by hand: node squarespace/restore-page-data.mjs restore ${SITE} ${page} ${stepOneBackup} --write)` : `the page is put back as it was before the build (${path.relative(ROOT, stepOneBackup)})`);
  }
  if (!/page saved/.test(out)) throw new Error(`the save queue did not save the page: ${(out.split('\n').filter((l) => /^\s*why: /.test(l)).length ? out.split('\n').filter((l) => /^\s*why: /.test(l)).map((l) => l.trim()).slice(-2) : out.split('\n').filter((l) => /NOT SAVED|STOPPED|refused|Error/i.test(l)).slice(0, 2)).join(' | ').slice(0, 700) || `see ${path.relative(ROOT, path.join(bdir, `${page}-${step}-save.log`))}`}`);
  log(out.split('\n').filter((l) => /page saved|design spacing check/.test(l)).join('\n'));
  if (cleanOnly) { log('clean only: the old blocks are off, every section set from the list; nothing new added'); return { step, jobFile, saved: true, cleanOnly: true }; }
  // the gradient cards (owner 6 Dec 2026: shape block + block-specific CSS gradient): their CSS with the REAL block ids,
  // written after the save as one marked block of the site Custom CSS (site-styles-data.mjs css-block)
  if (step !== 'first' || !r.x.sections.some((s) => (s.blocks ?? []).some((b) => b.unit && b.copy > 0))) {
    const { gridSections: gs } = await import('./page-data-blocks.mjs');
    const docNow = await readDoc(); const part = scopeToPage(shapeGradientPart(r.x, gs(docNow), page), docNow._cid);
    if (part) {
      const pf = path.join(bdir, `${page}-gradient-cards.css`);
      if (pageOnly) { const P2 = await import('./live-page-only.mjs'); fs.writeFileSync(pf, P2.scopeCss(P2.unLess(P2.asPageKitPart(part)), docNow._cid)); } else fs.writeFileSync(pf, part);
      // THROUGH THE SAVE QUEUE, one save at a time (6 Dec 2026, helper C: the direct css-block save ran beside another
      // builder's save and one of them wiped the other's part): a CSS job that replaces this page's own part only
      const jf = path.join(bdir, `${page}-gradient-cards-job.json`);
      fs.writeFileSync(jf, JSON.stringify(gradientCardsJob(page, path.basename(pf), { pageOnly: !!pageOnly }), null, 1));
      let o = ''; try { o = execFileSync('sh', ['squarespace/quick-queue.sh', SITE, jf], { cwd: ROOT, env, encoding: 'utf8', timeout: queueTotalMs(env), windowsHide: true, maxBuffer: 64 * 1024 * 1024 }); } catch (e) { o = outOf(e); }
      log(`gradient cards CSS (save queue): ${o.split(/\r?\n/).filter((l) => /CSS saved|LESS|refused|NOT SAVED|STOPPED|Error/i.test(l)).slice(0, 3).join(' | ')}`);
    }
    // NAMED PILL VARIANTS (15 Dec 2026, squarespace/pill-variants.mjs): a second filled pill colour or an OUTLINE pill,
    // by the REAL block id, into the page's own CSS (live page-only site; layout-check refuses them elsewhere)
    if (pageOnly) {
      const PV = await import('./pill-variants.mjs');
      const pills = []; gridOnly(r.x).forEach((s, i) => (s.blocks ?? []).forEach((b) => { if (b.type === 'text' && b.pill && b.pill !== PV.DEFAULT_PILL) pills.push({ pill: b.pill, id: builtOf(gs(docNow)[i], b)?.content?.value?.id ?? null, at: b.at }); }));
      const pp = PV.pillVariantsPart(pills, r.site, page);
      if (pp) {
        const P2 = await import('./live-page-only.mjs');
        const pf = path.join(bdir, `${page}-pill-variants.css`); fs.writeFileSync(pf, P2.scopeCss(P2.unLess(P2.asPageKitPart(pp)), docNow._cid));
        const jf = path.join(bdir, `${page}-pill-variants-job.json`);
        fs.writeFileSync(jf, JSON.stringify({ page, pageCss: { add: path.basename(pf) }, widths: [1440, 390], shots: [] }, null, 1));
        let o = ''; try { o = execFileSync('sh', ['squarespace/quick-queue.sh', SITE, jf], { cwd: ROOT, env, encoding: 'utf8', timeout: queueTotalMs(env), windowsHide: true, maxBuffer: 64 * 1024 * 1024 }); } catch (e) { o = outOf(e); }
        log(`pill variants CSS (${pills.length} pill(s), save queue): ${o.split(/\r?\n/).filter((l) => /page CSS|refused|NOT SAVED|STOPPED|Error/i.test(l)).slice(0, 3).join(' | ')}`);
      }
    }
  }
  if (lookNew) fs.writeFileSync(path.join(bdir, 'site.json'), JSON.stringify({ ...siteState, look: lookHash, lookAt: new Date().toISOString() }, null, 1));
  // EVERY BLOCK SHOWS (3 Dec 2026, zz-proof2: two picture blocks were saved and read back right but drawn empty, and
  // the fault check said "no faults"): the live page at 1440 must show every picture, text and button of the list
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  let got = [];
  try {
    const t = await browser.contexts()[0].newPage();
    try {
      await t.setViewportSize({ width: 1440, height: 900 });
      await t.goto(`${SITE}/${page}?noredirect&nocache=${Date.now()}`, { waitUntil: 'load', timeout: 120000 });
      await t.evaluate(async () => { await document.fonts.ready; for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { scrollTo(0, y); await new Promise((res) => setTimeout(res, 120)); } scrollTo(0, 0); });
      await t.waitForTimeout(1200);
      got = await t.evaluate(showsInPage);
    } finally { await t.close().catch(() => {}); }
  } finally { await browser.close().catch(() => {}); }
  const missing = showFaults(expectedShows(r.x, step), got);
  for (const m of missing) log(`  LIVE PAGE: ${m}`);
  // THE LIVE CHECK BLOCKS (work order 6, owner 8 Dec 2026): a NEW fault after the save, a stacked or doubled block, a
  // partial overlap, a block count other than the list's, a colour stored the wrong way = the build FAILS (the page is
  // saved, but never "done"; the record says why)
  // (14 Dec 2026, a FIRST build on an EMPTY page: every look note was new; there only the new faults the grid's
  // blocking rule blocks count: live-check.mjs liveNewFaults)
  const { liveCheckFaults, liveNewFaults } = await import('./live-check.mjs');
  const ex0 = await import('./exceptions.mjs');
  const keepNew = (lines) => { const k = ex0.applyExceptions(lines, ex0.readExceptions(client, { site: r.site }), { page }); for (const x of k.accepted) log(`  ${ex0.acceptedLine(x)}`); return k.kept; };
  const fresh = liveNewFaults(out, { emptyBefore: secs.every((s) => !s.blockIds.length), keep: keepNew });
  if (fresh.notes) log(`live check: ${fresh.notes} new look note(s) on a page that was empty before; not counted (the grid's rule does not block them)`);
  const { extraColours } = await import('../scripts/layout-check.mjs');
  const { gridSections: gsLive } = await import('./page-data-blocks.mjs');
  const liveAll = [...(fresh.line ? [fresh.line] : []),
    ...(step === 'first' ? [] : liveCheckFaults(gsLive(await readDoc()), gridOnly(r.x), { slots: r.site.__slots ?? {}, extra: extraColours(r.site) }))];
  // OWNER-APPROVED EXCEPTIONS (owner 8 Dec 2026, item 20): an item his listed exception of this page names is accepted
  const { readExceptions, applyExceptions, acceptedLine } = await import('./exceptions.mjs');
  const lap = applyExceptions(liveAll, readExceptions(client, { site: r.site }), { page });
  for (const a of lap.accepted) log(`  ${acceptedLine(a)}`);
  const live = lap.kept;
  for (const l of live) log(`  ${l}`);
  stamp.liveCheck = live.length ? { passed: false, items: live.slice(0, 40), at: new Date().toISOString() } : { passed: true, at: new Date().toISOString() };
  // the gate's record of this page (unit copies by block id, the reasons of the last choices): written when the whole
  // list is on the page, so the gate's REPEAT DRIFT compares the real copies (3 Dec 2026: before, no record = no check);
  // written BEFORE the live check, which reads its cards (owner W5H, 4 Dec 2026)
  // SHORT TEXTS ON LAPTOP WIDTHS (owner's videos, 14 Dec 2026): a label / pill / list line that wraps or breaks at
  // 1024 / 900 gets 1-3 grid columns of FREE space (tried in the browser first, saved with layout-edit.mjs); default ON
  // the record finds each list block AT ITS LIST PLACE: the page is read for it BEFORE the short-text fit widens a block
  // (14 Dec 2026 full test: "the record of the built page: 1 list block(s) not found once (s1 b3)" after a widening)
  const recordDoc = step !== 'first' && !missing.length ? await readDoc() : null;
  const fitOn = process.env.FIT_SHORT_TEXTS !== '0'; const laddersOn = process.env.FIX_LADDERS !== '0';
  if (step !== 'first' && !missing.length && (fitOn || laddersOn)) {
    const fitStart = Date.now();
    if (fitOn) {
      try { log(node(['squarespace/fit-short-texts.mjs', SITE, page, '--write'], 1200000).split('\n').filter((l) => /widen|SAVED|NEEDS A LOOK/.test(l)).slice(0, 30).join('\n')); }
      catch (e) { log(`fit-short-texts: ${String(outOf(e)).split('\n').slice(-3).join(' | ')} (not fatal)`); }
    }
    // THE FIX LADDERS (PLAN step 8; owner's video rules 7, 9, 12, 14 Dec 2026): card space, empty gaps, centring; each
    // fault tried natively (rows, columns, Align) at 1440 / 1024 / 768 / 390, the best kept and saved with
    // layout-edit.mjs; what no option fixes = a NEEDS A LOOK line (never a stop); default ON, FIX_LADDERS=0 turns it off
    if (laddersOn) {
      try { log((await oneMoreTry(async () => { try { return node(['squarespace/fix-ladders.mjs', SITE, page, '--write'], 1800000); } catch (e) { throw new Error(outOf(e)); } }, { what: 'fix-ladders', log })).split('\n').filter((l) => / -> |SAVED|NEEDS A LOOK/.test(l)).slice(0, 40).join('\n')); }
      catch (e) { log(`fix-ladders: ${String(outOf(e)).split('\n').slice(-3).join(' | ')} (not fatal)`); }
    }
    // THE RECORD TAKES THE FIT'S PLACES (14 Dec 2026, orla The Book): the fit saves through layout-edit.mjs, after the
    // build's live record; before, the next change-only saw the tool's own fit as a foreign change ("LIVE PAGE
    // CHANGED") and the widenings were put into the grid page by hand. Now its saved places go into the grid page
    // (logged edits, so a replay keeps them) and the live record is written from the page after the fit
    try { await fitIntoRecords({ client, page, site: SITE, x: r.x, before: recordDoc, after: await oneMoreTry(readDoc, { what: 'the page after the fit', log }), since: fitStart, log }); }
    catch (e) { log(`NEEDS A LOOK: the fit's places into the grid page / live record: ${e.message}`); }
  }
  // VIDEO SPOTS BUILT AS PICTURES (owner 14 Dec 2026): the saved page is read once more; each spot = a NEEDS A LOOK line
  if (step !== 'first' && !missing.length) { try { for (const t of docSpotItems(await oneMoreTry(readDoc, { what: 'video spots', log }))) log(`NEEDS A LOOK: ${t}`); } catch (e) { log(`video spots: ${e.message} (not fatal)`); } }
  if (step !== 'first' && !missing.length) await writeBuiltRecord(client, page, r.x, recordDoc, log, stamp);
  let check = '';
  try { check = node(['squarespace/quick.mjs', SITE, 'check', page, '--widths', '1440,390', '--shots', '--client', client], 600000); } catch (e) { check = outOf(e); }
  const done = /done: (.+?)(?: \(\d+ pictures\))?$/m.exec(check)?.[1];
  log(/no faults/.test(check) ? 'live page at 1440 and 390: no faults' : `live page faults: ${check.split('\n').filter((l) => /fault|px\b/i.test(l)).slice(0, 4).join(' | ')}`);
  if (done) log(`  pictures: ${path.relative(ROOT, done.trim())}`);
  if (missing.length) throw new Error(`the live page does not show the whole list (${missing.join('; ')}): look at the page; nothing more is built`);
  // (the owner's "OK FAULTS <page>", 9 Dec 2026: built AS IS: the live faults are logged for the change-only fixes later)
  if (live.length && asIs) log(`AS IS (the owner's comment ${asIs.id ?? '?'}): the live check found ${live.length} item(s) after the save; kept as they are, fixed later (change-only): ${live.slice(0, 3).join(' | ')}`);
  else if (live.length) {
    fs.writeFileSync(stateFile, JSON.stringify({ hash, step: 'failed', at: new Date().toISOString(), why: live.slice(0, 10), gradient: !!grad }, null, 1));
    throw new Error(`BUILD FAILED - the live check found ${live.length} item(s) after the save: ${live.slice(0, 3).join(' | ')} (fix the cause in the grid page / the tool, then build again; nothing is "done")`);
  }
  // "built" is not "done": done = a PASSED finish gate newer than this build (finish-page.mjs finishPassed)
  fs.writeFileSync(stateFile, JSON.stringify({ hash, step: step === 'first' ? 'first' : 'done', built: true, finished: false, at: new Date().toISOString(), gradient: step === 'copies' ? !!state.gradient : !!grad }, null, 1));
  if (step === 'first') log(`LOOK at the first copies of the units on desktop and phone (pictures above). Then: SQSP_SITE_URL=${SITE} node squarespace/build-from-layout.mjs ${client} ${page} --copies`);
  return { step, jobFile, saved: true, check, shows: got };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--queue-check') {
    let bad = 0;
    for (const f of args.slice(1)) { const why = queueRefusal(readJson(f, {})); if (why) { console.log(`REFUSED ${path.basename(f)}: ${why}`); bad++; } }
    process.exitCode = bad ? 1 : 0;
  } else {
    const lookExcept = args.flatMap((a, i) => (a === '--look-except' && args[i + 1] ? [args[i + 1]] : []));
    const [client, page] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--look-except');
    if (!client || !page) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(13, 17).join('\n')); process.exit(2); }
    // outside a chat: the build and its save queue are ONE chat for the page claim (page-claim.mjs nameThisRun)
    (await import('./page-claim.mjs')).nameThisRun('build');
    // THE SITE KIT FIRST (owner 8 Dec 2026): no page is drawn or built on a site without its kit (scripts/site-kit.mjs)
    if (!args.includes('--record')) { const { kitRefusal } = await import('../scripts/site-kit.mjs'); const why = kitRefusal(client, page); if (why) { console.log(why); process.exit(1); } }
    await buildPage(client, page, { changeOnly: args.includes('--change-only'), copies: args.includes('--copies'), dry: args.includes('--dry'), record: args.includes('--record'), noLook: args.includes('--no-look'), lookExcept, cleanOnly: args.includes('--clean-only') });
  }
}
