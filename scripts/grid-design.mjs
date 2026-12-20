// THE STARTER GRID PAGE + THE LOOK ROUNDS (owner, 6 Dec 2026; knowledge/DESIGN-GUIDE.md "THE DESIGN ORDER"):
// "a starter HTML page in the site's real shell and real grid (every block with its --d / --m places), the converter
// turns it into the list" and "draw it in that HTML, render 1440 and 390, LOOK at the pictures, fix spacing,
// alignment, text breaks and balance, and repeat at least 3 rounds ... Write what you fixed each round. Only then
// convert to the list." Work order 4 left this step undone, so designs were still made as lists.
//
// The starter page = the site's own shell (scripts/layout-shell.mjs: its CSS files, the PLANNED header and footer from
// site.json, the colour plan, the look kit) with the page's sections in Squarespace's own section markup and the REAL
// Fluid Engine grid (the shell's grid CSS; rows as --rd / --rm). Each block is ONE element with its places as
// --d: row1 / col1 / row2 / col2 (desktop lines 1-27) and --m (phone lines 1-11); texts sit in Squarespace's own text
// markup (so the site's 7 styles + Monospace draw at their real sizes), buttons in its own button markup.
// The block kinds (one class each): t + h1 h2 h3 h4 p1 p2 p3 mono | img | shape | line | btn-b | a code block between
// "code block: <name> (start)" / "(end)". Extras: data-dv / data-mv = c | b (vertical align), mh / dh (hidden on
// phone / desktop), --z (layer: z-index = --z x 6). scripts/html-to-layout.mjs reads exactly this.
//
//   node scripts/grid-design.mjs start <id> <page> [--from <listPage>] [--title "..."]
//        writes design/grid-<page>.html (from an existing list, or a blank page with one example of each kind)
//   node scripts/grid-design.mjs start <id> <page> --from-design [--title "..."] [--out <file>]  (--out: a trial file elsewhere; the owner list beside it)
//   node scripts/grid-design.mjs remeasure <id> <page>   the approved design changed after the measure: the FITTED grid page gets the new proof when it still pairs with it (else refused)
//        (owner 8 Dec 2026) the grid page MEASURED from the approved design/free-design-<page>.html: every element's
//        place, size, font and colour, snapped to the real grid (scripts/design-grid-match.mjs); then the look rounds.
//        Every look round compares the drawing with the approved design (text +-2px, gaps +-8px): a missing element,
//        another font, a changed shape or colour is a fault, so `done` waits until they match.
//   node scripts/grid-design.mjs look <id> <page> --round <n> --note "what I fixed in this round"
//        one LOOK ROUND: converts the page in memory, checks the list, draws it exactly as the site will (the same
//        drawing and fit / room / overlap checks as design-from-layout.mjs) and saves the pictures
//        design/grid-rounds/<page>-r<n>-desktop.jpg / -phone.jpg; the round and its note go to
//        design/grid-rounds/<page>-rounds.md. Nothing on the card, nothing built.
//   node scripts/grid-design.mjs done <id> <page> [--title "..."] [--test]
//        only after at least 3 rounds with notes, the last one with 0 faults and the page unchanged since: the block list
//        (html-to-layout.mjs --write) and the card pictures (design-from-layout.mjs)
//     --test = a TEST BUILD (owner 8 Dec 2026): at 0 basic faults + no button on 2 lines, other faults left (listed by
//     kind in design/layout/build/<page>-test-build.json); the list is marked TEST: hidden page only, never published
//   node scripts/grid-design.mjs edit|rows|replay <id> <page> ...   LOOK-ROUND EDITS by command, logged and replayable
//        (owner 9 Dec 2026, item 6): move / size / place / widen a block, a section's rows; see scripts/grid-edit.mjs
//   node scripts/grid-design.mjs part <id> <new part> --from <part> --var <setting> --value <value>   ONE kit part with a setting
//   node scripts/grid-design.mjs except <id> <page> --name "<name>" --match "<regex>" --why "<why>" --comment <id>
//        an owner exception entry in site.json; it counts only with his board comment "OK ACCEPT <name>"
//   node scripts/grid-design.mjs side <id> <page> <her-design.png>
//        her design | our desktop | our phone in one picture (design/side-by-side-her-<page>-desktop.jpg)
import fs from 'node:fs';
import { assertNotOwnerManaged } from '../squarespace/hard-rules.mjs';
import { embedValue } from '../squarespace/embed-value.mjs';
import { faultsOk } from '../squarespace/approvals.mjs';
import { isV10, V10_NOTE_KINDS } from '../squarespace/v10-rules.mjs';
import { judgeVersion } from '../squarespace/check-version.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { drawingLookText, kitButtons } from './site-kit.mjs';
import { drawingPillCss } from '../squarespace/pill-variants.mjs';
import { readSite, readPage, expandPage, pageReader, designDir, layoutDir, textHtml, codeHtml, alignOf, focalOf, codeVars, codePartText, cornersCss, colourCss, cardGradient, gradientCss, labelColoursPart, cardOf } from '../squarespace/layout-list.mjs';
import { checkFooter } from './layout-check.mjs';
import { renderDesign, blockCssLinks, makeDesign, headerTheme, SCALE_TEXT } from './design-from-layout.mjs';
import { shellDir, sectionBgOffset } from './layout-shell.mjs';

import { readDecisions } from '../squarespace/owner-decisions.mjs';
import { maskCss } from './design-grid-match.mjs';
import { columnPrint, readGrid } from './grid-edit.mjs';
import { designFingerprint } from '../squarespace/list-origin.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MIN_ROUNDS = 3;
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** The page title written in a grid page's <title> ("Grid design: <title> (starter page..."), entities decoded (8 Dec 2026:
 * `done` without --title gave the list "Joint &amp; Tissue Health"). Pure. */
export function titleOf(html, page) {
  const t = /<title>Grid design: ([\s\S]*?) \(starter page/.exec(String(html ?? ''))?.[1];
  if (t == null) return page;
  return t.replace(/&(amp|lt|gt|quot|#39|apos);/g, (m, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'" })[k]);
}
const area = ([c1, c2, r1, r2]) => `${r1}/${c1}/${r2}/${c2}`;
export const gridFile = (client, page) => path.join(designDir(client), `grid-${page}.html`);
export const roundsDir = (client) => path.join(designDir(client), 'grid-rounds');
export const roundsFile = (client, page) => path.join(roundsDir(client), `${page}-rounds.md`);
const VA = { center: 'c', bottom: 'b' };

/** A colour of the list as CSS: a plan palette name -> its #hex, a Squarespace palette name -> its variable (pure). */
const planHex = (site, c) => (site.colours?.palette?.[c] ? String(site.colours.palette[c]).toUpperCase() : colourCss(c));
const rgba = (site, c, a = 1) => { const h = planHex(site, c); if (!/^#[0-9A-Fa-f]{6}$/.test(h)) return h; const n = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return a >= 1 ? h : `rgba(${n.join(',')},${a})`; };

/** The starter markup of one expanded list block (pure). codeOf(name) -> the code part's html. */
/** The grid page's data attributes for a block's design / mdesign / fill / mfill (pure). A button with a fill and no
 *  phone fill of its own gets data-mfill = its fill (the phone inherits it in Squarespace; before, the converter guessed
 *  the phone fill from the drawing: orla Home read-back, 18 Dec 2026). */
export function designDataOf(b) {
  const j = (v) => esc(JSON.stringify(v));
  const carry = carryOf(b);
  return `${b.pin === true ? ' data-pin="true"' : ''}${b.lock === true ? ' data-lock="true"' : ''}${b.design ? ` data-design="${j(b.design)}"` : ''}${b.mdesign ? ` data-mdesign="${j(b.mdesign)}"` : ''}${typeof b.fill === 'boolean' && b.type === 'button' ? ` data-fill="${b.fill}"` : ''}${b.type === 'button' && typeof (b.mfill ?? b.fill) === 'boolean' ? ` data-mfill="${b.mfill ?? b.fill}"` : ''}${carry ? ` data-carry="${j(carry)}"` : ''}`;
}
/** WHAT THE GRID PAGE CARRIES FOR THE CONVERTER (live read-back, owner Q-P4-LIVE-BACK, 11 Dec 2026): the list fields a
 *  drawing cannot show exactly (pure): a block's keep and stored html, a colour by its NAME (the drawing shows its hex),
 *  a text card as written. (An Align "top" on a button / line rides in data-dv / data-mv "t".) html-to-layout.mjs takes a carried
 *  field only while the drawing still shows the same (a change made in the grid page wins). null = nothing. */
export function carryOf(b) {
  const c = {};
  if (b.keep && typeof b.keep === 'object') c.keep = b.keep;
  if (b.type === 'text' && typeof b.stored === 'string') c.stored = b.stored;
  if (b.type === 'text' && b.card) c.card = b.card;
  if (b.type === 'shape' && typeof b.fill === 'string' && !/^#/.test(b.fill) && b.fill !== 'none') c.fill = b.fill;
  if (b.type === 'shape' && b.stroke && !/^#/.test(String(b.stroke.color))) c.stroke = b.stroke;
  // a shape's Stretch where the drawing does not show it (only an outline shape with Stretch off is drawn as such)
  if (b.type === 'shape' && typeof b.stretch === 'boolean' && !(b.outline && b.outline !== 'rectangle' && b.stretch === false)) c.stretch = b.stretch;
  // a read-back text with no colour of its own (the converter must not add the site style's colour as one); fromLive is
  // set in memory by start() for a list read back from the live page, never written to a list
  if (b.type === 'text' && b.fromLive === true && !b.color && !(b.parts ?? []).some((p) => p.color)) c.noColor = true;
  return Object.keys(c).length ? c : null;
}
/** The drawing's CSS variables for a block's Scale / Opacity (pure; list values are percents). */
export function designVarsOf(b) {
  const out = [];
  for (const [d, p] of [[b.design, 'd'], [b.mdesign, 'm']]) {
    if (!d) continue;
    const sc = Array.isArray(d.scale) ? d.scale : typeof d.scale === 'number' ? [d.scale, d.scale] : null;
    if (sc) out.push(`--${p}sx:${sc[0] / 100}`, `--${p}sy:${sc[1] / 100}`);
    if (typeof d.opacity === 'number') out.push(`--${p}op:${d.opacity / 100}`);
    if (Array.isArray(d.offset)) out.push(`--${p}ox:${d.offset[0]}px`, `--${p}oy:${d.offset[1]}px`);
    if (typeof d.rotate === 'number') out.push(`--${p}rot:${d.rotate}deg`);
    if (Array.isArray(d.anchor)) out.push(`--${p}ao:${d.anchor[0]}% ${d.anchor[1]}%`);
    // (a shape's native DROP SHADOW, drawn so the drawing compare sees it: The Book's cards were "SHADOW design a shadow,
    // grid none" to the last round, 14 Dec 2026; desktop only, the phone shows the same)
    if (p === 'd' && b.type === 'shape' && d.shadow && /^#[0-9A-Fa-f]{6}$/.test(String(d.shadow.color))) { const h = d.shadow.color; const rad = ((Number(d.shadow.angle ?? 90) - 90) * Math.PI) / 180; const dist = Number(d.shadow.distance ?? 0);
      out.push(`box-shadow:${Math.round(-Math.sin(rad) * dist)}px ${Math.round(Math.cos(rad) * dist)}px ${Number(d.shadow.blur ?? 0)}px rgba(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',')},${Number(d.shadow.alpha ?? 1)})`); } // (the transform anchor) // (a line turned upright: owner, 9 Dec 2026)
  }
  return out;
}
export function blockStarter(b, site, { codeOf = () => '', samples = null } = {}) {
  const st = [`--d:${area(b.d)}`, `--m:${area(b.m)}`];
  if (b.z != null && b.z !== 30) st.push(`--z:${Math.round((b.z / 6) * 1000) / 1000}`);
  // an Align "top" on a kind whose default is the middle (a button, a line) = "t" (the converter reads it back)
  const topOf = (dev) => (alignOf(b, dev) === 'top' && alignOf({ type: b.type }, dev) !== 'top' ? 't' : undefined);
  const dv = VA[alignOf(b, 'd')] ?? topOf('d'); const mv = VA[alignOf(b, 'm')] ?? topOf('m');
  let data = `${dv ? ` data-dv="${dv}"` : ''}${mv ? ` data-mv="${mv}"` : ''}`;
  // THE OWNER'S TRANSFORMS AND FILL ON THE GRID PAGE (root cause 9 Dec 2026: the list's design / mdesign (Scale, Opacity)
  // and a button's Fill were neither written nor drawn here, so the drawing showed a text flush at its card edge and a
  // narrow phone button, and the round trip lost them): they ride in data-design / data-mdesign / data-fill / data-mfill
  // (html-to-layout reads them back) and are drawn with --dsx/--dsy/--dop (desktop; the phone falls back to them) and
  // --msx/--msy/--mop (phone)
  data += designDataOf(b); st.push(...designVarsOf(b));
  // a NAMED PILL VARIANT (15 Dec 2026, squarespace/pill-variants.mjs): data-pill, drawn by the drawing's variant CSS
  if (b.type === 'text' && b.pill) data += ` data-pill="${esc(b.pill)}"`;
  const vis = `${b.mvis === false ? ' mh' : ''}${b.dvis === false ? ' dh' : ''}`;
  const tag = (cls, inner, el = 'div', extra = '', more = []) => `<${el} class="fe-block b ${cls}${vis}"${data}${extra} style="${[...st, ...more].join(';')}">${inner}</${el}>`;
  if (b.type === 'text') {
    // Monospace keeps its own words (the build writes them in capitals; the starter shows capitals by CSS)
    const one = (x) => (x.style === 'mono' ? `<pre${b.align ? ` style="text-align:${b.align};"` : ''}><code>${x.words}</code></pre>` : textHtml({ ...x, align: b.align, color: undefined }));
    // the first element's own style goes IN FRONT of its style attribute (a <p class> has its class first: a second
    // style attribute is ignored by the browser, and white-space:pre-wrap with it)
    const lead = (x, css) => x.replace(/^<(\w+)([^>]*)>/, (m, el, at) => (/\sstyle="/.test(at) ? `<${el}${at.replace(/\sstyle="/, ` style="${css};`)}>` : `<${el}${at} style="${css};">`));
    const tint = (x, col) => (col ? lead(x, `color:${planHex(site, col)}`) : x);
    // ONE TEXT BLOCK WITH PARTS (look kit T3): each part its own element, its own colour
    let h = Array.isArray(b.parts) ? b.parts.map((p) => tint(one(p), p.color)).join('') : one(b);
    const styles = [];
    if (b.color) styles.push(`color:${planHex(site, b.color)}`);
    const c = cardOf(b);
    if (c) styles.push(`background:${planHex(site, c.fill)}`, `border-radius:${c.radius}px`, `padding:${c.pad.d}%`);
    if (styles.length) h = lead(h, styles.join(';'));
    return tag(`t ${b.style}${b.align === 'center' ? ' ac' : ''}`, `<div class="sqs-block html-block sqs-block-html${c ? ' sqs-background-enabled' : ''}"><div class="sqs-block-content"><div class="sqs-text-block-container"><div class="sqs-html-content">${h}</div></div></div></div>`);
  }
  if (b.type === 'image') {
    const im = site.images?.[b.img]; const f = focalOf(site, b.img);
    const more = [`--fp:${f.x * 100}% ${f.y * 100}%`];
    if (b.mask) more.push(`--r:${maskCss(b.mask)}`); // the image block's native Shape (arch photos, owner 8 Dec 2026)
    else if (b.corners) more.push(`--r:${cornersCss(b.corners)}`); // the page's "photo corners" CSS (as the build writes it)
    else if (b.radius) more.push(`--r:${[].concat(b.radius).map((v) => `${v}px`).join(' ')}`); // one radius, or each corner its own (native)
    let cls = b.fit === 'fit' ? 'img fit' : 'img fill';
    if (b.gradient === 'card') { cls += ' grad'; more.push(`--ovimg:${cardGradient(b.overlayColor)}`); }
    else if (b.overlay) more.push(`--op:${b.overlay / 100}`, `--ov:${b.overlayColor ?? '#000000'}`);
    const el = b.href ? 'a' : 'div';
    // the shape rides in data-mask / data-corners for the converter (the look rounds keep it)
    // (and a photo the approved design shows to the page edge: data-bleed "d", "m" or "d,m"; Phase 2 answer Q-P2-MARGINS)
    const shapeData = `${b.fit === 'fit' ? ' data-fit="fit"' : ''}${b.mask ? ` data-mask="${esc(b.mask)}"` : ''}${b.corners ? ` data-corners="${esc(JSON.stringify(b.corners))}"` : ''}${b.bleed?.length ? ` data-bleed="${esc(b.bleed.join(','))}"` : ''}`;
    return tag(cls, `<img src="${esc(im?.file ?? '')}" alt="${esc(b.alt ?? '')}">`, el, `${b.href ? ` href="${esc(b.href)}" aria-label="${esc(b.alt ?? '')}"` : ''}${shapeData}`, more);
  }
  if (b.type === 'shape') {
    const more = [];
    // THE NATIVE OUTLINE + STRETCH (owner method 4, 9 Dec 2026: a number circle = a native circle shape, Stretch OFF):
    // an outline shape is drawn INSIDE its block as Squarespace's own script draws it: Stretch on = filling the block
    // (a circle becomes an oval), Stretch off = its own proportions, centred left-right, at the TOP of a tall block (measured live 13 Dec 2026)
    if (b.outline && b.outline !== 'rectangle') {
      const look = [b.fill && b.fill !== 'none' ? `background:${b.fill === 'theme' ? 'var(--shape-block-background-color)' : planHex(site, b.fill)}` : '', b.stroke ? `border:${b.stroke.w ?? 1}px solid ${rgba(site, b.stroke.color, b.stroke.alpha ?? 1)}` : '', 'box-sizing:border-box', b.outline === 'circle' ? 'border-radius:50%' : 'border-radius:50% 50% 0 0 / 35% 35% 0 0'].filter(Boolean).join(';');
      const size = b.stretch === false ? 'width:min(100cqw,100cqh);height:min(100cqw,100cqh)' : 'width:100%;height:100%';
      return tag('shape fill', `<div class="sh-outline" style="${b.stretch === false ? 'position:absolute;left:0;right:0;top:0;margin:0 auto' : 'position:absolute;inset:0;margin:auto'};${size};${look}"></div>`, 'div', ` data-shape="${esc(b.outline)}"${b.stretch === false ? ' data-stretch="false"' : ''}`, ['container-type:size']);
    }
    // fill "theme" (live read-back): Squarespace's own shape colour of the section theme
    if (b.fill && b.fill !== 'none') more.push(`background:${b.fill === 'theme' ? 'var(--shape-block-background-color)' : planHex(site, b.fill)}`);
    if (b.radius) more.push(`border-radius:${b.radius}px`);
    if (b.stroke) more.push(`border:${b.stroke.w ?? 1}px solid ${rgba(site, b.stroke.color, b.stroke.alpha ?? 1)}`);
    return tag('shape fill', '', 'div', '', more);
  }
  if (b.type === 'line') return tag('line fill', '');
  if (b.type === 'button') {
    const s = b.style ?? 'primary'; const k = s === 'primary' ? 'pri' : s === 'secondary' ? 'out' : 'ter';
    // an EXTRA LOOK (order e: built as section CSS) is drawn on the button itself and rides in data-look for the converter
    const look = b.look ? ` style="${b.look.fill ? `background-color:${planHex(site, b.look.fill)} !important;border-color:${planHex(site, b.look.fill)} !important;` : ''}${!b.look.fill && b.look.border ? `border-color:${planHex(site, b.look.border)} !important;` : ''}${b.look.text ? `color:${planHex(site, b.look.text)} !important;` : ''}"` : '';
    const lookData = b.look ? ` data-look="${esc(JSON.stringify(b.look))}"` : '';
    return tag('btn-b', `<div class="sqs-block button-block sqs-block-button"><div class="sqs-block-content"><div class="sqs-block-button-container sqs-block-button-container--${b.align ?? 'left'}" data-button-size="medium" data-button-type="${s}"><a href="${esc(b.href)}" class="btn ${k} sqs-block-button-element--medium sqs-button-element--${s} sqs-block-button-element"${look}>${esc(b.text)}</a></div></div></div>`, 'div', lookData);
  }
  // a code part with "vars" (work order 6): the vars ride in the start marker, so the converter gives them back
  // a PHOTO code part fills its cells, as a picture does (Squarespace's code block is as tall as its cells)
  if (b.type === 'code') return tag(b.img ? 'code fill' : 'code', `<!-- ===== code block: ${b.part}${b.vars || b.img ? ` ${JSON.stringify(b.img ? { ...(b.vars ?? {}), img: b.img } : b.vars)}` : ''} (start) ===== -->\n${codeHtml(codeOf(b.part), codeVars(b, site))}\n<!-- ===== code block: ${b.part} (end) ===== -->`);
  // a NATIVE ACCORDION (work order 6; 6 Dec 2026 a build went around this gap): its items ride in data-acc, the
  // converter reads them back; the drawing shows the questions with a line under each (the build uses the site sample)
  if (b.type === 'accordion') {
    // 8 Dec 2026 (owner item 18): "firstOpen" = Squarespace's own "first item open" (isExpandedFirstItem): its answer shows
    const rows = (b.items ?? []).map((it, i) => `<div class="acc-row" style="display:flex;justify-content:space-between;gap:16px;padding:14px 0;border-bottom:1px solid currentColor"><span>${esc(it.title)}${b.firstOpen && !i ? `<span class="acc-open" style="display:block;padding-top:10px;font-size:.9em">${it.body ?? ''}</span>` : ''}</span><span aria-hidden="true">${b.firstOpen && !i ? '&minus;' : '+'}</span></div>`).join('');
    return tag('acc', `<div class="acc-draw">${rows}</div>`, 'div', ` data-acc="${esc(JSON.stringify({ items: b.items ?? [], ...(b.multiple ? { multiple: true } : {}), ...(b.firstOpen ? { firstOpen: true } : {}), ...(b.titleStyle ? { titleStyle: b.titleStyle } : {}) }))}"`);
  }
  // A FORM (owner 8 Dec 2026, item 19; a contact page redo stopped here): drawn with the site's own clean live sample of
  // that form (its real fields; site.json forms.<name>), its name in data-form; the converter reads it back as
  // { type: "form", form: "<name>" } and the builder places that form's sample (forms live on /zz-layout-samples)
  if (b.type === 'form') {
    const id = site.forms?.[b.form]?.id;
    if (!id) throw new Error(`${b.at}: form "${b.form}" is not in site.json forms (a form WITH storage; SQSP_SITE_URL=<site> node scripts/layout-shell.mjs <id> --seed-form ${b.form})`);
    const sample = samples?.blocks?.[`form:${id}`]?.html;
    const inner = sample ? formSampleInner(sample) : `<div class="form-draw" style="border:1px dashed currentColor;padding:16px">Form: ${esc(b.form)} (no live sample in the shell yet)</div>`;
    return tag('form-b', b.look && sample ? formSampleInner(formLookDrawn(sample, b.look, site)) : inner, 'div', ` data-form="${esc(b.form)}"${b.look ? ` data-look="${esc(JSON.stringify(b.look))}"` : ''}`);
  }
  // the native SCHEDULING (Acuity) block (owner, Phase 1 item 2, 10 Dec 2026: a calendar picture, never code): a sketch
  // of the booking calendar; the live block shows the client's own Acuity calendar
  if (b.type === 'scheduling') return tag('sched fill', `<div class="sched-draw" style="width:100%;height:100%;border:1px solid currentColor;display:flex;align-items:center;justify-content:center;text-align:center;padding:12px;box-sizing:border-box;font:14px sans-serif;opacity:.8">&#128197; Scheduling (Acuity)<br>the client's booking calendar</div>`, 'div', ' data-scheduling="1"');
  // the blocks proven by practice saves (native survey 9 Dec 2026): a sketch of each, its list fields in data-*
  // the native EMBED block (14 Dec 2026, alexmorgan: the starter made "embed" blocks and this page could not draw them):
  // the SAME player iframe the live block holds (embed-value.mjs), its link in data-embed (html-to-layout reads it back)
  if (b.type === 'embed') { const v = embedValue(b.url); if (!v) throw new Error(`${b.at}: an embed block takes a TikTok / YouTube / Vimeo link or TikTok id (url)`); return tag('embed fill', `<div class="embed-draw" style="width:100%;height:100%">${v.html}</div>`, 'div', ` data-embed="${esc(b.url)}"`); }
  if (b.type === 'video') return tag('video fill', `<div class="vid-draw" style="width:100%;aspect-ratio:16/9;background:#111;color:#fff;display:flex;align-items:center;justify-content:center;font:14px sans-serif">&#9654; video</div>`, 'div', ` data-video="${esc(b.url ?? '')}"`);
  if (b.type === 'search') return tag('search', `<div class="search-draw" style="border:1px solid currentColor;padding:10px 14px;opacity:.75">Search</div>`, 'div', ` data-search="${b.theme === 'light' ? 'light' : 'dark'}"`);
  if (b.type === 'scrolling') { const st = b.style == null ? 'h2' : /^h[1-4]$/.test(b.style) ? b.style : 'p'; return tag('scroll', `<div class="sqs-html-content" style="white-space:nowrap;overflow:hidden"><${st}>${(b.words ?? []).map((w) => esc(w)).join(' ')}</${st}></div>`, 'div', ` data-scroll="${esc(JSON.stringify({ words: b.words ?? [], ...(b.style ? { style: b.style } : {}), ...(b.direction ? { direction: b.direction } : {}) }))}"`); }
  throw new Error(`${b.at}: the starter page cannot draw a ${b.type} block yet: STOP and fix this tool for everyone (never a one-off script; knowledge/BAD-HABITS.md)`);
}

/** The inside of a form sample (the shell's live form block without its fe-block wrapper), for the grid page (pure). */
export const formSampleInner = (html) => String(html).replace(/^\s*<div class="fe-block[^"]*"[^>]*>/, '').replace(/<\/div>\s*$/, '').split('%%ID%%').join('form');

/** A FORM DRAWN AGAIN from the current live sample (19 Dec 2026, samleedesign Contact: form-fields.mjs set the form's 6
 *  design fields, but the grid page kept the 3 old template fields it was started with, so every look round measured the
 *  old form): each form-b block's inside = the shell's sample of its site.json form now (pure; a form with no sample or
 *  no site.json entry stays as it is). -> the new grid page html. */
/** A form sample with its submit button in a LOOK { fill, text } (palette names or #hex; pure): the drawing shows what the
 *  build's button look part writes (build-from-layout.mjs buttonLookPart, 19 Dec 2026). */
export function formLookDrawn(html, look, site = null) {
  const pal = site?.colours?.palette ?? {}; const c = (v) => (pal[v] ?? v);
  const st = [look?.fill ? `background-color:${c(look.fill)} !important;border-color:${c(look.fill)} !important` : '', look?.text ? `color:${c(look.text)} !important` : ''].filter(Boolean).join(';');
  if (!st) return String(html);
  return String(html).replace(/<button\b([^>]*)>/gi, (all, a) => (/\sstyle="/.test(a) ? `<button${a.replace(/\sstyle="/, ` style="${st};`)}>` : `<button${a} style="${st}">`));
}
export function redrawForms(html, site, samples) {
  let out = String(html); let from = 0;
  for (;;) {
    const m = /<div class="fe-block b form-b"[^>]*\bdata-form="([^"]*)"[^>]*>/.exec(out.slice(from)); if (!m) break;
    const start = from + m.index + m[0].length; const id = site?.forms?.[m[1]]?.id; const raw = id ? samples?.blocks?.[`form:${id}`]?.html : null;
    let look = null; try { look = JSON.parse((/\bdata-look="([^"]*)"/.exec(m[0])?.[1] ?? '').replace(/&quot;/g, '"')); } catch { /* no look */ }
    const sample = raw && look ? formLookDrawn(raw, look, site) : raw;
    // the block's own closing </div>: count the divs inside it
    const re = /<div\b|<\/div>/g; re.lastIndex = start; let depth = 1; let end = -1; let t;
    while ((t = re.exec(out))) { depth += t[0] === '</div>' ? -1 : 1; if (!depth) { end = t.index; break; } }
    if (end < 0) break;
    if (sample) out = out.slice(0, start) + formSampleInner(sample) + out.slice(end);
    from = start + 1;
  }
  return out;
}

/** The grid CSS of one section: the shell's own, its rows from --rd / --rm (pure). */
export const sectionGridCss = (gridCss, fe) => gridCss.split('%%FEID%%').join(fe)
  .replace(/grid-template-rows: repeat\(\d+,minmax\(24px/, 'grid-template-rows: repeat(var(--rm),minmax(24px')
  .replace(/grid-template-rows: repeat\(\d+,minmax\(calc/, 'grid-template-rows: repeat(var(--rd),minmax(calc');

/** One section of the starter page in Squarespace's own section markup (pure). */
export function sectionStarter(s, n, { samples, site, codeOf }) {
  const fe = `L${n}`;
  let bg = '';
  if (s.background?.img) {
    const im = site.images[s.background.img]; const f = focalOf(site, s.background.img);
    bg = `<img src="${esc(im.file)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${f.x * 100}% ${f.y * 100}%"><div class="section-background-overlay" style="opacity:${(s.background.overlay ?? 0) / 100}"></div>`;
  }
  const grad = s.background?.gradient ? `\n${gradientCss(`section[data-section-id="${fe}"]`, s.background.gradient)}` : '';
  const blocks = (s.blocks ?? []).map((b) => `  ${blockStarter(b, site, { codeOf, samples })}`).join('\n');
  const theme = s.theme ?? 'white';
  // Squarespace's own section markup without its editor data (data-current-*: no effect on the drawing; the page stays
  // short to edit); the real grid CSS is written ONCE in the head (starterCss)
  // the section's height setting as the BUILD saves it (build-from-layout: section-height--custom, 0): a shell taken from
  // a site whose sections are Medium (Stacy, 8 Dec 2026: 6.6vmax = 95px top and bottom at 1440) drew a space the built
  // page never has; the design's own top / bottom space is drawn with empty grid rows
  const wrap = sectionBgOffset(samples.section, n === 1).replace(/\s+data-current-(styles|context)="[^"]*"/g, '').replace(/\n\s*\n/g, '\n')
    .replace(/section-height--(?:small|medium|large|custom)\b/, 'section-height--custom');
  // a section's kept settings (live read-back) ride in data-keep on the section (html-to-layout reads them back)
  const keepWrap0 = s.keep ? wrap.replace(/<section\b/, `<section data-keep="${esc(JSON.stringify(s.keep))}"`) : wrap;
  // the section's native divider (its wave edge, owner 11 Dec 2026) rides in data-divider (html-to-layout reads it back)
  const keepWrap = s.divider ? keepWrap0.replace(/<section\b/, `<section data-divider="${esc(JSON.stringify(s.divider))}"`) : keepWrap0;
  return `\n<!-- ===== SECTION ${n} (${theme}${s.anchor ? `, #${s.anchor}` : ''}) ===== -->\n${keepWrap.replace('%%THEME%%', esc(theme)).replace('%%THEMECLS%%', `${esc(theme)} sec`).replace('%%SID%%', fe)
    .replace('%%ANCHOR%%', esc(s.anchor ?? `section-${n}`)).replace('%%BG%%', bg)
    .replace('%%FE%%', `${grad ? `<style>${grad}\n</style>` : ''}\n<div class="fluid-engine fe-${fe} fe" style="--rd:${s.rows.d};--rm:${s.rows.m}${s.gap ? `;row-gap:${s.gap}px` : ''}">\n${blocks}\n</div>\n`)}`;
}

/** The starter page's own CSS: the real grid once, block places, layers, alignment, photos, shapes, lines (pure). */
export function starterCss(site, { gridCss = '' } = {}) {
  const pal = site.colours?.palette ?? {};
  const lines = Object.entries(site.colours?.themes ?? {}).map(([t, r]) => (pal[r?.line] ? `[data-section-theme="${t}"] { --ln: ${String(pal[r.line]).toUpperCase()}; }` : '')).filter(Boolean);
  return `<style id="grid-starter">
/* THE REAL GRID: the shell's own Fluid Engine CSS, for every section; its rows from --rd / --rm */
${sectionGridCss(gridCss, 'XX').split('.fe-XX').join('.fluid-engine.fe')}
/* THE STARTER GRID PAGE (scripts/grid-design.mjs): every block's places --d (desktop) / --m (phone) */
.fe > .b { grid-area: var(--m); z-index: calc(var(--z, 5) * 6); position: relative; align-self: start; min-width: 0; }
.fe > .b.fill, .fe > .b.img, .fe > .b.shape, .fe > .b.line { align-self: stretch; }
.fe > .b.btn-b { align-self: center; }
.fe > [data-mv=c] { align-self: center; } .fe > [data-mv=b] { align-self: end; } .fe > .b[data-mv=t] { align-self: start; }
.fe > .b.mh { display: none; }
/* the list's Scale / Opacity (design at 768+, mdesign on the phone, else the desktop one) and a button's Fill */
.fe > .b { transform: translate(var(--mox, var(--dox, 0px)), var(--moy, var(--doy, 0px))) rotate(var(--mrot, var(--drot, 0deg))) scale(var(--msx, var(--dsx, 1)), var(--msy, var(--dsy, 1))); transform-origin: var(--mao, var(--dao, 50% 50%)); opacity: var(--mop, var(--dop, 1)); }
.fe > .b[data-mfill=true] .sqs-block-button-element, .fe > .b[data-fill=true]:not([data-mfill=false]) .sqs-block-button-element { display: block; width: 100%; box-sizing: border-box; text-align: center; }
@media (min-width: 768px) {
  .fe > .b { transform: translate(var(--dox, 0px), var(--doy, 0px)) rotate(var(--drot, 0deg)) scale(var(--dsx, 1), var(--dsy, 1)); transform-origin: var(--dao, 50% 50%); opacity: var(--dop, 1); }
  .fe > .b[data-mfill=true]:not([data-fill=true]) .sqs-block-button-element { display: inline-block; width: auto; }
  .fe > .b[data-fill=true] .sqs-block-button-element { display: block; width: 100%; box-sizing: border-box; text-align: center; }
  .fe > .b { grid-area: var(--d); align-self: start; }
  .fe > .b.fill, .fe > .b.img, .fe > .b.shape, .fe > .b.line { align-self: stretch; }
  .fe > .b.btn-b { align-self: center; }
  .fe > .b[data-dv=c] { align-self: center; } .fe > .b[data-dv=b] { align-self: end; } .fe > .b[data-dv=""], .fe > .b[data-dv=t] { align-self: start; }
  .fe > .b.mh { display: block; } .fe > .b.dh { display: none; }
}
@media (max-width: 767px) { .fe > .b[data-dv]:not([data-mv]) { align-self: start; } }
.fe > .b.t .sqs-html-content > :first-child { margin-top: 0; } .fe > .b.t .sqs-html-content > :last-child { margin-bottom: 0; }
.fe > .b.t pre { text-transform: uppercase; }
.fe > .b.img { overflow: hidden; border-radius: var(--r, 0); display: block; }
/* Fit (Squarespace's stretch off): the whole picture inside the box; a circle is cut on the picture, not the box */
.fe > .b.img.fit { border-radius: 0; }
.fe > .b.img.fit img { object-fit: contain; }
.fe > .b.img.fit[data-mask=circle] img { clip-path: circle(closest-side); }
.fe > .b.img img { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; object-position: var(--fp, 50% 50%); }
.fe > .b.img::after { content: ""; position: absolute; inset: 0; background: var(--ov, #000); opacity: var(--op, 0); pointer-events: none; border-radius: inherit; }
.fe > .b.img.grad::after { background: var(--ovimg); opacity: 1; }
.fe > .b.line { display: flex; align-items: center; }
.fe > .b.line::before { content: ""; width: 100%; height: 1px; background: var(--ln, currentColor); }
.fe > .b.btn-b .sqs-block-button-container--center { text-align: center; } .fe > .b.btn-b .sqs-block-button-container--right { text-align: right; }
${lines.join('\n')}
</style>`;
}

/** The whole starter page (pure): the site's shell with the page's sections. x = an expanded page (or { sections: [] }). */
export function starterHtml(x, site, { shell, look, footer }) {
  const ctx = { samples: shell.samples, site, look, dimsOf: () => null };
  const marked = { ...shell, html: shell.html.replace('%%SECTIONS%%', '%%SECTIONS%%<!--GRID-STARTER-SECTIONS-->') };
  const html = renderDesign({ ...x, sections: [] }, site, { shell: marked, look, footer });
  const sections = x.sections.map((s, i) => sectionStarter(s, i + 1, { samples: shell.samples, site, codeOf: look.codeOf })).join('\n');
  const links = blockCssLinks(Object.values(shell.samples.blocks).map((b) => b.html).join('\n'));
  // the header takes the colour theme of the page's FIRST section, as on the live site (headerTheme)
  return headerTheme(html, x.sections[0]?.theme ?? 'white').replace(/<title>[\s\S]*?<\/title>/, `<title>Grid design: ${esc(x.title ?? x.page)} (starter page, real shell)</title>`)
    .replace('</head>', `${starterCss(site, { gridCss: shell.samples.gridCss })}\n${links}\n</head>`)
    .replace('<!--GRID-STARTER-SECTIONS-->', `\n<!-- ===== THE PAGE: edit the sections below; every block has --d / --m (scripts/grid-design.mjs) ===== -->${sections}\n<!-- ===== END OF THE PAGE ===== -->\n`)
    .replace('</body>', `${/sqsrte-scaled-text/.test(sections) ? SCALE_TEXT : ''}</body>`); // Scale text as live (owner item 16)
}

/** A blank page: one section of the first light theme with one example of each kind (pure). */
export function blankPage(site, page, title) {
  const themes = Object.keys(site.colours?.themes ?? {});
  const theme = themes.includes('white') ? 'white' : themes[0] ?? 'white';
  return { page, title, sections: [{ theme, rows: { d: 14, m: 20 }, blocks: [
    { key: 'label', type: 'text', style: 'mono', words: 'Section label', d: [3, 14, 2, 3], m: [2, 10, 2, 3] },
    { key: 'title', type: 'text', style: 'h2', words: '<em>The section heading</em>', d: [3, 14, 3, 6], m: [2, 10, 3, 6] },
    { key: 'text', type: 'text', style: 'p1', words: 'A short paragraph of two or three lines. Details live behind cards or accordions.', d: [3, 13, 7, 9], m: [2, 10, 7, 10] },
    { key: 'book', type: 'button', text: 'Book a Consultation', href: '#', style: 'primary', d: [3, 9, 10, 12], m: [2, 10, 11, 13] },
    { key: 'frame', type: 'shape', fill: 'none', radius: 12, stroke: { color: Object.values(site.colours?.themes ?? {})[0]?.line ?? 'black', alpha: 1, w: 1 }, d: [16, 26, 2, 14], m: [2, 10, 14, 20], z: 12 },
    { key: 'rule', type: 'line', d: [3, 5, 9, 10], m: [2, 4, 10, 11] },
  ] }] };
}

/** The rounds note: [{ n, note, faults, at, hash }] (pure parse). */
export function parseRounds(md) {
  return [...String(md ?? '').matchAll(/^## Round (\d+) \(([^)]*)\): (\d+) fault\(s\), page ([0-9a-f]{12})(?:, shell ([0-9a-f]{12}))?[^\n]*\n([\s\S]*?)(?=^## Round |$(?![\s\S]))/gm)]
    .map((m) => ({ n: +m[1], at: m[2], faults: +m[3], hash: m[4], ...(m[5] ? { shell: m[5] } : {}), note: m[6].trim() }));
}
/** Why `done` may not convert yet, or null (pure; owner: "at least 3 rounds ... write what you fixed each round"). */
export function doneRefusal(rounds, hash, { min = MIN_ROUNDS, asIs = false } = {}) {
  const real = rounds.filter((r) => r.note && !/^\(no note\)$/.test(r.note));
  if (real.length < min) return `only ${real.length} look round(s) with a note; at least ${min} (draw, render 1440 + 390, look, fix; write what you fixed)`;
  const last = rounds[rounds.length - 1];
  // (asIs: the owner's "OK FAULTS <page>": converted with the last round's faults left, fixed later)
  if (last.faults && !asIs) return `the last round (${last.n}) has ${last.faults} fault(s): fix them and look again (or the owner's board comment "OK FAULTS <page>": built and published as it is)`;
  if (last.hash !== hash) return `the page changed after round ${last.n}: look at it again (one more round) before converting`;
  return null;
}
/** TEST BUILD (owner 8 Dec 2026: "a page may be built on a HIDDEN page for a test when it has 0 basic faults, even if
 * other faults remain. The other faults are listed by kind with reasons, and the built page is compared with the
 * approved design. 'done' for real (publishable) still needs all real faults fixed or explained"). The kind of one
 * look-round fault line (pure). */
export function faultKind(line) {
  const s = String(line).replace(/^\s*-?\s*FAULT\s+/, '');
  if (/breaks onto two lines|BASIC WRAPPED BUTTON/.test(s)) return 'BASIC WRAPPED BUTTON';
  let m = /^DESIGN \d+px (?:s\d+ )?(BASIC [A-Z]+(?: [A-Z]+)*|[A-Z]+(?: [A-Z]+)*)\b/.exec(s); if (m) return m[1];
  m = /^\d+px: LOOK \d+px ([\w-]+)/.exec(s); if (m) return `LOOK ${m[1]}`;
  m = /^(CONVERSION|LIST|STOPPED EARLY)\b/.exec(s); if (m) return m[1];
  // a block's own fault ("s7 b4: the text does not fit its 11 row(s) ..."): its first words, numbers and names left out
  m = /\bs\d+ b\d+: ([^:(]+)/.exec(s); if (m) return m[1].replace(/"[^"]*"/g, '').replace(/[\d.]+(px)?/g, '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 6).join(' ');
  return 'OTHER';
}
/** The fault lines of a round (its "- FAULT ..." lines), grouped by kind: { kind: { count, lines } } (pure). */
export function faultsByKind(lines) {
  const out = {};
  for (const l of lines) { const k = faultKind(l); (out[k] ??= { count: 0, lines: [] }).count += 1; out[k].lines.push(String(l).replace(/^\s*-\s*FAULT\s+/, '')); }
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1].count - a[1].count));
}
/** A ROUND THAT STOPS EARLY IS NOT PASSED (owner 9 Dec 2026, Stacy Services: round 2 stopped at one list fault before
 *  drawing the page and read as "1 fault left", while round 3, which drew it, showed 625): when the round did not
 *  convert, draw AND compare the whole page, it gets this fault line (always blocking: blockingFault), saying why. Pure. */
export function stoppedEarlyLine(ran) {
  if (ran?.converted && ran?.drawn && ran?.compared) return null;
  const not = [!ran?.converted ? 'converted' : null, !ran?.drawn ? 'drawn' : null, !ran?.compared ? 'compared with the approved design' : null].filter(Boolean);
  return `STOPPED EARLY: the page was not ${not.join(', not ')} (${ran?.why || 'unknown'}); this round is NOT passed and its fault count is not the page's: fix this and look again`;
}
export const roundFaultLines = (round) => String(round?.note ?? '').split('\n').filter((l) => /^- FAULT /.test(l));

/** THE GATE (owner 9 Dec 2026, root causes of the Services test build: round 24 had 411 faults, among them the hero
 * button at x 0 instead of 140, the pale numbers drawn dark, the grey band, the narrow phone buttons; only BASIC faults
 * blocked, so all of them were built). Why one fault line blocks a test build, or null when it is a note (pure).
 * Lines come as round lines ("- FAULT 1440px: ...", "- FAULT DESIGN 1440px s1 ...") or test-record lines
 * ("DESIGN 1440px s1 ...", "DESIGN 1440px LOOK 0px box-edge ..."). The rule:
 *  - always: BASIC *, CONVERSION, LIST, a button on 2 lines, MISSING (a section, text, picture, LINE or divider),
 *    SECTIONS, SECTION COLOUR, FONT (family, italic, weight), BUTTON STYLE, CAPITALS, JOINED (a line split into texts)
 *    and JOINED PARTS, a SPILL, a card
 *    OVERFLOW, an OVERLAP, SIDE SCROLL, and the newer kinds DOUBLE DRAWING, CODE BOX, CONTRAST, STRETCHED PHOTO,
 *    PHONE FILL, TOO MUCH ROOM, TEXT OVER CARD;
 *  - COLOUR / BUTTON frame of a text or button: the two colours more than 40 apart (TOL.colour);
 *  - PLACE / CENTRE: off by 40px or more at a desktop width (>= 768), 24px or more at a phone width (half a column
 *    there is 20-28px: a smaller miss is a snap, a bigger one is seen);
 *  - TEXT SIZE / SIZE: more than 20% off; SECTION HEIGHT: more than 25% off;
 *  - "does not fit its N row(s)": the text needs 8px or more than its rows give (at any width the drawing calls it a
 *    fault);
 *  - LOOK box-edge: at a phone width (<= 480), or 4px or less at any width (text on its card's edge).
 *  - PHONE LAYOUT (owner, Phase 2 item 10): at a phone width a GAP, ALIGN or SPACE BELOW off by 24px or more, and LOOK
 *    block-gap / phone-space / button-gap.
 * Notes (never block; at a phone width see PHONE LAYOUT): ALIGN, GAP, JOINED CARD, LETTER SPACING, SHADOW, SPACE BELOW, LINE HEIGHT, LINE BREAKS alone, SHAPE corners, LOOK block-gap,
 * button-gap, section-edge, one-word-line, phone-space, NATIVE LIMIT lines, OFF CENTRE (12 Dec 2026; blocking only with a
 * new check version: question Q-OFF-CENTRE). */
const BLOCK_ALWAYS = /\b(?:BASIC [A-Z]+(?: [A-Z]+)*|CONVERSION|LIST|MISSING(?: SECTION)?|SECTIONS|SECTION COLOUR|FONT|BUTTON STYLE|CAPITALS|JOINED(?: PARTS)?|SIDE SCROLL|DOUBLE DRAWING|CODE BOX|CONTRAST|STRETCHED PHOTO|PHONE FILL|TOO MUCH ROOM|TEXT OVER CARD)\b/;
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hexDist = (a, b) => { const x = hexRgb(a); const y = hexRgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const offBy = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(a));
/** One phone row (24px): a phone gap / line off by this much or more is seen, not a snap (owner, Phase 2 item 10). */
export const PHONE_CLEARLY_OFF = 24;
/** CHECK VERSION 10 (owner 14 Dec 2026, knowledge/PLAN.md): on a site judged with v10 a pure design-number kind (place,
 *  size, text size, section height, phone gap / align / space below) is a NOTE; v8 / v9 sites as before. */
export function blockingFault(line, { version } = {}) {
  const k = blockingFaultV9(line);
  return k && isV10(version) && V10_NOTE_KINDS.includes(k) ? null : k;
}
function blockingFaultV9(line) {
  const s = String(line).replace(/^\s*-?\s*FAULT\s+/, '').trim();
  // THE SITE FOOTER drawn under every page (19 Dec 2026, Northwind 2 contact round 2: the saved footer's link lists made
  // "footer s1 work: the text does not fit" block EVERY page's test build): the footer is SITE END work (build-footer.mjs
  // judges it, AI savings B); a page round only notes it
  if (/^(?:DESIGN )?\d+px:? footer s\d+\b/.test(s)) return null;
  const w = +(/(\d+)px/.exec(s)?.[1] ?? 1440); const phone = w <= 480;
  if (/breaks onto two lines|BASIC WRAPPED BUTTON/.test(s)) return 'BASIC WRAPPED BUTTON';
  // the kind word right after "DESIGN <w>px [sN]" (so a text that says "missing" in its words never counts)
  const kind = /^(?:DESIGN )?\d+px:? (?:s\d+ )?([A-Z][A-Z]+(?: [A-Z]+)*)\b/.exec(s)?.[1] ?? (/^(CONVERSION|LIST)\b/.exec(s)?.[1] ?? '');
  if (/^(?:CONVERSION|LIST)$/.test(kind)) return kind;
  if (/^STOPPED EARLY\b/.test(s)) return 'STOPPED EARLY'; // a round that did not draw and compare the whole page
  const look = /\bLOOK (\d+)px ([\w-]+)/.exec(s);
  if (look && kind === 'LOOK') {
    const [, px, t] = look;
    if (/^(?:spill|card-overflow|overlap|page-wider|page-edge|broken-word)$/.test(t)) return `LOOK ${t}`;
    // (15 Dec 2026: a box-edge the drawing measured at the block's GRID CELL, without its offset, is what the save's try
    // measures and refuses: blocking at every width; design-from-layout.mjs gridCellBoxEdges)
    if (t === 'box-edge' && (phone || +px <= 4 || /at its grid cell/.test(s))) return 'LOOK box-edge';
    // PHONE LAYOUT (owner, Phase 2 item 10, 10 Dec 2026: "the real weak point: vertical alignment and spacing between
    // blocks; real faults, not notes, when they're clearly off"): cramped blocks, a big empty gap, a button stuck to its text
    if (phone && /^(?:block-gap|phone-space|button-gap)$/.test(t)) return `PHONE LOOK ${t}`;
    return null;
  }
  // PHONE LAYOUT (item 10): a GAP, an ALIGN line or the SPACE BELOW off by one phone row (24px) or more
  if (phone && kind === 'GAP') { const m = /design (-?\d+)px, \S+ (-?\d+)px/.exec(s); return m && Math.abs(+m[1] - +m[2]) >= PHONE_CLEARLY_OFF ? 'PHONE GAP' : null; }
  if (phone && kind === 'SPACE BELOW') { const m = /design (-?\d+)px, \S+ (-?\d+)px/.exec(s); return m && Math.abs(+m[1] - +m[2]) >= PHONE_CLEARLY_OFF ? 'PHONE SPACE BELOW' : null; }
  if (phone && kind === 'ALIGN') { const m = /, (-?\d+)px and (-?\d+)px in the /.exec(s); return m && Math.abs(+m[1] - +m[2]) >= PHONE_CLEARLY_OFF ? 'PHONE ALIGN' : null; }
  const fit = /does not fit its \d+ row\(s\) \(needs (\d+)px, the rows give (\d+)px\)/.exec(s);
  // at 1024 / 360 Squarespace grows the rows: a note there (the real 1024 faults are spill, overlap, a broken pair)
  if (fit) return +fit[1] - +fit[2] >= 8 && w !== 1024 && w !== 360 ? "TEXT DOES NOT FIT" : null;
  if (!kind) return null;
  if (/^(?:COLOUR|BUTTON)$/.test(kind)) {
    const c = /design (#[0-9A-Fa-f]{6})\b[^,]*, grid (#[0-9A-Fa-f]{6})/.exec(s);
    return !c || hexDist(c[1], c[2]) > 40 || (kind === 'BUTTON' && /(\d+)px, grid #[0-9A-Fa-f]{6} (\d+)px/.test(s) && (() => { const m = /(\d+)px, grid #[0-9A-Fa-f]{6} (\d+)px/.exec(s); return m[1] !== m[2]; })()) ? kind : null;
  }
  if (kind === 'PLACE' || kind === 'CENTRE') {
    const p = kind === 'PLACE' ? /design [xy] (-?\d+), grid [xy] (-?\d+)/.exec(s) : /its middle (-?\d+)px[^(]*\((?:the section's middle|its middle -?\d+px, design) (-?\d+)px/.exec(s) ?? /its middle (-?\d+)px, design (-?\d+)px/.exec(s);
    return p && Math.abs(+p[1] - +p[2]) >= (phone ? 24 : 40) ? kind : null;
  }
  if (kind === 'TEXT SIZE') { const m = /design ([\d.]+)px, grid ([\d.]+)px/.exec(s); return m && offBy(+m[1], +m[2]) > 0.2 ? kind : null; }
  if (kind === 'SIZE') { const m = /design (\d+)x(\d+), grid (\d+)x(\d+)/.exec(s); return m && (offBy(+m[1], +m[3]) > 0.2 || offBy(+m[2], +m[4]) > 0.2) ? kind : null; }
  if (kind === 'SECTION HEIGHT') { const m = /design (\d+)px, grid (\d+)px/.exec(s); return m && offBy(+m[1], +m[2]) > 0.25 ? kind : null; }
  if (BLOCK_ALWAYS.test(kind) && new RegExp(`^${BLOCK_ALWAYS.source}$`).test(kind)) return kind;
  return null;
}
/** The lines that block a test build (pure): see blockingFault. */
export const blockingFaults = (lines, opts = {}) => (lines ?? []).filter((l) => blockingFault(l, opts));
/** Why the builder refuses a TEST list, or null (pure): its test record (design/layout/build/<page>-test-build.json)
 * missing, or its left faults (the round's byKind and the list drawing's drawingFaults) with blocking ones. */
export function testRecordRefusal(rec, { exceptions = null, page = null, apply = null, version } = {}) {
  if (!rec || typeof rec !== 'object') return 'the test build has no fault record (grid-design.mjs done --test writes it)';
  let lines = [rec.byKind, rec.drawingFaults?.byKind].flatMap((k) => Object.values(k ?? {}).flatMap((v) => v?.why ?? v?.lines ?? []));
  // (the owner's approved exceptions count here too, as in the look round: apply = exceptions.mjs applyExceptions)
  if (exceptions && apply) lines = apply(lines, exceptions, { page: page ?? rec.page }).kept;
  const bad = Object.entries(blockingCounts(lines, { version }));
  if (!bad.length) return null;
  const n = bad.reduce((a, [, v]) => a + v, 0);
  return `the test build has ${n} blocking fault(s): ${bad.map(([k, v]) => `${v} ${k}`).join(', ')} (e.g. ${blockingFaults(lines, { version }).slice(0, 2).join(' | ')}); fix them in the grid first (node scripts/grid-design.mjs look, then done --test again)`;
}
/** The blocking lines grouped: { kind: count } (pure). */
export const blockingCounts = (lines, opts = {}) => { const o = {}; for (const l of lines ?? []) { const k = blockingFault(l, opts); if (k) o[k] = (o[k] ?? 0) + 1; } return o; };
/** A round note may not say "clean" while the round has faults (owner 9 Dec 2026: round 24 said "test build: clean
 * round" with 411 faults). Returns the note to write (pure). */
export const honestNote = (note, faults) => (faults > 0 && /\bclean\b/i.test(String(note)) ? `${String(note).replace(/\bclean\b/gi, 'NOT CLEAN')} [the tool: this round has ${faults} fault(s); "clean" is only a round with 0]` : String(note));
/** THE DRAWING SHELL (owner 9 Dec 2026, the "Call" button: round 24 was drawn in the shell from before the kit apply;
 * the shell was taken again at 20:44 and the list was never looked at again). The hash of what a drawing is drawn in:
 * the shell, its samples and the kit CSS (pure). */
export const shellHashOf = (shellHtml, samplesText, kitCss) => pageHash(`${shellHtml}\n${samplesText}\n${kitCss}`);
/** Why the last round is too old for the drawing shell / kit, or null (pure). last = parsed round; now = the shell hash
 * now; shellAt = the shell files' newest change (ms). A round with its shell hash: the hashes must match; an older round
 * (no hash): it must be later than the shell's last change. */
export function staleShellRefusal(last, now, shellAt = 0) {
  if (!last) return null;
  if (last.shell) return last.shell === now ? null : `the drawing shell or the kit changed after round ${last.n} (shell ${last.shell}, now ${now}): look at the page again (one more round)`;
  const at = Date.parse(`${last.at}${/Z$/.test(last.at) ? '' : 'Z'}`);
  return Number.isFinite(at) && shellAt > at + 60000 ? `the drawing shell or the kit changed after round ${last.n} (${new Date(shellAt).toISOString().slice(0, 16)}): look at the page again (one more round)` : null;
}
/** Why a TEST build may not convert yet, or null (pure): a look round of the page as it is now, with 0 BASIC faults, no
 * button on 2 lines and nothing the converter could not convert. */
export function testBuildRefusal(rounds, hash, { version } = {}) {
  const last = rounds[rounds.length - 1];
  if (!last) return 'no look round yet (node scripts/grid-design.mjs look <id> <page> --round 1 --note "...")';
  if (last.hash !== hash) return `the page changed after round ${last.n}: look at it again (one more round) before a test build`;
  // THE GATE (owner 9 Dec 2026): basic faults AND the real design faults block (blockingFault); the rest are notes
  const bad = Object.entries(blockingCounts(roundFaultLines(last), { version }));
  return bad.length ? `the last round (${last.n}) has ${bad.reduce((a, [, v]) => a + v, 0)} blocking fault(s): ${bad.map(([n, v]) => `${v} ${n}`).join(', ')}: a test build needs 0 basic faults and none of these (place, colour, font, size, fit, missing, spill, overlap, a text on its card edge); fix them in the grid first` : null;
}
export const pageHash = (html) => crypto.createHash('sha256').update(String(html)).digest('hex').slice(0, 12);

/** The drawing shell's hash now and its newest change (ms): shell.html, samples.json and the kit CSS (shellHashOf). */
export function shellNow(client) {
  const sd = shellDir(client); const read = (f) => { try { return fs.readFileSync(path.join(sd, f), 'utf8'); } catch { return ''; } };
  const at = Math.max(0, ...['shell.html', 'samples.json', 'shell.json'].map((f) => { try { return fs.statSync(path.join(sd, f)).mtimeMs; } catch { return 0; } }));
  // (the named pill variants' drawing CSS is NOT in this hash: it draws only blocks that carry data-pill, which the list
  // itself names, so adding a variant to a site does not make every older round of its pages old; 15 Dec 2026)
  let kit = ''; try { kit = drawingLookText(readSite(client), designDir(client)) ?? ''; } catch { /* no site list yet */ }
  return { hash: shellHashOf(read('shell.html'), read('samples.json'), kit), at };
}
function shellOf(client) {
  const sd = shellDir(client);
  return { html: fs.readFileSync(path.join(sd, 'shell.html'), 'utf8'), samples: JSON.parse(fs.readFileSync(path.join(sd, 'samples.json'), 'utf8')), info: JSON.parse(fs.readFileSync(path.join(sd, 'shell.json'), 'utf8')) };
}
function lookOf(client, site) {
  const dir = designDir(client);
  // the SAME kit CSS as the site (scripts/site-kit.mjs lookKitText: look files, label colours, script words / line)
  // (a live page-only site: the page CSS each new page gets, drawingLookText)
  // (+ the named pill variants, drawn on .fe-block[data-pill]: squarespace/pill-variants.mjs, 15 Dec 2026)
  return { css: [drawingLookText(site, dir), drawingPillCss(site)].filter(Boolean), codeOf: (n) => codePartText(site, dir, n) };
}
// a drawing's web photos come from local files (owner 8 Dec 2026: local-photos.mjs); client = whose photos to use
async function withTab(fn, cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', client = null) {
  const { chromium } = await import('playwright-core'); const { localPhotos } = await import('./local-photos.mjs');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  const tab = await browser.contexts()[0].newPage();
  await localPhotos(tab, { dirs: client ? [designDir(client)] : [] });
  try { return await fn(tab); } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
}

/** start: the starter page from a list (or blank). */
export function start(client, page, { from = null, title = null, list = null, metas = [] } = {}) {
  const site = readSite(client);
  // list = a list in memory (the live read-back, squarespace/live-back.mjs); metas = <meta> tags for the head
  const x = list ? expandPage(list, site, { pageOf: pageReader(client) }) : from ? expandPage(readPage(client, from), site, { pageOf: pageReader(client) }) : blankPage(site, page, title ?? page);
  x.page = page; if (title) x.title = title;
  if (list) for (const s of x.sections) for (const b of s.blocks ?? []) b.fromLive = true;
  let html = starterHtml(x, site, { shell: shellOf(client), look: lookOf(client, site), footer: checkFooter(site).x });
  if (metas.length) html = html.replace(/<head([^>]*)>/i, (m) => `${m}\n${metas.join('\n')}`);
  const file = gridFile(client, page);
  if (fs.existsSync(file)) fs.copyFileSync(file, `${file}.before-start-${Date.now()}.bak`);
  fs.writeFileSync(file, html);
  return file;
}

/** A probe section (pure): one text block per site style, so the shell shows each style's real font and size. */
export const styleProbe = (styles = ['h1', 'h2', 'h3', 'h4', 'p1', 'p2', 'p3', 'mono']) => ({ theme: 'white', rows: { d: styles.length * 3 + 2, m: styles.length * 3 + 2 },
  blocks: styles.map((s, i) => ({ key: `probe-${s}`, type: 'text', style: s, words: 'Probe words', d: [3, 14, 2 + i * 3, 4 + i * 3], m: [2, 10, 2 + i * 3, 4 + i * 3] })) });

/** A copy of the approved design a grid page was measured from: design/measured/<page>-<sha>.html (Wellness Root & Rise,
 *  11 Dec 2026: the design changed after the measure and the measured version was gone). */
export function keepMeasured(dir, page, designText) {
  const sha = designFingerprint(designText);
  const f = path.join(dir, 'measured', `${page}-${sha}.html`); fs.mkdirSync(path.dirname(f), { recursive: true });
  if (!fs.existsSync(f)) fs.writeFileSync(f, designText);
  return f;
}
/** RE-MEASURE (pure part): does a FITTED grid page still pair with the approved design as it is now? d / g = measureFile
 *  of the design and of the grid page ({ 1440, 390 }). Same number of sections; in each section every design text and
 *  button has its pair and the pictures are as many. -> faults (none = the grid page may carry the new proof). */
export function remeasureFaults(d, g, pairSection) {
  const out = [];
  for (const w of [1440, 390]) {
    const ds = d?.[w]?.sections ?? []; const gs = g?.[w]?.sections ?? [];
    if (ds.length !== gs.length) { out.push(`${w}px: the design has ${ds.length} section(s), the grid page ${gs.length}`); continue; }
    ds.forEach((s, i) => {
      const words = (x) => x.kind === 'text' || x.kind === 'button';
      const lost = pairSection(s.els, gs[i].els).filter(([a, b]) => words(a) && !b && !a.inForm).map(([a]) => `${a.kind} "${String(a.text).slice(0, 40)}"`);
      if (lost.length) out.push(`${w}px s${i + 1}: ${lost.length} design text(s) / button(s) with no pair in the grid drawing: ${lost.slice(0, 3).join(', ')}`);
      // (an icon of the design may be drawn as a picture: the list's icon pictures, Root & Rise s5)
      const pics = (x) => x.els.filter((e) => e.kind === 'image').length; const icons = s.els.filter((e) => e.kind === 'icon' && !e.edge && Math.max(e.w, e.h) <= 160).length;
      if (pics(gs[i]) < pics(s) || pics(gs[i]) > pics(s) + icons) out.push(`${w}px s${i + 1}: the design has ${pics(s)} picture(s)${icons ? ` + ${icons} icon(s)` : ''}, the grid drawing ${pics(gs[i])}`);
    });
  }
  return out;
}
/** RE-MEASURE (owner request through the Wellness chat, 11 Dec 2026: the approved design was changed after the grid page
 *  was measured, same look, and "done" refused NOT MEASURED; a new start would throw away the fitted rounds): measure the
 *  design as it is now and the FITTED grid page; when they still pair section by section, the grid page gets the new
 *  proof (the old one stays in a grid-origin-was line) and NOTHING else changes. The look rounds keep comparing the
 *  grid page with this design, so nothing is waived. Refused when they do not pair (then: a new start). */
export async function remeasure(client, page, { tab = null, log = console.log } = {}) {
  assertNotOwnerManaged(client, page);
  const { originalDesignFile } = await import('./design-vs-built.mjs');
  const { measureFile, pairSection } = await import('./design-grid-match.mjs');
  const { measuredMeta, measuredMetaTag } = await import('../squarespace/list-origin.mjs');
  const dir = designDir(client); const design = originalDesignFile(dir, page); const gf = gridFile(client, page);
  if (!design) throw new Error(`no approved design for ${page}`);
  if (!fs.existsSync(gf)) throw new Error(`no grid page ${path.relative(ROOT, gf)} (start --from-design first)`);
  const grid = fs.readFileSync(gf, 'utf8'); const was = measuredMeta(grid);
  if (!was) throw new Error('the grid page was never measured (no grid-origin proof): start --from-design');
  const text = fs.readFileSync(design, 'utf8'); const rel = path.relative(path.join(dir, '..'), design);
  const tag = measuredMetaTag(rel, text);
  if (grid.includes(tag)) { log('the grid page already carries the proof of the design as it is now: nothing to do'); return { changed: false, faults: [] }; }
  const W = { widths: [1440, 390] };
  // (the LOOK DRAWING of the grid page, as the last round drew it: a list section is only data in the grid page itself)
  const drawn = path.join(dir, `grid-look-${page}.html`);
  if (!fs.existsSync(drawn) || fs.statSync(drawn).mtimeMs < fs.statSync(gf).mtimeMs) throw new Error(`the grid page changed after its last look round: run a look round first (grid-design.mjs look ${client} ${page} --round <n>)`);
  const run = async (t) => ({ d: await measureFile(t, design, W), g: await measureFile(t, drawn, W) });
  const m = tab ? await run(tab) : await withTab(run, undefined, client);
  const faults = remeasureFaults(m.d, m.g, pairSection);
  if (faults.length) { for (const f of faults) log(`  ${f}`); throw new Error(`the fitted grid page no longer pairs with the approved design (${faults.length} item(s)): a new start --from-design is needed`); }
  keepMeasured(dir, page, text);
  fs.copyFileSync(gf, `${gf}.before-remeasure-${Date.now()}.bak`);
  const note = `<meta name="grid-origin-was" content="${was.text} (re-measured ${new Date().toISOString()})">`;
  fs.writeFileSync(gf, grid.replace(/<meta name="grid-origin" content="[^"]*">/, `${tag}\n${note}`));
  const rounds = path.join(roundsDir(client), `${page}-rounds.md`);
  if (fs.existsSync(rounds)) fs.appendFileSync(rounds, `\n## RE-MEASURED (${new Date().toISOString()}): the approved design changed (sha ${was.sha} -> ${tag.match(/sha ([0-9a-f]{16})/)[1]}); the fitted grid page still pairs with it at 1440 + 390 (sections, texts, buttons, pictures); the grid page kept, only its proof renewed\n`);
  log(`re-measured: ${path.relative(ROOT, gf)} carries the proof of ${rel} as it is now (the fitted page unchanged)`);
  return { changed: true, faults: [] };
}

/** start --from-design (owner 8 Dec 2026, item 14): the grid page MEASURED from the approved design, not drawn by eye.
 * The approved design (design/free-design-<page>.html) and a probe of the site's styles in the real shell are rendered
 * at 1440 and 390; every element (texts with their style by font and size, buttons, pictures, shapes, lines) is
 * snapped to the real grid (design-grid-match.mjs). Icons are named in the notes (a small code block by hand). */
const readJsonSafe = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const normFile = (u) => String(u ?? '').replace(/^\.\//, '').split('?')[0];
/** What a fresh start keeps from the page's earlier work (pure). sections = the start's sections (code blocks get their
 *  earlier vars, in place), images = { key: file } of the start, site = site.json, old = the page's earlier list.
 *  -> { images: { key: { file, focal? } }, notes } */
export function keepFromEarlier(sections, images, site, old, page) {
  const notes = []; const out = {};
  const crops = Object.entries(site?.images ?? {}).filter(([, im]) => im?.uncropped && String(im.file).includes(`-${page}-crop`));
  for (const [k, url] of Object.entries(images ?? {})) {
    const hit = crops.find(([, im]) => normFile(im.uncropped) === normFile(url));
    if (hit) { out[k] = { file: hit[1].file, ...(hit[1].focal ? { focal: hit[1].focal } : {}) }; notes.push(`${k}: the sharper crop ${hit[1].file} (of ${normFile(url)})`); } else out[k] = { file: url };
  }
  const varsOf = new Map();
  for (const sec of old?.sections ?? []) for (const b of sec.blocks ?? []) if (b.type === 'code' && b.part && b.vars) {
    const v = JSON.stringify(b.vars); varsOf.set(b.part, varsOf.has(b.part) && varsOf.get(b.part) !== v ? null : v);
  }
  for (const sec of sections ?? []) for (const b of sec.blocks ?? []) {
    if (b.type !== 'code' || !b.part || b.vars) continue; const v = varsOf.get(b.part);
    if (v) { b.vars = JSON.parse(v); notes.push(`code part ${b.part}: its vars ${v} of the earlier list`); }
  }
  return { images: out, notes };
}
export async function startFromDesign(client, page, { title = null, log = console.log, tab = null, out = null } = {}) {
  assertNotOwnerManaged(client, page); // (owner-managed pages: never saved, re-measured or changed by the tool)
  const { originalDesignFile } = await import('./design-vs-built.mjs');
  const { measureFile, gridGeometry, designSections, buttonMapOf } = await import('./design-grid-match.mjs');
  const dir = designDir(client); const design = originalDesignFile(dir, page);
  if (!design) throw new Error(`no approved design for ${page} (design/free-design-<page>.html; a grid redraw is never the original)`);
  const site = readSite(client); const shell = shellOf(client); const lk = lookOf(client, site); const footer = checkFooter(site).x;
  const probeFile = path.join(out ? path.dirname(out) : dir, `grid-probe-${page}.html`); // a trial (out) writes nothing in the client folder
  // an EMPTY section first (its rows stay at the grid's own row height: the geometry), then one block per style
  fs.writeFileSync(probeFile, starterHtml({ page, title: 'probe', sections: [{ theme: 'white', rows: { d: 30, m: 30 }, blocks: [] }, styleProbe()] }, site, { shell, look: lk, footer }));
  const probe = () => {
    const styles = {};
    for (const fe of document.querySelectorAll('.fe > .b.t')) {
      const s = [...fe.classList].find((c) => /^(h[1-4]|p[1-3]|mono)$/.test(c)); const el = fe.querySelector('.sqs-html-content *'); if (!s || !el) continue;
      const c = getComputedStyle(el.querySelector('code') ?? el); const sz = parseFloat(c.fontSize) || 16;
      styles[s] = { family: c.fontFamily, size: Math.round(sz * 10) / 10, weight: +c.fontWeight || 400, italic: c.fontStyle === 'italic', caps: c.textTransform === 'uppercase', lineHeight: (c.lineHeight === 'normal' ? 1.2 : parseFloat(c.lineHeight) / sz), letterSpacing: c.letterSpacing === 'normal' ? 0 : (parseFloat(c.letterSpacing) || 0) / sz };
      // a text block's own inner room (its words start this far inside the block): the measure adds it back
      const B = fe.getBoundingClientRect(); const C = fe.querySelector('.sqs-html-content').getBoundingClientRect();
      styles._inset = { left: Math.round(C.left - B.left), right: Math.round(B.right - C.right) };
    }
    return { styles };
  };
  let m;
  try {
    const run = async (t) => {
      const geo = await measureFile(t, probeFile, { fn: gridGeometry });
      const st = await measureFile(t, probeFile, { fn: probe });
      const meas = await measureFile(t, design);
      // THE PAGE'S OWN LIST LOOK (15 Dec 2026, squarespace/page-bullets.mjs): measured from this approved design and
      // stored, so the grid page, every drawing and the build's page CSS show the design's marks, lines and spacing
      if (!out) await (await import('../squarespace/page-bullets.mjs')).measureBullets(client, page, { tab: t, log });
      return { geo, st, meas };
    };
    m = tab ? await run(tab) : await withTab(run, undefined, client);
  } finally { fs.rmSync(probeFile, { force: true }); }
  log(`grid: desktop rows ${m.geo[1440].rowH.toFixed(1)}px + ${m.geo[1440].rowGap}px, first row ${m.geo[1440].top}px down; phone rows ${m.geo[390].rowH.toFixed(1)}px + ${m.geo[390].rowGap}px`);
  const r = designSections(m.meas[1440], m.meas[390], { d: { ...m.geo[1440], inset: m.st[1440].styles._inset }, m: { ...m.geo[390], inset: m.st[390].styles._inset } }, { d: m.st[1440].styles, m: m.st[390].styles }, site, { buttons: buttonMapOf(kitButtons(client)), decisions: readDecisions(path.join(ROOT, 'data', 'clients', client)).map((d) => d.text), videos: site?.videos?.[page] ?? [], kitEm: !!(await import('./site-kit.mjs')).kitScriptPart(dir) });
  // A BLOCK KIND ONLY AFTER A LOGGED KNOWLEDGE SEARCH (owner, Phase 3 item 13, 10 Dec 2026): the starter looks up every
  // kind beyond the plain ones it picks (Scheduling, accordion, form ...) and logs that search for this client
  if (!out) {
    const { logSearch, PLAIN_KINDS, KIND_WORDS } = await import('./knowledge.mjs');
    for (const k of new Set(r.sections.flatMap((s) => s.blocks.map((b) => b.type)).filter((t) => t && !PLAIN_KINDS.includes(t)))) {
      const e = logSearch(client, KIND_WORDS[k] ?? k, `kind: ${k}`, { by: `grid-design start ${page}` });
      log(`  knowledge: "${e.words}" for ${e.for} (${e.mapRows.length} map row(s), ${e.lines} line(s); logged)`);
    }
  }
  const s2 = JSON.parse(JSON.stringify(site));
  // A FRESH START KEEPS WHAT THE PAGE ALREADY HAD (9 Dec 2026, Stacy Services: a new start pointed the photos back at the
  // soft originals and dropped the seal's per-page size): a photo whose file has this page's crop
  // (list-photo-sharpness.mjs --write) takes the crop and its focal point; a code part keeps its vars of the earlier list
  const kept = keepFromEarlier(r.sections, r.images, site, readJsonSafe(path.join(layoutDir(client), `${page}.json`)), page);
  for (const n of kept.notes) log(`  kept: ${n}`);
  for (const [k, im] of Object.entries(kept.images)) s2.images = { ...(s2.images ?? {}), [k]: im };
  // (a section background picture's focal point from the design's CSS place: kept unless the page had its own)
  for (const s of r.sections) { const b = s.background; if (b?.img && b.focal && s2.images?.[b.img] && !s2.images[b.img].focal) s2.images[b.img] = { ...s2.images[b.img], focal: b.focal }; }
  const t = title ?? page;
  // out = another file (a trial into a scratch folder: the real grid page and the owner list stay untouched)
  const file = out ?? gridFile(client, page);
  if (!out && fs.existsSync(file)) fs.copyFileSync(file, `${file}.before-start-${Date.now()}.bak`);
  // THE PROOF (item 14 required): "measured from approved <file> sha <fingerprint>"; the converter and the builder need it
  const { measuredMetaTag } = await import('../squarespace/list-origin.mjs');
  const proof = measuredMetaTag(path.relative(path.join(dir, '..'), design), fs.readFileSync(design, 'utf8'));
  // (+ the page's own list look in the kit style: page-bullets.mjs; every site since 19 Dec 2026)
  const { withBulletsPart } = await import('../squarespace/page-bullets.mjs'); const { drawingBulletsPart } = await import('./site-kit.mjs');
  const bul = drawingBulletsPart(site, dir, page);
  const write = () => fs.writeFileSync(file, withBulletsPart(starterHtml({ page, title: t, sections: r.sections }, s2, { shell, look: lk, footer }), bul, page).replace(/<head>/i, `<head>
${proof}`));
  write(); if (!out) keepMeasured(dir, page, fs.readFileSync(design, 'utf8')); // (the measured version kept: design/measured/)
  // THE FIT PASS: draw, measure against the design, move blocks that are more than 8px off by whole rows (at most 3 times)
  const { refineRows, widenButtons } = await import('./design-grid-match.mjs');
  // (1024 and 360 too: a button never wraps at any width the look check sees; owner 8 Dec 2026)
  const W = { widths: [1440, 1024, 390, 360] };
  // (GRID_FIT_PASSES: how many passes, default 3; 0 = the measured place only, a trial to see what the passes changed)
  const passes = Number.isFinite(+process.env.GRID_FIT_PASSES) && process.env.GRID_FIT_PASSES !== '' && process.env.GRID_FIT_PASSES != null ? +process.env.GRID_FIT_PASSES : 3;
  for (let pass = 1; pass <= passes; pass++) {
    const drawn = tab ? await measureFile(tab, file, W) : await withTab((x) => measureFile(x, file, W), undefined, client);
    let moves = refineRows(r.sections, m.meas[1440], drawn[1440], m.geo[1440], 'd') + refineRows(r.sections, m.meas[390], drawn[390], m.geo[390], 'm');
    for (const [w, which, g] of [[1024, 'd', m.geo[1440]], [360, 'm', m.geo[390]]]) r.sections.forEach((sec, si) => { moves += widenButtons(sec, m.meas[which === 'd' ? 1440 : 390].sections[si], drawn[w]?.sections[si], which, g.lines?.length ?? 12); });
    if (!moves) break;
    log(`fit pass ${pass}: ${moves} block(s) moved by whole rows`); write();
  }
  for (const n of r.notes) log(`  NOTE ${n}`);
  // THE OWNER LIST (item 14 b): every element's native setting, and what has NO native way (his choice, never simplified)
  const listFile = out ? `${out.replace(/\.html?$/i, '')}.no-native.md` : path.join(dir, `no-native-${page}.md`);
  const nn = r.notes.filter((n) => /^NO NATIVE WAY/.test(n));
  fs.writeFileSync(listFile, [
    `# ${page}: the approved design on native settings (scripts/grid-design.mjs start --from-design, ${new Date().toISOString().slice(0, 10)})`, '',
    `Measured from ${path.relative(ROOT, design)} at 1440 + 390.`, '',
    `## NO NATIVE WAY (${nn.length}): the owner chooses (an allowed CSS kind, a small code block, Scale text, or the nearest native setting)`,
    ...(nn.length ? nn.map((n) => `- ${n.replace(/^NO NATIVE WAY /, '')}`) : ['- none']), '',
    `## Native settings (${r.mapped.length})`, ...r.mapped.map((n) => `- ${n}`), ''].join('\n'));
  log(`owner list: ${path.relative(ROOT, listFile)} (${nn.length} with no native way)`);
  log(`measured from ${path.relative(ROOT, design)}: ${r.sections.length} section(s), ${r.sections.reduce((a, s) => a + s.blocks.length, 0)} block(s) snapped to the grid`);
  return { file, listFile, notes: r.notes, mapped: r.mapped, sections: r.sections, geo: { d: m.geo[1440], m: m.geo[390] }, styles: m.st[1440].styles };
}

/** look: one round. */
// ONE LOOK ROUND AT A TIME (owner 8 Dec 2026: 4 rounds at once shared one browser and 2 never ended in 15 min): a
// round waits for the one that runs (data/builder/look.lock: its process and page); a lock of a process that is gone, or
// older than LOOK_LOCK_STALE, is taken over.
export const LOOK_LOCK = path.join(ROOT, 'data', 'builder', 'look.lock'); export const LOOK_LOCK_STALE = 30 * 60 * 1000;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export async function oneLookAtATime(what, fn, { lock = LOOK_LOCK, log = console.log, wait = 2000, stale = LOOK_LOCK_STALE } = {}) {
  fs.mkdirSync(path.dirname(lock), { recursive: true }); let told = false;
  for (;;) {
    try { fs.writeFileSync(lock, JSON.stringify({ pid: process.pid, what, at: new Date().toISOString() }), { flag: 'wx' }); break; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    let held = null; try { held = JSON.parse(fs.readFileSync(lock, 'utf8')); } catch { /* being written */ }
    if (held && (!alive(held.pid) || Date.now() - Date.parse(held.at) > stale)) { log(`  (the look lock of ${held.what}, process ${held.pid}, is stale: taken over)`); fs.rmSync(lock, { force: true }); continue; }
    if (!told && held) { log(`  waiting: the look round of ${held.what} runs (process ${held.pid}); one look round at a time`); told = true; }
    await new Promise((r) => setTimeout(r, wait));
  }
  try { return await fn(); } finally { try { if (JSON.parse(fs.readFileSync(lock, 'utf8')).pid === process.pid) fs.rmSync(lock, { force: true }); } catch { /* gone */ } }
}

export async function look(client, page, o = {}) {
  assertNotOwnerManaged(client, page); // (owner-managed pages: never saved, re-measured or changed by the tool)
  return oneLookAtATime(`${client}/${page}`, () => lookRound(client, page, o), { log: o.log ?? console.log });
}
// (record: false = a TRIAL check for scripts/auto-fix.mjs: the same convert + draw + compare, nothing written to the
// rounds note and nothing printed; 20 Dec 2026, the owner's AI-saving plan)
async function lookRound(client, page, { round, note = '', log = console.log, record = true } = {}) {
  const { readDesign, toList, codeFromSource } = await import('./html-to-layout.mjs');
  const file = gridFile(client, page);
  // THE PAGE'S OWN LIST LOOK (15 Dec 2026, squarespace/page-bullets.mjs): a live page-only page started before it existed
  // gets it measured from its approved design once; the grid page's kit style takes the current part (backup first)
  {
    const PB = await import('../squarespace/page-bullets.mjs'); const { drawingBulletsPart } = await import('./site-kit.mjs'); const { pageOnlyOf } = await import('../squarespace/live-page-only.mjs');
    const st0 = readSite(client);
    if (!fs.existsSync(PB.bulletsFile(client, page, ROOT))) /* every site since 19 Dec 2026 */ await withTab((t) => PB.measureBullets(client, page, { tab: t, log }), undefined, client).catch((e) => log(`  list look NOT measured: ${e.message}`));
    const h0 = fs.readFileSync(file, 'utf8'); const h1 = PB.withBulletsPart(h0, drawingBulletsPart(st0, designDir(client), page), page);
    if (h1 !== h0) { fs.copyFileSync(file, `${file}.before-list-look-${Date.now()}.bak`); fs.writeFileSync(file, h1); log('  the grid page\'s kit style takes this page\'s list look (squarespace/page-bullets.mjs)'); }
  }
  // NAMED PILL VARIANTS (15 Dec 2026, squarespace/pill-variants.mjs): a grid page started before them gets the current
  // variant CSS in its kit style (backup first), so a block marked data-pill is drawn as the build writes it
  {
    const { withPillsPart } = await import('../squarespace/pill-variants.mjs');
    const h0 = fs.readFileSync(file, 'utf8'); const h1 = withPillsPart(h0, drawingPillCss(readSite(client)));
    if (h1 !== h0) { fs.copyFileSync(file, `${file}.before-pill-variants-${Date.now()}.bak`); fs.writeFileSync(file, h1); log('  the grid page\'s kit style takes the pill variants (squarespace/pill-variants.mjs)'); }
  }
  // THE FORMS DRAWN AGAIN from the live samples (19 Dec 2026: a form whose fields were set after the start kept its old
  // fields in the drawing; backup first)
  {
    const h0 = fs.readFileSync(file, 'utf8'); let h1 = h0; try { h1 = redrawForms(h0, readSite(client), shellOf(client).samples); } catch { /* no shell yet */ }
    if (h1 !== h0) { fs.copyFileSync(file, `${file}.before-form-redraw-${Date.now()}.bak`); fs.writeFileSync(file, h1); log('  the form drawn again from its live sample (its fields now)'); }
  }
  const html = fs.readFileSync(file, 'utf8');
  const site = readSite(client);
  const read = await withTab(async (tab) => {
    await tab.setViewportSize({ width: 1440, height: 900 });
    await tab.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 120000 });
    await tab.evaluate(() => document.fonts.ready);
    return tab.evaluate(readDesign);
  }, undefined, client);
  const title = titleOf(html, page);
  codeFromSource(read, html); // the code parts as written in the file, never after their script ran (19 Dec 2026)
  const r = toList(read, site, { page, title });
  const dir = roundsDir(client); fs.mkdirSync(dir, { recursive: true });
  const faults = [...r.faults.map((f) => `CONVERSION ${f}`)];
  let pictures = []; const limits = []; // NATIVE LIMIT lines: logged, never counted as faults
  const ran = { converted: !r.faults.length, drawn: false, compared: false, why: r.faults.length ? 'the grid page did not convert' : '' };
  if (!r.faults.length) {
    // the list and a site list with the page's new pictures / code parts, beside the real ones (nothing real changes)
    const s2 = JSON.parse(JSON.stringify(site));
    s2.images ??= {}; // a new site's site.json has no pictures yet (12 Dec 2026: the first look round crashed)
    for (const [n, src] of Object.entries(r.images)) s2.images[n] = { file: String(src).replace(/^\.\//, '') };
    for (const [n, code] of Object.entries(r.codes)) {
      if (s2.look?.code?.[n] && fs.readFileSync(path.join(designDir(client), s2.look.code[n]), 'utf8').trim() === code.trim()) continue;
      const to = `grid-rounds/code-${n}.html`; fs.writeFileSync(path.join(designDir(client), to), `${code}\n`);
      s2.look = { ...(s2.look ?? {}), code: { ...(s2.look?.code ?? {}), [n]: to } };
    }
    const pageFile = path.join(dir, `${page}.list.json`); const siteFile = path.join(dir, 'site.json');
    fs.writeFileSync(pageFile, JSON.stringify(r.list, null, 1)); fs.writeFileSync(siteFile, JSON.stringify(s2, null, 1));
    // (19 Dec 2026, parallel page sessions: grid-rounds/site.json is shared and the next page's round overwrote it before
    // list-photo-sharpness.mjs read it = "no soft photos"; each page also keeps its own site view)
    fs.writeFileSync(path.join(dir, `${page}.site.json`), JSON.stringify(s2, null, 1));
    const out = path.join(designDir(client), `grid-look-${page}.html`);
    try {
      const m = await makeDesign(client, page, { pageFile, siteFile, out, card: false, log: () => {} });
      faults.push(...m.faults); ran.drawn = true;
      // THE DESIGN-VS-GRID CHECK (owner 8 Dec 2026, item 14): the drawing against the APPROVED design at 1440 and 390;
      // a missing element, another font, a changed shape or colour, a gap off by more than 8px, a text size off by more
      // than 2px = a fault (design-grid-match.mjs compareMeasures)
      const { originalDesignFile } = await import('./design-vs-built.mjs');
      const approved = originalDesignFile(designDir(client), page);
      if (approved) {
        const { compareFiles, buttonMapOf, decidedColours } = await import('./design-grid-match.mjs');
        // (a colour her decisions or the owner's "site's 5" rule produce is a DECIDED COLOUR note, not a fault)
        const decided = decidedColours(site, readDecisions(path.join(ROOT, 'data', 'clients', client)).map((x) => x.text));
        faults.push(...(await withTab((tab) => compareFiles(tab, approved, out, { limits, buttons: buttonMapOf(kitButtons(client)), decided, version: judgeVersion(client) }), undefined, client)).map((x) => `DESIGN ${x}`));
        ran.compared = true;
      } else { ran.why = 'no approved design/free-design-<page>.html to compare with'; log('  (no approved design/free-design-<page>.html: the design-vs-grid check did not run)'); }
      for (const p of m.pictures) { const to = path.join(dir, `${page}-r${round}-${p.view}.jpg`); fs.copyFileSync(path.join(designDir(client), p.file), to); fs.rmSync(path.join(designDir(client), p.file), { force: true }); pictures.push(to); }
    } catch (e) { faults.push(`LIST ${String(e.message).split('\n')[0]}`); ran.why = `the drawing stopped: ${String(e.message).split('\n')[0].slice(0, 160)}`; }
  }
  { const st = stoppedEarlyLine(ran); if (st) faults.push(st); }
  // THE OWNER'S LISTED EXCEPTIONS (site.json "exceptions", each with his board comment "OK ACCEPT <name>"; the Stacy chat,
  // 9 Dec 2026: the hero button accepted to wrap at 1024 only still blocked the test build): an accepted fault is a note
  // here too, as in the list check, the build's live check and the finish gate (never a stop, hidden styling or a refusal)
  {
    const { readExceptions, applyExceptions, acceptedLine } = await import('../squarespace/exceptions.mjs');
    const ex = applyExceptions(faults, readExceptions(client, { site }), { page });
    if (ex.accepted.length) { faults.splice(0, faults.length, ...ex.kept); limits.push(...ex.accepted.map((a) => acceptedLine(a))); }
  }
  const rf = roundsFile(client, page);
  if (!record) return { faults, pictures, list: r.list, limits };
  const prevLines = fs.existsSync(rf) ? roundFaultLines(parseRounds(fs.readFileSync(rf, 'utf8')).pop()) : []; // (for the print below)
  if (!fs.existsSync(rf)) fs.writeFileSync(rf, `# Look rounds: ${page} (scripts/grid-design.mjs; owner: at least ${MIN_ROUNDS} rounds, each with what was fixed)\n\n`);
  fs.appendFileSync(rf, `## Round ${round} (${new Date().toISOString().slice(0, 16)}): ${faults.length} fault(s), page ${pageHash(html)}, shell ${shellNow(client).hash}\n${honestNote(note.trim(), faults.length) || '(no note)'}\n${faults.map((f) => `- FAULT ${f}`).join('\n')}${faults.length ? '\n' : ''}${limits.map((f) => `- ${f}`).join('\n')}${limits.length ? '\n' : ''}\n`);
  if (limits.length) log(`  ${limits.length} native limit(s), not faults (in ${path.relative(ROOT, rf)})`);
  // ONLY NEW OR CHANGED FAULTS FOR THE AI (20 Dec 2026, the owner's AI-saving plan: the same fault lines were read about
  // 3.5 times): the faults new or changed since the last round in full, the unchanged ones as one count line, the site
  // footer's once per site (scripts/auto-fix.mjs lookPrint). The rounds note above keeps the FULL list. AUTO_FIX=0 = the
  // old print (every fault).
  if (process.env.AUTO_FIX === '0') for (const f of faults) log(`  FAULT ${f}`);
  else { const AF = await import('./auto-fix.mjs'); for (const l of AF.lookPrintFor(client, page, prevLines, faults, { version: judgeVersion(client), blocking: blockingFault })) log(l); }
  for (const p of pictures) log(`picture: ${path.relative(ROOT, p)}`);
  log(`round ${round}: ${r.list.sections.length} sections, ${r.list.sections.reduce((a, s) => a + (s.blocks?.length ?? s.list?.items?.length ?? 0), 0)} blocks, ${faults.length} fault(s) (${path.relative(ROOT, rf)})`);
  return { faults, pictures, list: r.list };
}

/** done: the list and the card pictures, only after the rounds. */
export function done(client, page, { title = null, log = console.log, test = false } = {}) {
  const file = gridFile(client, page);
  const rounds = parseRounds(fs.existsSync(roundsFile(client, page)) ? fs.readFileSync(roundsFile(client, page), 'utf8') : '');
  const hash = pageHash(fs.readFileSync(file, 'utf8'));
  const sh = shellNow(client);
  // THE OWNER'S "OK FAULTS <page>" (9 Dec 2026: "Stacy publishes everything now as it is; faults are fixed later")
  const asIs = !test ? faultsOk(client, page) : null;
  const why = (test ? testBuildRefusal(rounds, hash, { version: judgeVersion(client) }) : doneRefusal(rounds, hash, { asIs: !!asIs })) ?? staleShellRefusal(rounds[rounds.length - 1], sh.hash, sh.at);
  if (why) throw new Error(`NOT CONVERTED${test ? ' (TEST BUILD)' : ''}: ${why}`);
  const t = title ?? titleOf(fs.readFileSync(file, 'utf8'), page);
  const run = (args) => execFileSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  // TEST BUILD: the remaining faults by kind (each line says why) go in the test record; the list is marked TEST, so it
  // is built on a hidden page only and the real gate stays closed (parts-check gatePassed refuses a TEST list)
  let testArgs = [];
  if (test) {
    const last = rounds[rounds.length - 1]; const byKind = faultsByKind(roundFaultLines(last));
    const rec = path.join(layoutDir(client), 'build', `${page}-test-build.json`); fs.mkdirSync(path.dirname(rec), { recursive: true });
    fs.writeFileSync(rec, `${JSON.stringify({ page, at: new Date().toISOString(), rule: 'TEST BUILD (owner 8 Dec 2026): built on a HIDDEN page for a test at 0 basic faults; not publishable until every real fault is fixed or explained (grid-design.mjs done without --test)', round: last.n, page_hash: hash, faults: roundFaultLines(last).length, byKind: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, { count: v.count, why: v.lines }])), noNativeList: `design/no-native-${page}.md`, compare: 'after the build the built page is compared with the approved design (design-vs-built: the finish check)' }, null, 1)}\n`);
    log(`TEST BUILD record: ${path.relative(ROOT, rec)} (${roundFaultLines(last).length} fault(s) left: ${Object.entries(byKind).slice(0, 8).map(([k, v]) => `${v.count} ${k}`).join(', ')})`);
    testArgs = ['--test', path.relative(path.join(ROOT, 'data', 'clients', client), rec).split(path.sep).join('/')];
  }
  log(run(['scripts/html-to-layout.mjs', client, file, page, '--title', t, '--write', ...testArgs]).trim().split('\n').slice(-2).join('\n'));
  if (!test && asIs) {
    // converted AS IS: the drawing is made with its faults left; they are logged (with the round's) for later
    let out = ''; try { out = run(['scripts/design-from-layout.mjs', client, page]); } catch (e) { out = String(e.stdout ?? ''); if (!/^design: /m.test(out)) throw e; }
    const left = out.split('\n').filter((l) => /^\s*DESIGN FAULT /.test(l)).length; const last = rounds[rounds.length - 1];
    log(`AS IS (the owner's comment ${asIs.id ?? '?'} "${String(asIs.text ?? '').slice(0, 60)}"): converted with ${last?.faults ?? 0} round fault(s) and ${left} drawing fault(s) left; they are fixed later (change-only)`);
    return;
  }
  if (!test) { log(run(['scripts/design-from-layout.mjs', client, page]).trim().split('\n').slice(-3).join('\n')); return; }
  // a TEST build: the list's drawing is made even with faults left (they are the test's known faults: in the record)
  let out = ''; try { out = run(['scripts/design-from-layout.mjs', client, page]); } catch (e) { out = String(e.stdout ?? ''); if (!/^design: /m.test(out)) throw e; }
  const left = out.split('\n').filter((l) => /^\s*DESIGN FAULT /.test(l)).map((l) => l.trim());
  const rec = path.join(layoutDir(client), 'build', `${page}-test-build.json`); const j = JSON.parse(fs.readFileSync(rec, 'utf8'));
  j.drawingFaults = { count: left.length, byKind: Object.fromEntries(Object.entries(faultsByKind(left.map((l) => l.replace(/^DESIGN FAULT (\d+px): /, 'DESIGN $1 ')))).map(([k, v]) => [k, { count: v.count, why: v.lines }])) };
  fs.writeFileSync(rec, `${JSON.stringify(j, null, 1)}\n`);
  log(`${out.trim().split('\n').filter((l) => !/^\s*DESIGN FAULT /.test(l)).slice(-3).join('\n')}\nTEST BUILD: the list's drawing has ${left.length} fault(s) left (in the record); build it on a hidden page: SQSP_SITE_URL=<site> node squarespace/build-from-layout.mjs ${client} ${page}`);
}

/** side: her design | our desktop | our phone (the card pictures of the page). */
export async function side(client, page, her) {
  const dir = designDir(client);
  const rel = (p) => path.relative(dir, path.resolve(p)).split(path.sep).join('/');
  const tmp = path.join(dir, `side-by-side-her-${page}.html`); const out = path.join(dir, `side-by-side-her-${page}-desktop.jpg`); // the board serves design pictures named *-desktop.jpg / *-phone.jpg
  fs.writeFileSync(tmp, `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff;font:600 15px system-ui,sans-serif">
<div style="display:flex;gap:20px;align-items:flex-start;padding:10px">
<figure style="margin:0;width:760px"><figcaption style="padding:6px 0">Her design</figcaption><img src="${rel(her)}" style="width:100%;display:block;border:1px solid #ccc"></figure>
<figure style="margin:0;width:760px"><figcaption style="padding:6px 0">Our design, desktop 1440</figcaption><img src="free-${page}-desktop.jpg" style="width:100%;display:block;border:1px solid #ccc"></figure>
<figure style="margin:0;width:300px"><figcaption style="padding:6px 0">Phone 390</figcaption><img src="free-${page}-phone.jpg" style="width:100%;display:block;border:1px solid #ccc"></figure>
</div></body>`);
  await withTab(async (tab) => {
    await tab.setViewportSize({ width: 1880, height: 900 });
    await tab.goto(pathToFileURL(tmp).href, { waitUntil: 'load' });
    await tab.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 70 });
  });
  fs.rmSync(tmp, { force: true });
  return out;
}

/** LOOK-ROUND EDITS BY COMMAND (owner 9 Dec 2026, item 6; scripts/grid-edit.mjs): edit / rows / replay on the grid page,
 *  each edit logged in design/grid-rounds/<page>-edits.jsonl (replay = the log again after a fresh start). -> notes */
export const editLogFile = (client, page) => path.join(designDir(client), 'grid-rounds', `${page}-edits.jsonl`);
export async function gridEdit(client, page, kind, rest, { log = console.log } = {}) {
  assertNotOwnerManaged(client, page);
  const { editBlock, editRows, replayEdits } = await import('./grid-edit.mjs');
  const file = gridFile(client, page); if (!fs.existsSync(file)) throw new Error(`no grid page ${path.relative(ROOT, file)} (grid-design.mjs start first)`);
  const html = fs.readFileSync(file, 'utf8'); const lf = editLogFile(client, page);
  const write = (h, entry) => { fs.writeFileSync(file, h); fs.mkdirSync(path.dirname(lf), { recursive: true }); if (entry) fs.appendFileSync(lf, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`); };
  if (kind === 'replay') {
    const entries = fs.existsSync(lf) ? fs.readFileSync(lf, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    const r = replayEdits(html, entries); write(r.html, null);
    for (const x of r.done) log(`  done: ${x}`); for (const x of r.skipped) log(`  NOT DONE: ${x}`);
    return { done: r.done.length, skipped: r.skipped.length };
  }
  if (kind === 'rows') { const [section, dev, n] = rest; const r = editRows(html, section, dev, n); write(r.html, { cmd: 'rows', section: +section, dev, args: [+n] }); log(`section ${section} ${dev === 'm' ? 'phone' : 'desktop'} rows: ${r.before} -> ${r.after}`); return r; }
  const [ref, cmd, dev, ...args] = rest; const r = editBlock(html, ref, cmd, dev, args);
  write(r.html, { cmd, block: ref, ref: r.ref, dev, args }); log(`s${r.ref.section} b${r.ref.block} "${r.ref.words.slice(0, 40)}" ${cmd} ${dev === 'm' ? 'phone' : 'desktop'}: [${r.before.join(', ')}] -> [${r.after.join(', ')}]${r.note ? ` (${r.note})` : ''} (logged: ${path.relative(ROOT, lf)})`);
  return r;
}

/** "COLUMN X" (owner, Phase 4 item 16, 11 Dec 2026; Stacy s6: a seam's column guessed, 2 wrong rounds): the grid line of
 *  an x measured from the page's left (the approved design or the live page) at one width, from the site's own grid
 *  (foundation.json page width / margin), + the grid page's blocks on that line. No x = every line. -> lines of text */
export function columnInfo(client, page, x, width = 1440) {
  if (!Number.isFinite(width) || width < 320 || width > 3840) throw new Error(`--width ${width}: a screen width (320-3840)`);
  let fd = null; try { fd = JSON.parse(fs.readFileSync(path.join(designDir(client), '..', 'foundation.json'), 'utf8')); } catch { /* Squarespace's defaults */ }
  const sp = fd?.spacing ?? {}; const px = parseFloat(sp['Page Width (Max)']); const vw = /^([\d.]+)vw$/.exec(String(sp['Site Margin'] ?? '').trim());
  const geo = { ...(px > 0 ? { maxW: px } : {}), ...(vw ? { gutter: +vw[1] } : {}) };
  const file = gridFile(client, page); const grid = fs.existsSync(file) ? readGrid(fs.readFileSync(file, 'utf8')) : null;
  return [...columnPrint(x, width, geo, grid), ...(fd ? [] : ['  (no foundation.json: the default page width and margin of Squarespace)'])];
}
/** AN OWNER EXCEPTION ENTRY in site.json "exceptions" (squarespace/exceptions.mjs): checked like every entry (one page,
 *  a narrow match); never two of one name. With --comment it counts with his board comment "OK ACCEPT <name>". WITHOUT
 *  --comment (the default since 15 Dec 2026, owner: "If I approve the design its mean its okay ... stopping right away is
 *  not the solution") it is "by": "design": his design approval on the board is the OK, nobody waits. Use it only for a
 *  difference to the APPROVED design that native Squarespace cannot remove after real tries (closest look kept). */
export async function addException(client, page, e) {
  const { exceptionProblems, readExceptions } = await import('../squarespace/exceptions.mjs');
  const entry = e.commentId ? { name: e.name, page, match: e.match, why: e.why, commentId: e.commentId }
    : { name: e.name, page, match: e.match, why: e.why, by: 'design' };
  const bad = exceptionProblems([entry]); if (bad.length) throw new Error(bad.join('; ').replace(/exceptions\[0\]/g, 'the entry'));
  const sf = path.join(designDir(client), 'layout', 'site.json'); const raw = fs.readFileSync(sf, 'utf8'); const j = JSON.parse(raw);
  if ((j.exceptions ?? []).some((x) => x?.name === e.name)) throw new Error(`an exception "${e.name}" exists already`);
  j.exceptions = [...(j.exceptions ?? []), entry]; fs.writeFileSync(sf, `${JSON.stringify(j, null, 2)}${raw.endsWith('\n') ? '\n' : ''}`);
  const ok = readExceptions(client).find((x) => x.name === e.name);
  return `exception "${e.name}" added to site.json (page ${page}); ${ok?.approved ? (entry.by === 'design' ? 'APPROVED by his design approval (owner rule 15 Dec 2026): go on, list it in the progress file for the preview' : 'APPROVED by his comment') : `NOT counted yet: ${ok?.refusedWhy ?? 'his board comment "OK ACCEPT ' + e.name + '" is needed'}`}`;
}
/** ONE CODE PART WITH A SETTING (scripts/grid-edit.mjs partWithVar): design/look/code/<name>.html from an existing kit
 *  part, its literal value turned into {{var}}, and its site.json look.code entry; never over an existing part. A code
 *  block then names it with its value: <!-- ===== code block: <name> {"<var>":"2"} (start) ===== -->. -> a note */
export async function makeVarPart(client, name, { from, name: v, value }) {
  if (!from || !v || value == null) throw new Error('part <id> <new name> --from <part> --var <setting> --value <the value in the part>');
  if (!/^[a-z][\w-]*$/i.test(String(name))) throw new Error(`a part name of letters, digits, - or _ ("${name}")`);
  const { partWithVar } = await import('./grid-edit.mjs');
  const site = readSite(client); const dd = designDir(client);
  if (site.look?.code?.[name]) throw new Error(`code part "${name}" exists already (${site.look.code[name]})`);
  const src = site.look?.code?.[from]; if (!src) throw new Error(`code part "${from}" is not in site.json look.code`);
  const rel = path.posix.join(path.posix.dirname(src.split(path.sep).join('/')), `${name}.html`); const out = path.join(dd, rel);
  if (fs.existsSync(out)) throw new Error(`${path.relative(ROOT, out)} exists already`);
  const text = partWithVar(fs.readFileSync(path.join(dd, src), 'utf8'), value, v, { from, to: name });
  const sf = path.join(dd, 'layout', 'site.json'); const raw = fs.readFileSync(sf, 'utf8'); const j = JSON.parse(raw);
  j.look = { ...(j.look ?? {}), code: { ...(j.look?.code ?? {}), [name]: rel } };
  fs.writeFileSync(out, text); fs.writeFileSync(sf, `${JSON.stringify(j, null, 2)}${raw.endsWith('\n') ? '\n' : ''}`);
  return `code part "${name}" = ${rel} (from "${from}", its "${value}" is now {{${v}}}); site.json look.code.${name} added. A block: <!-- ===== code block: ${name} {"${v}":"${value}"} (start) ===== -->`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
  const pos = args.filter((a, i) => !a.startsWith('--') && !['--from', '--title', '--round', '--note', '--out', '--var', '--value', '--name', '--match', '--why', '--comment', '--width'].includes(args[i - 1]));
  const [cmd, client, page, extra] = pos;
  if (!cmd || !client || !page) { console.log('usage: node scripts/grid-design.mjs start|look|done|side|edit|rows|replay|column <id> <page> [...] (see the head of this file and scripts/grid-edit.mjs)'); process.exit(2); }
  // AN OWNER EXCEPTION ENTRY (the Stacy chat, 9 Dec 2026: a website chat edits only its grid page): except <id> <page>
  // --name "<name>" --match "<regex>" --why "<why>" [--comment <his comment id>]; without --comment his design approval
  // counts (owner rule 15 Dec 2026), with it his "OK ACCEPT <name>"
  if (cmd === 'except') { try { console.log(await addException(client, page, { name: opt('--name'), match: opt('--match'), why: opt('--why'), commentId: opt('--comment') })); process.exit(0); } catch (e) { console.log(`refused: ${e.message}`); process.exit(1); } }
  // ONE CODE PART WITH A SETTING (the Stacy chat, 9 Dec 2026): part <id> <new name> --from <part> --var <name> --value <v>
  if (cmd === 'part') { try { console.log(await makeVarPart(client, page, { from: opt('--from'), name: opt('--var'), value: opt('--value') })); process.exit(0); } catch (e) { console.log(`refused: ${e.message}`); process.exit(1); } }
  // LOOK-ROUND EDITS (owner 9 Dec 2026, item 6): the grid page only, no kit or drawing needed
  // "COLUMN X" (owner, Phase 4 item 16): column <id> <page> [<x px>] [--width 1440|390]: the grid line of a measured x
  if (cmd === 'column') { try { console.log(columnInfo(client, page, extra ?? null, Number(opt('--width') ?? 1440)).join("\n")); process.exit(0); } catch (e) { console.log(`refused: ${e.message}`); process.exit(1); } }
  if (['edit', 'rows', 'replay'].includes(cmd)) { try { await gridEdit(client, page, cmd, pos.slice(3)); process.exit(0); } catch (e) { console.log(`refused: ${e.message}`); process.exit(1); } }
  // A QUESTION FOR THE OWNER IS A REAL STOP (work order 6): nothing runs on this page while one is open; a part the grid
  // page cannot draw = a question (fix the tool for everyone, or a design change), and the step fails
  const { askOwner, assertNoOpenQuestion, AskStop } = await import('../squarespace/stop-tell.mjs');
  try { assertNoOpenQuestion(client, page); } catch (e) { console.log(e.message); process.exit(1); }
  // THE SITE KIT FIRST (owner 8 Dec 2026): no page is drawn or built on a site without its kit (scripts/site-kit.mjs)
  if (cmd !== 'side') { const { kitRefusal } = await import('./site-kit.mjs'); const why = kitRefusal(client, page); if (why) { console.log(why); process.exit(1); } }
  if (cmd === 'remeasure') { try { await remeasure(client, page); } catch (e) { console.log(`refused: ${e.message}`); process.exit(1); } }
  else if (cmd === 'start' && args.includes('--from-design')) {
    const r = await startFromDesign(client, page, { title: opt('--title'), out: opt('--out') ? path.resolve(opt('--out')) : null });
    console.log(`starter page MEASURED from the approved design: ${path.relative(ROOT, r.file)}`);
  } else if (cmd === 'start') {
    let made; try { made = start(client, page, { from: opt('--from'), title: opt('--title') }); } catch (e) {
      if (!/cannot draw/.test(e.message)) throw e;
      const q = askOwner(client, page, `${e.message.split(': STOP')[0]}. Fix grid-design for everyone (a tool change), or a design change?`);
      console.log(q.message); process.exit(1); void AskStop;
    }
    console.log(`starter page: ${path.relative(ROOT, made)}`);
  }
  else if (cmd === 'look') { if (!opt('--round')) { console.log('look needs --round <n> and --note "..."'); process.exit(2); } const r = await look(client, page, { round: +opt('--round'), note: opt('--note') ?? '' }); process.exitCode = r.faults.length ? 1 : 0; }
  else if (cmd === 'done') done(client, page, { title: opt('--title'), test: args.includes('--test') });
  else if (cmd === 'side') console.log(`picture: ${path.relative(ROOT, await side(client, page, extra))}`);
  else { console.log(`unknown command ${cmd}`); process.exit(2); }
}
