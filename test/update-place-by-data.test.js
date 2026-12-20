// Places by page data in the update (29 Nov 2026, Harbor Health): update-design.js drags NO block by default; it records
// every plan block's page block for the page-data fit. On the old code these helpers did not exist (the update dragged
// each block, 2-6 minutes each, and Home's update hit its 2-hour limit). Plain code only, no browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';

delete process.env.SQSP_SITE_URL;
const { placeByData, pairsForData } = await import('../squarespace/update-design.js');

// CHANGED W3b G1 (3 Dec 2026): DRAG_PLACE=1 (the old drag) is removed; "drag" no longer turns places by data off.
test('places by page data is the default in the shared browser; no switch brings the old drag back', () => {
  assert.equal(placeByData({ shared: 'http://127.0.0.1:9555' }), true);
  assert.equal(placeByData({ shared: 'http://127.0.0.1:9555', drag: '1' }), true);
  assert.equal(placeByData({ shared: 'http://127.0.0.1:9555', dry: true }), false);
  assert.equal(placeByData({ shared: 'http://127.0.0.1:9555', addOnly: true }), false);
  assert.equal(placeByData({ shared: '' }), false);
});

test('pairs: plan index counts only placed plan blocks; this run\'s sections are replaced, others kept', () => {
  const raw = { sections: [{ blocks: [{ col: [1, 2], row: [1, 2] }] }, { blocks: [{ type: 'note' }, { col: [2, 9], row: [3, 9] }, { col: [2, 7], row: [9, 10] }] }] };
  const ran = [{ index: 1, blocks: [{ id: 'd1b0' }, { id: 'd1b1' }, { id: 'd1b9' }] }];
  const state = { sections: [null, { ids: { d1b0: 'yui_A', d1b1: 'yui_B' } }] };
  const old = { '0:0': 'keep_me', '1:1': 'old_v1', '1:5': 'gone_v1' };
  const { pairs, n } = pairsForData(old, ran, state, raw);
  assert.equal(n, 2);
  assert.deepEqual(pairs, { '0:0': 'keep_me', '1:1': 'yui_A', '1:2': 'yui_B' });
});

const { mergeProgress } = await import('../squarespace/update-design.js');
test('an unfinished update: its updated sections come back over the old records, the rest stay', () => {
  const old = [{ ids: { a: 'v1' } }, { ids: { b: 'v1' } }, { ids: { c: 'v1' } }];
  const prog = [{ ids: { a: 'v2' }, updated: true }, null, { ids: { c: 'v1x' } }];
  assert.deepEqual(mergeProgress(old, prog), [{ ids: { a: 'v2' }, updated: true }, { ids: { b: 'v1' } }, { ids: { c: 'v1' } }]);
  assert.deepEqual(mergeProgress(undefined, [{ updated: true }]), [{ updated: true }]);
});

// 30 Nov 2026 (owner: "add all the blocks with the data method"): a normal update adds the missing blocks through the
// page data first (add-blocks-data.js), not only with --add-only; the editor must not add a second copy.
import fs from 'node:fs';
test('a normal update adds missing blocks by page data before the editor', () => {
  const src = fs.readFileSync(new URL('../squarespace/update-design.js', import.meta.url), 'utf8');
  const i = src.indexOf('if (PLACE_DATA && fastOn(\'blocks\') && !rebuild.size)');
  assert.ok(i > 0, 'the page-data add step for normal updates is missing');
  assert.ok(src.slice(i, i + 1500).includes('addBlocksByData'), 'the step must call addBlocksByData');
  assert.ok(i < src.indexOf('const { hidden, ctx } = await practiceBrowser();'), 'it must run before the editor opens');
  assert.ok(src.includes('if (ADD_ONLY || PLACE_DATA) {'), 'the editor must not add a second copy');
});
