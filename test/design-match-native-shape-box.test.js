// design-match.mjs measureSections(): a NATIVE SHAPE (svg.sqs-shape, painted by its svg fill, no CSS background) is a
// box of the section's content, also when it is a 1px line (2 Dec 2026, Wellness Research & Education s3-s5: the
// topic rows' lines are native 1px shapes like the design's <details> border lines; the old measure did not count them
// and the gate measured the space under the last row TITLE: "SPACE BOTTOM design 112px, built 144px" for a section
// that ends 112.5px under its last line, like the design).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections, contentEdges } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const PAGE = `<html><body style="margin:0"><main><section data-section-id="s3" style="position:relative;height:500px;overflow:hidden">
  <div class="fluid-engine"><h4 style="position:absolute;top:100px;left:40px;margin:0;font:28px/35px serif">Last row title</h4>
  <div class="sqs-block shape-block" style="position:absolute;top:388px;left:40px;width:700px;height:1px">
    <svg class="sqs-shape" width="700" height="1" viewBox="0 0 700 1" preserveAspectRatio="none" style="display:block"><path d="M0 0H700V1H0Z" fill="rgba(14,42,59,.12)"/></svg>
  </div></div>
</section></main></body></html>`;

test('a native 1px shape counts as content: the space under the last block is measured from the line', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 800, height: 900 } });
    await p.setContent(PAGE);
    const { sections } = await p.evaluate(measureSections, { built: true });
    const e = contentEdges(sections[0]);
    assert.ok(Math.abs(e.bottom - 111) <= 1, `space under the last block = 500 - 389 (old code: 500 - the title's bottom, ~365): ${JSON.stringify(e)}`);
  } finally { await browser.close(); }
});
