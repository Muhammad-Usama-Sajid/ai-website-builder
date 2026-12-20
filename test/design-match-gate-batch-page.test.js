// THE GATE BATCH (2 Dec 2026): the page measures behind the new checks, in a real headless Chrome. A built-like page
// (sections with data-section-id, .fe-block / .sqs-block-code) holds every case the reviewers found: a code-block rule
// with :has() inside :has() (dropped by the browser), a link line under the words AND the arrow next to a text
// underline under the words only, a quote bar, a band 4px into the next section, a link to #story 228px into its
// section, an accordion button that opens but does not close again. Fails on the code before the batch (none of these
// were measured: no dropped / us / vbars / fills / spill / anchors / ctl, no control helpers).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections, toggleBuiltControls, stillOpenControls, openDesignControls } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const ARROW = '<svg width="14" height="14" viewBox="0 0 14 14"><path d="M1 7h12M8 2l5 5-5 5" stroke="#6A3D6F" fill="none"/></svg>';
const PAGE = `<html><body style="margin:0;font:16px Arial"><main>
<section data-section-id="a" style="position:relative;height:400px;background:#fff">
  <div class="fe-block" style="position:absolute;left:40px;top:40px"><div class="sqs-block-code"><div class="sqs-code-container">
    <style>.cardx:has(.ph:has(img)):hover img{transform:scale(1.04)} .ok:hover{opacity:.9} @media (max-width:600px){.p:has(.q:has(.r)){color:red}}</style>
    <div class="cardx ok">x</div></div></div></div>
  <p style="position:absolute;left:40px;top:120px;margin:0"><a id="l1" href="/x" style="display:inline-flex;gap:8px;align-items:center;border-bottom:1px solid #6A3D6F;padding-bottom:3px;color:#6A3D6F;text-decoration:none">Book Warwick ${ARROW}</a></p>
  <p style="position:absolute;left:40px;top:180px;margin:0"><a id="l2" href="/y" style="color:#6A3D6F;text-decoration:underline">Get Directions</a> ${ARROW}</p>
  <div style="position:absolute;left:40px;top:240px;width:3px;height:110px;background:#BF602E"></div>
  <p style="position:absolute;left:70px;top:244px;width:300px;margin:0;line-height:24px">A quote of four lines that keeps going on and on so it wraps a few times here.</p>
  <a href="#story" style="position:absolute;left:600px;top:40px">Read my story</a>
  <div style="position:absolute;left:0;top:380px;width:800px;height:24px;background:rgba(14,42,59,.22)"></div>
</section>
<section data-section-id="b" style="position:relative;height:500px">
  <div style="height:228px"></div><div id="story" style="height:2px;background:#BF602E;width:200px"></div>
  <div class="sqs-block-accordion"><button aria-expanded="false" aria-controls="p1" id="b1" onclick="if(this.getAttribute('aria-expanded')==='false'){this.setAttribute('aria-expanded','true');document.getElementById('p1').style.height='120px'}">Read My Full Story</button>
  <div id="p1" style="height:0;overflow:hidden">I grew up in a small town.</div></div>
</section></main></body></html>`;

test('the built page measures: dropped CSS, link line spans, quote bar, spill, anchors, controls', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1000, height: 900 } });
    await p.setContent(PAGE);
    const { sections: [a, b] } = await p.evaluate(measureSections, { built: true });
    const code = a.code.find((x) => x.code);
    assert.deepEqual(code.dropped?.length, 2, `the nested :has() rules, also inside @media (${JSON.stringify(code.dropped)})`);
    assert.match(code.dropped[0], /cardx:has\(\.ph:has\(img\)\)/);
    const book = a.links.find((x) => x.k === 'book warwick'); const dir = a.links.find((x) => x.k === 'get directions');
    assert.equal(book.us.kind, 'border'); assert.ok(book.us.r >= book.us.cr - 1, `the line runs under the arrow (${JSON.stringify(book.us)})`);
    assert.ok(book.us.y - book.us.tb >= 2 && book.us.y - book.us.tb <= 6, 'about 3px under the words');
    assert.equal(dir.us.kind, 'text'); assert.ok(dir.us.r < dir.us.cr || dir.us.cr === dir.us.r, 'a text underline: under the words only');
    assert.ok(a.vbars.some((x) => x.r - x.l === 3 && x.b - x.t === 110), `the quote bar (${JSON.stringify(a.vbars)})`);
    assert.ok(a.spill.some((x) => x.edge === 'bottom' && x.out >= 3.5 && x.kind === 'box'), `the band 4px into the next section (${JSON.stringify(a.spill)})`);
    assert.ok(a.fills.some((x) => x.c && Math.abs(x.c.a - 0.22) < 0.01), 'the band is a fill with its colour');
    assert.deepEqual(a.anchors.map((x) => [x.id, x.found, x.tsi, x.off]), [['story', true, 1, 228]]);
    assert.equal(b.ctl, 1);
    // the controls: open by a tap, a second tap does not close (the About phone fault)
    assert.deepEqual(await p.evaluate(toggleBuiltControls, 'open'), ['Read My Full Story']);
    assert.equal(await p.evaluate(() => document.getElementById('p1').getBoundingClientRect().height), 120);
    await p.evaluate(toggleBuiltControls, 'close');
    assert.deepEqual(await p.evaluate(stillOpenControls), ['Read My Full Story']);
    // the design side: every <details> opened
    await p.setContent('<section><details><summary>Read</summary><p>Hidden text</p></details></section>');
    await p.evaluate(openDesignControls);
    assert.equal(await p.evaluate(() => document.querySelector('details').open), true);
  } finally { await browser.close(); }
});
