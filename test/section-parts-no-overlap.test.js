// recipes/section-parts.mjs noRowOverlap (3 Dec 2026, tool fix phase 8: on zz-quillmoor-v2 round 1 a title and its
// text were put on their NEAREST rows and shared a row: the two blocks overlapped, worst on phones).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../squarespace/recipes/section-parts.mjs';

const G = { d: { g0: 0, pitch: 37.66, gap: 11 }, m: { g0: 0, pitch: 35, gap: 11 } };
const shares = (a, b, k) => a[k][0] < b[k][1] && b[k][0] < a[k][1] && a[k][2] < b[k][3] && b[k][2] < a[k][3];

test('two texts on nearest rows can share a row (the old way); noRowOverlap moves the lower one down', () => {
  const title = P.text({ grid: G, dc: [2, 10], mc: [2, 10], d: { t: 351, b: 390 }, m: { t: 344, b: 372 }, html: '<h4 style="white-space:pre-wrap;">A visit to measure</h4>' });
  const body = { kind: 'add', e: { type: 'text', d: [2, 10, ...P.nearRows(G.d, 380, 420)], m: [2, 10, ...P.nearRows(G.m, 365, 420)], html: '<p>Free.</p>' } };
  assert.ok(shares(title.e, body.e, 'd') || shares(title.e, body.e, 'm'), 'the fixture overlaps before the pass (the old way)');
  const moves = P.noRowOverlap([title, body]);
  assert.ok(moves > 0);
  for (const k of ['d', 'm']) assert.ok(!shares(title.e, body.e, k), `${k}: still sharing a row`);
  assert.equal(body.e.d[2], title.e.d[3], 'the text starts on the row after the title');
});

test('side-by-side texts whose BLOCKS share a column but whose texts do not (block padding) are not moved', () => {
  const pad = (l, r) => ({ containerStyles: { padding: { left: { unit: '%', value: l }, right: { unit: '%', value: r }, top: { unit: '%', value: 0 }, bottom: { unit: '%', value: 0 } } } });
  const a = { kind: 'add', e: { type: 'text', d: [2, 7, 5, 7], m: [2, 10, 5, 7], mvis: false, html: '<p>a</p>', value: pad(0, 18) } };
  const b = { kind: 'add', e: { type: 'text', d: [6, 11, 5, 7], m: [2, 10, 9, 11], mvis: false, html: '<p>b</p>', value: pad(20, 0) } };
  assert.equal(P.noRowOverlap([a, b]), 0);
  assert.deepEqual(b.e.d, [6, 11, 5, 7]);
});

test('an eyebrow line marked "beside" (left of its label, in the corner of the text block) pushes nothing (phase 8 round 3: every heading group moved one row down)', () => {
  const eyeLine = { ...P.line({ grid: G, dc: [2, 3], mc: [2, 3], yd: 135, ym: 87 }), beside: true };
  const group = { kind: 'add', e: { type: 'text', d: [2, 12, 4, 9], m: [2, 10, 3, 7], html: '<pre><code>WHAT WE MAKE</code></pre><h2>Four kinds</h2>' } };
  assert.equal(P.noRowOverlap([eyeLine, group]), 0);
  assert.deepEqual(group.e.d, [2, 12, 4, 9]);
  const plain = P.line({ grid: G, dc: [2, 3], mc: [2, 3], yd: 135, ym: 87 }); // the same line NOT marked: the old result
  assert.ok(P.noRowOverlap([plain, { kind: 'add', e: { ...group.e, d: [2, 12, 4, 9], m: [2, 10, 3, 7] } }]) > 0);
});

test('cards (shapes, photos) and texts in other columns are not moved; hidden layouts are skipped', () => {
  const card = P.shape({ grid: G, dc: [2, 10], mc: [2, 10], d: { t: 0, b: 300 }, m: { t: 0, b: 300 }, fill: '#FFFFFF' });
  const a = { kind: 'add', e: { type: 'text', d: [2, 10, 2, 4], m: [2, 10, 2, 4], html: '<p>a</p>' } };
  const b = { kind: 'add', e: { type: 'text', d: [12, 20, 2, 4], m: [2, 10, 3, 5], mvis: false, html: '<p>b</p>' } };
  const before = JSON.stringify([card.e.d, card.e.m, b.e.d, b.e.m]);
  assert.equal(P.noRowOverlap([card, a, b]), 0);
  assert.equal(JSON.stringify([card.e.d, card.e.m, b.e.d, b.e.m]), before);
});
