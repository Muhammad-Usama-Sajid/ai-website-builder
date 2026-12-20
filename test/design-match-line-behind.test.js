// design-match.mjs measureSections(): each line keeps the colour BEHIND it (13 Dec 2026, a dark band whose colour is a
// SIBLING layer, as Squarespace's .section-background, while the section element itself is light): the old measure
// took the parents' colour (light), so a see-through theme line on the dark band was judged over light = OFF.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const PAGE = `<html><body style="margin:0;background:#fff"><main>
<section style="position:relative;height:500px;background:#eef4fa">
  <div class="section-background" style="position:absolute;inset:0;background:#0b1b2e"></div>
  <div style="position:relative;padding:100px 40px"><div><hr style="border:0;height:1px;width:400px;margin:0;background:rgba(40,170,230,.35)"></div></div>
</section></main></body></html>`;

test('a line on a sibling-painted dark band is measured with the dark colour behind it', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(PAGE);
    const { sections } = await p.evaluate(measureSections, { built: false });
    const ln = sections[0].lines.find((l) => l.r - l.l === 400);
    assert.ok(ln, JSON.stringify(sections[0].lines));
    assert.deepEqual(ln.u, { r: 11, g: 27, b: 46, a: 1 });
  } finally { await browser.close(); }
});
