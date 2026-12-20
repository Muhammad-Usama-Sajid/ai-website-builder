// A FORM BLOCK THROUGH THE PAGE DATA (1 Dec 2026, Cobalt & Co New Home: the base build has no form block, so the
// design's enquiry form was missing; a live site's own form must never be changed for a new page).
// The calls are the editor's own (knowledge/page-data-study/FINDINGS.md section 6): copy a form
// POST /api/rest/forms/copy/<id> (a NEW form object with its own fields and storage settings), then a block
// website.components.form { formId } added to a page section by the page document save (saveDocument: backup, save
// queue, read back). The copy's fields are then set to the design's with squarespace/form-fields.mjs.
//   SQSP_SITE_URL=<site> node squarespace/form-block-data.mjs list <site>
//   SQSP_SITE_URL=<site> node squarespace/form-block-data.mjs copy <site> <formId>
//   SQSP_SITE_URL=<site> node squarespace/form-block-data.mjs add  <site> <urlId> <section n> <formId> <d c1,c2,r1,r2> <m c1,c2,r1,r2> [--dry]
// Writes need SQSP_SITE_URL = the site (no site is written by accident). Uses one tab of the shared browser.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { withSaveLock } from './runtime.js';
import { openSite, saveDocument, gridSections, newId, readJson } from './page-data-blocks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const { chromium } = require('playwright-core');
const SAMPLE = path.join(DATA, '..', 'knowledge', 'page-data-study', 'samples', 'block-form.json');

/** Runs in the page: one call of the site's API with the crumb. */
async function call({ url, method = 'GET', body = null }) {
  const crumb = (document.cookie.match(/(?:^|; )crumb=([^;]+)/) || [])[1] || '';
  const r = await fetch(url, { method, credentials: 'include', cache: 'no-store', headers: body == null && method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-CSRF-Token': decodeURIComponent(crumb) }, body: body == null ? (method === 'GET' ? undefined : '{}') : body });
  return { status: r.status, text: await r.text() };
}

/**
 * 3 Dec 2026 (tool fix phase 8, practice site): POST /api/rest/forms/copy/<id> returns a form with the same fields but
 * NO storage (connectedBackends []), and Squarespace does NOT show such a form on the live page: the form block was an
 * empty box (zz-quillmoor-v2, zz-phase8-hard: 0 form items, 1335 chars of html; the source form's block showed all 5).
 * -> the reasons a copy cannot be used (empty = usable). Pure.
 */
export function copyProblems(source, copy) {
  const out = [];
  const conn = (f) => (f?.connectedBackends ?? []).filter((b) => b && b.connected !== false);
  if (conn(source).length && !conn(copy).length) out.push('the copy has no storage (connectedBackends empty): the live page shows no form');
  if ((source?.fields?.length ?? 0) !== (copy?.fields?.length ?? 0)) out.push(`the copy has ${copy?.fields?.length ?? 0} fields, the source ${source?.fields?.length ?? 0}`);
  return out;
}

/** A new form block (sample shape) pointing at formId, placed at desktop d and phone m grid lines. Pure. */
export function formBlock(sample, formId, d, m, z = 30) {
  const g = JSON.parse(JSON.stringify(sample));
  const lay = ([c1, c2, r1, r2]) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
  Object.assign(g.layout.desktop, lay(d), { zIndex: z, visible: true });
  Object.assign(g.layout.mobile, lay(m), { zIndex: z, visible: true });
  g.content.value.id = newId();
  g.content.value.value.formId = formId;
  return g;
}

async function main() {
  const [cmd, site, ...rest] = process.argv.slice(2);
  if (!cmd || !site) { console.log('Usage: see the header of squarespace/form-block-data.mjs'); process.exit(2); }
  const write = cmd !== 'list' && !rest.includes('--dry');
  if (write && new URL(process.env.SQSP_SITE_URL ?? 'https://x').hostname !== new URL(site).hostname) { console.log(`refused: SQSP_SITE_URL does not name ${site}`); process.exit(2); }
  const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555');
  const ctx = browser.contexts()[0];
  let tab;
  try {
    if (cmd === 'list' || cmd === 'copy') {
      tab = await ctx.newPage();
      await tab.goto(`${site}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 120000 });
      if (cmd === 'list') {
        for (const t of ['', '?formType=1', '?formType=2']) {
          const r = await tab.evaluate(call, { url: `/api/rest/forms${t}` });
          console.log(`GET /api/rest/forms${t}: HTTP ${r.status} ${r.text.slice(0, 1500)}`);
        }
      } else {
        const [formId] = rest;
        const r = await withSaveLock(() => tab.evaluate(call, { url: `/api/rest/forms/copy/${formId}`, method: 'POST' }));
        console.log(`POST /api/rest/forms/copy/${formId}: HTTP ${r.status} ${r.text.slice(0, 600)}`);
        let id = null; try { const j = JSON.parse(r.text); id = j.id ?? j.form?.id ?? null; } catch { /* not json */ }
        if (id) {
          const b = await tab.evaluate(call, { url: `/api/rest/forms/${id}` }); console.log(`read back ${id}: HTTP ${b.status} ${b.text.slice(0, 300)}`);
          const src = await tab.evaluate(call, { url: `/api/rest/forms/${formId}` });
          let problems = []; try { problems = copyProblems(JSON.parse(src.text), JSON.parse(b.text)); } catch { problems = ['the source or the copy could not be read back']; }
          if (problems.length) { console.log(`COPY NOT USABLE: ${problems.join('; ')}`); console.log(`USE THE SOURCE FORM ${formId} (a page-data form block may point at it) or connect a storage in the editor first`); process.exitCode = 3; }
          else console.log(`NEW FORM ID ${id}`);
        } else process.exitCode = 1;
      }
    } else if (cmd === 'add') {
      const [urlId, n, formId, dS, mS] = rest;
      const d = dS.split(',').map(Number); const m = mS.split(',').map(Number);
      const sample = readJson(SAMPLE)?.[0];
      if (!sample) throw new Error(`no sample form block in ${SAMPLE}`);
      const s = await openSite(ctx, site, urlId); tab = s.tab;
      const res = await saveDocument(tab, s.cid, {
        dry: !write, withSaveLock, log: console.log,
        backupDir: path.join(DATA, 'layout-edit', new URL(site).hostname.split('.')[0], urlId, 'backups'),
        change: (doc) => {
          const sec = gridSections(doc)[Number(n) - 1]; if (!sec) throw new Error(`no grid section ${n}`);
          const g = formBlock(sample, formId, d, m);
          sec.fluidEngineContext.gridContents.push(g);
          console.log(`  form block ${g.content.value.id} -> section ${n} (${sec.id}), formId ${formId}`);
          return { changed: 1, id: g.content.value.id };
        },
        check: (_b, after, plan) => {
          const found = gridSections(after).flatMap((x) => x.fluidEngineContext.gridContents).find((g) => g.content.value.id === plan.id);
          return found && found.content.value.value.formId === formId ? null : 'the form block did not read back';
        },
      });
      console.log(`${res.saved ? 'SAVED and read back' : 'DRY RUN'}: form block ${res.id}`);
    }
  } finally { await tab?.close().catch(() => {}); await browser.close().catch(() => {}); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.log(`STOPPED: ${String(e?.message ?? e).split('\n')[0]}`); process.exitCode = 1; });
