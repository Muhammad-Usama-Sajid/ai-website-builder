// squarespace/picture-check.mjs (2 Dec 2026, Umbrella revision 2): every picture of a page (image blocks AND section
// backgrounds) is listed, and a missing library item is matched to a LIVING copy of the same file. Fails on the old
// code (there was no such check: a deleted item left the Gallery + Commercial photos empty without any fault).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { picturesOf, livingCopy } from '../squarespace/picture-check.mjs';

test('pictures of a page: image blocks and section backgrounds, with where they are', () => {
  const doc = { regions: [{ sections: [
    { backgroundImageId: 'bg1', fluidEngineContext: { gridContents: [] } },
    { fluidEngineContext: { gridContents: [
      { content: { value: { id: 'yui_3_17_2_1_1795634204086_9130', value: { imageId: 'img0519old' } } } },
      { content: { value: { id: 'yui_text', value: { html: '<p>x</p>' } } } }] } }] }] };
  assert.deepEqual(picturesOf(doc), [
    { where: 's1 background', block: null, item: 'bg1' },
    { where: 's2 block 9130', block: 'yui_3_17_2_1_1795634204086_9130', item: 'img0519old' }]);
});
test('a missing item gets a living copy of the same file, never itself or a dead one', () => {
  const index = { img0519: { id: 'a', ids: ['a', 'b', 'c'] }, other: { id: 'x', ids: ['x'] } };
  assert.equal(livingCopy(index, 'b', new Set(['a', 'x'])), 'a');
  assert.equal(livingCopy(index, 'a', new Set(['c'])), 'c');
  assert.equal(livingCopy(index, 'x', new Set(['a'])), null);
  assert.equal(livingCopy(null, 'b', new Set(['a'])), null);
});
