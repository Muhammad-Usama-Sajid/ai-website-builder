// RECIPE: PUT A PHOTO AS A SECTION'S BACKGROUND, AND PROVE IT (30 Nov 2026, Harbor Health v2: update-design logged
// "section background photo uploaded" for two heroes, but the saved page had no background photo; nothing checked it).
// The editor does the upload (Section settings -> Background -> Image -> the file), the page is saved, then the PAGE
// DATA is read: the section must have a backgroundImageId it did not have before, else the run fails (exit 1).
// One editor tab; never while another editor tab of the same site is open (it refuses).
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/recipes/section-photo.mjs <page urlId> <section number> <photo file>
import { pacedEval } from '../site-pace.mjs';
import fs from 'node:fs';
import { practiceBrowser, enterEdit, openSectionSettings, exitWithoutSaving, PRACTICE } from '../practice.js';
import { saveNow } from '../builder.js';
import { openSite, pageDoc } from '../page-data-blocks.mjs';
import { isMain } from './common.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const gridSecs = (doc) => (doc.regions ?? []).flatMap((r) => r.sections ?? []).filter((s) => s.fluidEngineContext?.gridContents);

/** The section's background picture id in a page document (null when it has none). */
export const backgroundOf = (doc, n) => gridSecs(doc)[n - 1]?.backgroundImageId ?? null;

async function readBg(ctx, urlId, n) {
  const { tab, cid } = await openSite(ctx, PRACTICE, urlId);
  try { const r = await pacedEval(tab, pageDoc, { id: cid }); if (r.status !== 200) throw new Error(`HTTP ${r.status}`); return backgroundOf(JSON.parse(r.text), n); } finally { await tab.close().catch(() => {}); }
}

if (isMain(import.meta.url)) {
  const [urlId, nArg, file] = process.argv.slice(2);
  const n = Number(nArg);
  if (!urlId || !n || !file || !fs.existsSync(file)) { console.log('node squarespace/recipes/section-photo.mjs <page urlId> <section number> <photo file>'); process.exit(2); }
  const { hidden, ctx } = await practiceBrowser();
  try {
    const before = await readBg(ctx, urlId, n);
    console.log(`section ${n} background before: ${before ?? 'none'}`);
    const page = await enterEdit(ctx, urlId);
    await sleep(4000);
    await openSectionSettings(page, n - 1);
    await page.getByRole('tab', { name: /^Background$/i }).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(1500);
    await page.getByRole('radio', { name: /^Image$/i }).filter({ visible: true }).first().click({ timeout: 6000 }).catch(() => {});
    await sleep(800);
    await page.locator('input[data-test="file-input"]').first().setInputFiles(file);
    let ok = false;
    for (let t = 0; t < 90 && !ok; t++) { await sleep(1000); ok = await page.evaluate(() => !!document.querySelector('[data-test="asset-preview-container-image"] img')); }
    if (!ok) throw new Error('the photo preview never appeared');
    await sleep(3000); // the upload finishes after the preview shows
    await page.keyboard.press('Escape'); await sleep(1500);
    await saveNow(page); await sleep(3000);
    await exitWithoutSaving(page).catch(() => {});
    const after = await readBg(ctx, urlId, n);
    if (!after || after === before) { console.log(`NOT SAVED: section ${n} background is ${after ?? 'none'} in the page data`); process.exitCode = 1; }
    else console.log(`SAVED AND READ BACK: section ${n} background ${after}`);
  } finally { await hidden.close().catch(() => {}); }
}
