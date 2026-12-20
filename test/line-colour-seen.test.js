// A line colour is judged AS SEEN over its section background (13 Dec 2026): the site kit sets a theme's line colour as
// a site colour + alpha (blue at 20% on white looks like a pale blue line); the checks compared the raw blue + alpha with
// the design's solid pale colour and called every line OFF. Neutral made-up colours.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { seenOver, lineColourItems } from '../squarespace/design-match.mjs';
import { lineRows } from '../squarespace/review-page.mjs';

const white = { r: 255, g: 255, b: 255, a: 1 };
const pale = { r: 210, g: 217, b: 236, a: 1 }; // = 20% of the blue below on white
const blue20 = { r: 32, g: 64, b: 160, a: 0.2 };
const line = (c) => ({ t: 100, b: 101, l: 100, r: 600, c });
const sec = (c, bg) => ({ h: 400, bg, lines: [line(c)] });

test('a see-through colour is mixed over the background; a solid one or no background stays', () => {
  assert.deepEqual(seenOver(blue20, white), { r: 210, g: 217, b: 236, a: 1 });
  assert.equal(seenOver(pale, white), pale);
  assert.equal(seenOver(blue20, null), blue20);
});

test('a line of site colour + alpha that looks like the design line is not a LINE COLOUR item / OFF row', () => {
  assert.deepEqual(lineColourItems(sec(pale, white), sec(blue20, white), 's1', 1440), []);
  assert.equal(lineColourItems(sec(pale, white), sec({ ...blue20, a: 1 }, white), 's1', 1440).length, 1); // solid blue = off
  const rows = lineRows(sec(pale, white), sec(blue20, white), 1440);
  assert.ok(rows.length >= 1 && !rows.some((r) => /colour/.test(JSON.stringify(r))), JSON.stringify(rows));
});

test('a section background measured on one side only is used for both (the design had none: equal colours were OFF)', () => {
  const half = { r: 11, g: 27, b: 46, a: 0.22 };
  assert.deepEqual(lineColourItems(sec(half, null), sec(half, white), 's1', 1440), []);
  assert.deepEqual(lineColourItems(sec(pale, null), sec(blue20, white), 's1', 1440), []);
  const rows = lineRows(sec(half, null), sec(half, white), 1440);
  assert.ok(!rows.some((r) => /colour/.test(JSON.stringify(r))), JSON.stringify(rows));
});

test('the colour behind the line itself wins over the section colour (a line on a navy box in a white section)', () => {
  const navy = { r: 11, g: 27, b: 46, a: 1 }; const dline = { r: 36, g: 64, b: 94, a: 1 }; const sky35 = { r: 96, g: 160, b: 224, a: 0.2 };
  const d = { h: 400, bg: white, lines: [{ ...line(dline), u: navy }] }; const b = { h: 400, bg: null, lines: [{ ...line(sky35), u: navy }] };
  assert.deepEqual(lineColourItems(d, b, 's1', 1440), []);
  assert.equal(lineColourItems({ ...d, lines: [line(dline)] }, { ...b, lines: [line(sky35)] }, 's1', 1440).length, 1); // over white = off
  assert.ok(!lineRows(d, b, 1440).some((r) => /colour/.test(JSON.stringify(r))));
});

