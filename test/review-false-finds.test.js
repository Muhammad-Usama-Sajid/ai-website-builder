// PLAN step 7 (owner 14 Dec 2026: "I never asked for a 100% match with the design"; the review must stop crying wolf).
// Neutral pages, no site data. Each test fails on the old review-page.mjs:
//  1. a native numbered list styled by a site-wide CSS part (numbers by li > *:first-child::before counter(), rules by
//     li + li border-top in color-mix(): alexmorgan Services s2 / s4): the old sheet said every number and rule was
//     "not on the page" (MISSING); cssListParts / mergeCssListParts did not exist
//  2. the grid redraw draws default link underlines; the approved free design had none: the old sheet said "underline
//     missing" (takeFreeUnderlines did not exist)
//  3. an anchor whose smooth scroll starts late (2.2 s, a busy phone page: orla In Sync 390): the old tap measured
//     after a fixed 1.5 s, before the scroll, and the NEXT anchor was measured at the first one's target
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { measureSections } from '../squarespace/design-match.mjs';
import * as RP from '../squarespace/review-page.mjs';

const LIST_CSS = `body{margin:0;font:17px/1.6 Arial} section{padding:40px}
  ol[data-rte-list]{padding-left:0;margin:0;counter-reset:rte-list;list-style:none}
  ol[data-rte-list] li{position:relative;margin:0;padding:24px 0 24px 52px;counter-increment:rte-list;color:#0b1b2e}
  ol[data-rte-list] li+li{border-top:1px solid color-mix(in srgb,currentColor 14%,transparent)}
  ol[data-rte-list] li>*{margin:0}
  ol[data-rte-list] li>*:first-child::before{content:counter(rte-list);position:absolute;left:0;top:19px;width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#0070b8;color:#fff}`;
const ITEMS = ['Plan', 'Film', 'Edit', 'Post'];

test('a list whose numbers and rules come from site-wide CSS is read: no MISSING numbers or lines (old: 4 + 3 MISSING)', async () => {
  assert.equal(typeof RP.cssListParts, 'function', 'the old review had no reader for CSS-drawn list parts');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const t = await b.newPage(); await t.setViewportSize({ width: 1440, height: 900 });
    // the BUILT page: a native list with the site's number circles part
    await t.setContent(`<style>${LIST_CSS}</style><section data-section-id="a"><div class="sqs-html-content"><ol data-rte-list="default">${ITEMS.map((x) => `<li><p>${x} the work</p></li>`).join('')}</ol></div></section>`);
    const B = await t.evaluate(measureSections, { built: true, allLines: true });
    const before = B.sections[0];
    assert.ok(!before.texts.some((x) => x.k === '3'), 'the measure alone does not see a ::before number (the old fault)');
    const added = RP.mergeCssListParts(B.sections, await t.evaluate(RP.cssListParts, { built: true }));
    assert.equal(added.texts, 4); assert.equal(added.lines, 3);
    const n3 = B.sections[0].texts.find((x) => x.k === '3');
    assert.ok(n3 && n3.fs === 17 && n3.ta === 'center', JSON.stringify(n3));
    const ln = B.sections[0].lines[0]; assert.ok(ln.c && ln.c.a > 0.1 && ln.c.a < 0.2 && ln.r - ln.l > 1000, JSON.stringify(ln));
    // the DESIGN: the same numbers as real texts in circles, the same rules as 1px borders
    await t.setContent(`<style>body{margin:0;font:17px/1.6 Arial} section{padding:40px} .p{position:relative;padding:24px 0 24px 52px} .p+.p{border-top:1px solid #dcdfe3} .n{position:absolute;left:0;top:19px;width:34px;height:34px;border-radius:50%;background:#0070b8;color:#fff;display:flex;align-items:center;justify-content:center} p{margin:0}</style>
      <section>${ITEMS.map((x, i) => `<div class="p"><span class="n">${i + 1}</span><p>${x} the work</p></div>`).join('')}</section>`);
    const D = await t.evaluate(measureSections, { built: false, allLines: true });
    const rows = [...RP.textRows(D.sections[0], B.sections[0]), ...RP.lineRows(D.sections[0], B.sections[0], 1440)];
    assert.deepEqual(rows.filter((r) => r.off === 'MISSING').map((r) => r.what), []);
    assert.ok(rows.some((r) => r.kind === 'text' && /text "3"/.test(r.what) && !r.off), 'the number 3 is compared, and matches');
  } finally { await b.close(); }
});

test('a rule already measured is not added twice; a number already a text is not added twice', () => {
  const sec = { texts: [{ k: '1', t: 10, b: 30, l: 100, r: 110 }], lines: [{ t: 50, b: 51, l: 100, r: 900 }] };
  const n = RP.mergeCssListParts([sec], [{ texts: [{ k: '1', t: 12, b: 32, l: 101, r: 111 }, { k: '2', t: 80, b: 100, l: 100, r: 110 }], lines: [{ t: 50, b: 51, l: 101, r: 899 }, { t: 120, b: 121, l: 100, r: 900 }] }]);
  assert.deepEqual(n, { texts: 1, lines: 1 });
  assert.deepEqual(sec.texts.map((x) => x.k), ['1', '2']);
});

test('link underlines come from the approved free design, not the redraw (old: "underline missing" on right links)', () => {
  assert.equal(typeof RP.takeFreeUnderlines, 'function', 'the old review read underlines from the drawing only');
  const link = (ul) => ({ k: 'social media management', text: 'Social Media Management', ul, c: { r: 11, g: 27, b: 46, a: 1 }, ulc: ul ? { r: 11, g: 27, b: 46, a: 1 } : null, ...(ul ? { us: { kind: 'text', l: 100, r: 300, tl: 100, cr: 300 } } : {}) });
  const D = [{ links: [link(true)], texts: [{ k: 'social media management', ul: true }] }];
  const F = [{ links: [link(false)], texts: [{ k: 'social media management', ul: false }] }];
  const B = { links: [link(false)], texts: [] };
  assert.match(RP.linkRows(D[0], B)[0].off, /underline missing/, 'the drawing alone gives the false line');
  assert.equal(RP.takeFreeUnderlines(D, F), 2);
  assert.equal(RP.linkRows(D[0], B)[0].off, null);
  // a link the free design does not have keeps the drawing's look
  const D2 = [{ links: [{ ...link(true), k: 'other' }] }];
  assert.equal(RP.takeFreeUnderlines(D2, F), 0); assert.equal(D2[0].links[0].ul, true);
  // a line only the free design draws (a bordered text link the redraw made a Tertiary button) is not added
  const D3 = [{ links: [link(false)] }]; const F3 = [{ links: [link(true)] }];
  assert.equal(RP.takeFreeUnderlines(D3, F3), 0); assert.equal(D3[0].links[0].ul, false);
});

test('an anchor whose smooth scroll starts after 2.2 s is followed, and the next anchor is not measured at its place', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const t = await b.newPage(); await t.setViewportSize({ width: 390, height: 800 });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anchor-late-')); const file = path.join(dir, 'p.html');
    fs.writeFileSync(file, `<!doctype html><body style="margin:0"><section style="height:1500px"><a id="a1" href="#share" style="display:block;height:50px">SHARE</a><a id="a2" href="#stories" style="display:block;height:50px">STORIES</a></section><section id="stories" style="height:1500px">x</section><section id="share" style="height:1500px">y</section>
      <script>for (const a of document.querySelectorAll('a')) a.addEventListener('click', (e) => { e.preventDefault(); const id = a.getAttribute('href').slice(1); setTimeout(() => document.getElementById(id).scrollIntoView({ behavior: 'smooth' }), a.id === 'a1' ? 2200 : 300); });</script></body>`);
    await t.goto(pathToFileURL(file).href);
    const { anchors } = await t.evaluate(RP.clickables, { built: false });
    const r1 = await t.evaluate(RP.tapAnchor, { i: anchors[0].i, built: false });
    const r2 = await t.evaluate(RP.tapAnchor, { i: anchors[1].i, built: false });
    assert.equal(r1.sec, 2); assert.ok(Math.abs(r1.top) <= 2, `#share: ${JSON.stringify(r1)}`);
    assert.equal(r2.sec, 1); assert.ok(Math.abs(r2.top) <= 2, `#stories: ${JSON.stringify(r2)}`);
  } finally { await b.close(); }
});
