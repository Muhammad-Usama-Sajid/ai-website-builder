// A FIRST BUILD ON AN EMPTY PAGE (14 Dec 2026, orla In Sync): the page had 0 faults before the save, so every look
// note of the new page was a "new fault" (11: one-word lines, a face cut, a 1024 button gap) and the build FAILED,
// though the grid round had judged the same notes non-blocking. Now, on a page that was empty before, only the new
// faults the GRID's blocking rule (scripts/grid-design.mjs blockingFault) blocks count. Old code: every new fault counted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gridLookLine, gridBlockingFaults, liveNewFaults } from '../squarespace/live-check.mjs';
import { blockingFault } from '../scripts/grid-design.mjs';

// the 11 "new" faults of the orla In Sync first build (data/quick/.../in-sync/2026-12-14T10-14-18-082Z/report.md)
const IN_SYNC = [
  { w: 390, type: 'one-word-line', px: 1, text: '"Synchronicity and meaningful / coincidences": one word alone on the last line' },
  { w: 390, type: 'one-word-line', px: 1, text: '"coincidence that simply defied / explanation.": one word alone on the last line' },
  { w: 390, type: 'one-word-line', px: 1, text: '"other people without their / permission.": one word alone on the last line' },
  { w: 390, type: 'face-cut', px: 999, text: '1 of 1 face(s) cut by the crop (focal 0.5,0.5)' },
  { w: 1024, type: 'button-gap', px: 14, text: '"Extraordinary coincidenc" over the button "SHARE YOUR STORY" (one empty row = 31px)' },
  { w: 1024, type: 'one-word-line', px: 1, text: '"in which life can / unfold.": one word alone on the last line' },
  { w: 1024, type: 'one-word-line', px: 1, text: '"reflections and practical insights / exploring:": one word alone on the last line' },
  { w: 1024, type: 'one-word-line', px: 1, text: '"to look a little / closer": one word alone on the last line' },
  { w: 1024, type: 'one-word-line', px: 1, text: '"it could possibly have / happened?": one word alone on the last line' },
  { w: 1024, type: 'face-cut', px: 999, text: '1 of 1 face(s) cut by the crop (focal 0.5,0.5)' },
  { w: 1440, type: 'face-cut', px: 999, text: '1 of 1 face(s) cut by the crop (focal 0.5,0.5)' },
];

test('a quick fault reads as the grid round\'s look line', () => {
  assert.equal(gridLookLine({ w: 390, type: 'one-word-line', px: 1, text: 'x' }), '390px: LOOK 1px one-word-line x');
});

test('the grid rule blocks none of the 11 In Sync look notes, but still blocks a spill / overlap / phone button gap', () => {
  for (const v of [9, 10]) assert.equal(gridBlockingFaults(IN_SYNC, blockingFault, v).length, 0);
  const real = [{ w: 1440, type: 'spill', px: 12, text: 'a text spills out of its block' }, { w: 390, type: 'overlap', px: 30, text: 'two blocks overlap' }, { w: 390, type: 'button-gap', px: 4, text: 'over the button' }];
  assert.equal(gridBlockingFaults(real, blockingFault, 10).length, 3);
});

test('the build counts only the grid-blocking new faults on a page that was empty before (old: all 11 failed it)', () => {
  const out = '15:16:12 in-sync-all-job: [24s] page saved and read back [70s] after save: 11 new fault(s) vs before (0 blocking by the grid rule), matches the try: false';
  const empty = liveNewFaults(out, { emptyBefore: true });
  assert.equal(empty.count, 0); assert.equal(empty.line, null); assert.equal(empty.notes, 11);
  // a page that had blocks before (change-only, a rebuild): every new fault counts, as before
  assert.equal(liveNewFaults(out, { emptyBefore: false }).count, 11);
  // a blocking one on an empty page still fails the build
  const out2 = 'after save: 3 new fault(s) vs before (1 blocking by the grid rule), matches the try: true';
  assert.match(liveNewFaults(out2, { emptyBefore: true }).line, /^LIVE CHECK: 1 new fault\(s\) after the save that the grid's rule blocks/);
  // an old quick.mjs line without the grid count: every new fault counts
  assert.equal(liveNewFaults('after save: 4 new fault(s) vs before, matches the try: true', { emptyBefore: true }).count, 4);
});

// 19 Dec 2026 (samleedesign Home change-only 9): the only new fault after the save was a 390 pic-cut that the page's
// approved exception names, yet the build FAILED (exceptions were applied to the summary line only). Now each new fault
// is printed ("NEW AFTER SAVE ...") and keep() drops the accepted ones; old code: count 1 and a LIVE CHECK line.
test('an excepted new fault after the save does not fail the build; a not-excepted one still does', () => {
  const out = [
    '[75s] after save: 1 new fault(s) vs before (0 blocking by the grid rule), matches the try: false',
    '[75s]   NEW AFTER SAVE 390px pic-cut yui_3_17_2_1_1797640070495_974997 32px the phone crop cuts 32% of the picture (its top / bottom); 1440px shows it whole',
  ].join('\n');
  const keep = (lines) => lines.filter((l) => !/pic-cut .*_974997 /.test(l));
  const r = liveNewFaults(out, { emptyBefore: false, keep });
  assert.equal(r.count, 0);
  assert.equal(r.line, null);
  const r2 = liveNewFaults(out, { emptyBefore: false, keep: (l) => l });
  assert.equal(r2.count, 1);
  assert.match(r2.line, /^LIVE CHECK: 1 new fault/);
  // the printed lines do not match the count (an older queue output): no change, every new fault counts
  assert.equal(liveNewFaults(out.split('\n')[0], { keep }).count, 1);
});
