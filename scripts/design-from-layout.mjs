// THE DESIGN FROM THE BLOCK LIST (work order 3 W4 C, owner 3 Dec 2026): the page list (data/clients/<id>/design/
// layout/<page>.json) -> design/drawing-<page>.html (its OWN name: an approved design is never moved or overwritten, owner 8 Dec 2026; the
// checks find it with design-file.mjs pageDesignFile) + desktop and phone pictures on the
// card. The design is drawn INSIDE the site's own frame (scripts/layout-shell.mjs: its CSS files, header, footer, and
// Squarespace's own markup of every block kind), on Squarespace's own grid rules, with the look kit (the SAME CSS
// part files and code part files that go on the site). So the 8 text styles have their real sizes at every width, the
// buttons are the site-wide buttons, and what the owner approves is what gets built.
// It also checks that every text fits its rows at 1440, 1024, 390 and 360 (a text taller than its rows makes
// Squarespace grow the rows and moves everything under it), that nothing scrolls sideways and no button breaks.
// At 1440 and 390 (the two pictures the owner approves) a text that does not fit is a FAULT; at 1024 and 360 it is a
// WARNING (Squarespace's rows shrink faster than its text there; fitting those widths too would leave big gaps at
// 1440); the live check of the gate still measures the page at every width.
//   node scripts/design-from-layout.mjs <clientId> <page> [--shell] [--no-shots]
//     --shell      take the site's frame again first (after its styles changed)
//     --no-shots   no pictures, no card change (the fit check still runs)
// A list with a fault (scripts/layout-check.mjs) is refused. A fit fault = change the LIST (more rows, shorter words).
import fs from 'node:fs';
import { embedValue } from '../squarespace/embed-value.mjs';
import { assertNotOwnerManaged } from '../squarespace/hard-rules.mjs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { listOptionsHtml } from '../squarespace/list-section-data.mjs';
import { boardWorthy, logInstead } from '../squarespace/board-quiet.mjs';
import { accordionStyleVars } from '../squarespace/look-rules.mjs';
import { drawingLookText } from './site-kit.mjs';
import { maskCss } from './design-grid-match.mjs';
import { youtubeId, textHtml, codeHtml, codeVars, codePartText, cornersCss, designDir, alignOf, listHash, focalOf, gradientCss, cardOf, colourCss, kindOf, accordionBodyHtml, NO_FILL, strokeColourCss, cardGradient, labelColoursPart } from '../squarespace/layout-list.mjs';
import { itemHtml } from '../squarespace/list-section-data.mjs';
import { drawingPath, assertNotApproved } from '../squarespace/design-file.mjs';
import { checkPage, siteDesignFaults } from './layout-check.mjs';
import { shellDir, captureShell, sectionBgOffset } from './layout-shell.mjs';
import { measureCall } from '../squarespace/quick-measure.mjs';
import { isRoom } from '../squarespace/quick-compare.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VA = { top: 'flex-start', center: 'center', bottom: 'flex-end' };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const area = ([c1, c2, r1, r2]) => `${r1}/${c1}/${r2}/${c2}`;
/** A fill: a palette colour name (Squarespace's own colour variables) or a colour as written. */
export const fillCss = (f) => (/^[a-zA-Z][a-zA-Z]*$/.test(String(f)) ? `hsla(var(--${f}-hsl), 1)` : String(f));
/** A shape's fill drawn with its see-through (list fillAlpha, 15 Dec 2026): a palette name at that alpha, a #rrggbb as rgba (pure). */
export const seeThroughCss = (f, a) => (/^[a-zA-Z][a-zA-Z]*$/.test(String(f)) ? `hsla(var(--${f}-hsl), ${a})`
  : /^#[0-9a-f]{6}$/i.test(String(f)) ? `rgba(${[1, 3, 5].map((i) => parseInt(String(f).slice(i, i + 2), 16)).join(',')},${a})` : String(f));

/** The grid rules of one block, written the way Squarespace writes them (phone first, desktop from 768px). */
import { designCss, noOffsetCss, dividerSvg, photoGradientCss, shapeGradientCss, listVariantCss } from '../squarespace/design-options.mjs';
import { drawingPillCss, DEFAULT_PILL } from '../squarespace/pill-variants.mjs';

/** The colour of a section's theme background for the design (the divider shows the NEXT section's colour). */
const THEME_BG = { white: 'white', 'white-bold': 'white', light: 'lightAccent', 'light-bold': 'lightAccent', bright: 'accent', 'bright-inverse': 'accent', dark: 'darkAccent', 'dark-bold': 'darkAccent', black: 'black', 'black-bold': 'black' };
export const themeBgCss = (theme) => `hsla(var(--${THEME_BG[theme ?? 'white'] ?? 'white'}-hsl),1)`;

export function blockCss(id, b) {
  const off = (o) => (o ? `transform: translate(${o[0]}px, ${o[1]}px);` : '');
  const one = (place, va, vis, o) => `.fe-block-${id} { grid-area: ${area(place)}; z-index: ${b.z ?? 30};${vis === false ? ' display: none;' : ' display: block;'}${off(o)} }
.fe-block-${id} .sqs-block { justify-content: ${VA[va ?? 'top']}; }
.fe-block-${id} .sqs-block-alignment-wrapper { align-items: ${VA[va ?? 'top']}; }`;
  return `${one(b.m, alignOf(b, 'm'), b.mvis, b.offset?.m)}
@media (min-width: 768px) {
${one(b.d, alignOf(b, 'd'), b.dvis, b.offset?.d)}
}`;
}

/** The card's CSS of a text block (pure), as Squarespace writes it on the live page (padding in % of the block's width;
 *  the phone padding below 768px). */
export function cardCss(id, c) {
  const p = (n) => `${n}% ${n}% ${n}% ${n}%`;
  return `<style id="card-styles">#block-${id} { --tweak-text-block-background-color: ${colourCss(c.fill)}; background-color: var(--tweak-text-block-background-color); border-radius: var(--tweak-text-block-radius); }
  .fe-block-${id} { --tweak-text-block-radius: ${c.radius}px ${c.radius}px ${c.radius}px ${c.radius}px; }
  #block-${id} .sqs-html-content { --tweak-text-block-padding: ${p(c.pad.d)}; padding: var(--tweak-text-block-padding); }
  @media screen and (max-width: 767px) { #block-${id} .sqs-html-content { --tweak-text-block-padding: ${p(c.pad.m)}; } }
</style>`;
}

/** Squarespace's own picture part of a simple-list item (as a live list with pictures ON draws it; the practice
 *  site's sample, 11 Dec 2026), for a site whose sample was taken with pictures OFF. */
export const LIST_MEDIA_HTML = '<div class="list-item-media" style=" margin-bottom: 6%; width: 100%; "> <div class="list-item-media-inner" data-aspect-ratio="original" data-animation-role="image"> <img alt="%%ALT%%" data-src="%%SRC%%" data-image="%%SRC%%" data-image-focal-point="0.5,0.5" data-load="false" src="%%SRC%%" width="1000" height="1000" class="list-image" style="display:block;object-position: 50% 50%;" decoding="async" data-loader="sqs"></div> </div> ';
/**
 * A native LIST section (W5a) from the site's live sample list section of its layout (pure): the sample's markup with
 * this list's items; the look (columns, spacing, fonts) is the sample's, as the build copies the sample's data.
 * dimsOf(picture name) -> [w, h] of the picture file (the live list shows each picture at its own shape).
 */
export function listSectionHtml(sid, s, { samples, site, dimsOf = () => null }) {
  const L = samples.lists?.[s.list.layout];
  if (!L) throw new Error(`s${s.n}: the site has no live sample of a ${s.list.layout} list section yet (SQSP_SITE_URL=<site> node scripts/layout-shell.mjs <id> --seed-list ${s.list.layout})`);
  const items = s.list.items.map((it) => {
    let h = L.item;
    // a sample taken with pictures OFF has no picture part (Wellness Root & Rise, 11 Dec 2026: list.options
    // isMediaEnabled true, the 5 icons never drawn): Squarespace's own simple-list picture part goes in first
    if (it.img && !/class="list-item-media"/.test(h) && s.list.options?.isMediaEnabled !== false) h = h.replace(/<div class="list-item-content">/, `${LIST_MEDIA_HTML}<div class="list-item-content">`);
    if (it.img) {
      const f = focalOf(site, it.img); const d = dimsOf(it.img);
      h = h.split('%%SRC%%').join(esc(site.images[it.img].file)).replace('%%ALT%%', esc(it.alt ?? ''))
        .replace(/data-image-focal-point="[^"]*"/, `data-image-focal-point="${f.x},${f.y}"`)
        .replace(/object-position: [^;"]*/, `object-position: ${+(f.x * 100).toFixed(2)}% ${+(f.y * 100).toFixed(2)}%`)
        .replace(/ width="\d+" height="\d+"/, d ? ` width="${d[0]}" height="${d[1]}"` : '');
    } else h = h.replace(/<div class="list-item-media"[\s\S]*?<\/div>\s*<\/div>/, '');
    if (it.button) h = h.replace('%%HREF%%', esc(it.button.href)).replace('%%BTN%%', esc(it.button.text));
    else h = h.replace(/<div class="list-item-content__button-wrapper">[\s\S]*?<\/a>\s*<\/div>\s*<\/div>/, '');
    // the design is pictured whole without scrolling: a lazy picture would never load (3 Dec 2026, zz-w5a: blank items)
    return h.replace(/ loading="lazy"/g, '').replace('%%TITLE%%', esc(it.title ?? '')).replace('%%TEXT%%', itemHtml(it.text));
  });
  const theme = esc(s.theme ?? 'white');
  // the list's own style settings (list.options: title style, alignment...; owner review 6 Dec 2026), as the build sets them
  return listOptionsHtml(L.html.split('%%SID%%').join(sid).split('%%THEME%%').join(theme).replace('%%ITEMS%%', items.join('')), s.list.options, site.__styleSizes ?? {});
}

/** DESIGN ONLY (W5, 4 Dec 2026): the map's place, a grey map-like box with a pin (no words, no script). The live page
 *  shows Squarespace's Google map there (the site sample's style: greyscale, labels on, no controls). Pure. */
export const mapDesignHtml = () => '<div style="position:absolute;inset:0;border-radius:2px;background:linear-gradient(90deg,rgba(255,255,255,.55) 2px,transparent 2px) 0 0/72px 72px,linear-gradient(0deg,rgba(255,255,255,.55) 2px,transparent 2px) 0 0/72px 72px,#DDDCD8"><svg viewBox="0 0 24 24" width="36" height="36" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-100%)"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" fill="#5E5A52"/></svg></div>';

/** An image block's FIT in its sample markup (pure; 8 Dec 2026). The site's image sample is a FILL picture
 * (data-stretch="true", class content-fill, object-fit cover); the list's "fit": "fit" is Squarespace's Fit (stretch off:
 * the whole picture inside the block, object-fit contain), as the live footer logo shows. Anything else stays fill. */
export function imageFitHtml(h, fit) {
  if (fit !== 'fit') return h;
  return String(h).replace(/data-stretch="true"/g, 'data-stretch="false"').replace(/\bcontent-fill\b/g, 'content-fit')
    .replace(/object-fit:\s*cover/g, 'object-fit: contain').replace(/(--image-component-object-fit:\s*)cover/g, '$1contain')
    // 14 Dec 2026 (measured live: a 578x272 ornament in a 100x68 Fit block is an img of 100x47 at the block's TOP;
    // the drawing's img filled the block, 100x68, the picture centred = 11px gaps off and a "missing photo" in the
    // review): Squarespace's script gives a Fit picture its own shape at the block width, at the top
    .replace(/<img\b([^>]*?)\sstyle="([^"]*)"/g, (m, pre, st) => `<img${pre} style="${st.replace(/;?\s*$/, ';')}${FIT_IMG}"`)
    .replace(/<img\b(?![^>]*\sstyle=)/g, `<img style="${FIT_IMG}"`);
}
export const FIT_IMG = 'width:100%;height:auto;max-height:100%;';

/** One block's markup from the site's live sample of its kind (pure). */
export function blockHtml(id, b, { samples, site, codeOf }) {
  const tag = (h) => h.replace(/^<div class="fe-block /, `<div data-layout-at="${esc(b.at)}" class="fe-block `);
  if (b.type === 'shape') {
    // display:block (5 Dec 2026): Squarespace's own CSS hides .sqs-shape-block-container of a shape block until its
    // script runs; the design runs no script, so before this NO shape (fill or line) showed in any design picture.
    // 5 Dec 2026: inside Squarespace's own OUTER shape box, as the live page: the one look measure (quick-measure.mjs)
    // knows a shape by it; before, the design check saw no card at all (no phone-space, box-edge or card-gap on cards)
    return tag(`<div class="fe-block fe-block-${id}"><div class="sqs-block website-component-block sqs-block-website-component" data-definition-name="website.components.shape" id="block-${id}" style="height:100%"><div class="sqs-block-content" style="height:100%;width:100%"><div class="sqs-shape-block-outer-container" style="display:block;width:100%;height:100%">${shapeContainer(b, fillCss, strokeColourCss)}</div></div></div></div>`);
  }
  // the blocks proven by practice saves (native survey 9 Dec 2026), drawn as the live page shows them: a video = its
  // YouTube frame at 16:9 (the thumbnail), a search field = Squarespace's search box, scrolling text = its words on one
  // line in the block's text style
  if (['video', 'search', 'scrolling'].includes(b.type) && !samples.blocks[b.type]) {
    const def = { video: 'website.components.video', search: 'website.components.search', scrolling: 'website.components.scrolling' }[b.type];
    const inner = b.type === 'video' ? `<div style="width:100%;aspect-ratio:16/9;background:#000 url('https://i.ytimg.com/vi/${esc(youtubeId(b.url) ?? '')}/hqdefault.jpg') center/cover"></div>`
      : b.type === 'search' ? `<div class="sqs-search-ui-text-input" style="border:1px solid currentColor;padding:10px 14px">Search</div>`
        : (() => { const st = /^h[1-4]$/.test(b.style ?? 'h2') ? (b.style ?? 'h2') : 'p'; return `<div class="sqs-html-content" style="white-space:nowrap;overflow:hidden"><${st}>${(b.words ?? []).map((w) => esc(w)).join(' ')}</${st}></div>`; })();
    return tag(`<div class="fe-block fe-block-${id}"><div class="sqs-block website-component-block sqs-block-website-component" data-definition-name="${def}" id="block-${id}"><div class="sqs-block-content">${inner}</div></div></div>`);
  }
  // the native EMBED block (14 Dec 2026, owner: "videos on the website are never playable"): the SAME player iframe the
  // live block holds (embed-value.mjs), so the design already plays the video and the owner approves a real player
  if (b.type === 'embed') { const v = embedValue(b.url); return tag(`<div class="fe-block fe-block-${id}"><div class="sqs-block website-component-block sqs-block-website-component" data-definition-name="website.components.embed" id="block-${id}" style="height:100%"><div class="sqs-block-content" style="height:100%">${v ? `<div class="embed-block-wrapper" style="height:100%">${v.html}</div>` : '<div style="height:100%;border:2px dashed red">NO PLAYER: an embed block needs a TikTok / YouTube / Vimeo link</div>'}</div></div></div>`); }
  // the native SCHEDULING (Acuity) block (owner, Phase 1 item 2, 10 Dec 2026): a sketch of the booking calendar (the live
  // block shows the client's own Acuity calendar)
  if (b.type === 'scheduling' && !samples.blocks.scheduling) return tag(`<div class="fe-block fe-block-${id}"><div class="sqs-block website-component-block sqs-block-website-component" data-scheduling="1" id="block-${id}"><div class="sqs-block-content"><div style="height:100%;min-height:200px;border:1px solid currentColor;display:flex;align-items:center;justify-content:center;text-align:center;padding:12px;box-sizing:border-box;opacity:.8">Scheduling (Acuity): the client's booking calendar</div></div></div></div>`);
  const key = b.type === 'form' ? `form:${site.forms?.[b.form]?.id}` : b.type;
  const s = samples.blocks[key];
  if (!s && b.type === 'form') throw new Error(`${b.at}: the site has no clean live sample of form "${b.form}" yet (SQSP_SITE_URL=<site> node scripts/layout-shell.mjs <id> --seed-form ${b.form})`);
  if (!s) throw new Error(`${b.at}: the site has no live sample of a ${b.type} block yet (node scripts/layout-shell.mjs; put one on a page named in site.json shell.samples)`);
  let h = s.html.split('%%ID%%').join(id);
  if (b.type === 'text') {
    h = h.replace('%%HTML%%', textHtml(b));
    // a CARD (W5a): the text block's own visible background, corners and inner padding, written the way the live site
    // writes a text block with Background on (class sqs-background-enabled + the container-styles variables)
    const c = cardOf(b);
    if (c) h = h.replace(/(class="sqs-block [^"]*)"/, '$1 sqs-background-enabled"').replace('</div>\n</div></div></div>', `${cardCss(id, c)}</div>\n</div></div></div>`);
    // a NAMED PILL VARIANT (15 Dec 2026, squarespace/pill-variants.mjs): data-pill on the block, drawn by the drawing's
    // variant CSS (drawingPillCss in the look); before, the drawing from the LIST lost the name and drew an outline pill
    // as a card filled with its frame colour (Northwind collaboration look round 21: words 1:1 on their fill)
    if (b.pill && b.pill !== DEFAULT_PILL) h = h.replace(/^(<div class="fe-block [^"]*")/, `$1 data-pill="${esc(b.pill)}"`);
  }
  if (b.type === 'image') {
    const im = site.images[b.img];
    const f = focalOf(site, b.img); const fp = [f.x, f.y];
    // (a CIRCLE with Fit: Squarespace cuts the circle on the fitted picture, not on the block box; 11 Dec 2026)
    const fitCircle = b.fit === 'fit' && b.mask === 'circle';
    const r = Array.isArray(b.radius) ? b.radius[0] : b.radius ?? 0; const rc = Array.isArray(b.radius) ? b.radius : [r, r, r, r]; const mk = fitCircle ? null : b.mask ? maskCss(b.mask) : b.corners ? cornersCss(b.corners) : null; // the native Shape / the page's photo corners CSS (arch photos, owner 8 Dec 2026)
    // every copy (desktop / phone content modes) gets the list's picture, place, corners, alt and link
    // NO CORNER SLOT IN THE SITE'S IMAGE TEMPLATE (Stacy Services, 9 Dec 2026: every client's sample image block has no
    // corner styles, so the arch / leaf corners of the list never reached the drawing and the gate read "the design 0px"
    // against the built 220px): the corners go on the image container, the element the build's photo corners CSS rounds
    if (!h.includes('%%RADIUS%%') && (mk || rc.some((v) => v))) h = h.split('class="fluid-image-container').join('style="%%RADIUS%%overflow:hidden" class="fluid-image-container');
    h = h.split('%%SRC%%').join(esc(im.file)).split('%%DIMS%%').join('1000x1000').split('%%FOCAL%%').join(`${fp[0] * 100}% ${fp[1] * 100}%`)
      .split('%%RADIUS%%').join(mk ? `border-radius: ${mk};` : `border-top-left-radius: ${rc[0]}px;border-top-right-radius: ${rc[1]}px;border-bottom-left-radius: ${rc[3]}px;border-bottom-right-radius: ${rc[2]}px;`)
      .split('%%ALT%%').join(esc(b.alt ?? '')).split('%%IMGHREF%%').join(esc(b.href ?? '#'))
      .replace(/data-media-focal-point="[^"]*"/g, `data-media-focal-point="${fp.join(',')}"`);
    // its FIT (8 Dec 2026, the Wellness footer logo drawn as "Wellness Tc"): "fit" = the whole picture inside the box
    h = imageFitHtml(h, b.fit);
    if (fitCircle) h = h.replace(/<img\b/, '<img data-fit-circle="true"').replace(/(<img\b[^>]*?style=")/, '$1clip-path: circle(closest-side);');
    if (fitCircle && !/data-fit-circle="true"[^>]*clip-path/.test(h)) h = h.replace(/<img data-fit-circle="true"/, '<img data-fit-circle="true" style="clip-path: circle(closest-side)"');
    // its link (no visible change; the live page opens it on a click): kept in the design file for the review
    if (b.href) h = h.replace(/<img\b/, `<img data-image-link="${esc(b.href)}"`);
    // its overlay (5 Dec 2026): Squarespace's own image overlay, drawn as a black wash over the picture
    // the overlay COLOUR (work order 4 W4-B): Squarespace's image overlay in the plan's colour; the card GRADIENT (look
    // kit 17): the photo's top bright, the text area dark, in the overlay colour
    const oc = /^#[0-9a-fA-F]{6}$/.test(String(b.overlayColor)) ? [1, 3, 5].map((i) => parseInt(b.overlayColor.slice(i, i + 2), 16)).join(',') : '0,0,0';
    const wash = b.gradient === 'card' ? cardGradient(b.overlayColor) : b.overlay ? `rgba(${oc},${b.overlay / 100})` : null;
    if (wash) h = h.replace(/(<img\b[^>]*>)/g, `$1<div data-layout-overlay style="position:absolute;inset:0;pointer-events:none;background:${wash};border-radius:${rc.map((v) => `${v}px`).join(' ')}"></div>`);
  }
  if (b.type === 'button') {
    const st = b.style ?? 'primary';
    if (b.align) h = h.replace(/sqs-block-button-container--(left|center|right)/g, `sqs-block-button-container--${b.align}`);
    h = h.split('%%HREF%%').join(esc(b.href)).split('%%TEXT%%').join(esc(b.text)).split('%%BTNSTYLE%%').join(st).replace(/data-button-type="[a-z]+"/g, `data-button-type="${st}"`);
    // an extra look (owner 8 Dec 2026, order e): drawn as the build's section CSS paints it
    if (b.look) {
      const pal = site?.colours?.palette ?? {}; const c = (v) => (pal[v] ? String(pal[v]).toUpperCase() : String(v));
      const css = `${b.look.fill ? `background-color:${c(b.look.fill)} !important;border-color:${c(b.look.fill)} !important;` : ''}${!b.look.fill && b.look.border ? `border-color:${c(b.look.border)} !important;` : ''}${b.look.text ? `color:${c(b.look.text)} !important;` : ''}`;
      // (EVERY copy of the button: a sample with a phone copy (sqs-button-block-container-system_mobile) drew the phone
      // button in the plain style; 19 Dec 2026, Brightleaf Home s5 / s7 at 390: "fill design #0F3B2E, grid #C9A15A")
      h = h.replace(/(<a\b[^>]*class="[^"]*sqs-button-element[^"]*")/g, `$1 style="${css}"`);
    }
  }
  // a FORM's look = its submit button (19 Dec 2026, samleedesign Contact: the look page drew the plain gold submit while the
  // list and the build carry the design's filled Emerald one; drawn as the build's button look part paints it)
  if (b.type === 'form' && b.look) {
    const pal = site?.colours?.palette ?? {}; const c = (v) => (pal[v] ? String(pal[v]).toUpperCase() : String(v));
    const css = `${b.look.fill ? `background-color:${c(b.look.fill)} !important;border-color:${c(b.look.fill)} !important;` : ''}${!b.look.fill && b.look.border ? `border-color:${c(b.look.border)} !important;` : ''}${b.look.text ? `color:${c(b.look.text)} !important;` : ''}`;
    h = h.replace(/<button\b([^>]*)>/gi, (all, a) => (/\sstyle="/.test(a) ? `<button${a.replace(/\sstyle="/, ` style="${css}`)}>` : `<button${a} style="${css}">`));
  }
  if (b.type === 'code') h = h.replace('%%CODE%%', () => codeHtml(codeOf(b.part), codeVars(b, site)));
  if (b.type === 'map') h = h.replace('%%MAP%%', mapDesignHtml());
  if (b.type === 'accordion') {
    const rows = s.rows;
    if (!rows?.first) throw new Error(`${b.at}: the accordion sample has no rows (node scripts/layout-shell.mjs again)`);
    const items = b.items.map((it, i) => (i ? rows.next : rows.first).split('%%ID%%').join(id).split('%%N%%').join(String(i))
      .replace('%%TITLE%%', esc(it.title)).replace('%%BODY%%', accordionBodyHtml(it.body)));
    if (b.firstOpen && items[0]) items[0] = openAccordionRow(items[0]); // owner item 18: the first answer shows, as live
    // (the title font = the list's titleStyle: Squarespace writes the title in that heading's tag)
    if (b.titleStyle) for (let i = 0; i < items.length; i++) items[i] = accordionTitleTag(items[i], b.titleStyle);
    h = accordionStyleVars(h.replace('%%MULTI%%', String(!!b.multiple)).replace('%%ITEMS%%', items.join(''))); // the site accordion style, as the build sets it (look-rules.mjs)
  }
  return tag(h);
}

/** A "dynamic" header (data-header-style="dynamic") takes the colour theme of the page's FIRST section on the live site
 *  (Squarespace's script does it; the design has no scripts). 3 Dec 2026, zz-unit3: the design showed the shell page's
 *  dark header over a light first section, the live page a light one. Pure. */
export function headerTheme(html, theme) {
  return String(html).replace(/<header\b[^>]*>/, (tag) => {
    if (!/data-header-style="dynamic"/.test(tag)) return tag;
    const was = /data-section-theme="([^"]*)"/.exec(tag)?.[1];
    if (!was) return tag;
    return tag.replace(`data-section-theme="${was}"`, `data-section-theme="${theme}"`)
      .replace(/class="([^"]*)"/, (m, c) => `class="${c.split(/(\s+)/).map((w) => (w === was ? theme : w)).join('')}"`);
  });
}

/** THE PLANNED HEADER (owner, 4 Dec 2026, Wellness restart: "the new Home must follow her mockup closely: menu, both
 *  buttons"). The header is built ONCE at the site end (a backup first), so until then the shell page shows the site's
 *  OLD menu. site.json "header" = the plan, drawn in Squarespace's own header markup of the shell (the desktop menu and
 *  the native header button); the site end step builds the SAME plan:
 *    { "items": [ { "title", "href" } | { "title", "folder": [ { "title", "href" } ] } |
 *                 { "title", "href", "external": true, "newWindow": true, "part": "<look kit part name>" } ],
 *      "button": { "text", "href", "newWindow": true }, "active": "<href of the page shown>" }
 *  An item with "part" is a native menu link styled by ONE site-wide look kit part (class header-nav-item--external,
 *  as Squarespace marks a link to another site). Pure; a field it does not know = an error (nothing guessed). */
const HEADER_ITEM_KEYS = ['title', 'href', 'folder', 'external', 'newWindow', 'part'];
export function headerPlan(html, plan, { page = '' } = {}) {
  if (!plan) return String(html);
  const bad = Object.keys(plan).filter((k) => !['items', 'button', 'style', 'theme', 'about'].includes(k));
  if (bad.length) throw new Error(`site.json header: unknown field(s) ${bad.join(', ')}`);
  for (const it of plan.items ?? []) {
    const b = Object.keys(it).filter((k) => !HEADER_ITEM_KEYS.includes(k));
    if (b.length || !it.title || (!it.href && !it.folder)) throw new Error(`site.json header item ${JSON.stringify(it)}: needs title and href or folder${b.length ? `; unknown ${b.join(', ')}` : ''}`);
  }
  if (plan.style != null && !['dynamic', 'theme'].includes(plan.style)) throw new Error(`site.json header style "${plan.style}": "dynamic" (the header takes the colours of the page's first section) or "theme" (one colour theme on every page)`);
  if ((plan.style === 'theme') !== (plan.theme != null) || (plan.theme != null && !/^(white|light|bright|dark|black)(-bold)?$/.test(plan.theme))) throw new Error(`site.json header: style "theme" needs "theme" (white / light / bright / dark / black, optional -bold), and "theme" needs style "theme"`);
  const here = `/${page === 'home' ? '' : page}`;
  // the site's own folder arrow (its header setting), kept on the planned folders
  const icon = /<span class="header-dropdown-icon[^"]*"[\s\S]*?<\/svg><\/span>/.exec(String(html))?.[0] ?? '';
  const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const item = (it) => {
    if (it.folder) {
      const sub = it.folder.map((f) => `<div class="header-nav-folder-item"><a href="${esc(f.href)}"><span class="header-nav-folder-item-content">${esc(f.title)}</span></a></div>`).join('');
      return `<div class="header-nav-item header-nav-item--folder"><button class="header-nav-folder-title" data-href="${esc(it.folder[0]?.href ?? '#')}" data-animation-role="header-element" aria-expanded="false" aria-controls="${slug(it.title)}"><span class="header-nav-folder-title-text">${esc(it.title)}</span>${icon}</button><div class="header-nav-folder-content" id="${slug(it.title)}">${sub}</div></div>`;
    }
    const cls = it.external ? 'header-nav-item--external' : `header-nav-item--collection${it.href === here ? ' header-nav-item--active' : ''}`;
    return `<div class="header-nav-item ${cls}"${it.part ? ` data-look-part="${esc(it.part)}"` : ''}><a href="${esc(it.href)}"${it.newWindow ? ' target="_blank"' : ''} data-animation-role="header-element">${esc(it.title)}</a></div>`;
  };
  let h = String(html);
  if (plan.items) h = h.replace(/(<nav class="header-nav-list">)[\s\S]*?(<\/nav>)/g, (m, a, z) => `${a}${plan.items.map(item).join('')}${z}`);
  if (plan.button && !/header-actions-action--cta/.test(h)) {
    // the header button is OFF on the site: the planned one in Squarespace's own markup (its site button style)
    h = h.replace(/(<div class="header-actions header-actions--right">\s*<div class="showOnMobile">[\s\S]*?<\/div>\s*<div class="showOnDesktop">[\s\S]*?<\/div>)/g, (m) => `${m}<div class="header-actions-action header-actions-action--cta" data-animation-role="header-element"><a class="btn btn--border theme-btn--primary-inverse sqs-button-element--primary" href="${esc(plan.button.href)}"${plan.button.newWindow ? ' target="_blank"' : ''}>${esc(plan.button.text)}</a></div>`);
  } else if (plan.button) {
    h = h.replace(/(<div class="header-actions-action header-actions-action--cta"[^>]*>\s*<a\b)([^>]*)>[\s\S]*?<\/a>/g, (m, a, attrs) => `${a}${attrs.replace(/\shref="[^"]*"/, ` href="${esc(plan.button.href)}"`).replace(/\starget="[^"]*"/, '')}${plan.button.newWindow ? ' target="_blank"' : ''}>${esc(plan.button.text)}</a>`);
  }
  if (plan.style === 'theme') {
    // ONE colour theme on every page (Squarespace's "Theme" header style = header.headerStyle "theme" + header.sectionTheme;
    // owner 8 Dec 2026, Wellness: "the header must be dark on all pages"). Every part carries the style, as for dynamic.
    h = h.replace(/(<header\b[\s\S]*?<\/header>)/, (all) => all.replace(/data-header-style="[^"]*"/g, 'data-header-style="theme"'));
    h = h.replace(/<header\b[^>]*>/, (tag) => { const was = /data-section-theme="([^"]*)"/.exec(tag)?.[1]; return was == null ? tag : tag.replace(`data-section-theme="${was}"`, `data-section-theme="${plan.theme}"`).replace(/class="([^"]*)"/, (m, c) => `class="${c.split(/(\s+)/).map((w) => (w === was ? plan.theme : w)).join('')}"`); });
  } else if (plan.style === 'dynamic') {
    // the header over the first section in ITS colours (Squarespace's Dynamic header style): headerTheme() then sets the theme.
    // EVERY part of the header carries the style (its border and backgrounds too): only the <header> tag changed = the
    // text took the dark theme over the white Solid background (Wellness, 4 Dec 2026: the menu was white on white)
    h = h.replace(/(<header\b[\s\S]*?<\/header>)/, (all) => all.replace(/data-header-style="[^"]*"/g, 'data-header-style="dynamic"'));
    h = h.replace(/<header\b[^>]*>/, (tag) => tag.replace(/data-header-style="[^"]*"/, 'data-header-style="dynamic"').replace(/data-section-theme="[^"]*"/, 'data-section-theme="white"').replace(/class="([^"]*)"/, (m, c) => `class="${c.trim()} white"`));
  }
  return h;
}

/** The section's background picture with its overlay (a gradient is one CSS rule: layout-list.mjs gradientCss). */
function backgroundHtml(bg, site) {
  if (!bg?.img) return '';
  const im = site.images[bg.img]; const f = focalOf(site, bg.img); const fp = [f.x, f.y];
  return `<img src="${esc(im.file)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${fp[0] * 100}% ${fp[1] * 100}%"><div class="section-background-overlay" style="opacity:${(bg.overlay ?? 0) / 100}"></div>`;
}

/**
 * The whole design page (pure). x = the expansion (layout-list.mjs expandPage), shell = { html, samples, info },
 * look = { css: [text], codeOf(name) -> html }.
 */
/** One section of the list drawn in Squarespace's own markup (pure). fe = its id in the design ("L2"; the footer "F1"). */
export function sectionHtml(s, fe, { samples, site, look, dimsOf = () => null, next = null }) {
  {
    // owner 6 Dec 2026: a list section's VARIANT (its own CSS layer over the site-wide list look; every rule starts SECTION)
    if (kindOf(s) === 'list') {
      const h = listSectionHtml(fe, s, { samples, site, dimsOf });
      return s.list.variant && look?.readLook ? `${h}<style>${listVariantCss(look.readLook(s.list.variant), `section[data-section-id="${fe}"]`)}</style>` : h;
    }
    const grid = samples.gridCss.split('%%FEID%%').join(fe)
      .replace(/grid-template-rows: repeat\(\d+,minmax\(24px/, `grid-template-rows: repeat(${s.rows.m},minmax(24px`)
      .replace(/grid-template-rows: repeat\(\d+,minmax\(calc/, `grid-template-rows: repeat(${s.rows.d},minmax(calc`)
      .replace(/row-gap: [\d.]+px/, `row-gap: ${Number(s.gap ?? 11).toFixed(1)}px`);
    const ids = s.blocks.map((b, i) => `${fe}-${i + 1}`); // L2-3 on a page, F1-3 in the planned footer
    const sel = `section[data-section-id="${fe}"]`; const g = s.background?.gradient;
    // the general Design options of each block, the gradient cards, a gradient over the section photo (owner 6 Dec 2026)
    const bgCss = !g ? [] : s.background.img ? [photoGradientCss(sel, g)] : g.layers || g.m ? [photoGradientCss(sel, g, { onBackground: true })] : [gradientCss(sel, g)];
    // 6 Dec 2026: a sample block brings its OWN transform / opacity (Wellness: a 16% line of the page the samples came from);
    // the build does not copy it, so the drawing resets it and draws only what the list declares (designCss after it)
    const css = [...s.blocks.map((b, i) => [blockCss(ids[i], b), `.fe-block.fe-block-${ids[i]}{opacity:1;transform:none;transform-origin:50% 50%}`, designCss(ids[i], b), buttonFillCss(ids[i], b), b.type === 'shape' && b.gradient ? shapeGradientCss(`.fe-block-${ids[i]}`, b.gradient, b.design?.radius ?? b.radius ?? 0) : ''].filter(Boolean).join('\n')), ...bgCss].join('\n');
    // the blocks WITHOUT their offset (switched off; the look's grid-cell pass turns it on: gridCellBoxEdges)
    const noOff = s.blocks.map((b, i) => noOffsetCss(ids[i], b)).filter(Boolean).join('\n');
    const blocks = s.blocks.map((b, i) => blockHtml(ids[i], b, { samples, site, codeOf: look.codeOf })).join('\n');
    const theme = s.theme ?? 'white';
    // ONE TRUTH (owner 8 Dec 2026, Stacy Services: the starter had 0 BASIC, this page 1, a 203px band): the section's
    // height setting as the BUILD saves it (section-height--custom, 0), as the starter draws it; a shell whose sections
    // are Medium drew 66vh + 95px padding that the built page never has
    return sectionBgOffset(samples.section, fe === 'L1').replace(/section-height--(?:small|medium|large|custom)\b/, 'section-height--custom').replace('%%THEME%%', esc(theme)).replace('%%THEMECLS%%', esc(theme)).replace('%%SID%%', fe)
      .replace('%%ANCHOR%%', esc(s.anchor ?? (fe.startsWith('L') ? `section-${s.n}` : `section-${fe}`))).replace('%%BG%%', backgroundHtml(s.background, site) + (s.divider ? dividerSvg(s.divider, next ? themeBgCss(next.theme) : 'transparent') : ''))
      .replace('%%FE%%', `<style>\n${grid}\n${css}\n</style>${noOff ? `<style data-no-offset media="not all">\n${noOff}\n</style>` : ''}<div class="fluid-engine fe-${fe}">${blocks}</div>`);
  }
}

/** THE PLANNED FOOTER (owner, 5 Dec 2026, every site): the footer plan (layout-check.mjs checkFooter expansion) drawn
 *  INSTEAD of the shell's current footer sections, in the same section markup as the page; the footer tag is marked
 *  data-footer-plan so the fit check measures it like the page. No plan = the shell's footer as it is. Pure. */
export function footerPlan(html, fx, ctx) {
  if (!fx?.sections?.length) return String(html);
  const secs = fx.sections.map((s) => sectionHtml(s, `F${s.n}`, ctx)).join('\n');
  return String(html).replace(/(<footer\b[^>]*id="footer-sections"[^>]*)>[\s\S]*?(<\/footer>)/, (m, a, z) => `${a} data-footer-plan>${secs}${z}`);
}

/** THE COLOUR PLAN DRAWN (owner W4B-2 answer 1, 5 Dec 2026: "the design draws the colour plan's colours"): each planned
 *  section theme's Squarespace colour variables, as the site will have them after the site-styles step (site.json
 *  colours.themes; palette names -> #hex). Before: the design drew the site's CURRENT themes, so 42 colours differed
 *  from the approved page. Squarespace has NO Monospace colour of its own (a Monospace label takes the Paragraph 2
 *  colour), so the plan's "label" colour is not drawn here. No plan = '' (the shell's themes). Pure. */
export const PLAN_VARS = {
  background: ['siteBackgroundColor'],
  heading: ['headingExtraLargeColor', 'headingLargeColor', 'headingMediumColor', 'headingSmallColor', 'tweak-heading-extra-large-color-on-background', 'tweak-heading-large-color-on-background', 'tweak-heading-medium-color-on-background', 'tweak-heading-small-color-on-background'],
  body: ['paragraphLargeColor', 'paragraphMediumColor', 'paragraphSmallColor', 'tweak-paragraph-large-color-on-background', 'tweak-paragraph-medium-color-on-background', 'tweak-paragraph-small-color-on-background'],
  line: ['tweak-line-block-line-color'],
  button: ['primaryButtonBackgroundColor'],
  buttonText: ['primaryButtonTextColor'],
};
/** THE COLOURS AS SQUARESPACE PAINTS THEM (owner 9 Dec 2026, root causes: the MassHealth band was drawn in the plan's
 *  light green #E7EEE3 and built grey: the site paints that theme's background as deep sage at 11.5% (foundation.json
 *  themeRoles, alphaModifier), not as the plan's hex). Each colour role the foundation sets for a theme (a role for
 *  every theme, a role with "themes", or a theme's own roles; squarespace/site-styles-data.mjs planFromValues) is drawn
 *  as Squarespace writes it: the site colour slot (foundation palette, slot order white, lightAccent, accent,
 *  darkAccent, black) with its alpha. theme -> ["--var: rgba(...);"] (pure). */
export const FOUNDATION_SLOTS = ['white', 'lightAccent', 'accent', 'darkAccent', 'black'];
export function foundationRoleVars(foundation, themeNames) {
  const pal = Array.isArray(foundation?.palette) ? foundation.palette : []; const roles = foundation?.themeRoles ?? {};
  const rgba = (r) => { const h = pal[FOUNDATION_SLOTS.indexOf(r?.color)]; if (!/^#[0-9a-fA-F]{6}$/.test(String(h))) return null; const n = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const a = r.alpha == null ? 1 : +r.alpha; return a >= 1 ? h.toUpperCase() : `rgba(${n.join(', ')}, ${a})`; };
  const isTheme = (k) => themeNames.includes(k);
  const out = {};
  for (const t of themeNames) {
    const vars = new Map();
    for (const [name, r] of Object.entries(roles)) { if (name === 'note' || isTheme(name) || !r || typeof r !== 'object' || r.color == null) continue; if (Array.isArray(r.themes) && !r.themes.includes(t)) continue; const c = rgba(r); if (c) vars.set(name, c); }
    for (const [name, r] of Object.entries(roles[t] ?? {})) { if (name === 'note' || !r || typeof r !== 'object') continue; const c = rgba(r); if (c) vars.set(name, c); }
    if (vars.size) out[t] = [...vars].map(([v, c]) => `--${v}: ${c};`);
  }
  return out;
}
export function colourPlanCss(colours, foundation = null) {
  const pal = colours?.palette ?? {}; const themes = colours?.themes ?? {};
  const real = foundation ? foundationRoleVars(foundation, [...new Set([...Object.keys(themes), ...Object.keys(foundation.themeRoles ?? {}).filter((k) => k !== 'note' && (foundation.themeRoles[k]?.color == null))])]) : {};
  const hex = (n) => (/^#[0-9a-fA-F]{6}$/.test(String(pal[n])) ? String(pal[n]).toUpperCase() : null);
  const rules = Object.entries(themes).map(([theme, roles]) => {
    const vars = Object.entries(PLAN_VARS).flatMap(([role, names]) => (hex(roles?.[role]) ? names.map((v) => `--${v}: ${hex(roles[role])};`) : []));
    // the SECONDARY button (outline): its outline and words in the theme's heading colour, on the section background
    // (W4B-4, 5 Dec 2026: "See the research" was white on the new light band, invisible)
    if (hex(roles?.heading) && hex(roles?.background)) vars.push(`--secondaryButtonBackgroundColor: ${hex(roles.heading)};`, `--secondaryButtonTextColor: ${hex(roles.background)};`);
    // the foundation's roles last: they are what the site really paints (they win over the plan's hex)
    vars.push(...(real[theme] ?? []));
    return vars.length ? `[data-section-theme="${String(theme).replace(/[^\w-]/g, '')}"] { ${vars.join(' ')} }` : '';
  }).filter(Boolean);
  return rules.length ? `<style id="colour-plan">\n/* site.json colours: the planned theme colours (the site gets them at the site-styles step) */\n${rules.join('\n')}\n</style>` : '';
}

/** THE FOUNDATION AS THE SITE KIT SAVES IT (14 Dec 2026, Miss Coincidence: the red underlined text button drew in the
 *  theme's black because the drawing read foundation.json raw, without the kit's measured button styles and theme text
 *  colours): site-kit.mjs kitInputs().foundation; a site with its own styles file (site.styles) or no kit plan: the old way. */
export async function drawnFoundation(site, client, foundationOf) {
  if (typeof site?.styles === 'string') return foundationOf(site, client);
  try { const { kitInputs } = await import('./site-kit.mjs'); return kitInputs(client).foundation ?? foundationOf(site, client); } catch { return foundationOf(site, client); }
}
export function renderDesign(x, site, { shell, look, hash = '', coreHash = '', dimsOf = () => null, footer = null }) {
  const { samples, info } = shell;
  const sections = x.sections.map((s, i) => sectionHtml(s, `L${s.n}`, { samples, site, look, dimsOf, next: x.sections[i + 1] ?? null }));
  const p = info.headerPad ?? {};
  const head = `<style id="layout-frame">
/* the header over the first section, as the live site has it (measured by layout-shell.mjs) */
section[data-section-id="L1"] { padding-top: ${p[1440] ?? 0}px; }
@media (max-width: 1024px) and (min-width: 768px) { section[data-section-id="L1"] { padding-top: ${p[1024] ?? p[1440] ?? 0}px; } }
@media (max-width: 767px) { section[data-section-id="L1"] { padding-top: ${p[390] ?? 0}px; } }
@media (max-width: 360px) { section[data-section-id="L1"] { padding-top: ${p[360] ?? p[390] ?? 0}px; } }
</style>
${colourPlanCss(site.colours, site.__foundation ?? null)}
<style id="look-kit">
${look.css.join('\n')}
</style>`;
  // every block's OWN CSS file (its data-block-css address), as Squarespace's script loads it on the live page (3 Dec
  // 2026, zz-w5a: the form's fields were drawn without it: an empty bar, a blank choice field, a short Phone field)
  // and the style sheets the live pages of the used samples load beyond the frame page (layout-shell.mjs css), last,
  // as the live page adds them at run time
  const used = [...x.sections, ...(footer?.sections ?? [])].flatMap((s) => (kindOf(s) === 'list' ? [samples.lists?.[s.list.layout]] : s.blocks.map((b) => samples.blocks[b.type === 'form' ? `form:${site.forms?.[b.form]?.id}` : b.type])));
  const extra = [...new Set(used.flatMap((u) => u?.css ?? []))];
  const links = [blockCssLinks(sections.join('\n') + (footer ? footerPlan('<footer id="footer-sections"></footer>', footer, { samples, site, look, dimsOf }) : '')), ...extra.map((u) => `<link rel="stylesheet" href="${esc(u)}" data-sample-page-css>`)].filter(Boolean).join('\n');
  return footerPlan(headerTheme(headerPlan(shell.html, site.header, { page: x.page }), x.sections[0]?.theme ?? 'white'), footer, { samples, site, look, dimsOf }).replace('%%SECTIONS%%', sections.join('\n'))
    .replace(/<title>[\s\S]*?<\/title>/, `<title>Design: ${esc(x.title)} (from the block list)</title>`)
    .replace('</head>', `<meta name="layout-list" content="${esc(hash)}">\n${coreHash ? `<meta name="layout-list-core" content="${esc(coreHash)}">\n` : ''}${head}\n${links}\n</head>`)
    .replace('</body>', `${/accordion-items-container/.test(sections.join('')) ? ACCORDION_TOGGLE : ''}${/sqsrte-scaled-text/.test(sections.join('')) ? SCALE_TEXT : ''}</body>`);
}

/** DESIGN ONLY (never built): Squarespace's Scale text as its live script does it (measured on the practice site 8 Dec
 *  2026: the span .sqsrte-scaled-text gets an inline font-size, 1 decimal, so the one line fills its block width; the
 *  line inside takes that size and never wraps). Owner item 16: the big script lines match the approved size. */
// The site's own CSS keeps the line OFF SCREEN (position:absolute; left:-10000px, measured in the practice shell 8 Dec 2026)
// until Squarespace's script has sized it; the drawing puts it back in its block (else every Scale text was MISSING / PLACE
// in the round compare: the Stacy chat, 8 Dec 2026).
/** A button's Fill as the build saves it (stretchedToFill; root cause 9 Dec 2026: the drawing drew every button Fit,
 *  so the narrow phone hero buttons looked "right"): fill = desktop (and the phone, unless mfill says otherwise), mfill =
 *  the phone. Pure. */
export function buttonFillCss(id, b) {
  if (b?.type !== 'button') return '';
  // 14 Dec 2026 (Miss Coincidence The Book, phone hero button 343x24 live, tall in the drawing): Squarespace's stretched
  // button FILLS ITS BLOCK BOTH WAYS (static.css: .sqs-stretched element height:100%, flex centred, and in a fluid-engine
  // padding-top / padding-bottom 0 !important), so a 1-row block gives a 24px button; the drawing now does the same
  const full = `.fe-block-${id} .sqs-block-button,.fe-block-${id} .sqs-block-button .sqs-block-content,.fe-block-${id} .sqs-block-button-container{height:100%}.fe-block-${id} .sqs-block-button-element{display:flex;align-items:center;justify-content:center;width:100%;height:100%;box-sizing:border-box;text-align:center;padding-top:0!important;padding-bottom:0!important}`;
  const fit = `.fe-block-${id} .sqs-block-button-element{display:inline-block;width:auto}`;
  const d = b.fill === true; const m = typeof b.mfill === 'boolean' ? b.mfill : d;
  if (!d && !m) return '';
  return `@media (min-width:768px){${d ? full : fit}}
@media (max-width:767px){${m ? full : fit}}`;
}
export const SCALE_TEXT = `<style data-design-only>.sqsrte-scaled-text{display:inline-block;white-space:nowrap;position:static!important;left:auto!important;top:auto!important;visibility:visible!important}.sqsrte-scaled-text>*{font-size:inherit!important;white-space:nowrap!important}html body .sqsrte-scaled-text-container .sqsrte-scaled-text,html body .sqsrte-scaled-text-container .sqsrte-scaled-text>*{white-space:nowrap!important;word-break:normal!important;overflow-wrap:normal!important}</style>
<script data-design-only>
(() => {
  const fit = () => { for (const s of document.querySelectorAll('.sqsrte-scaled-text')) {
    const c = s.closest('.sqsrte-scaled-text-container'); const w = c ? c.getBoundingClientRect().width : 0; if (!w) continue;
    c.classList.add('loaded'); // as Squarespace's script: the site CSS wraps the line until its container is .loaded
    s.style.fontSize = '100px'; const n = s.getBoundingClientRect().width; if (!n) continue;
    s.style.fontSize = (Math.floor(1000 * w / n) / 10) + 'px';
  } };
  fit(); document.fonts && document.fonts.ready.then(fit); addEventListener('resize', fit); addEventListener('load', fit);
})();
</script>`;

/** An accordion row's title in another heading tag (pure): Squarespace writes the title wrapper in the tag of its title
 *  font (the sample: <h4 class="accordion-item__title-wrapper"> for heading-4). */
/** A shape block's drawn container (pure): a plain shape fills its block; an OUTLINE shape (owner method 4, 9 Dec 2026;
 *  map rows shape.type, shape.stretch) is drawn as Squarespace's own script draws it: Stretch on = filling the block
 *  (a circle becomes an oval), Stretch off = its own proportions, centred left-right but at the TOP of its block (a true circle at every size;
 *  measured live 13 Dec 2026: a 39x63 block draws a 39px circle at its top, a 78x59 block a 59px circle in the middle). */
export function shapeContainer(b, fillCss, strokeCss) {
  const bg = `background:${b.fill === NO_FILL ? 'transparent' : b.fillAlpha != null ? seeThroughCss(b.fill, b.fillAlpha) : fillCss(b.fill)};${b.stroke ? `border:${b.stroke.w}px solid ${strokeCss(b.stroke)};` : ''}`;
  if (!b.outline || b.outline === 'rectangle') return `<div class="sqs-shape-block-container sqs-block-alignment-wrapper" style="display:block;width:100%;height:100%;box-sizing:border-box;${bg}border-radius:${b.radius ?? 0}px"></div>`;
  const size = b.stretch === false ? 'width:min(100cqw,100cqh);height:min(100cqw,100cqh)' : 'width:100%;height:100%';
  const round = b.outline === 'circle' ? 'border-radius:50%' : 'border-radius:50% 50% 0 0 / 35% 35% 0 0';
  return `<div class="sqs-shape-block-container sqs-block-alignment-wrapper" data-shape-name="${b.outline}"${b.stretch === false ? '' : ' data-stretched-to-fill=""'} style="display:block;width:100%;height:100%;position:relative;container-type:size"><div class="sh-outline" style="${b.stretch === false ? 'position:absolute;left:0;right:0;top:0;margin:0 auto' : 'position:absolute;inset:0;margin:auto'};${size};box-sizing:border-box;${bg}${round}"></div></div>`;
}
export const accordionTitleTag = (row, style) => String(row).replace(/<h[1-6](\s+class="[^"]*accordion-item__title-wrapper)/, `<${style}$1`).replace(/(accordion-item__title-wrapper[\s\S]*?)<\/h[1-6]>/, `$1</${style}>`);
/** An accordion row drawn OPEN (owner 8 Dec 2026, item 18: "firstOpen" = Squarespace's isExpandedFirstItem): aria-expanded
 *  true and the dropdown's open class, as the live script sets them (pure). */
export const openAccordionRow = (h) => String(h).replace(/aria-expanded="false"/, 'aria-expanded="true"')
  .replace(/class="([^"]*\baccordion-item__dropdown\b)(?![^"]*--open)([^"]*)"/, (m, a, z) => `class="${a}${z} accordion-item__dropdown--open"`);
/** DESIGN ONLY (never built): the accordion opens and closes as Squarespace's own script does on the live page (the
 *  open class, aria-expanded, one row at a time unless "multiple"). 3 Dec 2026, zz-w5a: the design had no script, so
 *  the gate's open state compared an open page with a design that never opened. */
export const ACCORDION_TOGGLE = `<script data-design-only>
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.accordion-item__click-target'); if (!btn) return;
  const ul = btn.closest('.accordion-items-container'); const li = btn.closest('.accordion-item');
  const open = btn.getAttribute('aria-expanded') !== 'true';
  const set = (x, on) => { x.querySelector('.accordion-item__click-target').setAttribute('aria-expanded', String(on)); x.querySelector('.accordion-item__dropdown').classList.toggle('accordion-item__dropdown--open', on); };
  if (open && ul.getAttribute('data-should-allow-multiple-open-items') !== 'true') for (const o of ul.querySelectorAll(':scope > .accordion-item')) if (o !== li) set(o, false);
  set(li, open);
});
</script>`;

/** The <link> tags of the blocks' own CSS files named in data-block-css (pure; each once, in order). */
export function blockCssLinks(html) {
  const urls = [];
  for (const m of String(html).matchAll(/data-block-css="([^"]*)"/g)) {
    let list = []; try { list = JSON.parse(m[1].replace(/&quot;/g, '"')); } catch { continue; }
    for (const u of list) if (typeof u === 'string' && /^https:\/\//.test(u) && !urls.includes(u)) urls.push(u);
  }
  return urls.map((u) => `<link rel="stylesheet" href="${esc(u)}" data-block-css-file>`).join('\n');
}

/** The width and height of a JPEG or PNG file (its header), or null. */
export function imageDims(file) {
  let b; try { b = fs.readFileSync(file); } catch { return null; }
  if (b[0] === 0x89 && b[1] === 0x50) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1]; const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}

/** The hash a design and a build are made from: the expanded page and the site list. */
export const designHash = (r) => listHash(r.x, r.site);
/** THE DRAWING'S HASH WITHOUT THE EXCEPTIONS LIST (15 Dec 2026, Northwind: 5 page sessions on one site; each new exception of
 *  ANOTHER page changed site.json, so a fresh drawing was "not made from this list" again before its build's turn came,
 *  twice). Exceptions never change a drawing; the build accepts this hash too (layout-list-core). Pure. */
export const designCoreHashV1 = (r) => { const { exceptions, ...rest } = r?.site ?? {}; return listHash(r?.x, rest); };
/** ...AND WITHOUT THE PHOTOS OF OTHER PAGES (15 Dec 2026, Northwind research-profile: Home's new photo focal points in
 *  site.json made the fresh research-profile drawing "not made from this list" while its build waited its turn, twice).
 *  Only the site.json images this page's list or the site parts name count. Pure. */
export const designCoreHash = (r) => {
  const { exceptions, images, ...rest } = r?.site ?? {};
  const named = JSON.stringify([r?.x, rest]);
  const used = Object.fromEntries(Object.entries(images ?? {}).filter(([k]) => named.includes(JSON.stringify(k))));
  return listHash(r?.x, { ...rest, images: used });
};
/** The core hash written in a design file (meta layout-list-core), or null (a drawing made before 15 Dec 2026). */
export const coreHashOfDesign = (html) => /<meta name="layout-list-core" content="([^"]*)"/.exec(String(html))?.[1] ?? null;
/** Is this drawing made from this list? Its full hash, or its core hash (the same list; only exceptions or other pages'
 *  photos changed); a drawing written with the first core hash (exceptions only) still counts. Pure. */
export const designMadeFrom = (html, r) => { const c = coreHashOfDesign(html); return hashOfDesign(html) === designHash(r) || (c != null && (c === designCoreHash(r) || c === designCoreHashV1(r))); };
/** The hash written in a design file (meta layout-list), or null. */
export const hashOfDesign = (html) => /<meta name="layout-list" content="([^"]*)"/.exec(String(html))?.[1] ?? null;

/** In the design page: texts taller than their rows (Squarespace would grow the rows). Runs in the browser. */
function fitInPage() {
  const out = [];
  for (const fe of document.querySelectorAll('.fluid-engine')) {
    // only the LIST's sections: the site's footer comes from the shell and is built once at the site end (4 Dec 2026,
    // Wellness: her old footer's texts gave "null" faults the page list cannot fix)
    // the PLANNED footer (data-footer-plan, owner 5 Dec 2026) is measured like the page
    if (fe.closest('header') || (fe.closest('footer, #footer-sections') && !fe.closest('[data-footer-plan]'))) continue;
    const cs = getComputedStyle(fe);
    const rows = cs.gridTemplateRows.split(' ').map(parseFloat).filter((n) => !Number.isNaN(n));
    if (!rows.length) continue;
    const base = Math.min(...rows); const gap = parseFloat(cs.rowGap) || 0;
    for (const fb of fe.querySelectorAll(':scope > .fe-block')) {
      if (getComputedStyle(fb).display === 'none') continue;
      const t = fb.querySelector('.sqs-html-content'); if (!t) continue;
      const a = getComputedStyle(fb).gridArea.split('/').map((v) => parseInt(v, 10));
      const n = a[2] - a[0]; if (!(n > 0)) continue;
      const has = n * base + (n - 1) * gap; const need = t.getBoundingClientRect().height;
      if (need > has + 2) out.push({ at: fb.getAttribute('data-layout-at'), need: Math.round(need), has: Math.round(has), rows: n });
    }
    // a site-wide button whose words break onto two lines
    for (const a of fe.querySelectorAll('a.sqs-block-button-element')) {
      if (!a.getClientRects().length) continue;
      const rg = document.createRange(); rg.selectNodeContents(a);
      if (new Set([...rg.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top))).size > 1) out.push({ at: a.closest('.fe-block')?.getAttribute('data-layout-at'), button: a.textContent.trim() });
    }
  }
  return out;
}

/** The room faults of a design (pure): the save queue's try and the gate refuse the same ones (quick-compare isRoom). */
/** The cards of a design (pure; owner W5H, 4 Dec 2026): the blocks of each unit copy, by the design's own names
 * (data-layout-at "s2 cards#1.title" -> card "s2 cards#1"). list = [{ at, id }]. */
/** DOUBLE DRAWING (owner 9 Dec 2026, the Services seal: the list had a cream native Shape on the SAME cells as the code
 * part "seal", so the page showed a tall card with the badge at its top). A shape that covers 80% or more of a code
 * part's cells while the code part covers 60% or more of the shape (the same box, not a card with a small icon in it)
 * = a fault at 1440 (d) and 390 (m). sections = the expanded list's sections (pure). */
export function doubleDrawingFaults(sections) {
  const out = [];
  const area = (q) => Math.max(0, q[1] - q[0]) * Math.max(0, q[3] - q[2]);
  const common = (a, b) => area([Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.min(a[3], b[3])]);
  (sections ?? []).forEach((sec, si) => {
    const bs = sec.blocks ?? [];
    for (const c of bs.filter((b) => b.type === 'code')) for (const sh of bs.filter((b) => b.type === 'shape')) for (const [k, w] of [['d', 1440], ['m', 390]]) {
      if (!Array.isArray(c[k]) || !Array.isArray(sh[k]) || (k === 'm' && (c.mvis === false || sh.mvis === false))) continue;
      const both = common(c[k], sh[k]); const ca = area(c[k]); const sa = area(sh[k]);
      if (ca && sa && both / ca >= 0.8 && both / sa >= 0.6) out.push(`${w}px: s${sec.n ?? si + 1} DOUBLE DRAWING a shape (${sh.at ?? sh.key ?? '?'}) under the code part "${c.part}" on the same cells (${Math.round((both / ca) * 100)}%): a code part draws its own look only; take the shape out of the list (or the look out of the code)`);
    }
  });
  return out;
}
export const designCards = (list) => { const by = new Map(); for (const { at, id } of list ?? []) { const m = /^(.+#\d+)\./.exec(String(at ?? '')); if (!m || !id) continue; if (!by.has(m[1])) by.set(m[1], []); by.get(m[1]).push(String(id)); } return [...by.values()]; };

/** What to change in the LIST for a design fault (owner look review, 4 Dec 2026: rows and vertical alignment, no offsets, no padding). */
export const designFaultHint = (f) => (/at its grid cell/.test(f) ? 'its GRID CELL one column / row in from the card in the LIST (the save measures a new block without its offset), never an offset'
  : / overlap /.test(f) ? 'the two parts on other rows / columns in the LIST (look at 1024: the rows there are shorter than the words)'
  : /one-word-line/.test(f) ? 'a wider or narrower text block in the LIST (columns), never a forced line break'
  : /phone-space/.test(f) ? 'phone rows in the LIST: blocks the size of their text, one empty row between parts, fewer empty rows at the edges'
  : 'one empty grid row in the LIST (rows), never a hidden gap');

// OVERLAP (owner W6, 5 Dec 2026: "parts that overlap at 1024 = a real fault"): the same overlap rule as the gate's LOOK
// (quick-measure.mjs: words laid on their own photo / card are the design, not overlaps) is a design fault at every width
// the design is measured at (1440, 1024, 390, 360); before, an overlap was no design fault at all.
// SPILL and CARD OVERFLOW (owner 9 Dec 2026, root causes: the MassHealth seal spilled over its box at 1024 / 1280 and the
// drawing dropped the spill): a text or part out of its block, a card's words out of the card = a design fault too.
/** BOX-EDGE AT THE GRID CELL (15 Dec 2026, Northwind research-profile s1, build 04:05): the save queue's try holds a NEW block
 *  at its grid cell, WITHOUT its declared offset; a block drawn 16px into its card by a phone offset sits 0px from the
 *  card's edge there and the save is refused, while the look rounds and done --test saw it 16px in. The drawing measures
 *  box-edge a second time with every offset off (noOffsetCss); this merges the two measures (pure): every fault of the
 *  normal measure except its box-edge ones, then the box-edge faults of the grid-cell measure. One the offset hid (not in
 *  the normal measure at the same px) says "at its grid cell" and BLOCKS at every width (grid-design.mjs blockingFault). */
export function gridCellBoxEdges(withOffset, atCell) {
  if (!atCell) return withOffset ?? [];
  const key = (f) => `${f.ids}|${f.px}`; const seen = new Set((withOffset ?? []).filter((f) => f.type === 'box-edge').map(key));
  const cell = atCell.filter((f) => f.type === 'box-edge').map((f) => (seen.has(key(f)) ? f
    : { ...f, cell: true, text: `${f.text ?? ''} (at its grid cell, without its offset: the save measures it there)` }));
  return [...(withOffset ?? []).filter((f) => f.type !== 'box-edge'), ...cell];
}
/** The room faults of the drawing open in tab (the save's in-page measure), with the grid-cell pass for box-edge. */
export async function measureDesignRoom(tab, cards = []) {
  let measured = (await tab.evaluate(measureCall({ watch: [], cards }))).faults;
  // the grid-cell pass (gridCellBoxEdges): every block offset off, box-edge measured where the save's try measures it
  if (await tab.evaluate(() => { const st = [...document.querySelectorAll('style[data-no-offset]')]; st.forEach((x) => { x.media = 'all'; }); return st.length; })) {
    try { measured = gridCellBoxEdges(measured, (await tab.evaluate(measureCall({ watch: [], cards }))).faults); } finally { await tab.evaluate(() => document.querySelectorAll('style[data-no-offset]').forEach((x) => { x.media = 'not all'; })); }
  }
  return designRoomFaults(measured);
}
export const designRoomFaults = (faults) => (faults ?? []).filter((f) => isRoom(f) || f.cell || f.type === 'overlap' || f.type === 'one-word-line' || f.type === 'phone-space' || f.type === 'spill' || f.type === 'card-overflow').map((f) => `LOOK ${f.px}px ${f.type} ${f.text ?? ''}`.trim());

// pageFile / siteFile / out / card (W6, 6 Dec 2026, the LOOK ROUNDS of scripts/grid-design.mjs): a list and site list
// from other files, the design written to `out` (a file in the design folder) with its pictures next to it, and NO
// card change; without them: as always.
/** Runs IN a drawing: through the whole page once, so lazy pictures far down load (3 Dec 2026, zz-w5a), then their
 * load. The Stacy chat, 8 Dec 2026: a frame copy with scroll-behavior:smooth on <html> made the 60ms steps never reach
 * the bottom, a lazy picture far down never loaded and the wait never ended (Home hung 20 min): the steps are INSTANT
 * whatever the page's CSS says, and the picture wait has a time limit (limit ms). Returns the pictures still not loaded. */
export async function scrollThroughPage(limit = 15000) {
  await document.fonts.ready;
  const go = (y) => scrollTo({ top: y, left: 0, behavior: 'instant' });
  for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { go(y); await new Promise((r) => setTimeout(r, 60)); }
  go(0);
  const upTo = (p) => Promise.race([p, new Promise((r) => setTimeout(r, limit))]);
  await upTo(Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.addEventListener('load', r, { once: true }); i.addEventListener('error', r, { once: true }); })))));
  await upTo(Promise.all([...document.images].map((i) => i.decode().catch(() => null))));
  return [...document.images].filter((i) => !i.complete).length;
}
export const IMAGE_WAIT_MS = 15000;

// THE CARD'S DESIGN PICTURES ARE THE FREE DESIGN'S (15 Dec 2026, orla: the owner saw pictures on the card that did
// not match the approved HTML): a drawing of a page that HAS a free design (design/free-design-<page>.html) took the
// names free-<page>-desktop/phone.jpg and replaced the card's pictures with the grid drawing (pale photos, an empty
// form, "Cart" in the menu). Now the drawing's pictures are drawing-<page>-desktop/phone.jpg and the card keeps the
// free design's pictures; a page with no free design (the drawing IS the design) works as before. (pure)
export const keepsFreeShots = (dir, page, out) => !out && fs.existsSync(path.join(dir, `free-design-${page}.html`));
export function drawingShotName(dir, page, out, w) {
  const view = w === 1440 ? 'desktop' : 'phone';
  if (out) return `${path.basename(out, '.html')}-${view}.jpg`;
  return keepsFreeShots(dir, page, out) ? `drawing-${page}-${view}.jpg` : `free-${page}-${view}.jpg`;
}

/** CHECK VERSION 10+: the drawing counts thin line shapes in phone-space, as quick.mjs does (pure). */
export const drawingThinShapes = (version) => Number(version) >= 10;
export async function makeDesign(client, page, ...rest) {
  assertNotOwnerManaged(client, page); // (owner-managed pages: never re-drawn by the tool)
  return makeDesignOf(client, page, ...rest);
}
async function makeDesignOf(client, page, { shots = true, shellAgain = false, log = console.log, cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', pageFile = null, siteFile = null, out = null, card = true } = {}) {
  const r = checkPage(client, page, { pageFile, siteFile });
  // CHECK VERSION 10 (owner 14 Dec 2026): thin line shapes count in phone-space. quick.mjs (the save try, the gate) sets
  // it for a v10+ site; the drawing did not, so it refused an approved thin line the live check allows (15 Dec 2026,
  // orla Contact phone, 180px "above the first part"). The drawing measures like the save check (W5).
  { const { setThinShapes, setV12, setV13 } = await import('../squarespace/quick-measure.mjs'); let v = null; try { const { judgeVersion } = await import('../squarespace/check-version.mjs'); v = judgeVersion(client); } catch {} setThinShapes(drawingThinShapes(v));  setV12(Number(v) >= 12); setV13(Number(v) >= 13); /* v13 (owner 18 Dec 2026) too */ /* v12 (owner 17 Dec 2026): the drawing measures with the v12 look rules too */ }
  if (r.faults.length) throw new Error(`the list has ${r.faults.length} fault(s): ${r.faults.slice(0, 3).join(' | ')} (node scripts/layout-check.mjs ${client} ${page})`);
  const dir = designDir(client); const sd = shellDir(client);
  if (shellAgain || !fs.existsSync(path.join(sd, 'samples.json'))) await captureShell(client, { log, cdp });
  const shell = { html: fs.readFileSync(path.join(sd, 'shell.html'), 'utf8'), samples: JSON.parse(fs.readFileSync(path.join(sd, 'samples.json'), 'utf8')), info: JSON.parse(fs.readFileSync(path.join(sd, 'shell.json'), 'utf8')) };
  // (page: a live page-only site's drawing carries that page's own list look, squarespace/page-bullets.mjs)
  // (+ the named pill variants, drawn on .fe-block[data-pill], as the grid page draws them: one rule for grid, drawing and build)
  const look = { css: [drawingLookText(r.site, dir, page), drawingPillCss(r.site)].filter(Boolean), codeOf: (n) => codePartText(r.site, dir, n), readLook: (f) => fs.readFileSync(path.join(dir, f), 'utf8') };
  const { styleSizesOf } = await import('../squarespace/list-section-data.mjs'); const { foundationOf } = await import('../squarespace/build-from-layout.mjs');
  const fdn = await drawnFoundation(r.site, client, foundationOf); const html = renderDesign(r.x, { ...r.site, __styleSizes: styleSizesOf(fdn), __foundation: fdn }, { shell, look, hash: designHash(r), coreHash: designCoreHash(r), dimsOf: (n) => imageDims(path.join(dir, r.site.images[n].file)), footer: r.footer });
  // APPROVED DESIGNS ARE READ-ONLY (owner 8 Dec 2026): the drawing has its own name, design/drawing-<page>.html; it
  // never moves, renames or overwrites an approved design (before: it took free-design-<page>.html and moved the real
  // design to design/approved/, and the build's origin check then refused the page)
  const file = assertNotApproved(out ?? drawingPath(dir, page));
  fs.writeFileSync(file, html);
  log(`design: ${path.relative(ROOT, file)} (${r.counts.blocks} blocks in ${r.x.sections.length} sections, drawn in the frame of ${shell.info.site}/${shell.info.page} taken ${shell.info.at.slice(0, 16)})`);

  const { chromium } = await import('playwright-core');
  const { sideScroll } = await import('./side-scroll.mjs');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  const tab = await browser.contexts()[0].newPage();
  // the drawing's web photos from local files (owner 8 Dec 2026, slow look rounds: local-photos.mjs)
  const { localPhotos } = await import('./local-photos.mjs'); await localPhotos(tab, { dirs: [dir] });
  const faults = [...siteDesignFaults(r.site), ...doubleDrawingFaults(r.x.sections)]; const warnings = []; const pictures = [];
  try {
    for (const w of [1440, 1024, 390, 360]) {
      await tab.setViewportSize({ width: w, height: w < 768 ? 844 : 900 });
      await tab.goto(pathToFileURL(file).href, { waitUntil: 'load', timeout: 120000 });
      // through the whole page once (3 Dec 2026, zz-w5a: the list pictures far down were blank in the full-page picture)
      await tab.evaluate(scrollThroughPage, IMAGE_WAIT_MS);
      await tab.waitForTimeout(500);
      const main = w === 1440 || w === 390;
      for (const f of await tab.evaluate(fitInPage)) {
        if (f.button) faults.push(`${w}px: ${f.at}: the button "${f.button}" breaks onto two lines: a wider place or fewer words in the list`);
        // 1024 / 360: a text that needs more rows is a WARNING (Squarespace grows the rows there; the full test of 9 Dec
        // 2026 showed that a fault here refuses normal pages); the real faults at 1024 are spill, overlap and a broken pair
        else (main ? faults : warnings).push(`${w}px: ${f.at}: the text does not fit its ${f.rows} row(s) (needs ${f.need}px, the rows give ${f.has}px)${main ? ': more rows or fewer words in the list' : '; Squarespace grows the rows there'}`);
      }
      // ROOM (W5, 4 Dec 2026): the save queue's try and the gate measure the live page with quick-measure.mjs; a design
      // with a text pressed on the text under it (zz-test-home: card title 13px over its text, the owner's rule is one
      // empty grid row, 14px) was approved, and then its build was refused. The design is measured with the SAME code.
      const cards = designCards(await tab.evaluate(() => [...document.querySelectorAll('.fe-block[data-layout-at]')].map((fe) => ({ at: fe.getAttribute('data-layout-at'), id: ([...fe.classList].find((c) => c.startsWith('fe-block-')) ?? '').slice(9) }))));
      for (const f of await measureDesignRoom(tab, cards)) faults.push(`${w}px: ${f}: ${designFaultHint(f)}`); // every width: the gate checks 1024 and 360 too (LOOK_WIDTHS)
      const ss = await sideScroll(tab, w); if (ss.over > 0) faults.push(`${w}px: SIDE SCROLL ${ss.over}px (${ss.wide.join(' | ')})`);
      if (shots && (w === 1440 || w === 390)) {
        const name = drawingShotName(dir, page, out, w);
        // a page taller than Chrome's one-picture limit is taken in pieces and joined (squarespace/tall-shot.mjs, 15 Dec 2026)
        { const { fullPageShot } = await import('../squarespace/tall-shot.mjs'); await fullPageShot(tab, path.join(dir, name), { quality: 80 }); }
        pictures.push({ page: shotPage(page), view: w === 1440 ? 'desktop' : 'phone', file: name });
      }
    }
  } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
  for (const f of faults) log(`  DESIGN FAULT ${f}`);
  for (const f of warnings) log(`  WARNING ${f}`);
  log(faults.length ? `${faults.length} design fault(s): fix the LIST, then make the design again` : `fit check: every text fits its rows at 1440 and 390 (${warnings.length} warning(s) at 1024 / 360); no side scroll; no broken button`);
  if (card && shots && pictures.length && !keepsFreeShots(dir, page, out)) cardPictures(client, page, pictures, { log, faults: faults.length });
  else if (card && shots && pictures.length) log(`  card: NOT changed: the card keeps the pictures of the free design (free-design-${page}.html); the drawing's pictures are ${pictures.map((p) => p.file).join(', ')}`);
  return { file, faults, warnings, pictures, counts: r.counts };
}

/** The card comment of a design (pure). EVERY time (4 Dec 2026, W5 part 2: a revision must post the updated design on
 *  the card; before, only the first design said so and the card kept an old fault count). */
/** The card's picture key of a page (pure): the board finds Home under "/" (extension/js/website.js), others "/<page>". */
export const shotPage = (page) => (page === 'home' ? '/' : `/${page}`);

export const designComment = (page, first, faults) => `Design of ${page} ${first ? 'made from its block list' : 'made again from its changed block list'} (desktop and phone pictures under Design on this card)${faults ? `; ${faults} design fault(s) still open: NOT ready for approval` : '; 0 design faults'}.`;
/** The line of a redraw AFTER the owner approved the design (activity log only; never asks for approval again). */
export const approvedRedrawComment = (page, faults) => `Build drawing of ${page} fitted again on the Squarespace grid (a fitting round; the design stays APPROVED, nothing to do for the owner)${faults ? `; ${faults} fitting difference(s) left` : ''}.`;

/** The card: the design page and its pictures (job.design), one comment each time (board shows it in 2 s). */
function cardPictures(client, page, pictures, { log, faults }) {
  const jobFile = path.join(ROOT, 'data', 'clients', client, 'job.json');
  let job; try { job = JSON.parse(fs.readFileSync(jobFile, 'utf8')); } catch { log('  (no card file: pictures not put on a card)'); return; }
  job.design ??= { status: 'done', free: true, shots: [], freePages: [] };
  const d = job.design; d.free = true; d.status = 'done';
  const first = !(d.freePages ?? []).includes(page);
  d.freePages = [...new Set([...(d.freePages ?? []), page])];
  d.shots = [...(d.shots ?? []).filter((s) => !pictures.some((p) => p.page === s.page && p.view === s.view)), ...pictures];
  const at = new Date().toISOString();
  // A QUIET BOARD (owner, 8 Dec 2026): the design pictures are on the card's Design part; the line itself is routine
  // (activity log), only a design WITH faults is told on the card
  // 14 Dec 2026 (owner, alexmorgan: "even after my approved design it asks me again and again"): once the owner approved
  // the design, a redraw is a FITTING ROUND of the build, not a new design: its line goes to the activity log only (it
  // said "NOT ready for approval" on the card 9 times after his approval)
  { const redraw = !!d.approved && !first; const t = redraw ? approvedRedrawComment(page, faults) : designComment(page, first, faults);
    if (!redraw && (boardWorthy(t) || (Array.isArray(faults) ? faults.length : faults))) job.comments = [...(job.comments ?? []), { id: `c${Date.now().toString(36)}`, at, text: t }]; else logInstead(path.join(ROOT, 'data', 'clients'), client, t, at); }
  job.updatedAt = at;
  fs.writeFileSync(`${jobFile}.tmp`, JSON.stringify(job, null, 2)); fs.renameSync(`${jobFile}.tmp`, jobFile);
  log(`  card: ${pictures.map((p) => p.file).join(', ')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const [client, page] = args.filter((a) => !a.startsWith('--'));
  if (!client || !page) { console.log('usage: node scripts/design-from-layout.mjs <clientId> <page> [--shell] [--no-shots]'); process.exit(2); }
  { const { assertNoOpenQuestion } = await import('../squarespace/stop-tell.mjs'); try { assertNoOpenQuestion(client, page); } catch (e) { console.log(e.message); process.exit(1); } }
  // THE SITE KIT FIRST (owner 8 Dec 2026): no page is drawn or built on a site without its kit (scripts/site-kit.mjs)
  { const { kitRefusal } = await import('./site-kit.mjs'); const why = kitRefusal(client, page); if (why) { console.log(why); process.exit(1); } }
  const r = await makeDesign(client, page, { shots: !args.includes('--no-shots'), shellAgain: args.includes('--shell') });
  process.exitCode = r.faults.length ? 1 : 0;
}

/** THE PLANNED FOOTER ALONE (practice rehearsal, 11 Dec 2026: a real footer save put a 6-block plan over the 13-block
 *  approved footer, and the compare ran only AFTER the save): a page holding only the site's footer plan, drawn in the
 *  site's own frame like every page drawing, so the plan is compared with the approved footer BEFORE anything is saved.
 *  -> the html (a <base> to the design folder: its pictures load from a file anywhere). */
export async function footerPlanHtml(client) {
  const { readSite } = await import('../squarespace/layout-list.mjs');
  const { checkFooter } = await import('./layout-check.mjs');
  const site = readSite(client); const dir = designDir(client); const sd = shellDir(client);
  if (!fs.existsSync(path.join(sd, 'samples.json'))) throw new Error(`no site frame for ${client} (node scripts/layout-shell.mjs ${client})`);
  const ft = checkFooter(site, { exists: (f) => fs.existsSync(path.join(dir, f)), read: (f) => fs.readFileSync(path.join(dir, f), 'utf8') });
  if (!ft.x) throw new Error(`site.json of ${client} has no footer plan`);
  const shell = { html: fs.readFileSync(path.join(sd, 'shell.html'), 'utf8'), samples: JSON.parse(fs.readFileSync(path.join(sd, 'samples.json'), 'utf8')), info: JSON.parse(fs.readFileSync(path.join(sd, 'shell.json'), 'utf8')) };
  const look = { css: [drawingLookText(site, dir)].filter(Boolean), codeOf: (n) => codePartText(site, dir, n), readLook: (f) => fs.readFileSync(path.join(dir, f), 'utf8') };
  const { styleSizesOf } = await import('../squarespace/list-section-data.mjs'); const { foundationOf } = await import('../squarespace/build-from-layout.mjs');
  const fdn = await drawnFoundation(site, client, foundationOf);
  const html = renderDesign({ page: 'footer-plan', sections: [] }, { ...site, __styleSizes: styleSizesOf(fdn), __foundation: fdn }, { shell, look, dimsOf: (n) => imageDims(path.join(dir, site.images[n].file)), footer: ft.x });
  return html.replace(/<head>/i, `<head><base href="${pathToFileURL(dir).href}/">`);
}
