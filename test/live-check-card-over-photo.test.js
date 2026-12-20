// 15 Dec 2026, Miss Coincidence Home build: the approved quote CARD lies over the lower part of the coffee photo (planned
// layering, LOOK-KIT 25); its words lie wholly inside the card, on top. The live check after the save said
// "LIVE CHECK s3: image [15,23,3,13] lies partly over text [13,19,11,17] on desktop". Words ON a card that covers the
// photo are on the card, not on the photo. Words partly over a photo with no card under them stay a fault.
import test from 'node:test';
import assert from 'node:assert/strict';
import { liveCheckFaults } from '../squarespace/live-check.mjs';

const cell = ([x1, x2, y1, y2], z) => ({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, zIndex: z });
const at = (value, D, dz, M, mz) => ({ content: { value: { value } }, layout: { desktop: cell(D, dz), mobile: cell(M, mz) } });
const sec = (...g) => ({ fluidEngineContext: { gridContents: g } });
const list = (...types) => ({ blocks: types.map((type) => ({ type })) });
const partly = (f) => f.filter((t) => /lies partly over/.test(t));
const photo = { imageId: 'img1' };
const card = { shape: 'rectangle' };
const words = { html: '<h3>An unexpected encounter.</h3>' };

test('words wholly inside a card that lies over a photo are no "lies partly over" fault', () => {
  const f = liveCheckFaults([sec(
    at(photo, [15, 23, 3, 13], 3, [1, 8, 19, 28], 3),
    at(card, [13, 19, 9, 18], 4, [1, 8, 29, 38], 4),
    at(words, [13, 19, 11, 17], 5, [2, 7, 30, 37], 5),
  )], [list('image', 'shape', 'text')]);
  assert.deepEqual(partly(f), [], 'the old live check said: image [15,23,3,13] lies partly over text [13,19,11,17]');
});

test('words partly over a photo with no card under them (or the card under the photo) stay a fault', () => {
  const bare = liveCheckFaults([sec(at(photo, [15, 23, 3, 13], 3, [1, 8, 19, 28], 3), at(words, [13, 19, 11, 17], 5, [2, 7, 30, 37], 5))], [list('image', 'text')]);
  assert.match(partly(bare).join(' '), /lies partly over text \[13,19,11,17\]/);
  const under = liveCheckFaults([sec(
    at(photo, [15, 23, 3, 13], 6, [1, 8, 19, 28], 6),
    at(card, [13, 19, 9, 18], 4, [1, 8, 29, 38], 4),
    at(words, [13, 19, 11, 17], 5, [2, 7, 30, 37], 5),
  )], [list('image', 'shape', 'text')]);
  assert.match(partly(under).join(' '), /lies partly over text \[13,19,11,17\]/);
});
