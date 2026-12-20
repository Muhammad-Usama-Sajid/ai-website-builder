// THE WIDTHS (owner 15 Dec 2026, F2 + E1): "The 3 other checks: limit all 3 to 1440, 390 and 1000 ... 1440 = desktop,
// 390 = mobile. These are the real checks. 1000 is only a safety check. It finds texts or buttons that break onto a
// second line". The look check, the short-text fitter and the side by side; for check version 11 sites (v8-v10 keep
// their widths: a site moves only on the owner's word). Each test fails on the old widths.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { V11_WIDTHS, widthsFor, v11LookFilter, breakOnlyAt1000 } from '../squarespace/v11-rules.mjs';
import { LAPTOP_WIDTHS, WORD_WIDTHS } from '../squarespace/fit-short-texts.mjs';

const src = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const OLD_LOOK = [1920, 1440, 1280, 1024, 390, 375, 360];

test('a v11 site is checked at 1440, 1000 and 390; a v10 site keeps its old widths', () => {
  assert.deepEqual(V11_WIDTHS, [1440, 1000, 390]);
  assert.deepEqual(widthsFor(11, OLD_LOOK), [1440, 1000, 390]);
  assert.deepEqual(widthsFor(10, OLD_LOOK), OLD_LOOK);
  assert.deepEqual(widthsFor(9, [1440, 1024, 390]), [1440, 1024, 390]);
});

test('at 1000 only the line breaks count (look check and side by side); 1440 and 390 keep everything', () => {
  const items = ['LOOK 1000px spill: a picture leaves its section', 'LOOK 1000px one-word-line: "us" alone', 'LOOK 1000px broken-word: "ORGA-NIC"',
    'LOOK 1440px spill: x', 'LOOK 390px overlap: y', 'ORIGINAL LENGTH at 1000px: the built page is 5000px', 'ORIGINAL PILL MISSING at 390px: "New"',
    'ORIGINAL TOO LITTLE SPACE BELOW THE HERO at 1440px: 10px'];
  assert.deepEqual(v11LookFilter(items, { version: 11 }), ['LOOK 1000px one-word-line: "us" alone', 'LOOK 1000px broken-word: "ORGA-NIC"', 'LOOK 1440px spill: x',
    'LOOK 390px overlap: y', 'ORIGINAL PILL MISSING at 390px: "New"', 'ORIGINAL TOO LITTLE SPACE BELOW THE HERO at 1440px: 10px']);
  assert.deepEqual(v11LookFilter(items, { version: 10 }), items);
});

test("the look check's own measure keeps only line breaks at 1000", () => {
  const m = { 1440: { faults: [{ type: 'spill' }] }, 1000: { faults: [{ type: 'spill' }, { type: 'one-word-line' }, { type: 'broken-word' }, { type: 'overlap' }] } };
  breakOnlyAt1000(m);
  assert.deepEqual(m[1000].faults.map((f) => f.type), ['one-word-line', 'broken-word']);
  assert.deepEqual(m[1440].faults.map((f) => f.type), ['spill']);
  assert.match(src('squarespace/quick.mjs'), /const DEFAULT_WIDTHS = \[1440, 1000, 390\];/);
  // inside measureAll: the check, its count and every save's before / after compare (15 Dec trial: the count said 16, 11 were kept)
  // v14 (19 Dec 2026): the loop also reads the layout facts; the v14 faults are added AFTER the 1000 filter (v14AtWidth)
  assert.match(src('squarespace/quick.mjs'), /await addFaceFaults\(res\[w\]\);(?: \}|\n    if \(V14_ON\)[^\n]*\n  \})\n[^\n]*\n[^\n]*\n  breakOnlyAt1000\(res, V12_ON \? \{ v12: true \} : \{\}\);\n(?:  for \(const \[w, list\] of Object\.entries\(v14\)\) res\[w\]\.faults\.push\(\.\.\.v14AtWidth\(list, Number\(w\)\)\);\n)?(?:  if \(V13_ON\)[^\n]*\n)?  const n = /); // v12 (17 Dec 2026): a v12 site keeps the overlaps at 1000 (test/check-v12.test.js)
});

test('the short-text fitter measures at 1000 only (was 1024 / 900 and 768-1024)', () => {
  assert.deepEqual(LAPTOP_WIDTHS, [1000]);
  assert.deepEqual(WORD_WIDTHS, [1000]);
});

test('the finish gate uses the version widths for the look check, the header, the pictures and the side by side', () => {
  const s = src('squarespace/finish-page.mjs');
  assert.match(s, /'--widths', widthsFor\(version, LOOK_WIDTHS\)\.join\(','\)/);
  assert.match(s, /return v11LookFilter\(lookItems\(/);
  assert.match(s, /for \(const w of widthsFor\(version, PICTURE_WIDTHS\)\)/);
  assert.match(s, /widthsFor\(version, \[1920, 1440, 1280, 1024\]\)/);
  assert.match(s, /'--widths', widthsFor\(version, \[1440, 1024, 390\]\)\.join\(','\)/);
  assert.match(s, /return v11LookFilter\(\[\.\.\.r\.out\.matchAll/);
});
