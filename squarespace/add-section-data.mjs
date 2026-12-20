// ADD ONE BLANK FLUID ENGINE SECTION THROUGH THE EDITOR'S OWN CALLS (26 Nov 2026, owner: "build every fast method
// now; the editor is only the fallback"). The editor's "Add Section > Blank" flow (read in its JS bundles,
// knowledge/page-data-study/FINDINGS.md 3.3):
//   1. GET  /api/catalog-preview/blankFluidEngineSection                        -> { websiteId, sectionId (catalog), html }
//   2. POST /api/content/add/fluidEngineSection?sectionId=<that id>&sectionDefinitionName=fluidEngineSection
//      (body null, Content-Type application/json, X-CSRF-Token = crumb)         -> the new section (server-made id)
//   3. the editor inserts it after afterSectionId in the page region and saves the whole page:
//      PUT /api/pages/by-collection-id/<collectionId>
// Safe pattern (as desktop-layout-data.js / page-data-blocks.mjs): GET the page document, back it up, insert, PUT inside
// the cross-process save lock, GET it again; every OTHER section must be unchanged (keys sorted) and in the same order,
// and the new section must be there at the right place; on any difference the backup is PUT back.
//   node squarespace/add-section-data.mjs <siteUrl> </page-address | collectionId> [--after <sectionId>] [--dry] [--real-page]
//   (without --after the section goes at the end of the page)
// Library use: import { addSection } from './add-section-data.mjs';
//   const { sectionId } = await addSection(siteUrl, collectionId, { afterSectionId, dry, tab, log, page, realPage });
// Never call it from inside withSaveLock (it takes the save lock itself). Undo: restorePage(siteUrl, cid, backupFile) or --restore <backup.json>.
// Guard: only pages whose address has "test" or "copy" (pass page: '<urlId>'), until realPage is true.
// Rule: no editor tab may be open on that page while this runs (an open editor later saves its old copy).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openSiteTab, CDP } from './upload-image-data.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
import { withSaveLock } from './runtime.js';
import { assertPageSave } from './code-rules.mjs';
const NL = String.fromCharCode(10);
const first = (e) => String(e?.message ?? e).split(NL)[0];
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** Runs in the page: one call with the editor's credentials and crumb. */
async function call({ url, method = 'GET', body = null, json = false }) {
  const crumb = decodeURIComponent((document.cookie.match(/(?:^|;\s*)crumb=([^;]+)/) || [])[1] || '');
  const headers = {};
  if (method !== 'GET') { headers['X-CSRF-Token'] = crumb; if (json || body != null) headers['Content-Type'] = 'application/json'; }
  try {
    const r = await fetch(url, { method, credentials: 'include', cache: 'no-store', headers, body });
    return { status: r.status, text: await r.text(), crumb: !!crumb };
  } catch (e) { return { status: 0, text: String(e?.message ?? e), crumb: !!crumb }; }
}
const parse = (r) => { try { return JSON.parse(r.text); } catch { return null; } };

/** The collection id of a page address (3 tries). */
export async function collectionOf(tab, urlId) {
  for (let k = 1; k <= 3; k++) {
    const r = await tab.evaluate(call, { url: `/${String(urlId).replace(/^\//, '')}?format=json` });
    const id = parse(r)?.collection?.id; if (id) return id;
    await new Promise((w) => setTimeout(w, 5000));
  }
  throw new Error(`the page /${urlId} gave no collection id (3 tries)`);
}

/** Adds one blank Fluid Engine section after afterSectionId (null = at the end); returns { sectionId, index, backup, calls }. */
export async function addSection(siteUrl, collectionId, { afterSectionId = null, dry = false, tab = null, log = console.log, page = null, realPage = false, backupDir = null } = {}) {
  const site = String(siteUrl ?? '').replace(/\/$/, '');
  if (!/^https:\/\/[^/]+$/.test(site)) throw new Error(`not a site address: ${siteUrl}`);
  if (!/^[0-9a-f]{24}$/.test(String(collectionId))) throw new Error(`not a collection id: ${collectionId}`);
  if (!realPage && !/(test|copy)/i.test(String(page ?? ''))) throw new Error(`refused: the page ${page ? `/${page}` : `(collection ${collectionId}, address not given)`} is not a test copy (pass realPage: true / --real-page only after the method is proven on a copy)`);
  let own = null;
  const calls = [];
  const go = async (q, label) => { const r = await tab.evaluate(call, q); calls.push({ label, method: q.method ?? 'GET', url: q.url, status: r.status, answer: r.text.slice(0, 400) }); return r; };
  const docUrl = `/api/pages/by-collection-id/${collectionId}`;
  try {
    // the tab is opened INSIDE the try: the finally closes it on success, error and timeout (1 Dec 2026, 34 tabs left open)
    if (!tab) { own = await openSiteTab(site); tab = own.tab; }
    const b0 = await go({ url: docUrl }, 'page document');
    if (b0.status !== 200) throw new Error(`reading the page document failed (HTTP ${b0.status}: ${b0.text.slice(0, 160)})`);
    if (!b0.crumb) throw new Error('no crumb cookie in this tab (not signed in?): nothing is saved');
    const before = JSON.parse(b0.text);
    const region = (before.regions ?? []).find((r) => r.type === 'USER_PRIMARY') ?? before.regions?.[0];
    if (!region?.sections) throw new Error('the page document has no section region');
    const ids0 = region.sections.map((s) => s.id);
    const at = afterSectionId ? ids0.indexOf(afterSectionId) + 1 : ids0.length;
    if (afterSectionId && at === 0) throw new Error(`section ${afterSectionId} is not on this page (sections: ${ids0.join(', ')})`);
    log(`ADD SECTION: blank Fluid Engine section on ${site} collection ${collectionId}${page ? ` (/${page})` : ''} at place ${at + 1} of ${ids0.length + 1}${afterSectionId ? ` (after ${afterSectionId})` : ' (the end)'}${dry ? ' (dry run: nothing is saved)' : ''}`);
    const pre = await go({ url: '/api/catalog-preview/blankFluidEngineSection' }, 'blank section template');
    const tpl = parse(pre)?.sectionId;
    if (pre.status !== 200 || !tpl) throw new Error(`no blank section template (HTTP ${pre.status}: ${pre.text.slice(0, 160)})`);
    if (dry) return { sectionId: null, index: at, template: tpl, dry: true, calls };
    return await withSaveLock(async () => {
      // the document again inside the lock (another writer may have saved since)
      const b1 = await go({ url: docUrl }, 'page document (in the lock)');
      if (b1.status !== 200) throw new Error(`reading the page document failed (HTTP ${b1.status})`);
      const doc = JSON.parse(b1.text);
      const reg = (doc.regions ?? []).find((r) => r.id === region.id);
      const ids1 = reg.sections.map((s) => s.id);
      const at1 = afterSectionId ? ids1.indexOf(afterSectionId) + 1 : ids1.length;
      if (afterSectionId && at1 === 0) throw new Error(`section ${afterSectionId} left the page meanwhile`);
      const dir = backupDir ?? path.join(HERE, '..', 'data', 'section-data-backups', collectionId);
      fs.mkdirSync(dir, { recursive: true });
      const bf = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`); fs.writeFileSync(bf, b1.text);
      // the server makes the section
      const add = await go({ url: `/api/content/add/fluidEngineSection?sectionId=${encodeURIComponent(tpl)}&sectionDefinitionName=fluidEngineSection`, method: 'POST', json: true }, 'content add');
      const sec = parse(add);
      if (add.status !== 200 || !sec?.id) throw new Error(`the server made no section (HTTP ${add.status}: ${add.text.slice(0, 200)}); the page is unchanged`);
      log(`  the server made section ${sec.id} (HTTP ${add.status}; keys ${Object.keys(sec).join(',')})`);
      if (ids1.includes(sec.id)) throw new Error(`the server answered with a section id that is already on the page (${sec.id}); nothing is saved`);
      if (!sec.regionId) sec.regionId = reg.id; // as every saved section of the page region carries it
      reg.sections.splice(at1, 0, sec);
      // PHASE 3 (3 Dec 2026): the hidden-styling refusal (code-rules.mjs, the same check as the finish gate) before the PUT
      assertPageSave(b1.text, doc, { site });
      const put = await go({ url: docUrl, method: 'PUT', body: JSON.stringify(doc) }, 'page save');
      const back = await go({ url: docUrl }, 'read back');
      const restore = async (why) => {
        const r = await go({ url: docUrl, method: 'PUT', body: b1.text }, 'restore');
        const chk = await go({ url: docUrl }, 'read back after restore');
        const ok = chk.status === 200 && same(JSON.parse(chk.text), JSON.parse(b1.text));
        throw new Error(`${why}; the page document from before was put back (HTTP ${r.status}, ${ok ? 'read back equal' : 'READ BACK DIFFERS: check by hand'}; backup ${bf})`);
      };
      if (put.status !== 200) { if (back.status === 200 && back.text !== b1.text) await restore(`the save was refused (HTTP ${put.status}) but the page changed`); throw new Error(`the save was refused (HTTP ${put.status}: ${put.text.slice(0, 200)}); the page is unchanged`); }
      if (back.status !== 200) await restore(`reading the page back failed (HTTP ${back.status})`);
      const now = JSON.parse(back.text);
      const rn = (now.regions ?? []).find((r) => r.id === reg.id);
      const idsN = rn?.sections?.map((s) => s.id) ?? [];
      const want = [...ids1.slice(0, at1), sec.id, ...ids1.slice(at1)];
      if (JSON.stringify(idsN) !== JSON.stringify(want)) await restore(`the read-back order is ${idsN.join(',')}, expected ${want.join(',')}`);
      const old = new Map(JSON.parse(b1.text).regions.flatMap((r) => r.sections).map((s) => [s.id, s]));
      for (const s of now.regions.flatMap((r) => r.sections)) if (old.has(s.id) && !same(s, old.get(s.id))) await restore(`section ${s.id} changed in the read-back`);
      const otherRegions = (r) => (r.regions ?? []).filter((x) => x.id !== reg.id).map((x) => x);
      if (!same(otherRegions(now), otherRegions(JSON.parse(b1.text)))) await restore('another region changed in the read-back');
      const strip = (r) => { const { sections, ...rest } = r; return rest; };
      if (!same(strip(rn), strip(JSON.parse(b1.text).regions.find((x) => x.id === reg.id)))) await restore('the region settings changed in the read-back');
      const saved = rn.sections[at1];
      log(`  saved: HTTP ${put.status}; read back: ${idsN.length} sections, the new one ${saved.id} at place ${at1 + 1}, every other section unchanged; backup ${bf}`);
      return { sectionId: saved.id, index: at1, template: tpl, backup: bf, section: saved, calls };
    });
  } finally { if (own) await own.close(); }
}

/** Puts a page document backup back (inside the save lock) and reads it back; returns true when equal. */
export async function restorePage(siteUrl, collectionId, backupFile, { tab = null, log = console.log } = {}) {
  const site = String(siteUrl ?? '').replace(/\/$/, '');
  const text = fs.readFileSync(backupFile, 'utf8'); JSON.parse(text);
  let own = null;
  try {
    // the tab is opened INSIDE the try: the finally closes it on success, error and timeout (1 Dec 2026, 34 tabs left open)
    if (!tab) { own = await openSiteTab(site); tab = own.tab; }
    return await withSaveLock(async () => {
      const url = `/api/pages/by-collection-id/${collectionId}`;
      // a restore may not bring hidden styling back either (phase 3)
      const cur = await tab.evaluate(call, { url }); if (cur.status === 200) assertPageSave(cur.text, text, { site });
      const put = await tab.evaluate(call, { url, method: 'PUT', body: text });
      const back = await tab.evaluate(call, { url });
      const ok = put.status === 200 && back.status === 200 && same(JSON.parse(back.text), JSON.parse(text));
      log(`RESTORE ${backupFile}: PUT HTTP ${put.status}, read back ${ok ? 'equal to the backup' : `DIFFERENT (HTTP ${back.status})`}`);
      return ok;
    });
  } finally { if (own) await own.close(); }
}

// ---------------------------------------------------------------- CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.env.SQSP_SHARED_CDP) process.env.SQSP_SHARED_CDP = CDP(); // the save lock then spans every process
  const args = process.argv.slice(2);
  const ai = args.indexOf('--after'); const ri = args.indexOf('--restore');
  const afterSectionId = ai >= 0 ? args[ai + 1] : null; const restoreFile = ri >= 0 ? args[ri + 1] : null;
  const pos = args.filter((a, i) => !a.startsWith('--') && !(ai >= 0 && i === ai + 1) && !(ri >= 0 && i === ri + 1));
  const [siteUrl, target] = pos;
  if (!siteUrl || !target) { console.log('Usage: node squarespace/add-section-data.mjs <siteUrl> </page-address | collectionId> [--after <sectionId>] [--dry] [--real-page] [--restore <backup.json>]'); process.exit(1); }
  (async () => {
    const { tab, close } = await openSiteTab(String(siteUrl).replace(/\/$/, ''));
    try {
      const isId = /^[0-9a-f]{24}$/.test(target);
      const cid = isId ? target : await collectionOf(tab, target);
      const page = isId ? null : target.replace(/^\//, '');
      if (restoreFile) { const ok = await restorePage(siteUrl, cid, restoreFile, { tab }); if (!ok) process.exitCode = 1; return; }
      const r = await addSection(siteUrl, cid, { afterSectionId, dry: args.includes('--dry'), tab, page, realPage: args.includes('--real-page') });
      console.log(JSON.stringify({ ...r, section: r.section ? Object.keys(r.section) : undefined, calls: r.calls.map((c) => `${c.method} ${c.url} -> ${c.status}`) }, null, 1));
    } finally { await close(); }
  })().catch((e) => { console.log(`ADD SECTION FAILED: ${first(e)}`); process.exitCode = 1; });
}
