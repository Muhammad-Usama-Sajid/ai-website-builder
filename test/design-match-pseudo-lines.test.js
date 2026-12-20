// design-match.mjs measureSections(): a thin bar drawn by ::before / ::after is a LINE (1 Dec 2026, Wellness
// Locations & Telehealth). The design draws its location cards' 4px top bars as ".lc-loc::before"; the old measure
// saw only real elements and borders, so the built bar (a real code-block div) was paired with the next design line
// (a plum "Get Directions" underline) and the gate showed a false "LINE COLOUR ... copper, the design's plum".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections, lineColourItems } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const PAGE = `<html><body style="margin:0"><main><section style="position:relative;padding:40px">
  <style>.card{position:relative;width:300px;height:200px;border:1px solid rgba(14,42,59,.12);border-radius:16px;overflow:hidden;margin-bottom:60px}
  .card::before{content:"";position:absolute;left:0;right:0;top:0;height:4px;background:#BF602E}
  .soon::before{background:#6A3D6F}
  .link{display:inline-block;width:120px;border-bottom:1px solid #6A3D6F;color:#6A3D6F}</style>
  <div class="card"><p>Warwick</p></div><a class="link">Get Directions</a>
  <div class="card soon"><p>Woburn</p></div>
</section></main></body></html>`;

test('a card top bar drawn by ::before is measured as a line with its colour', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 800, height: 900 } });
    await p.setContent(PAGE);
    const { sections } = await p.evaluate(measureSections, { built: false });
    const lines = sections[0].lines;
    const copper = lines.filter((x) => x.c.r === 191 && x.c.g === 96 && x.r - x.l === 300 && x.b - x.t === 4);
    const plum = lines.filter((x) => x.c.r === 106 && x.c.g === 61 && x.r - x.l === 300 && x.b - x.t === 4);
    assert.equal(copper.length, 1, `the copper ::before bar (old code: none) ${JSON.stringify(lines)}`);
    assert.equal(plum.length, 1, 'the plum ::before bar of the "soon" card');
    assert.equal(copper[0].t, 41, 'at the card top (section padding 40 + border 1)');
    // a built copper bar at the same place now pairs with the design's copper bar: no LINE COLOUR item
    const built = { h: sections[0].h, lines: [{ ...copper[0], t: copper[0].t + 3, b: copper[0].b + 3 }] };
    assert.deepEqual(lineColourItems(sections[0], built, 'S2 "x"', 390), []);
  } finally { await browser.close(); }
});
