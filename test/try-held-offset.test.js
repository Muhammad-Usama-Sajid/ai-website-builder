// 15 Dec 2026 (Northwind Delta Home build, the save try): a new block the try cannot draw is HELD over its grid cells
// (quick.mjs holds). The number circles 01-03 (sections 4 and 8) carry a declared phone offset of 13-16px into their
// card; held WITHOUT it they started at the card's own column and "touched" its edge ("(media) 0px from its box's
// edge" x6), and the try refused a good save. Now a held block keeps its declared offset (layout-changes.mjs
// heldOffsets -> holds[].off) and the try draws it there (quick.mjs translate). Fails on the old code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { heldOffsets } from '../squarespace/layout-changes.mjs';

const off = (x, y) => ({ x: { unit: 'px', value: x }, y: { unit: 'px', value: y } });

test('heldOffsets: desktop and phone offsets of an added block, in px', () => {
  const a = { type: 'text', value: { transforms: { offset: off(0, 12) }, breakpointOverrides: { system_mobile: { transforms: { offset: off(13, -7) } } } } };
  assert.deepEqual(heldOffsets(a), { d: [0, 12], m: [13, -7] });
  // no phone override: the phone draws the desktop offset
  assert.deepEqual(heldOffsets({ value: { transforms: { offset: off(6, -7) } } }), { d: [6, -7], m: [6, -7] });
  // nothing to shift
  assert.equal(heldOffsets({ value: { transforms: { offset: off(0, 0) } } }), null);
  assert.equal(heldOffsets({ type: 'shape' }), null);
});

test('the try holds a block with its offset and draws it shifted', () => {
  const lc = fs.readFileSync(new URL('../squarespace/layout-changes.mjs', import.meta.url), 'utf8');
  assert.match(lc, /const off = heldOffsets\(a\);[^\n]*out\.holds\.push\([^\n]*\.\.\.\(off \? \{ off \} : \{\}\)/);
  const q = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(q, /shift\(h\.off\?\.d\)/);
  assert.match(q, /shift\(h\.off\?\.m\)/);
  assert.match(q, /transform: translate\(\$\{o\[0\]\}px, \$\{o\[1\]\}px\)/);
});

// 15 Dec 2026 (same build, try 3): a held TEXT is measured over its whole cells in the try, the real page by its words;
// the centred "01"-"03" and two card lists were "0px from the card's edge". The try marks held texts like held buttons
// (their "in <card>" box-edge items are judged on the live page). Fails on the old code (buttons only).
test('the try marks held texts and drops their box-edge room items like held buttons', () => {
  const q = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(q, /h\.type === 'text'\) el\.setAttribute\('data-quick-hold', 'text'\)/);
  assert.match(q, /\[data-quick-hold="button"\], \[data-quick-hold="text"\]/);
});
