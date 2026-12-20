// 19 Dec 2026 (samleedesign Book, section 2): three faults the drawing could never fix.
// (1) The design's rose card has an OFFSET gold frame drawn by ".card::after" with only a border. It was never measured,
//     so the drawing's frame shape took the card's place in the compare: "COLOUR fill: design #E8C4C0, grid none".
// (2) The 64px step circles, drawn on whole rows (bigger, a little to the side), had too little overlap and were
//     "MISSING shape 64x64" although they are there.
// (3) The number in its circle sits beside a title AND its text; Squarespace's paragraph space puts those lines
//     further apart, so the number's own line could never touch both: "JOINED '1' + 'pick your service'".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements, compareMeasures } from '../scripts/design-grid-match.mjs';

const design = `<body style="margin:0;font:16px sans-serif"><section style="position:relative;padding:80px 100px;height:600px">
<div style="display:grid;grid-template-columns:64px 1fr;gap:22px;align-items:center;width:400px">
 <div style="width:64px;height:64px;border-radius:50%;border:1px solid #C9A15A;display:grid;place-items:center;font-size:28px">1</div>
 <div><h3 style="margin:0;font-size:28px;line-height:1.3">Choose</h3><p style="margin:4px 0 0">Pick your service and your date.</p></div></div>
<div class="card" style="position:absolute;left:768px;top:156px;width:572px;height:397px;background:#E8C4C0">
 <style>.card::after{content:"";position:absolute;inset:-12px -12px 12px 12px;border:1px solid #C9A15A}</style>
 <p style="margin:60px 0 0;text-align:center">The Brightleaf calendar</p></div>
</section></body>`;
const grid = `<body style="margin:0;font:16px sans-serif"><section style="position:relative;padding:80px 100px;height:600px">
 <div style="position:absolute;left:118px;top:70px;width:91px;height:91px;border-radius:50%;border:1px solid #C9A15A;box-sizing:border-box"></div>
 <h3 style="position:absolute;left:157px;top:95px;margin:0;font-size:28px;line-height:1.3">1</h3>
 <div style="position:absolute;left:225px;top:64px;width:300px"><h3 style="margin:0;font-size:28px;line-height:1.3">Choose</h3><p style="margin:30px 0 0">Pick your service and your date.</p></div>
 <div style="position:absolute;left:768px;top:156px;width:572px;height:397px;background:#E8C4C0"><p style="margin:60px 0 0;text-align:center">The Brightleaf calendar</p></div>
 <div style="position:absolute;left:780px;top:144px;width:572px;height:397px;border:1px solid #C9A15A;box-sizing:border-box"></div>
</section></body>`;

test('(real Chrome) an offset ::after frame is a shape; step circles pair; a number in its circle joins title and text', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(design); const d = await p.evaluate(measureElements);
    await p.setContent(grid); const g = await p.evaluate(measureElements);
    const frames = d.sections[0].els.filter((e) => e.kind === 'shape' && !e.fill && e.stroke && e.w > 500);
    assert.equal(frames.length, 1, `the design's offset frame is measured (old code: none): ${JSON.stringify(d.sections[0].els.filter((e) => e.kind === 'shape'))}`);
    const out = compareMeasures(d, g, 1440);
    assert.ok(!out.some((l) => / COLOUR shape .* fill: design #E8C4C0, grid none/.test(l)), `the card pairs with the rose shape: ${out.join('\n')}`);
    assert.ok(!out.some((l) => / MISSING shape 64x64/.test(l)), `the circle is found: ${out.join('\n')}`);
    assert.ok(!out.some((l) => / JOINED text /.test(l)), `the number in its circle stays beside both lines: ${out.join('\n')}`);
  } finally { await b.close(); }
});
