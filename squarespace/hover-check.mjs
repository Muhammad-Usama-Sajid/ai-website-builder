// READ-ONLY: hover over blocks in the website preview and report their scale before and after (checks native hover
// animations, 27 Nov 2026).   node squarespace/hover-check.mjs <siteUrl> <urlId> <block id end>[,<id end>...]
import { chromium } from 'playwright-core';

const [site, urlId, ids] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const t = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await t.goto(`${site}/${urlId}?x=${Date.now()}`, { waitUntil: 'load' });
  await t.waitForTimeout(2500);
  for (const id of ids.split(',')) {
    const sel = `[class*="fe-block-"][class$="_${id}"], [class*="_${id} "]`;
    const blk = (await t.$$('.fe-block')).find(async () => true);
    const el = await t.$(`.fe-block[class*="_${id}"]`);
    if (!el) { console.log(`${id}: block not found`); continue; }
    await el.scrollIntoViewIfNeeded(); await t.waitForTimeout(600);
    const scale = () => el.evaluate((e) => { const all = [e, ...e.querySelectorAll('*')]; let best = 1; for (const x of all) { const m = new DOMMatrix(getComputedStyle(x).transform); if (Math.abs(m.a - 1) > Math.abs(best - 1)) best = m.a; } return Math.round(best * 1000) / 1000; });
    const before = await scale();
    // hover the open upper part of the block (texts over the lower part take the pointer there)
    const box = await el.boundingBox();
    await t.mouse.move(box.x + box.width / 2, box.y + Math.min(140, box.height / 3)); await t.waitForTimeout(900);
    const after = await scale();
    await t.mouse.move(5, 5); await t.waitForTimeout(900);
    const back = await scale();
    console.log(`${id}: scale before ${before}, while hovered ${after}, after leaving ${back}`);
    void sel; void blk;
  }
} finally { await b.close(); }
