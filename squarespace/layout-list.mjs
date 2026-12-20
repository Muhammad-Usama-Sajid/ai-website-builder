// THE BLOCK LIST (work order 3 W4, owner 3 Dec 2026): ONE list of data makes the design AND the page.
// Format: knowledge/LAYOUT-LIST.md. The list is JSON only, in data/clients/<id>/design/layout/:
//   site.json     the site: its address, the look kit (CSS parts, code parts), pictures, units, the empty page to copy
//   <page>.json   the page: sections in order, each with its blocks (grid lines for desktop and phone)
// This file reads a list and EXPANDS it (units placed N times, sections copied from another page of the same site, a
// phone copy split in two) into flat sections of blocks. The checker (scripts/layout-check.mjs), the design
// (scripts/design-from-layout.mjs) and the page (squarespace/build-from-layout.mjs) all work on that ONE expansion.
// Pure functions except the two readers. Never a program per page: a list is data, nothing in it runs.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { nativeWrap, upperText } from './recipes/native-text.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const CLIENTS = path.join(ROOT, 'data', 'clients');
export const layoutDir = (client) => path.join(CLIENTS, client, 'design', 'layout');
export const designDir = (client) => path.join(CLIENTS, client, 'design');

/** The 8 Squarespace text styles a text block may use (Heading 1-4, Paragraph 1-3, Monospace). */
export const TEXT_STYLES = ['h1', 'h2', 'h3', 'h4', 'p1', 'p2', 'p3', 'mono'];
export const BLOCK_TYPES = ['text', 'image', 'button', 'line', 'shape', 'code', 'accordion', 'form', 'map', 'video', 'search', 'scrolling', 'scheduling', 'embed'];
// THE BLOCKS PROVEN BY A PRACTICE SAVE (native survey, owner 9 Dec 2026; evidence data/sqsp-map/evidence/block-type.*-practice-
// proof.json: saved, read back the same, shown live, removed): the stored value each list block becomes (pure).
const NO_BOX = { backgroundEnabled: false, backgroundColor: { type: 'THEME_COLOR' }, stroke: { style: 'none', color: { type: 'THEME_COLOR' }, thickness: { value: 6, unit: 'px' } }, padding: { top: { value: 0, unit: '%' }, bottom: { value: 0, unit: '%' }, left: { value: 0, unit: '%' }, right: { value: 0, unit: '%' } }, blendMode: 'normal', blur: { enabled: false, filterType: 'backdrop', blurRadius: { value: 15, unit: 'px' } }, borderRadii: { topLeft: { value: 0, unit: 'px' }, topRight: { value: 0, unit: 'px' }, bottomLeft: { value: 0, unit: 'px' }, bottomRight: { value: 0, unit: 'px' } } };
/** A YouTube link's video id, or null (youtu.be/<id>, youtube.com/watch?v=<id>, /embed/<id>, /shorts/<id>). */
export const youtubeId = (url) => /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))([\w-]{11})/.exec(String(url ?? ''))?.[1] ?? null;
/** A video block's value (a YouTube link, as the editor stores it once the link is resolved). */
export function videoValue(url) {
  const id = youtubeId(url); if (!id) throw new Error(`a video block takes a YouTube link ("${url}")`);
  return { url: `https://youtu.be/${id}`, html: `<iframe width="200" height="113" src="https://www.youtube.com/embed/${id}?feature=oembed" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`,
    providerName: 'YouTube', resolvedBy: 'youtube', thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, width: 200, height: 113, layout: 'caption-hidden', overlay: false, description: { html: '' }, animations: [], containerStyles: NO_BOX };
}
/** A search field's value (theme light / dark). */
export const searchValue = (b) => ({ collectionFilter: false, collectionId: '', searchPreview: true, theme: b?.theme === 'light' ? 'light' : 'dark', animations: [], containerStyles: NO_BOX });
/** The text style names of the scrolling block (Squarespace's own). */
export const SCROLL_STYLE = { h1: 'heading-1', h2: 'heading-2', h3: 'heading-3', h4: 'heading-4', p1: 'paragraph-1', p2: 'paragraph-2', p3: 'paragraph-3' };
/** THE SCHEDULING (Acuity) BLOCK's value (owner, Phase 1 item 2; practice proof 10 Dec 2026, evidence
 *  data/sqsp-map/evidence/block-type.scheduling-practice-proof.json: added in the editor with no prompt, read back,
 *  removed): definition website.components.acuity; userId = the site's OWN Acuity account (each site its own: site.json
 *  "scheduling": { "userId": N }, read from one Scheduling block on the site's /zz-layout-samples); every colour follows
 *  the theme; all the account's appointment types. */
export function schedulingValue(scheduling) {
  const userId = Number(scheduling?.userId);
  if (!Number.isInteger(userId) || userId <= 0) throw new Error('a Scheduling block needs the site\'s own Acuity account: site.json "scheduling": { "userId": N } (add ONE Scheduling block on the site\'s /zz-layout-samples in the editor and read its userId)');
  const T = { type: 'THEME_COLOR' };
  return { animations: [], bodyBackgroundColor: T, breakpointOverrides: {}, buttonAccentColor: T, buttonTextColor: T, enableStyleSyncing: true, headerTextColor: T, resetColors: false, schedulerBackgroundColor: T, schedulerTextColor: T, acuityUrl: '', schedulingPageGroup: 'all', userId };
}
/** A scrolling text block's value: its words (one item each), text style, direction. ids = the item ids (stable). */
export function scrollingValue(b, ids = null) {
  return { animationDirection: b?.direction === 'right' ? 'right' : 'left', animationSpeed: 1, animations: [], containerStyles: NO_BOX, fadeEdges: false, itemSpacing: { unit: 'em', value: 0.5 }, linkTo: '',
    marqueeItems: (b?.words ?? []).map((text, i) => ({ text: String(text), id: ids?.[i] ?? `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}` })), textSize: { unit: 'rem', value: 2 }, textStyle: SCROLL_STYLE[b?.style] ?? 'heading-2', waveFrequency: 4, waveIntensity: 0 };
}
/** A MAP block's place (W5, 4 Dec 2026): the list's { lat, lng, zoom, title, line1, line2, country } as Squarespace's
 *  map block stores it (website.components.map value.location). Its look (style, labels, controls) is the site's sample. */
export const mapLocation = (p) => ({ mapLat: Number(p.lat), mapLng: Number(p.lng), mapZoom: Number(p.zoom ?? 14),
  ...(p.title ? { addressTitle: String(p.title) } : {}), ...(p.line1 ? { addressLine1: String(p.line1) } : {}),
  ...(p.line2 ? { addressLine2: String(p.line2) } : {}), ...(p.country ? { addressCountry: String(p.country) } : {}) });
/** The list section layouts the design can draw (W5a, 3 Dec 2026): a simple list draws without the site's scripts; a
 *  carousel and a banner slideshow are placed by Squarespace's script, so they are not drawn yet. */
export const LIST_LAYOUTS = ['simple'];
/** Native components that take their look from ONE site-wide look kit part each (LOOK-KIT rows 7-9). */
export const COMPONENT_PART = { accordion: 'native component: accordion', form: 'native component: form', list: 'native component: list', pill: 'native component: pill' };
/** A section is a grid section (blocks) or a native list section (`list`: W5a). */
export const kindOf = (s) => (s?.list ? 'list' : 'grid');
/** What one copy of a unit may change (anything else = REPEAT DRIFT). */
export const COPY_FIELDS = ['words', 'img', 'alt', 'text', 'href', 'items', 'parts'];

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

/** Align of a block on a device ('d' | 'm'): as the list says, else the format's default (a line and a button in the
 *  middle of their rows, as Squarespace makes them; every other block at the top). Design and build use this ONE rule. */
export const alignOf = (b, dev) => b[dev === 'd' ? 'dva' : 'va'] ?? (b.type === 'line' || b.type === 'button' ? 'center' : 'top');

/** A picture's focal point from site.json images (default the middle): { x, y }, 0-1. Design and build use this ONE rule. */
export const focalOf = (site, name) => { const f = site?.images?.[name]?.focal ?? [0.5, 0.5]; return { x: f[0], y: f[1] }; };

/** The site palette's colour names (Squarespace: Site Styles > Colors, five colours; their CSS is --<name>-hsl). A name
 *  outside them (e.g. "transparent") draws NOTHING: a see-through card with padding or a broken gradient (W5a). */
export const PALETTE = ['white', 'black', 'accent', 'lightAccent', 'darkAccent'];

/** A colour of the list (a palette name or #rrggbb) as CSS (the design) and as Squarespace's colour value (the build). */
export const colourCss = (c) => (/^[a-zA-Z][a-zA-Z0-9-]*$/.test(String(c)) ? `hsla(var(--${c}-hsl), 1)` : String(c));

/** A SHAPE'S LINE (owner 4 Dec 2026, Wellness Home: "3 images borders"; the owner's frame method of 26 Nov: a thin
 *  line over a photo = a native shape with NO fill and a stroke; map row shape.stroke, proven 3 Dec 2026).
 *  stroke = { color: palette name | #rrggbb, alpha: 0-1 (default 1), w: px 1-8 }; fill "none" = no fill. */
export const NO_FILL = 'none';
export function strokeFaults(s) {
  if (s == null) return [];
  const f = [];
  if (typeof s !== 'object' || Array.isArray(s)) return ['stroke is { color, alpha, w }'];
  for (const k of Object.keys(s)) if (!['color', 'alpha', 'w'].includes(k)) f.push(`stroke field "${k}" (color, alpha, w)`);
  if (!(/^#[0-9a-fA-F]{6}$/.test(String(s.color)) || PALETTE.includes(String(s.color)))) f.push(`stroke color "${s.color}" (a palette name or #rrggbb)`);
  if (s.alpha != null && !(typeof s.alpha === 'number' && s.alpha >= 0 && s.alpha <= 1)) f.push('stroke alpha is 0-1');
  if (!(Number.isInteger(s.w) && s.w >= 1 && s.w <= 8)) f.push('stroke w is 1-8 px');
  return f;
}
/** The line's colour as CSS (design), with its alpha (pure). */
export function strokeColourCss(s) {
  const a = s.alpha ?? 1;
  if (PALETTE.includes(String(s.color))) return `hsla(var(--${s.color}-hsl), ${a})`;
  const n = parseInt(String(s.color).slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
/** The line in Squarespace's own page data (containerStyles.stroke, as the editor writes it; pure).
 *  nativeColor = recipes/section-parts.mjs nativeColor. */
export function strokeValue(s, nativeColor) {
  const px = (v) => ({ unit: 'px', value: v });
  const color = PALETTE.includes(String(s.color)) ? nativeColor({ palette: s.color, alpha: s.alpha ?? 1 })
    : nativeColor(s.alpha == null || s.alpha === 1 ? s.color : strokeColourCss(s).replace(/\s+/g, ''));
  return { color, dashLength: px(5), gapLength: px(15), linecap: 'square', style: 'solid', thickness: px(s.w) };
}

/** A section's gradient background { angle, stops: ["<colour> <n>%", ...] } as ONE CSS rule on the section's
 *  .section-background (pure). The design (sel = its own section) and the build (sel = the real section id) write the
 *  SAME rule, so the page looks like the design. Squarespace's own Art gradient is not used: it showed ONE flat
 *  colour when written by page data (map row section.background-art, 3 Dec 2026). */
/** A look kit CSS file made LESS-safe for the site's Custom CSS (pure): every colour function that uses var() is
 *  escaped as ~"..." (LESS refuses the WHOLE Custom CSS otherwise; W5, 4 Dec 2026: the list button colour). The design
 *  draws the plain file (a browser does not read ~"..."); the site gets this text. Already escaped parts stay. */
export const lessSafeCss = (css) => lessCalcSafe(String(css).replace(/(~")?\b(hsla?|rgba?)\(((?:[^()]|\([^()]*\))*)\)/g, (m, esc, fn, args) => (esc || !/var\(/.test(args) ? m : `~"${fn}(${args})"`)));
/** The length units LESS would mix in a calc(). */
const CALC_UNITS = /(?:\d|\.)(px|%|r?em|vw|vh|vmin|vmax|ch|ex|cq[whi]|cqmin|cqmax)(?![a-z])/gi;
/** The calc() parts of a CSS text (pure): [{ at, end, text, escaped }] with balanced brackets. */
export function calcParts(css) {
  const s = String(css ?? ''); const out = [];
  for (let i = s.indexOf('calc('); i >= 0; i = s.indexOf('calc(', i + 5)) {
    let depth = 0; let j = i + 4;
    for (; j < s.length; j++) { if (s[j] === '(') depth += 1; else if (s[j] === ')') { depth -= 1; if (depth === 0) break; } }
    out.push({ at: i, end: j + 1, text: s.slice(i, j + 1), escaped: s.slice(Math.max(0, i - 2), i) === '~"' });
  }
  return out;
}
/** Does a calc() mix length units (LESS would work it out itself: "calc((100% - 44px) * 0.3333)" became ~18.7%)? */
export const mixedCalc = (text) => new Set([...String(text).matchAll(CALC_UNITS)].map((m) => m[1])).size > 1;
/** A calc() with mixed units escaped as ~"calc(...)" (pure; Wellness Root & Rise build 6, 11 Dec 2026: LESS turned
 *  "flex: 0 1 calc((100% - 44px) * 0.3333)" into ~18.7%, 5 cards in one row). Already escaped parts stay. */
export function lessCalcSafe(css) {
  let s = String(css ?? '');
  for (const p of calcParts(s).filter((x) => !x.escaped && mixedCalc(x.text)).reverse()) s = `${s.slice(0, p.at)}~"${p.text}"${s.slice(p.end)}`;
  return s;
}
export function gradientCss(sel, g, { less = false } = {}) {
  // less: for the site's Custom CSS, which is LESS: a colour function with var() must be escaped (~"..."), or LESS
  // refuses the WHOLE Custom CSS (3 Dec 2026, zz-w5a: quick.mjs stopped the save before it was tried)
  const col = (c) => { const v = colourCss(c); return less && /var\(/.test(v) ? `~"${v}"` : v; };
  const stops = (g?.stops ?? []).map((st) => { const [c, ...rest] = String(st).trim().split(/\s+/); return [col(c), ...rest].join(' '); });
  return `${sel} .section-background { background-image: linear-gradient(${Number(g?.angle ?? 180)}deg, ${stops.join(', ')}); }`;
}

/** A text card's look (W5a; W1 trial "real-card"): the block's OWN visible background, corners and inner padding (% of
 *  the block width, as Squarespace stores it). -> { fill, radius, pad: { d, m } } with the defaults filled in. */
export const cardOf = (b) => (b?.card ? { fill: b.card.fill, radius: b.card.radius ?? 0, pad: { d: b.card.pad?.d ?? 6, m: b.card.pad?.m ?? b.card.pad?.d ?? 6 } } : null);

/** An accordion answer as Squarespace stores it (one paragraph, as the editor writes it); the design draws the same. */
export const accordionBodyHtml = (body) => `<p style="white-space:pre-wrap;" data-rte-preserve-empty="true">${String(body ?? '')}</p>`;

/** The site list (site.json). file = another path (tests, the full test). */
export function readSite(client, { file = null } = {}) {
  const f = file ?? path.join(layoutDir(client), 'site.json');
  if (!fs.existsSync(f)) throw new Error(`no site list ${path.relative(ROOT, f)} (knowledge/LAYOUT-LIST.md)`);
  const site = readJson(f);
  // the site's 5 colours by name (foundation.json palette, Squarespace's order white, lightAccent, accent, darkAccent,
  // black; site-styles-data.mjs SLOTS): text colours are written BY NAME (work order 6). Not enumerable: never saved.
  const pal = readJson(path.join(layoutDir(client), '..', '..', 'foundation.json'), {})?.palette;
  if (site && Array.isArray(pal) && pal.length === 5) Object.defineProperty(site, '__slots', { value: Object.fromEntries(['white', 'lightAccent', 'accent', 'darkAccent', 'black'].map((n, i) => [n, String(pal[i]).toUpperCase()])), enumerable: false });
  return site;
}
/** ONE NAME FOR BOTH (15 Dec 2026, Northwind live-site page-only builds): grid-design.mjs on page new-<slug> writes
 *  new-<slug>.json, while finish-page.mjs (record) and live-check.mjs strip "new-" and asked for <slug>.json ("no page
 *  list"). -> <page>.json; when it is missing and new-<page>.json is there, that one. */
export function pageListFile(client, page, dir = layoutDir(client)) {
  const f = path.join(dir, `${page}.json`);
  if (fs.existsSync(f) || String(page).startsWith('new-')) return f;
  const alt = path.join(dir, `new-${page}.json`);
  return fs.existsSync(alt) ? alt : f;
}
/** A page list (<page>.json, or new-<page>.json: pageListFile). */
export function readPage(client, page, { file = null } = {}) {
  const f = file ?? pageListFile(client, page);
  if (!fs.existsSync(f)) throw new Error(`no page list ${path.relative(ROOT, f)} (knowledge/LAYOUT-LIST.md)`);
  return readJson(f);
}
/** A short hash of the lists a page is made from (the build remembers it: a changed list = build again). */
export const listHash = (...parts) => crypto.createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 16);

/** A button's native alignment inside its block (4 Dec 2026, Wellness: her mockup's centred hero button): Squarespace's own
 *  setting, proven in the map (button.alignment: value.buttonAlignment with Fit, containerStyles.stretchedToFill false);
 *  none = {} (the site sample's own). Pure. */
export const buttonAlignValue = (align, { fill = null, mfill = null } = {}) => {
  // FILL (root cause 9 Dec 2026, Stacy Services: the approved phone buttons are full width; the list could only say Fit):
  // fill / mfill true = Squarespace's own Fill (map row button.fit-fill: containerStyles.stretchedToFill true); mfill = the
  // phone only (map row block.mobile-design: breakpointOverrides.system_mobile.containerStyles, shown on the phone)
  const v = align ? { buttonAlignment: String(align), containerStyles: { stretchedToFill: false } } : {};
  if (fill === true) v.containerStyles = { ...(v.containerStyles ?? {}), stretchedToFill: true };
  if (mfill === true || (mfill === false && fill === true)) v.breakpointOverrides = { system_mobile: { containerStyles: { stretchedToFill: mfill === true } } };
  return v;
};

/** An image block's native link (4 Dec 2026, Wellness: her mockup's whole photo card opens one page): Squarespace's own
 *  image link, the same value the section recipes write (recipes/section-parts.mjs photo); none = {}. Pure. */
/** A picture's OVERLAY (owner 5 Dec 2026, Wellness Home: "overlay on the 3 images, the option is inside"): Squarespace's own
 *  image overlay (map row image.overlay, proven 3 Dec 2026), black at overlay % (pure). nativeColor = section-parts nativeColor. */
/** No overlay in the list = the overlay switched OFF (19 Dec 2026, samleedesign Home): a new picture is a copy of the site's
 *  sample picture, and this site's sample (from its template hero) had a black 51% multiply overlay ON; "none" sent
 *  nothing, so every built picture would have kept that dark wash. Same shape as the proven ON value. */
export const IMAGE_OVERLAY_OFF = (nativeColor) => ({ imageOverlay: { enabled: false, blendMode: 'normal', color: nativeColor({ palette: 'black', alpha: 0 }) } });
export const imageOverlayValue = (pct, nativeColor, color = null) => (!pct ? IMAGE_OVERLAY_OFF(nativeColor) : { imageOverlay: { enabled: true, blendMode: 'normal', color: color ? nativeColor(`rgba(${[1, 3, 5].map((i) => parseInt(String(color).slice(i, i + 2), 16)).join(',')},${pct / 100})`) : nativeColor({ palette: 'black', alpha: pct / 100 }) } });
/** THE LABEL COLOURS (owner W4B-3 answer A, 5 Dec 2026): a site-wide look kit part made FROM the colour plan: every
 *  small Monospace label (not in a text card: that is the pill) takes its section theme's plan "label" colour.
 *  Squarespace has no Monospace colour of its own (it takes Paragraph 2's). ONE source for the design and the build;
 *  '' without a plan. Pure. */
export const LABEL_PART_HEADING = 'native component: labels - site-wide label colours from the colour plan (owner W4B-3)';
export function labelColoursPart(colours) {
  const pal = colours?.palette ?? {};
  const rules = Object.entries(colours?.themes ?? {}).map(([t, r]) => {
    const c = pal[r?.label]; if (!/^#[0-9a-fA-F]{6}$/.test(String(c))) return null;
    const th = String(t).replace(/[^\w-]/g, ''); const sel = `[data-section-theme="${th}"] .sqs-block-html:not(.sqs-background-enabled) .sqs-html-content pre`;
    return `${sel},\n${sel} * { color: ${String(c).toUpperCase()}; }`;
  }).filter(Boolean);
  return rules.length ? `/* ${LABEL_PART_HEADING} */\n${rules.join('\n')}\n` : '';
}

/** THE CARD-PHOTO GRADIENT (look kit 17, work order 4 W4-B): the photo's top bright, the text area dark, in the overlay
 *  colour (#rrggbb; black when none). ONE definition for the design and the build (pure). */
export function cardGradient(color) {
  const oc = /^#[0-9a-fA-F]{6}$/.test(String(color)) ? [1, 3, 5].map((i) => parseInt(String(color).slice(i, i + 2), 16)).join(',') : '0,0,0';
  return `linear-gradient(180deg,rgba(${oc},.06) 0%,rgba(${oc},.22) 34%,rgba(${oc},.86) 66%,rgba(${oc},.95) 100%)`;
}
/** The built card gradient (W4B-2, 5 Dec 2026): a photo shade in the page's ONE gradient part (a page CSS part that is a
 *  gradient / photo shade is allowed, code-rules.mjs). The block id is unknown before the save, so the photo is found
 *  by its file name inside the page's own section: two selectors (data-src and src), no comma inside :has(). Pure. */
export function cardGradientCss(sectionId, file, color) {
  const stem = path.basename(String(file)).replace(/\.[a-z0-9]+$/i, '').replace(/["\\]/g, '');
  const sel = (a) => `section[data-section-id="${sectionId}"] .fe-block:has(img[${a}*="${stem}"]) .fluid-image-container::after`;
  // opacity 1: Squarespace's own image CSS gives this ::after opacity .1 (zz-w4b-proofs, 5 Dec 2026: the shade showed at 10%)
  return `${sel('data-src')},\n${sel('src')} { content: ""; position: absolute; inset: 0; pointer-events: none; z-index: 1; opacity: 1; border-radius: inherit; background: ${cardGradient(color)}; }`;
}
export const imageLinkValue = (href) => (href ? { imageLink: 'image', linkTo: String(href), newwindow: /^https?:/.test(String(href)) } : {});

/** A PHOTO'S CORNERS (owner 8 Dec 2026, arch / leaf photos: a NATIVE image block + block CSS, "border-radius per
 *  corner"): corners = { d: [tl, tr, br, bl] px at 1440, m: the same at 390 }. One CSS value for a drawing (pure): a
 *  corner smaller on the phone = min(<1440 px>, <the 390 share in vw>), the design's own formula. */
// A corner ROUNDER on the phone than on the desktop (15 Dec 2026, Northwind cards: the photo is clipped square on the
//  desktop card's right side, round on all 4 corners on the phone): the drawing switches at the phone width (767px).
export const cornersCss = (c) => [0, 1, 2, 3].map((i) => { const d = c?.d?.[i] ?? 0; const m = c?.m?.[i] ?? d; return m > d + 1 ? `clamp(${d}px,(768px - 100vw) * 1000,${m}px)` : !d ? '0' : m < d - 1 ? `min(${d}px,${Math.round((m / 390) * 1000) / 10}vw)` : `${d}px`; }).join(' ');
/** The BUILT rules of a photo's corners (pure; LESS-safe: one unit per value, no min()): px at 1440, and below the
 *  width where the design's min() switches (1440 px / the vw share) the vw share: the same corners at every width. */
export function photoCornersRules(sel, c) {
  const P = ['top-left', 'top-right', 'bottom-right', 'bottom-left']; const groups = new Map();
  P.forEach((p, i) => { const d = c?.d?.[i] ?? 0; const m = c?.m?.[i] ?? d; if (!d || m >= d - 1) return; const vw = Math.round((m / 390) * 1000) / 10; const bp = Math.floor(d / (vw / 100)); groups.set(bp, [...(groups.get(bp) ?? []), `border-${p}-radius: ${vw}vw !important;`]); });
  return [`${sel} { ${P.map((p, i) => `border-${p}-radius: ${c?.d?.[i] ?? 0}px !important;`).join(' ')} overflow: hidden !important; }`,
    ...[...groups].sort((a, b) => b[0] - a[0]).map(([bp, decl]) => `@media screen and (max-width: ${bp}px) { ${sel} { ${decl.join(' ')} } }`),
    // (a corner rounder on the phone than on the desktop: the phone value at the phone width, 767px; 15 Dec 2026)
    ...(() => { const up = P.map((p, i) => { const d = c?.d?.[i] ?? 0; const m = c?.m?.[i] ?? d; return m > d + 1 ? `border-${p}-radius: ${m}px !important;` : null; }).filter(Boolean); return up.length ? [`@media screen and (max-width: 767px) { ${sel} { ${up.join(' ')} } }`] : []; })()];
}
/** THE TOOL'S OWN CODE PARTS (owner 8 Dec 2026, arch photos: "a code part only if no native shape fits", every
 *  site): a part the client's look kit does not register comes from squarespace/parts/. */
export const TOOL_CODE_PARTS = { 'round-photo': 'squarespace/parts/round-photo.html' };
/** The file of a code part (the client's look kit first, then the tool's own), or null. */
export const codePartFile = (site, dir, name) => (site?.look?.code?.[name] ? path.join(dir, site.look.code[name]) : TOOL_CODE_PARTS[name] ? path.join(ROOT, TOOL_CODE_PARTS[name]) : null);
/** A code part's text (the client's look kit first, then the tool's own). */
export const codePartText = (site, dir, name) => { const f = codePartFile(site, dir, name); if (!f) throw new Error(`code part "${name}" is not in the look kit (site.json look.code) nor a tool part`); return fs.readFileSync(f, 'utf8'); };
/** A code block's vars (pure): a PHOTO part (a block with "img") gets the picture's address (src: the drawing's file,
 *  the build's library address) and its focal point (focus) from the site list. */
export const codeVars = (b, site, src = null) => (b?.img ? { ...(b.vars ?? {}), src: src ?? site?.images?.[b.img]?.file ?? '', focus: (() => { const f = focalOf(site, b.img); return `${f.x * 100}% ${f.y * 100}%`; })() } : b?.vars ?? null);

/** A code part's html with its block's "vars" filled in ({{name}} in the part = the block's vars.name; work order 6:
 *  ONE part for the 4 step circles, the number in vars, never 4 copies of the same code). Pure. */
export function codeHtml(text, vars = null) {
  // {{name|default}} (root cause 9 Dec 2026, the MassHealth seal: one fixed 168px badge for every page): a part may give a
  // default, e.g. width: {{size|168}}px; a block's vars { size, msize } then set its size on this page
  return String(text ?? '').replace(/\{\{\s*([a-zA-Z][\w-]*)\s*(?:\|\s*([^}]*?)\s*)?\}\}/g, (m, k, dflt) => {
    const val = vars?.[k] ?? dflt;
    if (val == null) throw new Error(`code part: {{${k}}} has no value in the block's "vars"`);
    return String(val).replace(/[<>&"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[ch]);
  });
}

// ---------------------------------------------------------------- the grid's boxes (root causes 9 Dec 2026)
/** A list place's box in CSS px at a page width (pure), as Squarespace's fluid engine draws it (the shell's own CSS:
 *  container = min(max width, width - 2 x gutter), desktop gutter 4vw and 24 columns, phone gutter 6vw and 8 columns,
 *  11px gaps; a desktop row = container x 0.0215, a phone row 24px; line 1 / the last line = the edge columns).
 *  place = [c1, c2, r1, r2]; rows count as their minimum (content can make a row taller). -> { w, h, col, row }. */
export function gridBox(place, width, { phone = width < 768, maxW = 1500, gutter = 4, mgutter = 6, gap = 11 } = {}) {
  if (!Array.isArray(place) || place.length !== 4) return null;
  const cols = phone ? 8 : 24; const container = Math.min(maxW, width - (2 * width * (phone ? mgutter : gutter)) / 100);
  const col = (container - gap * (cols - 1)) / cols; const row = phone ? 24 : container * 0.0215;
  const edge = (width - container) / 2 - gap; // an edge column (line 1-2 or the last two)
  const [c1, c2, r1, r2] = place;
  let w = 0; for (let c = c1; c < c2; c += 1) w += (c === 1 || c === cols + 2 ? edge : col) + (c > c1 ? gap : 0);
  const n = Math.max(0, r2 - r1);
  return { w: Math.round(w * 10) / 10, h: Math.round((n * row + Math.max(0, n - 1) * gap) * 10) / 10, col: Math.round(col * 10) / 10, row: Math.round(row * 10) / 10 };
}
/** The grid's page width and margin from a site's foundation.json spacing (Site Styles: "Page Width (Max)" px, "Site
 *  Margin" vw; Stacy: 1160px and 9.722vw = 140px at 1440); Squarespace's defaults without them (pure). */
export function gridGeometry(foundation) {
  const sp = foundation?.spacing ?? {}; const px = parseFloat(sp['Page Width (Max)']); const vw = /^([\d.]+)vw$/.exec(String(sp['Site Margin'] ?? '').trim());
  return { ...(px > 0 ? { maxW: px } : {}), ...(vw ? { gutter: +vw[1] } : {}) };
}
/** A code part's fixed size (pure): the px width / height of its root element's own rule, desktop and the phone's
 *  (@media max-width <= 767px); null when it has no fixed px size (it fills its block). */
export function codeSizeOf(html) {
  const h = String(html ?? '');
  const root = /<([a-z][\w-]*)\b[^>]*\bclass="([^"]+)"/i.exec(h.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, ''))?.[2]?.trim().split(/\s+/)[0];
  if (!root) return null;
  const css = [...h.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
  const sizeIn = (text) => { const out = {}; for (const r of String(text).matchAll(/([^{}]+)\{([^{}]*)\}/g)) { if (!r[1].split(',').some((s) => s.trim() === `.${root}`)) continue; for (const k of ['width', 'height']) { const m = new RegExp(`(?:^|;|\\s)${k}\\s*:\\s*([\\d.]+)px`).exec(r[2]); if (m) out[k === 'width' ? 'w' : 'h'] = +m[1]; } } return out; };
  let phoneText = ''; let rest = css;
  for (const m of css.matchAll(/@media[^{]*\(\s*max-width\s*:\s*(\d+)px\s*\)[^{]*\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)) { rest = rest.replace(m[0], ''); if (+m[1] <= 767) phoneText += m[2]; }
  const d = sizeIn(rest); if (d.w == null && d.h == null) return null;
  return { root, d, m: { ...d, ...sizeIn(phoneText) } };
}
/** CODE BOX (root cause 9 Dec 2026, the MassHealth seal: a 168px badge in a 4-column block spilled at 1024 / 1280 and
 *  sat in a tall card at 1440): the block must hold the part's fixed size at 1440, 1280, 1024 (desktop place) and 390
 *  (phone place), and be no more than one cell bigger per axis. size = codeSizeOf(...). Pure. */
export const CODE_BOX_WIDTHS = [1440, 1280, 1024, 390];
export function codeBoxFaults(b, size, { at = b?.at ?? '?', widths = CODE_BOX_WIDTHS, geo = {} } = {}) {
  if (!size) return [];
  const out = [];
  for (const W of widths) {
    const phone = W < 768; if (b[phone ? 'mvis' : 'dvis'] === false) continue; const place = phone ? b.m : b.d; const box = gridBox(place, W, { ...geo, phone }); if (!box) continue;
    const want = phone ? size.m : size.d;
    for (const [k, cell, name] of [['w', box.col, 'wide'], ['h', box.row, 'tall']]) {
      const v = want[k]; if (v == null) continue;
      // a taller part makes its rows taller (rows grow with their content): only a part wider than its block spills
      // (a fixed size that fits at 1440 and spills at 1280 / 1024: no column count holds it at every width, as the columns
      // shrink and the part does not; MassHealth seal draft, 9 Dec 2026: the part shrinks with its block)
      if (k === 'w' && v > box[k] + 1) out.push(`${at}: CODE BOX ${W}px: code part "${b.part}" is ${v}px wide, its block ${box[k]}px: it spills (${!phone && W < 1440 ? `a fixed ${v}px part in a desktop block that shrinks with the page: make the part shrink with its block (its root width: min(${v}px, 100%); height: auto; aspect-ratio for a round badge), or ` : 'a bigger block, or '}the part's size for this page in vars, e.g. {{size|${v}}})`);
      else if (k === 'w' && box[k] - v > cell + 11 + 1) out.push(`${at}: CODE BOX ${W}px: code part "${b.part}" is ${v}px ${name}, its block ${box[k]}px: more than one cell bigger (the block draws an empty card around it: size the block to the part)`);
      else if (k === 'h' && box[k] - v > cell + 11 + 1) out.push(`${at}: CODE BOX ${W}px: code part "${b.part}" is ${v}px ${name}, its block ${box[k]}px: more than one row taller (the block draws an empty card around it: size the block to the part)`);
    }
  }
  return out;
}
/** A code part that draws its own background (a filled box / card / circle): its root rule has a background (pure). */
export const codeDrawsBackground = (html) => { const s = codeSizeOf(html); const root = s?.root ?? /class="([^"\s]+)/.exec(String(html ?? ''))?.[1]; if (!root) return false; const css = codeStyleOf(html); return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some((r) => r[1].split(',').some((x) => x.trim() === `.${root}`) && /(?:^|;|\s)background(?:-color|-image)?\s*:\s*(?!none|transparent)/.test(r[2])); };
/** DOUBLE DRAWING (root cause 9 Dec 2026, the seal: a native card shape AND a code part that draws its own round card,
 *  one over the other): a shape whose cells overlap a code block's cells by 80% or more (of the smaller), while the
 *  code part draws a background of its own. drawsBg(part) -> boolean. Pure. */
export function doubleDrawingFaults(blocks, drawsBg) {
  const out = [];
  const cells = (p) => (Array.isArray(p) && p.length === 4 ? Math.max(0, p[1] - p[0]) * Math.max(0, p[3] - p[2]) : 0);
  const over = (a, b) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[2], b[2]));
  for (const c of (blocks ?? []).filter((x) => x.type === 'code')) for (const s of (blocks ?? []).filter((x) => x.type === 'shape')) {
    for (const dev of ['d', 'm']) {
      if (!Array.isArray(c[dev]) || !Array.isArray(s[dev])) continue;
      const small = Math.min(cells(c[dev]), cells(s[dev])); if (!small || over(c[dev], s[dev]) / small < 0.8) continue;
      if (!drawsBg(c.part)) continue;
      out.push(`${c.at ?? '?'}: DOUBLE DRAWING: code part "${c.part}" draws its own background and sits on shape ${s.at ?? '?'} (${dev === 'd' ? 'desktop' : 'phone'}): one drawing only (the code part alone, sized to it; or the shape alone)`);
      break;
    }
  }
  return out;
}
/** The <style> body of a code part, comments and spaces gone (to find the same style twice). Pure. */
export const codeStyleOf = (text) => [...String(text ?? '').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim();

/** The editor's colour span of a list colour (work order 6, owner 8 Dec 2026): a SITE COLOUR NAME (white, lightAccent,
 *  accent, darkAccent, black) = Squarespace's own palette class, no style at all; a #rrggbb = the editor's custom
 *  colour span (only for an extra colour the owner approved: site.json colours.extra, checked by layout-check). */
export const colourSpanOpen = (color) => (PALETTE.includes(String(color)) ? `<span class="sqsrte-text-color--${color}">` : `<span class="sqsrte-text-color--custom" style="color: ${color};">`);

/** The text block's native html: ONE style, its words (inline em / strong / a / br only) OR its list points ("items":
 *  ONE real Squarespace list, <ul data-rte-list="default"><li><p>, map row text.lists; work order 6: never one block per
 *  point), an optional colour. "parts" (look kit T3 / T4, owner 8 Dec 2026: number + title + small text stacked close =
 *  ONE text block): its parts one after the other, each its own paragraph / heading in its own style and colour. */
/** A text html with every style attribute in the one form the list writes ("text-align:center;white-space:pre-wrap;"):
 *  the editor writes the same settings as "text-align: center; white-space: pre-wrap" (pure). The editor also writes
 *  style BEFORE class (`<p style="..." class="sqsrte-small">`, orla Home s3, owner's hand edit 16 Dec 2026): the list's
 *  order is class first, so the pair is put in that order. The editor's "<BR>" is the list's "<br>", and its explicit
 *  "text-align: left" is the list's default (no align) (owner's typed hero, 18 Dec 2026). */
export const normalTextHtml = (h) => String(h ?? '').replace(/<BR\s*\/?>/g, '<br>').replace(/(<(?:h[1-4]|p|pre)) (style="[^"]*") (class="[^"]*")/g, '$1 $3 $2').replace(/\sstyle="([^"]*)"/g, (m, css) => { const d = css.split(';').map((x) => x.trim()).filter(Boolean).map((x) => x.replace(/\s*:\s*/, ':')).filter((x) => x !== 'text-align:left'); return d.length ? ` style="${d.join(';')};"` : m; });
export function textHtml(b) {
  // THE STORED FORM (live read-back, owner Q-P4-LIVE-BACK, 11 Dec 2026; squarespace/live-back.mjs): a text typed in the
  // editor is stored with its own spacing in the style attributes; "stored" keeps that exact html as long as it says
  // the same as the list's own fields (a changed word or style = the list's own html)
  if (typeof b.stored === 'string') { const own = textHtml({ ...b, stored: undefined }); if (normalTextHtml(b.stored) === own) return b.stored; }
  if (Array.isArray(b.parts)) return b.parts.map((p) => textHtml({ style: p.style, words: p.words, color: p.color, align: b.align })).join('');
  // "align": left / center / right = Squarespace's own text alignment (the editor writes it the same way; owner 4 Dec
  // 2026, Wellness: her mockup's centred hero)
  const [o, c] = nativeWrap(b.style, b.align ?? '');
  // a LINK keeps the text's colour only with the colour span INSIDE the <a> (the site's link style colours the <a>:
  // W4B-2, 5 Dec 2026, Wellness pathway cards: the ivory titles were drawn copper)
  const span = (w) => `${colourSpanOpen(b.color)}${w}</span>`;
  const paint = (w) => (b.color ? span(w.replace(/(<a\b[^>]*>)([\s\S]*?)(<\/a>)/gi, (m, a, t, z) => `${a}${span(t)}${z}`)) : w);
  if (Array.isArray(b.items)) return `<${b.ordered ? 'ol' : 'ul'} data-rte-list="default"${b.ordered && b.start > 1 ? ` start="${b.start}"` : ''}>${b.items.map((it) => `<li>${o}${paint(String(it ?? ''))}${c}</li>`).join('')}</${b.ordered ? 'ol' : 'ul'}>`;
  let words = String(b.words ?? '');
  // a Monospace label is typed in capitals; ONLY its words (19 Dec 2026: the whole html was upper-cased, so a link in it
  // became <A HREF="#SUGARING"> and the in-page anchor "sugaring" was never found = LINK lands nowhere)
  if (b.style === 'mono') words = upperText(words);
  // SCALE TEXT (owner 8 Dec 2026, item 16; map row text.scale-text, proven 3 Dec): "scale": true = Squarespace's own
  // Scale text, the one line fills its block width (its script sizes it live; the drawings run the same rule)
  if (b.scale) return `<div class="sqsrte-scaled-text-container"><span class="sqsrte-scaled-text">${o}${paint(words)}${c}</span></div>`;
  return `${o}${paint(words)}${c}`;
}

const add4 = ([c1, c2, r1, r2], [dc, dr]) => [c1 + dc, c2 + dc, r1 + dr, r2 + dr];

/**
 * A unit placed N times. u = { name, blocks: [{ key, type, d, m (RELATIVE to the unit's first cell: column 0, row 0),
 * ... }] }; entry = { unit, at: { d: [c, r], m: [c, r] }, step: { d: [dc, dr], m: [dc, dr] }, copies: [{ <key>: {
 * words | img | alt | text | href | items } }] }. Every copy gets the SAME places inside the unit, sizes, Align,
 * style and look as the first; only the fields of COPY_FIELDS change. Returns { blocks, drift } (drift = a copy that
 * tried to change something else).
 */
export function placeUnit(u, entry) {
  const blocks = []; const drift = [];
  const copies = entry.copies ?? [];
  copies.forEach((copy, i) => {
    for (const [key, ch] of Object.entries(copy ?? {})) {
      if (!u.blocks.some((b) => b.key === key)) drift.push(`unit ${u.name} copy ${i + 1}: no block "${key}" in the unit`);
      for (const f of Object.keys(ch ?? {})) if (!COPY_FIELDS.includes(f)) drift.push(`unit ${u.name} copy ${i + 1} block ${key}: "${f}" may not change in a copy (only ${COPY_FIELDS.join(', ')})`);
    }
    for (const b of u.blocks) {
      const ch = Object.fromEntries(Object.entries(copy?.[b.key] ?? {}).filter(([f]) => COPY_FIELDS.includes(f)));
      blocks.push({
        ...structuredClone(b), ...ch,
        d: add4(b.d, [entry.at.d[0] + i * (entry.step?.d?.[0] ?? 0), entry.at.d[1] + i * (entry.step?.d?.[1] ?? 0)]),
        m: add4(b.m, [entry.at.m[0] + i * (entry.step?.m?.[0] ?? 0), entry.at.m[1] + i * (entry.step?.m?.[1] ?? 0)]),
        unit: u.name, copy: i, unitKey: b.key,
      });
    }
  });
  return { blocks, drift };
}

/** A phone copy (D6.5, the very last choice): the block on desktop only, its twin on phone only. */
function splitPhoneCopy(b) {
  const pc = b.phoneCopy;
  const desk = { ...b, mvis: false }; delete desk.phoneCopy;
  const phone = { ...b, ...pc, dvis: false, twinOf: b.key ?? null, m: pc.m ?? b.m }; delete phone.phoneCopy; delete phone.why;
  phone.phoneCopyWhy = pc.why ?? null;
  desk.phoneCopyWhy = pc.why ?? null;
  return [desk, phone];
}

/**
 * The page list expanded (pure): { page, title, sections: [{ n, theme, background, anchor, rows, gap, blocks }],
 * problems: [] }. pageOf(name) -> another page list of the SAME site (for copyOf). Every block gets an `at` label
 * ("s2 b5" or "s2 card#3.title") used in every message.
 */
export function expandPage(list, site, { pageOf = () => null } = {}) {
  const problems = [];
  const units = site?.units ?? {};
  const sectionsOf = (pl, seen = new Set()) => (pl.sections ?? []).map((s, i) => {
    if (!s.copyOf) return s;
    const key = `${s.copyOf.page}#${s.copyOf.section}`;
    if (seen.has(key)) { problems.push(`section ${i + 1}: copyOf loops (${key})`); return { ...s, blocks: [] }; }
    const other = s.copyOf.page === pl.page ? pl : pageOf(s.copyOf.page);
    if (!other) { problems.push(`section ${i + 1}: copyOf page "${s.copyOf.page}" has no list on this site`); return { ...s, blocks: [] }; }
    const src = sectionsOf(other, new Set([...seen, key]))[s.copyOf.section - 1];
    if (!src) { problems.push(`section ${i + 1}: copyOf ${key}: no such section`); return { ...s, blocks: [] }; }
    const out = { ...structuredClone(src), ...Object.fromEntries(Object.entries(s).filter(([k]) => !['copyOf', 'change'].includes(k))) };
    // the words and pictures that change, by block key (or unit copy: "<unit entry key>#<n>.<block key>")
    for (const [k, ch] of Object.entries(s.change ?? {})) {
      for (const f of Object.keys(ch)) if (!COPY_FIELDS.includes(f)) problems.push(`section ${i + 1} (copy of ${key}) ${k}: "${f}" may not change in a copied section`);
      const m = /^(.+)#(\d+)\.(.+)$/.exec(k);
      if (m) {
        const e = out.blocks.find((b) => b.unit && (b.key ?? b.unit) === m[1]);
        if (!e) { problems.push(`section ${i + 1} (copy of ${key}): no unit "${m[1]}"`); continue; }
        e.copies = structuredClone(e.copies ?? []); e.copies[+m[2] - 1] = { ...(e.copies[+m[2] - 1] ?? {}), [m[3]]: { ...(e.copies[+m[2] - 1]?.[m[3]] ?? {}), ...ch } };
      } else {
        const b = out.blocks.find((x) => x.key === k);
        if (!b) { problems.push(`section ${i + 1} (copy of ${key}): no block "${k}"`); continue; }
        Object.assign(b, Object.fromEntries(Object.entries(ch).filter(([f]) => COPY_FIELDS.includes(f))));
      }
    }
    out.copyOf = s.copyOf;
    return out;
  });
  const sections = sectionsOf(list).map((s, si) => {
    const blocks = [];
    (s.blocks ?? []).forEach((b, bi) => {
      if (b.unit) {
        const u = typeof b.unit === 'string' ? (units[b.unit] ? { name: b.unit, ...units[b.unit] } : null) : { name: b.unit.name ?? b.key ?? `unit${bi + 1}`, ...b.unit };
        if (!u) { problems.push(`section ${si + 1}: unit "${b.unit}" is not in site.json units`); return; }
        if (!b.at?.d || !b.at?.m) { problems.push(`section ${si + 1}: unit ${u.name} needs at.d and at.m`); return; }
        const r = placeUnit(u, b);
        problems.push(...r.drift.map((x) => `section ${si + 1}: REPEAT DRIFT ${x}`));
        for (const x of r.blocks) blocks.push({ ...x, at: `s${si + 1} ${b.key ?? u.name}#${x.copy + 1}.${x.unitKey}`, unitEntry: b.key ?? u.name });
        return;
      }
      const at = `s${si + 1} ${b.key ?? `b${bi + 1}`}`;
      if (b.phoneCopy) { const [d, m] = splitPhoneCopy(b); blocks.push({ ...d, at }, { ...m, at: `${at} (phone copy)` }); return; }
      blocks.push({ ...structuredClone(b), at });
    });
    return { n: si + 1, theme: s.theme ?? null, background: s.background ?? null, anchor: s.anchor ?? null, rows: s.rows ?? null, gap: s.gap ?? 11, copyOf: s.copyOf ?? null, blocks, ...(s.list ? { list: structuredClone(s.list) } : {}), ...(s.divider ? { divider: structuredClone(s.divider) } : {}), ...(s.keep ? { keep: structuredClone(s.keep) } : {}) };
  });
  return { page: list.page, title: list.title ?? list.page, sections, problems };
}

/** Deep merge (pure): a UNDER b (b's leaves win; arrays are leaves). The builder merges a block's "keep" (stored
 *  settings read back from the live page, squarespace/live-back.mjs) under the list's own fields this way. */
export function mergeUnder(a, b) {
  const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(a)) return structuredClone(b);
  if (!obj(b)) return b === undefined ? structuredClone(a) : structuredClone(b);
  const out = structuredClone(a); for (const [k, v] of Object.entries(b)) out[k] = obj(v) && obj(out[k]) ? mergeUnder(out[k], v) : structuredClone(v);
  return out;
}

/** The other page lists of the site, for copyOf (reads data/clients/<id>/design/layout/<page>.json). */
export const pageReader = (client, dir = layoutDir(client)) => (name) => { try { return readJson(path.join(dir, `${name}.json`)); } catch { return null; } };
