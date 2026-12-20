// ALIGN notes: ONE line per group of parts that share a line in the design (14 Dec 2026, practice zz-auto-1: 42 ALIGN
// lines for a few moved parts became 9; the same 54 blocking faults). Before: a line for every pair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alignLines } from '../scripts/design-grid-match.mjs';
import { blockingFault } from '../scripts/grid-design.mjs';

const lineOf = { left: (e) => e.x, top: (e) => e.y, centre: (e) => e.x + e.w / 2 };
const label = (e) => `text "${e.t}"`;
const part = (t, dx, gx) => [{ t, x: dx, y: 0, w: 100 }, { t, x: gx, y: 0, w: 100 }];

test('one moved part among four on a left line = ONE line (the old way gave three), worst pair first', () => {
  const found = [part('a', 24, 24), part('b', 24, 24), part('c', 24, 24), part('d', 24, 60)];
  const out = alignLines([{ edge: 'left', i: 0, j: 3 }, { edge: 'left', i: 1, j: 3 }, { edge: 'left', i: 2, j: 3 }], found, lineOf, label, '390px s1');
  assert.equal(out.length, 1);
  assert.match(out[0], /^390px s1 ALIGN text "a" \+ text "d": the same left line in the design \(24px\), 24px and 60px in the grid \(on that line too: text "b" at 24; text "c" at 24\)$/);
  assert.equal(blockingFault(`- FAULT DESIGN ${out[0]}`), 'PHONE ALIGN', 'still blocks on a phone at 24px or more');
});
test('two separate groups stay two lines; a small worst pair does not block', () => {
  const found = [part('a', 24, 24), part('b', 24, 30), part('c', 300, 300), part('d', 300, 310)];
  const out = alignLines([{ edge: 'left', i: 0, j: 1 }, { edge: 'left', i: 2, j: 3 }], found, lineOf, label, '390px s1');
  assert.equal(out.length, 2);
  assert.equal(out.map((l) => blockingFault(`- FAULT DESIGN ${l}`)).filter(Boolean).length, 0);
});
