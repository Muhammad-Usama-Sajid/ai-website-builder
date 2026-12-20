// Removes ONE LEFTOVER section of a page through the page's own data (the editor's save call). A leftover section is a
// section of the PLAN that the approved design has no section for (exact-place writes it as { section: N, unmatched: true }
// in design/exact-<page>.json; finish-section reports it as "SIZE section N: the design has no section for it").
// It is removed ONLY when ALL of these hold (otherwise nothing changes):
//   (a) exact-<page>.json has section N as unmatched (the same test the check uses);
//   (b) the page has more grid sections than the design (the exact json's matched sections), and as many as the plan;
//   (c) none of its blocks is a form, newsletter, video, map, embed, summary or accordion block (never removable),
//       and every block is of a known kind (text, button, picture, shape, line, code).
// Safety (as remove-empty-section.mjs): inside the save queue: GET -> backup file (data/copies/<key>/section-backups/)
// -> PUT without that section -> GET -> compare the OTHER sections (keys sorted); on any difference the backup is put
// back. After a good removal the plan follows the page: design.json, the copy's source/state, the pairs and fit files
// and exact-<page>.json lose that section (each backed up first), so the next round's section numbers match the page.
// Never called by finish-page3.sh: removing a section is always an explicit step.
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/remove-leftover-section.mjs <clientId> <page> <sectionNumber> [--real-page] [--dry]
//   --dry: prints what it would remove (and why) and saves nothing. --real-page: needed for a page that is not a test copy.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { assertPageSave } from './code-rules.mjs';
import { stopAndTell } from './stop-tell.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const require = createRequire(path.join(ROOT, 'package.json'));
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const DRY = process.argv.includes('--dry'); const REAL = process.argv.includes('--real-page');
const [clientId, pageName, nArg] = args; const N = Number(nArg);
const SITE = String(process.env.SQSP_SITE_URL ?? '').replace(/\/+$/, '');
const usage = 'Usage: SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/remove-leftover-section.mjs <clientId> <page> <sectionNumber> [--real-page] [--dry]';
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const CLIENT = path.join(ROOT, 'data', 'clients', String(clientId ?? ''));
const NEVER = /form|newsletter|video|map|embed|summary|accordion/i;
/** The kind of a page-data block (as desktop-layout-data.js reads it), plus whether it may never be removed. */
function kindOf(c) {
  const v = c?.content?.value ?? {}; const vv = v.value ?? {};
  const def = String(v.definitionName ?? '').split('.').pop();
  const type = /^(html|button|shape|imageFluid|horizontalrule|code|form)$/.test(def) ? def : 'html' in vv ? 'html' : 'buttonText' in vv ? 'button' : 'formId' in vv ? 'form' : 'shape' in vv ? 'shape' : ('image' in vv || 'imageId' in vv || 'designLayout' in vv) ? 'imageFluid' : 'accordionItems' in vv || 'accordion' in vv ? 'accordion' : ('wysiwyg' in vv || 'code' in vv) ? 'code' : Object.keys(vv).every((k) => /^(animations|breakpointOverrides|transforms|containerStyles)$/.test(k)) ? 'horizontalrule' : 'other';
  const never = NEVER.test(def) || NEVER.test(type) || ['formId', 'newsletter', 'video', 'videoUrl', 'location', 'mapStyle', 'collectionId', 'summary', 'embed', 'accordionItems'].some((k) => k in vv);
  const words = String(vv.html ?? vv.buttonText ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return { id: v.id, type, def, never, words };
}
const gridSections = (d) => (d.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);
async function call({ id, body }) {
  const crumb = (document.cookie.match(/(?:^|; )crumb=([^;]+)/) || [])[1] || '';
  const r = await fetch(`/api/pages/by-collection-id/${id}`, body == null ? { credentials: 'include' } : { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': decodeURIComponent(crumb) }, body });
  return { status: r.status, text: await r.text(), crumb: !!crumb };
}

if (!clientId || !pageName || !Number.isInteger(N) || N < 1 || !SITE) { console.log(usage); process.exitCode = 1; }
else await main();

async function main() {
  const build = readJson(path.join(CLIENT, 'build.json'));
  const bp = build?.pages?.[pageName];
  const urlId = bp?.urlId; const key = bp?.key ?? `d-${clientId}-${pageName}`;
  const exactFile = path.join(CLIENT, 'design', `exact-${pageName}.json`);
  const exact = readJson(exactFile);
  const design = readJson(path.join(CLIENT, 'design.json'));
  const slug = pageName === 'home' ? '/' : `/${pageName}`;
  const planPage = design?.plan?.pages?.find((q) => q.slug === slug);
  const refuse = (why) => { console.log(`REFUSED: ${why}; nothing changed`); process.exitCode = 1; };
  if (!urlId) return refuse(`no urlId for "${pageName}" in build.json`);
  if (!Array.isArray(exact)) return refuse(`no design/exact-${pageName}.json (run exact-place.js ${clientId} ${pageName} --write first)`);
  if (!planPage) return refuse(`no plan page ${slug} in design.json`);
  const entry = exact.find((q) => q.section === N);
  // (a) the same test as finish-section's "the design has no section for it"
  if (!entry) return refuse(`exact-${pageName}.json has no section ${N}`);
  if (!entry.unmatched) return refuse(`section ${N} has a section in the design (it is not a leftover)`);
  const designCount = exact.filter((q) => !q.unmatched).length;
  if (exact.length !== planPage.sections.length) return refuse(`exact-${pageName}.json lists ${exact.length} section(s), the plan ${planPage.sections.length}: measure again (exact-place --write) first`);
  if (!DRY && !REAL && !/(test|copy)/i.test(urlId)) return refuse(`/${urlId} is not a test copy (pass --real-page for a real page)`);

  const { chromium } = require('playwright-core');
  const { withSaveLock, withFileLock } = await import('./runtime.js');
  const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 });
  const tab = await browser.contexts()[0].newPage();
  try {
    await tab.goto(`${SITE}/robots.txt`, { timeout: 60000 });
    let cid = null;
    for (let t = 0; t < 10 && !cid; t++) { // a lost sign-in (401 / 403) STOPS at once and is told on the board (W3b G4)
      cid = await tab.evaluate(async (u) => { const r = await fetch(`/${u}?format=json`, { credentials: 'include' }); if (r.status === 401 || r.status === 403) return 'SIGN-IN ' + r.status; try { return (await r.json()).collection?.id ?? null; } catch { return null; } }, urlId);
      if (String(cid).startsWith('SIGN-IN')) throw stopAndTell('sign-in lost', `/${urlId} answered HTTP ${String(cid).slice(8)}`, { site: SITE });
      if (!cid) await tab.waitForTimeout(30000);
    }
    if (!cid) throw new Error(`no collection id for /${urlId}`);
    const result = await withSaveLock(async () => {
      const before = await tab.evaluate(call, { id: cid });
      if (before.status !== 200 || !before.crumb) throw new Error(`read failed (HTTP ${before.status}, crumb ${before.crumb})`);
      const doc = JSON.parse(before.text);
      const secs = gridSections(doc);
      // (b) the page has more sections than the design, and its numbering is the plan's
      if (secs.length <= designCount) throw new Error(`REFUSED: the page has ${secs.length} section(s), the design ${designCount}: no section is left over`);
      if (secs.length !== planPage.sections.length) throw new Error(`REFUSED: the page has ${secs.length} section(s), the plan ${planPage.sections.length}: section numbers would not match`);
      const s = secs[N - 1];
      const blocks = (s.fluidEngineContext.gridContents ?? []).map(kindOf);
      // (c) never removable blocks, and only known kinds
      const bad = blocks.filter((b) => b.never || !/^(html|button|shape|imageFluid|horizontalrule|code)$/.test(b.type));
      const what = `section ${N} (id ${s.id}, ${blocks.length} block(s): ${blocks.map((b) => `${b.type}${b.words ? ` "${b.words.slice(0, 40)}"` : ''}`).join(', ') || 'none'})`;
      if (bad.length) throw new Error(`REFUSED: ${what} has ${bad.map((b) => `${b.type}${b.def ? `/${b.def}` : ''}`).join(', ')}: a block that is never removed`);
      // (d) REAL DESIGN WORDS (26 Nov: a real age-group section was called a leftover by a wrong section match): a section
      // whose texts are in the approved design's html is never removed, whatever the plan matcher said.
      const designFile = path.join(CLIENT, 'design', `free-design-${pageName}.html`);
      if (fs.existsSync(designFile)) {
        const flat = (t) => String(t ?? '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').toLowerCase().replace(/[^a-z0-9]+/g, '');
        const dw = flat(fs.readFileSync(designFile, 'utf8').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' '));
        const real = blocks.filter((b) => flat(b.words).length >= 12 && dw.includes(flat(b.words).slice(0, 60)));
        if (real.length) throw new Error(`REFUSED: ${what}: its words are in the approved design (${real.map((b) => `"${b.words.slice(0, 30)}"`).join(', ')}): a real section, not a leftover (the section match must be fixed)`);
      }
      const planBlocks = (planPage.sections[N - 1].blocks ?? []).map((b) => `${b.type}${b.html || b.text ? ` "${String(b.html ?? b.text).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40)}"` : ''}`);
      if (DRY) return { dry: true, text: `DRY: would remove ${what} from /${urlId}: the design has ${designCount} section(s), the page ${secs.length}; plan section ${N} (${planPage.sections[N - 1].purpose ?? ''}): ${planBlocks.join(', ') || 'no blocks'}; the plan files would lose section ${N} too` };
      const bdir = path.join(ROOT, 'data', 'copies', key, 'section-backups');
      fs.mkdirSync(bdir, { recursive: true });
      const bf = path.join(bdir, `page-${urlId}-before-remove-s${N}-${stamp()}.json`);
      fs.writeFileSync(bf, before.text);
      for (const r of doc.regions ?? []) { const i = (r.sections ?? []).findIndex((q) => q.id === s.id); if (i >= 0) r.sections.splice(i, 1); }
      // PHASE 3 (3 Dec 2026): the hidden-styling refusal (code-rules.mjs, the same check as the finish gate) before the PUT
      assertPageSave(before.text, doc, { site: tab.url() });
      const put = await tab.evaluate(call, { id: cid, body: JSON.stringify(doc) });
      const afterR = await tab.evaluate(call, { id: cid });
      const others = (d) => JSON.stringify(canon((d.regions ?? []).map((r) => (r.sections ?? []).filter((q) => q.id !== s.id).map((q) => ({ id: q.id, fe: q.fluidEngineContext, styles: q.styles })))));
      let ok = false; try { const after = JSON.parse(afterR.text); ok = put.status === 200 && afterR.status === 200 && others(after) === others(JSON.parse(before.text)) && !gridSections(after).some((q) => q.id === s.id); } catch { ok = false; }
      if (!ok) { const back = await tab.evaluate(call, { id: cid, body: before.text }); throw new Error(`after the save (HTTP ${put.status}) the page was not as expected; the backup was put back (HTTP ${back.status}; ${bf})`); }
      return { dry: false, bf, what, left: secs.length - 1 };
    });
    if (result.dry) { console.log(result.text); return; }
    console.log(`removed ${result.what} from /${urlId}; the other ${result.left} section(s) unchanged; backup ${result.bf}`);
    // THE PLAN FOLLOWS THE PAGE: every file numbered by section loses section N (later sections move up one).
    const fdir = path.join(ROOT, 'data', 'copies', key, 'section-backups');
    const keep = (f) => { if (fs.existsSync(f)) fs.copyFileSync(f, path.join(fdir, `${path.basename(f)}.before-remove-s${N}-${stamp()}`)); };
    const writeJ = (f, v) => { fs.writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 1)); fs.renameSync(`${f}.tmp`, f); };
    const shiftKeys = (obj, zero, sep) => { const out = {}; for (const [k, v] of Object.entries(obj ?? {})) { const [a, ...rest] = String(k).split(sep); const n = Number(a); const gone = zero ? N - 1 : N; if (!Number.isInteger(n) || String(n) !== a) { out[k] = v; continue; } if (n === gone) continue; out[[n > gone ? n - 1 : n, ...rest].join(sep)] = v; } return out; };
    const done = []; const failed = [];
    const step = (name, fn) => { try { if (fn() !== false) done.push(name); } catch (e) { failed.push(`${name}: ${String(e.message).split('\n')[0]}`); } };
    await withFileLock('design', async () => {
      step('design.json', () => { const f = path.join(CLIENT, 'design.json'); const d = readJson(f); const p = d.plan.pages.find((q) => q.slug === slug); keep(f); p.sections.splice(N - 1, 1); writeJ(f, d); });
    });
    const cdir = path.join(ROOT, 'data', 'copies', key);
    step('copy source.json', () => { const f = path.join(cdir, 'source.json'); const d = readJson(f); if (!Array.isArray(d?.sections)) return false; keep(f); d.sections.splice(N - 1, 1); d.sections.forEach((q, i) => { if (typeof q.index === 'number') q.index = i; }); writeJ(f, d); });
    step('copy state.json', () => { const f = path.join(cdir, 'state.json'); const d = readJson(f); if (!Array.isArray(d?.sections)) return false; keep(f); d.sections.splice(N - 1, 1); writeJ(f, d); });
    step('desktop-pairs.json', () => { const f = path.join(cdir, 'desktop-pairs.json'); const d = readJson(f); if (!d) return false; keep(f); writeJ(f, shiftKeys(d, true, ':')); });
    step('desktop-fit.json rows', () => { const f = path.join(cdir, 'desktop-fit.json'); const d = readJson(f); if (!d?.rows) return false; keep(f); d.rows = shiftKeys(d.rows, true, ':'); writeJ(f, d); });
    step(`pairs-${pageName}.json`, () => { const f = path.join(CLIENT, 'design', `pairs-${pageName}.json`); const d = readJson(f); if (!d) return false; keep(f); writeJ(f, shiftKeys(d, false, ':')); });
    step(`exact-${pageName}.json`, () => { keep(exactFile); const d = readJson(exactFile).filter((q) => q.section !== N).map((q) => (q.section > N ? { ...q, section: q.section - 1 } : q)); writeJ(exactFile, d); });
    step('build.json section count', () => { const f = path.join(CLIENT, 'build.json'); const d = readJson(f); const q = d?.pages?.[pageName]; if (!q || typeof q.sections !== 'number') return false; keep(f); q.sections -= 1; writeJ(f, d); });
    console.log(`plan files updated: ${done.join(', ') || 'none'}`);
    if (failed.length) { console.log(`PLAN FILES NOT UPDATED (fix by hand; backups in ${fdir}): ${failed.join('; ')}`); process.exitCode = 1; }
  } catch (e) { console.log(/^REFUSED/.test(e.message) ? `${String(e.message).split('\n')[0]}; nothing changed` : `FAILED: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; }
  finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
}
