// Replaces the SITE FOOTER with one full-width code section (owner, 2026-11-22), safely:
//   1. the current footer section is saved first with Save Section ("Original footer <date>"), and its HTML
//      and links are written to data/clients/<id>/footer-original.json;
//   2. the LinkedIn link is read from the current footer and put into the new footer's code;
//   3. a blank footer section is added with one code block (the new footer), full width, rows to fit;
//   4. the old section is removed ONLY after the backup was saved; then the phone layout is fitted.
//   SQSP_SITE_URL=<site> node squarespace/footer-swap.js <clientId> <pageUrlId> <footer.html> [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, enterEdit, previewOf, exitWithoutSaving, PRACTICE } from './practice.js';
import { addBlock, saveNow, sectionsNow, fillCode } from './builder.js';
import { waitEditable } from './copy-page.js';
import { fit, removeSectionAt, addBlankSection, codeBlockOf } from './build-code-pages.js';
import { startRun, endRun } from './runtime.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// In the editor's preview, make the helpers see the FOOTER's sections as "the page's sections".
const FOOTER_MODE = `(() => {
  if (location.pathname.startsWith('/config')) return;
  const orig = Element.prototype.closest;
  Element.prototype.closest = function (sel) {
    if (sel === 'footer, header' || sel === 'header, footer') return orig.call(this, 'footer') ? orig.call(this, 'header') : this;
    return orig.call(this, sel);
  };
})();`;

/** Saves section `idx` (selected through one of its blocks) with the section toolbar's Save Section, under `name`. */
export async function saveSectionAs(page, idx, name) {
  const secs = await sectionsNow(page);
  const blk = secs[idx]?.blocks[0];
  if (!blk) throw new Error('nothing to select the section by');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await sleep(300);
  await previewOf(page).evaluate((i) => document.querySelector(`.fe-block-${i}`)?.scrollIntoView({ block: 'center' }), blk.id);
  await sleep(600);
  await previewOf(page).evaluate((i) => document.querySelector(`.fe-block-${i}`)?.focus(), blk.id);
  await sleep(600);
  await page.keyboard.press('Escape'); await sleep(1200);
  // The section toolbar can be in the editor or inside the preview frame; the heart button is "Save Section".
  const f = previewOf(page);
  const cands = [
    page.locator('[data-test="multi-toolbar-button-save"]'), f.locator('[data-test="multi-toolbar-button-save"]'),
    page.getByRole('button', { name: /^save section$/i }), f.getByRole('button', { name: /^save section$/i }),
    page.locator('[aria-label="Save Section"]'), f.locator('[aria-label="Save Section"]'),
  ];
  let btn = null;
  for (let round = 0; round < 3 && !btn; round++) {
    for (const c of cands) { if (await c.filter({ visible: true }).count()) { btn = c.filter({ visible: true }).first(); break; } }
    if (!btn) { // hover the section so its toolbar shows
      const r = await f.evaluate((i) => { const s = document.querySelector(`.fe-block-${i}`)?.closest('section'); const b = s?.getBoundingClientRect(); return b ? { x: b.x + b.width - 30, y: b.y + 30 } : null; }, blk.id);
      const fb = await (await f.frameElement()).boundingBox();
      if (r && fb) { await page.mouse.move(fb.x + r.x, fb.y + r.y); await sleep(1200); }
    }
  }
  if (!btn) {
    await page.screenshot({ path: path.join(DATA, 'builder', 'evidence', `${new Date().toISOString().replace(/[:.]/g, '-')}-footer-nosave.png`) }).catch(() => {});
    throw new Error('the Save Section button is not shown');
  }
  await btn.click({ timeout: 8000 });
  await sleep(2000);
  // 6 Dec 2026 (WRK HRD revision): the heart now opens a small menu "SAVE SECTION TO: This site / Your account" and saves
  // at once (toast "Added to your site", no name dialog). Before this step the helper looked for a name dialog, found
  // none and ended WITHOUT an error while nothing was saved.
  const f2 = previewOf(page);
  for (const s of [page.getByText(/^this site$/i), f2.getByText(/^this site$/i)]) {
    if (!(await s.filter({ visible: true }).count())) continue;
    await s.filter({ visible: true }).first().click({ timeout: 8000 });
    const toast = page.getByText(/added to your site/i).filter({ visible: true });
    for (let i = 0; i < 20 && !(await toast.count()); i++) await sleep(300);
    if (!(await toast.count())) throw new Error('Save Section: no "Added to your site" after "This site"');
    return;
  }
  const field = page.locator('input[type="text"], input:not([type])').filter({ visible: true }).last();
  if (await field.count()) { await field.click(); await field.fill(name); await sleep(500); }
  const ok = page.getByRole('button', { name: /^(save|save section|done|ok)$/i }).filter({ visible: true });
  if (!(await ok.count())) throw new Error('the Save Section dialog has no Save button');
  await ok.last().click({ timeout: 8000 });
  await sleep(3000);
  await page.screenshot({ path: path.join(DATA, 'builder', 'evidence', `${new Date().toISOString().replace(/[:.]/g, '-')}-footer-saved.png`) }).catch(() => {});
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry');
  const [clientId, urlId, footerFile] = args.filter((a) => !a.startsWith('--'));
  const stamp = new Date().toISOString().slice(0, 10);
  let html = fs.readFileSync(footerFile, 'utf8');
  const { hidden, ctx } = await practiceBrowser({ readOnly: false });
  if (!dry) startRun('footer-swap', PRACTICE, { name: clientId });
  let result = 'stopped';
  let page;
  try {
    await ctx.addInitScript(FOOTER_MODE);
    page = await enterEdit(ctx, urlId);
    await waitEditable(page);
    await page.setViewportSize({ width: 1696, height: 2000 }); await sleep(1500);
    // The footer is edited in its own mode: scroll to it, hover it, "EDIT SITE FOOTER".
    {
      const f = previewOf(page);
      const fb = await (await f.frameElement()).boundingBox();
      await page.mouse.move(fb.x + fb.width / 2, fb.y + fb.height / 2);
      for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, 1500); await sleep(100); }
      await sleep(1500);
      const r = await f.evaluate(() => { const b = document.querySelector('footer')?.getBoundingClientRect(); return b ? { x: b.x + b.width / 2, y: b.y + Math.min(60, b.height / 2) } : null; });
      if (r) { await page.mouse.move(fb.x + r.x, fb.y + r.y); await sleep(1200); }
      const inFrame = f.getByText(/^edit site footer$/i).filter({ visible: true });
      const inPage = page.getByText(/^edit site footer$/i).filter({ visible: true });
      const edit = (await inFrame.count()) ? inFrame : inPage;
      if (await edit.count()) { await edit.first().click({ timeout: 10000 }); await sleep(3500); console.log('footer edit mode on'); }
      else console.log('NOTE: no "Edit site footer" button (footer may be inline-editable)');
    }
    const before = await sectionsNow(page);
    console.log(`footer sections: ${before.length} (${before.map((s) => s.blocks.length + ' blocks').join(', ')})`);
    // Backup of the current footer as data, and its LinkedIn link.
    const original = await previewOf(page).evaluate(() => { const f = document.querySelector('footer'); return { html: f?.innerHTML ?? '', links: [...(f?.querySelectorAll('a[href]') ?? [])].map((a) => ({ text: a.innerText.trim(), href: a.href })) }; });
    const file = path.join(DATA, 'clients', clientId, 'footer-original.json');
    fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), ...original }, null, 1));
    const linkedin = original.links.find((l) => /linkedin\.com/i.test(l.href))?.href ?? null;
    console.log(`original footer saved to ${file}; LinkedIn: ${linkedin ?? 'none found'}`);
    if (linkedin) {
      // Switch the LinkedIn item on: drop the comment marks around it and put the real address in.
      html = html.replace(/<!--\s*LinkedIn:[\s\S]*?(<h3 class="rf-lab rf-gap">Social<\/h3>[\s\S]*?<\/ul>)\s*-->/, '$1').replace('PASTE-LINKEDIN-URL', linkedin);
      if (html.includes('PASTE-LINKEDIN-URL') || !html.includes(linkedin)) throw new Error('the LinkedIn link could not be put into the new footer');
    }
    if (dry) { console.log('dry run: nothing changed'); await exitWithoutSaving(page); result = 'done'; return; }
    // 1. Save the original section (Save Section) before anything changes (skipped when already saved today).
    const oldIdx = before.length - 1;
    const savedMark = path.join(DATA, 'clients', clientId, 'footer-section-saved.txt');
    if (before.length && !fs.existsSync(savedMark)) { await saveSectionAs(page, oldIdx, `Original footer ${stamp}`); fs.writeFileSync(savedMark, `Original footer ${stamp}`); console.log(`original footer section saved as "Original footer ${stamp}" (Save Section)`); }
    // 2. The footer's single block is a code block: the new footer code goes straight into it (no section
    //    is added or removed; the original is kept by Save Section and footer-original.json).
    const cb = before.length === 1 && before[0].blocks.length === 1 ? codeBlockOf(before[0]) : null;
    if (!cb) throw new Error(`the footer is not one code block (${before.length} sections); not replaced`);
    await fillCode(page, cb.id, html);
    console.log('new footer code put into the footer block');
    await saveNow(page);
    await fit(page, cb.id, 0, 1, 27, console.log, { heightS: true });
    await saveNow(page);
    // 3. Phone.
    const phoneWidth = () => previewOf(page).evaluate(() => innerWidth).catch(() => 9999);
    for (let k = 0; k < 4 && (await phoneWidth()) > 600; k++) { await page.locator('[data-test="mobile-device-view-button"]').click({ timeout: 15000 }).catch(() => {}); await sleep(5000); }
    if ((await phoneWidth()) <= 600) { await fit(page, cb.id, 0, 1, 11, console.log); await saveNow(page); }
    console.log('done');
    result = 'done';
  } finally {
    if (!dry) endRun(result);
    if (page) await exitWithoutSaving(page).catch(() => {});
    await hidden.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'footer-swap.js') main().catch((e) => { console.error('Footer swap stopped:', e.message.split('\n')[0]); process.exitCode = 1; });
