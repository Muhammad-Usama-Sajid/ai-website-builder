// design-match.mjs focalContentItems: a built photo of ANOTHER aspect ratio is another cut of the picture (2 Dec 2026,
// Wellness About s5: the desktop coast photo is a fresh upload cut to the design's own 4:5 crop, so Squarespace loads a
// sharp variant instead of stretching the 750w file 1.75x). Its % places cannot be compared with the 16:9 design picture;
// the old check called it "65px more left". The same picture (same aspect) is still compared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { focalContentItems } from '../squarespace/design-match.mjs';

// the design: a 1600x900 photo in a 592x740 frame at 30% 50% (cover: 1316 wide, 724px slack)
const design = { h: 964, focal: [{ l: 80, r: 672, t: 112, b: 852, fx: 30, fy: 50, sx: 724, sy: 0, ar: 1.778 }] };

test('a built crop of another aspect ratio is not judged by content', () => {
  const crop = { h: 964, focal: [{ l: 80, r: 672, t: 112, b: 852, fx: 50, fy: 50, sx: 16, sy: 0, ar: 0.8 }] };
  assert.deepEqual(focalContentItems(design, crop, 'S5 "x"', 1440), [], 'old code: "FOCAL POINT ... 65px more left"');
});

test('the same picture placed wrong is still found', () => {
  const same = { h: 964, focal: [{ l: 80, r: 672, t: 112, b: 852, fx: 50, fy: 50, sx: 724, sy: 0, ar: 1.778 }] };
  // 50% instead of 30% of 724px slack: the plain FOCAL POINT check says it (more than 8px), so this one stays quiet
  assert.equal(focalContentItems(design, same, 'S5 "x"', 1440).length, 0);
  const shifted = { h: 964, focal: [{ l: 80, r: 672, t: 112, b: 852, fx: 30, fy: 50, sx: 1600, sy: 0, ar: 1.778 }] };
  assert.equal(focalContentItems(design, shifted, 'S5 "x"', 1440).length, 1, 'another frame of the same picture');
});
