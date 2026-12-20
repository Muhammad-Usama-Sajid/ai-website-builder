// design-match.mjs PHOTO COLOUR of the SHOWN part, 2 Dec 2026 (Wellness Integrative Psychiatry s6), in a real headless
// Chrome: the design shows only the right half of a wide photo (object-fit cover, 100% 50%); the built page shows a
// FRESH upload cut to that same view, whole. The old gate compared the WHOLE design file (half grey) with the cut file:
// "less saturated (0.41 vs 0.53)" for the same picture a visitor sees. Now both sides count only the part they show.
// Fails on the code before (archive/backups-2026-12-02/design-match.mjs.before-photo-colour-shown-part: no photo.crop,
// photoStatsIn draws the whole file).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections, photoStatsIn, photoColourItems } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const svg = (w, body) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="200">${body}</svg>`);
const WIDE = svg(400, '<rect width="200" height="200" fill="#888"/><rect x="200" width="200" height="200" fill="#d22"/>');
const CUT = svg(200, '<rect width="200" height="200" fill="#d22"/>');
const page = (src, fit) => `<html><body style="margin:0"><main><section data-section-id="a" style="position:relative;height:700px;background:#EEF0EA">
  <div style="position:absolute;left:100px;top:100px;width:200px;height:200px;overflow:hidden"><img src="${src}" style="width:100%;height:100%;${fit}"></div>
</section></main></body></html>`;

test('PHOTO COLOUR compares the part each photo shows, not the whole file', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    await p.setContent(page(WIDE, 'object-fit:cover;object-position:100% 50%')); await p.waitForTimeout(150);
    const { sections: [d] } = await p.evaluate(measureSections, {});
    await p.setContent(page(CUT, 'object-fit:cover;object-position:50% 50%')); await p.waitForTimeout(150);
    const { sections: [b] } = await p.evaluate(measureSections, { built: true });
    const dp = d.photos[0]; const bp = b.photos[0];
    assert.ok(dp && bp, 'both photos are measured');
    assert.deepEqual(dp.crop, { x0: 0.5, y0: 0, x1: 1, y1: 1 }, `the design shows the right half (old code: no crop), got ${JSON.stringify(dp.crop)}`);
    assert.equal(bp.crop, null, 'the built cut shows its whole file');
    await p.setContent('<html><body></body></html>');
    dp.pc = await p.evaluate(photoStatsIn, { url: WIDE, crop: dp.crop }); bp.pc = await p.evaluate(photoStatsIn, { url: CUT, crop: bp.crop });
    assert.deepEqual(photoColourItems(d, b, 'Root & Rise', 1440), [], `the same view has the same colours (${JSON.stringify(dp.pc)} / ${JSON.stringify(bp.pc)})`);
    // the whole design file (the old way) really is another colour: the check still finds a photo that differs
    dp.pc = await p.evaluate(photoStatsIn, WIDE);
    assert.equal(photoColourItems(d, b, 'Root & Rise', 1440).length, 1, 'the whole wide file differs from the cut');
  } finally { await browser.close(); }
});
