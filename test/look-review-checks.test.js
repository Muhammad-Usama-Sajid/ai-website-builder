// Owner look review of the built zz-test-home / zz-test-inner (4 Dec 2026): "The checks missed all of this. Add three
// checks (they fail before, pass after, each with a test)":
//  a. ONE WORD ALONE: a paragraph whose last line holds a single word, at 1440, 1024 and 390.
//  b. BUTTON TOO CLOSE: less than one empty row between a text and the button under it.
//  c. PHONE SPACE: in a section on phone, an empty gap more than about 2 times the other gaps (one empty grid row).
// The rules are pure (quick-compare.mjs) and sent into the page with the look measure (quick-measure.mjs), so the
// design check, the save queue's try and the gate run the same code. The numbers below are the live pages' own,
// measured before the fix (4 Dec 2026, 10:50 UTC).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { aloneOnLastLine, buttonTooClose, phoneSpaceFaults, isRoom } from '../squarespace/quick-compare.mjs';
import { designRoomFaults } from '../scripts/design-from-layout.mjs';
import { measureCall } from '../squarespace/quick-measure.mjs';

test('a. one word alone on the last line of a paragraph', () => {
  // "Open on Saturday mornings. Bring a sketch, a photo or just the size of the / wall." (zz-test-home 1440)
  assert.equal(aloneOnLastLine([264, 264, 264, 264, 264, 264, 264, 264, 264, 264, 264, 264, 264, 264, 264, 292]), true);
  assert.equal(aloneOnLastLine([264, 264, 264, 292, 292]), false, 'two words on the last line');
  assert.equal(aloneOnLastLine([264, 264.5, 265]), false, 'one line only');
  assert.equal(aloneOnLastLine([264]), false);
  assert.equal(aloneOnLastLine(undefined), false);
});

test('b. a button less than one empty row under its text', () => {
  assert.equal(buttonTooClose(8, 37.66), true, 'the list item text 8px over its button (zz-test-inner 1440)');
  assert.equal(buttonTooClose(7, 35), true, 'the same on phone');
  assert.equal(buttonTooClose(57, 37.66), false, 'one empty row (zz-test-home hero)');
  assert.equal(buttonTooClose(37, 37.66), false, 'a row less 1px of rounding');
  assert.equal(buttonTooClose(NaN, 37), false);
  assert.equal(isRoom({ type: 'button-gap' }), true, 'smaller is worse when the save compares before / after');
});

test('c. phone space: a gap more than about 2 times one empty grid row', () => {
  const unit = 24 + 2 * 11; // the practice site's phone grid: a 24px row and its two 11px gaps
  // zz-test-home "Come and see the workshop" band at 390, before: every gap too big
  const before = [{ at: 'top', px: 105 }, { at: 'inside', px: 104 }, { at: 'inside', px: 125 }, { at: 'bottom', px: 105 }];
  assert.deepEqual(phoneSpaceFaults(before, unit).map((g) => g.px), [105, 104, 125, 105]);
  // zz-test-inner questions section at 390: 119px above the accordion, the rest fine
  assert.deepEqual(phoneSpaceFaults([{ at: 'top', px: 49 }, { at: 'inside', px: 25 }, { at: 'inside', px: 63 }, { at: 'inside', px: 119 }, { at: 'bottom', px: 63 }], unit).map((g) => g.px), [119]);
  // balanced: no fault
  assert.deepEqual(phoneSpaceFaults([{ at: 'top', px: 80 }, { at: 'inside', px: 57 }, { at: 'inside', px: 50 }, { at: 'bottom', px: 80 }], unit), []);
  assert.deepEqual(phoneSpaceFaults(before, 0), [], 'no grid, no rule');
});

test('the three rules run in the page (design check, save try, gate) and fail the design', () => {
  const m = fs.readFileSync(new URL('../squarespace/quick-measure.mjs', import.meta.url), 'utf8');
  assert.match(m, /export function measureInPage\(\{ watch, cards = \[\] \}, mediaFillsCard = \(\) => false, look = \{\}\)/);
  for (const [rule, type] of [['buttonTooClose', 'button-gap'], ['aloneOnLastLine', 'one-word-line'], ['phoneSpaceFaults', 'phone-space']]) {
    assert.ok(m.includes(`look.${rule}(`), `the measure uses ${rule}`);
    assert.ok(m.includes(`type: '${type}'`), `the measure reports ${type}`);
  }
  assert.match(m, /\[1440, 1024, 390\]\.includes\(Math\.round\(VW\)\)/, 'a. at the widths the owner named');
  assert.match(m, /section \.list-item/, 'b. native list items too');
  const call = measureCall({ watch: [] });
  for (const f of ['aloneOnLastLine', 'buttonTooClose', 'phoneSpaceFaults']) assert.ok(call.includes(`${f}: function ${f}(`), `${f} is sent with the measure`);
  assert.doesNotThrow(() => new Function(`return ${call}`)); // eslint-disable-line no-new-func -- only compiled, not run
  // the design check fails on all three (a design the owner approves can no longer hold them)
  assert.deepEqual(designRoomFaults([
    { type: 'one-word-line', ids: 'a', px: 1, text: '"the size of the / wall."' },
    { type: 'button-gap', ids: 'b / c', px: 8, text: 'x' },
    { type: 'phone-space', ids: 's top#0', px: 105, text: 'above the first part: 105px' },
    { type: 'broken-word', ids: 'a', px: 2, text: 'Be' },
  ]), ['LOOK 1px one-word-line "the size of the / wall."', 'LOOK 8px button-gap x', 'LOOK 105px phone-space above the first part: 105px']);
});

test('layout-shell keeps the shell there is when no sample page loads (4 Dec 2026: an empty shell was written over it)', async () => {
  const { shellKept } = await import('../scripts/layout-shell.mjs');
  assert.match(shellKept(0, true), /KEPT/, 'nothing read, a shell there: kept, nothing written');
  assert.equal(shellKept(5, true), null, 'samples read: written');
  assert.equal(shellKept(0, false), null, 'the first shell of a site: written');
  const s = fs.readFileSync(new URL('../scripts/layout-shell.mjs', import.meta.url), 'utf8');
  assert.ok(s.indexOf('if (kept) throw new Error(kept);') < s.indexOf("fs.writeFileSync(path.join(dir, 'templates.json')"), 'checked before the first write');
});
