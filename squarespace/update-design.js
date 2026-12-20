// Brings an ALREADY BUILT page in line with its (changed) design plan, IN PLACE: nothing is deleted
// and rebuilt. The owner's rule (2026-11-21): never delete a page to rebuild it.
//
//   SQSP_SITE_URL=<site> node squarespace/update-design.js <clientId> <page name, e.g. home> [--dry]
//
// 1. Sections are put in the plan's order (Move Section Up), matched by their content.
// 2. In each section, every block on the page is matched to a plan block by its content (text, button
//    text AND link, code text); plain shapes, pictures and icon blocks by their place in reading order.
// 3. Blocks the plan no longer has are removed (only blocks of this tool-built page); the matched ones
//    are moved and sized, their text / code / shape style and colour updated; new plan blocks are added.
// 4. Section theme, gap and rows; the page is saved after each section.
// 5. The page's plan (source.json) and the builder's record (state.json) are written, so the usual
//    repair -> phone -> check stages can run on it afterwards.
import fs from 'node:fs';
import { fastOn, stopInsteadOfEditor, oldMethodAllowed, wholeThenParts, retryPageData } from './fast-methods.mjs';
import path from 'node:path';
import { DATA, readJson } from '../server/util.js';
import { prepareForBuild } from '../server/design/themes.js';
import { pageToSource } from './design-to-source.js';
import { practiceBrowser, enterEdit, previewOf, exitWithoutSaving, setSectionRows, wheelIntoView, sectionRect, ownPages, openSectionSettings, PRACTICE } from './practice.js';
import { sectionsNow, saveNow, fillText, fillCode, pointIn, setTheme, setVAlign, vAlignOf } from './builder.js';
import { buildSourceSection, addSourceBlock, waitEditable, placeBlock, setShapeStyle, setShapeColour, setSectionGap, gapOf, setButtonKind, setButtonContent, savedText, setPlaceLater } from './copy-page.js';
import { readPageDeep } from './page-study.js';
// Parallel runs (owner: note what causes delays): every line carries its time, so a slow step shows itself.
if (process.env.SQSP_SHARED_CDP) { const log = console.log; console.log = (...a) => log(new Date().toTimeString().slice(0, 8), ...a); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NL = String.fromCharCode(10);
const first = (e) => String(e?.message ?? e).split(NL)[0];
const plain = (h) => String(h ?? '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

/** What a block says, for matching (empty for blocks that say nothing: shapes, pictures, icons). */
function keyOf(b) {
  if (b.button) return `button|${plain(b.button.text)}|${String(b.button.href ?? '').replace(/[?#]$/, '')}`;
  // The first element's tag is part of the key: an eyebrow "Community in action" and a heading with the same
  // words are two blocks (24 Nov: they were paired as one and the heading went missing). A text whose style
  // changes is still paired by its first words (step 2) and refilled.
  if (b.type === 'html') { const tag = (String(b.html ?? '').match(/<(h[1-4]|p|pre)\b/i)?.[1] ?? '').toLowerCase(); return `text|${tag}|${plain(b.html).slice(0, 40)}`; }
  if (b.type === 'code') { const t = plain(b.code?.html); return t ? `code|${t.slice(0, 30)}` : ''; }
  if (b.type === 'accordion') return 'accordion';
  return '';
}
/** Places by page data is the default: not for --add-only (its own mode), a dry run or outside the shared browser
 *  (the DRAG_PLACE=1 switch is removed, W3b G1). */
export const placeByData = ({ addOnly = false, dry = false, shared = '' } = {}) => !addOnly && !dry && !!shared;

/**
 * desktop-pairs.json for the page-data fit: "<section index>:<plan block index in design.json>" -> page block id, for
 * the sections in `ran` (their old entries are dropped first: a v1 build's pairs must not point at removed blocks).
 * A source block id "d<s>b<k>" is the k-th plan block that has a place (col + row), as the build counts it.
 */
export function pairsForData(old, ran, state, rawPage) {
  const pairs = { ...old }; let n = 0;
  for (const q of ran) {
    for (const k of Object.keys(pairs)) if (k.startsWith(`${q.index}:`)) delete pairs[k];
    const ids = state?.sections?.[q.index]?.ids ?? {};
    const all = rawPage?.sections?.[q.index]?.blocks ?? []; const used = all.filter((x) => Array.isArray(x.col) && Array.isArray(x.row));
    for (const b of q.blocks) {
      const m = /^d(\d+)b(\d+)$/.exec(String(b.id ?? '')); const pb = m ? used[Number(m[2])] : null; const k = pb ? all.indexOf(pb) : -1;
      if (k >= 0 && ids[b.id]) { pairs[`${q.index}:${k}`] = ids[b.id]; n++; }
    }
  }
  return { pairs, n };
}
/** The builder's section records with an unfinished update's updated sections put back over them. */
export function mergeProgress(sections, progress) {
  const out = [...(sections ?? [])];
  (progress ?? []).forEach((x, k) => { if (x?.updated) out[k] = x; });
  return out;
}
const firstWords = (b, n = 4) => plain(b.html ?? b.code?.html ?? '').split(' ').slice(0, n).join(' ');

/** Selects section `idx` by an empty spot in it (a click on a block would select the block). */
export async function selectSection(page, idx) {
  const f = previewOf(page);
  const fbox = await (await f.frameElement()).boundingBox();
  await wheelIntoView(page, sectionRect, idx);
  const r = await f.evaluate((i) => {
    const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i];
    const b = sec.getBoundingClientRect();
    const vt = Math.max(b.top, 80); const vb = Math.min(b.bottom, innerHeight - 40);
    for (const fy of [0.5, 0.3, 0.7, 0.2, 0.85]) for (const x of [b.right - 6, b.left + 6, b.left + b.width * 0.5]) {
      const y = vt + (vb - vt) * fy;
      const el = document.elementFromPoint(x, y);
      if (el && sec.contains(el) && !el.closest('.fe-block, button, a')) return { x, y };
    }
    return { x: b.right - 6, y: (vt + vb) / 2 };
  }, idx);
  await page.mouse.move(fbox.x + r.x, fbox.y + r.y); await sleep(400);
  await page.mouse.click(fbox.x + r.x, fbox.y + r.y); await sleep(1500);
}

/** Moves section `idx` one place up (section toolbar, Move Section Up) and checks the new order. */
export async function moveSectionUp(page, idx) {
  const before = (await sectionsNow(page)).map((s) => s.id);
  for (let attempt = 0; attempt < 3; attempt++) {
    await selectSection(page, idx);
    const vh = page.viewportSize()?.height ?? 1000;
    const ups = page.locator('[data-test="toolbar-button-up"]');
    let clicked = false;
    for (let k = 0; k < await ups.count(); k++) {
      const bb = await ups.nth(k).boundingBox().catch(() => null);
      if (bb && bb.y > 50 && bb.y < vh - 20 && await ups.nth(k).isVisible()) { await ups.nth(k).click({ timeout: 5000 }); clicked = true; break; }
    }
    if (!clicked) { await page.keyboard.press('Escape'); await sleep(800); continue; }
    await sleep(3000);
    const after = (await sectionsNow(page)).map((s) => s.id);
    if (after[idx - 1] === before[idx] && after[idx] === before[idx - 1]) return;
    await page.keyboard.press('Escape'); await sleep(800);
  }
  throw new Error(`section ${idx + 1} did not move up`);
}

/** Removes one block of this tool-built page (block toolbar, Remove) and checks that it is gone. */
async function removeBlock(page, id) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await sleep(300);
    const pt = await pointIn(page, id).catch((e) => { if (/covered/.test(String(e?.message))) return null; throw e; });
    if (!pt) {
      // Covered everywhere (a shape under a heading): the block is focused and removed with the keyboard.
      await previewOf(page).evaluate((i) => document.querySelector(`.fe-block-${i}`)?.focus(), id); await sleep(600);
      await page.keyboard.press('Delete'); await sleep(1500);
    } else {
      await page.mouse.click(pt.x, pt.y); await sleep(1100);
      const rm = page.getByRole('button', { name: 'Remove', exact: true }).filter({ visible: true });
      if (await rm.count()) { await rm.first().click({ timeout: 5000 }); await sleep(1500); }
    }
    if (await previewOf(page).evaluate((i) => !document.querySelector(`.fe-block-${i}`), id)) return;
  }
  throw new Error(`block ${id} could not be removed`);
}

/** Pairs plan blocks with page blocks: by what they say, then by reading order for the silent ones. */
function matchBlocks(planBlocks, pageBlocks) {
  const pairs = new Map(); // plan block id -> page block
  const used = new Set();
  const take = (b, x) => { pairs.set(b.id, x); used.add(x.id); };
  // 1. Same words (and, for buttons, the same link).
  for (const b of planBlocks) {
    const k = keyOf(b);
    if (!k) continue;
    const x = pageBlocks.find((y) => !used.has(y.id) && y.type === b.type && keyOf(y) === k);
    if (x) take(b, x);
  }
  // 2. Text whose heading stayed but whose words changed (it is refilled).
  for (const b of planBlocks.filter((p) => p.type === 'html' && !pairs.has(p.id))) {
    const w = firstWords(b);
    const x = pageBlocks.find((y) => !used.has(y.id) && y.type === 'html' && w && firstWords(y) === w);
    if (x) take(b, x);
  }
  // 2b. A button or text whose WORDS changed is the same block, edited IN PLACE, never removed and added again
  // (25 Nov: a button relabelled to the design's words was removed, its add failed, the page lost it). Buttons:
  // the same link, else one label containing the other; then, per type, the leftovers in reading order when
  // the plan and the page have the same number of them. A block whose TYPE changed is still removed and added.
  const btnWords = (y) => plain(y.button?.text ?? '');
  const href = (y) => String(y.button?.href ?? '').replace(/[?#]$/, '');
  for (const b of planBlocks.filter((p) => p.button && !pairs.has(p.id))) {
    const free = pageBlocks.filter((y) => !used.has(y.id) && y.type === b.type && y.button);
    const x = free.find((y) => href(y) && href(y) === href(b) && (btnWords(y).includes(btnWords(b)) || btnWords(b).includes(btnWords(y)))) ?? free.find((y) => btnWords(y) && (btnWords(y).includes(btnWords(b)) || btnWords(b).includes(btnWords(y)))) ?? free.find((y) => href(y) && href(y) === href(b));
    if (x) take(b, x);
  }
  for (const kind of ['button', 'html']) {
    const isKind = (q) => (kind === 'button' ? !!q.button : q.type === 'html');
    const ord = (a, c) => (a.row[0] - c.row[0]) || (a.col[0] - c.col[0]);
    const want = planBlocks.filter((b) => isKind(b) && !pairs.has(b.id)).sort(ord);
    const have = pageBlocks.filter((y) => isKind(y) && !used.has(y.id)).sort(ord);
    if (want.length && want.length === have.length) want.forEach((b, k) => { if (have[k].type === b.type) take(b, have[k]); });
  }
  // 3. PICTURES BY THEIR FILE first (24 Nov: pictures were paired by reading order only, so a leftover
  // picture from an earlier build stayed where the design has another photo). A page picture whose file is
  // not the plan's is never paired with it: the wrong one is removed and the right one added.
  const fileKey = (v) => { const n = decodeURIComponent(String(v ?? '').split(/[\\/]/).pop().split('?')[0]).replace(/\+/g, ' ').toLowerCase().replace(/\.[a-z0-9]+$/, ''); return n.replace(/[^a-z0-9]+/g, ''); };
  // Squarespace CUTS the end of an uploaded picture's name ("...1.36.36 AMv.jpeg" and "...AMvnn.jpeg" both become
  // "...1.36.36 "), but keeps the 12-character id the card's file starts with: that id pairs them (24 Nov).
  const idOf = (v) => (decodeURIComponent(String(v ?? '').split(/[\\/]/).pop()).match(/^([a-z0-9]{12})-/i)?.[1] ?? '').toLowerCase();
  const planFile = (b) => fileKey(b.image?.file ?? b.image?.src ?? '');
  const pageFile = (y) => fileKey(y.image?.src ?? '');
  if (process.env.DEBUG_PICS) { for (const b of planBlocks.filter((q) => q.type === 'imageFluid')) console.log('[pic plan]', b.id, idOf(b.image?.file ?? b.image?.src), planFile(b).slice(-20), 'paired:', pairs.has(b.id)); for (const y of pageBlocks.filter((q) => q.type === 'imageFluid')) console.log('[pic page]', y.id.slice(-6), idOf(y.image?.src), String(y.image?.src ?? '').split('/').pop().slice(0, 40)); }
  for (const b of planBlocks.filter((q) => q.type === 'imageFluid' && !pairs.has(q.id) && planFile(q))) {
    const x = pageBlocks.find((y) => y.type === 'imageFluid' && !used.has(y.id) && pageFile(y) && (idOf(y.image?.src) && idOf(y.image?.src) === idOf(b.image?.file ?? b.image?.src) || pageFile(y) === planFile(b)));
    if (x) take(b, x);
  }
  // An image block WITHOUT a picture (its upload failed) is never "the plan's picture": it is removed and the picture
  // added fresh (25 Nov: an empty image block counted as present, so the check said "NOT FOUND" round after round).
  const wrongPicture = (b, y) => b.type === 'imageFluid' && planFile(b) && (pageFile(y) || !y.image?.src);
  // 4. Silent blocks (shapes, pictures, lines, icon code) by reading order.
  const order = (a, c) => (a.row[0] - c.row[0]) || (a.col[0] - c.col[0]);
  for (const type of ['shape', 'imageFluid', 'horizontalrule', 'code', 'form']) {
    const want = planBlocks.filter((b) => b.type === type && !pairs.has(b.id) && !keyOf(b)).sort(order);
    const have = pageBlocks.filter((y) => y.type === type && !used.has(y.id) && !keyOf(y)).sort(order);
    want.forEach((b, k) => { if (have[k] && !wrongPicture(b, have[k])) take(b, have[k]); });
  }
  // PICTURES THAT MUST SWAP PLACES are not dragged across each other (24 Nov: the move selects the block at a
  // point, and while two pictures overlap it grabs the other one, so they swapped back every run): a paired
  // picture standing where ANOTHER planned picture belongs is removed and added fresh in its own place.
  const overlap = (a, b) => a.col[0] < b.col[1] && b.col[0] < a.col[1] && a.row[0] < b.row[1] && b.row[0] < a.row[1];
  for (const b of planBlocks.filter((q) => q.type === 'imageFluid' && pairs.has(q.id))) {
    const x = pairs.get(b.id);
    if (x.col[0] === b.col[0] && x.col[1] === b.col[1] && x.row[0] === b.row[0]) continue;
    // SAFE (24 Nov 23:10): never removed (a failed re-add before a save would lose the photo): left in place,
    // not moved, and reported, so the swap is done deliberately.
    if (planBlocks.some((o) => o !== b && o.type === 'imageFluid' && overlap(o, x))) b.noMove = true;
  }
  return { pairs, extra: pageBlocks.filter((y) => !used.has(y.id)) };
}

async function main() {
  const [clientId, name] = process.argv.slice(2);
  const dry = process.argv.includes('--dry');
  const problems = []; // everything that is not as planned at the end: fails the run
  const addedIds = []; // blocks added in this run: recorded against their plan blocks for the page-data step
  // --only 2,5: work on these sections only. --rebuild 2,5: clear these sections' blocks (this tool-built
  // page only) and build them again from the plan, when moving blocks in place is not enough.
  const listArg = (n) => (process.argv.includes(n) ? new Set(process.argv[process.argv.indexOf(n) + 1].split(',').map(Number)) : null);
  let only = listArg('--only'); // (narrowed below to the sections the page data could not do: the editor's tasks)
  // --add-only (the finish loop's MISSING-blocks fallback, 25 Nov): only the missing blocks are added and filled; NO
  // block is dragged into place (a button took 4.5-9 minutes of keyboard and drag placing): the loop's next round
  // writes every desktop place and alignment through the page data in seconds.
  const ADD_ONLY = process.argv.includes('--add-only') && !!process.env.SQSP_SHARED_CDP;
  if (ADD_ONLY) { setPlaceLater(true); console.log('--add-only: missing blocks are added and filled; their places come from the page data (next round)'); }
  // PLACES BY PAGE DATA, THE DEFAULT (29 Nov 2026, Harbor Health: dragging took 2-6 minutes per block, Home's update hit
  // its 2-hour limit in section 3 of 9). As the build does (BUILD_PLACE_BY_DATA): the editor only removes, adds and fills
  // blocks; NO block is dragged; at the end every desktop place and alignment is written through the page data in one
  // fit (desktop-layout-data.js --fit).
  const PLACE_DATA = placeByData({ addOnly: ADD_ONLY, dry, shared: process.env.SQSP_SHARED_CDP });
  if (PLACE_DATA) { setPlaceLater(true); console.log('places by page data: blocks are added and filled without dragging; every place is written through the page data at the end'); }
  const rebuild = listArg('--rebuild') ?? new Set();
  if (!clientId || !name) { console.log('Usage: SQSP_SITE_URL=<site> node squarespace/update-design.js <clientId> <page name> [--dry]'); return; }
  const CLIENT = path.join(DATA, 'clients', clientId);
  const status = readJson(path.join(CLIENT, 'build.json'));
  const st = status?.pages?.[name];
  if (!st?.urlId) throw new Error(`no built page "${name}" for this client`);
  if (!ownPages().some((p) => p.urlId === st.urlId)) throw new Error(`refused: /${st.urlId} is not a page the tool made`);
  const job = readJson(path.join(CLIENT, 'job.json'));
  const plan = prepareForBuild(structuredClone(readJson(path.join(CLIENT, 'design.json')).plan));
  const slugName = (slug) => (slug === '/' ? 'home' : String(slug).replace(/^\//, '').replace(/[^a-z0-9-]+/gi, '-').toLowerCase());
  const pageIndex = plan.pages.findIndex((p) => slugName(p.slug) === name);
  const addressOf = Object.fromEntries(plan.pages.map((pg) => [pg.slug, status.pages[slugName(pg.slug)]?.urlId]).filter(([, u]) => u));
  const linkFor = (l) => (addressOf[l] ? `/${addressOf[l]}` : l);
  const files = (job.attachments ?? []).filter((a) => a.kind === 'file');
  // A client photo from the card, else one of the card's cleaned LOGOS (logos/logos.json), as the first build
  // does (25 Nov: a logo swapped for its dark-parts variant was "not found on the card" here and would have
  // been replaced by a stand-in picture).
  const logoList = readJson(path.join(CLIENT, 'logos', 'logos.json')) ?? [];
  const photoFile = (n) => { const a = files.find((x) => x.name.toLowerCase() === String(n).toLowerCase()); if (a) return path.join(CLIENT, 'files', a.stored); const l = logoList.find((x) => String(x.name ?? '').toLowerCase() === String(n).toLowerCase()); const lf = l ? path.join(CLIENT, 'logos', l.name) : null; return lf && fs.existsSync(lf) ? lf : null; };
  const src = pageToSource(plan, pageIndex, { photoFile, stockFile: () => null, linkFor });
  const dir = path.join(DATA, 'copies', st.key);
  // PAGE DATA FIRST (26 Nov, owner: "the fastest method as the first step"; on with BLOCKS_DATA=1): missing text / button /
  // line / shape / code blocks are ADDED (--add-only) or texts, button labels and styles are SET (the refill) straight in
  // the page document, in one save with read-back and restore. The editor below then does only what is left (pictures,
  // forms, anything the data path could not do) and everything on any issue. "PAGE DATA PATH" / "FALLBACK" lines say which ran.
  if (fastOn('blocks') && !dry && !rebuild.size) {
    const T = Date.now(); const real = !/(test|copy)/i.test(st.urlId);
    const dlog = (...m) => console.log(...m);
    const dataStep = async (o) => (ADD_ONLY
      ? (await import('./add-blocks-data.js')).addBlocksByData(st.key, { only: o, real, log: dlog })
      : (await import('./edit-text-data.js')).editTextsByData(st.key, { only: o, real, log: dlog }));
    const what = ADD_ONLY ? 'the missing blocks' : 'the text refill';
    if (oldMethodAllowed()) {
      try {
        const r = await dataStep(only);
        console.log(`PAGE DATA PATH: ${ADD_ONLY ? `${r.added} block(s) added` : `${r.changed} text/label change(s)`} in ${Math.round((Date.now() - T) / 1000)}s${r.left.length ? `; the editor does the rest: ${r.left.join('; ').slice(0, 300)}` : ''}`);
        if (ADD_ONLY && !r.left.length) { console.log('Updated: every missing block was added through the page data.'); return; }
      } catch (e) {
        stopInsteadOfEditor(`page ${name}, ${ADD_ONLY ? 'adding the missing blocks' : 'the text refill'}`, `the page-data step failed: ${first(e)}`);
        console.log(`PAGE DATA PATH FALLBACK: ${first(e)}; the editor does it`);
      }
    } else {
      // RETRY, THEN THE EDITOR FOR THAT ONE TASK (owner, 28 Nov 2026 23:35): the whole step up to 3 tries; then each
      // section on its own (3 tries); a section that still fails is the editor's, one task each (logged, on the card).
      const res = await wholeThenParts({
        label: `page ${name}, ${what}`, page: `page ${name}`, clientId, log: console.log,
        parts: src.sections.map((q, i) => i + 1).filter((n) => !only || only.has(n)), taskOf: (n) => `${what} of section ${n}`,
        whole: () => dataStep(only), one: (n) => dataStep(new Set([n])),
      });
      const got = res.ok ? [res.value] : res.done.map((d) => d.value);
      const left = got.flatMap((r) => r?.left ?? []);
      console.log(`PAGE DATA PATH: ${ADD_ONLY ? `${got.reduce((s, r) => s + (r?.added ?? 0), 0)} block(s) added` : `${got.reduce((s, r) => s + (r?.changed ?? 0), 0)} text/label change(s)`} in ${Math.round((Date.now() - T) / 1000)}s${left.length ? `; the editor does the rest: ${left.join('; ').slice(0, 300)}` : ''}${res.editorParts.length ? `; EDITOR FOR ONE TASK: section(s) ${res.editorParts.map((p) => p.part).join(', ')}` : ''}`);
      if (ADD_ONLY) {
        // --add-only: the editor works only on the sections that are its tasks (failed, or blocks left there)
        if (res.ok && !left.length) { console.log('Updated: every missing block was added through the page data.'); return; }
        if (!res.ok) {
          const mine = new Set([...res.editorParts.map((p) => p.part), ...res.done.filter((d) => d.value?.left?.length).map((d) => d.part)]);
          if (!mine.size) { console.log('Updated: every missing block was added through the page data.'); return; }
          only = mine; console.log(`the editor works on section(s) ${[...mine].join(', ')} only (its tasks)`);
        }
      }
    }
  }
  // THE MISSING BLOCKS BY PAGE DATA IN EVERY UPDATE (30 Nov 2026, owner: "why can't you add all the blocks with the data
  // method"; before, only --add-only did, and the editor added each new block, ~25 s each): text, button, line, shape and
  // code blocks the page lacks go into the page document with their desktop and phone places, in one save. The editor
  // below then only removes old blocks, sets what data cannot, and adds pictures and forms.
  if (PLACE_DATA && fastOn('blocks') && !rebuild.size) {
    fs.mkdirSync(dir, { recursive: true });
    const sf = path.join(dir, 'source.json');
    if (fs.existsSync(sf)) fs.copyFileSync(sf, path.join(dir, 'source.before-data-add.json'));
    fs.writeFileSync(sf, JSON.stringify({ design: true, client: clientId, page: name, address: st.urlId, name: st.key, readAt: new Date().toISOString(), sections: src.sections }, null, 1)); // the NEW plan: add-blocks-data reads it
    const T = Date.now(); const real = !/(test|copy)/i.test(st.urlId);
    const r = await retryPageData(`page ${name}, the missing blocks`, async () => (await import('./add-blocks-data.js')).addBlocksByData(st.key, { only, real, log: console.log }), { log: console.log });
    if (r.ok) console.log(`PAGE DATA PATH: ${r.value?.added ?? 0} block(s) added in ${Math.round((Date.now() - T) / 1000)}s${r.value?.left?.length ? `; the editor does the rest: ${r.value.left.join('; ').slice(0, 300)}` : ''}`);
    else console.log(`PAGE DATA PATH (adding blocks) did not work: ${r.why}; the editor adds them`);
  }
  console.log(`Updating /${st.urlId} on ${PRACTICE} to the plan (${src.sections.length} sections)${dry ? ' [dry run: nothing is saved]' : ''}`);

  // CSS FIRST (24 Nov): the per-block lines (one-off display sizes, outlines, eyebrow dots) are written BEFORE
  // the editor places anything, so every text already has its final size while it is placed and read back.
  if (process.env.EXACT_PLAN && !dry && fs.existsSync(path.join(CLIENT, 'design', `exact-${name}.json`))) {
    const { spawnSync } = await import('node:child_process');
    const r = spawnSync(process.execPath, [path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'finish-section.js'), clientId, name], { env: process.env, encoding: 'utf8', timeout: 600000, maxBuffer: 16 * 1024 * 1024 });
    console.log(`per-block CSS written first: ${String(r.stdout).trim().split('\n').filter((l) => /per-block CSS|compiled/.test(l)).join('; ') || 'no output'}`);
  }
  // The plan first (before any browser step can fail): the phone stage reads its measured places from it.
  if (!dry) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'source.json'), JSON.stringify({ design: true, client: clientId, page: name, address: st.urlId, name: st.key, readAt: new Date().toISOString(), sections: src.sections }, null, 1));
  }
  // EDITOR PAUSE (30 Nov 2026): page-data saves get their turn between pages (squarespace/editor-pause.mjs).
  if (!dry) await (await import('./editor-pause.mjs')).waitIfPaused(PRACTICE);
  const { hidden, ctx } = await practiceBrowser();
  // The builder's record: kept for the sections this run does not touch.
  const state = { sections: [], ...(readJson(path.join(DATA, 'copies', st.key, 'state.json')) ?? {}), title: st.title, address: st.address, urlId: st.urlId, named: true };
  // An unfinished earlier update of this page (stopped before its places were written): its sections' records come back.
  const progressFile = path.join(dir, 'state.progress.json');
  const prog = readJson(progressFile);
  if (PLACE_DATA && prog?.urlId === st.urlId) { state.sections = mergeProgress(state.sections, prog.sections); console.log(`an unfinished update (${prog.at}) is continued: ${prog.sections.filter((x) => x?.updated).length} section(s) already updated wait for their places`); }
  let sourceWritten = false; // the plan is written at the end, or in `finally` when the run stops early
  try {
    const page = await enterEdit(ctx, st.urlId);
    await waitEditable(page);
    // 1. Section order.
    let now = await previewOf(page).evaluate(readPageDeep, { full: true });
    // An UNFINISHED page (a build that stopped): the missing sections are built at the end from the plan,
    // one at a time, checking that exactly ONE new section appears each time (rule 2026-11-24).
    if (now.length < src.sections.length && !dry) {
      for (let j = now.length; j < src.sections.length; j++) {
        const before = now.map((x) => x.id);
        console.log(`Section ${j + 1}: not on the page yet; building it`);
        await buildSourceSection(page, { ...src.sections[j], index: j }, console.log);
        await saveNow(page);
        now = await previewOf(page).evaluate(readPageDeep, { full: true });
        const added = now.filter((x) => !before.includes(x.id));
        if (added.length !== 1) throw new Error(`building section ${j + 1} added ${added.length} sections, not 1; stopped (check the page)`);
      }
    }
    if (now.length !== src.sections.length) throw new Error(`the page has ${now.length} sections, the plan ${src.sections.length}; this tool only reorders and edits sections`);
    const score = (sec, cur) => sec.blocks.filter((b) => keyOf(b) && cur.blocks.some((y) => keyOf(y) === keyOf(b) || (b.type === 'html' && y.type === 'html' && firstWords(y) === firstWords(b)))).length;
    const target = []; const usedSec = new Set();
    for (const sec of src.sections) {
      const best = now.map((cur, k) => ({ k, s: score(sec, cur) - (usedSec.has(k) ? 999 : 0) - Math.abs(k - sec.index) * 0.01 })).sort((a, b) => b.s - a.s)[0];
      usedSec.add(best.k); target.push(now[best.k].id);
    }
    console.log(`Section order now -> plan: ${target.map((id) => now.findIndex((c) => c.id === id) + 1).join(', ')}`);
    if (process.argv.includes('--show')) {
      // Only SHOW what would change: matches, removals and additions per section. Nothing is touched.
      for (const sec of src.sections) {
        const cur = now.find((c) => c.id === target[sec.index]);
        const { pairs, extra } = matchBlocks(sec.blocks, cur.blocks);
        console.log(`Section ${sec.index + 1} (${sec.purpose}), theme ${cur.theme} -> ${sec.theme}`);
        for (const b of sec.blocks) { const x = pairs.get(b.id); console.log(`   ${x ? 'keep' : 'ADD '} ${b.type.padEnd(12)} c${b.col.join('-')} r${b.row.join('-')}${x ? `  (now c${x.col.join('-')} r${x.row.join('-')})` : ''}  ${(keyOf(b) || '').slice(0, 50)}`); }
        for (const x of extra) console.log(`   REMOVE ${x.type.padEnd(10)} c${x.col.join('-')} r${x.row.join('-')}  ${(keyOf(x) || '').slice(0, 50)}`);
      }
      await exitWithoutSaving(page);
      return;
    }
    for (let i = 0; i < target.length; i++) {
      let pos = (await sectionsNow(page)).findIndex((s) => s.id === target[i]);
      while (pos > i) { await moveSectionUp(page, pos); console.log(`  moved section ${pos + 1} up`); pos -= 1; }
    }
    if (!dry) await saveNow(page);
    // 2-4. Each section.
    for (const sec of src.sections) {
      const i = sec.index;
      if (only && !only.has(i + 1) && !rebuild.has(i + 1)) continue;
      now = await previewOf(page).evaluate(readPageDeep, { full: true });
      const cur = now[i];
      console.log(`Section ${i + 1} (${sec.purpose}): ${cur.blocks.length} blocks on the page, ${sec.blocks.length} in the plan`);
      const { pairs, extra } = rebuild.has(i + 1)
        ? { pairs: new Map(), extra: [...cur.blocks].sort((a, b) => (Number(b.z) || 0) - (Number(a.z) || 0)) } // top layer first
        : matchBlocks(sec.blocks, cur.blocks);
      if (rebuild.has(i + 1)) console.log(`  rebuilding: removing its ${extra.length} blocks, then building them again`);
      for (const x of extra) {
        // A full-width photo under all other blocks cannot be clicked: the keyboard step below removes it.
        if (!rebuild.has(i + 1) && x.type === 'imageFluid' && x.col?.[0] <= 1 && x.col?.[1] >= 27 && plan.pages[pageIndex].sections[i]?.background?.file) continue;
        // NEVER removed (25 Nov: the contact FORM was removed and re-added as a default form on every update run; a form
        // built by hand would have been lost): blocks the tool cannot rebuild as they were.
        if (/^(form|newsletter|video|accordion|summary|map|embed)/i.test(String(x.type))) { console.log(`  KEPT ${x.type} (not in the plan, but the tool never removes a ${x.type})`); continue; }
        // A CODE block whose own markup is in the approved design (its class names or its words) is design content, never a
        // stray (26 Nov: a hero's old overlay code was removed rightly, but a backdrop word must never be).
        if (/code/i.test(String(x.type))) {
          const dfile = path.join(CLIENT, 'design', `free-design-${name}.html`);
          const html = String(x.code?.html ?? x.html ?? x.text ?? '');
          const classes = [...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.length > 3);
          const words = html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          const design = fs.existsSync(dfile) ? fs.readFileSync(dfile, 'utf8') : '';
          if (design && (classes.some((c) => design.includes(`class="${c}`) || design.includes(` ${c}"`) || design.includes(`.${c}{`) || design.includes(`.${c} `)) || (words.length > 3 && design.includes(words)))) { console.log(`  KEPT code "${words.slice(0, 30)}" (not in the plan, but its markup is in the approved design)`); continue; }
        }
        await removeBlock(page, x.id).then(() => console.log(`  removed ${x.type} "${(keyOf(x) || x.type).slice(0, 40)}"`)).catch((e) => console.log(`  NOTE: ${x.type} not removed (${first(e)})`));
      }
      if (cur.theme !== sec.theme) await setTheme(page, i, sec.theme).then(() => console.log(`  theme ${cur.theme} -> ${sec.theme}`)).catch((e) => console.log(`  NOTE: theme not set (${first(e)})`));
      const want = { col: sec.editor?.columnGap ?? 11, row: sec.editor?.rowGap ?? 11 };
      const has = await gapOf(page, i).catch(() => null);
      if (has && (Math.abs(has.col - want.col) > 1 || Math.abs(has.row - want.row) > 1)) await setSectionGap(page, i, want.col, want.row).then(() => console.log(`  gap ${want.col}/${want.row}`)).catch((e) => console.log(`  NOTE: gap not set (${first(e)})`));
      // Room to move blocks around: rows first (set exactly at the end).
      // Exact plans: the rows the section has already hold every block, so nothing extra is added (24 Nov: a
      // "+4" left behind by an interrupted run made a hero 41 rows instead of 20).
      if (sec.editor?.rowCount) { const room = Math.max(sec.editor.rowCount, cur.grid?.rows ?? 0) + (process.env.EXACT_PLAN ? 0 : 4); if (room !== (cur.grid?.rows ?? 0)) await setSectionRows(page, i, room).catch(() => {}); }
      const ids = {};
      // Matched blocks: top layer first, so a block lower down is uncovered when its turn comes.
      const matched = sec.blocks.filter((b) => pairs.has(b.id)).sort((a, b) => (Number(b.z) || 0) - (Number(a.z) || 0));
      // TEXTS FIRST: editing a text resizes its block, and Squarespace then moves or resizes OTHER blocks
      // (its own help: "other blocks may move or resize"). So every text is written before anything is placed.
      const emCount = (h) => (String(h ?? '').match(/<em[\s>]/gi) ?? []).length;
      const styleSig = (h) => (String(h ?? '').match(/<(h[1-4]|p|pre)\b[^>]*>/gi) ?? []).map((t) => { const tag = t.match(/^<(\w+)/)[1].toLowerCase(); const cls = (t.match(/sqsrte-(large|small)/) ?? [])[1] ?? ''; return `${tag}${cls ? '.' + cls : ''}`; }).join(',');
      for (const b of matched.filter((q) => q.type === 'html')) {
        const x = pairs.get(b.id);
        if (process.env.DEBUG_TEXT) console.log(`  [raw] ${JSON.stringify(String(x.html).slice(0, 900))} / ${JSON.stringify(String(b.html).slice(0, 90))}`);
        if (process.env.DEBUG_TEXT) console.log(`  [text] built ${styleSig(x.html)} plan ${styleSig(b.html)} same words ${plain(x.html) === plain(b.html)} "${plain(b.html).slice(0, 30)}"`);
        // ACCENT WORDS count too (25 Nov: a heading without its orange <em> word had the same words and styles, so it was
        // never refilled and the COLOUR fault stayed round after round).
        if (plain(x.html) !== plain(b.html) || styleSig(x.html) !== styleSig(b.html) || emCount(x.html) < emCount(b.html)) await fillText(page, x.id, savedText(b.html)).then(async () => { await sleep(800); const now = (await sectionsNow(page))[i]?.blocks?.find((q) => q.id === x.id); const took = now && plain(now.html).replace(/[^a-z0-9]+/g, '').startsWith(plain(b.html).replace(/[^a-z0-9]+/g, '').slice(0, 24)) && emCount(now.html) >= emCount(b.html); console.log(`  text ${took ? 'updated' : 'NOT updated (the block kept other words)'} (${styleSig(x.html)} -> ${styleSig(b.html)})`); if (!took) problems.push(`section ${i + 1}: text "${plain(b.html).slice(0, 24)}" not updated (the editor kept other words)`); }).catch((e) => problems.push(`section ${i + 1}: text not updated (${first(e)})`));
      }
      // PICTURES THAT MUST SWAP PLACES (24 Nov): each is first moved to a FREE spot below everything in the
      // section (rows added for it), so no two of them overlap while they move; then the normal placement takes
      // each one to its own place. Nothing is removed. A picture that cannot be parked stays where it is.
      const swaps = ADD_ONLY || PLACE_DATA ? [] : matched.filter((q) => q.noMove); // the page data writes all places at once
      if (swaps.length) {
        const curNow = (await sectionsNow(page))[i];
        let free = Math.max(...curNow.blocks.map((q) => q.row[1]), cur.grid?.rows ?? 0) + 1;
        const need = free + swaps.reduce((n, q) => n + (q.row[1] - q.row[0]) + 1, 0);
        await setSectionRows(page, i, need).catch(() => {});
        for (const b of swaps) {
          const x = pairs.get(b.id); const h = b.row[1] - b.row[0];
          const s = await placeBlock(page, x.id, i, b.col, [free, free + h]).catch(() => null);
          if (s && s.r1 === free) { console.log(`  picture parked below the section (to swap places): rows ${free}-${free + h}`); x.col = [s.c1, s.c2]; x.row = [s.r1, s.r2]; delete b.noMove; free += h + 1; }
          else console.log(`  NOTE: a picture that must swap places could not be parked; left where it is`);
        }
      }
      for (const b of matched) {
        const x = pairs.get(b.id); ids[b.id] = x.id;
        // A measured block (exact) has its row END enforced too: its alignment depends on it.
        const tall = !b.exact && ['html', 'code', 'accordion', 'form'].includes(b.type);
        if (b.noMove && !PLACE_DATA) { console.log(`  NOTE: ${b.type} must swap places with another picture: left where it is (swap it deliberately)`); problems.push(`section ${i + 1}: pictures must swap places (not moved, not removed)`); }
        else if (!ADD_ONLY && !PLACE_DATA && (x.col[0] !== b.col[0] || x.col[1] !== b.col[1] || x.row[0] !== b.row[0] || (!tall && x.row[1] !== b.row[1]))) {
          await placeBlock(page, x.id, i, b.col, b.row, { tall }).then((s) => console.log(`  ${b.type} -> c${s.c1}-${s.c2} r${s.r1}-${s.r2}`)).catch((e) => console.log(`  NOTE: ${b.type} not placed (${first(e)})`));
        }
        if (b.type === 'code') await fillCode(page, x.id, b.code.html.split(b.id).join(x.id)).catch((e) => console.log(`  NOTE: code not updated (${first(e)})`));
        if (b.type === 'shape') {
          if (x.shape?.name !== (b.shape?.name || 'rectangle')) await setShapeStyle(page, x.id, b.shape?.name || 'rectangle').then(() => console.log(`  shape style ${x.shape?.name} -> ${b.shape?.name || 'rectangle'}`)).catch((e) => console.log(`  NOTE: shape style not set (${first(e)})`));
          const hex = (v) => (String(v).match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase();
          if (b.shape?.palette && x.shape?.palette !== b.shape.palette && hex(x.shape?.fill) !== String(b.shape.fill ?? '').replace('#', '').toUpperCase()) await setShapeColour(page, x.id, b.shape.fill, b.shape.palette).then(() => console.log(`  shape colour -> ${b.shape.palette}`)).catch((e) => console.log(`  NOTE: shape colour not set (${first(e)})`));
        }
        // BUTTON STYLE (25 Nov: a black design button stayed orange: the kind was set silently or not at all): set when it
        // differs (or cannot be read), then READ BACK; a style that did not take is a problem of the run.
        if (b.button?.kind && (x.button?.kind ?? null) !== b.button.kind) {
          await setButtonKind(page, x.id, b.button.kind, { existing: true }).catch((e) => console.log(`  NOTE: button style not set (${first(e)})`));
          await sleep(800);
          const nowK = ((await previewOf(page).evaluate(readPageDeep, {}).catch(() => []))[i]?.blocks ?? []).find((q) => q.id === x.id)?.button?.kind ?? null;
          if (nowK === b.button.kind) console.log(`  button style ${x.button?.kind ?? '?'} -> ${b.button.kind} (read back)`);
          else { console.log(`  button style NOT set: the page reads ${nowK}, the plan ${b.button.kind}`); problems.push(`section ${i + 1}: button "${String(b.button.text ?? '').slice(0, 24)}" style ${nowK}, plan ${b.button.kind}`); }
        }
        // Label / link changed: edited in place (the block was paired by its link or place, step 2b).
        if (b.button && x.button && (plain(x.button.text) !== plain(b.button.text) || (b.button.href && String(x.button.href ?? '').replace(/[?#]$/, '') !== String(b.button.href).replace(/[?#]$/, '')))) {
          const linkChanged = b.button.href && String(x.button.href ?? '').replace(/[?#]$/, '') !== String(b.button.href).replace(/[?#]$/, '');
          await setButtonContent(page, x.id, b.button.text, linkChanged ? b.button.href : null).then(() => console.log(`  button label updated in place: "${x.button.text}" -> "${b.button.text}"${linkChanged ? ` (link ${b.button.href})` : ''}`)).catch((e) => { console.log(`  NOTE: button label not updated (${first(e)})`); problems.push(`section ${i + 1}: button label not updated (${first(e)})`); });
        }
      }
      // New plan blocks (lowest layer first, like a fresh build).
      const fresh = sec.blocks.filter((b) => !pairs.has(b.id)).sort((a, b) => (Number(a.z) || 0) - (Number(b.z) || 0));
      const goneIds = new Set(extra.map((x) => x.id));
      for (const b of fresh) {
        // --add-only NEVER adds a block of a kind the section already has as many of as the plan (25 Nov: a MISSING line
        // the pairing missed must not become a second copy; duplicates piled up round after round).
        if (ADD_ONLY || PLACE_DATA) { // 30 Nov: also when the page data added blocks first (no second copy by the editor)
          const onPage = cur.blocks.filter((x) => x.type === b.type && !goneIds.has(x.id)).length; const inPlan = sec.blocks.filter((q) => q.type === b.type).length;
          if (onPage >= inPlan) { console.log(`  NOT added: ${b.type} (the page already has ${onPage} ${b.type} block(s), the plan ${inPlan}: the pairing missed one; nothing is added twice)`); problems.push(`section ${i + 1}: ${b.type} not added (the page already has ${onPage} of ${inPlan}; pairing to fix)`); continue; }
        }
        await addSourceBlock(page, i, sec, b, ids, console.log).then((id) => { if (id) { console.log(`  added ${b.type}`); addedIds.push({ i, b, id }); } }).catch((e) => { console.log(`  ${b.type} not added (${first(e)})`); problems.push(`section ${i + 1}: ${b.type} not added (${first(e)})`); });
      }
      // READ-BACK (2026-11-24: blocks were not where the log said): every block's real place is read
      // again after ALL steps of the section, wrong ones are placed again (2 rounds), then alignment is
      // set and read back. Anything still wrong is a PROBLEM that fails the run (never a silent note).
      const wrong = async () => {
        const now = (await sectionsNow(page))[i]?.blocks ?? [];
        return sec.blocks.filter((b) => ids[b.id]).map((b) => { const x = now.find((n) => n.id === ids[b.id]); const tall = !b.exact && ['html', 'code', 'accordion', 'form'].includes(b.type); return !x ? { b, why: 'missing' } : (x.col[0] !== b.col[0] || x.col[1] !== b.col[1] || x.row[0] !== b.row[0] || (!tall && x.row[1] !== b.row[1])) ? { b, x, why: `at c${x.col.join('-')} r${x.row.join('-')}, plan c${b.col.join('-')} r${b.row.join('-')}` } : null; }).filter(Boolean);
      };
      // A block the editor keeps where it was after a move (a button narrower than its label, a shape snapped
      // to the section edge) is NOT moved again: each try costs minutes (24 Nov: 2 x 5 min for nothing).
      let prevWhy = new Map();
      for (let round = 1; round <= (ADD_ONLY || PLACE_DATA ? 0 : 2); round++) {
        const off = await wrong();
        if (!off.length) break;
        console.log(`  read-back ${round}: ${off.length} block(s) not in place: ${off.map((o) => `${o.b.type} ${o.why}`).join('; ').slice(0, 300)}`);
        const todo = off.filter((q) => q.x && !q.b.noMove && prevWhy.get(q.b.id) !== q.why);
        if (!todo.length) { console.log('  the editor keeps these blocks where they are: not moved again'); break; }
        prevWhy = new Map(off.map((q) => [q.b.id, q.why]));
        for (const o of todo) await placeBlock(page, o.x.id, i, o.b.col, o.b.row, { tall: !o.b.exact && ['html', 'code', 'accordion', 'form'].includes(o.b.type) }).catch((e) => console.log(`    ${o.b.type} not placed (${first(e)})`));
      }
      for (const b of sec.blocks.filter((q) => !ADD_ONLY && !PLACE_DATA && q.valign && ids[q.id])) await setVAlign(page, ids[b.id], b.valign).then((ch) => ch && console.log(`  ${b.type} aligned ${b.valign}`)).catch((e) => problems.push(`section ${i + 1}: ${b.type} alignment ${b.valign} not set (${first(e)})`));
      for (const o of ADD_ONLY || PLACE_DATA ? (await wrong()).filter((q) => q.why === 'missing') : await wrong()) {
        // One column or row off: the finish step's measured CSS shift corrects it (not worth another editor run).
        const d = o.x ? Math.max(...[0, 1].flatMap((k) => [Math.abs(o.x.col[k] - o.b.col[k]), Math.abs(o.x.row[k] - o.b.row[k])])) : 99;
        if (d <= 1) console.log(`  NOTE: ${o.b.type} "${plain(o.b.html ?? o.b.button?.text ?? '').slice(0, 24)}" ${o.why} (one column/row: corrected by the finish step)`);
        else problems.push(`section ${i + 1}: ${o.b.type} "${plain(o.b.html ?? o.b.button?.text ?? '').slice(0, 24)}" ${o.why}`);
      }
      if (sec.editor?.rowCount) {
        await setSectionRows(page, i, sec.editor.rowCount).catch(async () => { await page.keyboard.press('Escape').catch(() => {}); await sleep(800); return setSectionRows(page, i, sec.editor.rowCount); }).catch((e) => problems.push(`section ${i + 1}: rows not set to ${sec.editor.rowCount} (${first(e)})`));
      }
      // Section background photo (owner's method): uploaded when the page's section has none yet; a leftover
      // full-width photo BLOCK is removed with the keyboard (clicks cannot reach a block under all others).
      const planBg = plan.pages[pageIndex].sections[i]?.background;
      if (planBg?.file && !dry) {
        const secNow = (await sectionsNow(page))[i];
        for (const leftover of secNow.blocks.filter((x) => x.type === 'imageFluid' && x.col[0] <= 1 && x.col[1] >= 27)) {
          await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await sleep(300);
          await previewOf(page).evaluate((id) => document.querySelector(`.fe-block-${id}`)?.focus(), leftover.id); await sleep(600);
          await page.keyboard.press('Delete'); await sleep(1500);
          const still = (await sectionsNow(page))[i].blocks.some((x) => x.id === leftover.id);
          console.log(still ? '  full-width photo block could NOT be removed' : '  full-width photo block removed (the photo is the section background)');
          if (still) problems.push(`section ${i + 1}: full-width photo block still there`);
        }
        const bgSrc = await previewOf(page).evaluate((k) => { const s = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('header, footer'))[k]; const im = s?.querySelector('.section-background img, .section-background-content img'); return im ? (im.dataset.src || im.getAttribute('data-image') || im.currentSrc || im.src || 'present') : null; }, i);
        const file = photoFile(planBg.file);
        // A background that is ANOTHER picture is replaced too (compared by the card file's 12-character id).
        const bgId = (v) => (decodeURIComponent(String(v ?? '').split(/[\\/]/).pop()).match(/^([a-z0-9]{12})-/i)?.[1] ?? '').toLowerCase();
        const hasBg = !!bgSrc && (bgSrc === 'present' || !file || !bgId(file) || bgId(bgSrc) === bgId(file));
        if (bgSrc && !hasBg) console.log(`  section background is another picture (${decodeURIComponent(String(bgSrc).split('/').pop()).slice(0, 40)}): replaced with ${planBg.file}`);
        if (!hasBg && file) {
          await openSectionSettings(page, i).catch(() => {});
          await page.getByRole('tab', { name: /^Background$/i }).filter({ visible: true }).first().click({ timeout: 8000 }).catch(() => {});
          await sleep(1500);
          await page.getByRole('radio', { name: /^Image$/i }).filter({ visible: true }).first().click({ timeout: 6000 }).catch(() => {});
          await sleep(800);
          await page.locator('input[data-test="file-input"]').first().setInputFiles(file).catch(() => {});
          let ok = false;
          for (let t = 0; t < 60 && !ok; t++) { await sleep(1000); ok = await page.evaluate(() => !!document.querySelector('[data-test="asset-preview-container-image"] img')); }
          await page.keyboard.press('Escape').catch(() => {}); await sleep(1500);
          console.log(ok ? `  section background photo uploaded (${planBg.file})` : '  section background photo NOT confirmed');
          if (!ok) problems.push(`section ${i + 1}: background photo not uploaded`);
        } else if (!file) problems.push(`section ${i + 1}: background photo file "${planBg.file}" not on the card`);
      }
      state.sections[i] = { done: true, ids, at: new Date().toISOString() };
      if (!dry) {
        await saveNow(page); console.log('  saved');
        // ROWS READ BACK after the save: the rendered grid must have the planned rows; else set again and save.
        if (sec.editor?.rowCount) {
          const rendered = async () => previewOf(page).evaluate((k) => { const s = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('header, footer'))[k]; const g = s?.querySelector('.fluid-engine'); return g ? getComputedStyle(g).gridTemplateRows.split(' ').length : 0; }, i).catch(() => 0);
          const r = await rendered();
          if (r && r !== sec.editor.rowCount) {
            console.log(`  rows read back ${r}, plan ${sec.editor.rowCount}: set again`);
            await setSectionRows(page, i, sec.editor.rowCount).then(() => saveNow(page)).catch((e) => problems.push(`section ${i + 1}: rows ${r}, not ${sec.editor.rowCount} (${first(e)})`));
          }
        }
        // Saving can give blocks new ids: record the ids the page has NOW (matched by content again).
        await sleep(2500);
        const fresh = (await previewOf(page).evaluate(readPageDeep, { full: true }))[i]?.blocks ?? [];
        const re = matchBlocks(sec.blocks, fresh);
        state.sections[i].ids = Object.fromEntries([...re.pairs].map(([k, x]) => [k, x.id]));
        // PROGRESS AFTER EVERY SECTION (29 Nov 2026: Home's run stopped in section 8 of 9 and the record of sections 1-7
        // was only in memory): a run with --only <the rest> then still places every updated section by page data.
        state.sections[i].updated = true;
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(progressFile, JSON.stringify({ urlId: st.urlId, at: new Date().toISOString(), sections: state.sections }, null, 1));
      }
    }
    if (dry) { await exitWithoutSaving(page); console.log('Dry run: left without saving'); return; }
    await exitWithoutSaving(page).catch(() => {});
    // 5. The page's plan and record, for the repair / phone / check stages.
    fs.mkdirSync(dir, { recursive: true });
    for (const f of ['source.json', 'state.json']) if (fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(dir, f), path.join(dir, `${f.replace('.json', '')}.before-update.json`));
    fs.writeFileSync(path.join(dir, 'source.json'), JSON.stringify({ design: true, client: clientId, page: name, address: st.urlId, name: st.key, readAt: new Date().toISOString(), sections: src.sections }, null, 1));
    sourceWritten = true;
    fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state, null, 1));
    // ADDED BLOCKS ARE RECORDED for the page-data step (25 Nov: five accent rules added by the editor at its default spot
    // were "NOT IN THE PLAN" for desktop-layout-data and their plan lines "NOT FOUND", so they were never placed): each
    // added block's id goes into desktop-pairs.json under its plan block (same kind and plan place in design.json).
    if (addedIds.length) {
      try {
        const pf = path.join(dir, 'desktop-pairs.json'); const mem = readJson(pf) ?? {};
        const raw = readJson(path.join(CLIENT, 'design.json'))?.plan?.pages?.find((p) => slugName(p.slug) === name);
        const claimed = new Set(); let n = 0;
        for (const a of addedIds) {
          const blocks = raw?.sections?.[a.i]?.blocks ?? [];
          const k = blocks.findIndex((q, kk) => !claimed.has(`${a.i}:${kk}`) && q.type === (a.b.design ?? a.b.type) && String(q.col) === String(a.b.col) && String(q.row) === String(a.b.row));
          if (k >= 0) { claimed.add(`${a.i}:${k}`); mem[`${a.i}:${k}`] = a.id; n++; }
        }
        fs.writeFileSync(pf, JSON.stringify(mem, null, 1));
        console.log(`  ${n} of ${addedIds.length} added block(s) recorded for the page-data step (desktop-pairs.json)`);
      } catch (e) { console.log(`  NOTE: added blocks not recorded (${first(e)})`); }
    }
    if (PLACE_DATA) {
      // Every plan block -> its page block, for the page-data fit (the blocks the editor just added still lie where it put
      // them, so they cannot be told apart by place). Only this run's sections are replaced in desktop-pairs.json.
      const pf = path.join(dir, 'desktop-pairs.json');
      try {
        const raw = readJson(path.join(CLIENT, 'design.json'))?.plan?.pages?.find((p) => slugName(p.slug) === name);
        if (fs.existsSync(pf)) fs.copyFileSync(pf, `${pf}.before-update-${new Date().toISOString().replace(/[:.]/g, '-')}`);
        const ran = src.sections.filter((q) => state.sections[q.index]?.updated || !only || only.has(q.index + 1) || rebuild.has(q.index + 1));
        const { pairs, n } = pairsForData(readJson(pf) ?? {}, ran, state, raw);
        fs.writeFileSync(pf, JSON.stringify(pairs, null, 1));
        console.log(`  ${n} block(s) recorded for the page-data places (desktop-pairs.json)`);
        const { desktopByData } = await import('./desktop-layout-data.js');
        const T = Date.now();
        const r = await retryPageData(`page ${name}, places`, () => desktopByData(st.key, { fit: true, real: true, log: console.log }), { log: console.log });
        if (!r.ok) problems.push(`places by page data failed: ${r.why}`);
        else {
          fs.rmSync(progressFile, { force: true }); // placed: the next update starts fresh
          const s = r.value ?? {};
          console.log(`PLACES BY PAGE DATA: ${s.changed ?? '?'} change(s) in ${Math.round((Date.now() - T) / 1000)}s; ${s.blocks ?? '?'} blocks paired, ${s.notFound ?? 0} not found`);
          if (s.notFound) problems.push(`places by page data: ${s.notFound} block(s) not found`);
          for (const l of s.fallback ?? []) problems.push(`places by page data: ${String(l).slice(0, 160)}`);
        }
      } catch (e) { problems.push(`places by page data failed: ${first(e)}`); }
    }
    if (problems.length) { console.log(`NOT CORRECT YET: ${problems.length} problem(s)`); for (const p of problems) console.log(` - ${p}`); process.exitCode = 1; }
    else console.log('Updated: every block is in its planned place and alignment.');
  } finally {
    // The PLAN (source.json: desktop AND measured phone places) is written even when this run stopped early:
    // the phone stage builds from it. 25 Nov: runs kept stopping on browser timeouts before the end, so the
    // phone stage placed 82 of 82 blocks from an old plan and the phone check could never pass.
    if (!sourceWritten && !dry) {
      try {
        fs.mkdirSync(dir, { recursive: true });
        if (fs.existsSync(path.join(dir, 'source.json'))) fs.copyFileSync(path.join(dir, 'source.json'), path.join(dir, 'source.before-update.json'));
        fs.writeFileSync(path.join(dir, 'source.json'), JSON.stringify({ design: true, client: clientId, page: name, address: st.urlId, name: st.key, readAt: new Date().toISOString(), sections: src.sections }, null, 1));
        console.log('Plan (source.json) written although the run stopped early: the phone stage uses the measured phone places');
      } catch (e) { console.log(`Plan NOT written (${String(e.message).split('\n')[0]})`); }
    }
    await hidden.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'update-design.js') main().catch((e) => { console.error('Update stopped:', first(e)); process.exitCode = 1; });
