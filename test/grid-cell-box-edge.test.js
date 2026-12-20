// BOX-EDGE AT THE GRID CELL (15 Dec 2026, Northwind research-profile s1, build 04:05): a stat drawn with a PHONE OFFSET of
// 16px inside its card looked 16px in on the grid page, so the look rounds and done --test passed it; the save queue's
// try holds a new block at its grid cell WITHOUT the offset (0px from the card edge) and refused the save. The drawing
// now measures box-edge a second time with every offset off, and such a line BLOCKS at every width.
// These tests fail on the code before (no noOffsetCss / measureDesignRoom / gridCellBoxEdges; the line was a note at 1440).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { noOffsetCss, designCss } from '../squarespace/design-options.mjs';
import { measureDesignRoom, gridCellBoxEdges } from '../scripts/design-from-layout.mjs';
import { blockingFault } from '../scripts/grid-design.mjs';
import { measureCall } from '../squarespace/quick-measure.mjs';

test('noOffsetCss takes only the offset away (rotate / scale stay); no offset = no CSS', () => {
  assert.equal(noOffsetCss('a', { design: { scale: [94, 94] } }), '');
  assert.equal(noOffsetCss('a', { mdesign: { offset: [0, 0] } }), '');
  const css = noOffsetCss('a', { design: { scale: [94, 94] }, mdesign: { offset: [16, 0] } });
  assert.match(css, /^\.fe-block\.fe-block-a\{transform:scale\(0\.94,0\.94\)\}/);
  assert.doesNotMatch(css, /translate/);
  assert.match(noOffsetCss('b', { mdesign: { offset: [16, 0] } }), /\{transform:none\}/);
});

test('a box-edge both measures saw at the same px stays as it was (no false "grid cell" line)', () => {
  const f = { type: 'box-edge', ids: 'x in y', px: 8, text: '"a" 8px from its box\'s edge' };
  const out = gridCellBoxEdges([f, { type: 'overlap', ids: 'p', px: 3 }], [f]);
  assert.equal(out.filter((x) => x.cell).length, 0);
  assert.equal(out.length, 2);
});

test('a phone offset that hides a 0px card edge: the look measures it at its grid cell and it BLOCKS', async () => {
  const b = { mdesign: { offset: [16, 0] } };
  const html = `<!doctype html><html><head><style>body{margin:0}p{margin:0;font:16px/1.2 sans-serif}
.fe-block{position:absolute}
${designCss('stat', b)}</style><style data-no-offset media="not all">${noOffsetCss('stat', b)}</style></head><body>
<section data-section-id="s1"><div class="fluid-engine fe-s1" style="position:relative;height:400px">
<div class="fe-block fe-block-card" style="left:20px;top:20px;width:350px;height:300px"><div class="sqs-shape-block-outer-container"><svg class="sqs-shape" width="350" height="300" style="display:block"></svg></div></div>
<div class="fe-block fe-block-stat" style="left:20px;top:120px;width:150px;height:40px;z-index:2"><div class="sqs-block"><p>40 studies</p></div></div>
</div></section></body></html>`;
  const br = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const tab = await br.newPage({ viewport: { width: 390, height: 844 } });
    await tab.setContent(html);
    // the OLD look: one measure with the offset on sees no box-edge (16px in: room enough on a phone)
    assert.equal((await tab.evaluate(measureCall({ watch: [], cards: [] }))).faults.filter((x) => x.type === 'box-edge').length, 0);
    const lines = await measureDesignRoom(tab, []);
    const cell = lines.filter((l) => /box-edge/.test(l) && /at its grid cell/.test(l));
    assert.equal(cell.length, 1, `one grid-cell box-edge line, got: ${lines.join(' | ')}`);
    assert.match(cell[0], /^LOOK 0px box-edge/);
    // the drawing is left as it was (the offset is on again for the pictures)
    assert.equal(await tab.evaluate(() => document.querySelector('style[data-no-offset]').media), 'not all');
    // blocking in the look round and in the done --test record, also at a desktop width
    assert.equal(blockingFault(`390px: ${cell[0]}: x`), 'LOOK box-edge');
    assert.equal(blockingFault('DESIGN 1440px LOOK 16px box-edge "40 studies" 16px from its box\'s edge (at its grid cell, without its offset: the save measures it there)'), 'LOOK box-edge');
    assert.equal(blockingFault('DESIGN 1440px LOOK 16px box-edge "40 studies" 16px from its box\'s edge'), null); // a normal 16px one stays a note
  } finally { await br.close(); }
});
