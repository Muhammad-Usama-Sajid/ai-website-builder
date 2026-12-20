// recipes/phone-stack.mjs (30 Nov 2026): a phone layout from the desktop one. A card (shape with blocks on it) is full
// width with its blocks inside it; free blocks stack under each other; a background covers the whole phone section.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phoneStack } from '../squarespace/recipes/phone-stack.mjs';
const L = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
const g = (id, kind, d) => ({ content: { value: { id: `yui_${id}`, definitionName: `website.components.${kind}` } }, layout: { desktop: L(...d), mobile: { ...L(2, 10, 1, 2), visible: true } } });
test('cards go full width with their blocks inside; text stacks; background covers all', () => {
  const sec = { fluidEngineContext: { gridContents: [
    g('bg', 'code', [1, 27, 1, 30]), g('head', 'html', [2, 14, 2, 4]),
    g('card1', 'shape', [2, 14, 6, 19]), g('t1', 'html', [4, 13, 7, 8]),
    g('card2', 'shape', [14, 26, 6, 19]), g('t2', 'html', [16, 25, 7, 8]),
  ] } };
  const { blocks, mobileRows } = phoneStack(sec);
  const m = Object.fromEntries(blocks.map((b) => [b.id, b.m]));
  assert.deepEqual(m.head.slice(0, 2), [2, 10]);
  assert.deepEqual(m.card1.slice(0, 2), [2, 10]); assert.deepEqual(m.card2.slice(0, 2), [2, 10]);
  assert.ok(m.card2[2] > m.card1[3], 'card 2 under card 1');
  assert.ok(m.t1[2] >= m.card1[2] && m.t1[3] <= m.card1[3], 'its text inside card 1');
  assert.ok(m.t2[2] >= m.card2[2] && m.t2[3] <= m.card2[3], 'its text inside card 2');
  assert.deepEqual(m.bg, [1, 11, 1, mobileRows + 1]);
});

import { stepJobs } from '../squarespace/recipes/phone-stack.mjs';
test('three save steps: rows only grow first, then places, then the exact rows', () => {
  const all = [{ fluidEngineContext: { gridSettings: { breakpointSettings: { mobile: { rows: 40 } } } } }];
  const [a, b, c] = stepJobs('p', [{ n: 1, id: 's', mobileRows: 30, blocks: [{ id: 'x', m: [2, 10, 1, 3] }, { id: 'y', m: [2, 10, 4, 5], mvis: false }] }], all);
  assert.equal(a.changes.sections[0].mobileRows, 40); assert.deepEqual(a.changes.sections[0].blocks, [{ id: 'y', mvis: false }]);
  assert.equal(b.changes.sections[0].mobileRows, undefined); assert.ok(b.changes.sections[0].blocks.every((x) => !('mvis' in x)));
  assert.equal(c.changes.sections[0].mobileRows, 30);
});

test('an overlay as big as its photo stays ON the photo (an image card)', () => {
  const sec = { fluidEngineContext: { gridContents: [g('img', 'imageFluid', [2, 10, 8, 23]), g('ov', 'code', [2, 10, 8, 23])] } };
  const m = Object.fromEntries(phoneStack(sec).blocks.map((b) => [b.id, b.m]));
  assert.deepEqual(m.ov, m.img);
});
