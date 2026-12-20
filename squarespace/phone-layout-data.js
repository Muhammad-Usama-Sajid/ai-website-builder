// PHONE LAYOUT THROUGH THE EDITOR'S OWN SAVE CALL (25 Nov 2026 pilot). The result is Squarespace's NATIVE mobile
// layout (the same data the editor writes when a block is moved in Mobile View): the client can still rearrange
// the blocks there. It is NOT CSS.
//
// Measured: a Fluid Engine page is one document, GET /api/pages/by-collection-id/<collectionId> (same origin,
// signed in). Every section has fluidEngineContext.gridSettings.breakpointSettings.{desktop,mobile}.rows and
// gridContents[]: one entry per block with content.value.id (the block id on the page) and
// layout.{desktop,mobile} = { start: {x, y}, end: {x, y}, verticalAlignment, zIndex, ... }. x and y are CELLS:
// grid lines c1-c2 / r1-r2 are start {x: c1 - 1, y: r1 - 1}, end {x: c2 - 2, y: r2 - 2}. The editor saves with
// PUT of the whole document to the same address, header X-CSRF-Token = the "crumb" cookie.
//
// What this does, and nothing else: GET -> backup -> set layout.mobile.start/end (and the mobile vertical
// alignment "top" of text blocks, and the section's mobile rows) of the blocks that are not on their measured
// phone place -> PUT (through the shared save queue) -> GET again and compare: every mobile place as sent, every
// desktop place, every block's content and the number of sections and blocks exactly as before. On ANY
// difference the backup is PUT back and the run fails. A document that was not just read is never sent.
//
//   SQSP_SITE_URL=<site> node squarespace/phone-layout-data.js <copy name, e.g. d-<client>-<page>> [--only N] [--block <end of a block id>] [--dry]
import { pacedEval } from './site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, PRACTICE } from './practice.js';
import { withSaveLock } from './runtime.js';
import { assertPageSave } from './code-rules.mjs';
import { freshPhonePlan, signatureOf } from './copy-page.js';

const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const NL = String.fromCharCode(10);
const first = (e) => String(e?.message ?? e).split(NL)[0];

/** A document block as the builder knows blocks: id, type, desktop and phone grid lines, words. */
function docBlock(c) {
  const v = c?.content?.value ?? {}; const vv = v.value ?? {};
  const lines = (l) => (l?.start && l?.end ? { col: [l.start.x + 1, l.end.x + 2], row: [l.start.y + 1, l.end.y + 2] } : null);
  // The block's own kind name first (25 Nov: a code block holds "html" too and was taken for a text block, so the
  // plan's code block was "NOT FOUND"); the value's keys only when the name is unknown.
  const def = String(v.definitionName ?? '').match(/^website\.components\.(\w+)$/)?.[1];
  const named = { html: 'html', code: 'code', button: 'button', horizontalrule: 'horizontalrule', imageFluid: 'imageFluid', image: 'imageFluid', shape: 'shape', form: 'form', accordion: 'accordion' }[def];
  const type = named ?? ('html' in vv ? 'html' : 'buttonText' in vv ? 'button' : 'formId' in vv ? 'form' : 'shape' in vv ? 'shape' : ('image' in vv || 'imageId' in vv || 'designLayout' in vv) ? 'imageFluid' : 'accordionItems' in vv || 'accordion' in vv ? 'accordion' : ('wysiwyg' in vv || 'code' in vv) ? 'code' : Object.keys(vv).every((k) => /^(animations|breakpointOverrides|transforms|containerStyles)$/.test(k)) ? 'horizontalrule' : 'other');
  const out = { id: v.id, type, desktop: lines(c.layout?.desktop), phone: lines(c.layout?.mobile), z: c.layout?.desktop?.zIndex ?? null };
  if (type === 'html') out.html = String(vv.html ?? '');
  if (type === 'button') out.button = { text: vv.buttonText ?? '' };
  return out;
}

/** Runs in the page: GET or PUT the page document with the editor's own call. */
async function pageDoc({ id, body }) {
  const crumb = (document.cookie.match(/(?:^|; )crumb=([^;]+)/) || [])[1] || '';
  const t0 = performance.now();
  const r = await fetch(`/api/pages/by-collection-id/${id}`, body == null ? { credentials: 'include' } : { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': decodeURIComponent(crumb) }, body });
  return { status: r.status, text: await r.text(), ms: Math.round(performance.now() - t0), crumb: !!crumb };
}

/**
 * Writes the measured phone places of a design page into the page's native mobile layout.
 * Returns { blocks, changed, already, unmeasured, notFound, sections, ms }. Throws when the save was refused
 * or changed anything else (after putting the backup back).
 */
export async function phoneByData(name, { only = null, block = null, dry = false, fit = null, log = console.log } = {}) {
  const T0 = Date.now();
  const secs = (t) => Math.round((Date.now() - t) / 100) / 10;
  const dir = path.join(DATA, 'copies', name);
  const src = readJson(path.join(dir, 'source.json'));
  const state = readJson(path.join(dir, 'state.json'));
  if (!src?.design || !state?.urlId) throw new Error('phone-layout-data works on design pages that are built (source.json with design, state.json with the page address)');
  const fresh = freshPhonePlan(src);
  // FITTED places (phone-layout-fit.js: the real render needed more rows than the design gave): block id ->
  // { plan, fit }. A fitted place is used while the block's plan place is still the one it was fitted from; `fit`
  // (block id -> { col, row }) are this round's new fitted places.
  const fitFile = path.join(dir, 'phone-fit.json');
  const fitted = readJson(fitFile, {});
  const fitNow = {};
  log(`PHONE LAYOUT (native, through the editor's save call): ${name}${dry ? ' (dry run: nothing is saved)' : ''}`);
  if (fresh) log(`  phone places from the plan: ${fresh.measured} measured, ${fresh.unmeasured} without a measured place${fresh.stale ? `, ${fresh.stale} block(s) in section(s) whose page plan is older than the design plan` : ''}`);
  const stats = { blocks: 0, changed: 0, already: 0, unmeasured: 0, notFound: 0, sections: 0, ms: 0 };
  const { hidden, ctx } = await practiceBrowser();
  try {
    const tab = await ctx.newPage();
    const t1 = Date.now();
    await tab.goto(`${PRACTICE}/${state.urlId}?format=json`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    // The page's collection id (3 tries: once the site answered with an HTML page instead of JSON, 25 Nov).
    let collectionId = null;
    for (let k = 1; k <= 3 && !collectionId; k++) {
      collectionId = await tab.evaluate(async (u) => { const r = await fetch(`/${u}?format=json`, { credentials: 'include' }); const t = await r.text(); try { return JSON.parse(t).collection?.id ?? null; } catch { return null; } }, state.urlId).catch(() => null);
      if (!collectionId && k < 3) { log(`  (the page address gave no JSON, try ${k}; trying again)`); await new Promise((r) => setTimeout(r, 4000)); }
    }
    if (!collectionId) throw new Error(`the page /${state.urlId} gave no collection id`);
    const get = async () => { const r = await pacedEval(tab, pageDoc, { id: collectionId }); if (r.status !== 200) throw new Error(`reading the page document failed (HTTP ${r.status})`); return r; };
    const before = await get();
    const doc = JSON.parse(before.text);
    const sections = doc.regions?.flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents) ?? [];
    log(`  page document read (${before.ms}ms, ${Math.round(before.text.length / 1024)} KB, ${sections.length} grid sections; tab ready in ${secs(t1)}s)`);
    if (!before.crumb) throw new Error('no crumb cookie in this tab (not signed in?): nothing is saved');
    const bdir = path.join(dir, 'phone-data-backups'); fs.mkdirSync(bdir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupFile = path.join(bdir, `${stamp}.json`);
    fs.writeFileSync(backupFile, before.text);
    for (const old of fs.readdirSync(bdir).sort().slice(0, -12)) fs.rmSync(path.join(bdir, old), { force: true });
    if (sections.length !== src.sections.length) throw new Error(`the page has ${sections.length} grid sections, the plan ${src.sections.length}: sections cannot be told apart by their order; nothing is saved`);
    const sent = []; // { si, id, label, col, row }
    for (const sec of src.sections) {
      if (!state.sections[sec.index]?.done || (only != null && !(only instanceof Set ? only.has(sec.index + 1) : sec.index + 1 === only))) continue;
      if (sec.stalePlan) { stats.notFound += sec.blocks.length; log(`  section ${sec.index + 1}: NOT DONE: its page plan holds other blocks than the design plan (the desktop update must run first)`); continue; }
      const ds = sections[sec.index]; const n = sec.index + 1;
      const live = ds.fluidEngineContext.gridContents.map((c) => ({ c, x: docBlock(c) }));
      const want = sec.blocks.filter((b) => b.phone && !b.noPlan); // a built block the design plan no longer has (a stray) is left where it is: the desktop update removes it
      stats.blocks += want.length; stats.sections++;
      const words = (b) => String(b.button?.text ?? b.html ?? '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 28);
      const label = (b) => `${b.design ?? b.type}${words(b) ? ` "${words(b)}"` : ''}`;
      // Which document block is which plan block: the recorded id, else the same kind on the same desktop place,
      // else the same words, else the only one of its kind left.
      const taken = new Set(); const pairs = []; const later = [];
      const recorded = state.sections[sec.index]?.ids ?? {};
      const wordsKey = b => signatureOf(b).toLowerCase().replace(/[^a-z0-9|]+/g, ' ').trim();
      const candidates = b => live.filter(l => !taken.has(l.x.id) && l.x.type === b.type &&
        (!/^(html|button)$/.test(b.type) || wordsKey(l.x) === wordsKey(b)));
      // The DESKTOP step's pairs (desktop-pairs.json: "<section>:<plan block>" -> page block id) say exactly which page block
      // is which plan block, wherever it stands now (25 Nov: plan lines were NOT FOUND because the page's desktop places had
      // moved and the page had more lines than the plan).
      const dpairs = (() => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'desktop-pairs.json'), 'utf8')); } catch { return {}; } })();
      // (by the PLAN block's own index when the stage paired it, b.planK: the built block's number can differ from it
      // once the design plan was measured again after the build)
      const fromDesktop = (b) => { if (b.noPlan) return null; if (Number.isInteger(b.planK)) return dpairs[`${sec.index}:${b.planK}`] ?? null; const m = String(b.id ?? '').match(/^d([0-9]+)b([0-9]+)$/); return m ? dpairs[`${m[1]}:${m[2]}`] ?? null : null; };
      for (const b of want) {
        const free = candidates(b);
        const at = free.filter((l) => l.x.desktop && l.x.desktop.col[0] === b.col[0] && l.x.desktop.row[0] === b.row[0]);
        const hit = (fromDesktop(b) && free.find((l) => l.x.id === fromDesktop(b))) || (recorded[b.id] && free.find((l) => l.x.id === recorded[b.id] && at.includes(l))) || (at.length === 1 ? at[0] : null);
        if (hit) { taken.add(hit.x.id); pairs.push({ b, l: hit }); } else later.push(b);
      }
      // Not on the same desktop place (a copy has new ids, the finish step nudged a block a row): (1) the same words
      // (case and punctuation ignored), (2) when a kind has as many free blocks in the page as unpaired in the plan,
      // the two lists in reading order, if every pair is within 2 rows and 2 columns of its desktop place, (3) the
      // one nearest candidate within 2 rows and 2 columns. Between EQUALS nothing is guessed: the block is skipped.
      const gap = (l, b) => (l.x.desktop && Array.isArray(b.col) ? Math.abs(l.x.desktop.row[0] - b.row[0]) + Math.abs(l.x.desktop.col[0] - b.col[0]) : Infinity);
      const close = (l, b) => l.x.desktop && Array.isArray(b.col) && Math.abs(l.x.desktop.row[0] - b.row[0]) <= 2 && Math.abs(l.x.desktop.col[0] - b.col[0]) <= 2;
      const pair = (b, l, how) => { taken.add(l.x.id); pairs.push({ b, l }); log(`  section ${n}: ${label(b)} paired by ${how} (page block ...${String(l.x.id).slice(-6)} at desktop c${l.x.desktop?.col.join('-')} r${l.x.desktop?.row.join('-')}, plan c${b.col?.join('-')} r${b.row?.join('-')})`); };
      const nearestOf = (b, list) => { const c = list.filter((l) => close(l, b)).sort((p, q) => gap(p, b) - gap(q, b)); return c.length === 1 || (c.length > 1 && gap(c[0], b) < gap(c[1], b)) ? c[0] : null; };
      let rest = [];
      for (const b of later) {
        const free = candidates(b);
        if (free.length === 1) { taken.add(free[0].x.id); pairs.push({ b, l: free[0] }); continue; }
        const w = /^(html|button)$/.test(b.type) ? wordsKey(b) : '';
        const same = w ? free.filter((l) => wordsKey(l.x) === w) : [];
        const hit = same.length === 1 ? same[0] : same.length > 1 ? nearestOf(b, same) : null;
        if (hit) pair(b, hit, 'its words'); else rest.push(b);
      }
      for (const type of [...new Set(rest.map((b) => b.type))]) {
        if (/^(html|button)$/.test(type)) continue;
        const mine = rest.filter((b) => b.type === type);
        const free = live.filter((l) => !taken.has(l.x.id) && l.x.type === type);
        const ro = (p, q) => p.row[0] - q.row[0] || p.col[0] - q.col[0];
        if (mine.length === free.length && mine.every((b) => Array.isArray(b.col)) && free.every((l) => l.x.desktop)) {
          const a = [...mine].sort(ro); const c = [...free].sort((p, q) => ro(p.x.desktop, q.x.desktop));
          if (a.every((b, k) => close(c[k], b))) { a.forEach((b, k) => pair(b, c[k], 'reading order')); rest = rest.filter((b) => !mine.includes(b)); continue; }
        }
      }
      for (const b of rest) {
        const free = candidates(b);
        const hit = nearestOf(b, free);
        if (hit) { pair(b, hit, 'nearest desktop place'); continue; }
        stats.notFound++; (stats.notFoundIn ??= []).includes(n) || stats.notFoundIn.push(n);
        log(`  section ${n}: NOT FOUND in the page document: ${label(b)} (plan c${b.col?.join('-')} r${b.row?.join('-')}; ${free.length} candidate(s) of its kind: ${free.map((l) => `c${l.x.desktop?.col.join('-')} r${l.x.desktop?.row.join('-')}`).join(', ')}); not placed`);
      }
      let moved = 0;
      for (const { b, l } of pairs) {
        if (block && !String(l.x.id).endsWith(block)) continue;
        if (b.phoneMeasured === false) {
          stats.unmeasured++;
          log(`  section ${n}: NO MEASURED PHONE PLACE: ${label(b)} retains its saved position for visual review`);
          continue;
        }
        const m = l.c.layout.mobile ?? (l.c.layout.mobile = structuredClone(l.c.layout.desktop));
        const sameAt = (p, q) => p && q && String(p.col) === String(q.col) && String(p.row) === String(q.row);
        const id = l.x.id; const old = fitted[id];
        const place = fit?.[id] ?? (old && sameAt(old.plan, b.phone) ? old.fit : b.phone);
        if (fit?.[id]) fitNow[id] = { plan: old && sameAt(old.plan, b.phone) ? old.plan : { col: [...b.phone.col], row: [...b.phone.row] }, fit: { col: [...place.col], row: [...place.row] } };
        const start = { x: place.col[0] - 1, y: place.row[0] - 1 }; const end = { x: place.col[1] - 2, y: place.row[1] - 2 };
        const top = b.type === 'html' && m.verticalAlignment !== 'top';
        const same = m.start?.x === start.x && m.start?.y === start.y && m.end?.x === end.x && m.end?.y === end.y;
        if (same && !top) { stats.already++; continue; }
        const was = l.x.phone ? `c${l.x.phone.col.join('-')} r${l.x.phone.row.join('-')}` : 'no phone place';
        m.start = { ...m.start, ...start }; m.end = { ...m.end, ...end };
        if (b.type === 'html') m.verticalAlignment = 'top'; // the phone place is measured from the text's top
        moved++; stats.changed++;
        sent.push({ si: sec.index, id: l.x.id, label: label(b), col: place.col, row: place.row, top: b.type === 'html' });
        log(`  section ${n}: ${label(b)}: ${was} -> c${place.col.join('-')} r${place.row.join('-')}${place !== b.phone ? ' (fitted to the real page)' : ''}${top && same ? ' (aligned to the top)' : ''}`);
      }
      // The section's phone rows: the planned rows, or the rows its lowest block needs.
      if (!block) {
        const need = Math.max(1, ...ds.fluidEngineContext.gridContents.filter(c => c.layout?.mobile?.visible !== false).map(c => (c.layout?.mobile?.end?.y ?? 0) + 1));
        const rows = Math.max(sec.phone?.grid?.rows ?? 0, need);
        const mob = ds.fluidEngineContext.gridSettings?.breakpointSettings?.mobile;
        if (mob && rows > 0 && mob.rows !== rows) { log(`  section ${n}: phone rows ${mob.rows} -> ${rows}${rows !== (sec.phone?.grid?.rows ?? rows) ? ` (planned ${sec.phone.grid.rows}: the lowest block ends on row ${need})` : ''}`); mob.rows = rows; sent.push({ si: sec.index, rows }); stats.changed++; }
      }
      log(`  section ${n}: ${pairs.length} block(s), ${moved} changed`);
    }
    if (!sent.length) { log(`PHONE LAYOUT DONE: nothing to change (${stats.already} of ${stats.blocks} block(s) already on their phone place); ${Math.round((Date.now() - T0) / 1000)}s`); stats.ms = Date.now() - T0; return stats; }
    if (dry) { log(`DRY RUN: ${sent.length} change(s) not saved; ${Math.round((Date.now() - T0) / 1000)}s`); stats.ms = Date.now() - T0; return stats; }
    // ---- save, read again, compare; on any difference put the backup back
    // PHASE 3 (3 Dec 2026): the hidden-styling refusal (code-rules.mjs, the same check as the finish gate) before the PUT
    assertPageSave(before.text, doc, { site: PRACTICE });
    const body = JSON.stringify(doc);
    const put = await withSaveLock(() => pacedEval(tab, pageDoc, { id: collectionId, body }));
    log(`  saved through the editor's call: HTTP ${put.status} (${put.ms}ms)`);
    const restore = async (why) => {
      const r = await withSaveLock(() => pacedEval(tab, pageDoc, { id: collectionId, body: before.text })).catch((e) => ({ status: first(e) }));
      throw new Error(`${why}; the page document from before this run was put back (HTTP ${r.status}; backup ${backupFile})`);
    };
    if (put.status !== 200) { const now = await get().catch(() => null); if (now && now.text !== before.text) await restore(`the save was refused (HTTP ${put.status}: ${put.text.slice(0, 120)}) but the page changed`); throw new Error(`the save was refused (HTTP ${put.status}: ${put.text.slice(0, 160)}); the page is unchanged`); }
    // The read-back is retried (25 Nov: a save was accepted, then the read-back GET answered 401 once and the run
    // stopped with the write unchecked). Still unreadable after 4 tries: the backup is put back (the write cannot be
    // checked, so it is not kept).
    let afterText = null; let lastErr = null;
    for (let k = 1; k <= 4 && afterText == null; k++) {
      try { afterText = (await get()).text; } catch (e) { lastErr = e; log(`  (read-back try ${k}: ${first(e)}; trying again)`); await new Promise((r) => setTimeout(r, 3000 * k)); }
    }
    if (afterText == null) await restore(`the saved page could not be read back (${first(lastErr)})`);
    const after = JSON.parse(afterText);
    // Compare CONTENT, not text: the server writes a saved section back with its keys in its own order, so the raw
    // text differs although nothing else changed (25 Nov: the first runs restored the backup with an EMPTY list).
    const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
    const strip = (d) => { const c = structuredClone(d); for (const r of c.regions ?? []) for (const s of r.sections ?? []) { const m = s.fluidEngineContext?.gridSettings?.breakpointSettings?.mobile; if (m) delete m.rows; for (const g of s.fluidEngineContext?.gridContents ?? []) if (g.layout?.mobile) { delete g.layout.mobile.start; delete g.layout.mobile.end; delete g.layout.mobile.verticalAlignment; } } return JSON.stringify(canon(c)); };
    const wrong = [];
    if (strip(after) !== strip(JSON.parse(before.text))) {
      // WHICH fields: listed, so the cause can be read from the log (the first run only said "something changed").
      const out = [];
      const diff = (a, b, p) => { if (out.length >= 6) return; if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], p + '.' + k); } else if (a !== b) out.push(p + ': ' + String(JSON.stringify(a)).slice(0, 50) + ' -> ' + String(JSON.stringify(b)).slice(0, 50)); };
      diff(JSON.parse(strip(JSON.parse(before.text))), JSON.parse(strip(after)), '');
      wrong.push('something other than the phone places changed: ' + out.join(' | '));
    }
    const afterSecs = after.regions?.flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents) ?? [];
    if (only != null) {
      const priorSecs = JSON.parse(before.text).regions?.flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents) ?? [];
      for (const [index, section] of priorSecs.entries()) {
        const selected = only instanceof Set ? only.has(index + 1) : index + 1 === only;
        if (!selected && JSON.stringify(canon(section)) !== JSON.stringify(canon(afterSecs[index]))) wrong.push(`section ${index + 1} changed outside the selected scope`);
      }
    }
    for (const s of sent) {
      const sec = afterSecs[s.si];
      if (s.rows != null) { if (sec?.fluidEngineContext?.gridSettings?.breakpointSettings?.mobile?.rows !== s.rows) wrong.push(`section ${s.si + 1} phone rows are not ${s.rows}`); continue; }
      const m = sec?.fluidEngineContext?.gridContents?.find((c) => c.content?.value?.id === s.id)?.layout?.mobile;
      if (!m || m.start.x !== s.col[0] - 1 || m.start.y !== s.row[0] - 1 || m.end.x !== s.col[1] - 2 || m.end.y !== s.row[1] - 2) wrong.push(`${s.label} is not on c${s.col.join('-')} r${s.row.join('-')}`);
    }
    if (wrong.length) await restore(`after the save: ${wrong.slice(0, 4).join('; ')}`);
    if (Object.keys(fitNow).length) fs.writeFileSync(fitFile, JSON.stringify({ ...fitted, ...fitNow }, null, 1));
    stats.fitted = Object.keys(fitNow).length;
    stats.ms = Date.now() - T0;
    log(`PHONE LAYOUT DONE: ${stats.changed} change(s) saved and read back (${stats.already} of ${stats.blocks} block(s) were already on their place, ${stats.notFound} not found, ${stats.unmeasured} without a measured place); desktop places and content unchanged; ${Math.round(stats.ms / 1000)}s`);
    return stats;
  } finally { await hidden.close(); }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'phone-layout-data.js') {
  const a = process.argv.slice(2);
  const flag = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : null);
  const log0 = console.log; const log = (...m) => log0(new Date().toTimeString().slice(0, 8), ...m);
  const only = flag('--only') ? new Set(flag('--only').split(',').map(Number)) : null;
  phoneByData(a[0], { only, block: flag('--block'), dry: a.includes('--dry'), log })
    .then((s) => { if (s.notFound) process.exitCode = 1; })
    .catch((e) => { log(`PHONE LAYOUT FAILED: ${first(e)}`); process.exitCode = 1; });
}
