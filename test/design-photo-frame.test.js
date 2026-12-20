// A PHOTO FRAME wholly covered by its own photo (15 Dec 2026): the design's <div class="img" style="background:white">
// round an object-fit:cover <img> was measured as a SHAPE, so the drawing kept a hidden shape exactly under the photo
// and the live check refused the page ("shape and image on the same place (stacked)"). Neutral made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const PIC = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#336"/></svg>');

test('measure (real Chrome): a frame its photo covers is no shape; a frame with a visible edge stays', async () => {
  const { measureElements } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<body style="margin:0;background:#EEE"><section style="padding:80px">
      <div style="width:400px;height:200px;background:#FFF;overflow:hidden;border-radius:12px"><img src="${PIC}" style="width:100%;height:100%;object-fit:cover;display:block"></div>
      <div style="width:400px;height:200px;background:#FFF;padding:20px;margin-top:40px"><img src="${PIC}" style="width:100%;height:100%;object-fit:cover;display:block"></div>
    </section></body>`);
    const m = await p.evaluate(measureElements);
    const els = m.sections[0].els;
    assert.equal(els.filter((x) => x.kind === 'image').length, 2);
    const shapes = els.filter((x) => x.kind === 'shape');
    assert.equal(shapes.length, 1, `only the frame with a white edge is a shape: ${JSON.stringify(shapes.map((s) => [s.w, s.h]))}`);
    assert.equal(shapes[0].w, 440);
  } finally {
    await b.close();
  }
});
