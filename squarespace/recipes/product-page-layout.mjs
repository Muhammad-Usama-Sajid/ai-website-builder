// RECIPE: THE PRODUCT PAGE LAYOUT of a Squarespace store (1 Dec 2026, Northwind Delta Trello revision "not appealing":
// the product photo touched the header and the footer, covers were cut to 3:4, the title was 68px).
// The new product pages are a SHARED "Product details" section (region type PDP_DETAILS) in the page document
//   GET/PUT /api/pages/by-content-item-id/<any product item id of the store>
// (found in the editor's own calls; the old template tweaks tweak-product-basic-item-* do NOT change these pages).
// jsonData.styles.layoutType = simple | wrap | full | half ("wrap" = photo edge to edge, no space);
// jsonData.layoutStyles.<layout>.<key> = the layout's settings (simple: widthOption full|inset, galleryAspectRatio
// "1 / 1" ..., contentHorizontalSpacing {value,unit}, contentVerticalAlignment top|center, ...).
// One change for EVERY product page of that store. Backup, one save in the save queue, read back; anything else
// changed = the backup is put back.
//   node squarespace/recipes/product-page-layout.mjs <siteUrl> <productItemId> get
//   SQSP_SITE_URL=<site> node squarespace/recipes/product-page-layout.mjs <siteUrl> <productItemId> set '<json>' [--dry]
//     json: {"layoutType":"simple","simple":{"widthOption":"inset","galleryAspectRatio":"1 / 1"}}
// Proven values (Northwind, pictures looked at 1440 + 390, visitor flow test 0 fails): layoutType simple, widthOption
// inset, galleryAspectRatio "1 / 1" for square covers, contentHorizontalSpacing 4vw.
import { withSite, writeGuard, saveBackup, hostOf } from '../site-styles-data.mjs';
import { withSaveLock } from '../runtime.js';
import { assertPageSave } from '../code-rules.mjs';
import { say, firstLine, isMain } from './common.mjs';

export const ENUMS = {
  layoutType: ['simple', 'wrap', 'full', 'half'],
  widthOption: ['full', 'inset'],
  galleryAspectRatio: ['1 / 1', '3 / 2', '2 / 3', '4 / 3', '3 / 4', '16 / 9', '21 / 9'],
  contentVerticalAlignment: ['top', 'center'],
  contentHorizontalAlignment: ['left', 'center', 'right'],
  galleryDesignType: ['slideshow', 'stacked', 'carousel'],
  galleryPlacement: ['left', 'right'],
};

/** The product-item section's jsonData in a page document (throws when the document has none). */
export function pdpSection(doc) {
  const region = (doc?.regions ?? []).find((r) => r.type === 'PDP_DETAILS');
  const sec = region?.sections?.find((s) => s.sectionDefinitionName === 'product-item');
  if (!sec?.jsonData?.styles) throw new Error('no Product details section (PDP_DETAILS / product-item) in this page document');
  return sec.jsonData;
}

/**
 * Applies the wanted changes to a COPY of the document. want = { layoutType?, <layout>: { key: value } }.
 * Values with a known list are checked; unknown layouts are refused. Returns { doc, diffs }.
 */
export function pdpChanges(doc, want) {
  const out = structuredClone(doc); const j = pdpSection(out); const diffs = [];
  for (const [k, v] of Object.entries(want)) {
    if (k === 'layoutType') {
      if (!ENUMS.layoutType.includes(v)) throw new Error(`layoutType "${v}" is not one of ${ENUMS.layoutType.join(', ')}`);
      if (j.styles.layoutType !== v) { diffs.push(`layoutType ${j.styles.layoutType} -> ${v}`); j.styles.layoutType = v; }
      continue;
    }
    if (!ENUMS.layoutType.includes(k)) throw new Error(`"${k}" is not a layout (${ENUMS.layoutType.join(', ')})`);
    const ls = (j.layoutStyles ??= {})[k] ??= {};
    for (const [key, val] of Object.entries(v)) {
      if (ENUMS[key] && !ENUMS[key].includes(val)) throw new Error(`${k}.${key} "${val}" is not one of ${ENUMS[key].join(', ')}`);
      if (JSON.stringify(ls[key]) !== JSON.stringify(val)) { diffs.push(`${k}.${key} ${JSON.stringify(ls[key])} -> ${JSON.stringify(val)}`); ls[key] = val; }
    }
  }
  return { doc: out, diffs };
}

async function job({ api, site, item, cmd, want, dry }) {
  const route = `/api/pages/by-content-item-id/${item}`;
  const read = async () => { const r = await api(route); if (r.status !== 200) throw new Error(`reading ${route}: HTTP ${r.status} ${r.text.slice(0, 120)}`); return r.text; };
  const run = async () => {
    const beforeText = await read(); const before = JSON.parse(beforeText);
    if (cmd === 'get') { say(JSON.stringify(pdpSection(before), null, 1)); return { ok: true }; }
    const { doc, diffs } = pdpChanges(before, want);
    say(`changes (${diffs.length}): ${diffs.join('; ') || 'none'}`);
    if (!diffs.length || dry) return { ok: true, diffs };
    const bfile = saveBackup(site, 'product-page', beforeText); say(`backup: ${bfile}`);
    // PHASE 3 (3 Dec 2026): the hidden-styling refusal (code-rules.mjs, the same check as the finish gate) before the PUT
    assertPageSave(beforeText, doc, { site });
    const put = await api(route, { method: 'PUT', json: JSON.stringify(doc) });
    say(`save: HTTP ${put.status}`);
    const now = JSON.parse(await read());
    const ok = put.status === 200 && JSON.stringify(pdpSection(now)) === JSON.stringify(pdpSection(doc));
    if (!ok) {
      if (JSON.stringify(now) !== JSON.stringify(before)) { const b = await api(route, { method: 'PUT', json: beforeText }); say(`not as asked: the backup is put back (HTTP ${b.status})`); }
      return { ok: false, diffs, backup: bfile };
    }
    say('saved and read back: exactly the asked change');
    say(`to undo: put ${bfile} back with the same PUT ${route}`);
    return { ok: true, diffs, backup: bfile };
  };
  return cmd === 'get' || dry ? run() : withSaveLock(run);
}

if (isMain(import.meta.url)) {
  const [site, item, cmd, json] = process.argv.slice(2).filter((a) => a !== '--dry');
  const dry = process.argv.includes('--dry');
  try {
    if (!site || !item || !['get', 'set'].includes(cmd) || (cmd === 'set' && !json)) throw new Error('usage: product-page-layout.mjs <siteUrl> <productItemId> get | set \'<json>\' [--dry]');
    const want = cmd === 'set' ? JSON.parse(json) : null;
    if (cmd === 'set' && !dry) await writeGuard(site);
    say(`PRODUCT PAGE LAYOUT ${cmd.toUpperCase()}: ${hostOf(site)}${dry ? ' (dry run)' : ''}`);
    const r = await withSite(site, ({ api }) => job({ api, site, item, cmd, want, dry }), { log: say });
    if (r.ok === false) process.exitCode = 1;
  } catch (e) { say(`PRODUCT PAGE LAYOUT STOPPED: ${firstLine(e)}`); process.exitCode = 1; }
}
