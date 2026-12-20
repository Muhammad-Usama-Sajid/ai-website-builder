// Owner's video, 14 Dec 2026: "the header must be separated from the page, it is common sense": a thin line under the
// header (1px, a site colour with low opacity). Old: the site kit never looked at the header border (alexmorgan: off).
import test from 'node:test';
import assert from 'node:assert/strict';
import { HEADER_LINE, headerLineOk, KIT_PARTS } from '../scripts/site-kit.mjs';

test('the site kit asks for a thin line under the header', () => {
  assert.equal(headerLineOk({ borderOptions: { enabled: false, position: 'allSides', thickness: { value: 4 } } }), false);
  assert.equal(headerLineOk({ borderOptions: { enabled: true, position: 'allSides', thickness: { value: 4 } } }), false);
  assert.equal(headerLineOk({ borderOptions: HEADER_LINE }), true);
  assert.equal(HEADER_LINE.thickness.value, 1);
  assert.ok(HEADER_LINE.color.sitePaletteColor.alphaModifier <= 0.3, 'low opacity');
  assert.equal(KIT_PARTS.headerLine, 'header line');
});
