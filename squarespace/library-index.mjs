// THE SITE'S PICTURE LIBRARY, BY FILE NAME (26 Nov 2026): which library item (imageId) holds a given card file. Built
// read-only from the site's own page documents (every image block's imageId and every section's backgroundImageId) and
// GET /api/content-items/<id> (its filename). A picture already uploaded once (by the editor's build or update) can then
// be placed through the page data without the editor (page-data study, FINDINGS 4.1).
// Cached in data/clients/<id>/library-index.json { "<name key>": { id, filename } }.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { readJson, gridSections } from './page-data-blocks.mjs';

/** A file name as the library knows it: no folder, no card prefix (12 characters + "-"), lower case, no extension. */
export const nameKey = (v) => decodeURIComponent(String(v ?? '').split(/[\\/]/).pop().split('?')[0]).replace(/\+/g, ' ').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/^[a-z0-9]{12}-/, '').replace(/[^a-z0-9]+/g, '');

/** Reads every built page of the client (read-only) and returns the index; cached on disk. */
export async function libraryIndex(tab, clientId, { log = () => {}, fresh = false } = {}) {
  const file = path.join(DATA, 'clients', clientId, 'library-index.json');
  const idx = fresh ? {} : readJson(file, {});
  const pages = Object.values(readJson(path.join(DATA, 'clients', clientId, 'build.json'))?.pages ?? {}).map((p) => p.urlId).filter(Boolean);
  const ids = new Set();
  for (const u of pages) {
    const doc = await tab.evaluate(async (u) => { try { const r = await fetch(`/${u}?format=json`, { credentials: 'include', cache: 'no-store' }); const cid = (await r.json()).collection?.id; if (!cid) return null; const d = await fetch(`/api/pages/by-collection-id/${cid}`, { credentials: 'include', cache: 'no-store' }); return d.ok ? await d.text() : null; } catch { return null; } }, u).catch(() => null);
    if (!doc) continue;
    let d; try { d = JSON.parse(doc); } catch { continue; }
    for (const s of gridSections(d)) {
      if (s.backgroundImageId) ids.add(s.backgroundImageId);
      for (const g of s.fluidEngineContext.gridContents) { const iid = g.content?.value?.value?.imageId; if (iid) ids.add(iid); }
    }
  }
  const known = new Set(Object.values(idx).flatMap((v) => v.ids ?? [v.id]));
  for (const id of ids) {
    if (known.has(id)) continue;
    const fn = await tab.evaluate(async (id) => { try { const r = await fetch(`/api/content-items/${id}`, { credentials: 'include' }); return r.ok ? (await r.json()).filename ?? null : null; } catch { return null; } }, id).catch(() => null);
    if (fn) { const k = nameKey(fn); const e = idx[k] ?? (idx[k] = { id, filename: fn, ids: [] }); e.ids = [...new Set([...(e.ids ?? [e.id]), id])]; }
  }
  // DEAD ITEMS (26 Nov: a hero's backgroundImageId pointed at a library item that was later removed, GET 404; the index still
  // listed it, so the background step said "already as the source" while the page showed no photo, round after round):
  // every cached id is asked again; a removed one leaves the index, and a file's id is its first item that still exists.
  const alive = async (id) => tab.evaluate(async (id) => { try { const r = await fetch(`/api/content-items/${id}`, { credentials: 'include', cache: 'no-store' }); return r.status; } catch { return 0; } }, id).catch(() => 0);
  let dead = 0;
  for (const [k, e] of Object.entries(idx)) {
    const live = [];
    for (const id of [...new Set(e.ids ?? [e.id])]) { const st = await alive(id); if (st === 404 || st === 410) dead++; else live.push(id); } // only a clear "gone" removes an id (a sign-in drop keeps it)
    if (!live.length) { delete idx[k]; continue; }
    e.ids = live; e.id = live.includes(e.id) ? e.id : live[0];
  }
  fs.writeFileSync(file, JSON.stringify(idx, null, 1));
  log(`  picture library: ${Object.keys(idx).length} file(s) known by name (${ids.size} picture id(s) on ${pages.length} page(s))${dead ? `; ${dead} removed library item(s) left the index` : ''}`);
  return idx;
}

/** Is this library item a copy of the plan file? (one file can be in the library several times: every upload is an item) */
export const sameFile = (idx, id, file) => !!id && (idx?.[nameKey(file)]?.ids ?? [idx?.[nameKey(file)]?.id]).includes(id);

/** The library item id of a plan file (or null). */
export const imageIdFor = (idx, file) => idx?.[nameKey(file)]?.id ?? null;

/** Adds library items the index does not know yet (a test copy's own pictures) by their file names. */
export async function learnIds(tab, idx, ids) {
  const known = new Set(Object.values(idx ?? {}).flatMap((v) => v.ids ?? [v.id]));
  for (const id of [...new Set(ids.filter(Boolean))]) {
    if (known.has(id)) continue;
    const fn = await tab.evaluate(async (id) => { try { const r = await fetch(`/api/content-items/${id}`, { credentials: 'include' }); return r.ok ? (await r.json()).filename ?? null : null; } catch { return null; } }, id).catch(() => null);
    if (fn) { const k = nameKey(fn); const e = idx[k] ?? (idx[k] = { id, filename: fn, ids: [] }); e.ids = [...new Set([...(e.ids ?? [e.id]), id])]; }
  }
  return idx;
}
