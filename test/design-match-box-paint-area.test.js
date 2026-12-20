// design-match.mjs measureSections(): a box is measured where it PAINTS (2 Dec 2026, Wellness FDA s5 at 390). The
// native FAQ list draws its top line as a background clipped to its content box, inside the padding that places it
// (22-368px, like the design's list). Its border box is the full width; with every answer open it covered 0.90 of the
// section, the old measure dropped it as a "background" (cover >= 0.85) and the gate measured the space under the last
// ANSWER TEXT (ACCORDION OPEN SPACE BOTTOM "design 72px, built 105px"). A real section background stays left out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const PAGE = `<html><body style="margin:0"><main>
<section style="position:relative;height:1000px">
  <div id="list" style="position:absolute;left:0;right:0;top:20px;height:940px;padding:10px 22px 0 22px;box-sizing:border-box;
    background-image:linear-gradient(#123,#123);background-repeat:no-repeat;background-size:100% 1px;background-origin:content-box;background-clip:content-box">
    <p style="margin:0">Question one, open answer text.</p></div>
</section>
<section style="position:relative;height:1000px">
  <div style="position:absolute;inset:0;background:#eee"></div><p style="position:relative;margin:0">Band text.</p>
</section></main></body></html>`;

test('a box clipped to its content box is measured at its content box; a full background is still left out', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await p.setContent(PAGE);
    const { sections } = await p.evaluate(measureSections, { built: false });
    const box = sections[0].boxes.find((b) => b.t === 30);
    assert.ok(box, `the list box is measured at its painted area (old code: dropped, cover 0.94): ${JSON.stringify(sections[0].boxes)}`);
    assert.equal(box.l, 22); assert.equal(box.r, 368); assert.equal(box.b, 960);
    assert.ok(!sections[1].boxes.some((b) => b.b - b.t >= 900), 'a full-section background is not a box');
  } finally { await browser.close(); }
});

// 2 Dec 2026 (Wellness FDA s5, review-page.mjs sheet "line x22-368 at y248 ... OFF MISSING"): the FAQ list's top line is
// drawn as a one-colour background (native-component-css.mjs); the measure saw no line, the design's border-top line was
// "not on the page". Now it is a line at its painted place (content box), with its colour.
test('a thin one-colour background line is measured as a line', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await p.setContent(PAGE);
    const { sections } = await p.evaluate(measureSections, { built: false });
    const ln = (sections[0].lines ?? []).find((x) => x.t === 30);
    assert.ok(ln, `the background line is measured (old code: no line): ${JSON.stringify(sections[0].lines)}`);
    assert.deepEqual([ln.b, ln.l, ln.r], [31, 22, 368]);
    assert.equal(ln.c.a, 1);
  } finally { await browser.close(); }
});
