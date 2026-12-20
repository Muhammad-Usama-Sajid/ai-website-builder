// Puts finished code-section designs onto a page's COPY (never the original), one code block per section,
// full width, rows sized to the code's real height on desktop and on the phone. Keyboard first.
//
//   SQSP_SITE_URL=<site> node squarespace/build-code-pages.js <clientId> <page> [--dir <designDir>] [--phone-only]
//
// <page> is the original's address (home, about, …); the copy is looked up in data/clients/<id>/copies.json.
// Designs: <designDir>/<page>/section-1.html, section-2.html, … (default data/clients/<id>/redesign-v4).
// The copy's existing sections are reused in order (their code block gets the new code); missing sections are
// added at the end. Contact: the native form block stays; its section gets section-2 (see build notes below).
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, enterEdit, previewOf, setSectionRows, PRACTICE } from './practice.js';
import { addBlock, addSection, fillCode, saveNow, sectionsNow } from './builder.js';
import { placeBlock, waitEditable } from './copy-page.js';
import { moveSectionUp } from './update-design.js';
import { startRun, endRun, checkStop } from './runtime.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const first = (e) => String(e?.message ?? e).split(String.fromCharCode(10))[0];

/** Runs in the preview: the code block's real content height, and the section grid's row size. */
function measure(id) {
  const el = document.querySelector(`.fe-block-${id}`);
  if (!el) return null;
  const code = el.querySelector('.sqs-block-code .sqs-block-content') || el.querySelector('.sqs-block-content') || el;
  const top = code.getBoundingClientRect().top;
  let h = 0;
  for (const c of code.querySelectorAll(':scope > *')) {
    if (/^(STYLE|LINK|SCRIPT)$/.test(c.tagName)) continue;
    const r = c.getBoundingClientRect();
    h = Math.max(h, r.bottom - top, c.scrollHeight || 0);
  }
  const fe = el.closest('.fluid-engine');
  const g = getComputedStyle(fe);
  const rows = g.gridTemplateRows.split(' ').map(parseFloat).filter(Number.isFinite);
  return { h: Math.ceil(h), blockH: Math.round(el.getBoundingClientRect().height), rowPx: rows.length ? Math.min(...rows) : 0, gap: parseFloat(g.rowGap) || 0, nRows: rows.length, width: Math.round(el.getBoundingClientRect().width) };
}
/**
 * Opens the settings of the section that holds block `id`, by keyboard: focus the block, Escape (the
 * editor then selects its section), then the section's "EDIT SECTION" (found by its text; a click on an
 * empty spot is impossible when a full-width block covers the whole section). Waits for "Row Count".
 */
async function openSectionOf(page, id) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await sleep(300);
    await previewOf(page).evaluate((i) => document.querySelector(`.fe-block-${i}`)?.scrollIntoView({ block: 'center' }), id).catch(() => {});
    await sleep(600);
    await previewOf(page).evaluate((i) => document.querySelector(`.fe-block-${i}`)?.focus(), id).catch(() => {});
    await sleep(600);
    await page.keyboard.press('Escape'); await sleep(1000);
    const btn = page.getByText(/^edit section$/i).filter({ visible: true });
    if (!(await btn.count())) continue;
    await btn.last().click({ timeout: 8000 }).catch(() => {});
    const rowBox = page.getByRole('textbox', { name: 'Row Count' }).or(page.getByLabel('Row Count')).filter({ visible: true }).first();
    for (let w = 0; w < 10; w++) {
      if (await rowBox.count()) return rowBox;
      const design = page.getByRole('button', { name: /^design$/i }).or(page.getByRole('tab', { name: /^design$/i })).filter({ visible: true }).first();
      if (await design.count()) await design.click({ timeout: 4000 }).catch(() => {});
      await sleep(700);
    }
  }
  throw new Error(`the settings of the section holding block ${id} did not open`);
}

/** Section of block `id`: Row Count (and once, Height S = the smallest padding). */
async function setRows(page, id, rows, { heightS = false } = {}) {
  const box = await openSectionOf(page, id);
  if (heightS) { const sBtn = page.getByText(/^S$/).filter({ visible: true }).first(); if (await sBtn.count()) { await sBtn.click({ timeout: 5000 }).catch(() => {}); await sleep(1200); } }
  for (let attempt = 1; attempt <= 3; attempt++) {
    await box.click({ timeout: 8000 });
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText(String(rows));
    await page.keyboard.press('Enter');
    await sleep(1500);
    const now = Number(await box.inputValue().catch(() => NaN));
    if (now === rows) break;
    if (attempt === 3) throw new Error(`Row Count reads ${now}, wanted ${rows}`);
  }
  await page.keyboard.press('Escape'); await sleep(900);
}

const rowsFor = (m) => Math.max(2, Math.ceil((m.h + m.gap) / (m.rowPx + m.gap)));

/** Sizes section `idx` so code block `id` spans the full width (cols c1-c2) and exactly its content's rows. */
async function fit(page, id, idx, c1, c2, log, { heightS = false } = {}) {
  let rows = null;
  // Full width FIRST (a narrow block measures far too tall), keeping its current height.
  { const sp = await previewOf(page).evaluate((i) => { const el = document.querySelector(`.fe-block-${i}`); const cs = getComputedStyle(el); return [Number(cs.gridRowStart), Number(cs.gridRowEnd)]; }, id); await placeBlock(page, id, idx, [c1, c2], [1, 1 + Math.max(2, sp[1] - sp[0])], { lastLine: c2 }); await sleep(1500); }
  for (let round = 0; round < 4; round++) {
    checkStop();
    const m = await previewOf(page).evaluate(measure, id);
    if (!m || !m.rowPx) throw new Error(`section ${idx + 1}: the code block could not be measured`);
    const want = rowsFor(m);
    if (rows === want) break;
    rows = want;
    // Enough rows first (a block cannot be sized past the grid's bottom), then place, then exact rows.
    if (m.nRows < want + 1) await setRows(page, id, want + 1).catch((e) => log(`  NOTE: rows not raised (${first(e)})`));
    const s = await placeBlock(page, id, idx, [c1, c2], [1, 1 + want], { lastLine: c2 });
    log(`  section ${idx + 1}: code ${m.h}px tall at ${m.width}px -> c${s.c1}-${s.c2} r${s.r1}-${s.r2} (${want} rows of ${m.rowPx}px)`);
    await setRows(page, id, want, { heightS: heightS && round === 0 }).catch((e) => log(`  NOTE: rows not set (${first(e)})`));
    await sleep(1500);
  }
  return rows;
}

const codeBlockOf = (sec) => sec.blocks.find((b) => b.type === 'code');

/** addSection, checked: the new section must be EMPTY (a template layout was added by mistake twice). */
async function addBlankSection(page) {
  const at = await addSection(page);
  const sec = (await sectionsNow(page))[at];
  if (sec && sec.blocks.length) {
    await removeSectionAt(page, at);
    throw new Error('a template section was added instead of a blank one (it was removed again)');
  }
  return at;
}

/**
 * Removes section `idx` of a tool-made COPY page (never an original): select it through one of its blocks
 * (focus + Escape), the section toolbar's REMOVE, then the confirmation. Checked by the section count.
 */
async function removeSectionAt(page, idx) {
  const before = await sectionsNow(page);
  const blk = before[idx]?.blocks[0];
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await sleep(300);
    if (blk) {
      await previewOf(page).evaluate((i) => document.querySelector(`.fe-block-${i}`)?.scrollIntoView({ block: 'center' }), blk.id).catch(() => {});
      await sleep(500);
      await previewOf(page).evaluate((i) => document.querySelector(`.fe-block-${i}`)?.focus(), blk.id).catch(() => {});
      await sleep(500);
      await page.keyboard.press('Escape'); await sleep(1000);
    }
    const rm = page.getByText(/^remove$/i).filter({ visible: true });
    if (!(await rm.count())) continue;
    await rm.last().click({ timeout: 8000 }).catch(() => {});
    await sleep(1500);
    const ok = page.getByRole('button', { name: /^(remove|delete|confirm|yes|ok)$/i }).filter({ visible: true });
    if (await ok.count()) { await ok.last().click({ timeout: 8000 }).catch(() => {}); await sleep(2500); }
    if ((await sectionsNow(page)).length === before.length - 1) return;
  }
  throw new Error(`section ${idx + 1} could not be removed`);
}
const formBlockOf = (sec) => sec.blocks.find((b) => /form/i.test(b.type));

/**
 * Contact's form section (owner's native form kept). Desktop: intro code on grid lines 2-12, the form on
 * lines 13-26 starting about 96px down (level with the intro's badge). Phone: code full width, the form
 * right under it. The section's rows cover the taller of the two.
 */
async function contactLayout(page, idx, codeId, formId, phone, log) {
  const codeRows = await fit(page, codeId, idx, phone ? 1 : 2, phone ? 11 : 12, log);
  const m = await previewOf(page).evaluate(measure, formId);
  const fr = Math.max(4, Math.ceil((m.h + m.gap) / (m.rowPx + m.gap)));
  const start = phone ? 1 + codeRows : 1 + Math.round(96 / (m.rowPx + m.gap));
  const total = Math.max(codeRows, start - 1 + fr + 2); // 2 rows of air under the form (its button touched the section edge)
  await setRows(page, formId, total + 1).catch(() => {});
  const s = await placeBlock(page, formId, idx, phone ? [1, 11] : [13, 26], [start, start + fr], { lastLine: phone ? 11 : 27 });
  log(`  form: ${m.h}px -> c${s.c1}-${s.c2} r${s.r1}-${s.r2}`);
  await setRows(page, formId, total).catch((e) => log(`  NOTE: rows not set (${first(e)})`));
}

/**
 * Builds ONE page in its own tab of the shared browser context (several run at once: Squarespace allows one
 * editor per PAGE, and tabs of one browser share the session, so different pages can be edited together).
 */
export async function buildOne(ctx, clientId, pageName, { baseDir = null, phoneOnly = false, layoutOnly = false } = {}) {
  const dir = path.join(baseDir ?? path.join(DATA, 'clients', clientId, 'redesign-v4'), pageName);
  const copies = JSON.parse(fs.readFileSync(path.join(DATA, 'clients', clientId, 'copies.json'), 'utf8'));
  const copy = copies.find((c) => c.origUrlId === pageName);
  if (!copy) throw new Error(`no copy of /${pageName} in copies.json`);
  if (copy.copyUrlId === pageName && !copy.live) throw new Error('refused: that is the original page'); // after the switch our copies hold the real addresses (live: true); the originals moved to -original
  const files = fs.readdirSync(dir).filter((f) => /^section-\d+\.html$/.test(f)).sort((a, b) => parseInt(a.slice(8), 10) - parseInt(b.slice(8), 10));
  const html = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8'));
  const isContact = pageName === 'contact';
  const log = (s) => console.log(`[${pageName}] ${s.trim()}`);
  log(`/${copy.copyUrlId} (copy of /${pageName}): ${files.length} code sections${layoutOnly ? ' (layout only)' : ''}`);
  let page;
  try {
    page = await enterEdit(ctx, copy.copyUrlId);
    await waitEditable(page);
    const ids = [];
    if (!phoneOnly) {
      // 1. Code into sections, in order.
      let secs = await sectionsNow(page);
      // A copy page holds only our code sections: a section with no code block at all (e.g. a template section
      // added by mistake by an interrupted run) is removed first. Only on tool-made copies (-redesign).
      if (/-redesign$/.test(copy.copyUrlId)) {
        for (let k = secs.length - 1; k >= 0; k--) {
          if (!codeBlockOf(secs[k]) && secs[k].blocks.length) {
            await removeSectionAt(page, k);
            log(`  section ${k + 1}: removed (no code block: ${secs[k].blocks.map((b) => b.type).join(', ')})`);
            await saveNow(page);
          }
        }
        secs = await sectionsNow(page);
      }
      if (layoutOnly) log('  layout only: the code is not pasted again');
      else if (isContact && secs.length === 1) {
        // The original contact section holds the intro code + the native form: it becomes section 2
        // (form area). A new section for the hero is added and moved to the top; the closing one goes last.
        if (secs.length === 1) {
          const cb = codeBlockOf(secs[0]);
          await fillCode(page, cb.id, html[1]);
          log('  form section: code replaced');
          const hi = await addBlankSection(page);
          const hid = await addBlock(page, hi, { type: 'code', fillNow: true, html: html[0] });
          await moveSectionUp(page, hi);
          log('  hero section added at the top');
          const ci = await addBlankSection(page);
          await addBlock(page, ci, { type: 'code', fillNow: true, html: html[2] });
          log('  closing section added');
          await saveNow(page);
          log('  saved');
          void hid;
        }
        secs = await sectionsNow(page);
      } else if (!layoutOnly) {
        for (let k = 0; k < html.length; k++) {
          checkStop();
          secs = await sectionsNow(page);
          if (k < secs.length && codeBlockOf(secs[k])) {
            await fillCode(page, codeBlockOf(secs[k]).id, html[k]);
            log(`  section ${k + 1}: code replaced`);
          } else if (k < secs.length) {
            // A section without a code block (left empty by an interrupted run): the code goes INTO it, so
            // every design section keeps its place.
            await addBlock(page, k, { type: 'code', fillNow: true, html: html[k] });
            log(`  section ${k + 1}: was empty, code added`);
          } else {
            const at = await addBlankSection(page);
            if (at !== k) throw new Error(`new section landed at ${at + 1}, expected ${k + 1}`);
            await addBlock(page, k, { type: 'code', fillNow: true, html: html[k] });
            log(`  section ${k + 1}: added with its code`);
          }
          await saveNow(page);
        }
        secs = await sectionsNow(page);
        if (secs.length > html.length) log(`  NOTE: the copy has ${secs.length - html.length} more section(s) than the design (left as they are)`);
      }
      // 2. Desktop: full width, rows to fit. Contact's form section keeps its own layout (done by hand rules below).
      for (let k = 0; k < Math.min(secs.length, html.length); k++) {
        const cb = codeBlockOf(secs[k]);
        if (!cb) continue;
        if (isContact && k === 1 && formBlockOf(secs[k])) {
          await contactLayout(page, k, cb.id, formBlockOf(secs[k]).id, false, log);
        } else {
          await fit(page, cb.id, k, 1, 27, log, { heightS: true });
        }
        await saveNow(page);
        log(`  section ${k + 1}: saved (desktop)`);
        ids[k] = cb.id;
      }
    }
    // 3. Phone: Mobile View, full width (cols 1-11), rows to fit.
    const phoneWidth = () => previewOf(page).evaluate(() => innerWidth).catch(() => 9999);
    for (let k = 0; k < 4 && (await phoneWidth()) > 600; k++) { await page.locator('[data-test="mobile-device-view-button"]').click({ timeout: 15000 }).catch(() => {}); await sleep(5000); }
    if ((await phoneWidth()) > 600) throw new Error('Mobile View did not open');
    const secs = await sectionsNow(page);
    for (let k = 0; k < secs.length; k++) {
      const cb = codeBlockOf(secs[k]);
      if (!cb) continue;
      if ((await phoneWidth()) > 600) throw new Error('Mobile View switched back to desktop; stopped');
      if (isContact && formBlockOf(secs[k])) await contactLayout(page, k, cb.id, formBlockOf(secs[k]).id, true, log);
      else await fit(page, cb.id, k, 1, 11, log);
      await saveNow(page);
      log(`  section ${k + 1}: saved (phone)`);
    }
    log('done');
    return 'done';
  } finally {
    if (page) await page.close().catch(() => {});
  }
}

/**
 * CLI: one browser for the site, every page in its own tab, all at once (started a few seconds apart).
 *   node squarespace/build-code-pages.js <clientId> <page>[:layout-only|:phone-only] [<page> ...] [--dir <designDir>]
 */
async function main() {
  const args = process.argv.slice(2);
  const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
  const words = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1] === '--dir'));
  const [clientId, ...pages] = words;
  const all = { phoneOnly: args.includes('--phone-only'), layoutOnly: args.includes('--layout-only') };
  const { hidden, ctx } = await practiceBrowser();
  startRun('build-code-pages', PRACTICE, { name: `${clientId}-${pages.join('+')}` });
  let result = 'stopped';
  try {
    // At most TABS pages at once (more tabs loading the editor together made clicks time out); the next page
    // starts in a new tab as soon as one finishes.
    const TABS = Number(process.env.SQSP_TABS || 8); // owner: up to 8 pages at a time
    let running = 0; const waiters = [];
    const slot = async () => { while (running >= TABS) await new Promise((r) => waiters.push(r)); running++; };
    const free = () => { running--; const w = waiters.shift(); if (w) w(); };
    const results = await Promise.allSettled(pages.map(async (spec, k) => {
      const [name, mode] = spec.split(':');
      await sleep(Math.min(k, TABS - 1) * 8000); // stagger: the editor loads more reliably one tab at a time
      await slot();
      try { return await runPage(name, mode); } finally { free(); }
    }));
    async function runPage(name, mode) {
      // A page that stops (a slow editor, a click that timed out) is reopened in a NEW TAB of the same
      // browser and continues, up to 2 more tries; the other tabs keep working meanwhile. Each try saves
      // section by section, so nothing done is lost; the code fill skips nothing (it is safe to repeat).
      let lastErr = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try { return await buildOne(ctx, clientId, name, { baseDir: opt('--dir'), phoneOnly: all.phoneOnly || mode === 'phone-only', layoutOnly: all.layoutOnly || mode === 'layout-only' }); }
        catch (e) { lastErr = e; console.log(`[${name}] STOPPED (try ${attempt}): ${first(e)}${attempt < 3 ? ' — reopening in a new tab' : ''}`); await sleep(5000); }
      }
      throw lastErr;
    }
    const failed = pages.filter((p, i) => results[i].status !== 'fulfilled');
    console.log(failed.length ? `finished with problems: ${failed.join(', ')}` : 'all pages done');
    result = failed.length ? 'attention' : 'done';
    if (failed.length) process.exitCode = 1;
  } finally {
    endRun(result);
    await hidden.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'build-code-pages.js') main().catch((e) => { console.error('Build stopped:', first(e)); process.exitCode = 1; });

export { fit, setRows, openSectionOf, removeSectionAt, addBlankSection, codeBlockOf, measure };
