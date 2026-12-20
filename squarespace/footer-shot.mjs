// READ-ONLY: picture of the site footer as a visitor sees it (clean browser, no sign-in), at a width; and the same
// part of the approved design file for comparison (27 Nov 2026).
//   node squarespace/footer-shot.mjs <siteUrl> <urlId> <width> <out.jpg> [design.html <design-out.jpg>]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const [site, urlId, wArg, out, designFile, designOut] = process.argv.slice(2);
const width = Number(wArg);
const b = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const ctx = await b.newContext({ viewport: { width, height: 900 }, isMobile: width < 600, hasTouch: width < 600 });
  const shot = async (url, sel, file) => {
    const t = await ctx.newPage();
    await t.goto(url, { waitUntil: 'load', timeout: 120000 });
    await t.waitForTimeout(1500);
    await t.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 100)); } });
    await t.waitForTimeout(1200);
    // pictures in the footer load lazily: bring the footer into view and wait for them
    await t.evaluate((s) => document.querySelector(s)?.scrollIntoView(), sel);
    await t.waitForTimeout(3500);
    const el = await t.$(sel);
    if (!el) throw new Error(`no ${sel} on ${url}`);
    await el.screenshot({ path: file, type: 'jpeg', quality: 82 });
    const bb = await el.boundingBox();
    console.log(`saved ${file} (${Math.round(bb.width)}x${Math.round(bb.height)})`);
    await t.close();
  };
  await shot(`${site.replace(/\/$/, '')}/${urlId}?x=${Date.now()}`, '#footer-sections', out);
  if (designFile) await shot(pathToFileURL(path.resolve(designFile)).href, 'footer', designOut);
} finally { await b.close(); }
