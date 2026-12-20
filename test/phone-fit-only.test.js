// The phone fit for ONE section (29 Nov 2026): copy-page.js tries a section on its own and passes its number, the
// command line passes a Set. Both must work (a number gave "only.has is not a function", so every such section went
// to the editor). Plain code only: no browser.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { corrections, hasSection } from '../squarespace/phone-layout-fit.js';

// one grid section with one text block that is 100px tall in a single 24px row (it needs more rows)
const section = (id) => ({
  grid: { base: 24, gap: 11, top: 0, grown: [] },
  blocks: [{ id: `block-${id}`, type: 'html', hidden: false, cells: { c1: 2, c2: 10, r1: 1, r2: 2 }, box: { x: 0, y: 0, w: 300, h: 100 }, own: { x: 0, y: 0, w: 300, h: 100 } }],
});
const page = { sections: [section('one'), section('two')] };

test('hasSection takes a Set or one number', () => {
  assert.equal(hasSection(new Set([2, 3]), 2), true);
  assert.equal(hasSection(new Set([2, 3]), 1), false);
  assert.equal(hasSection(2, 2), true);
  assert.equal(hasSection('2', 2), true);
  assert.equal(hasSection(2, 1), false);
});

test('corrections for one section by number: only that section', () => {
  const r = corrections(page, { only: 2 });
  assert.ok(r.faults.length > 0);
  assert.ok(r.faults.every((f) => f.startsWith('section 2:')), r.faults.join(' | '));
  assert.deepEqual(Object.keys(r.places), ['block-two']);
});

test('corrections for a Set of sections and for all sections', () => {
  assert.deepEqual(Object.keys(corrections(page, { only: new Set([1]) }).places), ['block-one']);
  assert.deepEqual(Object.keys(corrections(page).places).sort(), ['block-one', 'block-two']);
});
