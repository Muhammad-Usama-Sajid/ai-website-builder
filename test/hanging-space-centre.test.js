// 19 Dec 2026 (samleedesign Home, phone): the gate said 4 centred texts sat 3-5px right of the middle ("its middle 200px,
// design 195px"), but they were centred. Squarespace text is white-space: pre-wrap: the space at the end of a wrapped
// line hangs past the line's right edge as its own box, and the measure counted that empty box as part of the text.
// Now a box that is only a whitespace run is left out (scripts/design-grid-match.mjs measureElements).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements } from '../scripts/design-grid-match.mjs';

test('(real Chrome) a centred pre-wrap text that wraps after a space keeps its true middle (old code: +5px right)', async () => {
  const html = `<body style="margin:0"><section style="position:relative;width:390px">
<p style="width:342px;margin:0 0 0 24px;text-align:center;font:46px Georgia;white-space:pre-wrap">Four rituals, one house call</p>
</section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 900 } })).newPage();
    await p.setContent(html);
    const els = (await p.evaluate(measureElements)).sections[0].els;
    const t = els.find((e) => e.kind === 'text');
    assert.ok(t, `the text is measured: ${JSON.stringify(els)}`);
    assert.ok(Math.abs(t.x + t.w / 2 - 195) <= 1, `middle ${t.x + t.w / 2}, expected 195`);
  } finally { await b.close(); }
});

test('(real Chrome) the real grid-page heading (hanging space INSIDE the line box, before an <em>) keeps its true middle', async () => {
  // Bodoni-like web font case: Chrome gave ONE box for "Four rituals, one " incl. its hanging space (58-341, middle 199.5)
  const html = `<body style="margin:0"><section style="position:relative;width:390px">
<h2 style="width:342px;margin:0 0 0 24px;text-align:center;font:400 46px 'Times New Roman';line-height:1.14;white-space:pre-wrap">Hold your date in <em><span style="color:#41594A">three steps</span></em></h2>
</section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 900 } })).newPage();
    await p.setContent(html);
    const ink = await p.evaluate(() => { const h = document.querySelector('h2'); const t = h.firstChild; const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, t.data.trimEnd().length); const a = r.getBoundingClientRect(); const e = h.querySelector('em').getBoundingClientRect(); return { l: Math.min(a.left, e.left), r: Math.max(a.right, e.right) }; });
    const els = (await p.evaluate(measureElements)).sections[0].els;
    const t = els.find((e) => e.kind === 'text');
    assert.ok(t, `the text is measured: ${JSON.stringify(els)}`);
    assert.ok(Math.abs(t.x + t.w / 2 - (ink.l + ink.r) / 2) <= 1, `middle ${t.x + t.w / 2}, the ink's middle ${(ink.l + ink.r) / 2}`);
  } finally { await b.close(); }
});
