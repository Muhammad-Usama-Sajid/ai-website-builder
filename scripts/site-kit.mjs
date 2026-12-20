// THE SITE KIT FIRST (owner 8 Dec 2026, order a): "before any page drawing or build, a kit step sets up the header
// (logo, announcement bar, menu, header button), the text styles, the 3 button styles and the list / accordion / form
// CSS. No page is drawn on a site without its kit." (Seen in the drawings: the header showed "Your Site Title".)
//
//   node scripts/site-kit.mjs plan  <clientId>              design/site-kit.json: what the kit must be, from the approved
//                                                           home design (its header: brand -> title + logo picture, top
//                                                           line -> announcement), layout/site.json (menu, header
//                                                           button, look kit CSS files) and foundation.json (styles)
//   SQSP_SITE_URL=<site> node scripts/site-kit.mjs apply <clientId> [--dry] [--only title,logo,button,styles,css]   sets every part not right yet
//                                                           (title + logo, header button, text + button styles, the
//                                                           look kit CSS), each by the tool's own verified save; then check
//   node scripts/site-kit.mjs check <clientId> [siteUrl]    reads the live site (read only) -> design/site-kit-check.json
//   node scripts/site-kit.mjs gate  <clientId> <page>       exit 1 when a drawing / build of this page must wait for the kit
//
// THE GATE (kitRefusal): grid-design.mjs, design-from-layout.mjs and build-from-layout.mjs refuse a page while the
// site's last kit check did not pass for the CURRENT kit inputs (a changed design header, site.json, foundation.json or
// look kit file needs a new check). Not gated: zz- pages (practice / tests) and sites started before this rule
// (KIT_RULE_AT; e.g. Wellness, owner: "a site keeps its version until the owner moves it").
// Not blocking (listed as notes): the announcement bar (Squarespace locks it on a trial site: Core plan) and the menu
// (pages join the menu when they are switched / published, with the owner's "OK PUBLISH").
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { designDir, layoutDir, listHash, labelColoursPart, lessSafeCss } from '../squarespace/layout-list.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';
import { cssRules } from '../squarespace/code-rules.mjs';
import { SCRIPT_FONT, buttonKindOf } from './design-grid-match.mjs';
import { pageOnlyOf, PAGE_ONLY_WHY, pageKitCssOf, pageListOf } from '../squarespace/live-page-only.mjs';
import { pageBulletsFromDir } from '../squarespace/page-bullets.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** Sites whose first check-version start is older than this were begun before the kit rule (not gated). */
export const KIT_RULE_AT = '2026-12-08T22:00:00.000Z';
export const kitDir = (client) => path.join(designDir(client), 'kit');
export const kitPlanFile = (client) => path.join(designDir(client), 'site-kit.json');
export const kitCheckFile = (client) => path.join(designDir(client), 'site-kit-check.json');
export const kitAppliedFile = (client) => path.join(kitDir(client), 'applied.json');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const sha = (x) => crypto.createHash('sha1').update(x).digest('hex').slice(0, 16);
/** Squarespace's empty title (a new site); never a kit title. */
export const DEFAULT_TITLES = /^(your site title|site title|my site|untitled)$/i;

// ---------------------------------------------------------------- the approved design's header (pure)

// Number entities too (Brightleaf 19 Dec 2026: the brand star "&#10022;" went into the site title as the code itself)
const decode = (s) => String(s).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&#39;|&rsquo;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** The texts of an HTML piece, one per element that holds words (tags removed). */
export const leafTexts = (html) => String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').split(/<[^>]+>/).map((t) => decode(t).replace(/\s+/g, ' ').trim()).filter(Boolean);
/** The brand's NAME for the site title (pure): a word look inside a word joins it ("Bright<em>leaf</em>" = "Brightleaf"),
 *  other parts are apart ("<span>Rosa</span><span>Garden</span>" = "Rosa Garden"); a lone sign at the start or the end
 *  (a star, a dot) is decoration, not the name. */
export const brandName = (html) => decode(String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
  .replace(/<\/?(em|i|b|strong|u|small|sup|sub)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' '))
  .replace(/\s+/g, ' ').trim().replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}.!?)&]+$/u, '').trim();
const classOf = (tag) => (tag.match(/\bclass\s*=\s*"([^"]*)"/i)?.[1] ?? '').trim();
const attr = (tag, n) => tag.match(new RegExp(`\\b${n}\\s*=\\s*"([^"]*)"`, 'i'))?.[1] ?? null;
/** The element that starts at index i of html: { tag, inner, end } (same-name nesting counted). */
function elementAt(html, i) {
  const open = html.slice(i).match(/^<([a-z0-9]+)\b[^>]*>/i); if (!open) return null;
  const name = open[1].toLowerCase(); const rx = new RegExp(`<(/?)${name}\\b[^>]*>`, 'gi'); rx.lastIndex = i + open[0].length;
  let depth = 1; let m;
  while ((m = rx.exec(html))) { depth += m[1] ? -1 : 1; if (!depth) return { tag: open[0], name, inner: html.slice(i + open[0].length, m.index), end: m.index + m[0].length }; }
  return { tag: open[0], name, inner: html.slice(i + open[0].length), end: html.length };
}

/**
 * The header of an approved design page (pure): { brand: { texts, styled, img, selector }, title, announcement, menu,
 * button }. brand = the header's logo link (class brand / logo, else its first link to "/"); styled = it mixes text
 * looks (2+ child elements: a picture logo is needed, a site title has ONE font); announcement = a top line above the
 * header (class topbar / announcement / promo), its texts joined with " | "; menu = the <nav> links; button = a header
 * link with class btn / button / cta outside the nav.
 */
export function headerFromDesign(html) {
  const h = String(html ?? '');
  const hi = h.search(/<header\b/i); if (hi < 0) return null;
  const head = elementAt(h, hi);
  const body = head.inner;
  // brand
  const links = [...body.matchAll(/<a\b[^>]*>/gi)].map((m) => ({ i: m.index, tag: m[0] }));
  const brandAt = links.find((l) => /\b(brand|logo|site-title)\b/i.test(classOf(l.tag))) ?? links.find((l) => attr(l.tag, 'href') === '/');
  let brand = null;
  if (brandAt) {
    const el = elementAt(body, brandAt.i);
    const img = el.inner.match(/<img\b[^>]*>/i)?.[0] ?? null;
    const kids = [...el.inner.matchAll(/<(span|b|strong|em|i|small|div)\b[^>]*>/gi)].length;
    const cls = classOf(brandAt.tag).split(/\s+/).filter(Boolean)[0];
    brand = { texts: leafTexts(el.inner), name: brandName(el.inner), styled: kids >= 2, img: img ? { src: attr(img, 'src'), alt: attr(img, 'alt') } : null, selector: cls ? `header .${cls}` : 'header a[href="/"]' };
  }
  // menu
  const navAt = body.search(/<nav\b/i); const nav = navAt >= 0 ? elementAt(body, navAt) : null;
  const menu = nav ? [...nav.inner.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ title: leafTexts(m[1]).join(' '), href: attr(m[0], 'href') })) : [];
  // header button (outside the nav)
  const outside = nav ? body.slice(0, navAt) + body.slice(navAt + nav.tag.length + nav.inner.length) : body;
  const btn = [...outside.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/gi)].find((m) => /\b(btn|button|cta)\b/i.test(classOf(m[0])));
  // announcement: an element with a top-line class before the header
  const before = h.slice(0, hi);
  const ann = [...before.matchAll(/<(div|aside|section|p)\b[^>]*class="[^"]*\b(topbar|top-bar|announcement|announce|promo|banner-top)\b[^"]*"[^>]*>/gi)].pop();
  const annEl = ann ? elementAt(h, ann.index) : null;
  return {
    brand,
    title: brand ? (brand.img?.alt || brand.name || brand.texts.join(' ')) : null,
    announcement: annEl ? leafTexts(annEl.inner).join(' | ') : null,
    menu,
    button: btn ? { text: leafTexts(btn[1]).join(' '), href: attr(btn[0], 'href') } : null,
  };
}

/** The approved home design (or the first approved design) of a client: design/approved/ first, never a list drawing. */
export function approvedHomeDesign(client) {
  const dir = designDir(client);
  const names = ['free-design-home.html', ...(() => { try { return fs.readdirSync(dir).filter((f) => /^free-design-.+\.html$/.test(f) && !/^free-design-zz-/.test(f)).sort(); } catch { return []; } })()];
  for (const n of names) for (const f of [path.join(dir, 'approved', n), path.join(dir, n)]) {
    let h; try { h = fs.readFileSync(f, 'utf8'); } catch { continue; }
    if (/<meta name="layout-list"/i.test(h) || !/<header\b/i.test(h)) continue;
    return f;
  }
  return null;
}

/** The look kit CSS of a site (the SAME text the build saves: the site.json look files + the label colours part + the
 *  heading script words part of the kit plan). */
export function lookKitText(site, dir) {
  const sw = readJson(path.join(dir, 'site-kit.json'))?.scriptWords ?? null;
  const fd = readJson(path.join(dir, '..', 'foundation.json')) ?? {};
  let files = (site?.look?.css ?? []).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n\n');
  // the script font on another style (e.g. Paragraph 1) is left out: Heading 4 is the script line
  const th = themeBackgrounds(site?.colours);
  const line = scriptLinePart(sw, fd?.fonts?.headings?.font ?? null, fd?.palette, th);
  if (line) for (const h of scriptElsewhere(files, sw)) files = cssParts(files).filter((p) => p.heading !== h).map((p) => p.text).join('\n').replace(/\n{3,}/g, '\n\n');
  const hover = underlinedHoverPart(readJson(path.join(dir, 'site-kit.json'))?.buttons ?? null, files);
  return [files, labelColoursPart(site?.colours), scriptWordsPart(sw, fd?.palette, th, { h3: scriptH3Of(dir) }), line, hover, wordsInsideBoxPart(files)].filter((x) => String(x ?? '').trim()).join('\n\n');
}
/**
 * THE LOOK CSS OF A DRAWING (15 Dec 2026). A normal site: the look kit text (the same the site gets). A LIVE PAGE-ONLY
 * site: the page CSS each new page gets (the design's buttons, label font + colours, hover; squarespace/live-page-only.mjs),
 * scoped to the page shell's own page id (its <body id="collection-...">), so the drawing shows what the built page
 * shows on top of the live styles. No shell yet: the look kit text.
 */
export function drawingLookText(site, dir, page = null) {
  if (!pageOnlyOf(site)) { const bul = page ? drawingBulletsPart(site, dir, page) : ''; return [lookKitText(site, dir), bul].filter(Boolean).join('\n\n'); } // (+ the page's list look, 19 Dec 2026)
  const cid = shellPageId(dir);
  if (!cid) return lookKitText(site, dir);
  // + THE PAGE'S OWN LIST LOOK (15 Dec 2026, squarespace/page-bullets.mjs): page = the drawn page; the same part the build
  // puts into that page's CSS (live-page-only.mjs pageKitCss with the page)
  const bul = page ? pageBulletsFromDir(dir, page) : '';
  return pageKitCssOf({ cid, buttons: readJson(path.join(dir, 'site-kit.json'))?.buttons ?? null, site, foundation: readJson(path.join(dir, '..', 'foundation.json')), lookText: lookKitText(site, dir), extra: bul ? [bul] : [], list: page ? pageListOf(dir, page) : null });
}
/** The drawing shell's own page id (its <body id="collection-...">), or null. */
const shellPageId = (dir) => { try { return /<body\b[^>]*\bid="collection-([0-9a-f]+)"/i.exec(fs.readFileSync(path.join(dir, 'layout', 'shell', 'shell.html'), 'utf8'))?.[1] ?? null; } catch { return null; } };
/** THE PAGE'S LIST LOOK AS THE DRAWING SHOWS IT (15 Dec 2026): a live page-only site's page with a stored list look ->
 *  the bullets part scoped to the drawing shell's page id (as drawingLookText has it); '' otherwise. */
export function drawingBulletsPart(site, dir, page) {
  if (!page) return '';
  // A NORMAL SITE TOO (19 Dec 2026, Brightleaf Home: the design's ✦ list marks + lines between points were measured but
  // only a page-only site drew and saved them; the built list showed plain dots): the same page variant the build puts
  // into the site Custom CSS (build-from-layout.mjs, "native component: bullets - <page>"), scoped to the shell's page id
  if (!pageOnlyOf(site)) { const cid = shellPageId(dir); return pageBulletsFromDir(dir, page, { scope: cid ? `#collection-${cid} #page ` : '#page ' }); } // (#page: never the footer's lists)
  const bul = pageBulletsFromDir(dir, page); const cid = bul ? shellPageId(dir) : null;
  return cid ? pageKitCssOf({ cid, lookText: '', extra: [bul] }) : '';
}
/**
 * WORDS INSIDE THE FIELD BOXES: THE BOX ON THE FIELD'S ROW (14 Dec 2026, orla: "no white boxes live"). A form part
 * that hides the field titles (the words are the placeholders) moves the field to grid row 1, but Squarespace keeps
 * span.form-input-effects (the box layer) on grid row 2 (row 1 = the title): an empty row, a 0px box. Tool rule for
 * EVERY such part: the box layer of the same fields goes to row 1 (no "/" in the grid shorthand: the Custom CSS compiler
 * drops it). Pure: files = the look files' text; '' when no part hides a field title or the fix is there already.
 */
export const WORDS_INSIDE_HEADING = 'form: site-wide - the field box on the field\'s row (words inside)';
const TITLE_HIDDEN = (props) => props.some(([k, v]) => (k === 'display' && /none/.test(v)) || (k === 'visibility' && /hidden/.test(v)) || k === 'clip' || k === 'clip-path')
  || (props.some(([k, v]) => k === 'position' && /absolute/.test(v)) && props.some(([k, v]) => /^(width|height)$/.test(k) && /^\s*[01]px/.test(v)));
export function wordsInsideBoxPart(files = '') {
  const text = String(files ?? '');
  if (/\.form-input-effects(?![-\w])[^{}]*\{[^}]*grid-row-start/.test(text.replace(/\/\*[\s\S]*?\*\//g, ' '))) return '';
  const bases = new Set();
  for (const r of cssRules(text)) {
    if (!TITLE_HIDDEN(r.props.map(([k, v]) => [String(k).toLowerCase(), String(v)]))) continue;
    for (const s of r.selectors) {
      const m = /^(.*\.form-item[\w.-]*)\s*>?\s*(?:label|div|legend)?\.title$/.exec(String(s).trim());
      if (m && /\.sqs-block-(form|newsletter)\b/.test(m[1])) bases.add(m[1].trim());
    }
  }
  if (!bases.size) return '';
  const sel = [...bases].map((b) => `${b} > .form-input-effects`).join(', ');
  return `/* ${WORDS_INSIDE_HEADING} (site kit, 14 Dec 2026: a form part hides the field titles, so the field sits on grid row 1 but Squarespace keeps span.form-input-effects, the box layer, on row 2 = a 0px box; orla: no white boxes live) */\n${sel} { grid-row-start: 1 !important; grid-row-end: span 1 !important; }\n/* end ${WORDS_INSIDE_HEADING} */`;
}
/**
 * THE UNDERLINED TEXT BUTTON KEEPS ITS WORDS ON HOVER (14 Dec 2026, orla The Book gate: the hover sheet showed "About
 * the Book" as a solid red box, words gone). The kit draws an underlined text button as Squarespace's Underline shape
 * with a 1px outline in the words' colour (foundationWithButtons); Squarespace FILLS an outline button with its outline
 * colour on hover = the words' colour. One site-wide hover part per such style (owner-allowed kind "hover",
 * OWNER-PERMISSIONS 10), the same rule orla's hand-made look/text-link-hover.css proved live. Pure: buttons = the
 * kit plan's buttons; files = the look files' text (a style that has its own :hover rule there gets none). '' = none.
 */
export const UNDERLINE_HOVER_HEADING = 'hover: site-wide - the underlined text button keeps its words on hover';
export function underlinedHoverPart(buttons, files = '') {
  const styles = ['primary', 'secondary', 'tertiary'].filter((s) => buttons?.[s]?.kind === 'text' && buttons[s].underline
    && !new RegExp(`\\.sqs-button-element--${s}:hover`).test(String(files ?? '')));
  if (!styles.length) return '';
  // 14 Dec 2026 (alexmorgan hover sheet: "Learn more" contrast 5.2 -> 1.0): Squarespace ALSO turns the words to the
  // fill's partner colour on hover; with the fill cleared the words vanished. The words keep their own style colour.
  const rules = styles.map((s) => `.sqs-button-element--${s}:hover, .sqs-button-element--${s}:focus-visible { background-color: transparent !important; color: var(--${s}ButtonTextColor) !important; opacity: 0.7 !important; }`).join('\n');
  return `/* ${UNDERLINE_HOVER_HEADING} (site kit, 14 Dec 2026: Squarespace fills an outline-style button with its outline colour on hover, and an underlined text button's outline is its words' colour; only the hover, nothing else changed) */\n${rules}\n/* end ${UNDERLINE_HOVER_HEADING} */`;
}
/** The look kit parts left out because Heading 4 is the script line (shown by plan / check; removed from the live CSS). */
export function replacedParts(site, dir) {
  const sw = readJson(path.join(dir, 'site-kit.json'))?.scriptWords ?? null;
  if (!scriptLinePart(sw, readJson(path.join(dir, '..', 'foundation.json'))?.fonts?.headings?.font ?? null)) return [];
  return scriptElsewhere((site?.look?.css ?? []).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n\n'), sw);
}

// INLINE SCRIPT WORDS IN HEADINGS (owner 8 Dec 2026, order c): "the converter recognises a script span inside a heading
// and writes it as an ITALIC word; one site-wide CSS rule makes italic words in headings the script font in the accent
// colour. Editable by the client." (owner-allowed CSS kind "heading script words", knowledge/OWNER-PERMISSIONS.md)
export const SCRIPT_WORDS_HEADING = 'heading script words: site-wide - an italic word in a heading is the script font in the accent colour (owner 8 Dec 2026, order c; the client italicises words in the editor)';
const hex6 = (c) => (Array.isArray(c) ? `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase() : String(c ?? ''));
// NO COLOUR CODES (owner 8 Dec 2026, 1. TEXT: "Never CSS colour codes"): the script colour is written as the NEAREST of
// the site's 5 colours (foundation.json palette, Squarespace's order white, lightAccent, accent, darkAccent, black), so
// his "OK CSS font: <family>" covers the part (approvals.mjs ownerFontComment). Without a palette: the code (needs an OK).
const SLOTS = ['white', 'lightAccent', 'accent', 'darkAccent', 'black'];
const rgbOf = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h ?? '').trim()); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };
/** A colour as CSS (pure): the nearest site colour variable, e.g. hsla(var(--accent-hsl), 1); the code without a palette. */
export function siteColourCss(colour, palette = null) {
  const c = rgbOf(colour); if (!c || !Array.isArray(palette) || palette.length !== 5) return colour;
  const i = nearestSlot(c, palette.map(rgbOf));
  return i >= 0 ? `hsla(var(--${SLOTS[i]}-hsl), 1)` : colour;
}
// THE NEAREST SITE COLOUR, LIGHTNESS FIRST (root cause 9 Dec 2026, Stacy Services: the approved dark wine #6E2A43
// "Call" button became the mid berry by plain RGB distance; the owner reads it as ink). A dark colour (lightness under
// 0.35) picks among the dark site colours, a light one (over 0.75) among the light ones; a coloured site colour of
// another hue (over 60 degrees apart, both with colour) is left out; then the nearest by RGB. Nothing left: plain RGB.
const hslOf = (q) => { const [r, g, b] = q.map((v) => v / 255); const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const l = (mx + mn) / 2; const d = mx - mn;
  if (!d) return [0, 0, l]; const sat = d / (1 - Math.abs(2 * l - 1)); const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, sat, l]; };
export function nearestSlot(c, slots) {
  const dist = (q) => Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]);
  const all = slots.map((q, i) => [q, i]).filter(([q]) => q);
  const [h, sat, l] = hslOf(c);
  const band = (q) => { const L = hslOf(q)[2]; return l < 0.35 ? L < 0.35 : l > 0.75 ? L > 0.75 : true; };
  const hue = (q) => { const [h2, s2] = hslOf(q); if (sat < 0.15 || s2 < 0.15) return true; const dh = Math.abs(h - h2) % 360; return Math.min(dh, 360 - dh) <= 60; };
  const pick = (list) => list.sort((a, b) => dist(a[0]) - dist(b[0]))[0]?.[1];
  return pick(all.filter(([q]) => band(q) && hue(q))) ?? pick(all.filter(([q]) => band(q))) ?? pick([...all]) ?? -1;
}
// THE SCRIPT COLOUR PER THEME (root cause 9 Dec 2026, Stacy Services: the berry script line sat on the dark green hero;
// the kit gave one colour to every theme). On a DARK theme (its background nearer black than white) where the script
// colour is under 3:1, the part names the nearest site colour that IS readable there, as a site colour variable (no
// colour code: his font OK still covers the part). themes = { <section theme>: '#background' } (pure).
const lumOf = (q) => { const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(q[0]) + 0.7152 * f(q[1]) + 0.0722 * f(q[2]); };
const contrastOf = (a, b) => { const [x, y] = [lumOf(a), lumOf(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export function themeColourRules(selectors, colour, palette, themes) {
  const c = rgbOf(colour); if (!c || !Array.isArray(palette) || palette.length !== 5 || !themes) return '';
  const out = [];
  for (const [t, bgHex] of Object.entries(themes)) {
    const bg = rgbOf(bgHex); if (!bg || lumOf(bg) >= 0.179 || contrastOf(c, bg) >= 3) continue;
    const ok = palette.map((p, i) => [rgbOf(p), i]).filter(([q]) => q && contrastOf(q, bg) >= 3);
    if (!ok.length) continue;
    const dist = (q) => Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]);
    const best = ok.sort((a, b) => dist(a[0]) - dist(b[0]))[0];
    const th = String(t).replace(/[^\w-]/g, '');
    out.push(`${selectors.map((x) => `[data-section-theme="${th}"] ${x}`).join(', ')} { color: hsla(var(--${SLOTS[best[1]]}-hsl), 1); }`);
  }
  return out.length ? `${out.join('\n')}\n` : '';
}
/** { <section theme>: '#background' } from a site's colour plan (site.json colours: palette names + themes). Pure. */
export const themeBackgrounds = (colours) => Object.fromEntries(Object.entries(colours?.themes ?? {}).map(([t, r]) => [t, colours?.palette?.[r?.background]]).filter(([, h]) => /^#[0-9a-f]{6}$/i.test(String(h ?? ''))));
/** The one site-wide part (pure): '' without script words. sw = { font, color, ratio }; palette = the site's 5 colours;
 *  themes = { <section theme>: '#background' } (a dark theme gets a readable site colour). */
export function scriptWordsPart(sw, palette = null, themes = null, { h3 = false } = {}) {
  if (!sw?.font) return '';
  const size = sw.ratio && Math.abs(sw.ratio - 1) > 0.05 ? ` font-size: ${sw.ratio}em;` : '';
  // owner Phase 2 item 12 (10 Dec 2026, T9): an italic word in an h3 stays italic (h3 = small card titles), only
  // h1 / h2 / h4 take the script font. h3 = true: the OLD part (h1-h4) of a site begun before it (scriptH3Of)
  const sels = (h3 ? ['h1', 'h2', 'h3', 'h4'] : ['h1', 'h2', 'h4']).map((h) => `.sqs-html-content ${h} em`); const sel = sels.join(', ');
  return `/* ${SCRIPT_WORDS_HEADING} */\n${sel} { font-family: "${sw.font}", cursive; font-style: normal; font-weight: 400;${size}${sw.color ? ` color: ${siteColourCss(hex6(sw.color), palette)};` : ''} }\n${sw.color ? themeColourRules(sels, hex6(sw.color), palette, themes) : ''}`;
}
/** THE OLD SCRIPT WORDS PART STAYS ON AN EXISTING SITE (owner 10 Dec 2026, Q-P2-H3-SCRIPT: "OK for new sites; Wellness
 *  (live) only with his OK for a site-kit run"; the website chat, 11 Dec 2026: the new part made every page of a
 *  delivered site fail its kit check): a site whose check version is from before Phase 2 (v5 or older) keeps the part
 *  with h3; a new site, or one the owner moves to v6+, gets the new part. dir = designDir(client). */
export const SCRIPT_H3_UNTIL = 5;
export function scriptH3Of(dir) { const v = readJson(path.join(dir, '..', 'check-version.json'))?.version; return Number.isInteger(v) && v <= SCRIPT_H3_UNTIL; }
/** The heading script words part of a client's kit plan ('' without one): the drawings show it as the site will. */
export const kitScriptPart = (dir) => { const sw = readJson(path.join(dir, 'site-kit.json'))?.scriptWords ?? null; const fd = readJson(path.join(dir, '..', 'foundation.json')) ?? {}; const th = themeBackgrounds(readJson(path.join(dir, 'layout', 'site.json'))?.colours); return scriptWordsPart(sw, fd?.palette, th, { h3: scriptH3Of(dir) }) + scriptLinePart(sw, fd?.fonts?.headings?.font ?? null, fd?.palette, th); };
/** The heading script words of measured designs (pure): the most used script family in headings, its colour and size. */
export function scriptWordsOf(measured) {
  const seen = new Map(); const lines = [];
  for (const m of measured ?? []) for (const s of m?.sections ?? []) for (const e of s.els ?? []) {
    if (e.kind !== 'text') continue;
    // a whole text in the script font = a script line (owner's roles: Heading 4): its line height and colour
    if (SCRIPT_FONT.test(e.font?.family ?? '')) { lines.push(e); continue; }
    if (!e.scriptWords || !/^h[1-6]$/.test(String(e.tag ?? ''))) continue;
    const k = e.scriptWords.family; const r = seen.get(k) ?? { n: 0, sw: e.scriptWords }; r.n++; seen.set(k, r);
  }
  const best = [...seen.values()].sort((a, b) => b.n - a.n)[0];
  const lf = (() => { const n = new Map(); for (const e of lines) n.set(e.font.family, (n.get(e.font.family) ?? 0) + 1); return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; })();
  const family = best?.sw.family ?? lf; if (!family) return null;
  const same = lines.filter((e) => e.font.family === family);
  const lh = same.map((e) => e.font.lineHeight / (e.font.size || 1)).filter((x) => x > 0).sort((a, b) => a - b);
  const colour = best?.sw.color ?? same[0]?.color ?? null;
  return { font: family.replace(/\b\w/g, (c) => c.toUpperCase()), color: hex6(colour), ratio: best?.sw.ratio ?? 1, line: lh.length ? Math.round(lh[Math.floor(lh.length / 2)] * 100) / 100 : 1.2, words: !!best, lines: same.length };
}

// THE SITE'S THREE BUTTON STYLES FROM THE MEASURED DESIGN (owner 8 Dec 2026: "the order of the three doesn't matter,
// but ALL three looks must be native, no 'Primary + CSS' for a filled look ... Only extra looks beyond three (e.g. light
// pink) use section CSS. The TOOL sets the site's three button styles automatically from the measured design, for
// every site (not by hand in a client file), then re-runs the kit check."). The looks of every approved design are
// counted (a fill by its colour; an outline; a text button); each kind to its own style first (text = Tertiary, the most
// used fill = Primary, outline = Secondary; 15 Dec 2026), a style still empty takes the most used look left.
// The kit applies them as the site's button styles (foundation values + the fill's colour roles, never written into
// foundation.json); the measure maps each button to its style by the same map (design-grid-match.mjs buttonStyleOf).
export const SLOT_NAMES = ['white', 'lightAccent', 'accent', 'darkAccent', 'black'];
const COLOUR_TOL = 40; // design-grid-match.mjs TOL.colour (one look = fills within it)
const SLOT_TOL = 12; // a site colour = one of the 5 within 12 (a light pink is 35 from the paper white: not it)
const rgb3 = (h) => (/^#[0-9A-Fa-f]{6}$/.test(String(h)) ? [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16)) : null);
const cdist = (a, b) => (a && b ? Math.max(...[0, 1, 2].map((i) => Math.abs(a[i] - b[i]))) : 255);
const median = (xs) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const KIND_ORDER = { fill: 0, outline: 1, text: 2 };
/** The button looks of measured designs (pure) -> { primary, secondary, tertiary, extra: [..] } or null; a look =
 *  { kind, colour? (the fill), text (its most used text colour), radius, h, strokeW, count }. palette = the site's 5
 *  colours (foundation.json): a fill of another colour can never be a native style, so it is always an extra look. */
export function buttonLooksOf(measured, { palette = null } = {}) {
  const looks = [];
  for (const m of measured ?? []) for (const s of m?.sections ?? []) for (const e of s.els ?? []) {
    if (e.kind !== 'button') continue;
    const kind = buttonKindOf(e); const fill = kind === 'fill' ? hex6(e.fill) : null;
    let l = looks.find((x) => x.kind === kind && (kind !== 'fill' || cdist(rgb3(x.colour), rgb3(fill)) <= COLOUR_TOL));
    if (!l) { l = { kind, ...(fill ? { colour: fill } : {}), count: 0, at: looks.length, texts: new Map(), radius: [], h: [], strokeW: [], under: 0 }; looks.push(l); }
    l.count++; if (e.underline) l.under++; const t = hex6(e.color); l.texts.set(t, (l.texts.get(t) ?? 0) + 1);
    l.radius.push(e.radius ?? 0); l.h.push(e.h ?? 0); l.strokeW.push(e.strokeW ?? 0);
  }
  if (!looks.length) return null;
  const out = looks.sort((a, b) => b.count - a.count || KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.at - b.at).map((l) => ({
    kind: l.kind, ...(l.colour ? { colour: l.colour } : {}), text: [...l.texts.entries()].sort((a, b) => b[1] - a[1])[0][0],
    radius: Math.round(median(l.radius)), h: Math.round(median(l.h)), ...(l.kind === 'outline' ? { strokeW: median(l.strokeW) || 1, ...(l.texts.size === 1 ? { oneColour: true } : {}) } : {}), ...(l.kind === 'text' && l.under * 2 > l.count ? { underline: true } : {}), count: l.count,
  }));
  const slots = (Array.isArray(palette) ? palette : []).map(rgb3).filter(Boolean);
  const nativeOk = (l) => l.kind !== 'fill' || !slots.length || slots.some((c) => cdist(c, rgb3(l.colour)) <= SLOT_TOL);
  // EACH LOOK TO THE STYLE OF ITS KIND FIRST (15 Dec 2026, Northwind Home: 7 text links outnumbered 2 fills, so the text
  // look became Primary and the fill Tertiary; owner 10 Dec, design-grid-match.mjs buttonStyleOf: a text look is ALWAYS
  // Tertiary): the text look -> Tertiary, the most used fill -> Primary, the outline -> Secondary; a style still empty
  // takes the most used look left (order Primary, Secondary, Tertiary); the rest = extra looks (section CSS)
  const can = out.filter(nativeOk); const slot = { primary: null, secondary: null, tertiary: null };
  const take = (s, l) => { if (l && !slot[s]) { slot[s] = l; can.splice(can.indexOf(l), 1); } };
  take('tertiary', can.find((l) => l.kind === 'text'));
  take('primary', can.find((l) => l.kind === 'fill'));
  take('secondary', can.find((l) => l.kind === 'outline'));
  for (const s of ['primary', 'secondary', 'tertiary']) take(s, can[0]);
  const extra = [...can, ...out.filter((l) => !nativeOk(l))];
  return { ...slot, extra };
}
const UNDERLINE_PAD = { Top: '0.3em', Right: '0em', Bottom: '0.3em', Left: '0em' };
/**
 * The foundation values with the measured button styles (pure; foundation.json itself is never changed). Each style:
 * shape (Pill / Square / Rounded + radius / Underline for a text button), fill, outline width; a FILL style also gets its
 * colour roles (the nearest of the site's 5 colours) in every colour theme whose background is not that colour itself
 * (a role the foundation set for some themes only stays, as that theme's own value). -> { foundation, notes }
 */
export function foundationWithButtons(foundation, buttons, site = {}) {
  if (!foundation || !buttons) return { foundation, notes: [] };
  const f = JSON.parse(JSON.stringify(foundation)); const notes = [];
  const pal = Array.isArray(f.palette) ? f.palette : [];
  const slotOf = (h) => { let best = null; pal.forEach((p, i) => { const d = cdist(rgb3(p), rgb3(h)); if (d <= SLOT_TOL && (!best || d < best.d)) best = { name: SLOT_NAMES[i], d }; }); return best?.name ?? null; };
  const sitePal = site?.colours?.palette ?? {};
  const themeBg = Object.entries(site?.colours?.themes ?? {}).map(([n, t]) => [n, rgb3(sitePal[t.background] ?? t.background)]);
  const boxPad = Object.values(foundation.buttons ?? {}).find((b) => b && b.shape !== 'Underline' && b.padding)?.padding ?? null;
  f.buttons = { ...(f.buttons ?? {}) };
  for (const s of ['primary', 'secondary', 'tertiary']) {
    const l = buttons[s]; if (!l) continue;
    const T = s[0].toUpperCase() + s.slice(1); const old = f.buttons[T] ?? {};
    const shape = l.kind === 'text' ? 'Underline' : l.radius >= l.h / 2 - 1 ? 'Pill' : l.radius <= 1 ? 'Square' : 'Rounded';
    const padding = l.kind === 'text' ? (old.shape === 'Underline' && old.padding ? old.padding : UNDERLINE_PAD) : (old.shape !== 'Underline' && old.padding ? old.padding : boxPad ?? old.padding);
    const { radius: _r, ...keep } = old;
    f.buttons[T] = { ...keep, shape, ...(shape === 'Rounded' ? { radius: l.radius } : {}), fill: l.kind === 'fill' ? 'Fill' : 'No fill', outline: l.kind === 'outline' ? `${l.strokeW ?? 1}px` : l.kind === 'text' && l.underline ? '1px' : '0px', ...(padding ? { padding } : {}) };
    // A TEXT BUTTON'S OWN COLOUR (14 Dec 2026, a red underlined "About the Book" drew in the theme's black): its words
    // colour = the nearest site colour, in every theme whose background is not near that colour (red on red stays the site's)
    if (l.kind === 'text') {
      const tx = slotOf(l.text); if (!tx) { if (l.text) notes.push(`${s}: the text colour ${l.text} is not one of the site's 5 colours: it stays the site's`); continue; }
      const themes = themeBg.length ? themeBg.filter(([, c]) => cdist(c, rgb3(l.text)) > COLOUR_TOL).map(([n]) => n) : null;
      // (an UNDERLINED text button: Squarespace draws the underline as the outline (its width = the outline width, 1px
      // above) in the button's "background" colour, so that colour is the words' colour too)
      f.themeRoles = { ...(f.themeRoles ?? {}) };
      for (const v of [`${s}ButtonTextColor`, ...(l.underline ? [`${s}ButtonBackgroundColor`] : [])]) {
        const cur = f.themeRoles[v];
        if (cur && Array.isArray(cur.themes)) for (const t of cur.themes) f.themeRoles[t] = { [v]: { color: cur.color, alpha: cur.alpha ?? 1 }, ...(f.themeRoles[t] ?? {}) };
        f.themeRoles[v] = { color: tx, alpha: 1, ...(themes ? { themes } : {}) };
      }
      continue;
    }
    // AN OUTLINE BUTTON'S OWN COLOUR (14 Dec 2026, orla In Sync: the red outline buttons drew in the theme's black):
    // Squarespace draws an outline button's frame AND words in the style's "background" colour. Only when every outline
    // of the designs has the same colour (an outline white on dark and ink on light follows the theme: unchanged)
    if (l.kind === 'outline') {
      if (!l.oneColour) continue;
      const oc = slotOf(l.text); if (!oc) { notes.push(`${s}: the outline colour ${l.text} is not one of the site's 5 colours: it stays the site's`); continue; }
      const themes = themeBg.length ? themeBg.filter(([, c]) => cdist(c, rgb3(l.text)) > COLOUR_TOL).map(([n]) => n) : null;
      f.themeRoles = { ...(f.themeRoles ?? {}) };
      const v = `${s}ButtonBackgroundColor`; const cur = f.themeRoles[v];
      if (cur && Array.isArray(cur.themes)) for (const t of cur.themes) f.themeRoles[t] = { [v]: { color: cur.color, alpha: cur.alpha ?? 1 }, ...(f.themeRoles[t] ?? {}) };
      f.themeRoles[v] = { color: oc, alpha: 1, ...(themes ? { themes } : {}) };
      continue;
    }
    if (l.kind !== 'fill') continue;
    const bg = slotOf(l.colour); const tx = slotOf(l.text);
    if (!bg) { notes.push(`${s}: the fill ${l.colour} is not one of the site's 5 colours (foundation palette): its colour stays the site's`); continue; }
    f.themeRoles = { ...(f.themeRoles ?? {}) };
    const themes = themeBg.length ? themeBg.filter(([, c]) => cdist(c, rgb3(l.colour)) > COLOUR_TOL).map(([n]) => n) : null;
    for (const [v, slot] of [[`${s}ButtonBackgroundColor`, bg], [`${s}ButtonTextColor`, tx]]) {
      if (!slot) { notes.push(`${s}: the text colour ${l.text} is not one of the site's 5 colours: it stays the site's`); continue; }
      const cur = f.themeRoles[v];
      if (cur && Array.isArray(cur.themes)) for (const t of cur.themes) f.themeRoles[t] = { [v]: { color: cur.color, alpha: cur.alpha ?? 1 }, ...(f.themeRoles[t] ?? {}) };
      f.themeRoles[v] = { color: slot, alpha: 1, ...(themes ? { themes } : {}) };
    }
  }
  return { foundation: f, notes };
}
/**
 * THE TEXT COLOURS OF EVERY COLOUR THEME FROM THE COLOUR PLAN (13 Dec 2026, alexmorgan Services build: the drawing
 * showed navy headings (site.json colours.themes white.heading = deepNavy) but the site kept Squarespace's own theme
 * rows, so every H1-H3 on white / light was the light blue darkAccent and the blue band's heading navy; the kit wrote
 * only the button roles). Each plan theme's "heading" -> Heading 1-4, "body" -> Paragraph 1-3, as the site slot of that
 * colour (pure). A row the foundation's own "themes" sets stays. -> { foundation, notes }
 */
export function foundationWithThemeText(foundation, site = {}) {
  if (!foundation) return { foundation, notes: [] };
  const plan = site?.colours?.themes ?? {}; const sitePal = site?.colours?.palette ?? {};
  if (!Object.keys(plan).length) return { foundation, notes: [] };
  const f = JSON.parse(JSON.stringify(foundation)); const notes = [];
  const pal = Array.isArray(f.palette) ? f.palette : [];
  const slotOf = (h) => { let best = null; pal.forEach((p, i) => { const d = cdist(rgb3(p), rgb3(h)); if (d <= SLOT_TOL && (!best || d < best.d)) best = { name: SLOT_NAMES[i], d }; }); return best?.name ?? null; };
  f.themes = { ...(f.themes ?? {}) };
  for (const [name, t] of Object.entries(plan)) {
    const rows = {};
    for (const [role, keys] of [['heading', ['Heading 1', 'Heading 2', 'Heading 3', 'Heading 4']], ['body', ['Paragraph 1', 'Paragraph 2', 'Paragraph 3']]]) {
      if (!t?.[role]) continue;
      const hex = sitePal[t[role]] ?? t[role]; const slot = /^#[0-9a-f]{6}$/i.test(String(hex)) ? slotOf(hex) : null;
      if (!slot) { notes.push(`theme ${name}: the ${role} colour ${t[role]} is not one of the site's 5 colours: it stays the site's`); continue; }
      for (const k of keys) rows[k] = slot;
    }
    const own = f.themes[name]?.colours ?? {};
    if (Object.keys(rows).length) f.themes[name] = { ...(f.themes[name] ?? {}), colours: { ...rows, ...own } };
    // THE LINE COLOUR (13 Dec 2026, alexmorgan review sheets: every native line showed Squarespace's own theme line
    // colour; the plan's thin-line colour is often not one of the 5 site colours): the theme's line role
    // (LINE_ROLE) = the site colour + see-through amount that looks the same on the theme's background.
    if (t?.line) {
      const lineHex = sitePal[t.line] ?? t.line; const bgHex = sitePal[t.background] ?? t.background;
      const m = lineMix(rgb3(lineHex), rgb3(bgHex), pal.map(rgb3));
      if (!m) { notes.push(`theme ${name}: the line colour ${t.line} cannot be matched by a site colour: it stays the site's`); continue; }
      const roles = f.themeRoles?.[name] ?? {};
      if (roles[LINE_ROLE] == null) { f.themeRoles = { ...(f.themeRoles ?? {}), [name]: { ...roles, [LINE_ROLE]: { color: SLOT_NAMES[m.slot], alpha: m.alpha } } }; }
      if (m.off > 8) notes.push(`theme ${name}: line ${t.line} = ${SLOT_NAMES[m.slot]} at ${Math.round(m.alpha * 100)}% (${m.off} off)`);
    }
  }
  return { foundation: f, notes };
}
/**
 * THE NATIVE FORM SETTINGS THE FORM PART NEEDS (14 Dec 2026, alexmorgan Contact: every field showed NO box). The
 * site-wide part "native component: form" colours span.form-input-effects-border, the field's box layer. Squarespace
 * draws that layer as a box over the field ONLY when Site Styles > Forms "field-hover-focus" is Opacity / Accent /
 * Scale up (template static.css: .form-field-hover-focus-<x> ... { position: absolute; inset: 0 }); with "Outline" it
 * is an empty inline span (measured live: 1.6 x 24px), so the fields had no box. The React form's submit button also
 * has its OWN colour roles (tweak-form-block-button-*, navy by default), not the primary button's: they follow the
 * primary button roles. Proven: practice site (Solid + Opacity, box shows) and alexmorgan (Outline -> Opacity: box
 * 264 x 59 at 1440, pictures at 1440 + 390). Only when the look kit has a form part; a value the foundation sets that
 * draws the box stays. Pure. -> { foundation, notes }
 */
export const FORM_BOX_HOVER = ['Opacity', 'Accent', 'Scale up'];
export const FORM_BUTTON_ROLES = [
  ['tweak-form-block-button-background-color', 'primaryButtonBackgroundColor'],
  ['tweak-form-block-button-background-color-on-background', 'primaryButtonBackgroundColor'],
  ['tweak-form-block-button-text-color', 'primaryButtonTextColor'],
  ['tweak-form-block-button-text-color-on-background', 'primaryButtonTextColor'],
];
export function foundationWithFormBox(foundation, lookText = '') {
  if (!foundation || !/\/\*\s*native component: form\b/.test(lookText ?? '')) return { foundation, notes: [] };
  const f = JSON.parse(JSON.stringify(foundation)); const notes = [];
  f.forms = { ...(f.forms ?? {}) };
  if (!FORM_BOX_HOVER.includes(f.forms['field-hover-focus'])) {
    if (f.forms['field-hover-focus']) notes.push(`forms: field-hover-focus ${f.forms['field-hover-focus']} draws no field box -> Opacity`);
    f.forms['field-hover-focus'] = 'Opacity';
  }
  if (!f.forms['field-style']) f.forms['field-style'] = 'Solid';
  // the form button roles = the primary button roles (the top-level role with its themes, and each theme's own)
  const roles = f.themeRoles ?? {}; const next = { ...roles };
  for (const [form, prim] of FORM_BUTTON_ROLES) if (roles[prim] && next[form] == null) next[form] = { ...roles[prim] };
  for (const [name, own] of Object.entries(roles)) {
    if (name === 'note' || !own || typeof own !== 'object' || own.color != null) continue;
    const add = {}; for (const [form, prim] of FORM_BUTTON_ROLES) if (own[prim] && own[form] == null) add[form] = { ...own[prim] };
    if (Object.keys(add).length) next[name] = { ...own, ...add };
  }
  if (Object.keys(next).length) f.themeRoles = next;
  return { foundation: f, notes };
}
/** The colour-theme variable of the native line block's colour (each theme's mappings; read from a site's colour document). */
export const LINE_ROLE = 'tweak-line-block-line-color';
/**
 * The site colour + alpha (0.05 steps) that, drawn over `bg`, comes closest to `line` (all [r,g,b]). -> { slot, alpha, off }
 * (off = the largest channel difference) or null. The background's own slot is never chosen (it would be invisible).
 */
export function lineMix(line, bg, slots) {
  if (!line || !bg) return null;
  let best = null;
  slots.forEach((c, i) => {
    if (!c || cdist(c, bg) <= SLOT_TOL) return;
    for (let k = 1; k <= 20; k++) {
      const a = k / 20; const mix = [0, 1, 2].map((j) => Math.round(a * c[j] + (1 - a) * bg[j]));
      const off = cdist(mix, line);
      if (!best || off < best.off) best = { slot: i, alpha: a, off };
    }
  });
  return best;
}
/** The kit's button map of a client (design/site-kit.json "buttons"), for the measure (null = none measured yet). */
export const kitButtons = (client) => readJson(kitPlanFile(client))?.buttons ?? null;
export const kitButtonsIn = (designDirPath) => readJson(path.join(designDirPath, 'site-kit.json'))?.buttons ?? null;

// THE SCRIPT LINE = HEADING 4 (owner 8 Dec 2026, roles: "script line -> Heading 4 or Scale text"; Squarespace has ONE
// heading font for H1-H4, so a script H4 needs one site-wide part; the Stacy chat's site decision 8 Dec 2026). The size
// stays the native H4 size (foundation); a look kit part that put the script font on another style (a paragraph) is
// left out: a lead paragraph (P1) is never script.
export const SCRIPT_LINE_HEADING = 'script line: Heading 4 - site-wide, Heading 4 is the script font (owner 8 Dec 2026 roles: script line = Heading 4; Squarespace has one heading font for H1-H4)';
/** The H4 script part (pure): '' when there is no script font or it is the heading font already. */
export function scriptLinePart(sw, headingFont = null, palette = null, themes = null) {
  if (!sw?.font || String(headingFont ?? '').toLowerCase() === String(sw.font).toLowerCase()) return '';
  return `/* ${SCRIPT_LINE_HEADING} */\n.sqs-html-content h4 { font-family: "${sw.font}", cursive; font-weight: 400; font-style: normal; letter-spacing: 0; line-height: ${sw.line ?? 1.2};${sw.color ? ` color: ${siteColourCss(sw.color, palette)};` : ''} }\n${sw.color ? themeColourRules(['.sqs-html-content h4'], hex6(sw.color), palette, themes) : ''}`;
}
/** Look kit parts that set the script font on a style other than Heading 4 / heading words (pure): their headings. */
export function scriptElsewhere(css, sw) {
  if (!sw?.font) return [];
  const f = String(sw.font).toLowerCase();
  return cssParts(String(css ?? '')).filter((p) => p.heading !== '(no heading)' && p.text.toLowerCase().includes(f) && p.heading !== SCRIPT_LINE_HEADING && p.heading !== SCRIPT_WORDS_HEADING
    && [...p.text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^}]*)\}/g)].some((r) => /font-family/i.test(r[2]) && r[2].toLowerCase().includes(f) && !/\bh4\b|\bh[1-4]\s+em\b/i.test(r[1]))).map((p) => p.heading);
}
/** The part headings of a CSS text (comments that start a line outside any { }). */
export const partHeadings = (css) => cssParts(String(css ?? '')).map((p) => p.heading).filter((h) => h !== '(no heading)');
/** heading -> a hash of the part's text (spaces ignored, LESS-safe as saved): the same part on the site has the same hash. */
export const partHashes = (css) => Object.fromEntries(cssParts(lessSafeCss(String(css ?? ''))).filter((p) => p.heading !== '(no heading)').map((p) => [p.heading, sha(p.text.replace(/\s+/g, ' ').trim())]));

/**
 * The kit plan (pure): from the design header, site.json, the foundation values and the look kit text. A part the
 * inputs do not have is left out (null). The menu and the button come from site.json (the converter's), else the design.
 */
export function kitPlan({ header = null, site = {}, foundation = null, sizes = null, lookText = '', logoFile = null, logoHash = null, logoHeight = null, scriptWords = null, replaced = [], buttons = null, buttonNotes = [] } = {}) {
  const menu = (site?.header?.items ?? header?.menu ?? []).map((m) => ({ title: m.title, href: m.href }));
  const b = site?.header?.button ?? header?.button ?? null;
  const logo = header?.brand && (header.brand.img || header.brand.styled) ? { file: logoFile, hash: logoHash, from: header.brand.img ? 'the design\'s logo picture' : `the design's brand (${header.brand.texts.join(' / ')}): two text looks, a site title has one font`, selector: header.brand.selector } : null;
  const plan = {
    title: header?.title ?? site?.site?.title ?? null,
    logo,
    // THE LOGO HEIGHT (owner via the Stacy chat, 9 Dec 2026: "bigger and clear, NATIVE logo height"): the brand's height
    // in the approved header at 1440 and 390 -> Squarespace's own template tweaks (header-logo-height,
    // header-mobile-logo-max-height; recipes/template-tweak.mjs)
    ...(logo && logoHeight?.d ? { logoHeight: { d: logoHeight.d, ...(logoHeight.m ? { m: logoHeight.m } : {}) } } : {}),
    announcement: header?.announcement ? { text: header.announcement } : null,
    menu,
    button: b?.text ? { text: b.text, href: b.href ?? '/', variant: 'primary' } : null,
    styles: foundation ? { hash: listHash(foundation, sizes ?? null) } : null,
    // the site's 3 button styles = the 3 most used looks of the approved designs (foundation values above include them)
    buttons: buttons ? { ...buttons, ...(buttonNotes.length ? { notes: buttonNotes } : {}) } : null,
    // the script font of heading script words must be a site font (Squarespace loads only the fonts its styles use)
    scriptWords: scriptWords ? { ...scriptWords, siteFont: !!foundation && JSON.stringify(foundation).toLowerCase().includes(String(scriptWords.font).toLowerCase()) } : null,
    css: lookText ? { headings: partHeadings(lookText), parts: partHashes(lookText), hash: listHash(lookText), ...(replaced.length ? { replaced } : {}) } : null,
    // LIVE-SITE PAGE-ONLY (15 Dec 2026, squarespace/live-page-only.mjs): the site's own styles, logo and header stay; the
    // design's look goes into each new page's own CSS
    ...(pageOnlyOf(site) ? { pageOnly: { css: pageOnlyOf(site).css } } : {}),
  };
  return { ...plan, hash: listHash(plan) };
}

/** The kit inputs of a client, read from its files (no browser). */
export function kitInputs(client) {
  const dir = designDir(client);
  const site = readJson(path.join(layoutDir(client), 'site.json'), {});
  const designFile = approvedHomeDesign(client);
  const header = designFile ? headerFromDesign(fs.readFileSync(designFile, 'utf8')) : null;
  const buttons = readJson(kitPlanFile(client))?.buttons ?? null;
  const fb = foundationWithButtons(readJson(path.join(dir, '..', 'foundation.json')), buttons, site);
  const ft = foundationWithThemeText(fb.foundation, site);
  let lookText = ''; try { lookText = lookKitText(site, dir); } catch (e) { throw new Error(`site kit: a look kit file of site.json cannot be read: ${e.message}`); }
  const ff = foundationWithFormBox(ft.foundation, lookText);
  const foundation = ff.foundation; const buttonNotes = [...fb.notes, ...ft.notes, ...ff.notes];
  const sizes = readJson(path.join(dir, '..', 'foundation-status.json'))?.sizes ?? null;
  const logoFile = header?.brand?.img ? path.join(dir, header.brand.img.src) : header?.brand?.styled ? path.join(kitDir(client), 'logo.png') : null;
  const logoHash = logoFile && fs.existsSync(logoFile) ? sha(fs.readFileSync(logoFile)) : null;
  const scriptWords = readJson(kitPlanFile(client))?.scriptWords ?? null;
  const logoHeight = readJson(kitPlanFile(client))?.logoHeight ?? null;
  const replaced = replacedParts(site, dir);
  return { site, designFile, header, foundation, sizes, lookText, logoFile, logoHash, logoHeight, scriptWords, replaced, buttons: buttons ? { primary: buttons.primary, secondary: buttons.secondary, tertiary: buttons.tertiary, extra: buttons.extra ?? [] } : null, buttonNotes };
}

/** The plan of a client from its files (pure apart from reading). */
export function planOf(client) {
  const i = kitInputs(client);
  const p = kitPlan({ ...i, logoFile: i.logoFile ? path.relative(designDir(client), i.logoFile).replace(/\\/g, '/') : null });
  return { ...p, from: i.designFile ? path.relative(designDir(client), i.designFile).replace(/\\/g, '/') : null };
}

// ---------------------------------------------------------------- the live site vs the plan (pure)

/** Squarespace's template tweaks for the site header's logo height (found 9 Dec 2026 on the practice site:
 *  header-logo-height "37px", header-mobile-logo-max-height "30px"; set and read back there, then put back). */
export const LOGO_TWEAKS = { d: 'header-logo-height', m: 'header-mobile-logo-max-height' };
/** The logo heights that differ from the plan (pure): [{ key, tweak, want, live }] (1px is the same). */
export function logoHeightDiffs(want, tweaks) {
  const out = [];
  for (const k of ['d', 'm']) {
    if (!want?.[k]) continue; const live = tweaks?.[LOGO_TWEAKS[k]];
    if (live == null || Math.abs(parseFloat(live) - want[k]) > 1) out.push({ key: k, tweak: LOGO_TWEAKS[k], want: want[k], live: live ?? null });
  }
  return out;
}
/** The brand's height at a width in a measured header (pure): the picture's own height when the brand is a picture of
 *  the design, else the logo picture's height at 1440 scaled by how the brand's box changes at that width. */
export function logoHeightOf({ logoPictureH = null, box1440 = null, boxAt = null } = {}) {
  if (!boxAt?.height) return null;
  if (!logoPictureH || !box1440?.height) return Math.round(boxAt.height);
  return Math.round(logoPictureH * (boxAt.height / box1440.height));
}

/**
 * The kit parts of a live site vs the plan (pure). live = { siteTitle, logoImageId, header: { showButton, buttonVariant,
 * action: { buttonText, href } }, announcement: { enabled, text } | null, stylesDiffs, css } ; applied = the kit's own
 * record (design/kit/applied.json: the logo picture uploaded for this hash); waiting = kit CSS headings that wait for
 * the owner's OK. Returns rows { part, ok, blocking, why }.
 */
export const PAGE_ONLY_PARTS = ['title', 'logo', 'logo height', 'header button', 'header line', 'script font', 'text + button styles', 'look kit CSS', 'look kit CSS (old part)', 'look kit CSS (waits)'];
export function kitRows(plan, live, applied = {}, { waiting = [] } = {}) {
  const live_css = (l) => l.css ?? '';
  const rows = [];
  // LIVE-SITE PAGE-ONLY (15 Dec 2026): every site-wide part is a NOTE (the live site keeps it; never written); the
  // drawings use the live styles (the page shell row stays blocking); the design's look = each new page's own CSS
  const row = (part, ok, why, blocking = true) => rows.push(plan.pageOnly && PAGE_ONLY_PARTS.includes(part)
    ? { part, ok: true, blocking: false, why: `${ok ? '' : 'differs from the design, '}left as the live site has it (${PAGE_ONLY_WHY}${part.startsWith('look kit CSS') || part === 'text + button styles' ? '; the design\'s buttons, labels and hover go into each new page\'s own CSS' : ''}): ${why}`, liveSite: true }
    : { part, ok: !!ok, blocking, why });
  const t = String(live.siteTitle ?? '').trim();
  if (plan.title) row('title', t === plan.title, t === plan.title ? `"${t}"` : `the site title is "${t || '(empty)'}", the design's is "${plan.title}"`);
  else row('title', t && !DEFAULT_TITLES.test(t), t && !DEFAULT_TITLES.test(t) ? `"${t}" (the design names none)` : `the site title is "${t || '(empty)'}" (Squarespace's default): give the site its name`);
  if (plan.logo) {
    const want = applied?.logo?.hash === plan.logo.hash && applied?.logo?.imageId;
    row('logo', !!plan.logo.hash && want && live.logoImageId === applied.logo.imageId,
      !plan.logo.hash ? `no logo picture yet (${plan.logo.file}): run "plan" (it makes it from the design)` : want && live.logoImageId === applied.logo.imageId ? `the kit's logo picture (${plan.logo.file})` : `the live logo is not the kit's logo picture (${plan.logo.file})`);
  }
  if (plan.logoHeight && live.logoTweaks) {
    const r = logoHeightDiffs(plan.logoHeight, live.logoTweaks);
    row('logo height', !r.length, r.length ? `${r.map((x) => `${x.tweak} is ${x.live ?? '(none)'}, the design's ${x.want}px`).join('; ')}` : `${plan.logoHeight.d}px${plan.logoHeight.m ? ` (phone ${plan.logoHeight.m}px)` : ''} (the site header's own logo height)`);
  }
  if (plan.button) {
    const a = live.header?.action ?? {};
    const ok = live.header?.showButton === true && a.buttonText === plan.button.text && a.href === plan.button.href && (live.header?.buttonVariant ?? 'primary') === plan.button.variant;
    row('header button', ok, ok ? `"${a.buttonText}" -> ${a.href} (${plan.button.variant})` : `live: ${live.header?.showButton ? `"${a.buttonText}" -> ${a.href} (${live.header?.buttonVariant})` : 'no button'}; the design: "${plan.button.text}" -> ${plan.button.href} (${plan.button.variant})`);
  }
  // owner's video, 14 Dec 2026: "the header must be separated from the page; it is common sense": a thin line under it
  if (live.header) row('header line', headerLineOk(live.header), headerLineOk(live.header) ? 'a thin line under the header (1px, a site colour, low opacity)' : 'no thin line under the header: the header must stand apart from the page (owner, 14 Dec 2026)');
  if (plan.scriptWords) row('script font', plan.scriptWords.siteFont, plan.scriptWords.siteFont ? `"${plan.scriptWords.font}" (italic words in headings)` : `"${plan.scriptWords.font}" (the design's script words) is not one of the site's fonts: set it as a site font (foundation.json; owner's roles: Heading 4 = the script line)`);
  if (plan.buttons) { const d = (l) => (l ? `${l.kind}${l.colour ? ` ${l.colour}` : ''} (${l.count}x)` : 'none'); row('button styles', true, `primary = ${d(plan.buttons.primary)}, secondary = ${d(plan.buttons.secondary)}, tertiary = ${d(plan.buttons.tertiary)} (the 3 most used looks of the approved designs)${plan.buttons.extra?.length ? `; extra looks by section CSS: ${plan.buttons.extra.map(d).join(', ')}` : ''}${plan.buttons.notes?.length ? `; ${plan.buttons.notes.join('; ')}` : ''}`, false); }
  if (plan.styles) row('text + button styles', live.stylesDiffs === 0, live.stylesDiffs === 0 ? 'the site styles are the foundation values (8 text styles, 3 buttons, colours)' : `${live.stylesDiffs ?? '?'} style value(s) differ from foundation.json`);
  if (plan.css) {
    // a part that waits for the owner's OK (the CSS guard refuses it, no approval yet) is a note, never saved by the kit
    const liveParts = partHashes(live_css(live));
    const waits = plan.css.headings.filter((h) => waiting.includes(h));
    const want = plan.css.headings.filter((h) => !waiting.includes(h));
    const miss = want.filter((h) => !(h in liveParts)); const other = want.filter((h) => h in liveParts && liveParts[h] !== plan.css.parts?.[h]);
    row('look kit CSS', !miss.length && !other.length, miss.length ? `${miss.length} kit part(s) not in the live Custom CSS: ${miss.slice(0, 3).map((h) => `"${h.slice(0, 60)}"`).join(', ')}` : other.length ? `${other.length} kit part(s) differ from the kit files: ${other.slice(0, 3).map((h) => `"${h.slice(0, 60)}"`).join(', ')}` : `${want.length} part(s) (lists, accordion, form, buttons ...)`);
    const old = (plan.css.replaced ?? []).filter((h) => h in liveParts);
    if (old.length) row('look kit CSS (old part)', false, `still live, left out of the kit (Heading 4 is the script line): ${old.map((h) => `"${h.slice(0, 60)}"`).join(', ')}; apply removes it`);
    for (const h of plan.css.replaced ?? []) if (!old.includes(h)) row('look kit CSS (left out)', true, `"${h.slice(0, 70)}": the script font on another style; Heading 4 is the script line`, false);
    for (const h of waits) row('look kit CSS (waits)', false, `"${h.slice(0, 80)}" waits for the owner's OK (board comment "OK CSS <part>"); not saved by the kit`, false);
  }
  if (live.siteCss !== undefined || live.shellCss !== undefined) {
    // the drawings are made inside the page shell: it must show the site's current styles (layout-shell.mjs; apply runs it)
    if (!live.siteCss) row('page shell', true, 'the site style sheet was not found on the home page (not compared)', false);
    else row('page shell', live.shellCss === live.siteCss, !live.shellCss ? 'no page shell with the site style sheet yet (node scripts/layout-shell.mjs <id>; apply makes it)' : live.shellCss === live.siteCss ? 'the drawings use the site\'s current styles' : 'the page shell holds an OLDER style sheet than the site (the styles changed since): the drawings would show old sizes; apply makes the shell again');
  }
  if (plan.announcement) {
    const a = live.announcement;
    const ok = !!a?.enabled && String(a.text ?? '').replace(/\s+/g, ' ').trim() === plan.announcement.text;
    row('announcement bar', ok, ok ? `"${plan.announcement.text}"` : `the design's top line "${plan.announcement.text}": set it in Pages > Website Tools > Announcement Bar (Squarespace locks it on a trial site: it needs the Core plan; a note for the partner)`, false);
  }
  if (plan.menu.length) row('menu', true, `${plan.menu.map((m) => m.title).join(', ')}: the pages join the menu when they are switched / published (owner's "OK PUBLISH")`, false);
  return rows;
}
export const kitOk = (rows) => rows.every((r) => r.ok || !r.blocking);

// ---------------------------------------------------------------- the gate

const firstStart = (rec) => [rec?.startedAt, ...(rec?.history ?? []).map((h) => h.startedAt)].filter(Boolean).sort()[0] ?? null;
/** Why a drawing / build of this page must wait for the site kit (null = it may go on). */
export function kitRefusal(client, page, { check = null, plan = null, version = undefined } = {}) {
  if (/^zz-/.test(String(page ?? ''))) return null;
  const rec = version !== undefined ? version : readJson(path.join(designDir(client), '..', 'check-version.json'));
  const first = firstStart(rec);
  if (first && first < KIT_RULE_AT) return null;
  const c = check ?? readJson(kitCheckFile(client));
  const how = `SQSP_SITE_URL=<site> node scripts/site-kit.mjs apply ${client}`;
  if (!c) return `SITE KIT FIRST (owner 8 Dec 2026): no page is drawn or built on a site without its kit (header, text styles, buttons, list / accordion / form CSS). No kit check yet: ${how}`;
  let p = plan; if (!p) { try { p = planOf(client); } catch (e) { return `SITE KIT FIRST: the kit plan cannot be made: ${e.message}`; } }
  if (c.planHash !== p.hash) return `SITE KIT FIRST: the kit changed since its last check (design header, site.json, foundation.json or a look kit file): ${how}`;
  if (!c.ok) return `SITE KIT FIRST: the last kit check failed (${(c.rows ?? []).filter((r) => !r.ok && r.blocking).map((r) => `${r.part}: ${r.why}`).join('; ')}): ${how}`;
  return null;
}

// ---------------------------------------------------------------- with the browser / the site

/** The INK BOX of a picture (pure): the smallest box holding every pixel whose alpha is over `min` (alpha = one byte per
 *  pixel, row by row, w x h). -> { x, y, w, h } or null (nothing drawn). */
export function trimBox(alpha, w, h, min = 8) {
  let x0 = w; let y0 = h; let x1 = -1; let y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > min) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
/** A box grown by `pad` on every side and kept inside a w x h picture (pure). */
export const padBox = (b, pad, w, h) => { const x = Math.max(0, b.x - pad); const y = Math.max(0, b.y - pad); return { x, y, w: Math.min(w, b.x + b.w + pad) - x, h: Math.min(h, b.y + b.h + pad) - y }; };
/** The room around the brand's own box that the capture takes (pure): a script's ascenders and swashes overflow the
 *  element's box (Stacy, 9 Dec 2026: the top of "Stacy" was cut off), so the capture is the box + its height on each
 *  side (at least 40px), then trimmed to the ink. */
export const captureRoom = (box) => Math.max(40, Math.round(box.height));

/**
 * The logo picture of a styled brand: the design's brand element alone, transparent, at 2x (design/kit/logo.png).
 * THE INK, NOT THE BOX (owner via the Stacy chat, 9 Dec 2026: "bigger and clear"; the script's ascenders and swash were
 * clipped because the picture was the element's own box): every other element hidden, no clipping on its parents, a
 * capture of the box + room on every side (captureRoom), then trimmed to the drawn pixels (trimBox) + a little
 * transparent space (padBox, 4px at 1x). -> { width, height } of the ink at 1x (CSS px).
 */
async function renderLogo(designFile, selector, out, { cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', scale = 2, margin = 4 } = {}) {
  const { chromium } = await import('playwright-core'); const { pathToFileURL } = await import('node:url');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  try { return await logoPictureIn(browser, pathToFileURL(designFile).href, selector, out, { scale, margin }); } finally { await browser.close().catch(() => {}); }
}
/** renderLogo with a given browser (the browser test uses it): its own 2x context (a raw CDP scale override made
 *  Playwright's clip sizes wrong), closed after. */
export async function logoPictureIn(browser, url, selector, out, { scale = 2, margin = 4 } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: scale });
  try { return await logoPictureTab(await ctx.newPage(), url, selector, out, { scale, margin }); } finally { await ctx.close().catch(() => {}); }
}
async function logoPictureTab(tab, url, selector, out, { scale, margin }) {
  await tab.goto(url, { waitUntil: 'load', timeout: 60000 });
  await tab.evaluate(() => document.fonts?.ready);
  const el = tab.locator(selector).first();
  await el.scrollIntoViewIfNeeded({ timeout: 15000 }).catch(() => {});
  await tab.addStyleTag({ content: `html,body,body *{background:transparent!important;box-shadow:none!important;overflow:visible!important;clip-path:none!important}body *{visibility:hidden!important}${selector},${selector} *{visibility:visible!important}` });
  const box = await el.boundingBox({ timeout: 15000 });
  const vp = await tab.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  const room = captureRoom(box);
  const clip = { x: Math.max(0, box.x - room), y: Math.max(0, box.y - room) }; clip.width = Math.min(vp.w, box.x + box.width + room) - clip.x; clip.height = Math.min(vp.h, box.y + box.height + room) - clip.y;
  const png = await tab.screenshot({ clip, omitBackground: true, type: 'png', fullPage: true });
  // trimmed in the browser's own decoder (no picture library in the tool)
  const res = await tab.evaluate(async ({ b64, trimSrc, padSrc, pad }) => {
    const trim = new Function(`return (${trimSrc})`)(); const padB = new Function(`return (${padSrc})`)();
    const im = new Image(); im.src = `data:image/png;base64,${b64}`; await im.decode();
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; const a = new Uint8Array(c.width * c.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
    const ink = trim(a, c.width, c.height); if (!ink) return null;
    const b = padB(ink, pad, c.width, c.height);
    const o = document.createElement('canvas'); o.width = b.w; o.height = b.h; o.getContext('2d').drawImage(c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    return { b64: o.toDataURL('image/png').split(',')[1], ink, w: c.width, h: c.height, out: b };
  }, { b64: png.toString('base64'), trimSrc: trimBox.toString(), padSrc: padBox.toString(), pad: Math.round(margin * scale) });
  if (!res) throw new Error(`the logo "${selector}" drew nothing`);
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, Buffer.from(res.b64, 'base64'));
  return { width: Math.round(res.out.w / scale), height: Math.round(res.out.h / scale), ink: res.ink, capture: { w: res.w, h: res.h } };
}

/** The brand's box in the approved design at 1440 and 390 (the shared browser): { 1440: { width, height }, 390: ... }. */
async function brandBoxes(designFile, selector, { cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' } = {}) {
  const { chromium } = await import('playwright-core'); const { pathToFileURL } = await import('node:url');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 }); const out = {};
  try {
    for (const w of [1440, 390]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 } });
      try {
        const tab = await ctx.newPage(); await tab.goto(pathToFileURL(designFile).href, { waitUntil: 'load', timeout: 60000 }); await tab.evaluate(() => document.fonts?.ready);
        const b = await tab.locator(selector).first().boundingBox({ timeout: 15000 }); out[w] = b ? { width: Math.round(b.width), height: Math.round(b.height) } : null;
      } finally { await ctx.close().catch(() => {}); }
    }
  } finally { await browser.close().catch(() => {}); }
  return out;
}

/** The heading script words and the button looks of every approved design of a client (measured at 1440 in the shared browser). */
async function measureApproved(client, { log = console.log, cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' } = {}) {
  const dir = designDir(client);
  const files = (() => { try { return fs.readdirSync(dir).filter((f) => /^free-design-.+\.html$/.test(f) && !/^free-design-zz-/.test(f)); } catch { return []; } })()
    .map((n) => [path.join(dir, 'approved', n), path.join(dir, n)].find((f) => { try { return !/<meta name="layout-list"/i.test(fs.readFileSync(f, 'utf8')); } catch { return false; } })).filter(Boolean);
  if (!files.length) return { scriptWords: null, buttons: null };
  const { chromium } = await import('playwright-core'); const { measureFile } = await import('./design-grid-match.mjs');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 }); const tab = await browser.contexts()[0].newPage();
  try {
    const measured = []; for (const f of files) measured.push((await measureFile(tab, f, { widths: [1440] }))[1440]);
    const sw = scriptWordsOf(measured);
    log(sw ? `heading script words: ${sw.font} ${sw.color}${sw.ratio !== 1 ? ` (${sw.ratio}em)` : ''} (italic words in headings; ${files.length} approved design(s))` : 'heading script words: none in the approved designs');
    const buttons = buttonLooksOf(measured, { palette: readJson(path.join(dir, '..', 'foundation.json'))?.palette ?? null });
    const d = (l) => (l ? `${l.kind}${l.colour ? ` ${l.colour}` : ''} (${l.count}x)` : 'none');
    log(buttons ? `button styles: primary = ${d(buttons.primary)}, secondary = ${d(buttons.secondary)}, tertiary = ${d(buttons.tertiary)}${buttons.extra.length ? `; extra looks (section CSS): ${buttons.extra.map(d).join(', ')}` : ''}` : 'button styles: no buttons in the approved designs');
    return { scriptWords: sw, buttons };
  } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
}

/** plan: design/site-kit.json (+ the logo picture made from the design when the brand needs one). */
export async function makePlan(client, { log = console.log } = {}) {
  const i = kitInputs(client);
  if (!i.designFile) log('site kit: no approved design with a <header> (design/approved/ or design/free-design-*.html): title / logo / announcement unknown');
  let logoSize = null;
  if (i.header?.brand?.styled && !i.header.brand.img) { logoSize = await renderLogo(i.designFile, i.header.brand.selector, i.logoFile); log(`logo picture: ${path.relative(ROOT, i.logoFile)} (${logoSize.width} x ${logoSize.height}px at 1440, made at 2x from ${i.header.brand.selector})`); }
  // the heading script words (order c) and the button looks (the site's 3 button styles) of the approved designs:
  // measured, kept in the plan (the kit CSS part and the button styles are made from them)
  const { scriptWords, buttons } = await measureApproved(client, { log });
  // the logo height at 1440 and 390 (the site header's own setting; logoHeightOf)
  let logoHeight = null;
  if (i.designFile && i.header?.brand && (i.header.brand.img || i.header.brand.styled)) {
    try {
      const b = await brandBoxes(i.designFile, i.header.brand.selector);
      const pic = i.header.brand.img ? null : logoSize?.height ?? null;
      logoHeight = { d: logoHeightOf({ logoPictureH: pic, box1440: b[1440], boxAt: b[1440] }), m: logoHeightOf({ logoPictureH: pic, box1440: b[1440], boxAt: b[390] }) };
      log(`logo height: ${logoHeight.d}px at 1440, ${logoHeight.m ?? '?'}px at 390 (the approved header)`);
    } catch (e) { log(`logo height: not measured (${String(e.message ?? e).split(String.fromCharCode(10))[0]})`); }
  }
  fs.writeFileSync(kitPlanFile(client), `${JSON.stringify({ ...(readJson(kitPlanFile(client)) ?? {}), scriptWords, buttons, logoHeight }, null, 1)}\n`);
  const plan = { about: 'THE SITE KIT (scripts/site-kit.mjs): set before any page is drawn or built (owner 8 Dec 2026)', ...planOf(client), ...(logoSize ? { logoSize } : {}) };
  fs.writeFileSync(kitPlanFile(client), `${JSON.stringify(plan, null, 1)}\n`);
  log(`site kit plan: ${path.relative(ROOT, kitPlanFile(client))}`);
  log(`  title "${plan.title}"; logo ${plan.logo ? plan.logo.file : 'none (the title in the heading font)'}; button ${plan.button ? `"${plan.button.text}" -> ${plan.button.href}` : 'none'}; menu ${plan.menu.map((m) => m.title).join(', ') || 'none'}; announcement ${plan.announcement ? `"${plan.announcement.text}"` : 'none'}; styles ${plan.styles ? 'foundation.json' : 'NONE (no foundation.json)'}; CSS ${plan.css?.headings.length ?? 0} part(s)`);
  return plan;
}

/** The announcement bar of a site page's HTML (its SQUARESPACE_CONTEXT): { enabled, text } or null (unknown).
 *  Not set = an empty object (seen 8 Dec 2026); a set bar's fields are a GUESS (text = its words, style 1 = off). */
export function announcementOf(html) {
  const s = String(html ?? ''); const i = s.indexOf('Static.SQUARESPACE_CONTEXT'); if (i < 0) return null;
  const a = s.indexOf('{', i); const e = s.indexOf('};', a);
  let w; try { w = JSON.parse(s.slice(a, e + 1)).websiteSettings?.announcementBarSettings; } catch { return null; }
  if (!w) return null;
  const text = leafTexts(w.text ?? '').join(' ');
  return { enabled: !!text && w.style !== 1, text };
}

/** The site's own style sheet of a page (pure): its versioned site.css path (a new version after every style change),
 *  or null. The page shell of the drawings (scripts/layout-shell.mjs) holds the version it was made with. */
export const siteCssOf = (html) => /versioned-site-css\/[^"'?\s]+?\/site\.css/.exec(String(html ?? ''))?.[0] ?? null;

/** The live kit parts (read only): one editor tab of the shared browser. */
export async function readLive(siteUrl, client, { log = console.log } = {}) {
  const S = await import('../squarespace/site-styles-data.mjs');
  const { readIdentity } = await import('../squarespace/site-identity-data.mjs');
  const { readHeaderFooter } = await import('../squarespace/header-footer-data.mjs');
  const quiet = () => {};
  const id = await readIdentity(siteUrl, { log: quiet });
  const hf = await readHeaderFooter(siteUrl, { log: quiet });
  const { foundation, sizes } = kitInputs(client);
  let stylesDiffs = null;
  if (foundation) { const r = await S.applySiteStyles(siteUrl, foundation, { dry: true, sizes, log: quiet }); stylesDiffs = ['styles', 'fonts', 'colors'].reduce((a, k) => a + (r[k]?.diffs?.length ?? 0), 0); }
  const { css, announcement, siteCss } = await S.withSite(siteUrl, async ({ api }) => {
    const c = await S.getCustomCss(api);
    const home = await api('/');
    const a = announcementOf(home.text);
    return { css: c.css, announcement: a, siteCss: siteCssOf(home.text) };
  }, { log: quiet });
  // THE PAGE SHELL (8 Dec 2026, Stacy Services: the drawing used the shell's OLD site.css, P1 46px instead of the kit's
  // 19px, so its rows grew and texts slid under the photos): the shell must hold the site's CURRENT style sheet
  let shellCss = null; try { shellCss = siteCssOf(fs.readFileSync(path.join(layoutDir(client), 'shell', 'shell.html'), 'utf8')); } catch { /* no shell yet */ }
  let logoTweaks = null;
  try {
    const { READ } = await import('../squarespace/recipes/template-tweak.mjs');
    logoTweaks = await S.withSite(siteUrl, async ({ api }) => { const r = await api(READ); const tv = JSON.parse(r.text).tweakValues ?? {}; return Object.fromEntries(Object.values(LOGO_TWEAKS).map((k) => [k, tv[k] ?? null])); }, { log: quiet });
  } catch (e) { log(`logo height: the template tweaks could not be read (${String(e.message ?? e).split(String.fromCharCode(10))[0]})`); }
  return { siteTitle: id.siteTitle, logoImageId: id.logoImageId, header: hf?.header ?? hf, stylesDiffs, css, announcement, siteCss, shellCss, logoTweaks };
}

/** The kit CSS parts that wait for the owner's OK: the build's CSS guard refuses them and no approval (the approved-
 *  design snapshot / his board comment "OK CSS <part>") lets them pass. */
export async function waitingParts(client, lookText = kitInputs(client).lookText) {
  const { cssAddCheck } = await import('../squarespace/recipes/native-component-css.mjs');
  const { cssPartsApproval } = await import('../squarespace/approvals.mjs');
  const add = lessSafeCss(lookText);
  const out = [];
  for (const p of cssAddCheck(add, { cssParts, existing: null }).parts.filter((x) => !x.ok)) {
    const text = cssParts(add).find((x) => x.heading === p.heading)?.text ?? '';
    if (!cssPartsApproval([{ heading: p.heading, text }], { client, commentId: null }).ok) out.push(p.heading);
  }
  return out;
}

/** check: the live site vs the plan -> design/site-kit-check.json. */
export async function checkKit(client, siteUrl, { log = console.log } = {}) {
  const plan = planOf(client);
  const live = await readLive(siteUrl, client, { log });
  const rows = kitRows(plan, live, readJson(kitAppliedFile(client), {}), { waiting: await waitingParts(client) });
  const rec = { ok: kitOk(rows), planHash: plan.hash, site: siteUrl, at: new Date().toISOString(), rows };
  fs.writeFileSync(kitCheckFile(client), `${JSON.stringify(rec, null, 1)}\n`);
  for (const r of rows) log(`  ${r.ok ? 'ok  ' : r.blocking ? 'FAIL' : 'note'} ${r.part}: ${r.why}`);
  log(`SITE KIT ${rec.ok ? 'PASSED' : 'FAILED'} (${path.relative(ROOT, kitCheckFile(client))})`);
  return rec;
}

/** apply: every kit part that is not right yet, each by the tool's own verified save; then the check. */
/** The header's thin bottom line (owner's video 14 Dec 2026; proven on the practice site the same day). */
export const HEADER_LINE = { enabled: true, position: 'bottom', thickness: { unit: 'px', value: 1 }, color: { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'accent', alphaModifier: 0.2 } } };
export const headerLineOk = (h) => !!(h?.borderOptions?.enabled && h.borderOptions.position === 'bottom' && (h.borderOptions.thickness?.value ?? 9) <= 2);
export const KIT_PARTS = { title: 'title', logo: 'logo', logoHeight: 'logo height', button: 'header button', headerLine: 'header line', styles: 'text + button styles', css: 'look kit CSS', shell: 'page shell' };
export async function applyKit(client, siteUrl, { dry = false, only = null, log = console.log } = {}) {
  if (!fs.existsSync(kitPlanFile(client))) await makePlan(client, { log });
  const plan = planOf(client);
  const applied = readJson(kitAppliedFile(client), {});
  const live = await readLive(siteUrl, client, { log });
  const rows = kitRows(plan, live, applied, { waiting: await waitingParts(client) });
  const allow = only ? new Set(only.map((k) => { if (!KIT_PARTS[k]) throw new Error(`--only: no kit part "${k}" (${Object.keys(KIT_PARTS).join(', ')})`); return KIT_PARTS[k]; })) : null;
  // LIVE-SITE PAGE-ONLY: a site-wide part is never written (asked by --only or not); only the page shell is made
  if (plan.pageOnly && allow) { const site = [...allow].filter((p) => PAGE_ONLY_PARTS.includes(p)); if (site.length) throw new Error(`REFUSED: ${site.join(', ')}: ${PAGE_ONLY_WHY}; the site-wide parts stay as the live site has them`); }
  const bad = new Set(rows.filter((r) => !r.ok && r.blocking && (!allow || allow.has(r.part)) && !(plan.pageOnly && PAGE_ONLY_PARTS.includes(r.part))).map((r) => r.part));
  if (plan.pageOnly) log(`site kit: ${PAGE_ONLY_WHY}: Site Styles, logo, header and the site CSS are left as they are; only the page shell is checked / made`);
  const save = (x) => { if (!dry) { fs.mkdirSync(kitDir(client), { recursive: true }); fs.writeFileSync(kitAppliedFile(client), `${JSON.stringify({ ...readJson(kitAppliedFile(client), {}), ...x, site: siteUrl }, null, 1)}\n`); } };
  if (bad.has('title') || bad.has('logo')) {
    const { setIdentity } = await import('../squarespace/site-identity-data.mjs');
    let logoImageId;
    if (bad.has('logo') && plan.logo?.hash) {
      const file = path.join(designDir(client), plan.logo.file);
      if (dry) log(`logo: would upload ${path.relative(ROOT, file)}`);
      else { const { uploadImage } = await import('../squarespace/upload-image-data.mjs'); const u = await uploadImage(siteUrl, file, { log }); logoImageId = u.imageId; save({ logo: { hash: plan.logo.hash, imageId: u.imageId } }); }
    }
    if (plan.title || logoImageId) await setIdentity(siteUrl, { siteTitle: bad.has('title') ? plan.title ?? undefined : undefined, logoImageId, dry, log });
  }
  if (bad.has('logo height')) {
    // each height by the recipe's own one-value save (backup, read back, put back on any other difference)
    const { tweakJob } = await import('../squarespace/recipes/template-tweak.mjs'); const S = await import('../squarespace/site-styles-data.mjs');
    for (const d of logoHeightDiffs(plan.logoHeight, live.logoTweaks)) {
      if (live.logoTweaks?.[d.tweak] == null) { log(`logo height: the site has no "${d.tweak}" tweak: not set (tell the owner)`); continue; }
      const r = await S.withSite(siteUrl, ({ api }) => tweakJob({ api, site: siteUrl, cmd: 'set', name: d.tweak, value: String(d.want), expect: live.logoTweaks[d.tweak], dry, log }), { log });
      if (r.ok === false) throw new Error(`logo height: ${d.tweak} was not saved as asked (the backup values were put back)`);
    }
  }
  if (bad.has('header button')) { const { setHeader } = await import('../squarespace/header-footer-data.mjs'); await setHeader(siteUrl, { buttonText: plan.button.text, buttonHref: plan.button.href, showButton: true, buttonVariant: plan.button.variant, dry, log }); }
  if (bad.has('header line')) { const { setHeader } = await import('../squarespace/header-footer-data.mjs'); await setHeader(siteUrl, { patch: { borderOptions: HEADER_LINE }, dry, log }); }
  if (bad.has('text + button styles')) { const S = await import('../squarespace/site-styles-data.mjs'); const { foundation, sizes } = kitInputs(client); await S.applySiteStyles(siteUrl, foundation, { dry, sizes, log }); }
  if (bad.has('look kit CSS')) await saveKitCss(client, siteUrl, { dry, log });
  // the styles or the CSS changed (a new site.css), or the shell is old: the page shell again, so drawings show them
  if (bad.has('text + button styles') || bad.has('look kit CSS') || bad.has('page shell')) {
    if (dry) log('page shell: would be made again (scripts/layout-shell.mjs)');
    else { const { captureShell } = await import('./layout-shell.mjs'); await captureShell(client, { log }); }
  }
  if (dry) { log('dry run: nothing saved'); return { rows }; }
  return checkKit(client, siteUrl, { log });
}

/** The look kit CSS saved site-wide: each kit part REPLACES the part of the same heading (never a copy), the same CSS
 *  guard as a build job (recipes/native-component-css.mjs cssAddCheck: owner-allowed kinds / native components /
 *  buttons; a refused part needs the owner's OK), then the build's record (build/site.json look) so the build does not
 *  save it again. */
export async function saveKitCss(client, siteUrl, { dry = false, log = console.log } = {}) {
  const S = await import('../squarespace/site-styles-data.mjs');
  const { cssParts, removeParts } = await import('../squarespace/css-parts.mjs');
  const { partHeadingRx } = await import('../squarespace/code-rules.mjs');
  const { lookText } = kitInputs(client);
  const waiting = await waitingParts(client, lookText);
  // a part that waits for the owner's OK is left out (an old copy of it on the site stays as it is)
  const add = lessSafeCss(waiting.length ? removeParts(lookText, waiting.map(partHeadingRx)).css : lookText);
  for (const h of waiting) log(`site kit CSS: "${h.slice(0, 80)}" waits for the owner's OK: not saved`);
  const heads = cssParts(add).filter((p) => p.heading !== '(no heading)').map((p) => p.heading);
  const gone = replacedParts(kitInputs(client).site, designDir(client));
  const edit = (cur) => { let c = cur; for (const h of [...heads, ...gone]) c = removeParts(c, partHeadingRx(h)).css; return `${c.replace(/\s+$/, '')}${c.trim() ? '\n\n' : ''}${add.trim()}\n`; };
  if (!dry) await S.writeGuard(siteUrl);
  await S.withSite(siteUrl, async ({ api }) => {
    const { css } = await S.getCustomCss(api);
    const next = edit(css);
    log(`site kit CSS: ${heads.length} part(s); custom CSS ${css.length} -> ${next.length} characters${next === css ? ' (no change)' : ''}${dry ? ' (dry run: nothing saved)' : ''}`);
    if (dry || next === css) return;
    const r = await S.saveCustomCss(api, siteUrl, next, { log, rebase: edit });
    const p = await S.compiledCssProblems(api);
    log(`saved: read back as sent (version ${r.versionBefore} -> ${r.versionAfter}); compiled: ${p ?? 'no LESS errors'}`);
    if (p && /^LESS/.test(p)) throw new Error(`site kit CSS: the compiled CSS has errors: ${p}`);
  }, { log });
  if (dry) return;
  const hash = listHash(lookText);
  fs.mkdirSync(kitDir(client), { recursive: true });
  const bf = path.join(layoutDir(client), 'build', 'site.json');
  fs.mkdirSync(path.dirname(bf), { recursive: true });
  fs.writeFileSync(bf, JSON.stringify({ ...readJson(bf, {}), look: hash, lookAt: new Date().toISOString(), lookBy: 'site-kit' }, null, 1));
}

// ---------------------------------------------------------------- CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const [cmd, client, third] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--only');
  const siteUrl = (cmd === 'check' ? third : null) ?? process.env.SQSP_SITE_URL ?? readJson(path.join(designDir(client ?? '-'), '..', 'build.json'))?.siteUrl ?? null;
  try {
    if (cmd === 'plan' && client) await makePlan(client);
    else if (cmd === 'check' && client) { if (!siteUrl) throw new Error('no site: give <siteUrl> or SQSP_SITE_URL'); process.exitCode = (await checkKit(client, siteUrl)).ok ? 0 : 1; }
    else if (cmd === 'apply' && client) { if (!process.env.SQSP_SITE_URL) throw new Error('apply writes: SQSP_SITE_URL=<site> must name the site'); const r = await applyKit(client, process.env.SQSP_SITE_URL, { dry: args.includes('--dry'), only: args.includes('--only') ? String(args[args.indexOf('--only') + 1]).split(',') : null }); process.exitCode = r.ok === false ? 1 : 0; }
    else if (cmd === 'gate' && client && third) { const why = kitRefusal(client, third); console.log(why ?? `site kit: ${third} may be drawn / built`); process.exitCode = why ? 1 : 0; }
    else { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(4, 14).join('\n')); process.exitCode = 2; }
  } catch (e) { console.error(String(e?.message ?? e)); process.exitCode = 1; }
}
