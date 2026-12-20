// MAKE THE EMPTY SHELL PAGE (owner, 8 Dec 2026; work order 6): every site has ONE empty hidden page new pages are copied
// from: title "ZZ Empty Shell", /zz-empty-shell, Not Linked, 0 blocks (site.json copyFrom). Stacy, 6-7 Dec 2026: the
// new pages were copied from a FULL page.
//   1. it exists and is empty (0 blocks, no form, no code, no page settings carried over) -> reused;
//   2. else Squarespace's own "Blank page" (the editor: Not Linked > + > Blank page, practice.js createBlankPage);
//   3. else a DUPLICATE of the safest page (never one with a form, booking, newsletter or code block, a list / gallery
//      section, or page code injection: removing a form block can delete the real form), then every block off and the
//      copied page settings cleared (SEO title and description, code injection, social image);
//   then checked: 0 blocks, no form, no code, settings clear. Once per site.
//   SQSP_SITE_URL=<site> node squarespace/empty-shell.mjs <clientId> [--write]     (dry: says what it would do)
//   SQSP_SITE_URL=<site> node squarespace/empty-shell.mjs <clientId> --probe        (read-only: the Blank page path works here)
import { pacedEval } from './site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SHELL = { title: 'ZZ Empty Shell', url: 'zz-empty-shell' };
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const secsOf = (doc) => (doc?.regions ?? []).flatMap((r) => r.sections ?? []);
const blocksOf = (doc) => secsOf(doc).flatMap((s) => Object.values(s.fluidEngineContext?.gridContents ?? {}));
const valueOf = (g) => g?.content?.value ?? {};
/** What a page holds that a shell must not (pure): blocks, forms, booking / newsletter / code blocks, other sections. */
export function shellDocProblems(doc) {
  const out = []; const blocks = blocksOf(doc);
  // 15 Dec 2026: a COURSE page answers {"regions": []} (its content lives outside the page document): not empty
  if (Array.isArray(doc?.regions) && !doc.regions.length) out.push('no section region (not a normal page, e.g. a course page)');
  if (blocks.length) out.push(`${blocks.length} block(s)`);
  const kinds = blocks.map((g) => { const v = valueOf(g); const x = v.value ?? {}; const d = String(v.definitionName ?? ''); return x.formId ? 'form' : x.wysiwyg || /code/i.test(d) ? 'code' : /newsletter/i.test(d) ? 'newsletter' : /scheduling|acuity|booking/i.test(d) || /acuity/i.test(JSON.stringify(x)) ? 'booking' : null; }).filter(Boolean);
  for (const k of [...new Set(kinds)]) out.push(`a ${k} block`);
  const other = secsOf(doc).filter((s) => !s.fluidEngineContext).length;
  if (other) out.push(`${other} list / gallery / other section(s)`);
  return out;
}
/** Page settings a copy would carry (pure): a description, SEO title / description, code injection, a social image. */
export function shellSettingsProblems(col) {
  const out = [];
  if (String(col?.description?.html ?? '').replace(/<[^>]+>/g, '').trim()) out.push('a page description');
  for (const [k, v] of Object.entries(col ?? {})) {
    if (/inject/i.test(k) && String(typeof v === 'object' ? JSON.stringify(v) : v ?? '').replace(/[{}"\s:]|null|header|footer/gi, '')) out.push(`code injection (${k})`);
    if (/^seo/i.test(k) && v && typeof v === 'object' && Object.values(v).some((x) => typeof x === 'string' && x.trim())) out.push(`SEO (${k})`);
    if (/social.*image|mainImage|thumbnail/i.test(k) && v) out.push(`a social image (${k})`);
  }
  return out;
}
/** The safest page to duplicate (pure): no form / booking / newsletter / code block, no other section, no injection;
 *  the fewest blocks. cands = [{ url, title, group, doc, col }]. -> the page or null. */
export function pickShellSource(cands) {
  const ok = (cands ?? []).filter((c) => c.url !== SHELL.url && c.doc && !shellDocProblems(c.doc).some((p) => /form|booking|newsletter|code|section/.test(p)) && !shellSettingsProblems(c.col).some((p) => /injection/.test(p)));
  return ok.sort((a, b) => blocksOf(a.doc).length - blocksOf(b.doc).length)[0] ?? null;
}
/** The change list that takes every block off (pure; layout-changes.mjs format). */
export const removeAllSpec = (doc) => ({ sections: secsOf(doc).map((s, i) => ({ s, i })).filter(({ s }) => s.fluidEngineContext).map(({ s, i }) => ({ n: 0, id: s.id, remove: Object.values(s.fluidEngineContext.gridContents ?? {}).map((g) => String(valueOf(g).id)) })).filter((x) => x.remove.length) });

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2); const [client] = args.filter((a) => !a.startsWith('--')); const write = args.includes('--write');
  if (!client) { console.log('usage: SQSP_SITE_URL=<site> node squarespace/empty-shell.mjs <clientId> [--write]'); process.exit(2); }
  // --probe (READ-ONLY, 8 Dec 2026): on any site (no site.json needed), checks the Blank page path works here (the editor's + menu and its
  // Blank page option) and makes NOTHING (practice.js probeBlankPage closes the dialog; the page list must not grow)
  if (args.includes('--probe')) {
    const { practiceBrowser, probeBlankPage } = await import('./practice.js');
    const { hidden, ctx } = await practiceBrowser();
    let r; try { r = await probeBlankPage(ctx); } finally { await hidden?.close?.().catch(() => {}); }
    const ok = r.add && r.dialog && r.options && r.blank && r.added === 0;
    console.log(`${ok ? 'BLANK PAGE PATH OK' : 'BLANK PAGE PATH FAILED'} on ${process.env.SQSP_SITE_URL}: ${JSON.stringify(r)} (nothing was made)`);
    if (r.added) console.log(`WARNING: ${r.added} page(s) appeared during the probe: look at the page list`);
    process.exit(ok ? 0 : 1);
  }
  const siteFile = path.join(ROOT, 'data', 'clients', client, 'design', 'layout', 'site.json'); const site = JSON.parse(fs.readFileSync(siteFile, 'utf8'));
  const SITE = String(site.site ?? '').replace(/\/+$/, '');
  if (String(process.env.SQSP_SITE_URL ?? '').replace(/\/+$/, '') !== SITE) { console.log(`refused: SQSP_SITE_URL must be ${SITE}`); process.exit(1); }
  const env = { ...process.env, SQSP_SHARED_CDP: process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' };
  const node = (a, t = 600000) => execFileSync(process.execPath, a, { cwd: ROOT, encoding: 'utf8', env, timeout: t, maxBuffer: 64 * 1024 * 1024 });
  const { parsePageList } = await import('./page-rules.mjs');
  const { chromium } = await import('playwright-core');
  const { openSite, pageDoc } = await import('./page-data-blocks.mjs');
  const readBoth = async (url) => {
    const b = await chromium.connectOverCDP(env.SQSP_SHARED_CDP, { timeout: 120000 });
    try { const { tab, cid } = await openSite(b.contexts()[0], SITE, url); try {
      const g = await pacedEval(tab, pageDoc, { id: cid }); const doc = g.status === 200 ? JSON.parse(g.text) : null;
      const c = await tab.evaluate(async (id) => { const r = await fetch(`/api/commondata/GetCollection?collectionId=${id}`, { credentials: 'include' }); return r.ok ? r.json() : null; }, cid);
      return { doc, col: c?.collection ?? c ?? null, cid };
    } finally { await tab.close().catch(() => {}); } } finally { await b.close().catch(() => {}); }
  };
  const verify = async () => { const { doc, col } = await readBoth(SHELL.url); return [...shellDocProblems(doc), ...shellSettingsProblems(col)]; };
  const useIt = () => { if (site.copyFrom !== SHELL.url) { const raw = fs.readFileSync(siteFile, 'utf8'); const s = JSON.parse(raw); s.copyFrom = SHELL.url; fs.writeFileSync(siteFile, `${JSON.stringify(s, null, raw.includes('\n  "') ? 2 : 1)}\n`); console.log(`site.json copyFrom = ${SHELL.url}`); } };
  let pages = parsePageList(node(['squarespace/pages-data.mjs', 'list', SITE], 180000));
  if (pages.some((p) => p.url === SHELL.url)) {
    const bad = await verify();
    if (bad.length) { console.log(`REFUSED: /${SHELL.url} exists but is not empty (${bad.join(', ')}): look at it; the tool deletes nothing`); process.exit(1); }
    console.log(`/${SHELL.url} exists and is empty: reused`); if (write) useIt(); process.exit(0);
  }
  if (!write) { console.log(`dry run: /${SHELL.url} is missing; --write makes it (Squarespace's Blank page first, else a safe duplicate)`); process.exit(0); }
  // 2. Squarespace's own Blank page (the editor), then its address
  let made = false;
  try {
    const { practiceBrowser, createBlankPage } = await import('./practice.js');
    const { hidden, ctx } = await practiceBrowser();
    // at most 3 minutes for the whole editor step (8 Dec 2026: it timed out); then the safe duplicate
    const limit = new Promise((_, no) => setTimeout(() => no(new Error('the Blank page step took over 3 minutes')), 180000).unref());
    try { const r = await Promise.race([createBlankPage(ctx, SHELL.title), limit]); await r.page?.close?.().catch(() => {}); made = true; } finally { if (!process.env.SQSP_SHARED_CDP) await hidden?.close?.().catch(() => {}); }
    pages = parsePageList(node(['squarespace/pages-data.mjs', 'list', SITE], 180000));
    const p = pages.find((x) => x.title === SHELL.title);
    if (!p) throw new Error('the blank page is not in the page list');
    if (p.url !== SHELL.url) node(['squarespace/pages-data.mjs', 'rename', SITE, p.url, SHELL.title, SHELL.url, '--nav', SHELL.title]);
    console.log(`made by Squarespace's Blank page: /${SHELL.url}`);
  } catch (e) { made = false; console.log(`Squarespace's Blank page did not work (${String(e.message).split('\n')[0].slice(0, 160)}): a safe duplicate instead`); }
  // 3. a SAFE duplicate, every block off, its settings cleared
  if (!made) {
    const cands = [];
    for (const p of pages.filter((x) => x.url && x.url !== SHELL.url)) { try { cands.push({ ...p, ...(await readBoth(p.url)) }); } catch { /* not a layout page */ } }
    const src = pickShellSource(cands);
    if (!src) { console.log('REFUSED: no page is safe to copy (each has a form, booking, newsletter or code block, another section kind or code injection): make the blank page in the editor (Pages > Not Linked > + > Blank page, title "ZZ Empty Shell") and run again'); process.exit(1); }
    console.log(`duplicating /${src.url} (${blocksOf(src.doc).length} blocks, no form, no code)`);
    node(['squarespace/pages-data.mjs', 'create', SITE, SHELL.title, SHELL.url, '--copy-from', src.url]);
    const { doc } = await readBoth(SHELL.url);
    const spec = removeAllSpec(doc);
    if (spec.sections.length) { const f = path.join(ROOT, 'data', 'clients', client, 'build', `empty-shell-remove-${Date.now()}.json`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(spec, null, 1)); console.log(node(['squarespace/layout-edit.mjs', 'apply', SHELL.url, f, '--write']).split('\n').filter((l) => /SAVED|STOP|refused/i.test(l)).join(' | ')); }
    const { col, cid } = await readBoth(SHELL.url);
    if (shellSettingsProblems(col).length) {
      const b = await chromium.connectOverCDP(env.SQSP_SHARED_CDP, { timeout: 120000 });
      try { const { tab } = await openSite(b.contexts()[0], SITE, SHELL.url); try {
        const r = await tab.evaluate(async ({ id, col }) => {
          const clean = { ...col, description: { html: '', raw: false } };
          for (const k of Object.keys(clean)) { if (/inject/i.test(k)) clean[k] = typeof clean[k] === 'object' ? {} : ''; if (/^seo/i.test(k) && clean[k] && typeof clean[k] === 'object') clean[k] = Object.fromEntries(Object.entries(clean[k]).map(([a, v]) => [a, typeof v === 'string' ? '' : v])); if (/social.*image|mainImage|thumbnail/i.test(k)) clean[k] = null; }
          const crumb = (document.cookie.match(/crumb=([^;]+)/) ?? [])[1] ?? '';
          const res = await fetch('/api/commondata/SaveCollectionSettings', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': crumb }, body: JSON.stringify({ collectionData: { ...clean, collectionId: id, password: '' }, memberAreaData: {} }) });
          return res.status;
        }, { id: cid, col });
        console.log(`page settings cleared (HTTP ${r})`);
      } finally { await tab.close().catch(() => {}); } } finally { await b.close().catch(() => {}); }
    }
  }
  const bad = await verify();
  if (bad.length) { console.log(`NOT EMPTY: /${SHELL.url} still has ${bad.join(', ')}: look at it (nothing deleted)`); process.exit(1); }
  useIt();
  console.log(`EMPTY SHELL READY: /${SHELL.url} (0 blocks, no form, no code, settings clear)`);
}
