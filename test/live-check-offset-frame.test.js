// 19 Dec 2026, samleedesign Contact: the approved form card is a rose shape with a thin gold frame moved 12px up-right
// (build plan: a no-fill shape on the card's cells + the native Design Offset). The build's live check failed it after the
// save: "shape and shape on the same desktop place (stacked)". A second shape on another layer, moved by its own native
// offset, is a frame; two shapes on one place with no offset (a double) or on the same layer stay a fault.
import test from 'node:test';
import assert from 'node:assert/strict';
import { liveCheckFaults } from '../squarespace/live-check.mjs';

const cell = ([x1, x2, y1, y2], z) => ({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, zIndex: z });
const at = (value, z) => ({ content: { value: { value } }, layout: { desktop: cell([13, 24, 3, 16], z), mobile: cell([1, 8, 23, 41], z) } });
const off = (x, y) => ({ offset: { x: { value: x, unit: 'px' }, y: { value: y, unit: 'px' } } });
const card = { shape: 'rectangle' };
const frame = { shape: 'rectangle', transforms: off(12, -12), breakpointOverrides: { system_mobile: { transforms: off(8, -8) } } };
const sec = (...g) => ({ fluidEngineContext: { gridContents: g } });
const list = { blocks: [{ type: 'shape' }, { type: 'shape' }] };
const stacked = (f) => f.filter((t) => /stacked/.test(t));

test('a card and its offset frame (2 shapes, same cells, other layers, a native offset) are not stacked', () => {
  assert.deepEqual(stacked(liveCheckFaults([sec(at(card, 12), at(frame, 18))], [list])), []);
});

test('two shapes on one place with no offset, or on the same layer, stay stacked', () => {
  assert.equal(stacked(liveCheckFaults([sec(at(card, 12), at(card, 18))], [list])).length, 2, 'no offset: a double (desktop + phone)');
  assert.equal(stacked(liveCheckFaults([sec(at(card, 12), at(frame, 12))], [list])).length, 2, 'the same layer');
});
