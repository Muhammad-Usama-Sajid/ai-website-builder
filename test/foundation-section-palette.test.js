// 2 Dec 2026 (TEST SITE Quillmoor, card mz03a56740cf): every section background of the design must be a palette
// colour, because a native section theme can only show palette colours. The old foundation-from-design.js took only
// neutrals (saturation < 0.25) as slots, so the design's deep pine section colour #1F3A2E was missing and the dark
// sections could not be pine. Fails on the old code (no paletteFrom export).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paletteFrom } from '../server/design/foundation-from-design.js';

const QUILLMOOR_ROOT = ['#1F3A2E', '#18301F', '#B07A45', '#96652F', '#D6A874', '#F4EFE6', '#FBF8F2', '#E6DCCB', '#22211F', '#2A2926', '#5E5A52'];

test('a saturated dark section colour (pine) becomes darkAccent; a second light section colour becomes a light slot', () => {
  const p = paletteFrom(QUILLMOOR_ROOT, ['#1F3A2E', '#F4EFE6', '#E6DCCB']);
  assert.equal(p.length, 5);
  for (const c of ['#1F3A2E', '#F4EFE6', '#E6DCCB']) assert.ok(p.includes(c), `${c} must be a palette colour: ${p.join(' ')}`);
  assert.equal(p[3], '#1F3A2E', 'pine = darkAccent');
  assert.equal(p[2], '#B07A45', 'the accent stays the most saturated colour');
  assert.equal(p[4], '#22211F', 'black stays the darkest neutral (the text)');
  assert.deepEqual(p.slice(0, 2), ['#F4EFE6', '#E6DCCB'], 'light slots: lightest first');
});

test('a design whose section colours are already slots keeps the old palette (the pilot design)', () => {
  const root = ['#0E2A3B', '#0A2230', '#BF602E', '#FAFAF8', '#EEF0EA', '#1D2E38', '#53636B'];
  const before = paletteFrom(root, []);
  const p = paletteFrom(root, ['#0E2A3B', '#EEF0EA']);
  assert.deepEqual(p, before);
});

test('two dark section colours fill darkAccent and black', () => {
  const p = paletteFrom(['#FFFFFF', '#F0F0F0', '#E0457B', '#333333', '#111111'], ['#123456', '#0B3D2E', '#FFFFFF']);
  assert.equal(p[3], '#123456');
  assert.equal(p[4], '#0B3D2E');
  assert.equal(p[0], '#FFFFFF');
});
