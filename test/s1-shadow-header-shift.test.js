// The hero (s1) under an overlaid site header: the built s1 starts at the page top, the design's s1 under its header,
// so every built part of s1 is ~the header height lower in section coordinates. The place checks shift the design's s1
// by that height; the SHADOW checks did not (2 Dec 2026, Wellness About hero): the name card's shadow (448x63, 92px
// lower) was "none there" in the review sheet and paired with the portrait's shadow in the gate (a false SHADOW SHAPE).
import test from 'node:test';
import assert from 'node:assert/strict';
import { detailItems } from '../squarespace/design-match.mjs';
import { sectionSheet } from '../squarespace/review-page.mjs';

const sec = (shadows, h) => ({ h, label: 'Meet Danelle', words: ['meet', 'danelle'], texts: [], media: [], boxes: [], shadows });
const portraitD = { l: 867, r: 1360, t: 72, b: 689, css: 'rgba(0, 0, 0, 0.55) 0px 30px 70px -20px' };
const cardD = { l: 827, r: 1275, t: 586, b: 649, css: 'rgba(0, 0, 0, 0.6) 0px 24px 50px -20px' };
const portraitB = { l: 867, r: 1360, t: 164, b: 781, css: 'drop-shadow(rgba(0, 0, 0, 0.55) 0px 30px 25px)' };
const cardB = { l: 827, r: 1275, t: 678, b: 741, css: 'drop-shadow(rgba(0, 0, 0, 0.6) 0px 24px 15px)' };
const D = [sec([portraitD, cardD], 793)]; const B = [sec([portraitB, cardB], 889)];

test('gate: s1 shadows are compared at the header-shifted place (no false SHADOW SHAPE / MISSING)', () => {
  const items = detailItems(D, B, [0], 1440, { headerAdd: 92 }).filter((t) => /^SHADOW/.test(t));
  assert.deepEqual(items, [], `old code: the card's shadow paired with the portrait's: ${items.join(' | ')}`);
});

test('review sheet: the name card shadow is found at its place', () => {
  const rows = sectionSheet(D[0], B[0], 1440, { add: 92 }).map((r) => JSON.stringify(r));
  assert.ok(!rows.some((r) => /none there/.test(r)), `old code: "none there": ${rows.filter((r) => /shadow/.test(r)).join(' | ')}`);
});
