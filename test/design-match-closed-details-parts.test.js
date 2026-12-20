// design-match.mjs measureSections(): a BOX inside a CLOSED <details> is not shown, so it is not measured (2 Dec 2026,
// Wellness Research & Education s3-s5). The design's topic rows are <details>; the study box (.find, a white bordered
// box) of a closed row still gets boxes in Chrome, and the old measure counted it: the gate asked for "SPACE BOTTOM
// design -50px" (1440) / -217px (390), places no built page can have. The box of an OPEN details is measured.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const box = 'display:block;margin-top:18px;padding:18px;background:#fff;border:1px solid rgba(14,42,59,.12);border-radius:12px';
const PAGE = `<html><body style="margin:0;background:#EEF0EA"><main><section style="position:relative;padding:40px;height:400px;overflow:hidden">
  <details open><summary>Open row</summary><div><p style="${box}">Open study box.</p></div></details>
  <details><summary>Closed row</summary><div style="height:900px"><p style="${box};margin-top:500px">Closed study box.</p></div></details>
</section></main></body></html>`;

test('a box in a closed <details> is not measured; the box of an open <details> is', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 800, height: 900 } });
    await p.setContent(PAGE);
    const { sections } = await p.evaluate(measureSections, { built: false });
    const boxes = sections[0].boxes;
    assert.ok(boxes.some((b) => b.t < 200), `the open row's box is measured: ${JSON.stringify(boxes)}`);
    assert.ok(!boxes.some((b) => b.t > 400), `the closed row's box is not measured (old code: it was): ${JSON.stringify(boxes)}`);
  } finally { await browser.close(); }
});
