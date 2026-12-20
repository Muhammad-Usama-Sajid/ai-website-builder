// Removes ONE EMPTY section (0 blocks) from a page through the page's own layout data (the editor's save call).
// Safety: GET -> backup file -> remove only that section (it must have 0 blocks) -> PUT (save queue) -> GET ->
// compare the other sections' CONTENT (keys sorted) with the backup; on any difference the backup is put back.
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=<cdp> node squarespace/remove-empty-section.mjs <urlId> <sectionId> <backup dir>
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { assertPageSave } from './code-rules.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const { chromium } = require('playwright-core');
const { withSaveLock } = await import('./runtime.js');
const [urlId, sectionId, backupDir] = process.argv.slice(2);
const SITE = String(process.env.SQSP_SITE_URL ?? '').replace(/\/+$/, '');
if (!urlId || !sectionId || !backupDir || !SITE) { console.log('Usage: SQSP_SITE_URL=<site> node squarespace/remove-empty-section.mjs <urlId> <sectionId> <backup dir>'); process.exit(1); }
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
async function call({ id, body }) {
  const crumb = (document.cookie.match(/(?:^|; )crumb=([^;]+)/) || [])[1] || '';
  const r = await fetch(`/api/pages/by-collection-id/${id}`, body == null ? { credentials: 'include' } : { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': decodeURIComponent(crumb) }, body });
  return { status: r.status, text: await r.text(), crumb: !!crumb };
}
const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 });
const tab = await browser.contexts()[0].newPage();
try {
  await tab.goto(`${SITE}/robots.txt`, { timeout: 60000 });
  const cid = await tab.evaluate(async (u) => (await (await fetch(`/${u}?format=json`, { credentials: 'include' })).json()).collection?.id, urlId);
  if (!cid) throw new Error('no collection id');
  const before = await tab.evaluate(call, { id: cid });
  if (before.status !== 200 || !before.crumb) throw new Error(`read failed (HTTP ${before.status}, crumb ${before.crumb})`);
  fs.mkdirSync(backupDir, { recursive: true });
  const bf = path.join(backupDir, `page-${urlId}-before-remove-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(bf, before.text);
  const doc = JSON.parse(before.text);
  let found = null;
  for (const r of doc.regions ?? []) { const i = (r.sections ?? []).findIndex((s) => s.id === sectionId); if (i >= 0) found = { r, i, s: r.sections[i] }; }
  if (!found) throw new Error(`section ${sectionId} not on the page`);
  const n = found.s.fluidEngineContext?.gridContents?.length ?? 0;
  if (n !== 0) throw new Error(`section ${sectionId} has ${n} block(s): only an EMPTY section is removed; nothing changed`);
  found.r.sections.splice(found.i, 1);
  // PHASE 3 (3 Dec 2026): the hidden-styling refusal (code-rules.mjs, the same check as the finish gate) before the PUT
  assertPageSave(before.text, doc, { site: tab.url() });
  const put = await withSaveLock(() => tab.evaluate(call, { id: cid, body: JSON.stringify(doc) }));
  console.log(`saved: HTTP ${put.status}`);
  const after = JSON.parse((await tab.evaluate(call, { id: cid })).text);
  const others = (d) => JSON.stringify(canon((d.regions ?? []).map((r) => (r.sections ?? []).filter((s) => s.id !== sectionId).map((s) => ({ id: s.id, fe: s.fluidEngineContext })))));
  const ok = put.status === 200 && others(after) === others(JSON.parse(before.text)) && !(after.regions ?? []).some((r) => (r.sections ?? []).some((s) => s.id === sectionId));
  if (!ok) { const back = await withSaveLock(() => tab.evaluate(call, { id: cid, body: before.text })); throw new Error(`after the save the page was not as expected; backup put back (HTTP ${back.status}; ${bf})`); }
  console.log(`removed empty section ${sectionId} from /${urlId}; the other ${(after.regions ?? []).reduce((a, r) => a + (r.sections ?? []).length, 0)} section(s) unchanged; backup ${bf}`);
} catch (e) { console.log('FAILED:', String(e.message).split('\n')[0]); process.exitCode = 1; } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
