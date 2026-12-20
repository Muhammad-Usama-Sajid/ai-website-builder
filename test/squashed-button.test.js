// A SQUASHED BUTTON (14 Dec 2026, orla The Book phone hero): the approved design's button was 342x50, the drawing's
// 343x24 (Squarespace's stretched / Fill button fills its block's height with padding 0, a 1-row block) and the design
// compare gave NO fault (SIZE allows one grid step; nothing compared a button's height). Now a button much lower than
// the design's is a BASIC SQUASHED BUTTON (blocks, like every BASIC fault). Old code: no such line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { basicFaults, squashedButton, BASIC_KINDS_MORE } from '../scripts/design-grid-match.mjs';
import { blockingFault } from '../scripts/grid-design.mjs';

test('the orla phone hero button 342x50 drawn 343x24 = BASIC SQUASHED BUTTON, and it blocks', () => {
  const a = { kind: 'button', text: 'Order the book', x: 24, y: 600, w: 342, h: 50, fill: [193, 8, 27] };
  const b = { kind: 'button', text: 'Order the book', x: 23, y: 600, w: 343, h: 24, fill: [193, 8, 27] };
  const out = basicFaults({ w: 390, els: [a] }, { w: 390, els: [b] }, [[a, b]], '390px s1');
  const line = out.find((l) => l.includes('BASIC SQUASHED BUTTON')); assert.ok(line, out.join(' | '));
  assert.match(line, /24px high, the design 50px/);
  assert.equal(blockingFault(`DESIGN ${line}`), 'BASIC SQUASHED BUTTON');
  assert.equal(blockingFault(`DESIGN ${line}`, { version: 10 }), 'BASIC SQUASHED BUTTON');
  assert.ok(BASIC_KINDS_MORE.includes('SQUASHED BUTTON'));
  // the same button at its height: nothing
  assert.equal(basicFaults({ w: 390, els: [a] }, { w: 390, els: [{ ...b, h: 50 }] }, [[a, { ...b, h: 50 }]], '390px s1').filter((l) => l.includes('SQUASHED')).length, 0);
});

test('a few px lower is no fault; an underlined text button is judged by its own (small) height', () => {
  assert.equal(squashedButton(50, 44), false); // 6px: no
  assert.equal(squashedButton(50, 38), false); // 12px lower but 76%: still a real button
  assert.equal(squashedButton(50, 36), true);  // under 3/4
  assert.equal(squashedButton(40, 29), true);  // a framed button under the 30px minimum
  assert.equal(squashedButton(26, 22, { text: true }), false); // a text link button 26 -> 22
  assert.equal(squashedButton(26, 14, { text: true }), true);
  assert.equal(squashedButton(null, 24), false);
});
