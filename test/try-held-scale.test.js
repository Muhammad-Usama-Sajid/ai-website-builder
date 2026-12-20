// 16 Dec 2026 (Miss Coincidence About, change-only save round 2): the thin red label lines are new SHAPES with a
// declared Scale y 3% (phone 4%). The try cannot draw a new shape, so it HOLDS its grid cells (quick.mjs holds); held
// WITHOUT its Scale it was a whole-cell box across the label texts ("ABOUT ORLA" ... "sits across its box's edge" x4
// at 390) and the try refused a good save. Now a held block keeps its declared Scale (layout-changes.mjs heldScales ->
// holds[].sc) and the try draws it scaled (quick.mjs "scale:"). Fails on the old code.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { heldScales } from '../squarespace/layout-changes.mjs';

const sc = (x, y) => ({ x: { unit: '%', value: x }, y: { unit: '%', value: y } });

test('heldScales: desktop and phone Scale of an added block, in %', () => {
  const a = { type: 'shape', value: { transforms: { scale: sc(100, 3) }, breakpointOverrides: { system_mobile: { transforms: { scale: sc(100, 4) } } } } };
  assert.deepEqual(heldScales(a), { d: [100, 3], m: [100, 4] });
  // no phone override: the phone draws the desktop Scale
  assert.deepEqual(heldScales({ value: { transforms: { scale: sc(90, 90) } } }), { d: [90, 90], m: [90, 90] });
  // nothing scaled
  assert.equal(heldScales({ value: { transforms: { scale: sc(100, 100) } } }), null);
  assert.equal(heldScales({ type: 'shape', value: {} }), null);
});

test('the try holds a block with its Scale and draws it scaled', () => {
  const lc = fs.readFileSync(new URL('../squarespace/layout-changes.mjs', import.meta.url), 'utf8');
  assert.match(lc, /const sc = heldScales\(a\);[^\n]*out\.holds\.push\([^\n]*\.\.\.\(sc \? \{ sc \} : \{\}\)/);
  const q = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(q, /grow\(h\.sc\?\.d\)/);
  assert.match(q, /grow\(h\.sc\?\.m\)/);
  assert.match(q, /scale: \$\{s\[0\] \/ 100\} \$\{s\[1\] \/ 100\} !important;/);
});

// 16 Dec 2026 (Miss Coincidence Contact): a held shape's svg in the normal flow fell back to its default 150px height and
// grew its grid row (false 156px / 171px phone-space faults, the try refused a good save). It lies absolute now.
test('a held shape cannot grow its row (its svg lies absolute in the cells)', () => {
  const q = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  const line = q.split('\n').find((l) => /h\.type === 'shape'\) \{?\s*el\./.test(l)) ?? '';
  assert.match(line, /position:absolute;inset:0/);
  assert.match(line, /el\.style\.position = 'relative'/);
});
