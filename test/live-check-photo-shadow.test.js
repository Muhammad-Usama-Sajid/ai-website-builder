// 16 Dec 2026, orla Contact (review round 2): the approved design gives the envelope photo a soft shadow. Built by the
// listed method (CURRENT-METHODS "Card / photo shadow = the native shape Drop Shadow"): a shape with its Drop Shadow ON,
// on exactly the photo's cells, one layer below it. The save went through, but the LIVE check failed the build:
// "image and shape on the same desktop place [15,23,2,17] (stacked)". Such a shape is the photo's shadow, not a stacked block.
import test from 'node:test';
import assert from 'node:assert/strict';
import { liveCheckFaults } from '../squarespace/live-check.mjs';

const cell = ([x1, x2, y1, y2], z) => ({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, zIndex: z });
const at = (value, D, dz, M, mz) => ({ content: { value: { value } }, layout: { desktop: cell(D, dz), mobile: cell(M, mz) } });
const photo = { imageId: 'img1' };
const shadowShape = { shape: 'rectangle', showDropShadow: true, dropShadow: { angle: 90 } };
const plainShape = { shape: 'rectangle' };
const sec = (...g) => ({ fluidEngineContext: { gridContents: g } });
const list = (...types) => ({ blocks: types.map((type) => ({ type })) });
const stacked = (f) => f.filter((t) => /stacked/.test(t));

test('a shadow shape on exactly the photo place, one layer below it, is no stacked block (desktop and phone)', () => {
  const f = liveCheckFaults([sec(at(shadowShape, [15, 23, 2, 17], 12, [1, 8, 19, 30], 12), at(photo, [15, 23, 2, 17], 20, [1, 8, 19, 30], 20))], [list('shape', 'image')]);
  assert.deepEqual(stacked(f), [], 'the old live check said: image and shape on the same desktop place (stacked)');
});

test('a shape with no shadow, or a shadow shape on the photo layer or above, stays stacked', () => {
  const plain = liveCheckFaults([sec(at(plainShape, [15, 23, 2, 17], 12, [1, 8, 19, 30], 12), at(photo, [15, 23, 2, 17], 20, [1, 8, 19, 30], 20))], [list('shape', 'image')]);
  assert.equal(stacked(plain).length, 2, 'no shadow: nothing of it shows, a stacked block');
  const above = liveCheckFaults([sec(at(shadowShape, [15, 23, 2, 17], 30, [1, 8, 19, 30], 30), at(photo, [15, 23, 2, 17], 20, [1, 8, 19, 30], 20))], [list('shape', 'image')]);
  assert.equal(stacked(above).length, 2, 'above the photo: it covers the photo');
  const phoneOnly = liveCheckFaults([sec(at(shadowShape, [15, 23, 2, 17], 12, [1, 8, 19, 30], 25), at(photo, [15, 23, 2, 17], 20, [1, 8, 19, 30], 20))], [list('shape', 'image')]);
  assert.deepEqual(stacked(phoneOnly), ['LIVE CHECK s1: shape and image on the same phone place [1,8,19,30] (stacked)'], 'each device by its own layers');
});
