// LIVE-SITE PAGE-ONLY MODE (15 Dec 2026; first site: Northwind Delta mz9f2b3d909e, owner decision #2 "the website is live
// so site wide css may harm clients existing pages so we will use squarespace per page custom css option").
//
// A live client site where only NEW pages are built: site.json { "liveSite": { "pageOnly": true, "decision": "<his
// words>", "at": "<date>" } }. Then:
//   - the SITE KIT leaves Site Styles, logo, logo height, header button / line and the site-wide kit CSS as the live
//     site has them (scripts/site-kit.mjs kitRows: notes, not blocking) and never writes them (applyKit refuses);
//     the drawings use the live styles (the page shell is still made and checked);
//   - the design's look that the kit would put site-wide (the 3 button looks, label colours + label font, the text
//     button hover) and the page's own gradients go into the NEW page's own CSS: ONE labelled <style> element in its
//     Page Settings > Advanced > Page Header Code Injection (collection field headerInjectCode), every selector scoped
//     to the page (#collection-<id>, inside main#page so the site header keeps its own button);
//   - code-rules.mjs accepts that element (pageKitFaults = none) and judges the rest of the injection as before;
//   - a site-wide Site Styles save is refused (site-styles-data.mjs applySiteStyles) and a Custom CSS save may only add
//     or change parts whose every selector names a page (#collection-<id>): the fallback when a plan has no page code
//     injection (site.json liveSite.css = "site-scoped").
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cssParts } from './css-parts.mjs';
import { cssRules, partKey, pageKitOf, pageKitFaults, PAGE_KIT_OPEN, PAGE_KIT_BLOCK_RX } from './code-rules.mjs';
export { pageKitOf, pageKitFaults, PAGE_KIT_OPEN };

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

/** The page-only settings of a site.json (pure): the liveSite object, or null when the mode is off. */
export const pageOnlyOf = (site) => (site?.liveSite?.pageOnly === true ? { css: 'page-injection', ...site.liveSite } : null);
/** The page-only settings of a client (its design/layout/site.json), or null. */
export const pageOnlyClient = (client, root = ROOT) => (client ? pageOnlyOf(readJson(path.join(root, 'data', 'clients', client, 'design', 'layout', 'site.json'))) : null);
/** The client of a site whose site.json says page-only, or null. */
export async function pageOnlySite(siteUrl) {
  const { clientOfSite } = await import('./code-rules.mjs');
  const c = clientOfSite(siteUrl); const p = pageOnlyClient(c);
  return p ? { client: c, ...p } : null;
}
export const PAGE_ONLY_WHY = 'LIVE SITE, PAGE-ONLY (site.json liveSite.pageOnly; owner 15 Dec 2026: "site wide css may harm clients existing pages")';
/** Throws when the site is page-only: `what` is a site-wide change (Site Styles, logo, header, site CSS). */
export async function assertNotPageOnly(siteUrl, what) {
  const p = await pageOnlySite(siteUrl);
  if (p) throw new Error(`REFUSED: ${what} changes every page of ${siteUrl}; ${PAGE_ONLY_WHY}: the old pages keep the live look, the new pages get the design by their own page CSS (squarespace/live-page-only.mjs)`);
}

// ---------------------------------------------------------------- CSS text (pure)

/** LESS escapes ~"..." off (the page CSS is plain CSS, never compiled by Squarespace's LESS). */
export const unLess = (css) => String(css ?? '').replace(/~"([^"]*)"/g, '$1').replace(/~'([^']*)'/g, '$1');
/** Splits a selector list at its top-level commas (not inside ( ) or [ ]). */
export function splitSelectors(list) {
  const out = []; let depth = 0; let cur = '';
  for (const ch of String(list)) {
    if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}
/** One selector scoped to a page (pure): body / html / :root -> body#collection-<cid>; a selector that already names
 *  this page stays; else "#collection-<cid> #page <selector>" (main#page = the page's sections; the site header and
 *  footer are outside it). */
export function scopeSelector(sel, cid) {
  const s = String(sel).trim(); const me = `#collection-${cid}`;
  if (s.startsWith(me) || s.startsWith(`body${me}`)) return s;
  const m = /^(html\s+)?(body|:root)(?![-\w])/.exec(s);
  if (m) return `body${me}${s.slice(m[0].length)}`;
  return `${me} #page ${s}`;
}
/** Every rule of a CSS text scoped to a page (pure; comments and @media / @supports blocks kept). */
export function scopeCss(css, cid) {
  const s = String(css ?? ''); let i = 0; let out = '';
  const walk = (inBlock) => {
    while (i < s.length) {
      if (s.startsWith('/*', i)) { const e = s.indexOf('*/', i + 2); const end = e < 0 ? s.length : e + 2; out += s.slice(i, end); i = end; continue; }
      if (inBlock && s[i] === '}') { out += '}'; i++; return; }
      if (/\s/.test(s[i])) { out += s[i++]; continue; }
      const open = s.indexOf('{', i); if (open < 0) { out += s.slice(i); i = s.length; return; }
      const head = s.slice(i, open);
      if (head.includes('}')) { const c = s.indexOf('}', i); out += s.slice(i, c); i = c; if (inBlock) continue; out += '}'; i++; continue; }
      if (/^\s*@(media|supports|container|layer)\b/i.test(head)) { out += `${head}{`; i = open + 1; walk(true); continue; }
      if (/^\s*@/.test(head)) { let d = 0; let j = open; for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) break; } out += s.slice(i, j + 1); i = j + 1; continue; }
      const close = s.indexOf('}', open); const end = close < 0 ? s.length : close + 1;
      const lead = head.match(/^\s*/)[0];
      out += `${lead}${splitSelectors(head).map((x) => scopeSelector(x, cid)).join(',\n')} ${s.slice(open, end)}`;
      i = end;
    }
  };
  walk(false);
  return out;
}
/** A CSS part's heading as a page kit part (pure): "/* X *\/ ... /* end X *\/" -> "/* page kit: X *\/ ... ". */
export function asPageKitPart(text) {
  const t = String(text ?? '').trim(); if (!t) return '';
  if (!/^\/\*/.test(t)) return asPageKitPart(`/* page kit: (part) */\n${t}`);
  // EVERY part gets the heading, not only the first (15 Dec 2026, Northwind afterglow change-only build: the gradients
  // part and the "button look:" part came in ONE piece; the second kept its plain heading and the save refused the
  // whole page CSS: 'a part not headed "page kit:"', so the hero lost its gradient)
  return cssParts(t).map((p) => {
    const m = /^\/\*\s*([\s\S]*?)\s*\*\//.exec(p.text);
    if (!m || /^(end\s+)?page kit:/i.test(m[1])) return p.text;
    if (/^end:?\s/i.test(m[1])) return p.text.replace(/\/\*\s*end:?\s+/gi, '/* end page kit: '); // a lone end marker (no colon)
    return p.text.replace(/^\/\*\s*/, '/* page kit: ').replace(/\/\*\s*end:?\s+(?!page kit:)/gi, '/* end page kit: ');
  }).join('\n');
}

// ---------------------------------------------------------------- the page's own <style> element (pure)

/** The new injection text (pure): the tool's element gets `add` (parts of the same heading REPLACED) and loses the
 *  parts whose heading matches a `replace` word; the client's own code in the field stays exactly as it was. */
export function mergePageKit(current, add, { replace = [] } = {}) {
  const { inner, rest } = pageKitOf(current);
  const parts = cssParts(inner).filter((p) => p.text.trim());
  const addParts = cssParts(String(add ?? '')).filter((p) => p.text.trim());
  const gone = new Set(addParts.map((p) => partKey(p.heading)));
  const words = [].concat(replace).map((w) => String(w).toLowerCase()).filter(Boolean);
  const keep = parts.filter((p) => !gone.has(partKey(p.heading)) && !words.some((w) => p.heading.toLowerCase().includes(w)));
  const css = [...keep, ...addParts].map((p) => p.text.trim()).join('\n\n');
  const block = css.trim() ? `${PAGE_KIT_OPEN}\n${css}\n</style>` : '';
  const original = String(current ?? '');
  const head = rest ? original.replace(PAGE_KIT_BLOCK_RX(), '').replace(/\s+$/, '') : '';
  return [head, block].filter(Boolean).join('\n');
}
// ---------------------------------------------------------------- the design's look as page CSS (pure)

const rgb3 = (h) => (/^#[0-9A-Fa-f]{6}$/.test(String(h)) ? [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16)) : null);
const cdist = (a, b) => (a && b ? Math.max(...[0, 1, 2].map((i) => Math.abs(a[i] - b[i]))) : 255);
const COLOUR_TOL = 40; // the same as the site kit's (foundationWithButtons)
/** The colour themes of site.json where a colour can stand (its background is not near it); null = no themes known. */
function themesFor(hex, site) {
  const pal = site?.colours?.palette ?? {}; const th = Object.entries(site?.colours?.themes ?? {});
  if (!th.length) return null;
  return th.filter(([, t]) => cdist(rgb3(pal[t.background] ?? t.background), rgb3(hex)) > COLOUR_TOL).map(([n]) => n);
}
const themed = (themes, sel, decl) => (themes ? themes.map((t) => `[data-section-theme="${t}"] ${sel}`).join(',\n') : sel) + ` { ${decl} }`;
const hexOf = (c, pal = {}) => { const h = pal[c] ?? c; return /^#[0-9A-Fa-f]{6}$/.test(String(h)) ? String(h).toUpperCase() : null; };
/**
 * THE BUTTON LOOKS OF ONE PAGE PER SECTION THEME (pure; 15 Dec 2026, Northwind collaboration: the page CSS gave every
 * theme the ONE kit primary, gold, while the design's primary is ink + white words on light sections and gold on dark
 * ones). list = the page list; -> { <style>: { <theme>: { fill, text } } } from the buttons with a "look", the look
 * most buttons of that style have in sections of that theme.
 */
export function pageButtonLooksOf(list) {
  const count = {};
  for (const s of list?.sections ?? []) for (const b of s?.blocks ?? []) {
    if (b?.type !== 'button' || !b.look || !s.theme) continue;
    const st = b.style ?? 'primary'; const fill = hexOf(b.look.fill); const text = hexOf(b.look.text);
    if (!fill && !text) continue;
    const k = JSON.stringify({ fill, text });
    ((count[st] ??= {})[s.theme] ??= new Map()).set(k, (count[st][s.theme].get(k) ?? 0) + 1);
  }
  const out = {};
  for (const [st, by] of Object.entries(count)) for (const [t, m] of Object.entries(by)) (out[st] ??= {})[t] = JSON.parse([...m].sort((a, b) => b[1] - a[1])[0][0]);
  return out;
}
/**
 * The fill colour + words colour of a fill button style in each section theme (pure): (1) the page list's own look of
 * that style in that theme; (2) the primary: the colour plan's theme button (site.json colours.themes.<t>.button /
 * buttonText) when it is one of the design's fill looks (the kit's look or its "extra" fill looks); (3) the kit's look
 * where its colour stands (not on a background near it). -> [[theme, { colour, text }]] ; null = no themes known.
 */
export function fillByTheme(style, look, buttons = {}, site = {}, listLooks = {}) {
  const themes = Object.entries(site?.colours?.themes ?? {}); if (!themes.length) return null;
  const pal = site?.colours?.palette ?? {};
  const fills = [look, ...[].concat(buttons?.extra ?? [])].filter((x) => x?.kind === 'fill' && hexOf(x.colour));
  const stands = new Set(themesFor(look.colour, site) ?? []);
  const out = [];
  for (const [t, plan] of themes) {
    const own = listLooks?.[style]?.[t];
    if (own?.fill) { out.push([t, { colour: own.fill, text: own.text ?? look.text }]); continue; }
    const pb = style === 'primary' ? hexOf(plan?.button, pal) : null;
    const known = pb ? fills.find((x) => cdist(rgb3(hexOf(x.colour)), rgb3(pb)) <= COLOUR_TOL) : null;
    if (known) { out.push([t, { colour: pb, text: hexOf(plan?.buttonText, pal) ?? known.text }]); continue; }
    if (stands.has(t)) out.push([t, { colour: look.colour, text: look.text }]);
  }
  return out;
}
export const PAGE_BUTTONS_HEADING = 'page kit: buttons - the design\'s 3 button looks on this page only (live site, page-only)';
/**
 * The design's 3 button looks as page CSS (pure; before scoping): buttons = the kit plan's buttons
 * ({ primary, secondary, tertiary } of buttonLooksOf), site = site.json (colours.themes for where a colour stands),
 * listLooks = pageButtonLooksOf(the page list). fill = its colour + words colour PER SECTION THEME (fillByTheme);
 * outline = a frame in its words' colour; text = no box, the words (underlined when the design underlines them). Each
 * with the design's corner radius and its own hover that KEEPS THE WORDS (15 Dec 2026, Northwind gate HOVER HIDES THE
 * WORDS: the opacity hover of the outline button and the text links dropped the contrast to 2.9 / 3.2): the outline
 * frame doubles, the underline thickens; never an opacity on the words.
 */
export function pageButtonsCss(buttons, site = {}, { listLooks = {} } = {}) {
  const rules = [];
  for (const s of ['primary', 'secondary', 'tertiary']) {
    const l = buttons?.[s]; if (!l) continue;
    const sel = `.sqs-button-element--${s}`; const hov = `${sel}:hover, ${sel}:focus-visible`;
    if (l.kind === 'fill') {
      rules.push(`${sel} { border-radius: ${l.radius ?? 0}px !important; border-width: 0 !important; }`);
      const by = fillByTheme(s, l, buttons, site, listLooks);
      if (!by) rules.push(themed(null, sel, `background-color: ${l.colour} !important; color: ${l.text} !important;`));
      else {
        const groups = new Map(); for (const [t, c] of by) { const k = `${c.colour}|${c.text}`; groups.set(k, [...(groups.get(k) ?? []), t]); }
        for (const [k, ts] of groups) { const [colour, text] = k.split('|'); rules.push(themed(ts, sel, `background-color: ${colour} !important; color: ${text} !important;`)); }
      }
      rules.push(`${hov} { opacity: 0.85 !important; }`);
    } else if (l.kind === 'outline') {
      rules.push(`${sel} { background-color: transparent !important; border: ${l.strokeW ?? 1}px solid currentColor !important; border-radius: ${l.radius ?? 0}px !important; }`);
      if (l.oneColour !== false && l.text) rules.push(themed(themesFor(l.text, site), sel, `color: ${l.text} !important;`));
      rules.push(`${hov} { background-color: transparent !important; opacity: 1 !important; box-shadow: inset 0 0 0 1px currentColor !important; }`);
    } else {
      rules.push(`${sel} { background-color: transparent !important; border: 0 !important; border-radius: 0 !important; padding-left: 0 !important; padding-right: 0 !important;${l.underline ? ' text-decoration: underline !important; text-decoration-thickness: 1px !important; text-underline-offset: 0.35em !important;' : ''} }`);
      if (l.text) rules.push(themed(themesFor(l.text, site), sel, `color: ${l.text} !important;`));
      rules.push(`${hov} { background-color: transparent !important; opacity: 1 !important; text-decoration: underline !important; text-decoration-thickness: 2px !important; }`);
    }
    // THE HOVER KEEPS THE WORDS' OWN COLOUR (15 Dec 2026, Northwind research-profile gate: "VIEW FULL CV" / "OPEN ZENODO"
    // on the dark band, contrast 8.5 -> 1.0 on hover): the live site's "outline" button style hovers with
    // background var(--<style>ButtonBackgroundColor) + words var(--<style>ButtonTextColor); the page CSS above makes the
    // background transparent, so where no theme colour is pinned the words took the band's own colour. The words keep
    // the colour they have without hover: the site's own (var(--<style>ButtonBackgroundColor), the outline style's word
    // colour) and the pinned colour on the themes where it stands.
    if (l.kind !== 'fill') {
      rules.push(`${hov} { color: var(--${s}ButtonBackgroundColor) !important; }`);
      if (l.text && l.oneColour !== false) { const ts = themesFor(l.text, site); const hs = (ts ?? [null]).flatMap((t) => [`${sel}:hover`, `${sel}:focus-visible`].map((x) => (t ? `[data-section-theme="${t}"] ${x}` : x))); rules.push(`${hs.join(',\n')} { color: ${l.text} !important; }`); }
    }
  }
  return rules.length ? `/* ${PAGE_BUTTONS_HEADING} */\n${rules.join('\n')}\n/* end ${PAGE_BUTTONS_HEADING} */` : '';
}
/** The site colour + alpha (0.05 steps) that, drawn over bg, comes closest to line (all [r,g,b]; the background's own
 *  colour never). -> { c, alpha, off } or null. The same as site-kit.mjs lineMix (not imported: site-kit imports this file). */
function lineMixOf(line, bg, cands) {
  if (!line || !bg) return null; let best = null;
  for (const c of cands) {
    if (!c || cdist(c, bg) <= 12) continue;
    for (let k = 1; k <= 20; k++) { const a = k / 20; const off = cdist([0, 1, 2].map((j) => Math.round(a * c[j] + (1 - a) * bg[j])), line); if (!best || off < best.off) best = { c, alpha: a, off }; }
  }
  return best;
}
const LINE_VAR = 'tweak-line-block-line-color';
const SLOT_ORDER = ['white', 'lightAccent', 'accent', 'darkAccent', 'black'];
export const PAGE_LINES_HEADING = 'page kit: lines - the design\'s thin line colour per section theme on this page only (live site, page-only)';
/**
 * THE THIN LINES PER SECTION THEME (pure; 15 Dec 2026, Northwind collaboration: the native line blocks came out in the
 * live site's own theme line colour, solid ink / gold; the design's are rgba(32,25,41,.1) on cream, rgba(61,48,72,.15)
 * on white, rgba(255,255,255,.15) on aubergine). Per theme of the colour plan (site.json colours.themes.<t>.line): the
 * foundation's own line role of that theme, else the site colour + see-through amount that looks like the plan's line
 * on the theme's background (the drawing's way, site-kit.mjs foundationWithThemeText), else the plan's line colour.
 * Written as the theme's line variable and on the line itself. '' without a plan.
 */
export function pageLinesCss(site = {}, foundation = null) {
  const pal = site?.colours?.palette ?? {}; const fpal = Array.isArray(foundation?.palette) ? foundation.palette : [];
  const cands = (fpal.length ? fpal : Object.entries(pal).filter(([n]) => !Object.values(site?.colours?.themes ?? {}).some((t) => t?.line === n && !['background', 'heading', 'body', 'button', 'buttonText', 'label'].some((r) => t?.[r] === n))).map(([, h]) => h)).map(rgb3).filter(Boolean);
  const rgba = (c, a) => (a >= 1 ? `#${c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}` : `rgba(${c.join(', ')}, ${a})`);
  const rules = [];
  for (const [t, plan] of Object.entries(site?.colours?.themes ?? {})) {
    const own = foundation?.themeRoles?.[t]?.[LINE_VAR]; let colour = null;
    if (own && rgb3(fpal[SLOT_ORDER.indexOf(own.color)])) colour = rgba(rgb3(fpal[SLOT_ORDER.indexOf(own.color)]), own.alpha == null ? 1 : +own.alpha);
    const lineHex = hexOf(plan?.line, pal);
    if (!colour && lineHex) { const m = lineMixOf(rgb3(lineHex), rgb3(hexOf(plan?.background, pal)), cands); colour = m && m.off <= 12 ? rgba(m.c, m.alpha) : lineHex; }
    if (!colour) continue;
    const th = `[data-section-theme="${String(t).replace(/[^\w-]/g, '')}"]`;
    rules.push(`${th} { --${LINE_VAR}: ${colour} !important; }`, `${th} .sqs-block-horizontalrule hr { background-color: ${colour} !important; }`);
  }
  return rules.length ? `/* ${PAGE_LINES_HEADING} */\n${rules.join('\n')}\n/* end ${PAGE_LINES_HEADING} */` : '';
}
export const PAGE_LABELS_HEADING = 'page kit: labels - the design\'s label font on this page only (live site, page-only)';
/** The design's label (Monospace / pre) font as page CSS (pure): foundation.fonts.monospace. '' without one. */
export function pageLabelFontCss(foundation) {
  const m = foundation?.fonts?.monospace; if (!m?.font) return '';
  const px = Object.values(m.px ?? {})[0];
  const d = [`font-family: "${m.font}", sans-serif !important;`, m.weight ? `font-weight: ${m.weight} !important;` : '', m.transform && !/none/i.test(m.transform) ? `text-transform: ${m.transform} !important;` : '', m.letterSpacing ? `letter-spacing: ${m.letterSpacing} !important;` : '', m.lineHeight ? `line-height: ${m.lineHeight} !important;` : '', px ? `font-size: ${px}px !important;` : ''].filter(Boolean).join(' ');
  return `/* ${PAGE_LABELS_HEADING} */\n.sqs-html-content pre, .sqs-html-content pre code { ${d} }\n/* end ${PAGE_LABELS_HEADING} */`;
}
/**
 * The page CSS of one new page on a page-only site (pure): the design's buttons + label font + the kit's own site-wide
 * parts that are not about the site's buttons (label colours ...; the text button hover is in the buttons part) + the
 * page's extra parts (its gradients), each headed "page kit: ...", every selector scoped to the page, no LESS.
 */
export function pageKitCssOf({ cid, buttons = null, site = {}, foundation = null, lookText = "", extra = [], list = null } = {}) {
  if (!cid) throw new Error('page kit CSS: the page\'s collection id is missing');
  const kitParts = cssParts(String(lookText ?? '')).filter((p) => p.text.trim() && p.heading !== '(no heading)' && !/^hover: site-wide - the underlined text button/i.test(p.heading));
  // (15 Dec 2026) the buttons per section theme from the page list's looks, and the thin lines per section theme
  const parts = [pageButtonsCss(buttons, site, { listLooks: pageButtonLooksOf(list) }), pageLinesCss(site, foundation), pageLabelFontCss(foundation), ...kitParts.map((p) => p.text), ...[].concat(extra)].map((t) => String(t ?? '').trim()).filter(Boolean);
  return parts.map((t) => scopeCss(unLess(asPageKitPart(t)), cid).trim()).join('\n\n');
}
/** A page's list from a client's design folder (design/layout/<page>.json, else new-<page>.json), or null. */
export function pageListOf(designDir, page) {
  const dir = path.join(designDir, 'layout'); const p = String(page ?? '');
  for (const f of [`${p}.json`, p.startsWith('new-') ? null : `new-${p}.json`].filter(Boolean)) { const j = readJson(path.join(dir, f)); if (j?.sections) return j; }
  return null;
}
/** The same from a client's files (reads site.json, the kit plan, foundation.json, the look kit text). page = the built
 *  page: + its own list look measured from its approved design (squarespace/page-bullets.mjs, 15 Dec 2026). */
export async function pageKitCss(client, cid, { extra = [], page = null } = {}) {
  const K = await import('../scripts/site-kit.mjs');
  const i = K.kitInputs(client);
  const foundation = readJson(path.join(ROOT, 'data', 'clients', client, 'foundation.json'));
  const bul = page ? (await import('./page-bullets.mjs')).pageBulletsPart(client, page, { root: ROOT }) : '';
  const list = page ? pageListOf(path.join(ROOT, 'data', 'clients', client, 'design'), page) : null;
  return pageKitCssOf({ cid, buttons: i.buttons, site: i.site, foundation, lookText: i.lookText, extra: [...[].concat(extra), ...(bul ? [bul] : [])], list });
}

// ---------------------------------------------------------------- Custom CSS on a page-only site (pure)

/** The parts of a new Custom CSS that are new or changed and do not name a page in every selector (pure). */
export function siteWideCssParts(before, after) {
  const key = (p) => p.text.replace(/\s+/g, ' ').trim();
  const old = new Set(cssParts(String(before ?? '')).map(key));
  const out = [];
  for (const p of cssParts(String(after ?? '')).filter((x) => x.text.trim() && !old.has(key(x)))) {
    const bad = cssRules(p.text).flatMap((r) => r.selectors).filter((sel) => !/^(body)?#collection-[0-9a-f]{8,}(?![-\w])/.test(String(sel).trim()));
    if (bad.length) out.push({ heading: p.heading, selector: String(bad[0]).trim() });
  }
  return out;
}

// ---------------------------------------------------------------- the save (browser; inside the save queue)

/** Reads a page's settings, puts the tool's page CSS in its header code injection (backup first), reads it back.
 *  tab = a signed-in tab of the site; cid = the page's collection id. -> { saved, backup, before, after }. */
export async function savePageKit(tab, siteUrl, cid, add, { replace = [], log = console.log, dry = false } = {}) {
  const { withSaveLock } = await import('./runtime.js');
  const get = () => tab.evaluate(async (id) => { const r = await fetch(`/api/commondata/GetCollection?collectionId=${id}`, { credentials: 'include', cache: 'no-store' }); return r.ok ? { col: await r.json() } : { err: `HTTP ${r.status}` }; }, cid);
  return withSaveLock(async () => {
    const g = await get(); if (!g.col) throw new Error(`page settings of ${cid} not read (${g.err})`);
    const before = typeof g.col.headerInjectCode === 'string' ? g.col.headerInjectCode : '';
    const next = mergePageKit(before, add, { replace });
    const faults = pageKitFaults(pageKitOf(next).inner, { collection: cid });
    if (faults.length) throw new Error(`PAGE CSS NOT SAVED: ${faults.slice(0, 3).join('; ')}`);
    const host = new URL(siteUrl).hostname.split('.')[0];
    const bdir = path.join(ROOT, 'data', 'layout-edit', host, 'page-settings-backups'); fs.mkdirSync(bdir, { recursive: true });
    const backup = path.join(bdir, `${cid}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(backup, JSON.stringify(g.col, null, 1));
    if (next === before) { log('page CSS: already as wanted (no change)'); return { saved: false, backup, before, after: before }; }
    if (dry) { log(`page CSS: would save ${next.length} characters into the page header code injection (dry run)`); return { saved: false, backup, before, after: next, dry: true }; }
    const st = await tab.evaluate(async ({ id, col, code }) => {
      const crumb = decodeURIComponent((document.cookie.match(/(?:^|;\s*)crumb=([^;]+)/) ?? [])[1] ?? '');
      const r = await fetch('/api/commondata/SaveCollectionSettings', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': crumb }, body: JSON.stringify({ collectionData: { ...col, headerInjectCode: code, collectionId: id }, memberAreaData: {} }) });
      return { status: r.status, text: (await r.text()).slice(0, 300) };
    }, { id: cid, col: g.col, code: next });
    const back = await get();
    const got = back.col?.headerInjectCode ?? '';
    if (st.status < 200 || st.status >= 300 || got !== next) throw new Error(`PAGE CSS: save HTTP ${st.status} ${st.text.slice(0, 120)}; read back ${got === next ? 'as sent' : 'NOT as sent'} (backup ${path.relative(ROOT, backup)})`);
    (await import('./save-stamp.mjs')).noteSave(siteUrl, { cid, kind: 'page-css' }); // the page's last save (save-stamp.mjs)
    log(`page CSS saved into the page header code injection and read back (${before.length} -> ${next.length} characters; backup ${path.relative(ROOT, backup)})`);
    return { saved: true, backup, before, after: next };
  });
}
