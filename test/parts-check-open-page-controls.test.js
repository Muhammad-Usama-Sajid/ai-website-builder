// parts-check.mjs openAllControls(): the built page's OWN row controls (a code <button aria-expanded> that shows the
// row's hidden native blocks) are tapped open before the texts are counted (2 Dec 2026, Wellness Research & Education
// s3-s5: the design's closed <details> were opened, the built rows stayed closed, and the gate listed 24 "PARTS TEXT
// MISSING" for study texts that a visitor sees with one tap). The old code only opened <details> and Squarespace's
// native accordion, so the hidden text was not in the inventory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { openAllControls, inventory } from '../squarespace/parts-check.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const PAGE = `<html><body style="margin:0"><main><section data-section-id="s3" style="padding:40px">
  <h4>Topic row title</h4>
  <button aria-expanded="false" onclick="this.setAttribute('aria-expanded','true');document.getElementById('b').style.display='block'">+</button>
  <div id="b" style="display:none"><p>Hidden study text a visitor sees after one tap.</p></div>
</section></main></body></html>`;

test('a closed row control of the built page is tapped open, so its text is counted', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 800, height: 900 } });
    await p.setContent(PAGE);
    await openAllControls(p);
    const inv = await p.evaluate(inventory);
    const texts = inv.texts.map((t) => t.t ?? t.text ?? JSON.stringify(t)).join(' | ');
    assert.match(texts, /Hidden study text/i, `the row's text is in the inventory: ${texts}`);
  } finally { await browser.close(); }
});
