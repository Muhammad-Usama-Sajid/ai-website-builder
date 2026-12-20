// A NUMBER CIRCLE is no box-edge fault (Wellness Root & Rise, 11 Dec 2026; owner method 4, 9 Dec 2026: a native circle
// shape + its number centred on top). Before, "2" in its 62x62 circle was "16px from its box's edge" (blocking at 390).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { numberOnCircle } from '../squarespace/quick-compare.mjs';
import { measureCall } from '../squarespace/quick-measure.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const circle = { L: 33, R: 92, T: 350, B: 409 }; // 59x59 (the grid's circle at 390)
const num = (text, dx = 0, dy = 0) => ({ L: 55 + dx, R: 68 + dx, T: 361 + dy, B: 397 + dy, hasText: true, text });

test('a short number centred on a small round shape is the design', () => {
  assert.equal(numberOnCircle(num('2'), circle), true);
  assert.equal(numberOnCircle(num('01'), circle), true);
  assert.equal(numberOnCircle(num('2', 5, 6), circle), true, 'a few px off centre');
  // Stretch OFF at 390 (measured): the block 78x59, the circle drawn in its middle
  assert.equal(numberOnCircle({ L: 55, R: 69, T: 1414, B: 1451, hasText: true, text: '2' }, { L: 23, R: 101, T: 1403, B: 1462 }), true, 'a 78x59 block');
  // Stretch OFF at 390 (measured): the block 78x59, the circle drawn in its middle
  assert.equal(numberOnCircle({ L: 55, R: 69, T: 1414, B: 1451, hasText: true, text: '2' }, { L: 23, R: 101, T: 1403, B: 1462 }), true, 'a 78x59 block');
});

test('still a box-edge fault: off centre, long words, a big or long card, no text', () => {
  assert.equal(numberOnCircle(num('2', 14), circle), false, 'pushed to one side');
  assert.equal(numberOnCircle(num('Stress'), circle), false, 'words, not a number');
  assert.equal(numberOnCircle(num('2'), { L: 0, R: 200, T: 280, B: 480 }), false, 'a big card');
  assert.equal(numberOnCircle(num('2'), { L: 33, R: 92, T: 345, B: 415 }), true, 'nearly round (59x70)');
  assert.equal(numberOnCircle(num('2'), { L: 0, R: 123, T: 350, B: 409 }), false, 'a long pill');
  assert.equal(numberOnCircle({ ...num(''), hasText: false }, circle), false);
  assert.equal(numberOnCircle({ L: 40, R: 85, T: 355, B: 404, hasText: true, text: '100' }, circle), false, 'too big for the circle');
  assert.equal(numberOnCircle({ L: 40, R: 85, T: 355, B: 404, hasText: true, text: '100' }, circle), false, 'too big for the circle');
});

test('the page runs the same rule (sent with measureInPage) and the box-edge check uses it', () => {
  assert.match(measureCall({ watch: [] }), /numberOnCircle: function numberOnCircle\(a, s\)/);
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick-measure.mjs'), 'utf8');
  assert.match(q, /if \(look\.numberOnCircle\?\.\(a, s\)\) continue;/);
});
