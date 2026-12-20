// THE LAST SAVE OF A PAGE (16 Dec 2026, owner OK to plan A "check queue"): every review must judge from a check NEWER
// than the page's last save (the About review of orla, 16 Dec 2026, judged from a finish check of the day before).
// So every save writes its time here, by plain code (no AI):
//   - a page document save (page-data-blocks.mjs saveDocument)  -> saves[<collection id>]
//   - a page's own CSS / header code (live-page-only.mjs savePageKit) -> saves[<collection id>] (kind "page-css")
//   - the site's Custom CSS (site-styles-data.mjs saveCustomCss)    -> saves.site (it can change ANY page)
// and which page address has which collection id (openSite, quick.mjs collectionId) -> pages[<urlId>].
// State: data/builder/saves/<host>.json { pages: { <urlId>: <cid> }, saves: { <cid> | "site": { at, kind } } }.
//   lastSaveOf(site, slug) -> { at, kind, from } | null: the newest of the page's own saves (its slug and new-<slug>),
//   the site-wide saves, and (older saves, before this record) the page's backup folders and its build record time.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';

export const savesDir = (data = DATA) => path.join(data, 'builder', 'saves');
export const hostOf = (site) => { try { return new URL(String(site).startsWith('http') ? site : `https://${site}`).host; } catch { return String(site ?? ''); } };
const fileOf = (site, data) => path.join(savesDir(data), `${hostOf(site)}.json`);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

/** A short cross-process lock (a directory; stale after 10 s; never hangs). */
function locked(dir, name, fn) {
  const d = path.join(dir, `${name}.lock`); fs.mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  for (;;) {
    try { fs.mkdirSync(d); break; } catch {
      try { if (Date.now() - fs.statSync(d).mtimeMs > 10000) { fs.rmSync(d, { recursive: true, force: true }); continue; } } catch { /* gone */ }
      if (Date.now() - t0 > 15000) break;
      const until = Date.now() + 25; while (Date.now() < until) { /* short spin */ }
    }
  }
  try { return fn(); } finally { fs.rmSync(d, { recursive: true, force: true }); }
}
function change(site, data, fn) {
  if (!site) return;
  const dir = savesDir(data); const f = fileOf(site, data);
  locked(dir, hostOf(site), () => {
    const s = readJson(f, {}); s.pages ??= {}; s.saves ??= {};
    fn(s);
    fs.writeFileSync(`${f}.tmp`, JSON.stringify(s, null, 1)); fs.renameSync(`${f}.tmp`, f);
  });
}

/** The page address <urlId> has the collection id <cid> (never throws: only a record). */
export function notePage(site, urlId, cid, { data = DATA } = {}) {
  try { if (urlId == null || !cid) return; const u = String(urlId).replace(/^\/+|\/+$/g, '') || 'home'; change(site, data, (s) => { s.pages[u] = cid; }); } catch { /* only a record */ }
}
/** A save went through: { cid } for one page, or { kind: 'site' } for a site-wide change (never throws). */
export function noteSave(site, { cid = null, kind = 'page', at = new Date().toISOString(), data = DATA } = {}) {
  try { const key = kind === 'site' ? 'site' : cid; if (!key) return; change(site, data, (s) => { s.saves[key] = { at, kind }; }); } catch { /* only a record */ }
}

const newestFile = (dir, keep = () => true) => {
  let best = 0;
  try { for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isFile() && keep(e.name)) { const t = fs.statSync(path.join(dir, e.name)).mtimeMs; if (t > best) best = t; } } catch { /* none */ }
  return best;
};

/**
 * The page's last save (pure on the files): { at (ISO), kind, from } or null when nothing is known.
 * clientId (optional) adds the build record's own build time (design/layout/<slug>.built.json "at"; NOT the file time:
 * the finish check writes its gate result into that file).
 */
export function lastSaveOf(site, slug, { data = DATA, clientId = null } = {}) {
  const s = readJson(fileOf(site, data), {});
  const plain = String(slug).replace(/^new-/, '');
  const names = [plain, `new-${plain}`, ...(plain === 'home' ? [''] : [])];
  const cands = [];
  for (const n of names) { const cid = s.pages?.[n || 'home']; const v = cid ? s.saves?.[cid] : null; if (v?.at) cands.push({ at: v.at, kind: v.kind ?? 'page', from: `save record (${n || 'home'})` }); }
  if (s.saves?.site?.at) cands.push({ at: s.saves.site.at, kind: 'site', from: 'save record (site-wide CSS)' });
  // older saves (before this record): the backups each save makes first, per page address
  const host = hostOf(site).split('.')[0];
  for (const n of names.filter(Boolean)) {
    const t = newestFile(path.join(data, 'layout-edit', host, n, 'backups'));
    if (t) cands.push({ at: new Date(t).toISOString(), kind: 'page', from: `backup data/layout-edit/${host}/${n}/backups` });
  }
  if (clientId) { const b = readJson(path.join(data, 'clients', clientId, 'design', 'layout', `${plain}.built.json`), null); if (b?.at && Number.isFinite(Date.parse(b.at))) cands.push({ at: new Date(Date.parse(b.at)).toISOString(), kind: 'build', from: `build record ${plain}.built.json` }); }
  if (!cands.length) return null;
  return cands.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
}
