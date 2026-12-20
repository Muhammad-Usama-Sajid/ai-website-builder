// Practice full test, 12 Dec 2026 (new laptop): the look kit part "footer: site-wide - plain lists" ends with its
// closing comment "/* end footer: site-wide - plain lists */". cssParts read that comment as a part of its own (empty),
// and the CSS guard refused the save: "not buttons, gradients, photo treatments or a native component part", "NOT
// approved". These tests fail on that old tool: the closing comment belongs to the part above it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cssParts, END_MARKER } from '../squarespace/css-parts.mjs';
import { cssAddCheck } from '../squarespace/recipes/native-component-css.mjs';

const FOOTER = [
  '/* footer: site-wide - plain lists in the footer (practice, 12 Dec 2026; OWNER-PERMISSIONS 3 lists CSS allowed (markers, spacing), 11 footer: native first, then CSS) */',
  '#footer-sections ul[data-rte-list] { padding-left: 0; }',
  '#footer-sections ul[data-rte-list] li > *:first-child::before { content: none; }',
  '/* end footer: site-wide - plain lists */',
].join('\n');
const NEXT = '/* native component: labels - site-wide label colours */\n.sqs-block-html code { color: #222; }';

test('an "end <kind>: ..." comment closes the part above it; it is never a part of its own', () => {
  const parts = cssParts(`${FOOTER}\n${NEXT}`);
  assert.deepEqual(parts.map((p) => p.heading.slice(0, 24)), ['footer: site-wide - plai', 'native component: labels'], 'the old tool made 3 parts');
  assert.match(parts[0].text, /\/\* end footer: site-wide - plain lists \*\/$/, 'the end comment stays with its part (removed with it)');
  assert.ok(!parts.some((p) => /^end /.test(p.heading)));
});

test('the CSS guard does not refuse a part because of its closing comment', () => {
  const r = cssAddCheck(FOOTER, { cssParts });
  assert.equal(r.parts.length, 1);
  assert.ok(!r.parts.some((p) => /^end /.test(p.heading)), 'the old guard refused "end footer: ..." as a part');
});

test('only a real end marker: a heading that merely starts with the letters "end" still starts a part', () => {
  assert.ok(END_MARKER.test('/* end hover: site-wide - tertiary */'));
  assert.ok(END_MARKER.test('/* END heading script words: site-wide - h3 exception */'));
  assert.ok(!END_MARKER.test('/* endorsements > quote cards > shadow */'));
  assert.ok(!END_MARKER.test('/* ending section > gradients */'));
  const parts = cssParts('/* endorsements > quote cards > shadow */\n.a { color: red; }\n/* end hover: x */');
  assert.equal(parts.length, 1);
  assert.equal(parts[0].heading, 'endorsements > quote cards > shadow');
});
