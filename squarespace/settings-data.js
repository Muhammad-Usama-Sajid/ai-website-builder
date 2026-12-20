// SECTION SETTINGS THROUGH THE PAGE DATA (25 Nov 2026): the PRIMARY path of the build's "settings" stage
// (copy-page.js settings()). The editor stage spread every misplaced block aside and placed it again with the mouse
// and keyboard (50+ minutes on one page, "rows failed: settings show 26 rows, not 32"). Everything of that stage that
// lives in the page document is written here in one save; the editor stage then only does what is NOT in the document
// (text refills, pictures, button and shape styles, image fit, newsletter, video, transforms) and anything this path
// could not do.
//
// In the document (GET /api/pages/by-collection-id/<collectionId>, the editor's own save address):
//   - each block's DESKTOP place: gridContents[].layout.desktop.start/end (cells: c1-c2 r1-r2 = x c1-1..c2-2, y r1-1..r2-2)
//     and its vertical alignment (layout.desktop.verticalAlignment), paired by the ids the build recorded (state.json);
//   - the section's DESKTOP rows: fluidEngineContext.gridSettings.breakpointSettings.desktop.rows;
//   - the section's gaps: gridSettings.columnGap / rowGap (px), when the source has them;
//   - the section's colour theme: styles.sectionTheme, and on design pages its height setting (custom, 0).
// Not in the document (or not proven): a background photo upload, Fit/Fill of a picture, button/shape styles,
// texts: they stay with the editor and are listed as such.
//
// Safety, as desktop-layout-data.js: inside the shared save queue GET -> backup (<copy>/settings-data-backups/) ->
// PUT -> GET: every sent value must read back, and everything else (contents, phone places, other fields) must be as
// before (keys sorted); on ANY difference the backup is PUT back and the path fails (the editor does the stage).
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/settings-data.js <copy name> [--only N] [--dry] [--real-page]
// On in the build with SETTINGS_DATA=1 or the marker data/builder/settings-data-approved (NOT yet with PHONE_DATA=1: a chain
// running with PHONE_DATA=1 would start writing at once; PHONE_DATA joins once the first real run is proven).
import { pacedEval } from './site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, PRACTICE } from './practice.js';
import { withSaveLock } from './runtime.js';
import { assertPageSave } from './code-rules.mjs';
import { fastOn } from './fast-methods.mjs';
import { libraryIndex, imageIdFor, sameFile, learnIds } from './library-index.mjs';
import { stopAndTell } from './stop-tell.mjs';

const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const NL = String.fromCharCode(10);
const first = (e) => String(e?.message ?? e).split(NL)[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const P = (t) => `c${t.col[0]}-${t.col[1]} r${t.row[0]}-${t.row[1]}`;
const gridSections = (d) => (d.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);

/** Is the page-data settings path switched on? */
export function settingsDataOn() {
  return fastOn('settings'); // always (the SETTINGS_KEYS / FAST_OFF switches are removed, W3b G1)
}

/** Runs in the page: GET or PUT the page document with the editor's own call. */
async function pageDoc({ id, body }) {
  const crumb = (document.cookie.match(/(?:^|; )crumb=([^;]+)/) || [])[1] || '';
  const r = await fetch(`/api/pages/by-collection-id/${id}`, body == null ? { credentials: 'include', cache: 'no-store' } : { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': decodeURIComponent(crumb) }, body });
  return { status: r.status, text: await r.text(), crumb: !!crumb };
}

/**
 * Plans the changes on a page document (mutates doc). Returns { changes, handled: Set of section indexes whose places,
 * rows and gaps are all done here, fallback: [{ si, why }] }.
 */
function planChanges(doc, src, state, only, { rawPage = null, lib = null, bgOnly = false } = {}) {
  const changes = []; const handled = new Set(); const fallback = [];
  const secs = gridSections(doc);
  if (secs.length !== src.sections.length) { fallback.push({ si: -1, why: `the page has ${secs.length} grid sections, the source ${src.sections.length}: sections cannot be told apart by order` }); return { changes, handled, fallback }; }
  for (const sec of src.sections) {
    const si = sec.index;
    if (!state.sections?.[si]?.done || (only && !(only instanceof Set ? only.has(si + 1) : si + 1 === only))) continue;
    const ds = secs[si]; const gs = ds.fluidEngineContext.gridSettings ?? {}; const gc = ds.fluidEngineContext.gridContents;
    const ids = state.sections[si].ids ?? {};
    let ok = true;
    // --background-only (the finish loop's BACKGROUND faults on a finished page): nothing but the photo is touched
    if (!bgOnly) {
    // places (desktop) and vertical alignment, by the recorded block ids
    for (const b of sec.blocks) {
      if (!Array.isArray(b.col) || !Array.isArray(b.row)) continue;
      const c = gc.find((g) => g.content?.value?.id === ids[b.id]);
      if (!c) { ok = false; fallback.push({ si, why: `${b.type} ${b.id}: its recorded block (${ids[b.id] ?? 'no id'}) is not in the section` }); continue; }
      const d = c.layout?.desktop; if (!d) { ok = false; fallback.push({ si, why: `${b.type} ${b.id}: no desktop layout in the document` }); continue; }
      const start = { x: b.col[0] - 1, y: b.row[0] - 1 }; const end = { x: b.col[1] - 2, y: b.row[1] - 2 };
      const va = b.type !== 'button' && /^(top|center|bottom)$/.test(b.valign ?? '') ? b.valign : null;
      const was = d.start && d.end ? `c${d.start.x + 1}-${d.end.x + 2} r${d.start.y + 1}-${d.end.y + 2}` : 'no place';
      if (d.start?.x !== start.x || d.start?.y !== start.y || d.end?.x !== end.x || d.end?.y !== end.y) { d.start = { ...d.start, ...start }; d.end = { ...d.end, ...end }; changes.push({ si, id: c.content.value.id, kind: 'place', start, end, line: `section ${si + 1}: ${b.type} ${was} -> ${P(b)}` }); }
      if (va && d.verticalAlignment !== va) { changes.push({ si, id: c.content.value.id, kind: 'valign', va, line: `section ${si + 1}: ${b.type} aligned ${d.verticalAlignment ?? '-'} -> ${va}` }); d.verticalAlignment = va; }
    }
    // gaps (only when the source has them)
    const wantGap = { col: sec.editor?.columnGap ?? sec.grid?.colGap ?? null, row: sec.editor?.rowGap ?? sec.grid?.rowGap ?? null };
    for (const [k, key] of [['col', 'columnGap'], ['row', 'rowGap']]) {
      if (wantGap[k] == null) continue;
      if (!gs[key] || gs[key].unit !== 'px') { ok = false; fallback.push({ si, why: `${key} is not a px value in the document` }); continue; }
      if (Math.abs(Number(gs[key].value) - Number(wantGap[k])) > 1) { changes.push({ si, kind: 'gap', key, value: Number(wantGap[k]), line: `section ${si + 1}: ${key} ${gs[key].value} -> ${wantGap[k]}px` }); gs[key].value = Number(wantGap[k]); }
    }
    // rows (desktop): the source's row count, at least the lowest block's end
    const dk = gs.breakpointSettings?.desktop;
    if (sec.editor?.rowCount) {
      if (!dk) { ok = false; fallback.push({ si, why: 'no desktop grid settings in the document' }); }
      else {
        const need = Math.max(...gc.map((g) => (g.layout?.desktop?.end?.y ?? 0) + 1));
        const r = Math.max(sec.editor.rowCount, need);
        if (dk.rows !== r) { changes.push({ si, kind: 'rows', rows: r, line: `section ${si + 1}: desktop rows ${dk.rows} -> ${r}${r !== sec.editor.rowCount ? ` (the lowest block ends on row ${need})` : ''}` }); dk.rows = r; }
      }
    }
    // theme, and the height setting of a tool-designed page
    if (sec.theme && ds.styles && ds.styles.sectionTheme !== undefined && ds.styles.sectionTheme !== sec.theme) { changes.push({ si, kind: 'theme', theme: sec.theme, line: `section ${si + 1}: theme ${ds.styles.sectionTheme} -> ${sec.theme}` }); ds.styles.sectionTheme = sec.theme; }
    if (src.design && ds.styles && (ds.styles.sectionHeight !== 'section-height--custom' || Number(ds.styles.customSectionHeight) !== 0)) { changes.push({ si, kind: 'height', line: `section ${si + 1}: height setting ${String(ds.styles.sectionHeight).replace('section-height--', '')} -> custom 0` }); ds.styles.sectionHeight = 'section-height--custom'; ds.styles.customSectionHeight = 0; }
    } // (not --background-only)
    // SECTION BACKGROUND PHOTO (page-data study 3.2): a plan background whose file is already in the site's library is set
    // as backgroundImageId + backgroundMode "image" (the overlay opacity kept); one not in the library stays with the editor.
    const bgFile = rawPage?.sections?.[si]?.background?.file;
    if (bgFile && ds.styles) {
      const want = imageIdFor(lib, bgFile);
      if (!want) fallback.push({ si, why: `background photo "${bgFile}" is not in the site's library yet (the editor uploads it)` });
      else if (!sameFile(lib, ds.backgroundImageId, bgFile) || ds.styles.backgroundMode !== 'image') { changes.push({ si, kind: 'bg', id: want, line: `section ${si + 1}: background photo ${ds.backgroundImageId ?? 'none'} -> ${want} (${bgFile})` }); ds.backgroundImageId = want; ds.styles.backgroundMode = 'image'; if (ds.styles.imageOverlayOpacity == null) ds.styles.imageOverlayOpacity = 0; }
    }
    if (ok) handled.add(si);
  }
  return { changes, handled, fallback };
}

/** Everything the path may change, removed (for the "nothing else changed" comparison). */
function strip(doc) {
  const c = structuredClone(doc);
  for (const s of gridSections(c)) {
    const gs = s.fluidEngineContext.gridSettings ?? {};
    delete gs.columnGap; delete gs.rowGap; if (gs.breakpointSettings?.desktop) delete gs.breakpointSettings.desktop.rows;
    if (s.styles) { delete s.styles.sectionTheme; delete s.styles.sectionHeight; delete s.styles.customSectionHeight; delete s.styles.backgroundMode; delete s.styles.imageOverlayOpacity; }
    delete s.backgroundImageId;
    for (const g of s.fluidEngineContext.gridContents) if (g.layout?.desktop) { delete g.layout.desktop.start; delete g.layout.desktop.end; delete g.layout.desktop.verticalAlignment; }
  }
  return JSON.stringify(canon(c));
}

/** Does the document read back carry every change? Returns the list of changes not found. */
function missingIn(doc, changes) {
  const secs = gridSections(doc); const out = [];
  for (const ch of changes) {
    const s = secs[ch.si]; if (!s) { out.push(ch.line); continue; }
    const gs = s.fluidEngineContext.gridSettings ?? {};
    const blk = ch.id ? s.fluidEngineContext.gridContents.find((g) => g.content?.value?.id === ch.id)?.layout?.desktop : null;
    const ok = ch.kind === 'place' ? blk && blk.start?.x === ch.start.x && blk.start?.y === ch.start.y && blk.end?.x === ch.end.x && blk.end?.y === ch.end.y
      : ch.kind === 'valign' ? blk && blk.verticalAlignment === ch.va
      : ch.kind === 'gap' ? Number(gs[ch.key]?.value) === ch.value
      : ch.kind === 'rows' ? gs.breakpointSettings?.desktop?.rows === ch.rows
      : ch.kind === 'theme' ? s.styles?.sectionTheme === ch.theme
      : ch.kind === 'height' ? s.styles?.sectionHeight === 'section-height--custom' && Number(s.styles?.customSectionHeight) === 0
      : ch.kind === 'bg' ? s.backgroundImageId === ch.id && s.styles?.backgroundMode === 'image' : false;
    if (!ok) out.push(ch.line);
  }
  return out;
}

/**
 * The settings stage through the page data. Returns { handled: Set of section indexes done here (the editor skips their
 * places, gaps and rows), changed, saved, fallback: [{ si, why }], ms }. Throws on any issue (the editor does it all).
 */
export async function settingsByData(name, { only = null, dry = false, real = false, bgOnly = false, log = console.log } = {}) {
  const T0 = Date.now();
  if (!process.env.SQSP_SHARED_CDP) throw new Error('SQSP_SHARED_CDP is not set: this path works only in a tab of the shared browser');
  const dir = path.join(DATA, 'copies', name);
  const src = readJson(path.join(dir, 'source.json')); const state = readJson(path.join(dir, 'state.json'));
  if (!src?.sections || !state?.urlId) throw new Error(`${name}: no source.json/state.json with sections and a page address`);
  if (!real && !/(test|copy)/i.test(state.urlId)) throw new Error(`refused: /${state.urlId} is not a test copy (pass --real-page for a real page)`);
  const bdir = path.join(dir, 'settings-data-backups');
  log(`SETTINGS PATH (page data): ${name} -> /${state.urlId}${dry ? ' (dry run: nothing is saved)' : ''}${only ? ` (section ${only} only)` : ''}`);
  const { hidden, ctx } = await practiceBrowser();
  try {
    const tab = await ctx.newPage();
    const rawPage = readJson(path.join(DATA, 'clients', src.client ?? '', 'design.json'))?.plan?.pages?.find((p) => p.slug === (src.page === 'home' ? '/' : `/${src.page}`)) ?? null;
    let lib = null;
    try {
      let cid = null;
      for (let k = 1; k <= 5 && !cid; k++) { // a lost sign-in (401 / 403) STOPS at once and is told on the board (W3b G4)
        await tab.goto(`${PRACTICE}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(() => {});
        cid = await tab.evaluate(async (u) => { const r = await fetch(`/${u}?format=json`, { credentials: 'include', cache: 'no-store' }); if (r.status === 401 || r.status === 403) return 'SIGN-IN ' + r.status; try { return (await r.json()).collection?.id ?? null; } catch { return null; } }, state.urlId).catch(() => null);
        if (String(cid).startsWith('SIGN-IN')) throw stopAndTell('sign-in lost', `/${state.urlId} answered HTTP ${String(cid).slice(8)}`, { site: PRACTICE });
        if (!cid) await sleep(k * 10000);
      }
      if (!cid) throw new Error(`the page /${state.urlId} gave no collection id`);
      if (src.client && rawPage?.sections?.some((q) => q.background?.file)) lib = await libraryIndex(tab, src.client, { log }).catch(() => ({}));
      return await withSaveLock(async () => {
        const before = await pacedEval(tab, pageDoc, { id: cid });
        if (before.status !== 200) throw new Error(`reading the page document failed (HTTP ${before.status})`);
        if (!before.crumb) throw new Error('no crumb cookie in this tab (not signed in?): nothing is saved');
        const doc = JSON.parse(before.text);
        if (lib) await learnIds(tab, lib, gridSections(doc).map((q) => q.backgroundImageId)); // the page's own photos by file name
        const { changes, handled, fallback } = planChanges(doc, src, state, only, { rawPage, lib, bgOnly });
        for (const c of changes) log(`  ${c.line}`);
        for (const f of fallback) log(`  EDITOR: ${f.si >= 0 ? `section ${f.si + 1}: ` : ''}${f.why}`);
        if (fallback.some((f) => f.si < 0)) throw new Error(fallback.find((f) => f.si < 0).why);
        if (dry || !changes.length) {
          log(`${dry ? 'DRY RUN' : 'SETTINGS PATH DONE'}: ${changes.length} change(s)${dry ? ' not saved' : ' (already as the source)'}; sections by page data: ${[...handled].map((i) => i + 1).join(', ') || 'none'}; by the editor: ${[...new Set(fallback.map((f) => f.si + 1))].join(', ') || 'none'}; ${Math.round((Date.now() - T0) / 1000)}s`);
          return { handled: dry ? new Set() : handled, changed: changes.length, saved: false, fallback, ms: Date.now() - T0 };
        }
        fs.mkdirSync(bdir, { recursive: true });
        const bf = path.join(bdir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
        fs.writeFileSync(bf, before.text);
        for (const old of fs.readdirSync(bdir).sort().slice(0, -20)) fs.rmSync(path.join(bdir, old), { force: true });
        // PHASE 3 (3 Dec 2026): the hidden-styling refusal (code-rules.mjs, the same check as the finish gate) before the PUT
        assertPageSave(before.text, doc, { site: PRACTICE });
        const put = await pacedEval(tab, pageDoc, { id: cid, body: JSON.stringify(doc) });
        const restore = async (why) => { const r = await pacedEval(tab, pageDoc, { id: cid, body: before.text }).catch((e) => ({ status: first(e) })); throw new Error(`${why}; the page document from before was put back (HTTP ${r.status}; backup ${bf})`); };
        const now = await pacedEval(tab, pageDoc, { id: cid });
        if (put.status !== 200) { if (now.status === 200 && now.text !== before.text) await restore(`the save was refused (HTTP ${put.status}) but the page changed`); throw new Error(`the save was refused (HTTP ${put.status}); the page is unchanged`); }
        if (now.status !== 200) await restore(`reading the page back failed (HTTP ${now.status})`);
        const after = JSON.parse(now.text);
        const lost = missingIn(after, changes);
        if (lost.length) await restore(`${lost.length} change(s) did not read back (${lost.slice(0, 3).join('; ')})`);
        if (strip(after) !== strip(JSON.parse(before.text))) await restore('something else in the document changed (contents, phone places or other fields)');
        log(`SETTINGS PATH DONE: ${changes.length} change(s) saved and read back; sections by page data: ${[...handled].map((i) => i + 1).join(', ') || 'none'}; by the editor: ${[...new Set(fallback.map((f) => f.si + 1))].join(', ') || 'none'}; ${Math.round((Date.now() - T0) / 1000)}s`);
        return { handled, changed: changes.length, saved: true, fallback, ms: Date.now() - T0 };
      });
    } finally { await tab.close().catch(() => {}); }
  } finally { await hidden.close().catch(() => {}); }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'settings-data.js') {
  const a = process.argv.slice(2);
  const flag = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : null);
  const log0 = console.log; const log = (...m) => log0(new Date().toTimeString().slice(0, 8), ...m);
  settingsByData(a[0], { bgOnly: a.includes('--background-only'), only: flag('--only') ? (String(flag('--only')).includes(',') ? new Set(String(flag('--only')).split(',').map(Number)) : Number(flag('--only'))) : null, dry: a.includes('--dry'), real: a.includes('--real-page'), log })
    .catch((e) => { log(`SETTINGS PATH FAILED: ${first(e)}`); process.exitCode = 1; });
}
