// READ-ONLY: for a shape used as a box, measure the space between the box and the text blocks inside it (top, bottom,
// left) in the website preview, so "vertically centred" is checked in pixels (27 Nov 2026).
//   node squarespace/box-check.mjs <siteUrl> <urlId> <width> <shape id end> <text id end>[,<text id end>...]
import { chromium } from 'playwright-core';

const [site, urlId, wArg, shapeId, textIds] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const t = await (await b.newContext({ viewport: { width: Number(wArg), height: 900 }, isMobile: Number(wArg) < 600 })).newPage();
  await t.goto(`${site}/${urlId}?x=${Date.now()}`, { waitUntil: 'load' });
  await t.waitForTimeout(2500);
  const out = await t.evaluate(({ shapeId, ids }) => {
    const r = (e) => e.getBoundingClientRect();
    const box = document.querySelector(`.fe-block[class*="_${shapeId}"] .sqs-shape-block-container, .fe-block[class*="_${shapeId}"]`);
    const B = r(box);
    const rows = ids.map((id) => { const el = document.querySelector(`.fe-block[class*="_${id}"] .sqs-html-content`); const x = r(el); return `${id}: top gap ${Math.round(x.top - B.top)}, bottom gap ${Math.round(B.bottom - x.bottom)}, left ${Math.round(x.left - B.left)}, height ${Math.round(x.height)}`; });
    return `box ${Math.round(B.width)}x${Math.round(B.height)}\n  ${rows.join('\n  ')}`;
  }, { shapeId, ids: textIds.split(',') });
  console.log(`${wArg}px ${out}`);
} finally { await b.close(); }
