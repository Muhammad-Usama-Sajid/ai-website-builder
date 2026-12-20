// LINE BREAKS AT 1000 (owner 15 Dec 2026, rule F2): "Full checks at 1440 and 390. At 1000, check one thing only: does a
// text or button break onto a second line when it fits on one line at 1440? Nothing else at 1000."
// Before: the review looked at 1440 and 390 only; a label that wrapped on a laptop was never in the sheet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { lineBreakUnits, lineBreakRows, renderSheet, BREAK_WIDTH, reviewPage } from '../squarespace/review-page.mjs';

test('the review runs the line-break check at 1000 by default', () => {
  assert.equal(BREAK_WIDTH, 1000);
  assert.match(String(reviewPage), /breakWidth = BREAK_WIDTH/);
});

test('only a text / button that is ONE line at 1440 and 2+ lines at 1000 is OFF; a long text already on 3 lines is not', () => {
  const u = (key, kind, lines) => ({ key, kind, words: key, lines });
  const wide = { sections: [{ n: 2, units: [u('label', 'text', 1), u('long', 'text', 3), u('Start', 'button', 1), u('Go', 'button', 1)] }] };
  const narrow = { sections: [{ n: 2, units: [u('label', 'text', 2), u('long', 'text', 5), u('Start', 'button', 1), u('Go', 'button', 2)] }] };
  const r = lineBreakRows(wide, narrow);
  assert.deepEqual(r.map((s) => s.n), [2]);
  assert.deepEqual(r[0].rows.map((x) => [x.kind, x.what, x.built]), [['text', '"label"', '2 lines at 1000'], ['button', '"Go"', '2 lines at 1000']]);
  assert.ok(r[0].rows.every((x) => /LINE BREAK AT 1000/.test(x.off)));
  assert.deepEqual(lineBreakRows(wide, wide), [], 'nothing breaks = no line');
});

test('the sheet names the 1000 width as line breaks only', () => {
  const md = renderSheet({ page: 'p', url: 'u', designFile: 'd', mode: 'visitor', started: 's', seconds: 1, widths: [1440, 390, '1000 (line breaks only)'], code: null,
    blocks: [{ n: 1, label: 'line breaks only', width: 1000, rows: lineBreakRows({ sections: [{ n: 1, units: [{ key: 'a', kind: 'text', words: 'a', lines: 1 }] }] }, { sections: [{ n: 1, units: [{ key: 'a', kind: 'text', words: 'a', lines: 2 }] }] })[0].rows }], whole: [] });
  assert.match(md, /Widths 1440, 390, 1000 \(line breaks only\)/);
  assert.match(md, /OFF LINE BREAK AT 1000/);
});

test('in a real page: a label that fits at 1440 and wraps at 1000 is found; the header is left out', async () => {
  const html = `<html><body style="margin:0;font:20px sans-serif"><header><section data-section-id="h"><div class="sqs-block-html"><p>header words that also wrap at a small width ok</p></div></section></header>
    <section data-section-id="s1"><div class="sqs-block-html" style="width:60vw"><h2>Book a free call with our friendly team today</h2><p>short</p></div>
    <div class="sqs-block-button"><a class="sqs-block-button-element" style="display:inline-block;max-width:30vw">Start your journey with us now please</a></div></section></body></html>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } }); await p.setContent(html);
    const wide = await p.evaluate(lineBreakUnits);
    await p.setViewportSize({ width: 1000, height: 900 });
    const narrow = await p.evaluate(lineBreakUnits);
    assert.equal(wide.sections.length, 1, 'the header section is not read');
    const r = lineBreakRows(wide, narrow);
    assert.deepEqual(r[0].rows.map((x) => x.kind).sort(), ['button', 'text']);
    assert.ok(!r[0].rows.some((x) => /short/.test(x.what)));
  } finally { await b.close(); }
});
