// A NUMBER IN ITS OWN RING is no box-edge fault (16 Dec 2026, Northwind Home review round 2: "01".."04" in their gold
// rings were "8px from its box's edge" at 1440 and needed the exceptions northwind-home-number-in-ring / -ring-joined).
// NATIVE-PLAYBOOK "lone number circle": a Stretch OFF circle shape is drawn at the TOP of a tall block, so the number on
// the same grid cell is Align TOP; the old check took the ring's whole block as a CARD (D6 is for card texts).
// These tests fail on the code before (no textInRing; the ring number was a box-edge fault).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { textInRing } from '../squarespace/quick-compare.mjs';
import { measureCall } from '../squarespace/quick-measure.mjs';

const ring = { L: 100, R: 139, T: 200, B: 263, ring: true }; // a 1 col x 2 rows circle block at 1440 (39x63)
const num = { L: 108, R: 131, T: 208, B: 230, hasText: true, text: '01' }; // Align TOP, 8px from the block's edge

test('a text inside a small round shape block is no card text', () => {
  assert.equal(textInRing(num, ring), true);
  assert.equal(textInRing(num, { ...ring, ring: false }), false, 'a rectangle card is still a card');
  assert.equal(textInRing(num, { L: 0, R: 300, T: 100, B: 400, ring: true }), false, 'a big round card is still checked');
  assert.equal(textInRing({ ...num, R: 150 }, ring), false, 'a text across the ring block edge is still a fault');
  assert.equal(textInRing({ ...num, hasText: false }, ring), false);
});

const page = (shape, w, h) => `<!doctype html><html><head><style>body{margin:0}p{margin:0;font:16px/1.2 sans-serif}.fe-block{position:absolute}</style></head><body>
<section data-section-id="s8"><div class="fluid-engine" style="position:relative;height:600px">
<div class="fe-block fe-block-ring" style="left:100px;top:200px;width:${w}px;height:${h}px"><div class="sqs-block"><div class="sqs-block-content"><div class="sqs-shape-block-outer-container" style="width:100%;height:100%"><div class="sqs-shape-block-container"${shape ? ` data-shape-name="${shape}"` : ''} style="width:100%;height:100%"><svg class="sqs-shape" width="${w}" height="${w}" style="display:block"></svg></div></div></div></div></div>
<div class="fe-block fe-block-num" style="left:108px;top:208px;width:23px;height:30px;z-index:2"><div class="sqs-block"><p>01</p></div></div>
</div></section></body></html>`;

// WAITS FOR THE OWNER (16 Dec 2026): the page measure (measureInPage) is part of the check-version lock (v11; all 6
// sites are on v11). Its 3-line wiring is ready in data/trello-sync/commit-ready/2026-12-16-ring-measure.patch (question
// Q-RING-NOT-CARD in knowledge/QUESTIONS-FOR-OWNER.md). With his OK: apply the patch, new fingerprint, drop this skip.
// Proven 16 Dec 2026: this test FAILS on the old measure ("the ring is not a card") and passes with the patch.
test('the page measure: the number Align TOP in its Stretch OFF ring is no box-edge; on a rectangle it still is', { skip: 'waits for the owner OK (check version lock), question Q-RING-NOT-CARD' }, async () => {
  const br = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const tab = await br.newPage({ viewport: { width: 1440, height: 900 } });
    const edges = async (html) => { await tab.setContent(html); return (await tab.evaluate(measureCall({ watch: [], cards: [] }))).faults.filter((x) => x.type === 'box-edge'); };
    assert.deepEqual(await edges(page('circle', 41, 63)), [], 'the ring is not a card');
    const rect = await edges(page('rectangle', 41, 63));
    assert.equal(rect.length, 1, 'a small rectangle card: the number 8px from its edge is still a fault');
    assert.match(rect[0].text, /"01" \d+px from its box's edge/);
  } finally { await br.close(); }
});
