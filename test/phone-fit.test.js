// PHONE FIT (6 Dec 2026, Wellness overnight build): scripts/phone-fit.mjs sizes the phone rows of a grid design to the
// words (the owner's look review: "the gaps are too big" on phones; the check: phone-space, one empty row between parts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowsFor, fitSection } from '../scripts/phone-fit.mjs';

const tx = (r1, r2, h, extra = {}) => ({ cls: 't p1', m: [2, 10, r1, r2], text: true, fixed: false, h, mv: 't', ...extra });

test('rowsFor: two stacked texts keep 14px between them (35n - 11 px per n rows)', () => {
  assert.equal(rowsFor(24 - 17), 1);
  assert.equal(rowsFor(53), 2); // 53px of words + 6 room + 11 gap = 70 = 2 rows exactly
  assert.equal(rowsFor(54), 3);
});

test('a text with too many rows gives them back; the block under moves up', () => {
  const r = fitSection([tx(1, 10, 100), tx(10, 13, 60)], 14);
  // 100px of words, a text right under it: rowsFor(100) = 4 rows
  assert.deepEqual(r.m[0], [2, 10, 1, 5]);
  assert.deepEqual(r.m[1], [2, 10, 5, 7]);
});

test('a run of empty rows between two parts keeps ONE row', () => {
  const r = fitSection([tx(1, 3, 59), tx(7, 9, 59)], 10);
  assert.equal(r.m[1][2] - r.m[0][3], 1);
});

test('no empty row above an accordion (its own top padding is the space)', () => {
  const r = fitSection([tx(1, 3, 59), { cls: 'acc', m: [2, 10, 4, 7], text: true, fixed: false, h: 103, mv: 't' }], 8);
  assert.equal(r.m[1][2], r.m[0][3]);
  // an accordion as the last part: no empty row under it
  assert.equal(r.rm, r.m[1][3]);
});

test('a foot-set label with room on its top loses the empty row over it', () => {
  const r = fitSection([tx(1, 3, 59), tx(4, 6, 27, { cls: 't mono', mv: 'b' }), tx(6, 9, 94)], 10);
  assert.equal(r.m[1][2], r.m[0][3]);
});

test('a card keeps its padding rows (first and last shape rows)', () => {
  const card = { cls: 'shape', m: [2, 10, 1, 8], text: false, fixed: false, h: null };
  const r = fitSection([card, tx(2, 7, 59)], 9);
  assert.equal(r.m[1][2] - r.m[0][2], 1, 'one padding row on top');
  assert.equal(r.m[0][3] - r.m[1][3], 1, 'one padding row under');
});

test('a line alone on its row keeps that row (it was squeezed to 0 rows on the phone)', () => {
  const ln = { cls: 'line fill', m: [2, 4, 4, 5], text: false, fixed: false, h: null };
  const r = fitSection([tx(1, 3, 59), ln, tx(6, 8, 59)], 9);
  assert.equal(r.m[1][3] - r.m[1][2], 1, 'the line keeps one row');
});

test('a section with a background photo keeps the empty rows under its last part (the photo room)', () => {
  // words in rows 2-6 (too many: they need 2), then 8 empty rows of photo; rm 13
  const plain = fitSection([tx(2, 6, 59)], 13);
  const photo = fitSection([tx(2, 6, 59)], 13, { photoRoom: true });
  assert.deepEqual(photo.m[0], [2, 10, 2, 4]);
  assert.equal(photo.rm, 3 + 8); // the last part ends on line 4; 8 photo rows stay under it
  assert.ok(plain.rm < photo.rm);
});

test('a button as the last part gets one row; the empty row under it stays', () => {
  const btnB = (r1, r2) => ({ cls: 'btn-b', m: [2, 10, r1, r2], text: false, fixed: true, h: null, mv: 'c' });
  const r = fitSection([tx(1, 3, 59), btnB(4, 6)], 6);
  assert.deepEqual(r.m[1], [2, 10, 4, 5]);
  assert.equal(r.rm, 5, 'one empty row under the button');
});

// owner 8 Dec 2026 (Wellness FDA v3, twice): a phone row set BY HAND in the grid page is not undone by the next run
import { fitPage } from '../scripts/phone-fit.mjs';
const SEC = (rm, blocks, extra = '') => `<section data-test="page-section"><div class="fe" style="--rd:8;--rm:${rm}">${blocks.map((m, i) => `<div class="fe-block b t fe-block-L1-${i + 1}"${extra} style="--d:1/2/3/10;--m:${m}"><p>x</p></div>`).join('')}</div></section>`;
test('phone-fit leaves a section set by hand alone (record + data-phone="hand"); --refit fits it', () => {
  const sizes = [1, 2].flatMap((s) => [1, 2].map((i) => ({ s, i, h: 20, h360: 20 })));
  const page = SEC(12, ['1/2/6/10', '7/2/12/10']) + SEC(12, ['1/2/6/10', '7/2/12/10']);
  const r1 = fitPage(page, sizes);
  assert.ok(r1.changed > 0, 'the first run fits both sections'); assert.deepEqual(r1.kept, []);
  const [s1, s2] = r1.html.match(/<section[\s\S]*?<\/section>/g);
  // a hand fix in section 1: its second text one row lower
  const hand = s1.replace(/--m:(\d+)\/2\/(\d+)\/10(?=[^]*--m:)/, '--m:$1/2/$2/10').replace(/(--m:)(\d+)(\/2\/)(\d+)(\/10)(?![^]*--m:)/, (x, a, r1v, b, r2v, c) => `${a}${+r1v + 1}${b}${+r2v + 1}${c}`);
  assert.notEqual(hand, s1);
  const logs = []; const r2 = fitPage(hand + s2, sizes, { record: r1.record, log: (x) => logs.push(x) });
  assert.deepEqual(r2.kept, [1]); assert.ok(r2.html.startsWith(hand), 'the hand-set section is unchanged');
  assert.match(logs.join('\n'), /s1: phone rows LEFT AS SET: changed by hand/);
  const r3 = fitPage(r2.html, sizes, { record: r2.record });
  assert.deepEqual(r3.kept, [1], 'still kept on the run after'); assert.equal(r3.html, r2.html);
  const r4 = fitPage(r2.html, sizes, { record: r2.record, refit: true });
  assert.deepEqual(r4.kept, []); assert.ok(!r4.html.startsWith(hand), '--refit fits it again');
  const marked = fitPage(SEC(12, ['1/2/6/10', '7/2/12/10'], ' data-phone="hand"'), sizes);
  assert.deepEqual(marked.kept, [1], 'a block marked data-phone="hand" keeps its section'); assert.equal(marked.changed, 0);
});

// Wellness 11 Dec 2026: a block written "--d:..;--z:..;--m:.." was skipped while its card moved (text and card came apart)
test('phone-fit reads --m anywhere in the style (another value between --d and --m)', () => {
  const sizes = [1, 2].map((i) => ({ s: 1, i, h: 20, h360: 20 }));
  const plain = SEC(12, ['1/2/6/10', '7/2/12/10']);
  const zed = plain.replace('style="--d:1/2/3/10;--m:7/2/12/10"', 'style="--d:1/2/3/10;--z:2;--m:7/2/12/10"');
  assert.notEqual(zed, plain);
  const a = fitPage(plain, sizes); const b = fitPage(zed, sizes);
  assert.equal(b.changed, a.changed, 'both blocks are fitted');
  assert.deepEqual(b.record.sections[1].m, a.record.sections[1].m, 'the same phone places');
  assert.match(b.html, /--z:2;--m:/, 'the other value stays where it was');
});

// Wellness Root & Rise, 11 Dec 2026: the hero's phone FILL button at the section's foot got one row (the "row grows to the
// button" rule) and Squarespace drew it ~22px tall live (a Fill button takes its block's height)
test('a phone Fill button at the foot keeps its rows; a Fit button still gets one row', () => {
  const fit = (b) => ({ cls: 'btn-b', m: [2, 10, 4, 6], text: false, fixed: true, h: null, mv: 'c', ...b });
  const tx = { cls: 't p2', m: [2, 10, 1, 3], text: true, fixed: false, h: 59, need: 2, mv: 't' };
  assert.deepEqual(fitSection([tx, fit()], 6).m[1].slice(2), [4, 5], 'Fit: one row');
  assert.deepEqual(fitSection([tx, fit({ mfill: true })], 6).m[1].slice(2), [4, 6], 'Fill: its two rows stay');
  // the grid page's data-mfill / data-mv (double quotes, as grid-design writes them) are read
  const page = (fill) => `<section data-test="page-section"><div class="fe" style="--rd:8;--rm:6"><div class="fe-block b t p2" style="--d:1/2/3/10;--m:1/2/3/10"><p>x</p></div><div class="fe-block b btn-b" data-dv="c" data-mv="c" ${fill ? 'data-mfill="true" ' : ''}style="--d:1/2/3/10;--m:4/2/6/10"></div></div></section>`;
  const sizes = [{ s: 1, i: 1, h: 59, h360: 59 }, { s: 1, i: 2, h: null, h360: null }];
  assert.match(fitPage(page(true), sizes).html, /--m:4\/2\/6\/10/, 'the Fill button keeps 2 rows');
  assert.match(fitPage(page(false), sizes).html, /--m:4\/2\/5\/10/, 'a Fit button: one row');
});

// samleedesign Contact, 19 Dec 2026: a native FORM block (class form-b) counted as an empty shape, so phone-fit took out
// every row under it and the form and its card were left with ONE phone row (the fields spilled over the next section)
test('phone-fit keeps the rows of a form and its card (a form is never empty room)', () => {
  const sizes = [{ s: 1, i: 1, h: 20, h360: 20 }];
  const sec = '<section data-test="page-section"><div class="fe" style="--rd:8;--rm:24">'
    + '<div class="fe-block b t mono fe-block-L1-1" style="--d:1/2/3/10;--m:1/2/3/10"><p>x</p></div>'
    + '<div class="fe-block b shape fill fe-block-L1-2" style="--d:1/2/3/10;--m:4/2/22/10"></div>'
    + '<div class="fe-block b form-b fe-block-L1-3" data-form="contact" style="--d:1/2/3/10;--m:5/3/21/9"><form></form></div></div></section>';
  const r = fitPage(sec, sizes);
  const m = [...r.html.matchAll(/--m:(\d+)\/(\d+)\/(\d+)\/(\d+)/g)].map((x) => [+x[1], +x[3]]);
  assert.equal(m[2][1] - m[2][0], 16, `the form keeps its 16 phone rows: ${JSON.stringify(m)}`);
  assert.ok(m[1][1] - m[1][0] >= 18, `its card still holds it: ${JSON.stringify(m)}`);
});
