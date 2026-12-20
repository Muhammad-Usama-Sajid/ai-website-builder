// ADD THE PLAN'S MISSING BLOCKS THROUGH THE PAGE DATA (26 Nov 2026, the owner's "fastest method first"): text, button,
// line and shape blocks the page lacks (code blocks: never, since 3 Dec 2026) are written straight into the page document with their desktop AND phone
// places, in one save (instead of the editor's add-block, minutes per block). Pictures and forms stay with the editor.
// Safety: page-data-blocks.mjs saveDocument (GET, backup, PUT in the save queue, GET, compare everything else, restore).
// The read-back must show every added block (same id, kind and places) and every old block exactly as before.
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/add-blocks-data.js <copy name> [--only 2,3] [--real-page] [--dry]
// Prints "NOTHING LEFT" when every missing block of those sections was added; "LEFT FOR THE EDITOR: ..." otherwise.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, PRACTICE } from './practice.js';
import { withSaveLock } from './runtime.js';
import { loadPlan, pairSection, docBlock } from './desktop-layout-data.js';
import { readJson, canon, gridSections, buildBlock, saveDocument, openSite, saveTemplates, KINDDEF } from './page-data-blocks.mjs';
import { libraryIndex, imageIdFor, nameKey } from './library-index.mjs';
import { recordedIds, blockIds, guardSections } from './duplicate-guard.mjs';

// the picture uploader through the page data (squarespace/upload-image-data.mjs), used when present
const uploaderFile = fs.existsSync(path.join(DATA, '..', 'squarespace', 'upload-image-data.mjs'));
/** A card file on disk: data/clients/<id>/files/<12-char id>-<name>, else logos/<name>. */
function cardFile(clientId, name) {
  const c = path.join(DATA, 'clients', clientId); const want = String(name ?? '').toLowerCase();
  const files = fs.existsSync(path.join(c, 'files')) ? fs.readdirSync(path.join(c, 'files')) : [];
  const hit = files.find((f) => f.toLowerCase().replace(/^[a-z0-9]{12}-/, '') === want);
  if (hit) return path.join(c, 'files', hit);
  return fs.existsSync(path.join(c, 'logos', name)) ? path.join(c, 'logos', name) : null;
}

// guard (the build passes true): the DUPLICATE GUARD below; update-design --add-only does not use it (a finished page
// may hold blocks Claude added by hand).
export async function addBlocksByData(name, { only = null, dry = false, real = false, log = console.log, noUpload = false, guard = false } = {}) {
  const needUpload = []; const leftBlocks = []; // { si, k } of the plan blocks left for the editor
  if (!process.env.SQSP_SHARED_CDP) throw new Error('SQSP_SHARED_CDP is not set: this tool works only in a tab of the shared browser');
  const dir = path.join(DATA, 'copies', name);
  const src = readJson(path.join(dir, 'source.json')); const state = readJson(path.join(dir, 'state.json'));
  if (!src?.design || !state?.urlId) throw new Error(`${name}: not a built design page (source.json / state.json)`);
  if (!real && !/(test|copy)/i.test(state.urlId)) throw new Error(`refused: /${state.urlId} is not a test copy (pass --real-page for a real page)`);
  const plan = loadPlan(src);
  const designPlan = readJson(path.join(DATA, 'clients', src.client, 'design.json'))?.plan;
  const rawPage = designPlan?.pages?.find((p) => p.slug === (src.page === 'home' ? '/' : `/${src.page}`));
  const remembered = readJson(path.join(dir, 'desktop-pairs.json'), {});
  const recorded = recordedIds(state, remembered);
  log(`ADD BLOCKS (page data): ${name} -> /${state.urlId}${dry ? ' (dry run: nothing is saved)' : ''}${only ? ` (section(s) ${[...only].join(', ')})` : ''}`);
  const { hidden, ctx } = await practiceBrowser();
  let tab = null;
  try {
    const o = await openSite(ctx, PRACTICE, state.urlId); tab = o.tab;
    // PICTURES already in the site's library (uploaded once by the editor) go in through the page data too (FINDINGS 4.1)
    const lib = await libraryIndex(tab, src.client, { log }).catch((e) => { log(`  picture library not read (${String(e.message).split(String.fromCharCode(10))[0]}): pictures stay with the editor`); return {}; });
    const left = []; const added = []; const notMade = [];
    const res = await saveDocument(tab, o.cid, {
      dry, log, withSaveLock, backupDir: path.join(dir, 'add-blocks-backups'),
      change: (doc) => {
        saveTemplates(doc);
        const secs = gridSections(doc);
        if (secs.length !== plan.length) throw new Error(`the page has ${secs.length} grid sections, the plan ${plan.length}; nothing is saved`);
        for (const sec of plan) {
          if (only && !only.has(sec.si + 1)) continue;
          const ds = secs[sec.si]; const gc = ds.fluidEngineContext.gridContents;
          const live = gc.map((c) => ({ c, x: docBlock(c) }));
          const { pairs } = pairSection(sec, live, remembered, () => {});
          const have = new Set(pairs.map((p) => p.b.k));
          if (guard) {
            // DUPLICATE GUARD (owner, 28 Nov 2026; squarespace/duplicate-guard.mjs): a plan block whose recorded page block
            // is in this section is never added again, and a section that holds blocks this build did not record stops
            // the page (DUPLICATE_OK=1 adds anyway).
            const liveIds = new Set(blockIds(ds));
            for (const b of sec.blocks) { const rid = remembered[`${sec.si}:${b.k}`]; if (!have.has(b.k) && rid && liveIds.has(String(rid))) { have.add(b.k); log(`  section ${sec.si + 1}: "${b.words.slice(0, 24)}" is already on the page (recorded block ...${String(rid).slice(-8)}): not added again`); } }
            if (sec.blocks.some((b) => !have.has(b.k))) guardSections(`page ${name}`, secs, [sec.si], recorded, { log });
          }
          let z = Math.max(0, ...gc.map((g) => Number(g.layout?.desktop?.zIndex ?? 0)));
          let mobileAt = Math.max(0, ...gc.map((g) => Number(g.layout?.mobile?.end?.y ?? 0))) + 1;
          for (const b of sec.blocks) {
            if (have.has(b.k)) continue;
            const raw = rawPage.sections[sec.si].blocks[b.k];
            if (!KINDDEF[raw.type]) { leftBlocks.push({ si: sec.si, k: b.k, type: raw.type }); left.push(`section ${sec.si + 1}: ${raw.type} "${b.words.slice(0, 24)}" (not made through the page data yet)`); continue; }
            const imageId = raw.type === 'image' ? imageIdFor(lib, raw.file) : null;
            if (raw.type === 'image' && !imageId) { needUpload.push(raw.file); leftBlocks.push({ si: sec.si, k: b.k, type: raw.type }); left.push(`section ${sec.si + 1}: image "${String(raw.file ?? '').slice(0, 30)}" (not in the site's library yet: ${uploaderFile ? 'uploaded through the page data next' : 'the editor uploads it'})`); continue; }
            // PHASE 3 (3 Dec 2026, TOOL-FIX-PLAN "remove the converter paths that create code by design"): a plan CODE
            // block (raw html or a component: marquee, icon, eyebrow ...) is NOT made any more (it was rendered here by
            // component-code.mjs, now in archive/phase3-2026-12-03/). Build the part native; a part native cannot draw is
            // added later only when it is on the owner's list (design/allowed-code.json), by a quick.mjs job.
            if (raw.type === 'code') { notMade.push(`section ${sec.si + 1}: code block "${b.words.slice(0, 24) || raw.component || 'html'}" NOT MADE (no code by design: build it native, or add it by a quick.mjs job when it is on the owner's list)`); continue; }
            const made = buildBlock(doc, raw, { clientId: src.client, z: ++z, mobileAt, imageId });
            if (!made) { leftBlocks.push({ si: sec.si, k: b.k, type: raw.type }); left.push(`section ${sec.si + 1}: ${raw.type} "${b.words.slice(0, 24)}" (no template of its kind)`); continue; }
            if (!(raw.phoneExact?.col)) mobileAt += 2;
            gc.push(made.g); added.push({ si: sec.si, k: b.k, id: made.id, type: raw.type, words: b.words, g: made.g, imageId, alt: raw.type === 'image' ? String(raw.alt ?? '') : '' });
            log(`  section ${sec.si + 1}: ${raw.type} "${b.words.slice(0, 26)}" added at c${raw.col.join('-')} r${raw.row.join('-')}${raw.phoneExact ? `, phone c${raw.phoneExact.col.join('-')} r${raw.phoneExact.row.join('-')}` : ', phone below the section (no measured place)'} (new id ...${made.id.slice(-8)})`);
          }
          // rows hold every block (desktop and phone)
          const bp = ds.fluidEngineContext.gridSettings?.breakpointSettings ?? {};
          for (const k of ['desktop', 'mobile']) { const need = Math.max(...gc.map((g) => (g.layout?.[k]?.end?.y ?? 0) + 1)); if (bp[k] && bp[k].rows < need) bp[k].rows = need; }
        }
        return { changed: added.length };
      },
      check: (before, after) => {
        const a = gridSections(after); const b0 = gridSections(before);
        if (a.length !== b0.length) return `the page has ${a.length} sections after the save, ${b0.length} before`;
        // every old block exactly as before (content and places)
        for (const [si, s] of b0.entries()) for (const g of s.fluidEngineContext.gridContents) {
          const n = a[si].fluidEngineContext.gridContents.find((q) => q.content?.value?.id === g.content?.value?.id);
          if (!n || JSON.stringify(canon(n)) !== JSON.stringify(canon(g))) return `block ${g.content?.value?.id} of section ${si + 1} changed or went missing`;
        }
        // every added block there, same kind and places (the server may not keep a client-made id: then it is found by kind + places)
        for (const ad of added) {
          const list = a[ad.si].fluidEngineContext.gridContents;
          const same = (q) => q.content?.value?.definitionName === ad.g.content.value.definitionName && JSON.stringify(canon(q.layout?.desktop?.start)) === JSON.stringify(canon(ad.g.layout.desktop.start)) && JSON.stringify(canon(q.layout?.desktop?.end)) === JSON.stringify(canon(ad.g.layout.desktop.end));
          const hit = list.find((q) => q.content?.value?.id === ad.id) ?? list.find((q) => same(q) && !b0[ad.si].fluidEngineContext.gridContents.some((o2) => o2.content?.value?.id === q.content?.value?.id));
          if (!hit) return `the added ${ad.type} "${ad.words.slice(0, 20)}" is not in the page after the save`;
          if (hit.content.value.id !== ad.id) { log(`  NOTE: the server gave the new ${ad.type} its own id ${hit.content.value.id} (sent ${ad.id})`); ad.id = hit.content.value.id; }
        }
        return null;
      },
    });
    if (!dry && res.saved) {
      // the page-data steps pair the new blocks with their plan blocks at once
      const pf = path.join(dir, 'desktop-pairs.json'); const mem = readJson(pf, {});
      for (const ad of added) mem[`${ad.si}:${ad.k}`] = ad.id;
      fs.writeFileSync(pf, JSON.stringify(mem, null, 1));
      // ALT TEXT of a new picture on its library item too (page-data study 4.3: POST /api/commondata/SaveItemField); best effort
      for (const ad of added.filter((q) => q.type === 'image' && q.alt)) {
        const r = await tab.evaluate(async ({ id, alt }) => { const crumb = (document.cookie.match(/(?:^|; )crumb=([^;]+)/) || [])[1] || ''; const body = new URLSearchParams({ itemId: id, field: 'altText', value: alt }); const x = await fetch('/api/commondata/SaveItemField', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-CSRF-Token': decodeURIComponent(crumb) }, body }); return x.status; }, { id: ad.imageId, alt: ad.alt }).catch((e) => String(e.message).split(String.fromCharCode(10))[0]);
        log(`  alt text of picture ${ad.imageId}: ${r === 200 ? 'saved on its library item' : `NOT saved there (HTTP ${r}); the block has it`}`);
      }
    }
    // PICTURES NOT IN THE LIBRARY: uploaded through the page data (squarespace/upload-image-data.mjs, when present), then
    // added in a second pass; without the uploader (or on any issue) the editor uploads them.
    if (!dry && !noUpload && needUpload.length && uploaderFile) {
      try {
        const { uploadImage } = await import('./upload-image-data.mjs');
        let n = 0;
        for (const f of [...new Set(needUpload)]) {
          const fp = cardFile(src.client, f); if (!fp) { log(`  upload: the card file "${f}" was not found on disk`); continue; }
          const u = await uploadImage(PRACTICE, fp, { collectionId: o.cid, tab, log });
          if (u?.imageId) { lib[nameKey(f)] = { id: u.imageId, filename: path.basename(fp), ids: [u.imageId] }; n++; log(`  uploaded "${f}" -> library item ${u.imageId}`); }
        }
        if (n) { fs.writeFileSync(path.join(DATA, 'clients', src.client, 'library-index.json'), JSON.stringify(lib, null, 1)); await tab.close().catch(() => {}); tab = null; await hidden.close().catch(() => {}); const again = await addBlocksByData(name, { only, dry, real, log, noUpload: true, guard }); return { added: added.length + again.added, left: again.left, leftBlocks: again.leftBlocks }; }
      } catch (e) { log(`  upload through the page data failed (${String(e.message).split(String.fromCharCode(10))[0]}): the editor uploads the pictures`); }
    }
    if (notMade.length) log(`CODE BY DESIGN NOT MADE (phase 3): ${notMade.join('; ')}`);
    log(`${dry ? 'DRY RUN: ' : ''}${added.length} block(s) ${dry ? 'would be added' : 'added'}${left.length ? `; LEFT FOR THE EDITOR: ${left.join('; ')}` : '; NOTHING LEFT'}`);
    return { added: added.length, left, leftBlocks, notMade };
  } finally { await tab?.close().catch(() => {}); await hidden.close().catch(() => {}); }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'add-blocks-data.js') {
  const a = process.argv.slice(2);
  const flag = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : null);
  const log0 = console.log; const log = (...m) => log0(new Date().toTimeString().slice(0, 8), ...m);
  addBlocksByData(a[0], { only: flag('--only') ? new Set(flag('--only').split(',').map(Number)) : null, dry: a.includes('--dry'), real: a.includes('--real-page'), log })
    .then((r) => { if (r.left.length) process.exitCode = 2; })
    .catch((e) => { log(`ADD BLOCKS FAILED: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; });
}
