// design-match.mjs measureSections, 2 Dec 2026 (Wellness Integrative Psychiatry s3 / s6), in a real headless Chrome:
// 1. PHOTO CORNERS: a photo at the top of a card that CLIPS it (overflow hidden, radius 16) shows the card's round corners
//    there. The old measure read the photo's own radius (0) and asked the built photo (15px top corners, the native
//    image block's own) for square corners: "3 photo(s) have 15px corners, the design 0px".
// 2. CORNER: a part that draws nothing (Squarespace's own image overlay .fluidImageOverlay, opacity 0) was counted as a
//    square painted part sticking out past the card's round corners ("up to 13px").
// Both fail on the code before (archive/backups-2026-12-02/design-match.mjs.before-photo-in-card).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#7a5"/></svg>');
const DESIGN = `<html><body style="margin:0"><main>
<section style="position:relative;height:700px;background:#EEF0EA">
  <article style="position:absolute;left:40px;top:40px;width:408px;background:#fff;border:1px solid rgba(14,42,59,.12);border-radius:16px;overflow:hidden">
    <div class="ph" style="position:relative;height:360px"><img src="${IMG}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"></div>
    <div style="padding:32px;font:16px Arial">Explore how nutrition and digestive health fit into your well-being.</div>
  </article>
</section></main></body></html>`;
const BUILT = `<html><body style="margin:0"><main>
<section data-section-id="a" style="position:relative;height:700px;background:#EEF0EA">
  <div class="fe-block" style="position:absolute;left:40px;top:40px;width:1000px;height:580px;background:#2F6B5C;border-radius:17px"></div>
  <div class="fe-block" style="position:absolute;left:40px;top:40px;width:533px;height:580px">
    <div class="fluid-image-container" style="width:100%;height:100%;overflow:hidden;border-radius:16px 0 0 16px"><img src="${IMG}" style="width:100%;height:100%;object-fit:cover"></div>
    <div class="fluidImageOverlay" style="position:absolute;inset:0;background:rgba(10,34,48,.5);opacity:0"></div>
  </div>
</section></main></body></html>`;

test('a photo clipped by its card has the card\'s corners; an invisible overlay is not a painted part', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    await p.setContent(DESIGN); await p.waitForTimeout(100);
    const { sections: [d] } = await p.evaluate(measureSections, {});
    const ph = d.photos.find((x) => x.r - x.l > 300);
    assert.ok(ph, 'the card photo is measured');
    assert.ok(ph.rad >= 14 && ph.rad <= 16, `the photo shows the card's 16px corners (old code: 0), got ${ph.rad}`);
    await p.setContent(BUILT); await p.waitForTimeout(100);
    const { sections: [b] } = await p.evaluate(measureSections, { built: true });
    assert.deepEqual(b.corners ?? [], [], `no square part past the panel's corners (old code: the opacity-0 overlay, ${JSON.stringify(b.corners)})`);
    // 3. a photo scaled 1.35 inside its clipping frame (the design's s5 brain): the media counts as far as it shows
    await p.setContent(`<html><body style="margin:0"><main><section style="position:relative;height:700px;background:#0E2A3B">
      <div style="position:absolute;left:600px;top:112px;width:493px;height:493px;border-radius:16px;overflow:hidden"><img src="${IMG}" style="width:100%;height:100%;object-fit:cover;transform:scale(1.35)"></div>
      <p style="position:absolute;left:40px;top:200px;margin:0;color:#fff;font:18px Arial">Discover cellular research.</p></section></main></body></html>`);
    await p.waitForTimeout(100);
    const { sections: [z] } = await p.evaluate(measureSections, {});
    const m = z.media.find((x) => x.r - x.l > 300);
    assert.deepEqual([m.t, m.b, m.l, m.r], [112, 605, 600, 1093], `the frame, not the scaled picture (old code: y 27..690), got ${JSON.stringify(m)}`);
  } finally { await browser.close(); }
});

// 4. the same words twice on both pages (a hero BUTTON "Services & Therapies" and the in-page menu's link 130px under it;
//    the built hero 92px lower under the overlaid header): the copies pair in reading order, not by the nearest copy
//    (old code: the built button was paired with the design's menu link: ALIGN / WRAP / TEXT SIZE / LINK COLOUR items)
test('repeated words pair in reading order', async () => {
  const { textPairs } = await import('../squarespace/design-match.mjs');
  const d = { texts: [{ k: 'services and therapies', t: 599, b: 619, l: 385, r: 561, id: 'd-button' }, { k: 'services and therapies', t: 728, b: 747, l: 263, r: 414, id: 'd-menu' }] };
  const b = { texts: [{ k: 'services and therapies', t: 691, b: 711, l: 385, r: 561, id: 'b-button' }, { k: 'services and therapies', t: 829, b: 848, l: 263, r: 414, id: 'b-menu' }] };
  const got = textPairs(d, b).map(([x, y]) => `${x.id}=${y.id}`).sort();
  assert.deepEqual(got, ['d-button=b-button', 'd-menu=b-menu'], `old code: ${got}`);
});

