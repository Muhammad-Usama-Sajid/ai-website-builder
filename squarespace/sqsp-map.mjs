// THE SQUARESPACE MAP (phase 1B, 3 Dec 2026; work order knowledge/archive/work-orders/squarespace-map-work-order.md Part A).
// One row per thing the Squarespace editor can do natively, with the page-data field, its state and the evidence.
// ONE source: knowledge/squarespace-map.json. knowledge/SQUARESPACE-MAP.md is GENERATED from it (renderMd), never
// edited by hand. Builders look up ONE row: node scripts/sqsp-map.mjs find "<words>" (never read the whole map).
//
// States (nothing else is allowed; a row is never proven from memory, a help page or the work order):
//   proven-data      the tool sets it through page data: written, read back the same, editor + live pictures
//   proven-editor    only the editor sets it; the tool can read it (the page-data field seen after an editor change)
//   exists-untested  the editor or a help page shows it; not tested on the practice site yet
//   not-on-this-site Squarespace is rolling it out; the practice site does not have it (picture of the panel)
//   no-native-way    tested: Squarespace cannot do it natively (what was tried, pictures)
// editorMatchesLive false = the editor and the live page look different: builders may NOT use the row.
//
// Also here (code, not rules; 3.4 of the work order):
//   unknownFields(doc)     page-data block types / settings no row covers -> knowledge/squarespace-map-unknown.md
//   nativeFirstRefusal()   a save that ADDS a code block is refused unless the owner approved it (allowed-code.json)
//                          or the job names a no-native-way row with the owner's OK; the message names the native row
//   blockCount(doc)        the block count of a page (Squarespace recommends at most 60)
import { entryOk, normText, commentApproval, cardComments } from './approvals.mjs';
import { smallCodeIds, SMALL_CODE_MAX } from './code-size.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MAP_FILE = path.join(TOOL, 'knowledge', 'squarespace-map.json');
export const MAP_MD = path.join(TOOL, 'knowledge', 'SQUARESPACE-MAP.md');
export const UNKNOWN_FILE = path.join(TOOL, 'knowledge', 'squarespace-map-unknown.md');
export const STATES = ['proven-data', 'proven-editor', 'exists-untested', 'not-on-this-site', 'no-native-way'];
export const AREAS = ['block', 'section', 'site-style', 'header', 'footer', 'page'];
export const BLOCK_LIMIT = 60;

export function loadMap(file = MAP_FILE) { return JSON.parse(fs.readFileSync(file, 'utf8')); }

/** The faults of a map (pure): [] when it is valid. exists = a function that says whether an evidence path exists. */
export function mapFaults(map, { exists = (p) => fs.existsSync(path.join(TOOL, p)) } = {}) {
  const f = []; const ids = new Set();
  if (!map || !Array.isArray(map.rows)) return ['the map has no "rows" list'];
  for (const r of map.rows) {
    const at = `row ${r?.id ?? '(no id)'}`;
    if (!r?.id || typeof r.id !== 'string') { f.push(`${at}: no id`); continue; }
    if (ids.has(r.id)) f.push(`${at}: the id is used twice`); ids.add(r.id);
    if (!AREAS.includes(r.area)) f.push(`${at}: area "${r.area}" is not one of ${AREAS.join(', ')}`);
    if (!r.name) f.push(`${at}: no name (as the editor shows it)`);
    if (!r.what) f.push(`${at}: no "what" (what it does)`);
    if (!STATES.includes(r.state)) { f.push(`${at}: state "${r.state}" is not one of ${STATES.join(', ')}`); continue; }
    const ev = Array.isArray(r.evidence) ? r.evidence : [];
    if (!Array.isArray(r.evidence)) f.push(`${at}: evidence must be a list of file paths`);
    if (!('editorMatchesLive' in r)) f.push(`${at}: no editorMatchesLive (true, false or null)`);
    if (r.editorMatchesLive === false && !/^proven-/.test(r.state)) f.push(`${at}: editorMatchesLive false is only for a proven row`);
    const needsFiles = { 'proven-data': 2, 'proven-editor': 2, 'not-on-this-site': 1, 'no-native-way': 1 }[r.state] ?? 0;
    if (ev.length < needsFiles) f.push(`${at}: state ${r.state} needs ${needsFiles} evidence file(s), has ${ev.length}`);
    for (const p of ev) if (typeof p !== 'string' || /^https?:/.test(p) || !exists(p)) f.push(`${at}: evidence "${p}" is not a file on disk`);
    if (/^proven-/.test(r.state)) {
      if (!r.field) f.push(`${at}: a proven row needs its page-data field`);
      if (!r.tested || !/^\d{4}-\d{2}-\d{2}/.test(r.tested)) f.push(`${at}: a proven row needs the date it was tested`);
    }
    if (r.state === 'exists-untested' && !r.help && !ev.length && !r.editorItem) f.push(`${at}: exists-untested needs a help page link, an editor item or a picture`);
    if (r.state === 'no-native-way' && !r.notes) f.push(`${at}: no-native-way needs "notes" (what was tried)`);
    if (r.keys && !Array.isArray(r.keys)) f.push(`${at}: keys must be a list`);
  }
  return f;
}

const words = (s) => String(s ?? '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** The rows matching every word (id, name, what, field, notes, owner rule). */
export function findRows(map, query) {
  const want = words(query);
  return (map.rows ?? []).filter((r) => { const hay = words([r.id, r.name, r.what, r.field, r.values, r.notes, r.ownerRule, r.editorItem, (r.keys ?? []).join(' ')].join(' ')).join(' '); return want.every((w) => hay.includes(w)); });
}
/** One row in a few lines (what the lookup prints). */
export function rowText(r) {
  return [
    `${r.id}  [${r.state}${r.editorMatchesLive === false ? ', EDITOR != LIVE: DO NOT USE' : ''}]  ${r.area}: ${r.name}`,
    `  what: ${r.what}`,
    r.field ? `  page data: ${r.field}${r.values ? `  values: ${r.values}` : ''}` : null,
    r.phone ? `  phone: ${r.phone}` : null,
    r.ownerRule ? `  OWNER RULE: ${r.ownerRule}` : null,
    r.notes ? `  notes: ${r.notes}` : null,
    r.evidence?.length ? `  evidence: ${r.evidence.slice(0, 4).join(', ')}${r.evidence.length > 4 ? ` (+${r.evidence.length - 4})` : ''}` : null,
    r.tested ? `  tested: ${r.tested}` : null,
  ].filter(Boolean).join('\n');
}

const cell = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
/** knowledge/SQUARESPACE-MAP.md from the JSON (pure). */
export function renderMd(map) {
  const count = Object.fromEntries(STATES.map((s) => [s, map.rows.filter((r) => r.state === s).length]));
  const out = [
    '# Squarespace map (GENERATED: do not edit by hand)',
    '',
    `Generated from knowledge/squarespace-map.json by \`node scripts/sqsp-map.mjs md\`. Look up ONE row with`,
    '`node scripts/sqsp-map.mjs find "<words>"`; do not read this whole file.',
    '',
    `Rows: ${map.rows.length} (${STATES.map((s) => `${s} ${count[s]}`).join(', ')}). Updated: ${map.updated ?? '?'}.`,
    '',
  ];
  for (const area of AREAS) {
    const rows = map.rows.filter((r) => r.area === area); if (!rows.length) continue;
    out.push(`## ${area}`, '', '| id | name | state | editor = live | page data | owner rule |', '|---|---|---|---|---|---|');
    for (const r of rows) out.push(`| ${cell(r.id)} | ${cell(r.name)} | ${r.state} | ${r.editorMatchesLive == null ? '' : r.editorMatchesLive ? 'yes' : 'NO'} | ${cell(r.field)} | ${cell(r.ownerRule)} |`);
    out.push('');
  }
  return out.join('\n');
}

/** DESIGN CHECK input (phase 5 reads this): the rows a design may use = proven-data / proven-editor whose editor and
 * live page do not differ (editorMatchesLive not false). Approved code stays allowed separately. */
export const usableRows = (map) => (map?.rows ?? []).filter((r) => /^proven-/.test(r.state) && r.editorMatchesLive !== false);

// ------------------------------------------------------------------ the unknown-field alarm
/** Content keys: what a block SAYS, not a setting (never "unknown"). */
const CONTENT = new Set(['id', 'html', 'source', 'imageId', 'buttonText', 'buttonLink', 'altText', 'filename', 'formId', 'title', 'description', 'subtitle', 'url', 'accounts', 'marqueeItems', 'accordionItems', 'location', 'linkTo', 'nativeVideo', 'mapping', 'aspectRatio', 'wysiwyg', 'textAttributes', 'newWindow', 'newwindow', 'imageLink']);
/** The page-data keys the map knows (every row's "keys"). */
export function knownKeys(map) { const k = new Set(); for (const r of map.rows ?? []) for (const x of r.keys ?? []) k.add(x); return k; }
/** The block types / settings in a page document that no row covers (pure). Keys like "shape.dropShadow",
 * "text.containerStyles.blur", "layout.stickyScroll", "styles.sectionTheme", "section.divider", "block:<definitionName>". */
export function unknownFields(doc, map) {
  const known = knownKeys(map); const found = new Map();
  const add = (k, ex) => { if (!known.has(k) && !found.has(k)) found.set(k, ex); };
  const secs = (doc?.regions ?? []).flatMap((r) => r.sections ?? []);
  const footer = doc?.footer?.sections ?? []; // header-footer documents
  for (const s of [...secs, ...footer]) {
    for (const k of Object.keys(s)) if (!['id', 'fluidEngineContext', 'styles', 'regionId', 'parentSectionId', 'sourceSectionId', 'sectionName', 'sourceType', 'isCloneable', 'childrenEstimatedLayouts'].includes(k)) add(`section.${k}`, JSON.stringify(s[k]).slice(0, 80));
    for (const k of Object.keys(s.styles ?? {})) add(`styles.${k}`, JSON.stringify(s.styles[k]).slice(0, 80));
    const fe = s.fluidEngineContext; if (!fe) continue;
    for (const k of Object.keys(fe.gridSettings ?? {})) add(`grid.${k}`, JSON.stringify(fe.gridSettings[k]).slice(0, 80));
    for (const g of fe.gridContents ?? []) {
      for (const bp of ['desktop', 'mobile']) for (const k of Object.keys(g.layout?.[bp] ?? {})) if (!['start', 'end'].includes(k)) add(`layout.${k}`, JSON.stringify(g.layout[bp][k]).slice(0, 80));
      const c = g.content?.value; if (!c) continue;
      const def = String(c.definitionName ?? ''); const kind = KIND_OF[def] ?? def.split('.').pop();
      add(`block:${def}`, '');
      for (const [k, v] of Object.entries(c.value ?? {})) {
        if (CONTENT.has(k)) continue;
        if (k === 'containerStyles' && v && typeof v === 'object') { for (const ck of Object.keys(v)) add(`${kind}.containerStyles.${ck}`, JSON.stringify(v[ck]).slice(0, 80)); continue; }
        if (k === 'breakpointOverrides' && v && typeof v === 'object') { for (const [bp, o] of Object.entries(v)) for (const ok of Object.keys(o ?? {})) add(`${kind}.breakpointOverrides.${bp}.${ok}`, JSON.stringify(o[ok]).slice(0, 80)); continue; }
        add(`${kind}.${k}`, JSON.stringify(v).slice(0, 80));
      }
      if (kind === 'text') for (const m of String(c.value?.html ?? '').matchAll(/class="([^"]+)"/g)) for (const cl of m[1].split(/\s+/)) if (/^sqsrte-/.test(cl)) add(`text.class.${cl.replace(/--.*$/, '--*')}`, cl);
    }
  }
  return [...found.entries()].map(([key, example]) => ({ key, example }));
}
export const KIND_OF = { 'website.components.html': 'text', 'website.components.horizontalrule': 'line', 'website.components.imageFluid': 'image', 'website.components.shape': 'shape', 'website.components.button': 'button', 'website.components.code': 'code' };

/** Writes NEW unknown keys to knowledge/squarespace-map-unknown.md (one line each, never twice). Never throws. */
export function recordUnknown(items, { where = '', file = UNKNOWN_FILE } = {}) {
  try {
    if (!items?.length) return 0;
    let text = ''; try { text = fs.readFileSync(file, 'utf8'); } catch { text = '# Page-data fields the Squarespace map does not cover yet\n\nWritten by the tool whenever it reads a page (squarespace/sqsp-map.mjs recordUnknown). Each line: a field, an example value, where it was seen. Fix: test it on zz-map-test and add a row to knowledge/squarespace-map.json (with "keys"), then delete the line.\n\n'; }
    const have = new Set([...text.matchAll(/^- `([^`]+)`/gm)].map((m) => m[1]));
    const fresh = items.filter((i) => !have.has(i.key));
    if (!fresh.length) return 0;
    const day = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(file, text + fresh.map((i) => `- \`${i.key}\` e.g. ${String(i.example ?? '').replace(/`/g, "'").slice(0, 80)} (seen ${day}${where ? ` in ${where}` : ''})`).join('\n') + '\n');
    return fresh.length;
  } catch { return 0; }
}
/** The alarm in one call (used by every page read of the tool). Never throws; returns the number of new lines. */
export function noteUnknown(doc, where = '') {
  try { return recordUnknown(unknownFields(typeof doc === 'string' ? JSON.parse(doc) : doc, loadMap()), { where }); } catch { return 0; }
}

// ------------------------------------------------------------------ block count
/** The blocks of a page document (all sections). */
export function blockCount(doc) { return (doc?.regions ?? []).flatMap((r) => r.sections ?? []).reduce((n, s) => n + (s.fluidEngineContext?.gridContents?.length ?? 0), 0); }
export const blockCountNote = (n, page = '') => (n > BLOCK_LIMIT ? `BLOCK COUNT ${page ? `${page}: ` : ''}${n} blocks (Squarespace recommends at most ${BLOCK_LIMIT} per page): the page may load and edit slowly; merge texts / use fewer decorative blocks` : `block count ${page ? `${page}: ` : ''}${n} (limit ${BLOCK_LIMIT})`);

// ------------------------------------------------------------------ native first (at the moment of saving)
/** The map row a builder should use instead of a code block that draws `html` (pure). */
export function nativeRowFor(html) {
  const h = String(html ?? '');
  // a code block that RUNS A SCRIPT (8 Dec 2026, WRK HRD map: the row offered was "shape.corner-radius"): the native
  // map / embed block, or the owner's "OK CODE <name>"
  if (/<script\b/i.test(h)) return /leaflet|openstreetmap|maps\.google|google\.com\/maps|mapbox/i.test(h) ? 'block-type.map' : 'block-type.embed';
  if (/<iframe|<embed|<object/i.test(h)) return /maps\.google|google\.com\/maps/i.test(h) ? 'block-type.map' : /youtube|vimeo/i.test(h) ? 'block-type.video' : 'block-type.embed';
  if (/<svg\b|<img\b/i.test(h)) return 'block-type.image';
  if (/<hr\b|border-(top|bottom)\s*:|height\s*:\s*1px/i.test(h)) return 'block-type.line';
  if (/<details|<summary|accordion|aria-expanded/i.test(h)) return 'block-type.accordion';
  if (/<form\b|<input\b/i.test(h)) return 'block-type.form';
  if (/<a\b[^>]*class="[^"]*(btn|button)/i.test(h) || /<button\b/i.test(h)) return 'block-type.button';
  if (/box-shadow/i.test(h)) return 'shape.drop-shadow';
  if (/border-radius|background/i.test(h)) return 'shape.corner-radius';
  return 'block-type.text';
}
const codeBlocks = (doc) => { const m = new Map(); for (const s of (doc?.regions ?? []).flatMap((r) => r.sections ?? [])) for (const g of s.fluidEngineContext?.gridContents ?? []) { const c = g.content?.value; if (c?.definitionName === 'website.components.code') m.set(c.id, String(c.value?.html ?? '')); } return m; };
// a NEW code block is approved only by the approved-design snapshot or a real "OK CODE ..." board comment (work order 3
// W2 F, approvals.mjs); a free text ownerDecision approves nothing new
const approved = (html, page, allowed) => (allowed ?? []).some((a) => a && a.kind === 'code' && entryOk(a, 'save') && (a.snapshotText ? normText(html).includes(a.snapshotText) : !!a.match && html.includes(a.match)) && (!a.page || page == null || a.page === page));
/** A job's waiver for a code part: { mapRow, client, commentId }. Valid only for a no-native-way row AND a real board
 * comment of the owner on the card: "OK WAIVER <mapRow>" (work order 3 W2 F; a free text "ownerOk" is not enough).
 * comments = the card's comments (default: data/clients/<client>/job.json). */
export function waiverOk(waiver, map, { comments = null } = {}) {
  if (!waiver?.mapRow) return false;
  const r = (map?.rows ?? []).find((x) => x.id === waiver.mapRow);
  if (!r || r.state !== 'no-native-way') return false;
  return commentApproval(comments ?? cardComments(waiver.client), waiver.commentId, { kind: 'WAIVER', name: waiver.mapRow }).ok;
}
/** null when the save adds no code block (and changes none into new code) that lacks the owner's approval, else the
 * refusal text naming the native row. before / after = page documents (objects). */
export function nativeFirstRefusal(before, after, { page = null, allowed = [], waiver = null, map = null, comments = null } = {}) {
  const was = codeBlocks(before); const now = codeBlocks(after);
  // ADDED = a new code block id, or an empty code block that now holds code (a clean-up of an old code block is not
  // an addition: the gate still fails whatever is left)
  const added = [...now.entries()].filter(([id, html]) => html.trim() && !String(was.get(id) ?? '').trim() && !approved(html, page, allowed));
  // SMALL code blocks (owner 6 Dec 2026, code-size.mjs) need no per-item OK, up to SMALL_CODE_MAX on the page; past it
  // they all count again. A whole code section still needs his approval.
  const small = smallCodeIds(after); const smallNow = [...now.keys()].filter((id) => small.has(String(id)) && String(now.get(id)).trim()).length;
  const fresh = added.filter(([id]) => !(small.has(String(id)) && smallNow <= SMALL_CODE_MAX));
  if (!fresh.length) return null;
  let m = map; if (!m) { try { m = loadMap(); } catch { m = { rows: [] } } }
  if (waiverOk(waiver, m, { comments })) return null;
  const rows = [...new Set(fresh.map(([, h]) => nativeRowFor(h)))];
  const state = (id) => (m.rows ?? []).find((r) => r.id === id)?.state ?? 'not in the map';
  return `NATIVE FIRST: NOT SAVED - this save adds ${fresh.length} code block(s) the owner has not approved (block ${fresh.slice(0, 3).map(([id]) => id).join(', ')}). Use the native way instead: ${rows.map((r) => `${r} (${state(r)}; node scripts/sqsp-map.mjs find "${r}")`).join(', ')}. A code part is saved only when it is in the approved design (snapshot) or in design/allowed-code.json with the owner's board comment "OK CODE <name>" (commentId), or when the job names a map row with state no-native-way and his board comment "OK WAIVER <map row>" (waiver { mapRow, client, commentId })`;
}
/** The map row for a CSS property a page part may not set (pure). */
export function cssNativeRow(prop) {
  const p = String(prop ?? '').toLowerCase();
  if (/^button|^link/.test(p)) return 'site-style.buttons';
  if (/font|letter-spacing|line-height|text-transform/.test(p)) return 'site-style.fonts';
  if (/^color$|fill/.test(p)) return 'text.colour';
  if (/text-decoration/.test(p)) return 'text.highlight';
  if (/radius/.test(p)) return 'shape.corner-radius';
  if (/^border|outline/.test(p)) return 'shape.stroke';
  if (/padding|margin|gap|top|bottom|left|right/.test(p)) return 'block.toolbar.align-vertically';
  if (/width|height/.test(p)) return 'section.gap';
  if (/background/.test(p)) return 'block.design.background';
  if (/opacity/.test(p)) return 'block.design.opacity';
  if (/display|visibility/.test(p)) return 'block.layers.hide-on-phone';
  return 'section.theme';
}
/** The job's waiver from the environment (SQSP_NATIVE_WAIVER = '{"mapRow":"...","client":"...","commentId":"..."}'), or null. */
export const envWaiver = () => { try { const w = JSON.parse(process.env.SQSP_NATIVE_WAIVER ?? 'null'); return w && typeof w === 'object' ? w : null; } catch { return null; } };
