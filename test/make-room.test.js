// recipes/make-room.mjs (1 Dec 2026, Lumo's): after bigger site headings, the blocks under a heading move down and
// the section grows, on one device only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roomChange, mergeSections } from '../squarespace/recipes/make-room.mjs';
const at = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
const sec = { id: 'abcdef123456zz', fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 20 }, mobile: { rows: 30 } } }, gridContents: [
  { content: { value: { id: 'yui_1' } }, layout: { desktop: at(15, 25, 5, 10), mobile: at(2, 10, 13, 15) } },
  { content: { value: { id: 'yui_2' } }, layout: { desktop: at(15, 25, 8, 13), mobile: at(2, 10, 15, 21) } },
  { content: { value: { id: 'yui_3' } }, layout: { desktop: at(3, 14, 2, 19), mobile: at(2, 10, 2, 12) } } ] } };
test('blocks from a line down move, the section grows, the others stay', () => {
  const c = roomChange(sec, 3, 'd', 8, 2);
  assert.deepEqual(c, { n: 3, id: 'abcdef123456', desktopRows: 22, blocks: [{ id: '2', d: [15, 25, 10, 15] }] });
  const m = roomChange(sec, 3, 'm', 15, 3);
  assert.deepEqual(m.blocks, [{ id: '2', m: [2, 10, 18, 24] }]); assert.equal(m.mobileRows, 33);
  const both = mergeSections([c, m]);
  assert.deepEqual(both, [{ n: 3, id: 'abcdef123456', blocks: [{ id: '2', d: [15, 25, 10, 15], m: [2, 10, 18, 24] }], desktopRows: 22, mobileRows: 33 }]);
});

test('two gaps in the same section and device add up for the blocks under both (old code moved them once)', () => {
  const c = roomChange(sec, 3, 'm', [[13, 1], [15, 1]]);
  assert.equal(c.mobileRows, 32);
  assert.deepEqual(c.blocks, [{ id: '1', m: [2, 10, 14, 16] }, { id: '2', m: [2, 10, 17, 23] }]);
});

test('a card shape across the gap grows; a text across it does not', () => {
  const s2 = structuredClone(sec);
  s2.fluidEngineContext.gridContents.push({ content: { value: { id: 'yui_9', definitionName: 'website.components.shape' } }, layout: { desktop: at(3, 14, 2, 19), mobile: at(2, 10, 10, 30) } });
  const c = roomChange(s2, 3, 'm', 15, 2);
  assert.deepEqual(c.blocks.find((b) => b.id === '9'), { id: '9', m: [2, 10, 10, 32] });
  assert.equal(c.blocks.find((b) => b.id === '3'), undefined);
});
