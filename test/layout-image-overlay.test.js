// IMAGE OVERLAY in the block list (owner 5 Dec 2026, Wellness Home: "an overlay on the 3 images, the option is inside"):
// Squarespace's own image overlay (map row image.overlay, proven 3 Dec 2026: value.imageOverlay { enabled, color,
// blendMode }). Fails on the old tool: the checker refused the field "overlay", the design drew no wash and the build
// sent no imageOverlay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandPage, imageOverlayValue } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';
import { nativeColor } from '../squarespace/recipes/section-parts.mjs';

const SITE = { site: 'https://example.invalid', images: { p: { file: 'img/p.jpg' } }, look: { css: [], code: {} }, units: {} };
const PHOTO = { key: 'photo', type: 'image', img: 'p', alt: 'A photo', overlay: 25, d: [2, 10, 1, 5], m: [2, 10, 1, 5] };
const faultsOf = (b) => checkExpanded(expandPage({ page: 'zz-t', sections: [{ rows: { d: 10, m: 10 }, blocks: [b] }] }, SITE), SITE).faults;

test('the checker takes an overlay % and refuses a bad one', () => {
  assert.deepEqual(faultsOf(PHOTO), []);
  assert.ok(faultsOf({ ...PHOTO, overlay: 95 }).some((f) => /overlay is a whole %/.test(f)));
  assert.ok(faultsOf({ ...PHOTO, overlay: 0.25 }).some((f) => /overlay is a whole %/.test(f)));
});

test('the build sends Squarespace\'s own image overlay (black at the %), none without it', () => {
  const p = partOf({ ...PHOTO, at: 's1 photo' }, { nativeColor, img: { p: 'img-id' } });
  assert.deepEqual(p.value.imageOverlay, { enabled: true, blendMode: 'normal', color: { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'black', alphaModifier: 0.25 } } });
  const q = partOf({ ...PHOTO, overlay: undefined, at: 's1 photo' }, { nativeColor, img: { p: 'img-id' } });
  // 19 Dec 2026 (samleedesign): no overlay = the overlay switched OFF, never "nothing sent": a new picture is a copy of
  // the site's sample picture, and that one can carry the template's dark overlay (51% black, multiply)
  const OFF = { enabled: false, blendMode: 'normal', color: { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'black', alphaModifier: 0 } } };
  assert.deepEqual(q.value.imageOverlay, OFF);
  assert.deepEqual(imageOverlayValue(0, nativeColor), { imageOverlay: OFF });
  const g = partOf({ ...PHOTO, gradient: 'card', at: 's1 photo' }, { nativeColor, img: { p: 'img-id' } });
  assert.deepEqual(g.value.imageOverlay, OFF, 'a card gradient photo: the shade is the gradient part, the native overlay off');
});
