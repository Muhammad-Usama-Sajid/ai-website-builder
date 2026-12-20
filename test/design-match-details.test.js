// 1 Dec 2026 evening: a separate reviewer found 17 faults on Harbor Health Home that the finish gate had passed with
// "0 open items": no card / tag shadows, square photo corners, buttons and headings wrapping onto more lines, a quote
// bar code block that drew nothing, a half-size lotus icon, a round icon tile that became an oval, icons not lined up
// with their titles, a card title lower than its siblings, card gaps of 11px where the design has 18-30px, terracotta
// 25% dividers where the design has navy 12%, and the photo strip s4 "(no matching design section)". Every test here
// fails on the gate as it was (design-match.mjs had none of these checks; gaps used 24px / 10%).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  pairSections, gapLimit, gapPairs, detailItems, shadowItems, photoCornerItems, wrapItems, iconItems, alignItems,
  cardGapItems, lineColourItems, codeEmptyItems, outerCards, kindCounts, pairParts,
} from '../squarespace/design-match.mjs';
import { NOT_WAIVABLE, splitItems, acceptedFor, fixHint } from '../squarespace/finish-page.mjs';

const sec = (o = {}) => ({ h: 800, label: 'Sec', words: ['care'], texts: [], media: [], boxes: [], grads: [], code: [], shadows: [], photos: [], icons: [], circles: [], lines: [], cards: [], ...o });
const R = (l, t, w, h, o = {}) => ({ l, t, r: l + w, b: t + h, ...o });
const T = (k, l, t, w, h, o = {}) => ({ k, text: k, ...R(l, t, w, h), n: 1, fs: 16, ta: 'start', btn: false, ...o });
const L = 'S1 "x"';

test('a section with NO text (a photo strip) is paired by order and measured (Wellness s4)', () => {
  const D = [{ words: ['restore', 'look'] }, { words: ['path', 'care'] }, { words: [] }, { words: ['approach', 'regeneration'] }];
  const B = [{ words: ['restore', 'look'] }, { words: ['path', 'care'] }, { words: [] }, { words: ['approach', 'regeneration'] }];
  assert.deepEqual(pairSections(D, B), [0, 1, 2, 3]);
  // an extra built band with words of its own stays unpaired (words decide first)
  assert.deepEqual(pairSections([{ words: ['a1', 'b1'] }, { words: ['c1'] }], [{ words: ['a1', 'b1'] }, { words: ['extra'] }, { words: ['c1'] }]), [0, -1, 1]);
  // more built sections than design between two anchors: the text-less ones pair with the text-less design one
  assert.deepEqual(pairSections([{ words: ['aa'] }, { words: [] }, { words: ['zz'] }], [{ words: ['aa'] }, { words: ['other'] }, { words: [] }, { words: ['zz'] }]), [0, -1, 1, 2]);
  // and its photo corners are measured
  const d = sec({ words: [], photos: [R(80, 112, 254, 260, { rad: 12 }), R(350, 112, 200, 336, { rad: 12 })] });
  const b = sec({ words: [], photos: [R(80, 116, 254, 259, { rad: 0 }), R(350, 116, 200, 336, { rad: 0 })] });
  const items = detailItems([d], [b], pairSections([d], [b]), 1440);
  assert.ok(items.some((x) => /^PHOTO CORNERS 1440px s1 .*2 photo\(s\) have 0px corners, the design 12px/.test(x)), items.join('\n'));
});

test('SPACE GAP follows the owner\'s 8px rule (10% only for gaps over 120px); before: 24px / 10%', () => {
  // owner 2 Dec 2026 (native tolerance): every gap may be 8px off, a gap over 120px 10% (before: 4px under 32px)
  assert.equal(gapLimit(30), 8); assert.equal(gapLimit(16), 8); assert.equal(gapLimit(32), 8); assert.equal(gapLimit(120), 8); assert.equal(gapLimit(200), 20); assert.equal(gapLimit(60), 8);
  const d = sec({ texts: [T('find your path', 100, 100, 600, 60), T('each treatment page', 100, 190, 600, 60)] });
  const b = sec({ texts: [T('find your path', 100, 100, 600, 60), T('each treatment page', 100, 210, 600, 60)] });
  assert.equal(gapPairs(d, b).length, 1, 'a gap 30 -> 50px (20px off) was passed by the 24px rule');
  const ok = sec({ texts: [T('find your path', 100, 100, 600, 60), T('each treatment page', 100, 194, 600, 60)] });
  assert.equal(gapPairs(d, ok).length, 0, '4px off a 30px gap is inside the rule (4px since the gate batch, 2 Dec 2026)');
});

test('card gaps side by side and stacked are measured (Wellness s7 1440: 11px, design 30px; s2 390: 46px, design 18px)', () => {
  const d = sec({ cards: [R(80, 300, 600, 267, { kind: 'box' }), R(80, 597, 600, 232, { kind: 'box' })] });
  const b = sec({ cards: [R(80, 300, 600, 297, { kind: 'shape' }), R(80, 608, 600, 220, { kind: 'shape' })] });
  const items = cardGapItems(d, b, L, 1440);
  assert.equal(items.length, 1, items.join('\n'));
  assert.match(items[0], /^SPACE GAP 1440px S1 "x": card gap \(stacked, .*\) design 30px, built 11px \(-19px; allowed 8px\)/);
  // three cards in a row: the middle -> right gap 46 vs 18
  const row = (g1, g2) => [R(22, 0, 346, 300), R(368 + g1, 0, 346, 300), R(714 + g1 + g2, 0, 346, 300)];
  const it2 = cardGapItems(sec({ cards: row(18, 18) }), sec({ cards: row(9, 46) }), L, 390);
  // owner 2 Dec 2026: 8px is the native tolerance, so 9px where the design has 18px (9px off) counts, 11px would not
  assert.equal(it2.length, 2, it2.join('\n')); assert.match(it2[0], /side by side.*design 18px, built 9px/); assert.match(it2[1], /side by side.*design 18px, built 46px/);
  assert.equal(cardGapItems(sec({ cards: row(18, 18) }), sec({ cards: row(11, 18) }), L, 390).length, 0, '11 vs 18 is accepted natively');
  // a photo inside a card is the card (outermost only)
  assert.equal(outerCards([R(0, 0, 400, 500), R(0, 0, 400, 500, { kind: 'photo' }), R(10, 10, 100, 100)]).length, 1);
  // a heading between two cards: no card gap
  assert.deepEqual(cardGapItems(sec({ cards: [R(0, 0, 400, 200), R(0, 300, 400, 200)], texts: [T('heading between', 0, 220, 300, 40)] }), sec({ cards: [R(0, 0, 400, 200), R(0, 260, 400, 200)] }), L, 1440), []);
});

test('SHADOW MISSING: the design\'s card / tag shadow with no shadow on the built page (Wellness s2, s5)', () => {
  const css = 'rgba(14, 42, 59, 0.45) 0px 30px 60px -30px';
  const d = sec({ shadows: [R(80, 286, 408, 540, { css }), R(516, 286, 408, 540, { css }), R(952, 286, 408, 540, { css })] });
  const items = shadowItems(d, sec(), L, 1440);
  assert.equal(items.length, 1); assert.match(items[0], /^SHADOW MISSING 1440px S1 "x": 3 card\(s\).*rgba\(14, 42, 59, 0\.45\) 0px 30px 60px -30px/);
  assert.deepEqual(shadowItems(d, sec({ shadows: d.shadows.map((x) => ({ ...x, t: x.t - 16 })) }), L, 1440), [], 'built shadows at the same place');
});

test('PHOTO CORNERS: 0px where the design has 12px is an item; 12 vs 14 is not', () => {
  const d = sec({ photos: [R(80, 112, 254, 260, { rad: 12 })] });
  assert.equal(photoCornerItems(d, sec({ photos: [R(80, 116, 254, 259, { rad: 0 })] }), L, 390).length, 1);
  assert.deepEqual(photoCornerItems(d, sec({ photos: [R(80, 116, 254, 259, { rad: 14 })] }), L, 390), []);
});

test('WRAP: a button / heading on more lines than in the design (Wellness s8 button, s2 heading at 390)', () => {
  const d = sec({ texts: [T('book a telehealth consultation', 1000, 100, 317, 54, { n: 1, btn: true }), T('find your path to care', 22, 40, 346, 56, { n: 1, fs: 40 }), T('long paragraph text here', 22, 300, 346, 200, { n: 8 })] });
  const b = sec({ texts: [T('book a telehealth consultation', 1000, 100, 299, 72, { n: 2, btn: true }), T('find your path to care', 28, 40, 271, 112, { n: 2, fs: 40 }), T('long paragraph text here', 22, 300, 330, 225, { n: 9 })] });
  const items = wrapItems(d, b, L, 390);
  assert.equal(items.length, 2, items.join('\n'));
  assert.match(items[0], /^WRAP 390px S1 "x": button \/ link "book a telehealth consultation" is on 2 lines, the design 1/);
  assert.match(items[1], /^WRAP 390px .*text "find your path to care" is on 2 lines, the design 1/);
  // a long text one line longer is not an item; two lines and 25% longer is
  assert.equal(wrapItems(sec({ texts: [T('long one', 0, 0, 300, 160, { n: 8 })] }), sec({ texts: [T('long one', 0, 0, 300, 200, { n: 10 })] }), L, 390).length, 1);
});

test('ICON SIZE and ICON SHAPE: the lotus 34x34 against 60x40; a round tile 37x64 against 64x64', () => {
  const lotus = iconItems(sec({ icons: [R(690, 112, 60, 40, { w: 60, h: 40 })] }), sec({ icons: [R(703, 118, 34, 34, { w: 34, h: 34 })] }), L, 1440);
  assert.equal(lotus.length, 1); assert.match(lotus[0], /^ICON SIZE 1440px S1 "x": an icon is 34x34, the design 60x40/);
  const oval = iconItems(sec({ circles: [R(48, 40, 64, 64, { w: 64, h: 64 })] }), sec({ circles: [R(60, 40, 37, 64, { w: 37, h: 64 })] }), L, 390);
  assert.equal(oval.length, 1); assert.match(oval[0], /^ICON SHAPE 390px .*round circle \(64x64 in the design\) is an oval 37x64/);
  assert.deepEqual(iconItems(sec({ icons: [R(0, 0, 32, 32, { w: 32, h: 32 })] }), sec({ icons: [R(0, 0, 30, 30, { w: 30, h: 30 })] }), L, 1440), [], '30 vs 32 is inside 20%');
  // a pill tag (round ends, 177x42) is no circle: its width follows its words (Lumo's Home s3)
  assert.deepEqual(iconItems(sec({ circles: [R(0, 0, 177, 42, { w: 177, h: 42 })] }), sec({ circles: [R(0, 0, 125, 38, { w: 125, h: 38 })] }), L, 1440), []);
  // the same text on three cards wrapping the same way is ONE item
  const tag = (l) => T('dessert inspired', l, 10, 100, 16, { n: 1 });
  const tagB = (l) => T('dessert inspired', l, 10, 71, 32, { n: 2 });
  assert.equal(detailItems([sec({ texts: [tag(0), tag(130), tag(260)] })], [sec({ texts: [tagB(0), tagB(130), tagB(260)] })], [0], 390).filter((x) => /^WRAP/.test(x)).length, 1);
});

test('ALIGN: icon against its title, titles level across cards, label level with its chips (8px = the owner\'s gap tolerance; was 6px)', () => {
  // s6 cards: circle and title share a left edge in the design; the built circle sits 21px right
  const d = sec({ circles: [R(111, 40, 56, 56, { w: 56, h: 56 })], texts: [T('board certified', 111, 120, 200, 30, { fs: 22 }), T('aesthetic medicine', 437, 120, 200, 30, { fs: 22 }), T('oncology and palliative care', 763, 120, 200, 30, { fs: 22 })] });
  const b = sec({ circles: [R(134, 40, 56, 56, { w: 56, h: 56 })], texts: [T('board certified', 113, 120, 200, 30, { fs: 22 }), T('aesthetic medicine', 439, 120, 200, 30, { fs: 22 }), T('oncology and palliative care', 765, 130, 200, 30, { fs: 22 })] });
  const items = alignItems(d, b, L, 1440);
  assert.ok(items.some((x) => /^ALIGN 1440px S1 "x": the same left edge in the design, not on the built page: .*circle 56x56/.test(x)), items.join('\n'));
  assert.ok(items.some((x) => /level \(tops\).*"oncology and palliative care" \+10px/.test(x)), items.join('\n'));
  // PHASE 2 (3 Dec 2026): 8px off is inside the owner's gap tolerance (the old 6px limit made it an item)
  const b8 = structuredClone(b); b8.texts[2].t = 128; b8.texts[2].b = 158;
  assert.ok(!alignItems(d, b8, L, 1440).some((x) => /level \(tops\)/.test(x)), 'an 8px difference is accepted');
  // a label and its chips: middles level in the design, 18px apart built
  const dl = sec({ texts: [T('also certified', 80, 580, 120, 16, { fs: 12 }), T('functional medicine', 240, 574, 160, 28, { fs: 14 })] });
  const bl = sec({ texts: [T('also certified', 80, 585, 120, 16, { fs: 12 }), T('functional medicine', 240, 597, 160, 28, { fs: 14 })] });
  assert.ok(alignItems(dl, bl, L, 1440).some((x) => /level \(middles\)/.test(x)));
  assert.deepEqual(alignItems(d, structuredClone(d), L, 1440), [], 'the same layout is no item');
});

test('LINE COLOUR: terracotta at 25% where the design has navy at 12% (Wellness s3)', () => {
  const d = sec({ lines: [R(699, 230, 581, 1, { c: { r: 14, g: 42, b: 59, a: 0.12 } }), R(699, 346, 581, 1, { c: { r: 14, g: 42, b: 59, a: 0.12 } })] });
  const b = sec({ lines: [R(710, 244, 501, 1, { c: { r: 191, g: 96, b: 46, a: 0.25 } }), R(710, 360, 501, 1, { c: { r: 191, g: 96, b: 46, a: 0.25 } })] });
  const items = lineColourItems(d, b, L, 1440);
  assert.equal(items.length, 1); assert.match(items[0], /^LINE COLOUR 1440px S1 "x": 2 line\(s\) \/ divider\(s\) are rgba\(191,96,46,\.25\), the design's rgba\(14,42,59,\.12\)/);
  assert.deepEqual(lineColourItems(d, sec({ lines: [R(710, 244, 501, 1, { c: { r: 14, g: 42, b: 59, a: 0.15 } })] }), L, 1440), [], 'navy 15% is close enough');
});

test('CODE EMPTY: a code block that draws nothing (the s5 quote bar, block 915366)', () => {
  const b = sec({ code: [{ id: '915366', area: 6149, code: true, empty: true }, { id: '1', area: 900, code: true, empty: false }, { id: '2', area: 900, code: false }] });
  const items = codeEmptyItems(b, L, 1440);
  assert.equal(items.length, 1); assert.match(items[0], /^CODE EMPTY 1440px S1 "x" \[915366\]: a code block that draws NOTHING/);
});

test('the new items cannot be waived, each has a fix hint, and the gate counts them by kind', () => {
  const items = ['SHADOW MISSING 1440px s2', 'PHOTO CORNERS 390px s4', 'WRAP 390px s8', 'CODE EMPTY 1440px s5', 'ICON SIZE 1440px s9', 'ICON SHAPE 390px s8', 'ALIGN 1440px s6', 'LINE COLOUR 1440px s3', 'SPACE GAP 1440px s7 "x": card gap (stacked)'];
  const { open } = splitItems(items, acceptedFor([{ pattern: '.*', reason: 'everything' }], 'home'));
  assert.deepEqual(open, items);
  for (const t of items) { assert.match(t, NOT_WAIVABLE); assert.ok(fixHint(t), `a fix hint for ${t}`); }
  assert.match(fixHint('SPACE GAP 1440px s7 "x": card gap (stacked)'), /card/i);
  assert.match(fixHint('PHOTO CORNERS 390px s4'), /borderRadii/);
  assert.equal(kindCounts(['ALIGN a', 'ALIGN b', 'SPACE GAP 1 x: card gap', 'SPACE GAP 2 "a" -> "b"']), 'ALIGN 2, SPACE GAP (cards) 1, SPACE GAP 1');
});

test('parts of a section shifted down are paired in reading order; texts level by chance far apart are no item', () => {
  // Wellness s1 at 390: the built trust bar is 70px lower; nearest pairing paired icon 2 with built icon 1
  const ic = (t) => R(22, t, 22, 22, { w: 22, h: 22 });
  const d = [ic(701), ic(740), ic(791)]; const b = [ic(770), ic(805), ic(858)];
  assert.deepEqual(pairParts(d, b, { dx: 40, dy: 80 }).map(([x, y]) => [x.t, y.t]), [[701, 770], [740, 805], [791, 858]]);
  const dd = sec({ icons: d, texts: [T('dual board', 58, 702, 270, 19, { fs: 15 }), T('warwick ri', 58, 740, 200, 19, { fs: 15 }), T('telehealth in ma', 58, 779, 270, 44, { fs: 15 })] });
  const bb = sec({ icons: b, texts: [T('dual board', 57, 771, 270, 19, { fs: 15 }), T('warwick ri', 57, 806, 200, 19, { fs: 15 }), T('telehealth in ma', 57, 846, 270, 44, { fs: 15 })] });
  assert.deepEqual(alignItems(dd, bb, L, 390), []);
  // s3 at 1440: a button in the left column and a list title 372px away had the same top by chance
  const far = alignItems(sec({ texts: [T('all regenerative medicine', 111, 491, 216, 20, { fs: 17 }), T('integrative psychiatry', 699, 491, 275, 37, { fs: 17 })] }),
    sec({ texts: [T('all regenerative medicine', 128, 485, 216, 20, { fs: 17 }), T('integrative psychiatry', 710, 504, 275, 37, { fs: 17 })] }), L, 1440);
  assert.deepEqual(far, []);
});
