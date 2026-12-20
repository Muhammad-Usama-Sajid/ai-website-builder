// Owner 8 Dec 2026 (Wellness Biologic "PRP", "BONE MARROW"): labels / tags that are pills in the approved design FAIL
// the check when the built page shows them as plain text. The mockups draw a tag the Squarespace way (Monospace <pre>
// in a text block with Background on) or as a painted round label, with no .pill class: the check never saw them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measurePage, pillItems } from '../scripts/design-vs-built.mjs';

const DESIGN = `<!doctype html><style>body{margin:0;font:16px sans-serif}
.sqs-background-enabled{background:#eee;border-radius:15px;display:inline-block;padding:0 14px}
.sqs-background-enabled pre{margin:0;line-height:30px}
.tag{display:inline-block;height:30px;line-height:30px;padding:0 14px;border-radius:15px;background:#f2dadf}
.num{display:inline-block;width:40px;height:40px;line-height:40px;border-radius:20px;background:#ccc;text-align:center}
.card{background:#fff;border:1px solid #ddd;border-radius:16px;padding:40px;height:200px}
.btn{display:inline-block;height:30px;border-radius:15px;background:#000;color:#fff;padding:0 14px}</style>
<section><div class="fe-block"><div class="sqs-block sqs-block-html sqs-background-enabled"><div class="sqs-html-content"><pre><code>BONE MARROW</code></pre></div></div></div>
<p><span class="tag">PRP</span> <span class="num">01</span></p>
<div class="card"><p>A card text that is long enough</p><p>Note</p></div>
<a class="btn" href="#">Book now</a></section>`;

const BUILT = `<!doctype html><style>body{margin:0;font:16px sans-serif}.pillbox{background:#eee;border-radius:15px;height:30px;width:120px}</style>
<main><section class="page-section">
<div class="fe-block"><div class="sqs-block-html"><div class="sqs-html-content"><p>PRP · Wharton's jelly</p></div></div></div>
<div class="fe-block"><div class="sqs-block-html pillbox"><div class="sqs-html-content"><pre>Bone marrow</pre></div></div></div>
</section></main>`;

test('design pills are found by their look; a tag shown as plain text (also inside a longer line) is an item', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(DESIGN);
    const d = await p.evaluate(measurePage, 'design');
    assert.deepEqual([...new Set(d.pills)].sort(), ['bone marrow', 'prp'], `pills: ${JSON.stringify(d.pills)} (not the round "01", the card text or the button)`);
    await p.setContent(BUILT);
    const bm = await p.evaluate(measurePage, 'built');
    const items = pillItems(1440, d.pills, bm.built);
    assert.equal(items.length, 1, items.join(' | '));
    assert.match(items[0], /PILL MISSING at 1440px: "prp" is plain text \(inside "prp wharton s jelly"\)/);
  } finally {
    await b.close();
  }
});
