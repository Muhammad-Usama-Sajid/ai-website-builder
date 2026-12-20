// NATIVE LIST SECTIONS THROUGH THE PAGE DATA (W5a, owner 3 Dec 2026: "list blocks, each styled by its site-wide look
// kit part"). Squarespace's own List section (sectionDefinitionName "user-items-list", sectionName JSON_SCHEMA) is put
// into the page document by the editor's own call (saveDocument: backup, save lock, read back, put back on a fault).
// Proven 28 Nov 2026 on the practice site and then live (Umbrella About "Recent reviews": the page PUT takes a
// client-made 24-hex section id). Made general here; the old client-folder script stays untouched (W6).
// The LOOK of a list (columns, card, spacing, alignment) is the SITE's one list look: every list section is a copy of
// the site's SAMPLE list section of that layout (scripts/layout-shell.mjs templates.json) with only its items and
// theme changed, so the design (drawn from the same sample) and the page match. Pure helpers + arrangeSections, which
// build-from-layout.mjs runs inside saveDocument.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LIST_DEF = 'user-items-list';
export const isListSection = (s) => s?.sectionDefinitionName === LIST_DEF;
export const isGridSection = (s) => !!s?.fluidEngineContext?.gridContents;
/** A 24-hex section id (seconds + random), as Squarespace's own ids look; the page PUT keeps it. */
export const hex24 = () => (Math.floor(Date.now() / 1000).toString(16) + crypto.randomBytes(8).toString('hex')).slice(0, 24);
/** Squarespace's base list section data (knowledge/page-data-study/samples/section-list.json): only to SEED a sample. */
export const baseListJson = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'knowledge', 'page-data-study', 'samples', 'section-list.json'), 'utf8')).jsonData;

/** The words of a list item's text as Squarespace stores them (one paragraph; em / strong / a / br inside). */
export const itemHtml = (t) => (t ? `<p class="" data-rte-preserve-empty="true" style="white-space:pre-wrap;">${t}</p>` : '');

/**
 * The list section's jsonData (pure): the template's (the site's sample of this layout) with the list's items, layout
 * and theme. img = picture name -> library id.
 */
export function listJson(templateJd, list, { theme = null, img = {}, sizes = DEFAULT_STYLE_SIZES } = {}) {
  const jd = structuredClone(templateJd);
  jd.userItems = (list.items ?? []).map((it) => {
    if (it.img && !img[it.img]) throw new Error(`list item "${it.title ?? ''}": picture "${it.img}" is not in the site's library yet`);
    return { title: it.title ?? '', description: itemHtml(it.text), button: { buttonText: it.button?.text ?? '', buttonLink: it.button?.href ?? '', buttonNewWindow: false }, imageAltText: it.alt ?? '', ...(it.img ? { imageId: img[it.img] } : {}) };
  });
  jd.userItemsListOptions = { ...(jd.userItemsListOptions ?? {}), layout: list.layout };
  if (list.options) jd.userItemsListOptions = listStyleOptions(jd.userItemsListOptions, list.layout, list.options, sizes);
  if (theme) jd.styles = { ...(jd.styles ?? {}), sectionTheme: theme };
  return jd;
}

/** A new list section of the page's region (pure). */
export const newListSection = (regionId, jsonData) => ({ sectionName: 'JSON_SCHEMA', id: hex24(), isCloneable: false, sourceType: 'blank', sectionDefinitionName: LIST_DEF, regionId, jsonData });


/** THE LIST SECTION'S OWN STYLE SETTINGS (owner review 6 Dec 2026: "no CSS for text sizes"; the list title takes the
 * list's OWN title style, as the editor sets it). Block list: list.options = { titleFontSize: "heading-4", ... }.
 * A text style key ("heading-1".."heading-4", "paragraph-1".."paragraph-3") also sets its custom size to that site
 * style's size when `sizes` knows it, because Squarespace draws the list with the custom size (the sample: title
 * "heading-2" drawn at its custom 3rem). */
export const LIST_STYLE_KEYS = { titleFontSize: 'customTitleFontSize', bodyFontSize: 'customBodyFontSize', buttonFontSize: 'customButtonFontSize' };
export const LIST_SIMPLE_KEYS = ['maxColumns', 'isCardEnabled', 'isMediaEnabled', 'isTitleEnabled', 'isBodyEnabled', 'isButtonEnabled', 'mediaAspectRatio', 'titleAlignment', 'bodyAlignment', 'buttonAlignment', 'cardVerticalAlignment', 'contentOrder'];
export const TEXT_STYLES = ['heading-1', 'heading-2', 'heading-3', 'heading-4', 'paragraph-1', 'paragraph-2', 'paragraph-3'];
export const BUTTON_SIZES = ['button-small', 'button-medium', 'button-large'];
/** The faults of a list.options object (pure). */
export function listOptionFaults(o, where = 'list options') {
  const f = [];
  for (const [k, v] of Object.entries(o ?? {})) {
    if (LIST_STYLE_KEYS[k]) { if (![...TEXT_STYLES, ...BUTTON_SIZES].includes(v)) f.push(`${where}: ${k} "${v}" (${k === 'buttonFontSize' ? BUTTON_SIZES.join(', ') : TEXT_STYLES.join(', ')})`); }
    else if (Object.values(LIST_STYLE_KEYS).includes(k)) { if (!(typeof v?.value === 'number' && typeof v?.unit === 'string')) f.push(`${where}: ${k} = { value, unit }`); }
    else if (LIST_OPTION_KEYS.includes(k)) { if (!(typeof v?.value === 'number' && typeof v?.unit === 'string')) f.push(`${where}: ${k} = { value, unit }`); }
    else if (!LIST_SIMPLE_KEYS.includes(k)) f.push(`${where}: "${k}" is not a list setting the tool sets (${[...Object.keys(LIST_STYLE_KEYS), ...LIST_SIMPLE_KEYS, ...LIST_OPTION_KEYS].join(', ')})`);
  }
  return f;
}
/** userItemsListOptions with the section's own settings (pure). sizes = { "heading-4": 1.81, ... } (rem). */
export function listStyleOptions(uo, layout, options, sizes = DEFAULT_STYLE_SIZES) {
  const key = `${layout}Options`; const cur = structuredClone(uo?.[key] ?? {}); cur.customOptions = { ...(cur.customOptions ?? {}) };
  for (const [k, v] of Object.entries(options ?? {})) {
    if (LIST_STYLE_KEYS[k]) { cur[k] = v; if (sizes[v] != null) cur.customOptions[LIST_STYLE_KEYS[k]] = { value: sizes[v], unit: 'rem' }; }
    else if (Object.values(LIST_STYLE_KEYS).includes(k)) cur.customOptions[k] = { ...v };
    else cur[k] = v;
  }
  return { ...uo, [key]: cur };
}
/** The site text style sizes in rem (Squarespace's --heading-N-size values); a site's own values may be passed. */
export const DEFAULT_STYLE_SIZES = {};
/** The site style sizes in rem from foundation.json fonts (px at desktop / 16) (pure). */
export function styleSizesOf(foundation) {
  const h = foundation?.fonts?.headings?.px ?? {}; const p = foundation?.fonts?.paragraphs?.px ?? {}; const out = {};
  for (let i = 1; i <= 4; i++) if (h[`Heading ${i}`]) out[`heading-${i}`] = +(h[`Heading ${i}`] / 16).toFixed(3);
  for (let i = 1; i <= 3; i++) if (p[`Paragraph ${i}`]) out[`paragraph-${i}`] = +(p[`Paragraph ${i}`] / 16).toFixed(3);
  return out;
}

/** The list sample's rendered markup with the section's own settings (pure; the design drawing): the font sizes of the
 * style block and the data attributes Squarespace's CSS reads (alignment, columns, order). */
export function listOptionsHtml(html, options, sizes = DEFAULT_STYLE_SIZES) {
  if (!options) return html;
  let h = String(html);
  const size = (k) => { const ck = LIST_STYLE_KEYS[k]; const v = options[ck] ?? (sizes[options[k]] != null ? { value: sizes[options[k]], unit: 'rem' } : null); return v; };
  for (const [k, part, varName] of [['titleFontSize', 'title', 'title'], ['bodyFontSize', 'description', 'body'], ['buttonFontSize', 'button', 'button']]) {
    const v = size(k); if (!v) continue;
    h = h.replace(new RegExp(`(\\.list-item-content__${part} \\{\\s*font-size: )[^;]+;`), `$1${v.value}${v.unit};`).replace(new RegExp(`(--${varName}-font-size-value: )[^;]+;`), `$1${v.value};`);
  }
  const attr = { titleAlignment: 'data-title-alignment', bodyAlignment: 'data-body-alignment', buttonAlignment: 'data-button-alignment', cardVerticalAlignment: 'data-alignment-vertical', maxColumns: 'data-num-columns', contentOrder: 'data-content-order' };
  for (const [k, a] of Object.entries(attr)) if (options[k] != null) h = h.replace(new RegExp(`${a}="[^"]*"`), `${a}="${options[k]}"`);
  return h;
}

/** The page's main region (where the sections of the page are). */
/** The native spacing options of a list layout the tool may set on the site's SAMPLE list (owner W5D, 4 Dec 2026:
 * "remove the big empty space", "a gap between the photos": Squarespace's own list settings, not CSS). */
export const LIST_OPTION_KEYS = ['verticalPaddingTop', 'verticalPaddingBottom', 'spaceBetweenColumns', 'spaceBetweenRows', 'spaceBetweenContentAndMedia', 'spaceBelowTitle', 'spaceBelowBody'];
/** jsonData with the layout's options changed (pure). opts = { <key>: { value, unit } }, the unit as the data has it. */
export function withListOptions(jsonData, layout, opts) {
  const key = `${layout}Options`; const cur = jsonData?.userItemsListOptions?.[key];
  if (!cur) throw new Error(`the list data has no ${key}`);
  const next = structuredClone(jsonData); let changed = 0;
  for (const [k, v] of Object.entries(opts ?? {})) {
    if (!LIST_OPTION_KEYS.includes(k)) throw new Error(`list option "${k}" is not one the tool sets (${LIST_OPTION_KEYS.join(', ')})`);
    if (typeof v?.value !== 'number' || !Number.isFinite(v.value) || v.value < 0 || typeof v.unit !== 'string') throw new Error(`list option ${k}: { "value": <number 0 or more>, "unit": "<unit>" } expected`);
    if (cur[k]?.unit && cur[k].unit !== v.unit) throw new Error(`list option ${k}: the unit is ${cur[k].unit} in Squarespace's data, not ${v.unit}`);
    if (cur[k]?.value !== v.value) { next.userItemsListOptions[key][k] = { ...(cur[k] ?? {}), ...v }; changed++; }
  }
  return { jsonData: next, changed };
}
export const mainRegion = (doc) => (doc.regions ?? []).find((r) => r.type === 'USER_PRIMARY') ?? (doc.regions ?? [])[0];

/**
 * Makes the page's sections the list's kinds IN ORDER (in place; pure apart from new ids): kinds = ['grid' | 'list'],
 * listJsonOf(i) = the jsonData of list section i (index in kinds). Grid sections are reused in their order (extra ones
 * go to the end: the build empties them); list sections are reused in their order and get their new data; missing
 * ones are made; extra list sections are dropped. -> { changed, made, dropped, ids } ; throws when the page has
 * fewer grid sections than the list (add them first) or a section of another kind.
 */
export function arrangeSections(doc, kinds, { listJsonOf, dropExtra = false }) {
  const region = mainRegion(doc);
  if (!region) throw new Error('the page document has no region');
  const secs = region.sections ?? [];
  const other = secs.filter((s) => !isGridSection(s) && !isListSection(s));
  if (other.length) throw new Error(`the page has ${other.length} section(s) of another kind (${other.map((s) => s.sectionDefinitionName ?? s.sectionName ?? '?').join(', ')}): the build makes only grid and list sections`);
  const grids = secs.filter(isGridSection); const lists = secs.filter(isListSection);
  const need = kinds.filter((k) => k === 'grid').length;
  if (grids.length < need) throw new Error(`the page has ${grids.length} grid sections, the list ${need}: add them first`);
  const before = JSON.stringify(secs);
  const out = []; let gi = 0; let li = 0; let made = 0;
  kinds.forEach((k, i) => {
    if (k === 'grid') { out.push(grids[gi++]); return; }
    const old = lists[li++];
    if (old) out.push({ ...old, jsonData: listJsonOf(i) });
    else { out.push(newListSection(region.id, listJsonOf(i))); made++; }
  });
  // dropExtra (6 Dec 2026, owner: "every section only from the approved design"): on a page the TOOL made (a copy of
  // another page) the grid sections past the list's are leftovers of the copy: taken off. Else kept, as before.
  if (!dropExtra) out.push(...grids.slice(gi));
  region.sections = out;
  return { changed: JSON.stringify(out) !== before ? 1 : 0, made, dropped: Math.max(0, lists.length - li) + (dropExtra ? grids.length - gi : 0), ids: out.map((s) => s.id) };
}

/** The read-back check of arrangeSections (pure): '' or what is wrong. */
export function arrangeFault(after, kinds, { items = [], dropExtra = false } = {}) {
  const secs = mainRegion(after)?.sections ?? [];
  if (dropExtra && secs.length !== kinds.length) return `the page has ${secs.length} sections, the list ${kinds.length} (leftover sections not taken off)`;
  const got = secs.slice(0, kinds.length).map((s) => (isListSection(s) ? 'list' : isGridSection(s) ? 'grid' : 'other'));
  if (JSON.stringify(got) !== JSON.stringify(kinds)) return `the page's sections are ${got.join(', ')}, the list's ${kinds.join(', ')}`;
  for (let i = 0; i < kinds.length; i++) if (kinds[i] === 'list' && (secs[i].jsonData?.userItems ?? []).length !== items[i]) return `list section ${i + 1}: ${(secs[i].jsonData?.userItems ?? []).length} items saved, the list has ${items[i]}`;
  return '';
}
