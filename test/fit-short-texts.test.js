// Owner's videos, 14 Dec 2026: a short label that wraps on a laptop width is fixed by making its block 1-2 grid
// columns wider into FREE space ("these things you should know yourself"). Old behaviour: the wrap was filed as a
// small note under OK FAULTS and nothing was widened.
import test from 'node:test';
import assert from 'node:assert/strict';
import { oneLineParts, shortFaults, growOptions, changeList, realBreaks } from '../squarespace/fit-short-texts.mjs';

test('a small label must be one line at every desktop width, a big heading may wrap', () => {
  assert.deepEqual(oneLineParts([{ t: 'WHY ORGANIC', lines: 2, px: 14 }, { t: 'One small page, checked.', lines: 2, px: 64 }]), [0]);
  assert.deepEqual(oneLineParts([{ t: 'Social Media Management', lines: 1, px: 30 }]), [0]); // one line at 1440: keep it
});

// owner 15 Dec 2026 (F2, E1): the fitter measures at 1000 only ("1000 is only a safety check"); 1024 / 800 no more
test('the label that wraps at 1000 and a word broken at 1000 are faults; 1024 and 800 are not measured any more', () => {
  const b = { els: [{ t: 'WHY ORGANIC', lines: 1, px: 14 }], broken: [] };
  const f = shortFaults(b, { 1000: { els: [{ t: 'WHY ORGANIC', lines: 2 }], broken: ['ORGANIC'] } });
  assert.ok(f.some((x) => x.startsWith('1000 "WHY ORGANIC" on 2 lines')));
  assert.ok(f.some((x) => x.startsWith('1000 broken word "ORGANIC"')));
  assert.deepEqual(shortFaults(b, { 1024: { els: [{ t: 'WHY ORGANIC', lines: 2 }] }, 800: { els: [], broken: ['ORGANIC'] } }), []);
  assert.deepEqual(realBreaks(['short-form', 'ORGANI']), ['ORGANI']);
});

test('a block grows into free columns only, inside its card, a pill with its shape', () => {
  // left label [3,6] with a heading below (other rows) and a card far right: grows to the right
  assert.deepEqual(growOptions([3, 6, 4, 5], [{ area: [2, 12, 6, 13], kind: 'text' }, { area: [13, 19, 5, 14], kind: 'shape' }], 'left')[0], [3, 7, 4, 5]);
  // a block next to another block in the same row cannot grow over it
  assert.deepEqual(growOptions([3, 6, 4, 5], [{ area: [6, 9, 4, 5], kind: 'text' }], 'left'), []);
  // inside a card [13,19]: text [14,19] touches the card end, the inner gap is 1 -> no growth past 18 (it is already past)
  assert.deepEqual(growOptions([14, 18, 6, 9], [{ area: [13, 19, 5, 14], kind: 'shape' }], 'left'), []);
  // a pill at the page edge (its own shape has the same place) grows to the right, its shape with it
  assert.deepEqual(growOptions([2, 7, 4, 5], [{ area: [2, 7, 4, 5], kind: 'shape' }], 'center')[0], [2, 8, 4, 5]);
  // a centred text without a pill only grows on both sides
  assert.deepEqual(growOptions([2, 7, 4, 5], [], 'center'), []);
  assert.deepEqual(growOptions([20, 25, 3, 7], [], 'center')[0], [19, 26, 3, 7]);
});

test('the change list goes to layout-edit.mjs by section', () => {
  assert.deepEqual(changeList([{ n: 4, id: 'a', area: [3, 7, 4, 5] }, { n: 1, id: 'b', area: [2, 9, 4, 5] }]),
    { sections: [{ n: 1, blocks: [{ id: 'b', d: [2, 9, 4, 5] }] }, { n: 4, blocks: [{ id: 'a', d: [3, 7, 4, 5] }] }] });
});

test('every page build runs the short-text fit by default, before the build record (old: never)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  const fit = src.indexOf("'squarespace/fit-short-texts.mjs', SITE, page, '--write'");
  assert.ok(fit > 0, 'build-from-layout.mjs runs fit-short-texts.mjs --write');
  assert.ok(fit < src.lastIndexOf('await writeBuiltRecord(client, page, r.x, recordDoc'), 'before the build record');
  // the record reads the page BEFORE the fit (list places; ids do not change): 14 Dec 2026 full test, "s1 b3 not found"
  const read = src.indexOf("const recordDoc = step !== 'first' && !missing.length ? await readDoc() : null;");
  assert.ok(read > 0 && read < fit, 'the page for the record is read before the short-text fit (old: after it, a widened block was "not found")');
});

test('two buttons side by side with a big gap come closer (owner video 14 Dec; old: the gap stayed)', async () => {
  const { buttonPairOptions } = await import('../squarespace/fit-short-texts.mjs');
  const b1 = { id: 'a', kind: 'button', area: [2, 7, 15, 17], left: 100, btn: { l: 100, r: 245, lines: 1 } };
  const b2 = { id: 'b', kind: 'button', area: [7, 11, 15, 17], left: 350, btn: { l: 350, r: 480, lines: 1 } };
  const got = buttonPairOptions([b1, b2], 50);
  assert.equal(got.length, 1); assert.equal(got[0].gap, 105);
  assert.deepEqual(got[0].options[0], { b1: [2, 5, 15, 17], b2: [5, 9, 15, 17] }); // the button needs 3 columns
  // a small gap (one column) is left alone
  assert.deepEqual(buttonPairOptions([b1, { ...b2, btn: { l: 290, r: 420, lines: 1 } }], 50), []);
});

// Brightleaf Home s4, 19 Dec 2026: 4 service cards side by side, each with its own text and its own "Learn more" link;
// the old finder read them as button pairs and set them to Fill (the grid check: 267-323px wide, the design 120px)
test('buttons that each close their OWN card are not a pair; a hero pair under one shared text still is', async () => {
  const { buttonPairOptions } = await import('../squarespace/fit-short-texts.mjs');
  const t1 = { id: 't1', kind: 'text', area: [3, 8, 19, 25] }; const t2 = { id: 't2', kind: 'text', area: [8, 14, 19, 25] };
  const b1 = { id: 'a', kind: 'button', area: [3, 8, 26, 27], left: 100, btn: { l: 100, r: 220, lines: 1 } };
  const b2 = { id: 'b', kind: 'button', area: [8, 14, 26, 27], left: 360, btn: { l: 360, r: 480, lines: 1 } };
  assert.deepEqual(buttonPairOptions([t1, t2, b1, b2], 50), []);
  const head = { id: 'h', kind: 'text', area: [3, 20, 19, 25] };
  assert.equal(buttonPairOptions([head, b1, b2], 50).length, 1);
});

test('a closer button place is never worse than today at any width', async () => {
  const { buttonPlaceOk } = await import('../squarespace/fit-short-texts.mjs');
  const at = (l1, r1, l2, lines = 1) => [{ btn: { l: l1, r: r1, lines: 1 } }, { btn: { l: l2, r: l2 + 100, lines } }];
  assert.equal(buttonPlaceOk(at(0, 150, 170)), true);              // 20px gap
  assert.equal(buttonPlaceOk(at(0, 150, 155)), false);             // 5px: too tight
  assert.equal(buttonPlaceOk(at(0, 150, 140), { lines: 1, gap: -20 }), true); // a tablet width that already overlaps 20px: 10px is not worse
  assert.equal(buttonPlaceOk(at(0, 150, 170, 2)), false);          // a button on 2 lines
});

// alexmorgan report, 14 Dec 2026: "every place with a one-column gap at 1440 makes the buttons touch at 1024" (3 pairs
// left wide). The next rung: the first button set to Fill, so it shrinks with its columns. Old tool: no Fill option.
test('button pair: when no plain place works, the first button may be set to Fill (closest first)', async () => {
  const { buttonPairOptions } = await import('../squarespace/fit-short-texts.mjs');
  const b1 = { id: 'a', kind: 'button', area: [2, 7, 15, 17], left: 100, btn: { l: 100, r: 245, lines: 1 } };
  const b2 = { id: 'b', kind: 'button', area: [9, 13, 15, 17], left: 450, btn: { l: 450, r: 580, lines: 1 } };
  const got = buttonPairOptions([b1, b2], 50)[0];
  assert.ok(got.fillOptions.length > 0);
  assert.deepEqual(got.fillOptions[0], { b1: [2, 5, 15, 17], b2: [5, 9, 15, 17], fill: true }); // 145px = 3 columns, gutter only
  assert.ok(got.fillOptions.every((o) => o.b2[0] < b2.area[0] && o.b1[1] - o.b1[0] <= 5), 'closer, never more than 2 columns over the button');
});

test('a Fill fix travels in the change list and sets the button\'s own Fill on save', async () => {
  const { changeList } = await import('../squarespace/fit-short-texts.mjs');
  const { setButtonFill } = await import('../squarespace/layout-changes.mjs');
  assert.deepEqual(changeList([{ n: 1, id: 'x', area: [2, 5, 1, 2], fill: true }]).sections[0].blocks[0], { id: 'x', d: [2, 5, 1, 2], fill: true });
  const g = { content: { value: { definitionName: 'website.components.button', value: { containerStyles: { padding: 4 } } } } };
  setButtonFill(g, true);
  assert.deepEqual(g.content.value.value.containerStyles, { padding: 4, stretchedToFill: true }, 'merged, other styles kept');
  assert.throws(() => setButtonFill({ content: { value: { definitionName: 'website.components.html', value: {} } } }, true), /for a button block/);
});

// alexmorgan report 14 Dec 2026: "6.6k" broke at 1024 and the tool stopped at "no free grid space next to it".
// The next rung borrows 1-2 columns from the text block next to it. Old tool: no borrow, the fault stayed.
test('borrow: a short text may take 1-2 columns from the text next to it (the neighbour keeps at least 2)', async () => {
  const { borrowOptions } = await import('../squarespace/fit-short-texts.mjs');
  const me = [16, 19, 8, 10];
  const next = { id: 'n', kind: 'text', area: [19, 26, 8, 10] };
  const got = borrowOptions(me, [next], 'left');
  assert.deepEqual(got[0], { area: [16, 20, 8, 10], neighbour: { id: 'n', area: [20, 26, 8, 10] } });
  assert.equal(got.length, 2);
  assert.deepEqual(borrowOptions(me, [{ ...next, area: [19, 21, 8, 10] }], 'left'), [], 'a 2-column neighbour gives nothing');
  assert.deepEqual(borrowOptions(me, [{ ...next, kind: 'image' }], 'left'), [], 'never from a picture');
});

// Fix round 14 Dec 2026 ~18:00 (TOOL-FAULTS-INBOX, 5 faults, item 2): the Fill rung never tried "Fill on the first
// button, both blocks stay" (done by hand on 4 pairs that day). Old: the first Fill option always moved a block.
test('button pair: the first Fill option is Fill on the first button with no block moved', async () => {
  const { buttonPairOptions } = await import('../squarespace/fit-short-texts.mjs');
  const b1 = { id: 'a', kind: 'button', area: [2, 8, 15, 17], left: 100, btn: { l: 100, r: 245, lines: 1 } };
  const b2 = { id: 'b', kind: 'button', area: [8, 12, 15, 17], left: 400, btn: { l: 400, r: 530, lines: 1 } };
  const got = buttonPairOptions([b1, b2], 50)[0];
  assert.deepEqual(got.fillOptions[0], { b1: [2, 8, 15, 17], b2: [8, 12, 15, 17], fill: true });
  // blocks two columns apart: Fill alone cannot close the gap, so no in-place option
  const far = buttonPairOptions([b1, { ...b2, area: [10, 14, 15, 17], left: 500, btn: { l: 500, r: 630, lines: 1 } }], 50)[0];
  assert.ok(far.fillOptions.every((o) => o.b2[0] < 10));
});

// Same round, item 2: a Fill pair's gap is the grid gutter (11px at 1440); the old 12px minimum refused every Fill try.
test('a button pair with the grid gutter between them (11px) is fine; touching or more than 1.25 columns is not', async () => {
  const { buttonPlaceOk } = await import('../squarespace/fit-short-texts.mjs');
  const at = (r1, l2, colW) => [{ btn: { l: 0, r: r1, lines: 1 }, colW }, { btn: { l: l2, r: l2 + 100, lines: 1 } }];
  assert.equal(buttonPlaceOk(at(150, 161)), true, 'the 11px gutter passes (old: refused)');
  assert.equal(buttonPlaceOk(at(150, 152)), false, '2px = touching');
  assert.equal(buttonPlaceOk(at(150, 161, 50)), true);
  assert.equal(buttonPlaceOk(at(150, 240, 50)), false, '90px with 50px columns: still more than one column');
});

// Same round, item 5: Case Studies s2 heading [10,17] borrowed to [10,18] = onto the dark card's right edge (card [2,18];
// rule D6: one column inside the card). Old: the borrow ignored the card.
test('borrow: a text on a card stays one column inside the card', async () => {
  const { borrowOptions } = await import('../squarespace/fit-short-texts.mjs');
  const card = { id: 'c', kind: 'shape', area: [2, 18, 2, 12] };
  const next = { id: 'n', kind: 'text', area: [17, 26, 4, 6] };
  assert.deepEqual(borrowOptions([10, 17, 4, 6], [card, next], 'left'), []);
  // the same text with room inside its card may still borrow up to the card's inner column
  assert.deepEqual(borrowOptions([10, 16, 4, 6], [card, { ...next, area: [16, 26, 4, 6] }], 'left').map((o) => o.area), [[10, 17, 4, 6]]);
});

// Same round, item 3: quick.mjs's try did not draw a button's Fill ("not shown in the try: fill"), so every Fill save
// ended "matches the try: false". Now the try draws it (the button as wide as its block, desktop) and does not list it.
test('the quick try draws a button Fill and no longer lists it as not shown', async () => {
  const fs = await import('node:fs');
  const { trialFillCss, applyLayoutChanges } = await import('../squarespace/layout-changes.mjs');
  assert.match(trialFillCss({ id: 'yui_1_2', fill: true }), /min-width: 768px\) \{ \.fe-block-yui_1_2 :is\(a, button\) \{ width: 100% !important/);
  assert.equal(trialFillCss({ id: 'x', fill: null }), '');
  const doc = { regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 4 }, mobile: { rows: 4 } } },
    gridContents: [{ content: { value: { id: 'yui_1_btn', definitionName: 'website.components.button', value: { containerStyles: {} } } }, layout: { desktop: { start: { x: 1, y: 0 }, end: { x: 4, y: 1 } }, mobile: { start: { x: 1, y: 0 }, end: { x: 4, y: 1 } } } }] } }] }] };
  const r = applyLayoutChanges(doc, { sections: [{ n: 1, blocks: [{ id: 'btn', fill: true }] }] });
  assert.equal(r.touched[0].fill, true, 'the try gets the Fill of the block');
  const src = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('trialFillCss(t)'), 'quick.mjs draws it');
  assert.ok(src.includes("!(k === 'fill' && b.fill === true)"), 'and does not list it as not shown');
});

// 16 Dec 2026 (orla The Book s3): a widening for 1000 left "to:" ALONE on the last line at 1440; the save queue
// refused it and the build's fit pass made the same widening again. Old behaviour: the try checked only labels on 2
// lines and broken words, so that widening was chosen.
test('a widening that leaves ONE word alone on the last line at 1440 is refused (in both try loops)', async () => {
  const { newAloneLines } = await import('../squarespace/fit-short-texts.mjs');
  const today = { els: [{ t: 'What You Will Discover', alone: false }, { t: 'In this book you will learn how to:', alone: false }] };
  const tried = { els: [{ t: 'What You Will Discover', alone: false }, { t: 'In this book you will learn how to:', alone: true }] };
  assert.deepEqual(newAloneLines(today, tried), ['In this book you will learn how to:']);
  assert.deepEqual(newAloneLines(tried, tried), [], 'one that was alone already is not new (not made by the widening)');
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../squarespace/fit-short-texts.mjs', import.meta.url), 'utf8');
  assert.match(src, /w === 1440 && newAloneLines\(b, r\)\.length/, 'the widening try refuses it');
  assert.match(src, /w === 1440 && \(newAloneLines\(b, got\[0\]\)\.length \|\| newAloneLines\(nToday, got\[1\]\)\.length\)/, 'the borrow try too, also for the neighbour');
  assert.match(src, /alone: wl\.length >= 2 && wl\[wl\.length - 1\]\.n === 1/, 'the page measure gives each paragraph its "alone" mark');
});
