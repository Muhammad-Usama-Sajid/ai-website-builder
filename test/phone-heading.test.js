// recipes/phone-heading.mjs (1 Dec 2026, Lumo's finish gate): the site-style H1 is 77-81px on phones (design ~58px).
// The old way left the H1 as it was on phones (big-text + broken-word faults). Now: the original is hidden on phones and
// a phone-only copy with a smaller native tag takes its place; a second run adds nothing.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { phoneHeadingChanges, retag } from '../squarespace/recipes/phone-heading.mjs';
const at = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
const block = (id, html, m, d, extra = {}) => ({ content: { value: { id: `yui_${id}`, value: { html } } },
  layout: { desktop: { ...at(...d), zIndex: 9, visible: extra.dvis ?? true }, mobile: { ...at(...m), zIndex: 9, visible: extra.mvis ?? true, verticalAlignment: 'top' } } });
const docWith = (contents) => ({ regions: [{ sections: [{ id: 'sec1234567890ab', fluidEngineContext: { gridContents: contents } }] }] });

test('retag keeps attributes and inner spans, only the tag changes', () => {
  assert.equal(retag('<h1 style="white-space:pre-wrap;"><span class="x">Plan</span></h1><p>a</p>'), '<h2 style="white-space:pre-wrap;"><span class="x">Plan</span></h2><p>a</p>');
  assert.equal(retag('<h1>A</h1>', 'h3'), '<h3>A</h3>');
});

test('an H1 shown on phones gets hidden there and a phone-only h2 copy in the same place', () => {
  const doc = docWith([block('111', '<h1>THE SWEET SIDE</h1>', [2, 10, 6, 10], [3, 25, 1, 6]), block('222', '<p>text</p>', [2, 10, 10, 12], [3, 9, 6, 8])]);
  const { sections, found } = phoneHeadingChanges(doc);
  assert.equal(found.length, 1);
  assert.deepEqual(sections[0].blocks, [{ id: '111', mvis: false }]);
  const a = sections[0].add[0];
  assert.equal(a.html, '<h2>THE SWEET SIDE</h2>');
  assert.deepEqual(a.m, [2, 10, 6, 10]); assert.deepEqual(a.d, [3, 25, 1, 6]);
  assert.equal(a.dvis, false); assert.equal(a.mvis, true); assert.equal(a.z, 9); assert.equal(a.va, 'top');
});

test('a second run adds nothing (original hidden on phones, or a phone copy already there)', () => {
  const hidden = docWith([block('111', '<h1>A</h1>', [2, 10, 6, 10], [3, 25, 1, 6], { mvis: false })]);
  assert.equal(phoneHeadingChanges(hidden).found.length, 0);
  const withCopy = docWith([block('111', '<h1>A B</h1>', [2, 10, 6, 10], [3, 25, 1, 6]), block('333', '<h2>A B</h2>', [2, 10, 6, 10], [3, 25, 1, 6], { dvis: false })]);
  assert.equal(phoneHeadingChanges(withCopy).found.length, 0);
});
