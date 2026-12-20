// 19 Dec 2026 (samleedesign Book, FAQ): the design's accordion box ".acc" (the parent of its <details>) has a
// border-top. measureElements skipped the borders INSIDE the accordion (details, its dividers) but measured the box's
// own border-top as a loose LINE, so the starter drew a separate line block, which then ran through the first question
// ("LINE OVER TEXT"), and the built accordion drew its top line twice. The accordion's own lines belong to the native
// accordion (its look kit part draws them): the box border is no line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements } from '../scripts/design-grid-match.mjs';

test('(real Chrome) the border-top of an accordion box (2+ <details>) is not a loose line; a plain bordered box still is', async () => {
  const html = `<body style="margin:0"><section style="position:relative;padding:80px 100px">
<div class="acc" style="max-width:860px;margin:0 auto;border-top:1px solid #0F3B2E">
<details style="border-bottom:1px solid #0F3B2E"><summary>Do you come to me?</summary><p>Yes.</p></details>
<details style="border-bottom:1px solid #0F3B2E"><summary>How do I hold my date?</summary><p>Pay the deposit.</p></details></div>
<div class="note" style="margin-top:40px;width:400px;border-top:1px solid #0F3B2E"><p>A plain box with a top line.</p></div>
</section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html);
    const acc = await p.evaluate(() => { const r = document.querySelector('.acc').getBoundingClientRect(); return { y: Math.round(r.top), w: Math.round(r.width) }; });
    const lines = (await p.evaluate(measureElements)).sections[0].els.filter((e) => e.kind === 'line');
    assert.ok(!lines.some((l) => l.w === acc.w && Math.abs(l.y - acc.y) <= 2), `no loose line on the accordion box's top (old code: one): ${JSON.stringify(lines)}`);
    assert.ok(lines.some((l) => l.w === 400), `the plain box's top line is still measured: ${JSON.stringify(lines)}`);
  } finally { await b.close(); }
});
