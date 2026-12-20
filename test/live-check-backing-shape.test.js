// 15 Dec 2026, Northwind research-profile build: the approved design sets a dark frame BEHIND the hero photo (layer 12, the
// photo 20), sticking out left and above it. The list check passed it (owner answer Q-LAYER-BACKING, 11 Dec 2026, check
// version 8: a backing shape is no LAYER ORDER fault), but the build's LIVE check after the save failed it ("LAYER ORDER
// shape [14,20,3,12] lies on a photo [15,24,4,16] ... the photo covers it"). The live check now applies the same rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { liveCheckFaults, withoutBackingShapes } from '../squarespace/live-check.mjs';

// page cells as Squarespace stores them: start / end, end inclusive (the live check reads [x1, x2, y1, y2])
const cell = ([x1, x2, y1, y2], z) => ({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, zIndex: z });
const at = (value, D, dz, M, mz) => ({ content: { value: { value } }, layout: { desktop: cell(D, dz), mobile: cell(M, mz) } });
const shape = { shape: 'rectangle' };
const photo = { imageId: 'img1' };
const text = { html: '<p>Fig. 01</p>' };
const sec = (...g) => ({ fluidEngineContext: { gridContents: g } });
const list = (...types) => ({ blocks: types.map((type) => ({ type })) });
const layer = (f) => f.filter((t) => /LAYER ORDER/.test(t));

test('a backing shape behind a photo (lower layer, part of it outside) is no LIVE CHECK LAYER ORDER fault', () => {
  // the Northwind hero: frame [14,20,3,12] z 12 behind the photo [15,24,4,16] z 20 (desktop); apart on the phone
  const f = liveCheckFaults([sec(at(shape, [14, 20, 3, 12], 12, [1, 6, 19, 25], 12), at(photo, [15, 24, 4, 16], 20, [1, 8, 20, 30], 20))], [list('shape', 'image')]);
  assert.deepEqual(layer(f), [], 'the old live check said: LAYER ORDER shape [14,20,3,12] lies on a photo');
});

test('a shape wholly ON a photo below its layer, and a text on a photo below it, stay LAYER ORDER faults', () => {
  // a shape wholly inside the photo (nothing shows outside): not a backing shape
  const inside = liveCheckFaults([sec(at(shape, [16, 18, 5, 8], 12, [1, 3, 21, 23], 30), at(photo, [15, 24, 4, 16], 20, [1, 8, 20, 30], 20))], [list('shape', 'image')]);
  assert.match(layer(inside).join(' '), /LIVE CHECK s1: LAYER ORDER shape \[16,18,5,8\] lies on a photo \[15,24,4,16\] on desktop/);
  // a text never: words stay above photos (the rule is for shapes only)
  const words = liveCheckFaults([sec(at(text, [14, 20, 3, 12], 12, [1, 6, 40, 42], 12), at(photo, [15, 24, 4, 16], 20, [1, 8, 20, 30], 20))], [list('text', 'image')]);
  assert.match(layer(words).join(' '), /LAYER ORDER text \[14,20,3,12\]/);
});

test('the backing shape keeps its other checks: only its LAYER ORDER on that device is left out', () => {
  const blocks = [
    { v: { value: shape }, D: [14, 20, 3, 12], M: [1, 6, 40, 45], dv: true, mv: true, dz: 12, mz: 12 },
    { v: { value: photo }, D: [15, 24, 4, 16], M: [1, 8, 20, 30], dv: true, mv: true, dz: 20, mz: 20 },
  ];
  const out = withoutBackingShapes(blocks);
  assert.equal(out[0].dv, false, 'desktop: a backing shape, left out of the layer count');
  assert.equal(out[0].mv, true, 'phone: apart from the photo, unchanged');
  assert.equal(blocks[0].dv, true, 'the blocks themselves are not changed');
  // a shape that backs one photo but lies wholly on another below its layer: still a fault on that device
  const two = liveCheckFaults([sec(
    at(shape, [14, 20, 3, 12], 12, [1, 6, 19, 25], 12),
    at(photo, [15, 24, 4, 16], 20, [1, 8, 20, 30], 20),
    at(photo, [10, 22, 1, 14], 20, [1, 8, 40, 50], 20),
  )], [list('shape', 'image', 'image')]);
  assert.ok(layer(two).length >= 1, 'a shape covered by a second photo is still reported');
});
