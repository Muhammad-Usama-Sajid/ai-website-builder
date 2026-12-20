// UPLOAD ONE PICTURE TO A SITE'S LIBRARY THROUGH THE EDITOR'S OWN CALLS (26 Nov 2026, owner: "build every fast
// method now; the editor is only the fallback"). The same flow the editor's image picker uses (read in its JS bundles,
// knowledge/page-data-study/FINDINGS.md 4.2):
//   1. GET  /api/media/auth/v1/library/authorization                      -> { token }
//      POST https://media-api.squarespace.com/user/authorize  (text/plain body = token, with credentials)
//   2. POST https://media-api.squarespace.com/uploads/image   (multipart "image"; X-Library-Id = websiteId,
//      X-Sqsp-Source "web upload", X-Sqsp-Retainmetadata)              -> { jobId, uploadToken?, libraryId, assetId, retryAfterMs? }
//   3. GET  https://media-api.squarespace.com/jobs/image/status?job-list=<jobId>  WITHOUT credentials (the service
//      answers credentialed calls without Allow-Credentials, so the browser blocks them: proven 26 Nov), every 2 s
//      until isActive is false -> [{ id, libraryId, status 3, isActive false, isSuccess true, assetId, assetRecord }]
//   4. POST (form-urlencoded: assetId, libraryId, recordType 2, collectionId?) to an asset-reference address
//      -> data.media[0].id = the library item id (the image block's imageId)
//      Tried in this order: /api/commondata/SaveMedia/asset-reference (with the page's collectionId, when given),
//      then /api/uploads/images/asset-reference (the editor's "transient image", no collection). The first that answers
//      200 with media[0].id is used; later ones are only tried when the earlier one REFUSED (so one upload = one item).
//   5. GET  /api/content-items/<id> proves the item exists (recordType 2, assetUrl).
// Everything runs inside a tab of the shared browser (same origin as the site, so the sign-in cookies and the crumb
// are the editor's own). All writes are inside the cross-process save lock (withSaveLock).
//   node squarespace/upload-image-data.mjs <siteUrl> <file> [--collection <collectionId>] [--dry] [--job <jobId>]
//   --job: an upload whose job already ran (a run that stopped after step 2): steps 3-5 only, no second upload.
// Library use (the other tools): import { uploadImage } from './upload-image-data.mjs';
//   const { imageId, assetUrl } = await uploadImage(siteUrl, file, { collectionId, dry, tab, log });
//   (pass your own tab of that site to reuse it; without one a tab is opened and closed again)
//   Never call it from inside withSaveLock (it takes the save lock itself; the file lock does not nest).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { uploadableFile } from './picture-type.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
import { withSaveLock } from './runtime.js';
import { stopAndTell } from './stop-tell.mjs';
import { ensureSignedIn } from './site-signin.mjs';
export const CDP = () => process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555';
const NL = String.fromCharCode(10);
const first = (e) => String(e?.message ?? e).split(NL)[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' };

/** The shared browser (3 tries, 120 s each) and ONE new tab on the site's robots.txt (same origin, no page scripts). */
export async function openSiteTab(siteUrl) {
  const { chromium } = require('playwright-core');
  let browser = null; let lastErr = null;
  for (let t = 1; t <= 3 && !browser; t++) {
    browser = await chromium.connectOverCDP(CDP(), { timeout: 120000 }).catch((e) => { lastErr = e; return null; });
    if (!browser && t < 3) await sleep(15000);
  }
  if (!browser) throw lastErr;
  const tab = await browser.contexts()[0].newPage();
  // the page load gets ONE more try after a timeout (3 Dec 2026, map trials: the site sometimes answers slowly)
  try {
    await tab.goto(`${siteUrl}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 120000 }).catch(async () => { await sleep(15000); await tab.goto(`${siteUrl}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 120000 }); });
  } catch (e) { await tab.close().catch(() => {}); await browser.close().catch(() => {}); throw e; }
  // the ONE sign-in handshake, like quick.mjs and focal-points (4 Dec 2026, Wellness: after a PC restart no tab of the
  // site had opened its editor, so the page list answered 401 while the site WAS signed in, and the tool stopped for
  // nothing). A real lost sign-in still stops and tells the board (site-signin.mjs, W3b G4).
  try { await ensureSignedIn(browser.contexts()[0], tab, new URL(siteUrl).origin, { log: (s) => console.log(s) }); } catch (e) { await tab.close().catch(() => {}); await browser.close().catch(() => {}); throw e; }
  // close(): only this tab, then DISCONNECT (the shared browser itself stays open).
  return { tab, close: async () => { await tab.close().catch(() => {}); await browser.close().catch(() => {}); } };
}

/** Runs in the page: one call with the editor's credentials and crumb. */
async function call({ url, method = 'GET', headers = {}, body = null, form = null, file = null, credentials = 'include' }) {
  const crumb = decodeURIComponent((document.cookie.match(/(?:^|;\s*)crumb=([^;]+)/) || [])[1] || '');
  const h = { ...headers };
  if (method !== 'GET' && crumb && url.startsWith('/')) h['X-CSRF-Token'] = crumb;
  let b = body;
  if (form) { h['Content-Type'] = 'application/x-www-form-urlencoded'; b = new URLSearchParams(Object.entries(form).filter(([, v]) => v != null && v !== '')).toString(); }
  if (file) {
    const bin = atob(file.b64); const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    b = new FormData(); b.append(file.field, new File([bytes], file.name, { type: file.type }), file.name);
  }
  try {
    const r = await fetch(url, { method, credentials, cache: 'no-store', headers: h, body: b });
    return { status: r.status, text: await r.text(), crumb: !!crumb };
  } catch (e) { return { status: 0, text: String(e?.message ?? e), crumb: !!crumb }; }
}
const json = (r) => { try { return JSON.parse(r.text); } catch { return null; } };

/** Uploads one picture file into the site's library; returns { imageId, assetUrl, assetId, websiteId, via, calls }. */
export async function uploadImage(siteUrl, filePath, { collectionId = null, dry = false, tab = null, log = console.log, jobId: resumeJob = null } = {}) {
  const site = String(siteUrl ?? '').replace(/\/$/, '');
  if (!/^https:\/\/[^/]+$/.test(site)) throw new Error(`not a site address: ${siteUrl}`);
  // 30 Nov 2026: a .png/.jpg whose bytes are another type (WEBP from an image CDN) is refused by Squarespace
  // ("ImageTypeNotRecognized"): upload a real PNG/JPG copy instead (squarespace/picture-type.mjs).
  if (!dry) filePath = await uploadableFile(filePath, { log });
  const type = MIME[path.extname(filePath).toLowerCase()];
  if (!type) throw new Error(`not a picture file (jpg, png, gif, webp): ${filePath}`);
  const bytes = fs.readFileSync(filePath);
  if (bytes.length > 20 * 1024 * 1024) throw new Error(`the file is over 20 MB (the editor's limit): ${filePath}`);
  const name = path.basename(filePath);
  let own = null;
  const calls = [];
  const go = async (q, label) => { const r = await tab.evaluate(call, q); calls.push({ label, method: q.method ?? 'GET', url: q.url, status: r.status, answer: r.text.slice(0, 600) }); return r; };
  try {
    // the tab is opened INSIDE the try: the finally closes it on success, error and timeout (1 Dec 2026, 34 tabs left open)
    if (!tab) { own = await openSiteTab(site); tab = own.tab; }
    // websiteId (= the library id) and the metadata switch, read from the site's context
    const ctxR = await go({ url: '/api/context/website' }, 'site context');
    if (ctxR.status === 401 || ctxR.status === 403) throw stopAndTell('sign-in lost', `not signed in to ${site} in the shared browser (HTTP ${ctxR.status})`, { site }); // W3b G4
    const ctx = json(ctxR) ?? {};
    let websiteId = ctx.website?.id ?? ctx.websiteId ?? null;
    if (!websiteId) { const h = json(await go({ url: '/?format=json' }, 'home json')); websiteId = h?.website?.id ?? h?.websiteSettings?.websiteId ?? null; }
    if (!websiteId) throw new Error('the site gave no website id');
    const retain = String(!!(ctx.website?.imageMetadataProcessingEnabled ?? ctx.imageMetadataProcessingEnabled));
    log(`UPLOAD ${name} (${Math.round(bytes.length / 1024)} KB, ${type}) to the library of ${site} (website ${websiteId})${collectionId ? `, collection ${collectionId}` : ''}${dry ? ' (dry run: nothing is uploaded)' : ''}`);
    if (dry) return { imageId: null, assetUrl: null, websiteId, dry: true, calls };
    return await withSaveLock(async () => {
      let u = { jobId: resumeJob };
      if (!resumeJob) {
      // 1. authorise the media service for this library (the token is good for about 15 minutes)
      const tokR = await go({ url: '/api/media/auth/v1/library/authorization' }, 'library token');
      const token = json(tokR)?.token;
      if (tokR.status !== 200 || !token) throw new Error(`no library token (HTTP ${tokR.status}: ${tokR.text.slice(0, 160)})`);
      const au = await go({ url: 'https://media-api.squarespace.com/user/authorize', method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: token }, 'media authorize');
      if (au.status < 200 || au.status >= 300) throw new Error(`the media service refused the sign-in (HTTP ${au.status}: ${au.text.slice(0, 160)})`);
      // 2. the upload: starts a job
      const up = await go({ url: 'https://media-api.squarespace.com/uploads/image', method: 'POST', headers: { 'X-Library-Id': websiteId, 'X-Sqsp-Source': 'web upload', 'X-Sqsp-Retainmetadata': retain }, file: { field: 'image', name, type, b64: bytes.toString('base64') } }, 'upload');
      u = json(up);
      if (up.status < 200 || up.status >= 300 || !u) throw new Error(`the upload was refused (HTTP ${up.status}: ${up.text.slice(0, 200)})`);
      log(`  uploaded: HTTP ${up.status} ${up.text.slice(0, 200)}`);
      } else log(`  resuming the upload job ${resumeJob} (no second upload)`);
      // 3. wait for the job (the editor polls every 2 s while the job is active)
      let job = null; const jobId = u.jobId ?? u.job?.id ?? u.id ?? null;
      if (jobId) {
        await sleep(Math.min(10000, Math.max(500, Number(u.retryAfterMs ?? u.checkStatusAfterMs ?? 1000))));
        for (let k = 0; k < 60; k++) {
          const js = await go({ url: `https://media-api.squarespace.com/jobs/image/status?job-list=${encodeURIComponent(jobId)}`, credentials: 'omit' }, `job status ${k + 1}`);
          const list = json(js); job = Array.isArray(list) ? list[0] : list?.[0] ?? list;
          if (js.status === 200 && job && job.isActive === false) break;
          await sleep(2000);
        }
        if (!job || job.isActive !== false) throw new Error(`the upload job ${jobId} did not finish in 2 minutes (last: ${JSON.stringify(job).slice(0, 200)})`);
        if (job.isSuccess === false || /fail|error|cancel|expire/i.test(String(job.state ?? ''))) throw new Error(`the upload job failed: ${JSON.stringify(job).slice(0, 300)}`);
        log(`  job finished: status ${job.status}, isSuccess ${job.isSuccess}, assetId ${job.assetId}`);
      }
      const assetId = job?.assetId ?? u.assetId ?? job?.asset?.id ?? null;
      const libraryId = job?.libraryId ?? u.libraryId ?? websiteId;
      if (!assetId) throw new Error(`the upload gave no asset id (upload: ${up.text.slice(0, 200)}; job: ${JSON.stringify(job).slice(0, 200)})`);
      // 4. the library item (asset reference)
      const tries = [];
      if (collectionId) tries.push({ url: '/api/commondata/SaveMedia/asset-reference', form: { assetId, libraryId, recordType: 2, collectionId } });
      tries.push({ url: '/api/uploads/images/asset-reference', form: { assetId, libraryId, recordType: 2 } });
      let item = null; let via = null;
      for (const t of tries) {
        const r = await go({ url: t.url, method: 'POST', form: t.form }, `asset reference ${t.url}`);
        const d = json(r); const m = d?.media?.[0] ?? d?.data?.media?.[0] ?? null;
        log(`  asset reference ${t.url}: HTTP ${r.status}${m?.id ? ` -> item ${m.id}` : ` ${r.text.slice(0, 160)}`}`);
        if (r.status === 200 && m?.id) { item = m; via = t.url; break; }
        if (r.status >= 200 && r.status < 300) break; // answered without an id: do not risk a second item
      }
      if (!item) throw new Error('no asset-reference address gave a library item (see calls)');
      // 5. read it back
      const back = await go({ url: `/api/content-items/${item.id}` }, 'read back');
      const b = json(back);
      if (back.status !== 200 || !b) throw new Error(`the library item ${item.id} cannot be read back (HTTP ${back.status})`);
      log(`  read back: item ${b.id} recordType ${b.recordType} ${b.filename} ${b.assetUrl}`);
      return { imageId: b.id ?? item.id, assetUrl: b.assetUrl ?? item.assetUrl ?? null, assetId, websiteId, via, filename: b.filename ?? name, recordType: b.recordType, calls };
    });
  } finally { if (own) await own.close(); }
}

// ---------------------------------------------------------------- CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.env.SQSP_SHARED_CDP) process.env.SQSP_SHARED_CDP = CDP(); // the save lock then spans every process
  const args = process.argv.slice(2);
  const ci = args.indexOf('--collection'); const ji = args.indexOf('--job');
  const collectionId = ci >= 0 ? args[ci + 1] : null; const jobId = ji >= 0 ? args[ji + 1] : null;
  const pos = args.filter((a, i) => !a.startsWith('--') && !(ci >= 0 && i === ci + 1) && !(ji >= 0 && i === ji + 1));
  const [siteUrl, file] = pos;
  if (!siteUrl || !file) { console.log('Usage: node squarespace/upload-image-data.mjs <siteUrl> <file> [--collection <collectionId>] [--dry]'); process.exit(1); }
  uploadImage(siteUrl, file, { collectionId, jobId, dry: args.includes('--dry') })
    .then((r) => { console.log(JSON.stringify({ ...r, calls: r.calls.map((c) => `${c.method} ${c.url} -> ${c.status}`) }, null, 1)); })
    .catch((e) => { console.log(`UPLOAD FAILED: ${first(e)}`); process.exitCode = 1; });
}
