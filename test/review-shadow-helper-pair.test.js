// review-page.mjs shadowPairs(): a SHADOW HELPER strip (the writers' shadowAt: a 100px strip at the card's bottom with
// the design's box-shadow) is the card's shadow (2 Dec 2026, Wellness Research & Education s2 / s6: the review sheet said
// "shadow MISSING" for three cards and the blog photo that show the design's shadow; the overlap 100/500 was under 0.3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shadowPairs } from '../squarespace/review-page.mjs';

test('a bottom shadow helper with the card\'s sides and bottom is paired with the design card shadow', () => {
  const D = [{ t: 112, b: 612, l: 80, r: 488, css: 'rgba(14,42,59,.45) 0px 30px 60px -30px' }];
  const B = [{ t: 512, b: 612, l: 81, r: 488, css: 'rgba(14,42,59,.45) 0px 30px 60px -30px' }];
  assert.equal(shadowPairs(D, B).length, 1);
});
test('a shadow elsewhere is still not paired', () => {
  const D = [{ t: 112, b: 612, l: 80, r: 488, css: 'x' }];
  const B = [{ t: 512, b: 612, l: 520, r: 928, css: 'x' }];
  assert.equal(shadowPairs(D, B).length, 0);
});
