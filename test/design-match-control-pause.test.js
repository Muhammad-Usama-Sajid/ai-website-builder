// THE GATE TAPS PAGE CONTROLS ONE AT A TIME (2 Dec 2026, Wellness Joint s2): a Squarespace accordion ignores a tap while
// its last item still animates. The gate's toggleBuiltControls tapped all six items in one go, so ONE opened and the
// "ACCORDION OPEN" checks measured a page no visitor sees (design 1772px, built 1258px). Now it pauses after each tap.
// Fails on the old code: the old loop opens 1 of the 3 buttons of this test page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { toggleBuiltControls } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

// three accordion buttons that ignore a tap while the last one still "animates" (300 ms), like Squarespace's
const PAGE = `<html><body><section data-section-id="s"><div class="sqs-block-accordion">
${[1, 2, 3].map((i) => `<button aria-expanded="false" id="b${i}">Item ${i}</button><div id="p${i}" style="height:0"></div>`).join('')}
</div></section><script>
let busy = false;
for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => {
  if (busy) return; busy = true; setTimeout(() => { busy = false; }, 300);
  const open = b.getAttribute('aria-expanded') === 'true'; b.setAttribute('aria-expanded', open ? 'false' : 'true');
});
</script></body></html>`;

test('the gate opens every accordion item of a Squarespace-like accordion (one tap at a time)', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage();
    await p.setContent(PAGE);
    assert.deepEqual(await p.evaluate(toggleBuiltControls, 'open'), ['Item 1', 'Item 2', 'Item 3']);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.getAttribute('aria-expanded'))), ['true', 'true', 'true']);
    await p.evaluate(toggleBuiltControls, 'close');
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.getAttribute('aria-expanded'))), ['false', 'false', 'false']);
  } finally { await browser.close(); }
});
