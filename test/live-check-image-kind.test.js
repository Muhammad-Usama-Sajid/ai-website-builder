// 15 Dec 2026 (Miss Coincidence Home build): Squarespace's new image blocks carry an EMPTY buttonText field. The live
// check took every block with a buttonText as a button, so all 18 pictures of the saved page read as "button:|":
// "the same block 4 times (button:|)" for 4 icons, photo bands "OUTSIDE THE GRID MARGINS", an icon on a card "lies
// partly over" it. An image block is an image first. Fails on the old order (buttonText before imageId).
import test from 'node:test';
import assert from 'node:assert/strict';
import { kindOf, liveCheckFaults } from '../squarespace/live-check.mjs';

const img = (id, x, w, y, h) => ({ content: { value: { id, value: { imageId: `img-${id}`, buttonText: '' } } }, layout: { desktop: { start: { x, y }, end: { x: x + w, y: y + h } }, mobile: { start: { x: 0, y }, end: { x: 8, y: y + h } } } });

test('live check: an image block with an empty buttonText is an image, not a button', () => {
  assert.equal(kindOf({ value: { imageId: 'a', buttonText: '' } }), 'image');
  assert.equal(kindOf({ value: { buttonText: 'Read more', buttonLink: '/x' } }), 'button');
  const docSecs = [{ fluidEngineContext: { gridContents: [img('a', 2, 3, 1, 2), img('b', 6, 3, 1, 2), img('c', 10, 3, 1, 2), img('d', 14, 3, 1, 2)] } }];
  const out = liveCheckFaults(docSecs, [{ blocks: [] }]);
  assert.equal(out.filter((l) => /button:/.test(l)).length, 0, out.join('\n'));
});
