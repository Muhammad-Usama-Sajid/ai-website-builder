// DESKTOP LAYOUT THROUGH THE EDITOR'S OWN SAVE CALL, WITH A CLOSED MEASURE-AND-CORRECT LOOP (25 Nov 2026).
// The desktop half of the page-data method (old roadmap step 2: archive/phase4-2026-12-03/old-knowledge/PAGE-DATA-ROADMAP.md). The result is Squarespace's
// NATIVE desktop layout (what dragging a block plus Save writes): the client can still move every block. Not CSS.
//
// The page document (GET/PUT /api/pages/by-collection-id/<id>, X-CSRF-Token = the "crumb" cookie) holds every
// block's layout.desktop = { start: {x, y}, end: {x, y}, verticalAlignment, zIndex, ... } in CELLS: grid lines
// c1-c2 / r1-r2 are start {x: c1 - 1, y: r1 - 1}, end {x: c2 - 2, y: r2 - 2}; and each section's desktop rows in
// fluidEngineContext.gridSettings.breakpointSettings.desktop.rows. (Same address and format as phone-layout-data.js.)
//
// What it changes, and NOTHING else: the desktop start/end of every plan block (design.json, from exact-place.js),
// the desktop vertical alignment the plan gives that block (top / center / bottom: part of its measured place), and
// each section's desktop rows. Every write: GET (inside the save queue) -> backup file -> change -> PUT -> GET ->
// compare the CONTENT with sorted keys (the server re-orders keys) -> on ANY other difference the backup is put back.
// A document that was not just read is never sent.
//
// --fit: the closed loop at 1440 wide (at most 5 rounds):
//   1. write the plan's places;
//   2. measure the REAL page (read-only: robots.txt + a same-origin frame, the way a private site can be viewed):
//      block id -> top, height, left, width, measured as finish-section.js measures (a text is its words);
//   3. correct on the grid: a text taller than its rows gets the rows it needs; blocks under it (same columns, the
//      same row as a moved block of their kind, a card that lies on a moved photo) move down just enough to keep the
//      design's gap; a card that holds a grown text grows with it; an overlap or order the design does not have is
//      separated; a block that is whole rows away from the design (and free to move) is put back; section rows grow;
//   4. write again; stop when no OVERLAP/ORDER fault is left and every block is within 8px of the design.
//   A fit that still has faults after its last round says FALL BACK (the editor method) for those blocks.
//
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/desktop-layout-data.js <copy name> [--only N] [--dry] [--fit] [--rounds 5] [--tolerance 8] [--real-page]
// <copy name>: data/copies/<name> (source.json: client + page; state.json: urlId). Without --real-page only a page
// whose address says it is a test or a copy is written (every new kind of change is tested on a copy first).
import { pacedEval } from './site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, PRACTICE } from './practice.js';
import { withSaveLock } from './runtime.js';
import { assertPageSave } from './code-rules.mjs';
import { overlapFaults, orderFaults } from './visual-faults.js';

const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const NL = String.fromCharCode(10);
const first = (e) => String(e?.message ?? e).split(NL)[0];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KIND = { text: 'html', button: 'button', image: 'imageFluid', shape: 'shape', line: 'horizontalrule', code: 'code', form: 'form' };
const norm = (s) => String(s ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z#0-9]+;/gi, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').replace(/ ([.,;:!?])/g, '$1').trim().toLowerCase();
const flat = (s) => norm(s).replace(/[^a-z0-9]+/g, '');
// The plan's own extent: its rows or its lowest planned block, whichever is more (26 Nov: a place EQUAL to the plan was
// refused because the plan's row count was too small for its own blocks).
const planRows = (sec) => Math.max(sec.rows ?? 0, ...sec.blocks.filter((b) => Array.isArray(b.row)).map((b) => b.row[1] - 1));
const P = (p) => `c${p.col.join('-')} r${p.row.join('-')}`;
const samePlace = (p, q) => p && q && String(p.col) === String(q.col) && String(p.row) === String(q.row);
const sectionInScope = (only, section) => only == null || (only instanceof Set ? only.has(section) : section === only);
const colsMeet = (a, b) => a.col[0] < b.col[1] && b.col[0] < a.col[1];
const rowsMeet = (a, b) => a.row[0] < b.row[1] && b.row[0] < a.row[1];

/** A document block: id, kind, desktop grid lines, words. (As phone-layout-data.js reads them.) */
function docBlock(c) {
  const v = c?.content?.value ?? {}; const vv = v.value ?? {};
  const lines = (l) => (l?.start && l?.end ? { col: [l.start.x + 1, l.end.x + 2], row: [l.start.y + 1, l.end.y + 2] } : null);
  const def = String(v.definitionName ?? '').split('.').pop(); // "website.components.<kind>"
  const type = /^(html|button|shape|imageFluid|horizontalrule|code|form)$/.test(def) ? def : 'html' in vv ? 'html' : 'buttonText' in vv ? 'button' : 'formId' in vv ? 'form' : 'shape' in vv ? 'shape' : ('image' in vv || 'imageId' in vv || 'designLayout' in vv) ? 'imageFluid' : 'accordionItems' in vv || 'accordion' in vv ? 'accordion' : ('wysiwyg' in vv || 'code' in vv) ? 'code' : Object.keys(vv).every((k) => /^(animations|breakpointOverrides|transforms|containerStyles)$/.test(k)) ? 'horizontalrule' : 'other';
  return { id: v.id, type, imageId: vv.imageId ?? null, desktop: lines(c.layout?.desktop), words: type === 'html' ? String(vv.html ?? '') : type === 'button' ? String(vv.buttonText ?? '') : '' };
}

/** Runs in the page: GET or PUT the page document with the editor's own call. */
async function pageDoc({ id, body }) {
  const crumb = (document.cookie.match(/(?:^|; )crumb=([^;]+)/) || [])[1] || '';
  const t0 = performance.now();
  const r = await fetch(`/api/pages/by-collection-id/${id}`, body == null ? { credentials: 'include', cache: 'no-store' } : { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': decodeURIComponent(crumb) }, body });
  return { status: r.status, text: await r.text(), ms: Math.round(performance.now() - t0), crumb: !!crumb };
}

/**
 * Runs in the page frame: every grid section (not header/footer) with its real grid (row tracks, gaps, columns) and
 * every block's box relative to its section, measured as finish-section.js does: a text is its words (first part's
 * top to last part's bottom), a button its button, a shape its drawn box, a picture shown whole where it is drawn.
 */
function measurePage() {
  const px = (v) => String(v).split(' ').map(parseFloat).filter(Number.isFinite);
  return { cw: document.documentElement.clientWidth, sections: [...document.querySelectorAll('section[data-section-id]')].filter((s) => !s.closest('header, footer')).map((s) => {
    const st = s.getBoundingClientRect();
    const g = s.querySelector('.fluid-engine'); const gs = g ? getComputedStyle(g) : null; const gr = g?.getBoundingClientRect();
    return { id: s.getAttribute('data-section-id'), height: Math.round(st.height), width: Math.round(st.width), grid: g ? { top: gr.top - st.top, left: gr.left - st.left, rows: px(gs.gridTemplateRows), cols: px(gs.gridTemplateColumns), rowGap: parseFloat(gs.rowGap) || 0, colGap: parseFloat(gs.columnGap) || 0 } : null, blocks: [...s.querySelectorAll('.fe-block')].map((fe, order) => {
      const id = ([...fe.classList].find((c) => /^fe-block-./.test(c)) || '').replace('fe-block-', '');
      const html = fe.querySelector('.sqs-html-content'); const btn = fe.querySelector('.sqs-block-button-element'); const hr = fe.querySelector('hr, .sqs-block-horizontalrule hr');
      let r;
      if (html && html.children.length) { const a = html.firstElementChild.getBoundingClientRect(); const z = html.lastElementChild.getBoundingClientRect(); const xs = [...html.children].map((c) => c.getBoundingClientRect()); r = { left: Math.min(...xs.map((q) => q.left)), top: a.top, right: Math.max(...xs.map((q) => q.right)), bottom: z.bottom }; }
      // A text is where its WORDS are, left to right (as finish-section reads it): its paragraphs' boxes are as wide as a
      // width correction makes them, so two texts side by side "overlapped" by 42px although their words were 30px apart
      // (25 Nov: a hero heading and its lead paragraph were handed to the editor every round, about 4 minutes each).
      if (html && html.children.length) { const rg = document.createRange(); const ink = []; const w = document.createTreeWalker(html, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.textContent.trim()) continue; rg.selectNodeContents(n); for (const q of rg.getClientRects()) if (q.width > 0.5 && q.height > 1) ink.push(q); } if (ink.length) r = { ...r, left: Math.min(...ink.map((q) => q.left)), right: Math.max(...ink.map((q) => q.right)) }; }
      else { const sb = btn || hr ? null : fe.querySelector('.sqs-shape-block-container'); const q = sb?.getBoundingClientRect(); r = q && q.width > 2 && q.height > 2 ? q : (btn ?? hr ?? fe).getBoundingClientRect(); }
      const type = html ? 'text' : btn ? 'button' : hr ? 'line' : fe.querySelector('.sqs-block-shape, [data-definition-name*="shape"]') ? 'shape' : fe.querySelector('img') ? 'image' : 'other';
      const img = fe.querySelector('img');
      if (type === 'image' && img && img.naturalWidth && getComputedStyle(img).objectFit === 'contain') { const q = img.getBoundingClientRect(); const k = Math.min(q.width / img.naturalWidth, q.height / img.naturalHeight); const dw = img.naturalWidth * k; const dh = img.naturalHeight * k; const op = getComputedStyle(img).objectPosition.split(' ').map((v) => parseFloat(v) / 100); const ox = Number.isFinite(op[0]) ? op[0] : 0.5; const oy = Number.isFinite(op[1]) ? op[1] : 0.5; if (q.width > 2 && q.height > 2) r = { left: q.left + (q.width - dw) * ox, top: q.top + (q.height - dh) * oy, right: q.left + (q.width - dw) * ox + dw, bottom: q.top + (q.height - dh) * oy + dh }; }
      const f = fe.getBoundingClientRect(); const cs = getComputedStyle(fe);
      const tr = String(cs.translate || 'none').split(' ').map(parseFloat); return { id, type, ty: tr.length > 1 && Number.isFinite(tr[1]) ? tr[1] : 0, z: [Number(cs.zIndex) || 0, order], src: img ? (img.dataset.src || img.getAttribute('data-image') || img.currentSrc || img.src || '') : '', text: (fe.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60), x: Math.round(r.left - st.left), y: Math.round(r.top - st.top), w: Math.round(r.right - r.left), h: Math.round(r.bottom - r.top), fe: { y: Math.round(f.top - st.top), h: Math.round(f.height) } };
    }) };
  }) };
}

/** The page's plan for this copy: design.json blocks (places) with exact-<page>.json (the design's boxes at 1440). */
function loadPlan(src) {
  const client = path.join(DATA, 'clients', src.client);
  const slug = src.page === 'home' ? '/' : `/${src.page}`;
  const pg = readJson(path.join(client, 'design.json'))?.plan?.pages?.find((p) => p.slug === slug);
  const exact = readJson(path.join(client, 'design', `exact-${src.page}.json`));
  if (!pg || !Array.isArray(exact)) throw new Error(`no plan for ${slug} (design.json) or no design boxes (design/exact-${src.page}.json: run exact-place.js --write)`);
  return pg.sections.map((s, si) => {
    const ex = exact.find((e) => e.section === si + 1);
    const blocks = (s.blocks ?? []).map((b, k) => {
      const atIndex = ex?.blocks?.[k];
      // A design measurement can omit an unmatched block. Recover the unique type and grid place after that gap.
      const atPlace = (ex?.blocks ?? []).filter((e) => e.type === b.type && samePlace(e.place, b));
      const design = atIndex?.type === b.type && (!atIndex.place || samePlace(atIndex.place, b)) ? atIndex : atPlace.length === 1 ? atPlace[0] : null;
      return { k, type: b.type, col: b.col, row: b.row, valign: b.valign ?? design?.place?.valign ?? null, words: norm(design?.text ?? b.html ?? b.text ?? ''), file: b.file ?? design?.file ?? null, layer: design?.layer ?? null, design };
    }).filter((b) => Array.isArray(b.col) && Array.isArray(b.row) && KIND[b.type]);
    return { si, rows: s.rows, height: ex?.height ?? null, blocks };
  });
}

/** Which document block is which plan block, per section. Remembered pairs first (a copy's ids never change). */
function pairSection(sec, live, remembered, log) {
  const n = sec.si + 1; const taken = new Set(); const out = []; let notFound = 0;
  const free = (b) => live.filter((l) => !taken.has(l.x.id) && l.x.type === KIND[b.type] && l.x.desktop);
  const take = (b, l, how) => { taken.add(l.x.id); out.push({ b, c: l.c, id: l.x.id }); if (how) log(`  section ${n}: ${b.type} "${b.words.slice(0, 26)}" paired by ${how} (block ...${String(l.x.id).slice(-6)} at ${P(l.x.desktop)}, plan ${P(b)})`); };
  let rest = []; const unpaired = [];
  for (const b of sec.blocks) {
    const mem = remembered[`${sec.si}:${b.k}`]; const f = free(b);
    const hit = (mem && f.find((l) => l.x.id === mem)) || null;
    if (hit) { take(b, hit); continue; }
    const at = f.filter((l) => l.x.desktop.col[0] === b.col[0] && l.x.desktop.row[0] === b.row[0]);
    if (at.length === 1) { take(b, at[0]); continue; }
    const fk = (v) => decodeURIComponent(String(v ?? '').split(/[\\/]/).pop()).replace(/\+/g, ' ').replace(/^[a-z0-9]{12}-/i, '').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '');
    if (b.type === 'image' && b.file) { const same = f.filter((l) => l.x.file && fk(l.x.file) === fk(b.file)); if (same.length === 1) { take(b, same[0], 'its picture file'); continue; } }
    if (/^(text|button)$/.test(b.type) && b.words) { const same = f.filter((l) => flat(l.x.words) === flat(b.words)); if (same.length === 1) { take(b, same[0], 'its words'); continue; } }
    rest.push(b);
  }
  // Same kind, as many on the page as unpaired in the plan: the two lists in reading order, every pair within 2 rows
  // and 2 columns; else the one nearest within 2 rows and 2 columns. Between equals nothing is guessed.
  const close = (l, b) => Math.abs(l.x.desktop.row[0] - b.row[0]) <= 2 && Math.abs(l.x.desktop.col[0] - b.col[0]) <= 2;
  const gap = (l, b) => Math.abs(l.x.desktop.row[0] - b.row[0]) + Math.abs(l.x.desktop.col[0] - b.col[0]);
  for (const type of [...new Set(rest.map((b) => b.type))]) {
    const mine = rest.filter((b) => b.type === type); const f = free(mine[0]);
    const ro = (p, q) => p.row[0] - q.row[0] || p.col[0] - q.col[0];
    if (mine.length === f.length) {
      const a = [...mine].sort(ro); const c = [...f].sort((p, q) => ro(p.x.desktop, q.x.desktop));
      if (a.every((b, k) => close(c[k], b))) { a.forEach((b, k) => take(b, c[k], 'reading order')); rest = rest.filter((b) => !mine.includes(b)); }
    }
  }
  for (const b of rest) {
    const c = free(b).filter((l) => close(l, b)).sort((p, q) => gap(p, b) - gap(q, b));
    if (c.length === 1 || (c.length > 1 && gap(c[0], b) < gap(c[1], b))) { take(b, c[0], 'nearest place'); continue; }
    notFound++; unpaired.push(b);
    log(`  section ${n}: NOT FOUND in the page document: ${b.type} "${b.words.slice(0, 26)}" (plan ${P(b)}); not placed`);
  }
  // LAST: a plan block still unpaired and ONE page block of its kind still free (one of each, any place): they are
  // the same block (an add the editor left where it added it).
  for (const b of [...unpaired]) { const f = free(b); const mine = unpaired.filter((q) => q.type === b.type); if (f.length === 1 && mine.length === 1) { take(b, f[0], 'the only one of its kind left'); unpaired.splice(unpaired.indexOf(b), 1); notFound--; } }
  // ... and SEVERAL of a kind (25 Nov: five accent rules the editor added at its default spot c2-6 r4-5 stayed "NOT IN THE
  // PLAN" while their five plan lines were "NOT FOUND"): as many free page blocks of the kind as unpaired plan blocks
  // pair in plan order with the page blocks in the order they were added (their id numbers).
  for (const type of [...new Set(unpaired.map((b) => b.type))]) {
    const mine = unpaired.filter((q) => q.type === type); const f = free(mine[0]);
    if (mine.length < 2 || f.length !== mine.length) continue;
    const num = (l) => Number(String(l.x.id).match(/(\d+)$/)?.[1] ?? 0);
    const c = [...f].sort((p, q) => num(p) - num(q));
    mine.forEach((b, k) => { take(b, c[k], 'added blocks of its kind, in order'); unpaired.splice(unpaired.indexOf(b), 1); notFound--; });
  }
  const extra = live.filter((l) => !taken.has(l.x.id));
  return { pairs: out, notFound, extra };
}

/**
 * One write of desktop places. targets: block id -> { col, row }; rows: section index -> desktop rows.
 * GET, backup, change, PUT, GET, compare all inside the save queue (no other save can come between the read and the
 * write). Returns { changed, sent }. Throws after putting the backup back when anything else changed.
 */
async function writePlaces(tab, collectionId, { plan, pairsBySec, targets, rows, dry, log, bdir, only }) {
  return withSaveLock(async () => {
    const before = await pacedEval(tab, pageDoc, { id: collectionId });
    if (before.status !== 200) throw new Error(`reading the page document failed (HTTP ${before.status})`);
    if (!before.crumb) throw new Error('no crumb cookie in this tab (not signed in?): nothing is saved');
    const doc = JSON.parse(before.text);
    const sections = doc.regions?.flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents) ?? [];
    if (sections.length !== plan.length) throw new Error(`the page has ${sections.length} grid sections, the plan ${plan.length}; nothing is saved`);
    const backupFile = path.join(bdir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    if (!dry) { fs.writeFileSync(backupFile, before.text); for (const old of fs.readdirSync(bdir).sort().slice(0, -20)) fs.rmSync(path.join(bdir, old), { force: true }); }
    const sent = [];
    for (const sec of plan) {
      if (!sectionInScope(only, sec.si + 1)) continue;
      const ds = sections[sec.si];
      for (const { b, id } of pairsBySec[sec.si] ?? []) {
        const c = ds.fluidEngineContext.gridContents.find((g) => g.content?.value?.id === id);
        if (!c) throw new Error(`block ${id} is no longer in section ${sec.si + 1}; nothing is saved`);
        const d = c.layout.desktop; const t = targets[id];
        // RUNAWAY GUARD (every page): never a place more than 20 rows from the plan's or below the plan's rows + 10.
        if (Array.isArray(b.row) && Array.isArray(t?.row) && (Math.abs(t.row[0] - b.row[0]) > 20 || (sec.rows && t.row[1] - 1 > planRows(sec) + 10))) throw new Error(`RUNAWAY refused: section ${sec.si + 1} ${b.type} "${String(b.words ?? '').slice(0, 22)}" would go to ${P(t)} (plan ${P(b)}, ${sec.rows ?? '?'} rows); nothing is saved`);
        const start = { x: t.col[0] - 1, y: t.row[0] - 1 }; const end = { x: t.col[1] - 2, y: t.row[1] - 2 };
        const va = b.type !== 'button' && /^(top|center|bottom)$/.test(b.valign ?? '') ? b.valign : null;
        const same = d.start?.x === start.x && d.start?.y === start.y && d.end?.x === end.x && d.end?.y === end.y;
        if (same && (!va || d.verticalAlignment === va)) continue;
        const was = d.start && d.end ? `c${d.start.x + 1}-${d.end.x + 2} r${d.start.y + 1}-${d.end.y + 2}` : 'no place';
        d.start = { ...d.start, ...start }; d.end = { ...d.end, ...end };
        const vaWas = d.verticalAlignment; if (va) d.verticalAlignment = va;
        sent.push({ si: sec.si, id, col: t.col, row: t.row, va });
        log(`  section ${sec.si + 1}: ${b.type} "${b.words.slice(0, 26)}": ${was} -> ${P(t)}${va && va !== vaWas ? ` (aligned ${vaWas} -> ${va})` : ''}`);
      }
      // STRAY lines and shapes (on this tool-built page, a rule or shape the plan does not have) leave the page: one left
      // 30 rows below the content kept a section 383px taller than the design, round after round (25 Nov). Texts,
      // pictures and buttons the plan does not have are only reported (they may be content), never removed.
      const paired = new Set((pairsBySec[sec.si] ?? []).map((q) => q.id));
      for (const g of process.env.SQSP_KEEP_STRAYS === '1' ? [] : [...ds.fluidEngineContext.gridContents]) {
        const x = docBlock(g);
        if (paired.has(x.id) || !/^(horizontalrule|shape)$/.test(x.type)) continue;
        // only when every plan block of that kind is paired (else it may be one the pairing missed, never removed)
        if (sec.blocks.filter((q) => KIND[q.type] === x.type).length !== (pairsBySec[sec.si] ?? []).filter((q) => KIND[q.b.type] === x.type).length) continue;
        ds.fluidEngineContext.gridContents.splice(ds.fluidEngineContext.gridContents.indexOf(g), 1);
        sent.push({ si: sec.si, removed: x.id }); log(`  section ${sec.si + 1}: stray ${x.type} ...${String(x.id).slice(-6)} at ${x.desktop ? P(x.desktop) : '?'} removed (not in the plan)`);
      }
      // The section's HEIGHT setting is the tool's own (custom, 0): a "small/medium" preset adds its padding to the rows
      // (25 Nov: Alumni +243px, Join +75px, Contact +187px).
      if (ds.styles && (ds.styles.sectionHeight !== 'section-height--custom' || Number(ds.styles.customSectionHeight) !== 0)) { log(`  section ${sec.si + 1}: height setting ${String(ds.styles.sectionHeight).replace('section-height--', '')} -> custom 0`); ds.styles.sectionHeight = 'section-height--custom'; ds.styles.customSectionHeight = 0; sent.push({ si: sec.si, height: true }); }
      // STACKING (25 Nov: texts and buttons of cards lay BEHIND their card shapes after editor re-adds, and the editor
      // handoff could not fix it): the paired blocks are stacked in the design's paint order (a card under its words, a
      // badge under its logo, the backdrop word lowest), desktop and phone, only when the page's order differs.
      {
        const ps = (pairsBySec[sec.si] ?? []).filter((q) => Array.isArray(q.b.layer));
        const g0 = ds.fluidEngineContext.gridContents; const gOf = (id) => g0.find((g) => g.content?.value?.id === id);
        const ordered = [...ps].sort((p, q) => (p.b.layer[0] - q.b.layer[0]) || (p.b.layer[1] - q.b.layer[1]));
        const zNow = (q) => Number(gOf(q.id)?.layout?.desktop?.zIndex ?? 0);
        if (ordered.some((q, k) => k > 0 && zNow(ordered[k - 1]) >= zNow(q))) {
          const base = Math.max(0, ...g0.filter((g) => !ordered.some((q) => q.id === g.content?.value?.id)).map((g) => Number(g.layout?.desktop?.zIndex ?? 0)));
          ordered.forEach((q, k) => { const g = gOf(q.id); if (!g) return; g.layout.desktop.zIndex = base + 1 + k; if (g.layout.mobile) g.layout.mobile.zIndex = base + 1 + k; });
          sent.push({ si: sec.si, z: ordered.map((q, k) => [q.id, base + 1 + k]) });
          log(`  section ${sec.si + 1}: stacking set from the design (${ordered.length} blocks, lowest first: ${ordered.slice(0, 4).map((q) => q.b.type).join(', ')}...)`);
        }
      }
      const want = rows[sec.si];
      const need = Math.max(...ds.fluidEngineContext.gridContents.map((g) => (g.layout?.desktop?.end?.y ?? 0) + 1));
      const r = Math.max(want ?? 0, need);
      // RUNAWAY GUARD: a section is never written more than 10 rows above its plan (the page may already be run away:
      // then the blocks' places above bring it back and "need" follows them).
      if (sec.rows && r > planRows(sec) + 10 && (want ?? 0) > planRows(sec) + 10) throw new Error(`RUNAWAY refused: section ${sec.si + 1} would get ${r} rows (plan ${sec.rows}); nothing is saved`);
      const dk = ds.fluidEngineContext.gridSettings?.breakpointSettings?.desktop;
      if (dk && r > 0 && dk.rows !== r) { log(`  section ${sec.si + 1}: desktop rows ${dk.rows} -> ${r}${r !== want ? ` (the lowest block ends on row ${need})` : ''}`); dk.rows = r; sent.push({ si: sec.si, rows: r }); }
    }
    if (!sent.length || dry) return { changed: sent.length, sent, saved: false };
    // PHASE 3 (3 Dec 2026): the hidden-styling refusal (code-rules.mjs, the same check as the finish gate) before the PUT
    assertPageSave(before.text, doc, { site: PRACTICE });
    const put = await pacedEval(tab, pageDoc, { id: collectionId, body: JSON.stringify(doc) });
    log(`  saved through the editor's call: HTTP ${put.status} (${put.ms}ms), ${sent.length} change(s)`);
    const restore = async (why) => { const r = await pacedEval(tab, pageDoc, { id: collectionId, body: before.text }).catch((e) => ({ status: first(e) })); throw new Error(`${why}; the page document from before this write was put back (HTTP ${r.status}; backup ${backupFile})`); };
    const now = await pacedEval(tab, pageDoc, { id: collectionId });
    if (put.status !== 200) { if (now.status === 200 && now.text !== before.text) await restore(`the save was refused (HTTP ${put.status}) but the page changed`); throw new Error(`the save was refused (HTTP ${put.status}: ${put.text.slice(0, 160)}); the page is unchanged`); }
    if (now.status !== 200) await restore(`reading the page back failed (HTTP ${now.status})`);
    const after = JSON.parse(now.text);
    // CONTENT, not text: the server writes a saved section back with its keys in its own order.
    const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
    const strip = (d) => { const c = structuredClone(d); for (const rg of c.regions ?? []) for (const s of rg.sections ?? []) { const k = s.fluidEngineContext?.gridSettings?.breakpointSettings?.desktop; if (k) delete k.rows; for (const g of s.fluidEngineContext?.gridContents ?? []) if (g.layout?.desktop) { delete g.layout.desktop.start; delete g.layout.desktop.end; delete g.layout.desktop.verticalAlignment; delete g.layout.desktop.zIndex; if (g.layout.mobile) delete g.layout.mobile.zIndex; } } return JSON.stringify(canon(c)); };
    const wrong = [];
    const b0 = JSON.parse(before.text);
    const removedIds = new Set(sent.filter((q) => q.removed).map((q) => q.removed));
    const strip2 = (d) => { const c = JSON.parse(strip(d)); for (const rg of c.regions ?? []) for (const sx of rg.sections ?? []) { if (sx.styles) { delete sx.styles.sectionHeight; delete sx.styles.customSectionHeight; } if (sx.fluidEngineContext?.gridContents) sx.fluidEngineContext.gridContents = sx.fluidEngineContext.gridContents.filter((g) => !removedIds.has(g.content?.value?.id)); } return JSON.stringify(c); };
    if (strip2(after) !== strip2(b0)) {
      const out = [];
      const diff = (a, b, p) => { if (out.length >= 6) return; if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], p + '.' + k); } else if (a !== b) out.push(p + ': ' + String(JSON.stringify(a)).slice(0, 50) + ' -> ' + String(JSON.stringify(b)).slice(0, 50)); };
      diff(JSON.parse(strip(b0)), JSON.parse(strip(after)), '');
      wrong.push('something other than the desktop places changed: ' + out.join(' | '));
    }
    // ... and every desktop place NOT sent is exactly as before (blocks outside the plan, other sections).
    const placeOf = (d) => { const m = new Map(); for (const rg of d.regions ?? []) for (const s of rg.sections ?? []) for (const g of s.fluidEngineContext?.gridContents ?? []) m.set(g.content?.value?.id, JSON.stringify(canon({ s: g.layout?.desktop?.start, e: g.layout?.desktop?.end, v: g.layout?.desktop?.verticalAlignment }))); return m; };
    const pb = placeOf(b0); const pa = placeOf(after); const sentIds = new Set(sent.map((s) => s.id));
    for (const [id, v] of pb) if (!sentIds.has(id) && !removedIds.has(id) && pa.get(id) !== v) wrong.push(`block ${id} moved although it was not sent`);
    const afterSecs = after.regions?.flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents) ?? [];
    const priorSecs = b0.regions?.flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents) ?? [];
    if (only != null) for (const [index, section] of priorSecs.entries()) {
      if (!sectionInScope(only, index + 1) && JSON.stringify(canon(section)) !== JSON.stringify(canon(afterSecs[index]))) wrong.push(`section ${index + 1} changed outside the selected scope`);
    }
    for (const s of sent) {
      const sec = afterSecs[s.si];
      if (s.removed) { if (sec?.fluidEngineContext?.gridContents?.some((g) => g.content?.value?.id === s.removed)) wrong.push(`stray block ${s.removed} is still there`); continue; }
      if (s.z) { for (const [id, z] of s.z) { const g = sec?.fluidEngineContext?.gridContents?.find((q) => q.content?.value?.id === id); if (Number(g?.layout?.desktop?.zIndex) !== z) wrong.push(`block ${id} stacking is not ${z}`); } continue; }
      if (s.height) { if (sec?.styles?.sectionHeight !== 'section-height--custom') wrong.push(`section ${s.si + 1} height setting not saved`); continue; }
      if (s.rows != null) { if (sec?.fluidEngineContext?.gridSettings?.breakpointSettings?.desktop?.rows !== s.rows) wrong.push(`section ${s.si + 1} desktop rows are not ${s.rows}`); continue; }
      const d = sec?.fluidEngineContext?.gridContents?.find((g) => g.content?.value?.id === s.id)?.layout?.desktop;
      if (!d || d.start.x !== s.col[0] - 1 || d.start.y !== s.row[0] - 1 || d.end.x !== s.col[1] - 2 || d.end.y !== s.row[1] - 2 || (s.va && d.verticalAlignment !== s.va)) wrong.push(`block ${s.id} is not on ${P(s)}`);
    }
    if (wrong.length) await restore(`after the save: ${wrong.slice(0, 4).join('; ')}`);
    log(`  read back: every desktop place as sent, nothing else changed (content compared, key order ignored)`);
    return { changed: sent.length, sent, saved: true };
  });
}

/** The real page at 1440 wide in the view tab's frame (reloaded fresh). */
async function measure(tab, urlId) {
  const stamp = String(Date.now());
  await tab.evaluate(({ u, stamp }) => { const f = document.getElementById('v'); f.src = `/${u}?view=${stamp}`; }, { u: urlId, stamp });
  const fr = await (await tab.waitForSelector('#v')).contentFrame();
  for (let k = 0; k < 90 && !(fr.url().includes(stamp) && (await fr.evaluate(() => document.readyState).catch(() => '')) === 'complete'); k++) await sleep(1000);
  if (!fr.url().includes(stamp)) throw new Error('the page view did not load the fresh page');
  await fr.evaluate(() => document.fonts?.ready).catch(() => {});
  await sleep(3500);
  let m = null;
  for (let k = 0; k < 3; k++) { m = await fr.evaluate(measurePage).catch(() => null); if (m?.sections?.length && m.sections.some((s) => s.blocks.length)) break; await sleep(3000); }
  if (!m?.sections?.length) throw new Error('the page view showed no sections (not loaded?)');
  return m;
}

/** Faults of the measured page against the design, per section (finish-section's logic and words). */
/**
 * OVERLAP REPAIR THROUGH THE PAGE DATA (26 Nov, owner: the fastest method for everything): two blocks that overlap on the
 * page while the design keeps them apart, and whose grid places overlap too, get places that do not: side by side in the
 * design -> the left one ends where the right one starts (or the right one moves right); one above the other -> the lower
 * one moves below the upper one with the plan's gap in rows. The same pair is tried at most twice (attempts); what is still
 * there afterwards goes to the editor (FALL BACK), one section only.
 */
function repairOverlaps(plan, pairsBySec, m, targets, attempts, only) {
  const moves = [];
  const meet = (a, b, pad = 4) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > pad && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > pad;
  const gridMeet = (s, t) => s.col[0] < t.col[1] && t.col[0] < s.col[1] && s.row[0] < t.row[1] && t.row[0] < s.row[1];
  for (const sec of plan) {
    if (!sectionInScope(only, sec.si + 1)) continue;
    const ms = m.sections[sec.si]; if (!ms) continue;
    const byId = new Map(ms.blocks.map((x) => [x.id, x]));
    const L = (pairsBySec[sec.si] ?? []).filter(({ b, id }) => b.design && byId.get(id) && /^(text|button|image)$/.test(b.type) && targets[id]);
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const A = L[i]; const B = L[j]; const xa = byId.get(A.id); const xb = byId.get(B.id);
      if (!meet(xa, xb) || meet(A.b.design, B.b.design, 0)) continue; // apart in the design, together on the page
      const ta = targets[A.id]; const tb = targets[B.id];
      if (!gridMeet(ta, tb)) continue; // the grid places are apart: not a matter of places
      const key = `${sec.si}:${[A.id, B.id].sort().join('|')}`; attempts[key] = (attempts[key] ?? 0) + 1;
      if (attempts[key] > 2) continue; // tried twice: the editor gets this section
      const da = A.b.design; const db = B.b.design;
      const side = Math.min(da.y + da.h, db.y + db.h) - Math.max(da.y, db.y) > 0; // their design boxes share rows
      if (side) {
        const [l, r] = da.x <= db.x ? [A, B] : [B, A]; const tl = targets[l.id]; const tr = targets[r.id];
        if (tr.col[0] - tl.col[0] >= 1 && tr.col[0] > tl.col[0]) { const was = `c${tl.col.join('-')}`; tl.col = [tl.col[0], Math.max(tl.col[0] + 1, tr.col[0])]; moves.push(`section ${sec.si + 1}: ${l.b.type} "${l.b.words.slice(0, 20)}" ${was} -> c${tl.col.join('-')}: ends where ${r.b.type} "${r.b.words.slice(0, 20)}" starts (side by side in the design)`); }
        else { const w = tr.col[1] - tr.col[0]; const was = `c${tr.col.join('-')}`; tr.col = [tl.col[1], Math.min(27, tl.col[1] + w)]; moves.push(`section ${sec.si + 1}: ${r.b.type} "${r.b.words.slice(0, 20)}" ${was} -> c${tr.col.join('-')}: right of ${l.b.type} "${l.b.words.slice(0, 20)}" (side by side in the design)`); }
      } else {
        const [u, lo] = da.y <= db.y ? [A, B] : [B, A]; const tu = targets[u.id]; const tlo = targets[lo.id];
        const gap = Math.max(0, lo.b.row[0] - u.b.row[1]); const h = tlo.row[1] - tlo.row[0]; const was = `r${tlo.row.join('-')}`;
        tlo.row = [tu.row[1] + gap, tu.row[1] + gap + h];
        moves.push(`section ${sec.si + 1}: ${lo.b.type} "${lo.b.words.slice(0, 20)}" ${was} -> r${tlo.row.join('-')}: below ${u.b.type} "${u.b.words.slice(0, 20)}" with the plan's gap of ${gap} row(s) (one above the other in the design)`);
      }
    }
  }
  return moves;
}

function faultsOf(plan, pairsBySec, m, tol, only) {
  const out = []; let off = 0; let total = 0; const offs = {};
  for (const sec of plan) {
    if (!sectionInScope(only, sec.si + 1)) continue;
    const ms = m.sections[sec.si]; if (!ms) { out.push({ si: sec.si, line: 'MISSING section' }); continue; }
    const byId = new Map(ms.blocks.map((x) => [x.id, x]));
    const seen = [];
    for (const { b, id } of pairsBySec[sec.si] ?? []) {
      const x = byId.get(id); const p = b.design;
      if (!x) { out.push({ si: sec.si, line: `MISSING ${b.type} "${b.words.slice(0, 24)}"` }); continue; }
      if (!p) continue;
      total++;
      const dx = p.right ? (x.x + x.w) - (p.x + p.w) : x.x - p.x;
      const dy = b.type === 'button' ? (x.y + x.h / 2) - (p.y + p.h / 2) : x.y - p.y;
      offs[id] = { dx, dy, off: Math.max(Math.abs(dx), Math.abs(dy)) };
      if (offs[id].off > tol) { off++; out.push({ si: sec.si, id, line: `OFF ${b.type} "${b.words.slice(0, 24)}" x ${Math.round(dx)} y ${Math.round(dy)} (height ${x.h}, design ${Math.round(p.h)})` }); }
      const name = `${b.type} "${b.words.slice(0, 24)}"`;
      if (/^(text|button|image|shape)$/.test(b.type)) seen.push({ id, name, type: b.type, ghost: b.type === 'text' && (p.fonts ?? []).some((f) => f.stroke), z: x.z, solid: b.type === 'image' || b.type === 'shape', built: { x: x.x, y: x.y, w: x.w, h: x.h }, design: { x: p.x, y: p.y, w: p.w, h: p.h } });
    }
    for (const line of overlapFaults(seen)) out.push({ si: sec.si, line });
    for (const line of orderFaults(seen)) out.push({ si: sec.si, line });
  }
  return { list: out, off, total, offs, hard: out.filter((f) => /^(OVERLAP|ORDER|MISSING)/.test(f.line) && !/ BEHIND /.test(f.line)).length };
}

/**
 * The corrections of one round, on the grid, for one section. Returns { moves: [why], targets (changed in place),
 * rows }. Shifts only go DOWN except the last step (a block whole rows from the design, free to move back).
 */
function correctSection(sec, pairs, ms, targets, offs, tol, log) {
  const n = sec.si + 1; const moves = [];
  const g = ms.grid; if (!g || !g.rows.length) return { moves };
  const sorted = [...g.rows].sort((a, b) => a - b); const nominal = sorted[Math.floor(sorted.length / 2)];
  const rp = nominal + g.rowGap;
  const inner = g.cols.slice(1, -1); const cp = (inner.length ? [...inner].sort((a, b) => a - b)[Math.floor(inner.length / 2)] : 50) + g.colGap;
  // How much taller than nominal the rows above line r are (a text that does not fit makes its rows taller and
  // pushes everything under it): a block's top WITHOUT that is its measured top minus this.
  const lift = (r) => { let s = 0; for (let k = 0; k < r - 1 && k < g.rows.length; k++) s += Math.max(0, g.rows[k] - nominal); return s; };
  const byId = new Map(ms.blocks.map((x) => [x.id, x]));
  const L = pairs.map(({ b, id }) => ({ b, id, x: byId.get(id), d: b.design, t: targets[id], s: 0, g: 0, why: [] })).filter((q) => q.x && q.d);
  // 1. a text taller than its rows gets the rows it needs (a few px of the text's own spacing are allowed)
  for (const q of L) {
    if (q.b.type !== 'text') continue;
    const span = q.t.row[1] - q.t.row[0]; const has = span * rp - g.rowGap;
    if (q.x.h <= has + 3) continue;
    const need = Math.ceil((q.x.h + g.rowGap) / rp - 0.08);
    if (need > span) { q.g = need - span; q.why.push(`its words are ${q.x.h}px, its ${span} row(s) hold ${Math.round(has)}px`); }
  }
  const top0 = (q) => q.x.y - lift(q.t.row[0]); // the measured top without taller rows above
  const topOf = (q) => top0(q) + q.s * rp;
  // a text is its words; any other block fills its cells (never more than its nominal rows: taller rows stretch it)
  const bottomOf = (q) => (q.b.type === 'text' ? topOf(q) + q.x.h : topOf(q) + Math.min(q.x.h, (q.t.row[1] - q.t.row[0]) * rp - g.rowGap) + q.g * rp);
  const changed = (q) => q.s > 0 || q.g > 0;
  // "The same columns" are the DESIGN's columns (its boxes side by side or not), never the grid lines: plan places of
  // neighbours can share a grid column (a number beside its text), and a cascade through that shared column pushed a
  // whole column of steps 6 rows down (25 Nov test).
  const colsD = (p, q) => Math.min(p.d.x + p.d.w, q.d.x + q.d.w) - Math.max(p.d.x, q.d.x) > 4;
  // The design has p wholly above q. One-way only (25 Nov: a 2px accent bar lying on a card's 1px top line was "above"
  // the line AND the line "above" the bar within the 4px slack; each pushed the other down and section 3 of a page ran
  // to 495 rows / 19395px).
  const above = (p, q) => p.d.y + p.d.h <= q.d.y + 4 && p.d.y + p.d.h / 2 < q.d.y + q.d.h / 2;
  // Boxes that touch or overlap in the DESIGN (a bar on a line, a badge on a photo) are meant to: never pushed apart.
  const touchD = (p, q) => Math.min(p.d.x + p.d.w, q.d.x + q.d.w) - Math.max(p.d.x, q.d.x) > 0 && Math.min(p.d.y + p.d.h, q.d.y + q.d.h) - Math.max(p.d.y, q.d.y) >= 0;
  const meetD = (p, q) => Math.min(p.d.x + p.d.w, q.d.x + q.d.w) - Math.max(p.d.x, q.d.x) > 8 && Math.min(p.d.y + p.d.h, q.d.y + q.d.h) - Math.max(p.d.y, q.d.y) > 8;
  const meetB = (p, q) => Math.min(p.x.x + p.x.w, q.x.x + q.x.w) - Math.max(p.x.x, q.x.x) > 8 && Math.min(p.x.y + p.x.h, q.x.y + q.x.h) - Math.max(p.x.y, q.x.y) > 8;
  // 2-4. iterate to a fixed point: under a changed block keep the design's gap; a design overlap moves with its base;
  // a block of the same kind on the same plan row moves with it; a card holding a grown text grows; an overlap or
  // order the design does not have is separated.
  for (let it = 0; it < 60; it++) {
    let again = false;
    const bump = (q, s, why) => { if (s > q.s) { q.s = s; q.why.push(why); again = true; } };
    for (const q of L) for (const p of L) {
      if (p === q) continue;
      const cm = colsD(p, q);
      // Under a block that grew or moved: the design's gap in ROWS (the plan's), on the grid. (A gap in pixels pushed
      // every block whose own top sat higher than the design's, e.g. a taller bottom-aligned number, and the whole
      // column ran 6 rows down: 25 Nov test.)
      if (cm && above(p, q) && changed(p)) {
        const gapR = Math.max(0, q.b.row[0] - p.b.row[1]);
        const want = p.t.row[1] + p.s + p.g + gapR;
        if (want > q.t.row[0] + q.s) bump(q, want - q.t.row[0], `under ${p.b.type} "${p.b.words.slice(0, 18)}" (keeps the design's gap of ${gapR} row(s))`);
      } else if (cm && above(p, q) && !touchD(p, q) && ((meetB(p, q) && !meetD(p, q)) || p.x.y + 4 > q.x.y + q.x.h)) {
        // an overlap or order the design does not have: apart by the design's gap in pixels
        const gapD = q.d.y - (p.d.y + p.d.h);
        const want = bottomOf(p) + Math.max(0, gapD) - tol;
        if (want > topOf(q)) bump(q, q.s + Math.ceil((want - topOf(q)) / rp - 0.02), `apart from ${p.b.type} "${p.b.words.slice(0, 18)}" (they overlap or are out of order; the design's gap is ${Math.round(gapD)}px)`);
      }
      if (p.s > 0 && meetD(p, q) && q.b.row[0] >= p.b.row[0]) bump(q, p.s, `lies on ${p.b.type} "${p.b.words.slice(0, 18)}" in the design`);
      if (p.s > 0 && q.b.type === p.b.type && q.b.row[0] === p.b.row[0] && !cm) bump(q, p.s, `same row as ${p.b.type} "${p.b.words.slice(0, 18)}"`);
      // a shape that holds a grown or moved text in the design grows to keep the design's padding under it
      if (q.b.type === 'shape' && p.b.type === 'text' && changed(p) && p.d.x >= q.d.x - 4 && p.d.x + p.d.w <= q.d.x + q.d.w + 4 && p.d.y >= q.d.y - 4 && p.d.y + p.d.h <= q.d.y + q.d.h + 4) {
        const pad = (q.d.y + q.d.h) - (p.d.y + p.d.h);
        const want = bottomOf(p) + pad - tol;
        if (want > bottomOf(q)) { const gnew = q.g + Math.ceil((want - bottomOf(q)) / rp - 0.02); if (gnew > q.g) { q.g = gnew; q.why.push(`holds "${p.b.words.slice(0, 18)}"`); again = true; } }
      }
    }
    if (!again) break;
  }
  // RUNAWAY GUARD (25 Nov: a push cycle moved a section's blocks 117 rows down per round): a block moved or grown by more
  // than 20 rows is never a fit; the whole section's moves are dropped and reported (the cause must be fixed).
  const runaway = L.filter((q) => q.s > 20 || q.g > 20);
  if (runaway.length) {
    moves.push(`section ${n}: RUNAWAY refused: ${runaway.length} block(s) would move or grow more than 20 rows (${runaway.slice(0, 3).map((q) => `${q.b.type} "${q.b.words.slice(0, 18)}" +${q.s}/+${q.g}: ${q.why.slice(0, 2).join('; ')}`).join(' | ')}); no move in this section`);
    return { moves, runaway: true };
  }
  // 5. Only when nothing above moved: a block whole rows (or columns) away from the design goes back, when every
  // block the design has above it in its columns still keeps its gap and no new overlap comes in the grid.
  const quiet = !L.some(changed) && !g.rows.some((r) => r > nominal + 2);
  if (quiet) for (const q of L) {
    const o = offs[q.id]; if (!o || o.off <= tol) continue;
    // Only a block of the design's own height (else the offset comes from its words, not its place: finish-section's
    // "same shape"), and only when the move lands it WITHIN the tolerance (else it flips to the other side of the
    // design every round: 25 Nov test, a heading 20px low went 19px high).
    if (q.b.type === 'text' && Math.abs(q.x.h - q.d.h) > Math.max(6, q.d.h * 0.12)) continue;
    // The GRID place is judged without the block's CSS translate and against the design minus the plan's own nudge
    // (exact-place plans a few pixels as a nudge, finish-section draws it as a translate): a planned offset is never
    // "undone" by moving the block a row (25 Nov: blocks planned +24..+49px were moved a row every round and their
    // sections grew by a row).
    const dyg = o.dy - (q.x.ty ?? 0) + (q.d.nudge ?? 0);
    const dr = Math.abs(dyg) > rp / 2 ? -Math.round(dyg / rp) : 0;
    const dc = Math.abs(o.dx) > cp / 2 ? -Math.round(o.dx / cp) : 0;
    if (!dr && !dc) continue;
    if (Math.abs(dyg + dr * rp) > tol || Math.abs(o.dx + dc * cp) > tol) continue;
    const t = { col: [q.t.col[0] + dc, q.t.col[1] + dc], row: [q.t.row[0] + dr, q.t.row[1] + dr] };
    if (t.col[0] < 1 || t.col[1] > 27 || t.row[0] < 1) continue;
    const clash = L.some((p) => p !== q && colsMeet(p.t, t) && rowsMeet(p.t, t) && !(colsMeet(p.b, q.b) && rowsMeet(p.b, q.b)));
    const gapOk = L.every((p) => p === q || !colsD(p, q) || !above(p, q) || p.x.y + p.x.h + Math.max(0, q.d.y - (p.d.y + p.d.h)) - tol <= q.x.y + dr * rp);
    if (clash || !gapOk) continue;
    q.t2 = t; q.why.push(`${Math.round(o.dy)}px / ${Math.round(o.dx)}px from the design: back by ${dr} row(s), ${dc} column(s)`);
  }
  for (const q of L) {
    const t = q.t2 ?? { col: [...q.t.col], row: [q.t.row[0] + q.s, q.t.row[1] + q.s + q.g] };
    if (samePlace(t, q.t)) continue;
    moves.push(`section ${n}: ${q.b.type} "${q.b.words.slice(0, 22)}" ${P(q.t)} -> ${P(t)}: ${q.why.join('; ')}`);
    targets[q.id] = t;
  }
  return { moves };
}

/**
 * Writes the plan's desktop places of a design page into the page's native desktop layout; with fit, closes the loop
 * against the real page at 1440 wide. Returns { blocks, changed, notFound, extra, rounds, faults, ms, fallback }.
 */
export async function desktopByData(name, { only = null, dry = false, fit = false, rounds = 5, tol = 8, real = false, log = console.log } = {}) {
  const T0 = Date.now();
  if (!process.env.SQSP_SHARED_CDP) throw new Error('SQSP_SHARED_CDP is not set: this tool works only in a tab of the shared browser (it never starts a browser of its own)');
  const dir = path.join(DATA, 'copies', name);
  const src = readJson(path.join(dir, 'source.json')); const state = readJson(path.join(dir, 'state.json'));
  if (!src?.design || !src.client || !src.page || !state?.urlId) throw new Error('desktop-layout-data works on design pages that are built (source.json with design/client/page, state.json with the page address)');
  if (!real && !/(test|copy)/i.test(state.urlId)) throw new Error(`refused: /${state.urlId} is not a test copy (pass --real-page only after the method is proven on a copy)`);
  const plan = loadPlan(src);
  const pairFile = path.join(dir, 'desktop-pairs.json'); const fitFile = path.join(dir, 'desktop-fit.json');
  const remembered = readJson(pairFile, {}); const fitted = readJson(fitFile, { places: {}, rows: {} });
  const bdir = path.join(dir, 'desktop-data-backups'); fs.mkdirSync(bdir, { recursive: true });
  log(`DESKTOP LAYOUT (native, through the editor's save call): ${name} -> /${state.urlId}${dry ? ' (dry run: nothing is saved)' : ''}${fit ? ` (fit loop at 1440, at most ${rounds} rounds, ${tol}px)` : ''}${only ? ` (sections ${only instanceof Set ? [...only].join(',') : only})` : ''}`);
  const stats = { blocks: 0, changed: 0, notFound: 0, extra: 0, rounds: 0, faults: null, fallback: [], ms: 0 };
  const { hidden, ctx } = await practiceBrowser();
  try {
    const tab = await ctx.newPage();
    await tab.setViewportSize({ width: 1480, height: 1000 });
    const t1 = Date.now();
    // The site's robots.txt (same origin, no page scripts): the document calls run here, and the page is viewed in a
    // frame 1440 wide (with its scrollbar, as the editor's preview and the design measurements are).
    let collectionId = null;
    for (let k = 1; k <= 3 && !collectionId; k++) {
      await tab.goto(`${PRACTICE}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 120000 });
      collectionId = await tab.evaluate(async (u) => { const r = await fetch(`/${u}?format=json`, { credentials: 'include', cache: 'no-store' }); const t = await r.text(); try { return JSON.parse(t).collection?.id ?? null; } catch { return null; } }, state.urlId).catch(() => null);
      if (!collectionId) await sleep(5000);
    }
    if (!collectionId) throw new Error(`the page /${state.urlId} gave no collection id (tried 3 times)`);
    await tab.evaluate(() => { document.body.innerHTML = ''; document.body.style.margin = '0'; const f = document.createElement('iframe'); f.id = 'v'; f.style.cssText = 'width:1440px;height:1000px;border:0;display:block'; document.body.appendChild(f); });
    const first0 = await pacedEval(tab, pageDoc, { id: collectionId });
    if (first0.status !== 200) throw new Error(`reading the page document failed (HTTP ${first0.status})`);
    const doc0 = JSON.parse(first0.text);
    const secs0 = doc0.regions?.flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents) ?? [];
    log(`  page document read (${first0.ms}ms, ${Math.round(first0.text.length / 1024)} KB, ${secs0.length} grid sections; tab ready in ${Math.round((Date.now() - t1) / 1000)}s)`);
    if (secs0.length !== plan.length) throw new Error(`the page has ${secs0.length} grid sections, the plan ${plan.length}: sections cannot be told apart by their order; nothing is saved`);
    // ---- pairs and first targets: the plan's place, or this page's fitted place while the plan place is the same
    // every picture's library file name (pictures are paired by their file, as update-design and finish-section do)
    const files = {};
    for (const s0 of secs0) for (const c of s0.fluidEngineContext.gridContents) { const iid = c?.content?.value?.value?.imageId; if (iid && !(iid in files)) files[iid] = await tab.evaluate(async (u) => { try { const r = await fetch(u, { credentials: 'include' }); return r.ok ? (await r.json()).filename ?? null : null; } catch { return null; } }, `/api/content-items/${iid}`); }
    const pairsBySec = {}; const targets = {}; const rows = {}; const pairMem = { ...remembered };
    for (const sec of plan) {
      if (!sectionInScope(only, sec.si + 1)) continue;
      const live = secs0[sec.si].fluidEngineContext.gridContents.map((c) => { const x = docBlock(c); return { c, x: { ...x, file: x.imageId ? files[x.imageId] ?? null : null } }; });
      const { pairs, notFound, extra } = pairSection(sec, live, remembered, log);
      pairsBySec[sec.si] = pairs; stats.blocks += pairs.length; stats.notFound += notFound; stats.extra += extra.length;
      for (const { b, id } of pairs) { pairMem[`${sec.si}:${b.k}`] = id; const f = fitted.places[id]; targets[id] = f && samePlace(f.plan, b) && Math.abs(f.fit.row[0] - b.row[0]) <= 20 ? { col: [...f.fit.col], row: [...f.fit.row] } : { col: [...b.col], row: [...b.row] }; }
      for (const e of extra) log(`  section ${sec.si + 1}: NOT IN THE PLAN: ${e.x.type} ...${String(e.x.id).slice(-6)} at ${e.x.desktop ? P(e.x.desktop) : '?'}${e.x.words ? ` "${norm(e.x.words).slice(0, 24)}"` : ''}: left where it is (a stray block? checklist point 20)`);
      const fr = fitted.rows[sec.si]; rows[sec.si] = fr && fr.plan === sec.rows && fr.fit <= sec.rows + 10 ? fr.fit : sec.rows; // a remembered fit far past the plan (a runaway) is never reused
    }
    const rowsFor = (si) => { const sec = plan[si]; const pad = Math.max(0, sec.rows - Math.max(...sec.blocks.map((b) => b.row[1] - 1))); const lowest = Math.max(0, ...(pairsBySec[si] ?? []).map(({ id }) => targets[id].row[1] - 1)); return Math.max(sec.rows, lowest + pad); };
    for (const si of Object.keys(pairsBySec)) rows[si] = Math.max(rows[si], rowsFor(Number(si)));
    const persist = () => {
      fs.writeFileSync(pairFile, JSON.stringify(pairMem, null, 1));
      const keep = { places: { ...readJson(fitFile, { places: {} }).places }, rows: { ...readJson(fitFile, { rows: {} }).rows } };
      for (const sec of plan) for (const { b, id } of pairsBySec[sec.si] ?? []) { if (samePlace(targets[id], b)) delete keep.places[id]; else keep.places[id] = { plan: { col: [...b.col], row: [...b.row] }, fit: { col: [...targets[id].col], row: [...targets[id].row] } }; }
      for (const si of Object.keys(pairsBySec)) { if (rows[si] === plan[si].rows) delete keep.rows[si]; else keep.rows[si] = { plan: plan[si].rows, fit: rows[si] }; }
      fs.writeFileSync(fitFile, JSON.stringify(keep, null, 1));
    };
    // ---- write (and fit)
    const w = await writePlaces(tab, collectionId, { plan, pairsBySec, targets, rows, dry, log, bdir, only });
    stats.changed += w.changed;
    if (dry) { log(`DRY RUN: ${w.changed} change(s) not saved (${stats.blocks} blocks paired, ${stats.notFound} not found, ${stats.extra} not in the plan); ${Math.round((Date.now() - T0) / 1000)}s`); stats.ms = Date.now() - T0; return stats; }
    if (w.saved) persist();
    log(`  write 1: ${w.changed} change(s)${w.saved ? ' saved and read back' : ' (already on the plan)'}; ${Math.round((Date.now() - T0) / 1000)}s`);
    if (fit) {
      let last = null; const overlapTries = {};
      for (let round = 1; round <= rounds; round++) {
        stats.rounds = round;
        const m = await measure(tab, state.urlId);
        if (m.sections.length !== plan.length) throw new Error(`the page view shows ${m.sections.length} sections, the plan ${plan.length}`);
        if (round === 1) log(`  page view: ${m.cw}px wide inside a 1440 window`);
        last = faultsOf(plan, pairsBySec, m, tol, only);
        log(`  ROUND ${round}: ${last.total - last.off} of ${last.total} blocks within ${tol}px; ${last.hard} OVERLAP/ORDER/MISSING fault(s); ${Math.round((Date.now() - T0) / 1000)}s`);
        for (const f of last.list) log(`    section ${f.si + 1}: ${f.line}`);
        if (!last.hard && !last.off) break;
        const moves = [];
        for (const sec of plan) { if (!sectionInScope(only, sec.si + 1)) continue; moves.push(...correctSection(sec, pairsBySec[sec.si] ?? [], m.sections[sec.si], targets, last.offs, tol, log).moves); }
        // overlaps the rows/columns fit cannot see: places from the plan's design relation (page data, before any editor)
        if (last.hard) moves.push(...repairOverlaps(plan, pairsBySec, m, targets, overlapTries, only));
        for (const si of Object.keys(pairsBySec)) rows[si] = Math.max(plan[si].rows, rowsFor(Number(si)));
        for (const mv of moves) log(`    move: ${mv}`);
        if (!moves.length) { log(`  ROUND ${round}: no grid correction can help what is left (it is not a matter of rows or columns)`); break; }
        if (round === rounds) { log(`  ROUND ${round} was the last: the corrections above are NOT written`); break; }
        const w2 = await writePlaces(tab, collectionId, { plan, pairsBySec, targets, rows, dry: false, log, bdir, only });
        stats.changed += w2.changed; if (w2.saved) persist();
      }
      stats.faults = last ? { off: last.off, hard: last.hard, total: last.total, lines: last.list.map((f) => `section ${f.si + 1}: ${f.line}`) } : null;
      // Owner, 25 Nov: any issue -> the old editor method for what is left. The blocks are named.
      if (last && last.hard) { stats.fallback = last.list.filter((f) => /^(OVERLAP|ORDER|MISSING)/.test(f.line) && !/ BEHIND /.test(f.line)).map((f) => `section ${f.si + 1}: ${f.line}`); log(`FALL BACK: ${last.hard} OVERLAP/ORDER/MISSING fault(s) after the fit; these go to the editor method (finish loop):`); for (const l of stats.fallback) log(`    ${l}`); }
    }
    stats.ms = Date.now() - T0;
    log(`DESKTOP LAYOUT DONE: ${stats.changed} change(s) saved and read back; ${stats.blocks} blocks paired, ${stats.notFound} not found, ${stats.extra} not in the plan${fit ? `; fit ${stats.rounds} round(s), ${stats.faults ? `${stats.faults.total - stats.faults.off} of ${stats.faults.total} within ${tol}px, ${stats.faults.hard} OVERLAP/ORDER/MISSING` : ''}` : ''}; ${Math.round(stats.ms / 1000)}s`);
    return stats;
  } finally { await hidden.close(); }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'desktop-layout-data.js') {
  const a = process.argv.slice(2);
  const flag = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : null);
  const log0 = console.log; const log = (...m) => log0(new Date().toTimeString().slice(0, 8), ...m);
  const only = flag('--only') ? new Set(flag('--only').split(',').map(Number)) : null;
  desktopByData(a[0], { only, dry: a.includes('--dry'), fit: a.includes('--fit'), rounds: Number(flag('--rounds') ?? 5), tol: Number(flag('--tolerance') ?? 8), real: a.includes('--real-page'), log })
    .then((s) => { if (s.notFound || s.fallback.length) process.exitCode = 1; })
    .catch((e) => { log(`DESKTOP LAYOUT FAILED: ${first(e)}`); process.exitCode = 1; });
}

// shared with add-blocks-data.js / edit-text-data.js (26 Nov)
export { loadPlan, pairSection, docBlock, pageDoc };
