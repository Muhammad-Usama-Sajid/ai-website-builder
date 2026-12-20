// design-match.mjs measureSections(): a NATIVE SHAPE 1px tall (svg.sqs-shape, painted by its path fill) is a LINE
// (2 Dec 2026, Wellness Research & Education s3-s5: the review sheet listed every topic-row line as "not on the page";
// the old measure took lines only from CSS backgrounds / borders, never from a shape's svg).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const PAGE = `<html><body style="margin:0"><main><section data-section-id="s3" style="position:relative;height:500px">
  <h4 style="position:absolute;top:100px;left:40px;margin:0">Row title</h4>
  <div style="position:absolute;top:388px;left:40px;width:700px;height:1px">
    <svg class="sqs-shape" width="700" height="1" viewBox="0 0 700 1" preserveAspectRatio="none" style="display:block"><path d="M0 0H700V1H0Z" style="fill:rgba(14,42,59,.12)"/></svg>
  </div>
</section></main></body></html>`;

const RECT = PAGE.replace('<path d="M0 0H700V1H0Z" style="fill:rgba(14,42,59,.12)"/>', '<rect width="700" height="1" style="fill:rgba(14,42,59,.12)"/>');
test('a native 1px RECTANGLE shape (Squarespace draws it with a <rect>) is a line too', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 800, height: 900 } });
    await p.setContent(RECT);
    const { sections } = await p.evaluate(measureSections, { built: true });
    assert.ok(sections[0].lines.some((x) => x.t >= 387 && x.t <= 389 && Math.abs(x.c.a - 0.12) < 0.02), JSON.stringify(sections[0].lines));
  } finally { await browser.close(); }
});
test('a native 1px shape is measured as a line with its colour', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 800, height: 900 } });
    await p.setContent(PAGE);
    const { sections } = await p.evaluate(measureSections, { built: true });
    const ln = sections[0].lines.find((x) => x.t >= 387 && x.t <= 389);
    assert.ok(ln, `the line at 388 is measured (old code: none): ${JSON.stringify(sections[0].lines)}`);
    assert.ok(ln.r - ln.l >= 699 && Math.abs(ln.c.a - 0.12) < 0.02, JSON.stringify(ln));
  } finally { await browser.close(); }
});
