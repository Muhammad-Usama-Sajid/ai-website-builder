// recipes/phone-compact.mjs: empty phone rows are cut to `keep`, text boxes shrink to their words, cards follow
// (30 Nov 2026: Harbor Health Home was 74% taller on phones than its design).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactSection } from '../squarespace/recipes/phone-compact.mjs';

test('a text box twice as tall as its words shrinks, and the empty band under it is cut to 2 rows', () => {
  // pitch 30px: heading needs 2 rows (50px) but has 6; then 8 empty rows; then a photo of 5 rows
  const blocks = [
    { id: 'h', type: 'html', r1: 2, r2: 8, ownH: 50 },
    { id: 'p', type: 'image', r1: 16, r2: 21, ownH: 0 },
  ];
  const r = compactSection(blocks, 22, { pitch: 30, keep: 2 });
  assert.deepEqual(r.places.h, [2, 4]);
  assert.deepEqual(r.places.p, [6, 11]); // rows 4,5 kept empty, photo keeps its 5 rows
  assert.equal(r.rows, 12);
});

test('a card (shape) around its words follows them and is not counted as content', () => {
  const blocks = [
    { id: 'card', type: 'shape', r1: 1, r2: 20, ownH: 0 },
    { id: 't', type: 'html', r1: 2, r2: 12, ownH: 85 }, // needs 3 rows
    { id: 'b', type: 'button', r1: 16, r2: 18, ownH: 48 }, // needs 2 rows
  ];
  const r = compactSection(blocks, 20, { pitch: 30, keep: 2 });
  assert.deepEqual(r.places.t, [2, 5]);
  assert.deepEqual(r.places.b, [7, 9]);
  assert.deepEqual(r.places.card, [1, 11]); // its own last rows (padding) kept at 2
  assert.equal(r.rows, 10);
});

test('two cards one under the other keep a gap row between them (they never touch)', () => {
  const blocks = [
    { id: 'c1', type: 'shape', r1: 1, r2: 12, ownH: 0 },
    { id: 't1', type: 'html', r1: 2, r2: 10, ownH: 50 },
    { id: 'c2', type: 'shape', r1: 14, r2: 25, ownH: 0 },
    { id: 't2', type: 'html', r1: 15, r2: 23, ownH: 50 },
  ];
  const r = compactSection(blocks, 25, { pitch: 30, keep: 1 });
  const c1 = r.places.c1 ?? [1, 12]; const c2 = r.places.c2 ?? [14, 25];
  assert.ok(c2[0] > c1[1], `cards touch: ${JSON.stringify([c1, c2])}`);
  const t1 = r.places.t1 ?? [2, 10]; const t2 = r.places.t2 ?? [15, 23];
  assert.ok(t1[0] > c1[0] && t1[1] < c1[1] && t2[0] > c2[0] && t2[1] < c2[1], 'words stay inside their cards');
});

test('a tight layout is left alone and hidden blocks are not moved', () => {
  const blocks = [
    { id: 'a', type: 'html', r1: 1, r2: 3, ownH: 55 },
    { id: 'x', type: 'html', r1: 4, r2: 40, ownH: 10, hidden: true },
    { id: 'b', type: 'image', r1: 4, r2: 9, ownH: 0 },
  ];
  const r = compactSection(blocks, 9, { pitch: 30, keep: 2 });
  assert.deepEqual(r.places, {});
  assert.equal(r.rows, 9);
});
