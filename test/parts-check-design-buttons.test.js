// parts-check.mjs openAllControls(): the DESIGN page's own toggle buttons are opened too. 2 Dec 2026 (Wellness Healthy
// Aging): the design's category cards are <button aria-expanded> that show a panel (no <details>); only the BUILT
// page's controls were tapped open, so the design's panels 2 and 3 stayed closed and their italic headings were
// mis-paired ("italic only on the built page"). Fails on the old code: the panel stays hidden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { openAllControls } from '../squarespace/parts-check.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

test('a closed design category button is opened; header / menu buttons are left alone', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await p.setContent(`<html><body><header><button id="menu" aria-expanded="false" aria-controls="m">Menu</button><div id="m" hidden>menu</div></header>
      <main><section class="dir"><button class="cat" aria-expanded="false" aria-controls="p2">Neurodevelopmental Research</button>
      <div id="p2" hidden><h3><i>Neurodevelopmental Research</i></h3></div></section></main>
      <script>document.querySelectorAll('button').forEach(function (b) { b.addEventListener('click', function () { var o = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', o ? 'true' : 'false'); document.getElementById(b.getAttribute('aria-controls')).hidden = !o; }); });</script></body></html>`);
    await openAllControls(p);
    assert.equal(await p.evaluate(() => document.getElementById('p2').hidden), false, 'the design panel opens');
    assert.equal(await p.evaluate(() => document.getElementById('m').hidden), true, 'the header menu stays closed');
  } finally { await browser.close(); }
});
