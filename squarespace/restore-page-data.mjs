// RESTORE A WHOLE PAGE FROM ITS PAGE-DOCUMENT BACKUP (1 Dec 2026, owner: "put Bloom back exactly as it was before the
// automatic worker changed it"). restore-section-desktop.mjs puts back only ONE section's desktop places; this puts back
// the WHOLE page document (every section, block, text, phone place, row count; blocks the change added are removed,
// blocks it removed come back) from a backup file the tool wrote before (data/layout-edit/<site>/<page>/backups/*.json,
// the GET of /api/pages/by-collection-id/<id> just before a save).
// Safe path: page-data-blocks.mjs saveDocument inside the shared save queue: GET -> backup (restore-backups/, never
// pruned with the normal backups) -> PUT the backup's content -> GET -> compare field by field with the backup; on ANY
// difference the page from before is put back and the run fails. A backup whose sections share no id with the page is
// refused (wrong page). DRY by default; --write saves. Writes only when SQSP_SITE_URL names the site (practice.js).
//   node squarespace/restore-page-data.mjs save    <site> <outDir> <urlId> [<urlId> ...]   read-only: GET each page into <outDir>/<urlId>.json
//   node squarespace/restore-page-data.mjs compare <site> <urlId> <backup.json>            read-only: differing fields now vs the backup
//   node squarespace/restore-page-data.mjs restore <site> <urlId> <backup.json> [--write]  put the whole backup back, read back, compare
//   node squarespace/restore-page-data.mjs shots   <site> <outDir> <urlId> [<urlId> ...] [--widths 1440,390]
//        visitor pictures (clean Chrome, no sign-in, never the editor), the visitor password typed when the site has one
//        (SITE_PASSWORD, default 123: finish-page.mjs unlock); "home" = the site's home address "/"
//   node squarespace/restore-page-data.mjs save-items <site> <outDir> <itemId> [...]    read-only: GET library items (pictures)
//   node squarespace/restore-page-data.mjs focal <site> <item backup.json> [...] [--write]  put a picture's focal point back
//        from a library-item backup (quick.mjs faces writes them to data/faces/backups/<host>/), read back
import { pacedEval } from './site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';

/** Fields Squarespace may change by itself on a save, never compared (none found in the practice test, 1 Dec 2026). */
export const VOLATILE = [];
const isVolatile = (p, ignore) => ignore.some((re) => re.test(p));

/** Every differing field between two page documents: [{ path, a, b }] (object keys compared regardless of order). */
export function docDiff(a, b, { ignore = VOLATILE, max = 500, p = '' } = {}, out = []) {
  if (out.length >= max) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) docDiff(a[k], b[k], { ignore, max, p: `${p}.${k}` }, out);
  } else if (a !== b && !isVolatile(p, ignore)) out.push({ path: p, a, b });
  return out;
}
/** The same value with every object's keys sorted. */
export const canonOf = (v) => (Array.isArray(v) ? v.map(canonOf) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonOf(v[k])])) : v);
const short = (v) => String(JSON.stringify(v)).slice(0, 80);
export const diffLines = (d) => d.map((x) => `${x.path}: ${short(x.a)} -> ${short(x.b)}`);

/** Section ids of a page document. */
export const sectionIds = (doc) => (doc?.regions ?? []).flatMap((r) => r.sections ?? []).map((s) => s.id).filter(Boolean);

/** Is the backup a document of THIS page? (at least one section id in common) */
export function samePage(doc, backup) {
  const now = new Set(sectionIds(doc));
  return sectionIds(backup).some((id) => now.has(id));
}

/**
 * The change: the page document becomes the backup's content, whole. Returns { changed: number of differing fields }.
 * Refuses a backup that is not a page document, or not of this page.
 */
export function restoreChange(doc, backup) {
  if (!backup || !Array.isArray(backup.regions)) throw new Error('the backup is not a page document (no regions)');
  if (!samePage(doc, backup)) throw new Error('the backup is not a document of this page (no section id in common): nothing is changed');
  const changed = docDiff(doc, backup, { ignore: [] }).length;
  for (const k of Object.keys(doc)) delete doc[k];
  Object.assign(doc, JSON.parse(JSON.stringify(backup)));
  return { changed };
}

/** The read-back check: the page after the save must equal the backup in every field (VOLATILE ones excepted). */
export function restoreCheck(after, backup) {
  const d = docDiff(after, backup);
  return d.length ? `the page did not read back as the backup: ${d.length} field(s) differ: ${diffLines(d).slice(0, 5).join('; ')}` : null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv.splice(i, 2)[1] : undefined; };
  const widths = (opt('--widths') ?? '1440,390').split(',').map(Number);
  const write = argv.includes('--write');
  const [cmd, site, ...rest] = argv.filter((a) => !a.startsWith('--'));
  const log = (...m) => console.log(new Date().toTimeString().slice(0, 8), ...m);
  const usage = () => { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(9, 16).join('\n')); process.exit(2); };
  if (!cmd || !site) usage();
  const origin = site.replace(/\/+$/, '');

  if (cmd === 'shots') {
    const [outDir, ...pages] = rest; if (!outDir || !pages.length) usage();
    const { unlock } = await import('./finish-page.mjs');
    const { chromium } = await import('playwright-core');
    fs.mkdirSync(outDir, { recursive: true });
    const b = await chromium.launch({ channel: 'chrome', headless: true });
    try {
      for (const page of pages) {
        for (const w of widths) {
          const phone = w < 600;
          const ctx = await b.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone });
          const tab = await ctx.newPage();
          const url = `${origin}/${page === 'home' ? '' : page}`;
          await tab.goto(url, { waitUntil: 'load', timeout: 120000 });
          const lock = await unlock(tab, url);
          await tab.evaluate(async () => {
            const z = (ms) => new Promise((r) => setTimeout(r, ms));
            for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo(0, y); await z(200); }
            scrollTo(0, 0);
            for (let i = 0; i < 30; i++) { const im = [...document.images].filter((x) => x.getBoundingClientRect().width > 20); if (im.every((x) => x.complete && x.naturalWidth > 0)) break; await z(500); }
            await z(1500);
          });
          const secs = await tab.locator('section[data-section-id]').count();
          const f = path.join(outDir, `${page}-${w}.jpg`);
          await tab.screenshot({ path: f, type: 'jpeg', quality: 70, fullPage: true });
          log(`${page} ${w}px: ${secs} sections (${lock}) -> ${f}`);
          await ctx.close();
        }
      }
    } finally { await b.close().catch(() => {}); }
    process.exit(0);
  }

  if (!process.env.SQSP_SHARED_CDP) process.env.SQSP_SHARED_CDP = 'http://127.0.0.1:9555';
  const { practiceBrowser, PRACTICE } = await import('./practice.js');
  const { withSaveLock } = await import('./runtime.js');
  const { saveDocument, openSite, pageDoc } = await import('./page-data-blocks.mjs');
  if (String(PRACTICE).replace(/\/+$/, '') !== origin) { console.log(`refused: ${origin} is not the site this run may use (${PRACTICE}); set SQSP_SITE_URL=${origin}`); process.exit(1); }
  const { hidden, ctx } = await practiceBrowser();
  let tab = null;
  try {
    if (cmd === 'save') {
      const [outDir, ...pages] = rest; if (!outDir || !pages.length) usage();
      fs.mkdirSync(outDir, { recursive: true });
      for (const page of pages) {
        const o = await openSite(ctx, PRACTICE, page); tab = o.tab;
        const r = await pacedEval(tab, pageDoc, { id: o.cid });
        if (r.status !== 200) throw new Error(`/${page}: reading the page document failed (HTTP ${r.status})`);
        fs.writeFileSync(path.join(outDir, `${page}.json`), r.text);
        log(`/${page} (collection ${o.cid}): ${sectionIds(JSON.parse(r.text)).length} sections, ${r.text.length} characters -> ${path.join(outDir, `${page}.json`)}`);
        await tab.close().catch(() => {}); tab = null;
      }
    } else if (cmd === 'save-items' || cmd === 'focal') {
      // library items (pictures): their focal point is the picture's own, shared by every page (quick.mjs faces)
      tab = await ctx.newPage();
      // a busy shared browser can time out one load (1 Dec 2026): up to 3 tries
      for (let k = 1; k <= 3; k++) {
        const ok = await tab.goto(`${origin}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 120000 }).then(() => true, (e) => { if (k === 3) throw e; log(`  (loading the site timed out, try ${k} of 3)`); return false; });
        if (ok) break;
      }
      const api = (u, body = null) => tab.evaluate(async ([u, body]) => {
        const crumb = (document.cookie.match(/(?:^|;\s*)crumb=([^;]+)/) || [])[1] || '';
        const r = await fetch(u, body ? { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': decodeURIComponent(crumb) }, body } : { credentials: 'include', cache: 'no-store' });
        return { status: r.status, text: await r.text() };
      }, [u, body]);
      const fp = (it) => `${it.mediaFocalPoint?.x ?? 0.5},${it.mediaFocalPoint?.y ?? 0.5}`;
      if (cmd === 'save-items') {
        const [outDir, ...ids] = rest; if (!outDir || !ids.length) usage();
        fs.mkdirSync(outDir, { recursive: true });
        for (const id of ids) {
          const r = await api(`/api/content-items/${id}`); if (r.status !== 200) throw new Error(`item ${id}: HTTP ${r.status}`);
          fs.writeFileSync(path.join(outDir, `item-${id}.json`), r.text);
          log(`item ${id} (${JSON.parse(r.text).filename}): focal ${fp(JSON.parse(r.text))} -> ${path.join(outDir, `item-${id}.json`)}`);
        }
      } else {
        const files = rest; if (!files.length) usage();
        if (write) {
          const { editorTabsOn } = await import('./site-styles-data.mjs');
          if (process.env.SQSP_SITE_URL && String(process.env.SQSP_SITE_URL).replace(/\/+$/, '') !== origin) throw new Error(`SQSP_SITE_URL does not name ${origin}`);
          if ((await editorTabsOn(origin)).length) throw new Error(`refused: an editor tab of ${origin} is open`);
        }
        for (const file of files) {
          const want = JSON.parse(fs.readFileSync(file, 'utf8'));
          const r = await api(`/api/content-items/${want.id}`); if (r.status !== 200) throw new Error(`item ${want.id}: HTTP ${r.status}`);
          const it = JSON.parse(r.text);
          const same = JSON.stringify(canonOf(it.mediaFocalPoint ?? null)) === JSON.stringify(canonOf(want.mediaFocalPoint ?? null));
          log(`item ${it.id} (${it.filename}): focal now ${fp(it)}, backup ${fp(want)}${same ? ' (already the same)' : write ? '' : ' (dry run)'}`);
          if (same || !write) continue;
          const bdir = path.join(DATA, 'faces', 'backups', new URL(origin).hostname); fs.mkdirSync(bdir, { recursive: true });
          const bf = path.join(bdir, `${it.id}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`); fs.writeFileSync(bf, r.text);
          it.mediaFocalPoint = want.mediaFocalPoint;
          for (const k of ['pushedServices', 'pendingPushedServices', 'internalContentNode']) delete it[k]; // read-only fields the server refuses
          const put = await withSaveLock(() => api(`/api/content-items/${it.id}`, JSON.stringify(it)));
          const back = JSON.parse((await api(`/api/content-items/${it.id}`)).text);
          const ok = put.status < 300 && JSON.stringify(canonOf(back.mediaFocalPoint ?? null)) === JSON.stringify(canonOf(want.mediaFocalPoint ?? null));
          log(`  ${ok ? 'RESTORED and read back' : `NOT RESTORED (HTTP ${put.status} ${put.text.slice(0, 120)}; read back ${fp(back)})`}: focal ${fp(back)} (backup of before: ${bf})`);
          if (!ok) process.exitCode = 1;
        }
      }
    } else if (cmd === 'compare' || cmd === 'restore') {
      const [page, file] = rest; if (!page || !file) usage();
      const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
      const o = await openSite(ctx, PRACTICE, page); tab = o.tab;
      if (cmd === 'compare') {
        const r = await pacedEval(tab, pageDoc, { id: o.cid });
        if (r.status !== 200) throw new Error(`reading the page document failed (HTTP ${r.status})`);
        const d = docDiff(JSON.parse(r.text), backup);
        log(`/${page} (collection ${o.cid}) now vs ${path.basename(file)}: ${d.length ? `${d.length} differing field(s)` : 'THE SAME in every field'}`);
        for (const l of diffLines(d).slice(0, 60)) console.log('  ', l);
        if (d.length) process.exitCode = 3;
      } else {
        // a write: SQSP_SITE_URL names the site (the practice site is the default without it), and no editor tab of
        // the site is open (an open editor can save its old copy over this restore)
        if (write) {
          const { editorTabsOn } = await import('./site-styles-data.mjs');
          if (process.env.SQSP_SITE_URL && String(process.env.SQSP_SITE_URL).replace(/\/+$/, '') !== origin) throw new Error(`SQSP_SITE_URL does not name ${origin}`);
          const ed = await editorTabsOn(origin);
          if (ed.length) throw new Error(`refused: ${ed.length} editor tab(s) of ${origin} are open (${ed[0]}); close them first`);
        }
        const host = new URL(origin).hostname.split('.')[0];
        const res = await saveDocument(tab, o.cid, {
          dry: !write, log, withSaveLock, backupDir: path.join(DATA, 'layout-edit', host, page, 'restore-backups'),
          change: (doc) => {
            const before = JSON.parse(JSON.stringify(doc));
            const plan = restoreChange(doc, backup);
            const d = docDiff(before, backup, { ignore: [] });
            log(`/${page}: ${d.length} field(s) differ from ${path.basename(file)}${d.length ? `, e.g. ${diffLines(d).slice(0, 3).join('; ')}` : ''}`);
            return plan;
          },
          check: (_before, after) => restoreCheck(after, backup),
        });
        log(`${write ? (res.saved ? `RESTORED and read back the same as ${path.basename(file)} (backup of the page from before: ${res.backup})` : 'nothing to restore (the page is already the backup)') : 'DRY RUN (nothing saved)'}`);
      }
    } else usage();
  } catch (e) { log(`RESTORE PAGE DATA FAILED: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; } finally { await tab?.close().catch(() => {}); await hidden.close().catch(() => {}); }
}
