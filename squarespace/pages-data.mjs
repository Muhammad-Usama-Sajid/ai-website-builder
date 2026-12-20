// PAGES THROUGH THE PAGE DATA: create, duplicate and rename a page with the editor's own calls (one system, part 1,
// 29 Nov 2026; owner: "nothing uses the old editor"). Work order: knowledge/archive/work-orders/one-system-part-1-2026-11-29.md.
//
// RENAME (PROVEN 28 Nov 2026 on the Bloom delivery, 11 pages; data/clients/mz1bbc4de199/pages/delivery-28nov/):
//   Page Settings > Save = POST /api/commondata/SaveCollectionSettings, JSON { collectionData, memberAreaData: {} },
//   collectionData = GET /api/commondata/GetCollection?collectionId=<id> + features + password "" + collectionId.
//   Only title / navigationTitle / urlId change. Read back with the same GET: the three fields are the new ones and
//   every other field is the same (updatedOn / fullUrl / revalidateBefore may move); the menu groups are unchanged.
//   On any other difference the settings from before are sent back.
// CREATE (PROBE NEEDED): the editor's "Not Linked > + > Blank page" call is not in the tool's records yet.
//   squarespace/probe-page-calls.mjs records it on the PRACTICE site (phase B) and writes the recipe to
//   knowledge/page-data-study/page-calls.json (createBlankPage). Until then createPageData() says "PROBE NEEDED" and
//   hands THAT ONE task to the editor (the caller's editor step: practice.js createBlankPage + renamePage).
//   A recipe that is not proven yet runs only on the practice site (tryUnproven).
// DUPLICATE (from the editor's code, not tried yet): POST /api/commondata/CopyCollection, form collectionId=<id>
//   (the pages panel "Duplicate"; read in the editor bundle, data/revisions/solopreneur/migration/probe/js/).
//   Also runs only with tryUnproven until it is proven on the practice site.
//
// The same safety as page-data-blocks.mjs saveDocument: a backup of the page settings before every write
// (data/copies/site-backups/<host>/pages-data/), the write inside the shared save queue (runtime.js withSaveLock),
// read back, tried again up to 3 times (fast-methods.mjs retryPageData: each try reads the site again), then the
// editor for THAT ONE task (editorForOneTask: logged and put on the card). A page made by an earlier try is found and
// used, never made twice. An address another page already uses stops the step (STOPPED (page data): ...).
//
//   node squarespace/pages-data.mjs list   <siteUrl>
//   node squarespace/pages-data.mjs rename <siteUrl> <urlId|collectionId> "<Title>" <slug> [--nav "<Nav title>"] [--dry]
//   node squarespace/pages-data.mjs create <siteUrl> "<Title>" <slug> [--copy-from <urlId>] [--resume <cid>] [--dry]
//   Only the practice site (config.json) or a site in data/builder/own-sites.json. Exit code 2 = the editor must do it.
// Library use:
//   import { renamePageData, createPageData, duplicatePageData } from './pages-data.mjs';
//   const r = await renamePageData(tab, { page, title, slug }, { site, editor: async (task) => {...} });
//   r = { ok, via: 'page data' | 'editor' | null, cid, title, slug, editorLine?, why? }
//   Never call these from inside withSaveLock (they take the save lock themselves; the file lock does not nest).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { retryPageData, editorForOneTask, PAGE_DATA_TRIES } from './fast-methods.mjs';
import { withSaveLock } from './runtime.js';
import { stopAndTell } from './stop-tell.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RECIPE_FILE = path.join(HERE, '..', 'knowledge', 'page-data-study', 'page-calls.json');
export const OWN_PAGES = path.join(DATA, 'builder', 'own-pages.json');
export const SAVE_SETTINGS = '/api/commondata/SaveCollectionSettings';
export const COPY_COLLECTION = '/api/commondata/CopyCollection';
export const NOT_LINKED = '_hidden';
const NL = String.fromCharCode(10);
const firstLine = (e) => String(e?.message ?? e).split(NL)[0];
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
export const shortAnswer = (t) => { const s = String(t ?? ''); const h = s.match(/<h1[^>]*>([^<]{1,80})/i) || s.match(/<title[^>]*>([^<]{1,80})/i); return (h ? h[1] : s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 160); };

/** A stop: never tried again, never handed to the editor (fast-methods isStop: the name holds "Stop"). */
export class PageDataStop extends Error {
  constructor(message) { super(message); this.name = 'PageDataStop'; }
}

/** Runs in the page (same origin as the site): one call with the editor's sign-in cookies and crumb. */
// (file: { field, name, type, b64 } = one multipart file, as the editor's picture upload sends it)
export async function siteCall({ url, method = 'GET', json = null, form = null, raw = null, file = null, contentType = null, headers = {}, credentials = 'include' }) {
  const crumb = decodeURIComponent((document.cookie.match(/(?:^|;\s*)crumb=([^;]+)/) || [])[1] || '');
  const h = { ...headers }; let body;
  if (method !== 'GET' && crumb && url.startsWith('/')) h['X-CSRF-Token'] = crumb;
  if (json != null) { h['Content-Type'] = 'application/json'; body = typeof json === 'string' ? json : JSON.stringify(json); }
  else if (form != null) { h['Content-Type'] = 'application/x-www-form-urlencoded'; body = typeof form === 'string' ? form : new URLSearchParams(Object.entries(form).filter(([, v]) => v != null && v !== '')).toString(); }
  else if (raw != null) { if (contentType) h['Content-Type'] = contentType; body = raw; }
  else if (file) {
    const bin = atob(file.b64); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    body = new FormData(); body.append(file.field, new File([bytes], file.name, { type: file.type }), file.name);
  }
  try {
    const r = await fetch(url, { method, credentials, cache: 'no-store', headers: h, body });
    return { status: r.status, text: await r.text(), crumb: !!crumb };
  } catch (e) { return { status: 0, text: String(e?.message ?? e), crumb: !!crumb }; }
}

export const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };

/** go(q, label): one call through the tab; every call is listed in `calls` (method, address, status, answer start). */
export function caller(tab, calls = []) {
  const go = async (q, label) => {
    const r = await tab.evaluate(siteCall, q);
    calls.push({ label, method: q.method ?? 'GET', url: q.url, status: r.status, answer: String(r.text ?? '').slice(0, 600) });
    return { ...r, data: parse(r.text) };
  };
  go.calls = calls;
  // the site, so a stop names the RIGHT card (4 Dec 2026: the hold of a Wellness page list went to the chat card)
  try { go.site = new URL(tab.url()).origin; } catch { go.site = null; }
  return go;
}

/** The site's pages from /api/context/website siteLayout (the same list practice.js pageList reads). */
export function pagesOf(context) {
  return (context?.siteLayout ?? []).flatMap((l) => (l.links ?? []).flatMap(function all(x) {
    return [{ group: l.identifier, title: x.title ?? x.collectionTitle ?? null, url: x.urlId ?? x.fullUrl ?? null, id: x.collectionId ?? x.id ?? null }, ...(x.children ?? []).flatMap(all)];
  }));
}

/** Reads the page list and the website id. */
export async function readPages(go) {
  const r = await go({ url: '/api/context/website' }, 'page list');
  if (r.status === 401 || r.status === 403) throw stopAndTell('sign-in lost', `the page list answered HTTP ${r.status} (not signed in to the site in the shared browser)`, { site: go.site ?? null }); // W3b G4
  if (r.status !== 200 || !r.data) throw new Error(`reading the page list failed (HTTP ${r.status}: ${shortAnswer(r.text)})`);
  return { pages: pagesOf(r.data), websiteId: r.data.website?.id ?? r.data.websiteSettings?.websiteId ?? null, homepageId: r.data.homepageCollectionId ?? null };
}

/** The menu groups as a signature: which page sits in which group, in order. */
export const groupSig = (pages) => JSON.stringify(pages.map((p) => [p.group, p.id]));

export async function readCollection(go, cid) {
  const r = await go({ url: `/api/commondata/GetCollection?collectionId=${encodeURIComponent(cid)}` }, 'page settings');
  if (r.status !== 200 || !r.data?.id) throw new Error(`reading the page settings of ${cid} failed (HTTP ${r.status}: ${shortAnswer(r.text)})`);
  return r.data;
}

// ---------------------------------------------------------------- rename (proven)
/** Fields that may move by themselves on a rename (rename-api.mjs, 28 Nov). */
export const MOVING = new Set(['updatedOn', 'fullUrl', 'revalidateBefore', 'title', 'navigationTitle', 'urlId']);
/** What the editor stores when a Page Settings save meets a collection without features (both off). */
export const FEATURES = { relatedItems: { isEnabled: false }, productQuickView: { isEnabled: false } };
/** The body Page Settings > Save sends (captured 28 Nov: calls-rename-*.json). */
export const settingsBody = (c) => ({ collectionData: { ...c, features: c.features ?? FEATURES, password: '', collectionId: c.id }, memberAreaData: {} });
/** Fields other than the moving ones that differ between two reads of the page settings. */
export function collectionDiffs(c0, c1) {
  return Object.keys({ ...c0, ...c1 }).filter((k) => !MOVING.has(k) && JSON.stringify(c0[k]) !== JSON.stringify(c1[k]))
    .filter((k) => !(k === 'features' && c0.features == null && JSON.stringify(c1.features) === JSON.stringify(FEATURES)));
}
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
function checkName(title, slug) {
  if (!String(title ?? '').trim()) throw new Error('no page title given');
  if (!SLUG_RE.test(String(slug ?? ''))) throw new Error(`not a page address (small letters, digits and "-" only): "${slug}"`);
}

/** The settings backup (the same folder as the site's other backups). */
export function backupWriter(dir) {
  return (name, obj) => {
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, `${name}-${stamp()}.json`);
    fs.writeFileSync(f, JSON.stringify(obj, null, 1));
    return f;
  };
}
const hostOf = (site) => { try { return new URL(site).hostname; } catch { return 'unknown-site'; } };
export const backupDirFor = (site) => path.join(DATA, 'copies', 'site-backups', hostOf(site), 'pages-data');

/**
 * ONE try of a rename, inside the save queue: GET (backup) -> POST the settings with only the three fields changed ->
 * GET again and the page list again. Unchanged after a refused save: fails (tried again). Changed but not as wanted:
 * the settings from before are sent back, then it fails.
 */
export async function renameOnce(go, { cid, title, navTitle = title, slug }, { lock, backup, log = console.log }) {
  return lock(async () => {
    const c0 = await readCollection(go, cid);
    if (c0.title === title && c0.navigationTitle === navTitle && c0.urlId === slug) return { cid, title, slug, already: true, fullUrl: c0.fullUrl };
    const p0 = (await readPages(go)).pages;
    const bf = backup(`collection-${cid}-${c0.urlId}`, c0);
    const r = await go({ url: SAVE_SETTINGS, method: 'POST', json: settingsBody({ ...c0, title, navigationTitle: navTitle, urlId: slug }) }, 'rename');
    const c1 = await readCollection(go, cid);
    const p1 = (await readPages(go)).pages;
    const diffs = collectionDiffs(c0, c1);
    const got = c1.title === title && c1.navigationTitle === navTitle && c1.urlId === slug;
    const menuSame = groupSig(p0) === groupSig(p1);
    if (got && !diffs.length && menuSame) {
      log(`  renamed through the page data: HTTP ${r.status}; read back "${c1.title}" /${c1.urlId}; nothing else changed; backup ${bf}`);
      return { cid, title, slug, fullUrl: c1.fullUrl, backup: bf, status: r.status };
    }
    const untouched = !diffs.length && menuSame && c1.title === c0.title && c1.navigationTitle === c0.navigationTitle && c1.urlId === c0.urlId;
    if (untouched) throw new Error(`the save was refused (HTTP ${r.status}: ${shortAnswer(r.text)}); the page is unchanged`);
    const rb = await go({ url: SAVE_SETTINGS, method: 'POST', json: settingsBody(c0) }, 'restore');
    const what = !got ? `read back "${c1.title}" /${c1.urlId}` : diffs.length ? `other fields changed: ${diffs.join(', ')}` : 'the menu groups changed';
    throw new Error(`the page settings are not as wanted (${what}); the settings from before were sent back (HTTP ${rb.status}; backup ${bf})`);
  });
}

/** The tool's own-pages list follows a rename (or deleting that page later is refused). Best effort. */
export function ownRenamed(oldUrl, newUrl, { file = OWN_PAGES } = {}) {
  if (!oldUrl || !newUrl || oldUrl === newUrl) return false;
  const list = readJson(file, null); if (!Array.isArray(list)) return false;
  const e = list.find((p) => p.urlId === oldUrl); if (!e) return false;
  e.urlId = newUrl; e.renamedFrom = oldUrl;
  fs.writeFileSync(file, JSON.stringify(list, null, 1));
  return true;
}
/** Records a page the tool made (only these may ever be deleted). Best effort. */
export function ownAdded(urlId, title, { file = OWN_PAGES, site = null } = {}) {
  const list = readJson(file, []); if (!Array.isArray(list) || list.some((p) => p.urlId === urlId)) return false;
  list.push({ urlId, title, ...(site ? { site } : {}), createdAt: new Date().toISOString(), by: 'pages-data' });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(list, null, 1));
  return true;
}

function common(opts) {
  const log = opts.log ?? console.log;
  return {
    log,
    lock: opts.lock ?? withSaveLock,
    backup: opts.backup ?? backupWriter(opts.backupDir ?? backupDirFor(opts.site)),
    retry: { log, tries: opts.tries ?? PAGE_DATA_TRIES, ...(opts.sleep ? { sleep: opts.sleep } : {}), ...(opts.wait ? { wait: opts.wait } : {}) },
    task: { clientId: opts.clientId === undefined ? (process.env.SQSP_CLIENT_ID || null) : opts.clientId, log, ...(opts.comment ? { comment: opts.comment } : {}) },
    ownFile: opts.ownFile ?? OWN_PAGES,
  };
}

/** The page by address or collection id. */
const findPage = (pages, key) => pages.find((p) => p.id === key) ?? pages.find((p) => p.url === key) ?? null;
/** Another page that already has this address: a stop (two pages can never share one). */
function clash(pages, slug, cid) {
  const other = pages.find((p) => p.url === slug && p.id !== cid);
  if (other) throw new PageDataStop(`STOPPED (page data): the address /${slug} is already used by "${other.title}" (${other.id}); rename that page first`);
}

/**
 * Renames a page (Page Title, Navigation Title, URL slug). page = its address or collection id.
 * opts: site, lock, backupDir, log, sleep, wait, tries, clientId, comment, ownFile, dry,
 *       editor: async ({ cid, from, title, navTitle, slug }) => any (the editor does THAT ONE task; it is checked after).
 */
export async function renamePageData(tab, { page, title, navTitle = title, slug }, opts = {}) {
  const c = common(opts);
  checkName(title, slug);
  const go = caller(tab, opts.calls ?? []);
  const { pages } = await readPages(go);
  const from = findPage(pages, page);
  if (!from) throw new Error(`no page /${page} on the site`);
  clash(pages, slug, from.id);
  const label = `page /${from.url}, rename to "${title}" /${slug}`;
  if (opts.dry) { c.log(`DRY RUN: ${label} (nothing is sent)`); return { ok: true, dry: true, cid: from.id, title, slug, via: null }; }
  const r = await retryPageData(label, () => renameOnce(go, { cid: from.id, title, navTitle, slug }, c), c.retry);
  if (r.ok) {
    ownRenamed(from.url, slug, { file: c.ownFile });
    return { ok: true, via: 'page data', cid: from.id, title, slug, tries: r.tries, already: !!r.value.already, backup: r.value.backup ?? null, calls: go.calls };
  }
  const editorLine = editorForOneTask(`page /${from.url}`, `rename to "${title}" /${slug}`, r.why, { ...c.task, tries: r.tries });
  if (!opts.editor) return { ok: false, via: null, cid: from.id, title, slug, why: r.why, editorLine, calls: go.calls };
  await opts.editor({ cid: from.id, from, title, navTitle, slug });
  const now = await readCollection(caller(tab, go.calls), from.id);
  if (now.title !== title || now.urlId !== slug) throw new Error(`the editor did not rename /${from.url} either (now "${now.title}" /${now.urlId})`);
  ownRenamed(from.url, slug, { file: c.ownFile });
  return { ok: true, via: 'editor', cid: from.id, title, slug, editorLine, why: r.why, calls: go.calls };
}

// ---------------------------------------------------------------- create / duplicate
/** The recorded create call (written by probe-page-calls.mjs). null when it was never recorded. */
export function loadRecipes(file = RECIPE_FILE) { return readJson(file, null); }

/** Fills a recorded call for this site: {{websiteId}} and {{title}} (escaped for the body's kind). */
export function fillRecipe(recipe, { websiteId, title = 'New Page' }) {
  const kind = String(recipe.contentType ?? '');
  const t = /json/.test(kind) ? JSON.stringify(String(title)).slice(1, -1) : /urlencoded/.test(kind) ? encodeURIComponent(String(title)) : String(title);
  const fill = (s) => String(s ?? '').split('{{websiteId}}').join(websiteId ?? '').split('{{title}}').join(t);
  const q = { url: fill(recipe.path), method: recipe.method ?? 'POST' };
  if (recipe.body != null && recipe.body !== '') { q.raw = fill(recipe.body); q.contentType = recipe.contentType ?? null; }
  return q;
}

/**
 * Makes a recorded editor call into a recipe for any site (used by the probe): the address without host and crumb,
 * the site's own website id as {{websiteId}}, and the default title the editor sent (if given) as {{title}}.
 */
export function recipeFromCall(call, { websiteId, title = null, site = null, at = new Date().toISOString() } = {}) {
  const u = new URL(call.url, 'https://x.invalid');
  u.searchParams.delete('crumb');
  const swap = (s) => {
    let out = String(s ?? '');
    if (websiteId) out = out.split(websiteId).join('{{websiteId}}');
    if (title) out = out.split(title).join('{{title}}');
    return out;
  };
  return { method: call.method, path: swap(`${u.pathname}${u.search}`), contentType: call.contentType ?? null, body: call.body == null ? null : swap(call.body), recordedOn: site, at, proven: false };
}

/** The pages in `after` that were not in `before` (by collection id). */
export const newPages = (before, after) => after.filter((p) => p.id && !before.some((b) => b.id === p.id));

/** Which way a new page is made: 'copy' (CopyCollection), 'recipe' (the recorded blank-page call) or why not. */
export function createRoute({ copyFrom = null, recipes = null, tryUnproven = false } = {}) {
  if (copyFrom) {
    const proven = !!recipes?.copyCollection?.proven;
    return proven || tryUnproven ? { route: 'copy', proven } : { route: null, why: 'PROBE NEEDED: the page-data duplicate (CopyCollection) is not proven yet; prove it on the practice site first (pages-data.mjs create ... --copy-from)' };
  }
  const recipe = recipes?.createBlankPage ?? null;
  if (!recipe) return { route: null, why: 'PROBE NEEDED: the editor\'s create-page call is not recorded yet (squarespace/probe-page-calls.mjs on the practice site)' };
  if (!recipe.proven && !tryUnproven) return { route: null, why: 'PROBE NEEDED: the recorded create-page call is not proven yet; prove it on the practice site first (pages-data.mjs create on the practice site)' };
  return { route: 'recipe', recipe, proven: !!recipe.proven };
}

/**
 * ONE try of making the page, inside the save queue. A page that an earlier try made (it is in the list now and was not
 * before the first try) is used: a page is never made twice. More than one new page: a stop (look at the site first).
 */
export async function createOnce(go, st, { lock, log = console.log }) {
  return lock(async () => {
    const pick = (made, answerId) => {
      if (!made.length) return null;
      const byAnswer = answerId ? made.find((p) => p.id === answerId) : null;
      if (byAnswer) { if (made.length > 1) log(`  NOTE: ${made.length - 1} other new page(s) appeared meanwhile: ${made.filter((p) => p !== byAnswer).map((p) => `/${p.url}`).join(', ')}`); return byAnswer; }
      if (made.length > 1) throw new PageDataStop(`STOPPED (page data): ${made.length} new pages appeared (${made.map((p) => `/${p.url}`).join(', ')}); look at the site before making another`);
      return made[0];
    };
    const earlier = pick(newPages(st.before, (await readPages(go)).pages), null);
    if (earlier) { log(`  a page made by an earlier try is used: /${earlier.url} (${earlier.id})`); return earlier; }
    const r = await go(st.call, `create (${st.route})`);
    const answerId = r.data?.id ?? r.data?.collection?.id ?? r.data?.collectionId ?? null;
    const made = pick(newPages(st.before, (await readPages(go)).pages), answerId);
    if (made) { log(`  made through the page data (${st.route}): HTTP ${r.status}; new page /${made.url} (${made.id}) in ${made.group}`); return made; }
    throw new Error(`the create call answered HTTP ${r.status} (${shortAnswer(r.text)}) but no new page is in the page list`);
  });
}

/** Marks a recipe proven in the recipe file after a full check passed on the practice site. Best effort. */
export function markProven(key, { file = RECIPE_FILE, site = null } = {}) {
  const all = readJson(file, {}) ?? {};
  all[key] = { ...(all[key] ?? {}), proven: true, provenAt: new Date().toISOString(), provenOn: site };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(all, null, 1));
  return all[key];
}

/**
 * Creates a page in Not Linked with this title and address (copyFrom: as a copy of that page). Then names it with the
 * proven rename, checks it is in Not Linked, and records it as the tool's own page.
 * opts: site, recipes, recipeFile, tryUnproven, resumeCid, lock, backupDir, log, sleep, wait, tries, clientId, comment,
 *       ownFile, dry, editor: async ({ title, slug, copyFrom }) => any (the editor makes AND names it; checked after),
 *       renameEditor (the editor for the rename task only).
 */
export async function createPageData(tab, { title, slug, copyFrom = null }, opts = {}) {
  const c = common(opts);
  checkName(title, slug);
  const go = caller(tab, opts.calls ?? []);
  const { pages, websiteId } = await readPages(go);
  const same = pages.find((p) => p.url === slug);
  if (same && same.title === title) { c.log(`  page "${title}" /${slug} already exists (${same.id}): not made again`); return { ok: true, existed: true, via: null, cid: same.id, title, slug, group: same.group, calls: go.calls }; }
  clash(pages, slug, opts.resumeCid ?? null);
  const label = `new page "${title}" /${slug}${copyFrom ? ` (copy of /${copyFrom})` : ''}`;
  let made = opts.resumeCid ? findPage(pages, opts.resumeCid) : null;
  if (opts.resumeCid && !made) throw new Error(`the page ${opts.resumeCid} of the earlier run is not on the site`);
  let route = made ? { route: 'resume' } : createRoute({ copyFrom, recipes: opts.recipes === undefined ? loadRecipes(opts.recipeFile) : opts.recipes, tryUnproven: !!opts.tryUnproven });
  let source = null;
  if (route.route === 'copy') { source = findPage(pages, copyFrom); if (!source) throw new Error(`no page /${copyFrom} to copy`); }
  if (opts.dry) { c.log(`DRY RUN: ${label}: ${route.route ? `the page data would make it (${route.route}${route.proven === false ? ', not proven yet' : ''})` : route.why}`); return { ok: true, dry: true, via: null, route: route.route, why: route.why ?? null, title, slug }; }
  const toEditor = async (why, tries) => {
    const editorLine = editorForOneTask(`site ${hostOf(opts.site)}`, `create the page "${title}" /${slug}`, why, { ...c.task, tries });
    if (!opts.editor) return { ok: false, via: null, title, slug, why, editorLine, probeNeeded: /^PROBE NEEDED/.test(why), calls: go.calls };
    await opts.editor({ title, slug, copyFrom });
    const now = findPage((await readPages(caller(tab, go.calls))).pages, slug);
    if (!now || now.title !== title) throw new Error(`the editor did not make "${title}" /${slug} either`);
    ownAdded(slug, title, { file: c.ownFile, site: opts.site });
    return { ok: true, via: 'editor', cid: now.id, title, slug, group: now.group, why, editorLine, calls: go.calls };
  };
  if (!made) {
    if (!route.route) { c.log(`PAGE DATA: ${label}: ${route.why}`); return toEditor(route.why, 0); }
    const st = { before: pages, route: route.route, call: route.route === 'copy' ? { url: COPY_COLLECTION, method: 'POST', form: { collectionId: source.id } } : fillRecipe(route.recipe, { websiteId, title }) };
    const r = await retryPageData(label, () => createOnce(go, st, c), c.retry);
    if (!r.ok) return toEditor(r.why, r.tries);
    made = r.value;
    // remembered at once (only the tool's own pages may ever be deleted), under the address it has now
    ownAdded(made.url, title, { file: c.ownFile, site: opts.site });
  }
  const ren = await renamePageData(tab, { page: made.id, title, slug }, { ...opts, calls: go.calls, editor: opts.renameEditor });
  const after = findPage((await readPages(go)).pages, made.id);
  const inNotLinked = after?.group === NOT_LINKED;
  if (!inNotLinked) c.log(`  NOTE: the new page /${after?.url ?? slug} is in the menu group "${after?.group}", not in Not Linked`);
  if (ren.ok && inNotLinked && route.proven === false && opts.markProven !== false) {
    markProven(route.route === 'copy' ? 'copyCollection' : 'createBlankPage', { file: opts.recipeFile ?? RECIPE_FILE, site: opts.site ?? null });
    c.log(`  PROVEN: the page-data ${route.route === 'copy' ? 'duplicate' : 'create'} worked on ${hostOf(opts.site)} (made, named, read back, in Not Linked)`);
  }
  return { ok: ren.ok, via: ren.ok ? (ren.via === 'editor' ? 'page data + editor rename' : 'page data') : null, route: route.route, cid: made.id, title, slug, group: after?.group ?? null, inNotLinked, rename: ren, editorLine: ren.editorLine ?? null, calls: go.calls };
}

/** A copy of an existing page, named and in Not Linked (the pages panel's Duplicate, by the page data). */
export const duplicatePageData = (tab, { from, title, slug }, opts = {}) => createPageData(tab, { title, slug, copyFrom: from }, opts);

// ---------------------------------------------------------------- CLI
/** Only the practice site or a site the owner chose for a card (the same rule as practice.js). */
export function allowedSite(site, { config = readJson(path.join(DATA, '..', 'config.json'), {}), ownSites = readJson(path.join(DATA, 'builder', 'own-sites.json'), []) } = {}) {
  const clean = (u) => String(u ?? '').replace(/\/+$/, '');
  const s = clean(site);
  const practice = clean(config?.squarespace?.practiceSite?.url);
  return { ok: !!s && (s === practice || (ownSites ?? []).some((o) => clean(o.url) === s)), practice: !!s && s === practice };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
  // 6 Dec 2026 (WRK HRD revision): skip the value right AFTER a value flag by position; before, a title equal to the
  // --nav value ("Menu" --nav "Menu") was dropped from the positional arguments too
  const valueAt = new Set(args.flatMap((a, i) => (['--nav', '--copy-from', '--resume'].includes(a) ? [i + 1] : [])));
  const pos = args.filter((a, i) => !a.startsWith('--') && !valueAt.has(i));
  const [cmd, siteArg] = pos; const site = String(siteArg ?? '').replace(/\/+$/, '');
  const usage = 'Usage: node squarespace/pages-data.mjs list|rename|create <siteUrl> ... (see the top of the file)';
  const allow = allowedSite(site);
  if (!cmd || !site) { console.log(usage); process.exit(1); }
  if (!allow.ok) { console.log(`REFUSED: ${site} is not the practice site or a site in data/builder/own-sites.json`); process.exit(1); }
  const { openSiteTab } = await import('./upload-image-data.mjs');
  const own = await openSiteTab(site);
  try {
    const opts = { site, dry: args.includes('--dry'), tryUnproven: allow.practice };
    let r;
    if (cmd === 'list') { r = (await readPages(caller(own.tab))).pages; for (const p of r) console.log(`${p.group}\t/${p.url}\t${p.title}\t${p.id}`); }
    else if (cmd === 'rename') r = await renamePageData(own.tab, { page: pos[2], title: pos[3], navTitle: flag('--nav') ?? pos[3], slug: pos[4] }, opts);
    else if (cmd === 'create') r = await createPageData(own.tab, { title: pos[2], slug: pos[3], copyFrom: flag('--copy-from') }, { ...opts, resumeCid: flag('--resume') });
    else { console.log(usage); process.exitCode = 1; }
    if (r && cmd !== 'list') { console.log(JSON.stringify({ ...r, calls: (r.calls ?? []).map((q) => `${q.method} ${q.url} -> ${q.status}`) }, null, 1)); if (!r.ok) process.exitCode = 2; }
  } catch (e) { console.log(`PAGES DATA FAILED: ${firstLine(e)}`); process.exitCode = 1; } finally { await own.close(); }
}
