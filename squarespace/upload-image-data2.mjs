// UPLOAD ONE PICTURE TO A SITE'S LIBRARY, WITH THE ONE-SYSTEM SAFETY (29 Nov 2026, one system part 1). The calls are
// the ones of upload-image-data.mjs (PROVEN: 26-28 Nov, real uploads on Bloom and other sites: HTTP 202 { jobId,
// checkStatusAfterMs }, the job status [{ isActive false, isSuccess true, assetId }], SaveMedia/asset-reference
// { media: [{ id }] }). That file stays as it is (a running build loads it); this one adds what it lacks:
//   - tried again up to 3 times (fast-methods.mjs retryPageData), and a retry CONTINUES where the last try stopped:
//     an upload whose job exists is never sent again (the job is polled again), a library item that exists is only
//     read back again. One file = one upload = one library item;
//   - an asset-reference call that answered without an item id is not sent again (a second item could appear): the
//     editor then does that one upload;
//   - after 3 failed tries the editor does THAT ONE upload (editorForOneTask: logged, put on the card);
//   - everything can be handed in (tab, save lock, sleep), so it is tested with recorded answers, no browser.
//   node squarespace/upload-image-data2.mjs <siteUrl> <file> [--collection <collectionId>] [--job <jobId>] [--dry]
// Library use:
//   import { uploadImageSafe } from './upload-image-data2.mjs';
//   const r = await uploadImageSafe(siteUrl, file, { collectionId, tab, log, editor: async ({ file }) => ({ imageId }) });
//   r = { ok, imageId, assetUrl, via: 'page data' | 'editor' | null, uploads, tries, editorLine?, why? }
//   Never call it from inside withSaveLock (it takes the save lock itself; the file lock does not nest).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { retryPageData, editorForOneTask, PAGE_DATA_TRIES } from './fast-methods.mjs';
import { withSaveLock } from './runtime.js';
import { caller, shortAnswer, allowedSite } from './pages-data.mjs';
import { stopAndTell } from './stop-tell.mjs';

export const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' };
export const MAX_BYTES = 20 * 1024 * 1024;
const MEDIA = 'https://media-api.squarespace.com';
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The file checks of the editor's picker: a picture type, at most 20 MB. */
export function pictureFile(filePath) {
  const type = MIME[path.extname(String(filePath)).toLowerCase()];
  if (!type) throw new Error(`not a picture file (jpg, png, gif, webp): ${filePath}`);
  const bytes = fs.readFileSync(filePath);
  if (bytes.length > MAX_BYTES) throw new Error(`the file is over 20 MB (the editor's limit): ${filePath}`);
  return { type, bytes, name: path.basename(filePath) };
}

/** The job status answer: a list with one job (or the job itself). */
export const jobOf = (data) => (Array.isArray(data) ? data[0] : data?.[0] ?? data) ?? null;
/** The library item in an asset-reference answer. */
export const itemOf = (data) => data?.media?.[0] ?? data?.data?.media?.[0] ?? null;

/**
 * ONE try, inside the save queue. `st` carries what earlier tries reached (jobId, assetId, item), so nothing done
 * is done twice. Throws on a failure (the next try goes on from `st`).
 */
export async function uploadOnce(go, st, { file, collectionId, lock, sleep = realSleep, log = console.log, pollMs = 2000, maxPolls = 60 }) {
  return lock(async () => {
    if (st.unsure) throw new Error(st.unsure);
    if (!st.websiteId) {
      const ctx = await go({ url: '/api/context/website' }, 'site context');
      if (ctx.status === 401 || ctx.status === 403) throw stopAndTell('sign-in lost', `not signed in to the site in the shared browser (HTTP ${ctx.status})`); // W3b G4
      st.websiteId = ctx.data?.website?.id ?? ctx.data?.websiteId ?? null;
      st.retain = String(!!(ctx.data?.website?.imageMetadataProcessingEnabled ?? ctx.data?.imageMetadataProcessingEnabled));
      if (!st.websiteId) throw new Error(`the site gave no website id (HTTP ${ctx.status})`);
    }
    // 1 + 2. sign in to the media service and upload (only when no earlier try started a job)
    if (!st.jobId && !st.assetId && !st.item) {
      const tok = await go({ url: '/api/media/auth/v1/library/authorization' }, 'library token');
      const token = tok.data?.token;
      if (tok.status !== 200 || !token) throw new Error(`no library token (HTTP ${tok.status}: ${shortAnswer(tok.text)})`);
      const au = await go({ url: `${MEDIA}/user/authorize`, method: 'POST', raw: token, contentType: 'text/plain' }, 'media authorize');
      if (au.status < 200 || au.status >= 300) throw new Error(`the media service refused the sign-in (HTTP ${au.status}: ${shortAnswer(au.text)})`);
      const up = await go({ url: `${MEDIA}/uploads/image`, method: 'POST', headers: { 'X-Library-Id': st.websiteId, 'X-Sqsp-Source': 'web upload', 'X-Sqsp-Retainmetadata': st.retain }, file: { field: 'image', name: file.name, type: file.type, b64: file.bytes.toString('base64') } }, 'upload');
      st.uploads++;
      if (up.status < 200 || up.status >= 300 || !up.data) throw new Error(`the upload was refused (HTTP ${up.status}: ${shortAnswer(up.text)})`);
      st.jobId = up.data.jobId ?? up.data.job?.id ?? null;
      st.assetId = st.jobId ? null : (up.data.assetId ?? null);
      st.libraryId = up.data.libraryId ?? null;
      st.firstWait = Number(up.data.checkStatusAfterMs ?? up.data.retryAfterMs ?? 1000);
      log(`  uploaded ${file.name}: HTTP ${up.status}${st.jobId ? `, job ${st.jobId}` : ''}`);
      if (!st.jobId && !st.assetId) throw new Error(`the upload gave no job and no asset id (${shortAnswer(up.text)})`);
    } else if (st.jobId && !st.assetId) log(`  the upload job ${st.jobId} already exists: it is checked again (no second upload)`);
    // 3. the job (polled WITHOUT credentials: the media service blocks credentialed status calls, proven 26 Nov)
    if (!st.assetId && !st.item) {
      await sleep(Math.min(10000, Math.max(500, st.firstWait ?? 1000)));
      let job = null;
      for (let k = 0; k < maxPolls; k++) {
        const js = await go({ url: `${MEDIA}/jobs/image/status?job-list=${encodeURIComponent(st.jobId)}`, credentials: 'omit' }, `job status ${k + 1}`);
        job = jobOf(js.data);
        if (js.status === 200 && job && job.isActive === false) break;
        await sleep(pollMs);
      }
      if (!job || job.isActive !== false) throw new Error(`the upload job ${st.jobId} did not finish in time (last: ${JSON.stringify(job).slice(0, 160)}); the next try checks the same job`);
      if (job.isSuccess === false || /fail|error|cancel|expire/i.test(String(job.state ?? ''))) {
        const failed = st.jobId; st.jobId = null; // a failed job: the next try uploads the file again
        throw new Error(`the upload job ${failed} failed: ${JSON.stringify(job).slice(0, 200)}`);
      }
      st.assetId = job.assetId ?? job.asset?.id ?? null;
      st.libraryId = job.libraryId ?? st.libraryId;
      if (!st.assetId) throw new Error(`the finished job gave no asset id (${JSON.stringify(job).slice(0, 160)})`);
      log(`  job finished: status ${job.status}, assetId ${st.assetId}`);
    }
    // 4. the library item: SaveMedia with the page's collection first (the proven way), then the transient address.
    //    A later address is tried only when the earlier one REFUSED, so one upload makes one item.
    if (!st.item) {
      const libraryId = st.libraryId ?? st.websiteId;
      const ways = [];
      if (collectionId) ways.push({ url: '/api/commondata/SaveMedia/asset-reference', form: { assetId: st.assetId, libraryId, recordType: 2, collectionId } });
      ways.push({ url: '/api/uploads/images/asset-reference', form: { assetId: st.assetId, libraryId, recordType: 2 } });
      let refused = null;
      for (const w of ways) {
        const r = await go({ url: w.url, method: 'POST', form: w.form }, `asset reference ${w.url}`);
        const m = itemOf(r.data);
        if (r.status === 200 && m?.id) { st.item = m; st.via = w.url; break; }
        if (r.status >= 200 && r.status < 300) {
          st.unsure = `the library answered ${w.url} with HTTP ${r.status} but no item id (${shortAnswer(r.text)}); it is not sent again, so no second item appears`;
          throw new Error(st.unsure);
        }
        refused = `HTTP ${r.status} from ${w.url}: ${shortAnswer(r.text)}`;
      }
      if (!st.item) throw new Error(`no asset-reference address gave a library item (${refused})`);
      log(`  library item ${st.item.id} (${st.via})`);
    }
    // 5. read it back
    const back = await go({ url: `/api/content-items/${st.item.id}` }, 'read back');
    if (back.status !== 200 || !back.data) throw new Error(`the library item ${st.item.id} cannot be read back (HTTP ${back.status}); the next try reads it again`);
    const b = back.data;
    log(`  read back: item ${b.id ?? st.item.id}, recordType ${b.recordType}, ${b.filename}`);
    return { imageId: b.id ?? st.item.id, assetUrl: b.assetUrl ?? st.item.assetUrl ?? null, assetId: st.assetId, websiteId: st.websiteId, filename: b.filename ?? file.name, recordType: b.recordType ?? null, via: st.via };
  });
}

/**
 * Uploads one picture into the site's library: page data first (tried up to 3 times, continuing where it stopped),
 * then the editor for THAT ONE upload. opts: collectionId, tab (a tab of that site; else one is opened and closed),
 * lock, sleep, wait, tries, log, clientId, comment, jobId (an upload whose job already ran), dry, pollMs, maxPolls,
 * editor: async ({ file, name, collectionId, why }) => ({ imageId, assetUrl? }).
 */
export async function uploadImageSafe(siteUrl, filePath, opts = {}) {
  const site = String(siteUrl ?? '').replace(/\/$/, '');
  if (!/^https:\/\/[^/]+$/.test(site)) throw new Error(`not a site address: ${siteUrl}`);
  const log = opts.log ?? console.log;
  // 30 Nov 2026 (Lumo's): a .png/.jpg that is really WEBP is refused by Squarespace: upload a real PNG/JPG copy.
  if (!opts.dry) filePath = await (await import('./picture-type.mjs')).uploadableFile(filePath, { log });
  const file = pictureFile(filePath);
  if (opts.dry) { log(`DRY RUN: upload ${file.name} (${Math.round(file.bytes.length / 1024)} KB, ${file.type}) to ${site}; nothing is sent`); return { ok: true, dry: true, imageId: null, via: null, uploads: 0 }; }
  let own = null; let tab = opts.tab ?? null;
  let go = null;
  const st = { jobId: opts.jobId ?? null, assetId: null, item: null, uploads: 0, unsure: null, websiteId: null };
  const label = `upload ${file.name} to the library of ${new URL(site).hostname}`;
  try {
    // the tab is opened INSIDE the try: the finally closes it on success, error and timeout (1 Dec 2026, 34 tabs left open)
    if (!tab) { const { openSiteTab } = await import('./upload-image-data.mjs'); own = await openSiteTab(site); tab = own.tab; }
    go = caller(tab, opts.calls ?? []);
    const r = await retryPageData(label, () => uploadOnce(go, st, { file, collectionId: opts.collectionId ?? null, lock: opts.lock ?? withSaveLock, sleep: opts.sleep, log, pollMs: opts.pollMs, maxPolls: opts.maxPolls }), {
      log, tries: opts.tries ?? PAGE_DATA_TRIES, ...(opts.sleep ? { sleep: opts.sleep } : {}), ...(opts.wait ? { wait: opts.wait } : {}),
    });
    if (r.ok) return { ok: true, ...r.value, via: 'page data', uploads: st.uploads, tries: r.tries, calls: go.calls };
    const editorLine = editorForOneTask(`library of ${new URL(site).hostname}`, `upload ${file.name}`, r.why, {
      tries: r.tries, log, clientId: opts.clientId === undefined ? (process.env.SQSP_CLIENT_ID || null) : opts.clientId, ...(opts.comment ? { comment: opts.comment } : {}),
    });
    const left = { jobId: st.jobId, assetId: st.assetId, itemId: st.item?.id ?? null };
    if (!opts.editor) return { ok: false, imageId: null, via: null, why: r.why, editorLine, uploads: st.uploads, left, calls: go.calls };
    const e = await opts.editor({ file: filePath, name: file.name, collectionId: opts.collectionId ?? null, why: r.why });
    if (!e?.imageId) throw new Error(`the editor did not upload ${file.name} either`);
    return { ok: true, ...e, via: 'editor', why: r.why, editorLine, uploads: st.uploads, left, calls: go.calls };
  } finally { if (own) await own.close(); }
}

// ---------------------------------------------------------------- CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
  const vals = new Set(['--collection', '--job'].map(flag).filter(Boolean));
  const [siteUrl, file] = args.filter((a) => !a.startsWith('--') && !vals.has(a));
  if (!siteUrl || !file) { console.log('Usage: node squarespace/upload-image-data2.mjs <siteUrl> <file> [--collection <collectionId>] [--job <jobId>] [--dry]'); process.exit(1); }
  if (!allowedSite(siteUrl).ok) { console.log(`REFUSED: ${siteUrl} is not the practice site or a site in data/builder/own-sites.json`); process.exit(1); }
  uploadImageSafe(siteUrl, file, { collectionId: flag('--collection'), jobId: flag('--job'), dry: args.includes('--dry') })
    .then((r) => { console.log(JSON.stringify({ ...r, calls: (r.calls ?? []).map((c) => `${c.method} ${c.url} -> ${c.status}`) }, null, 1)); if (!r.ok) process.exitCode = 2; })
    .catch((e) => { console.log(`UPLOAD FAILED: ${String(e?.message ?? e).split(String.fromCharCode(10))[0]}`); process.exitCode = 1; });
}
