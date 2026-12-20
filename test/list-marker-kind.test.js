// A LIST MARKER'S KIND (15 Dec 2026): Squarespace's own bullet list draws the sign "•" by ::before at the text size; a
// design's native disc (::marker) is a "dot". The compare (scripts/design-grid-match.mjs compareMeasures) must take them
// as the same look; before, a contact page got 12 false "design dot, built sign •" items. Neutral data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { markerKind } from '../scripts/design-grid-match.mjs';

test('the bullet sign is a dot; other marks keep their own kind', () => {
  for (const s of ['sign •', 'sign ●', 'sign ∙', 'sign ·']) assert.equal(markerKind(s), 'dot', s);
  assert.equal(markerKind('dot'), 'dot');
  for (const k of ['tick', 'cross', 'circle', 'number', 'none', 'sign —', 'sign →']) assert.equal(markerKind(k), k, k);
  assert.notEqual(markerKind('sign —'), markerKind('dot'), 'a dash is not a dot');
});

test('the compare uses the marker kind on both sides (never the raw kinds)', () => {
  const src = fs.readFileSync(new URL('../scripts/design-grid-match.mjs', import.meta.url), 'utf8');
  assert.match(src, /markerKind\(m\.kind\) !== markerKind\(a\.marker\.kind\)/);
  assert.doesNotMatch(src, /if \(m\.kind !== a\.marker\.kind\)/);
});
