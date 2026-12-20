// THE GATE BATCH (2 Dec 2026, owner: "can't we speed up without skipping anything"): each Wellness page needed 3-6
// review rounds because the reviewers kept finding kinds of faults the finish gate did not measure. Every idea of the
// "GATE CHECK IDEAS" list (knowledge/STATUS.md: the regen / Locations / Home reviews, then Root & Rise and About) is now
// a design-match.mjs check at 1440 and 390, NOT waivable, with a fix hint. The examples are the reviewers' own numbers.
// Every test fails on the code before the batch (the checks and their exports did not exist; gapLimit allowed 25% on
// small gaps; a drop-shadow blur counted once; an accepted.json pattern hid an item at every width).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  gapLimit, gapPairs, spaceItems, detailItems, kindCounts, shadowShapeItems, partGapItems,
  hairlinePlaceItems, cardHeightItems, heroTopItems, extraFillItems, cssDroppedItems, sideGapItems, underlineSpanItems,
  spillItems, rowCentringItems, decorationItems, textSizeItems, photoColourItems, lineLengthItems, loadedPhotoItems,
  cardFillItems, connectorItems, shadowBoxItems, focalContentItems, anchorItems, deadControlItems, controlLineItems,
  openStateItems, photoStretch, sameAsBackground, BATCH, NATIVE_TOLERANCE,
} from '../squarespace/design-match.mjs';
import { NOT_WAIVABLE, splitItems, acceptedFor, fixHint, itemWidth } from '../squarespace/finish-page.mjs';
import { judge } from '../squarespace/photo-sharpness.mjs';

const sec = (o = {}) => ({ h: 800, label: 'Sec', words: ['care'], texts: [], media: [], boxes: [], grads: [], code: [], shadows: [], photos: [], icons: [], circles: [], lines: [], cards: [], focal: [], links: [], corners: [], fills: [], vbars: [], spill: [], marks: [], anchors: [], ctl: 0, ...o });
const R = (l, t, w, h, o = {}) => ({ l, t, r: l + w, b: t + h, ...o });
const T = (k, l, t, w, h, o = {}) => ({ k, text: k, ...R(l, t, w, h), n: 1, fs: 16, ta: 'start', btn: false, ul: false, tsh: null, lw: null, ...o });
const L = 'S2 "x"';
const navy = (a) => ({ r: 14, g: 42, b: 59, a });

test('HAIRLINE PLACE: an edge line 13px inside (regen s3) or 9px ABOVE the top is an item; ON the edge, 5px or 8px off passes (owner gap tolerance 8px; was 4px)', () => {
  const d = sec({ lines: [R(0, 0, 1440, 1, { c: navy(0.12), edge: 'top' })] });
  const at = (t) => hairlinePlaceItems(d, sec({ lines: [R(0, t, 1440, 1, { c: navy(0.12) })] }), L, 1440);
  assert.match(at(13)[0], /^HAIRLINE PLACE 1440px S2 "x": the line along the section top is 13px inside the edge, the design's 0px/);
  assert.match(at(9)[0], /9px inside/);
  assert.match(at(-9)[0], /9px OUTSIDE \(in the next section\)/);
  assert.deepEqual(at(0), []); assert.deepEqual(at(3), []);
  // PHASE 2 (3 Dec 2026): 5px and 8px are inside the owner's 8px gap tolerance (the old 4px limit made them items)
  assert.deepEqual(at(5), []); assert.deepEqual(at(8), []); assert.deepEqual(at(-5), []);
});

test('SMALL GAPS: the owner\'s native tolerance (2 Dec 2026) is 8px for every gap (was 4px under 32px)', () => {
  assert.equal(gapLimit(22), 8); assert.equal(gapLimit(30), 8); assert.equal(gapLimit(40), 8);
  const d = sec({ texts: [T('rule text a', 20, 100, 300, 20), T('icon heading b', 20, 142, 300, 30)] });
  assert.equal(gapPairs(d, sec({ texts: [T('rule text a', 20, 100, 300, 20), T('icon heading b', 20, 133, 300, 30)] })).length, 1, '13 vs 22 (9px off)');
  assert.equal(gapPairs(d, sec({ texts: [T('rule text a', 20, 100, 300, 20), T('icon heading b', 20, 137, 300, 30)] })).length, 0, '17 vs 22 is accepted now');
});

test('rule / divider gaps and SIDE BY SIDE gaps (rule -> eyebrow 23 vs 29; Book button -> Get Directions 17 vs 22)', () => {
  const d = sec({ lines: [R(80, 200, 64, 2, { c: navy(1) })], texts: [T('eyebrow', 80, 231, 200, 14)] });
  // 2 Dec 2026 (owner's native tolerance 8px): 23 vs 29 and 17 vs 22 are accepted now; 18 vs 29 and 12 vs 22 are items
  const b = sec({ lines: [R(80, 200, 64, 2, { c: navy(1) })], texts: [T('eyebrow', 80, 220, 200, 14)] });
  const g = partGapItems(d, b, L, 1440); assert.equal(g.length, 1); assert.match(g[0], /^SPACE GAP 1440px S2 "x": line 64px -> "eyebrow" design 29px, built 18px/);
  assert.deepEqual(partGapItems(d, sec({ lines: [R(80, 200, 64, 2, { c: navy(1) })], texts: [T('eyebrow', 80, 225, 200, 14)] }), L, 1440), []);
  const sd = sec({ texts: [T('book warwick', 100, 400, 160, 20, { btn: true }), T('get directions', 282, 400, 120, 20)] });
  const sb = sec({ texts: [T('book warwick', 100, 400, 160, 20, { btn: true }), T('get directions', 272, 400, 120, 20)] });
  const s = sideGapItems(sd, sb, L, 1440); assert.equal(s.length, 1); assert.match(s[0], /side by side "book warwick" -> "get directions" design 22px, built 12px/);
  assert.match(fixHint(s[0]), /side by side/);
});

test('CARD HEIGHTS: repeated cards 410/399/399/403 where the design has 400 each (regen s2 390)', () => {
  const d = sec({ cards: [0, 1, 2, 3].map((i) => R(22, 100 + i * 418, 346, 400, { kind: 'box' })) });
  const hs = [410, 399, 399, 403]; let y = 100;
  const b = sec({ cards: hs.map((h) => { const c = R(22, y, 346, h, { kind: 'shape' }); y += h + 18; return c; }) });
  const it = cardHeightItems(d, b, L, 390); assert.equal(it.length, 1); assert.match(it[0], /^CARD HEIGHTS 390px S2 "x": 4 repeated cards are 410\/399\/399\/403px tall, the design 400\/400\/400\/400px/);
  assert.deepEqual(cardHeightItems(d, structuredClone(d), L, 390), []);
});

test('HERO TOP under an overlaid header: the kicker 12px high is an item; a 6 -> 11px drift with every gap in the rule is not (Locations)', () => {
  const d = sec({ texts: [T('rhode island', 80, 129, 300, 30), T('locations and telehealth', 80, 165, 800, 190)] });
  const off = heroTopItems(d, sec({ texts: [T('rhode island', 80, 210, 300, 30), T('locations and telehealth', 80, 246, 800, 190)] }), 1440, { add: 93 });
  assert.equal(off.length, 1); assert.match(off[0], /^HERO TOP 1440px s1 "Sec": .*"rhode island" starts 210px from the page top \(design 222px\)/);
  const loc = heroTopItems(d, sec({ texts: [T('rhode island', 80, 226, 300, 30), T('locations and telehealth', 80, 263, 800, 190)] }), 1440, { add: 93 });
  assert.deepEqual(loc, []);
  // spaceItems runs it for s1 when the built header lies over it
  assert.ok(spaceItems([d], [sec({ texts: [T('rhode island', 80, 210, 300, 30), T('locations and telehealth', 80, 246, 800, 190)] })], [0], 1440, { headerAdd: 93, builtOverlay: true }).some((x) => /^HERO TOP/.test(x)));
});

test('SPACE BOTTOM of the last TEXT when a band reaches the section edge (Locations s1: 44 vs 34px)', () => {
  const d = sec({ h: 744, boxes: [R(0, 640, 1440, 104)], texts: [T('trust warwick', 80, 690, 200, 20)] });
  const b = sec({ h: 744, boxes: [R(0, 630, 1440, 114)], texts: [T('trust warwick', 80, 680, 200, 20)] });
  const it = spaceItems([d], [b], [0], 1440).filter((x) => /^SPACE BOTTOM/.test(x));
  assert.equal(it.length, 1); assert.match(it[0], /space under the last TEXT design 34px, built 44px/);
});

test('EXTRA FILL: the rgba(14,42,59,.22) band under the trust strip; a filler of the gradient\'s own colour and s1 under the header are not items', () => {
  const d = sec({ h: 768, lines: [R(0, 640, 1440, 1, { c: navy(0.2) })] });
  const b = sec({ h: 768, fills: [R(0, 640, 1440, 128, { kind: 'shape', c: navy(0.22) })] });
  const it = extraFillItems(d, b, L, 1440); assert.equal(it.length, 1); assert.match(it[0], /^EXTRA FILL 1440px S2 "x": 1 filled part\(s\) where the design has no fill: shape rgba\(14,42,59,\.22\) 1440x128 at y640/);
  const grad = { cov: 1, op: 1, l: 0, r: 390, t: 0, b: 847, css: 'linear-gradient(rgba(14, 42, 59, 0.6) 0%, rgba(14, 42, 59, 0.84) 45%, rgba(14, 42, 59, 0.96) 100%)' };
  const filler = R(0, 819, 390, 28, { kind: 'box', c: navy(0.96) });
  assert.ok(sameAsBackground(sec({ h: 847, grads: [grad] }), filler));
  assert.deepEqual(extraFillItems(sec({ h: 768, grads: [grad] }), sec({ h: 847, grads: [grad], fills: [filler] }), L, 390), []);
  // regen s1: the hero button 95px lower than the design's because the built header lies over s1
  const dd = sec({ h: 680, fills: [R(80, 523, 256, 54, { kind: 'box', c: { r: 191, g: 96, b: 46, a: 1 } })] });
  const bb = sec({ h: 774, fills: [R(80, 618, 256, 54, { kind: 'box', c: { r: 191, g: 96, b: 46, a: 1 } })] });
  assert.ok(detailItems([dd], [bb], [0], 1440).some((x) => /^EXTRA FILL/.test(x)), 'without the header shift it was a false item');
  assert.ok(!detailItems([dd], [bb], [0], 1440, { headerAdd: 95 }).some((x) => /^EXTRA FILL/.test(x)));
});

test('CSS DROPPED: a code-block rule with :has() inside :has() (the Home card-photo zoom did nothing)', () => {
  const it = cssDroppedItems(sec({ code: [{ id: 'b7', code: true, dropped: ['.card:has(.ph:has(img)):hover img'] }] }), L, 1440);
  assert.match(it[0], /^CSS DROPPED 1440px S2 "x" \[b7\]: the browser drops 1 rule\(s\) of this code block, so they do nothing: "\.card:has/);
});

test('UNDERLINE SPAN: a line under the words AND the arrow (design) vs a text underline under the words only', () => {
  const d = sec({ links: [{ k: 'read our google reviews', text: 'Read our Google reviews', ul: true, us: { kind: 'border', l: 600, r: 817, y: 523, tl: 600, cr: 817, tb: 520 } }] });
  const b = sec({ links: [{ k: 'read our google reviews', text: 'Read our Google reviews', ul: true, us: { kind: 'text', l: 600, r: 795, y: null, tl: 600, cr: 817, tb: 520 } }] });
  const it = underlineSpanItems(d, b, L, 1440); assert.equal(it.length, 1);
  assert.match(it[0], /runs 195px under the words only \(a text underline\), the design 217px under the words and the arrow/);
  assert.deepEqual(underlineSpanItems(d, structuredClone(d), L, 1440), []);
});

test('SHADOW SHAPE: a drop-shadow blur counts twice (Home s5: drop-shadow(0 24px 34px) vs 0 24px 50px -20px passed before)', () => {
  const d = sec({ shadows: [R(900, 600, 312, 103, { css: 'rgba(14, 42, 59, 0.55) 0px 24px 50px -20px' })] });
  const b = sec({ shadows: [R(900, 600, 312, 103, { css: 'drop-shadow(rgba(14, 42, 59, 0.4) 0px 24px 34px)' })] });
  const it = shadowShapeItems(d, b, L, 1440); assert.equal(it.length, 1); assert.match(it[0], /shows 44px ABOVE .*shows 68px at the SIDES \(design 30px\)/);
});

test('SPILL: a shape 4px into the next section, a phone shadow past the section end; a box-shadow ending in the section passes', () => {
  assert.match(spillItems(sec(), sec({ spill: [R(0, 840, 1440, 92, { kind: 'shape', edge: 'bottom', out: 4 })] }), L, 1440)[0], /^SPILL 1440px S2 "x": 1 part\(s\) \/ shadow\(s\) paint past the section edge .*shape 1440x92 at y840 4px past the bottom/);
  const ok = sec({ h: 1800, shadows: [R(28, 1340, 334, 420, { css: 'rgba(14, 42, 59, 0.45) 0px 30px 60px -30px' })] });
  assert.deepEqual(spillItems(sec(), ok, L, 390), []);
  const drop = sec({ h: 1800, shadows: [R(28, 1360, 334, 420, { css: 'drop-shadow(rgba(14, 42, 59, 0.35) 0px 18px 30px)' })] });
  assert.match(spillItems(sec(), drop, L, 390)[0], /shadow 334x420 at y1360 \d+px past the bottom/);
});

test('ROW CENTRING: a list title 11px above its far arrow circle (design 1px) is an item; 9px (8 off) passes (owner gap tolerance 8px; was 6px)', () => {
  const d = sec({ circles: [R(1308, 100, 46, 46, { w: 46, h: 46 })], texts: [T('biologic therapies', 607, 109, 400, 26)] });
  const b = sec({ circles: [R(1308, 100, 46, 46, { w: 46, h: 46 })], texts: [T('biologic therapies', 607, 99, 400, 26)] });
  const it = rowCentringItems(d, b, L, 1440); assert.equal(it.length, 1); assert.match(it[0], /^ROW CENTRING 1440px S2 "x": 1 text\(s\) .*"biologic therapies" 11px above the circle's middle \(design 1px above\)/);
  assert.deepEqual(rowCentringItems(d, sec({ circles: [R(1308, 100, 46, 46, { w: 46, h: 46 })], texts: [T('biologic therapies', 607, 101, 400, 26)] }), L, 1440), [], '9px above (8px off the design) is accepted now');
  assert.deepEqual(rowCentringItems(d, structuredClone(d), L, 1440), []);
});

test('DECORATION LENGTH: a quote bar 6px below the first line (design 4px above) and 16px past the last (design 6) is an item; 8px off passes (was 4px)', () => {
  const d = sec({ vbars: [R(22, 1000, 3, 127)], texts: [T('the body keeps the score', 52, 1004, 300, 117)] });
  const b = sec({ vbars: [R(22, 1010, 3, 127)], texts: [T('the body keeps the score', 52, 1004, 300, 117)] });
  const it = decorationItems(d, b, L, 390); assert.equal(it.length, 1);
  assert.match(it[0], /starts 6px below the text's first line \(design 4px above\), ends 16px past the text's last line \(design 6px past\)/);
  // PHASE 2 (3 Dec 2026): the Home s5 bar 4px below (8px off) and 8px past the last line is inside the owner's 8px tolerance now
  assert.deepEqual(decorationItems(d, sec({ vbars: [R(22, 1008, 3, 121)], texts: [T('the body keeps the score', 52, 1004, 300, 117)] }), L, 390), []);
});

test('TEXT SIZE: the owner\'s native tolerance (2 Dec 2026): up to 2px off is accepted; 21.5 vs 24, 11 vs 14px are items', () => {
  const d = sec({ texts: [T('telehealth in massachusetts', 48, 100, 300, 60, { fs: 24 }), T('licensed clinician', 48, 200, 200, 18, { fs: 14 })] });
  const b = sec({ texts: [T('telehealth in massachusetts', 48, 100, 300, 60, { fs: 21.5 }), T('licensed clinician', 48, 200, 200, 18, { fs: 11 })] });
  assert.match(textSizeItems(d, b, L, 390)[0], /^TEXT SIZE 390px S2 "x": 2 text\(s\) .*"telehealth in massachusetts" 21\.5px \(design 24px\)/);
  assert.deepEqual(textSizeItems(d, sec({ texts: [T('telehealth in massachusetts', 48, 100, 300, 60, { fs: 22.6 }), T('licensed clinician', 48, 200, 200, 18, { fs: 13 })] }), L, 390), [], '22.6 vs 24 and 13 vs 14 are accepted now');
  assert.equal(NATIVE_TOLERANCE.text, 2);
  void BATCH;
});

test('PHOTO COLOUR: a "sharp copy" much brighter and more orange than the design photo (Brain & Body)', () => {
  const d = sec({ photos: [R(80, 200, 302, 220, { pc: { r: 120, g: 110, b: 100, l: 112, s: 0.2 } })] });
  const b = sec({ photos: [R(80, 200, 302, 220, { pc: { r: 190, g: 140, b: 90, l: 148, s: 0.45 } })] });
  assert.match(photoColourItems(d, b, L, 1440)[0], /^PHOTO COLOUR 1440px S2 "x": 1 photo\(s\) .*brighter \(148 vs 112\), more saturated/);
});

test('LINE LENGTH: row lines ending at x1349 where the design\'s run to x1360 (past the arrow circles); a line 11px right at the start (About s5)', () => {
  const d = sec({ lines: [R(607, 100, 753, 1, { c: navy(0.12) })] });
  assert.match(lineLengthItems(d, sec({ lines: [R(607, 100, 742, 1, { c: navy(0.12) })] }), L, 1440)[0], /^LINE LENGTH 1440px .*runs x607-1349, the design x607-1360/);
  assert.match(lineLengthItems(d, sec({ lines: [R(618, 100, 742, 1, { c: navy(0.12) })] }), L, 1440)[0], /x618-1360, the design x607-1360/);
});

test('LOADED PHOTO FILE: a 473px ?format=500w file drawn 906px wide (Root & Rise s5), also in photo-sharpness.mjs', () => {
  const y = R(80, 100, 906, 605, { nw: 473, nh: 315, bw: 906, bh: 605, fit: 'cover', dpr: 1, src: 'https://images.squarespace-cdn.com/x/a.jpg?format=500w' });
  assert.ok(photoStretch(y) > 1.9);
  const it = loadedPhotoItems(sec({ photos: [R(80, 100, 906, 605, { nw: 1400, nh: 935, bw: 906, bh: 605, fit: 'cover', dpr: 1 })] }), sec({ photos: [y] }), L, 1440);
  assert.match(it[0], /^LOADED PHOTO FILE 1440px S2 "x": 1 photo\(s\) .*a 473px file \(\?format=500w\) drawn 906x605 at y100: stretched x1\.92/);
  const row = judge({ page: 'p', width: 1440, dpr: 1, n: 5, blockId: 'b', fit: 'cover', boxW: 906, boxH: 605, dims: '1400x935', loadedW: 473, loadedH: 315, served: '500w' });
  assert.equal(row.verdict, 'BLURRY', 'the original said ok; the loaded file is soft'); assert.match(row.why, /LOADED file 500px \(500w\)/, 'the file of ?format=500w is 500px (the reviewer\'s 473 was Chrome\'s density-divided naturalWidth)');
  // with a srcset, naturalWidth is divided by the chosen density (Regen 390: 390 for a 500w file): the variant counts
  assert.equal(judge({ page: 'p', width: 390, dpr: 3, fit: 'cover', boxW: 342, boxH: 399, dims: '1546x888', loadedW: 390, loadedH: 224, srcset: true, served: '1500w' }).loaded, '1500x862');
  assert.equal(judge({ page: 'p', width: 1440, dpr: 1, fit: 'cover', boxW: 906, boxH: 605, dims: '1400x935', loadedW: 1000, loadedH: 668 }).verdict, 'ok');
});

test('CARD FILL COLOUR (#1D2E38 vs #0E2A3B), CONNECTOR SHAPE (14px arrow icon vs a 20px line + 7px head), SHADOW HELPER REACH (17px below the photo)', () => {
  const d = sec({ cards: [R(80, 100, 600, 200, { kind: 'box' }), R(80, 340, 600, 200, { kind: 'box' })], fills: [R(80, 100, 600, 200, { kind: 'box', c: { r: 14, g: 42, b: 59, a: 1 } })], marks: [R(377, 304, 2, 20), R(374, 324, 7, 7)] });
  const b = sec({ cards: [R(80, 100, 600, 200, { kind: 'shape' }), R(80, 340, 600, 200, { kind: 'shape' })], fills: [R(80, 100, 600, 200, { kind: 'shape', c: { r: 29, g: 46, b: 56, a: 1 } })], marks: [R(373, 313, 14, 14)] });
  assert.match(cardFillItems(d, b, L, 1440)[0], /^CARD FILL COLOUR 1440px S2 "x": 1 card\(s\) .*rgba\(29,46,56,1\) \(design rgba\(14,42,59,1\)\)/);
  assert.match(connectorItems(d, b, L, 1440)[0], /^CONNECTOR SHAPE 1440px S2 "x": 1 connector\(s\) .*built 14x14, design 7x27/);
  assert.deepEqual(connectorItems(d, structuredClone(d), L, 1440), [], 'the same line + head: no item');
  // PHASE 2 (3 Dec 2026): a connector 6px shorter is inside the owner's 8px line tolerance (old: 4px, an item)
  assert.deepEqual(connectorItems(d, { ...structuredClone(d), marks: [R(377, 304, 2, 14), R(374, 318, 7, 7)] }, L, 1440), []);
  const bb = sec({ photos: [R(80, 100, 906, 605)], shadows: [R(80, 622, 906, 100, { css: 'rgba(0,0,0,.3) 0px 30px 60px -30px' })] });
  assert.match(shadowBoxItems(sec(), bb, L, 1440)[0], /^SHADOW HELPER REACH 1440px S2 "x": the shadow box 906x100 at y622 ends 17px past the part 906x605/);
  // 14 Dec 2026: a shadowed CARD with its words on it, laid over the photo's lower part, is no shadow helper
  const card = sec({ photos: [R(23, 0, 344, 444)], shadows: [R(23, 420, 344, 304, { css: 'rgba(0,0,0,.2) 0px 24px 50px' })], texts: [R(60, 480, 270, 120)] });
  assert.deepEqual(shadowBoxItems(sec(), card, L, 390), []);
});

test('FOCAL POINT by content: the same 50% in a hero frame 901 tall (built, over the header) vs 808 shows the picture ~55px higher', () => {
  const d = sec({ focal: [R(0, 93, 1440, 808, { fx: 50, fy: 50, sx: 0, sy: 152 })] });
  const b = sec({ focal: [R(0, 0, 1440, 901, { fx: 50, fy: 50, sx: 0, sy: 59 })] });
  const it = focalContentItems(d, b, L, 1440); assert.equal(it.length, 1); assert.match(it[0], /^FOCAL POINT 1440px S2 "x": the photo 1440x901 shows its picture about \d+px higher than the design/);
});

test('IN-PAGE ANCHOR (#story 228px into its section), DEAD CONTROL (a static minus), CONTROL PAST LINE (+/- 9px past its line end)', () => {
  const d = sec({ anchors: [{ k: 'read my story', text: 'Read my story', id: 'story', found: true, tsi: 1, off: 0 }], ctl: 3 });
  const b = sec({ anchors: [{ k: 'read my story', text: 'Read my story', id: 'story', found: true, tsi: 1, off: 228 }], ctl: 0 });
  assert.match(anchorItems(d, b, L, 1440)[0], /^IN-PAGE ANCHOR 1440px S2 "x": "Read my story" -> #story lands 228px into its section \(design 0px\)/);
  assert.match(deadControlItems(d, b, L, 1440)[0], /^DEAD CONTROL 1440px S2 "x": the design has 3 control\(s\)/);
  const cd = sec({ lines: [R(607, 160, 753, 1, { c: navy(0.12) })], circles: [R(1320, 110, 32, 32, { w: 32, h: 32 })] });
  const cb = sec({ lines: [R(607, 160, 753, 1, { c: navy(0.12) })], circles: [R(1337, 110, 32, 32, { w: 32, h: 32 })] });
  assert.match(controlLineItems(cd, cb, L, 1440)[0], /^CONTROL PAST LINE 1440px S2 "x": the 32x32 control at y110 ends 9px PAST its line's end \(design 8px inside\)/);
});

test('ACCORDION OPEN STATE: items of the open page only, prefixed; a second tap that does not close is a DEAD CONTROL', () => {
  const D2 = { header: { h: 0, overlay: false }, sections: [sec({ label: 'Story', words: ['story'], ctl: 1, texts: [T('read my full story', 80, 100, 600, 24), T('i grew up in', 80, 140, 820, 300)] })] };
  const B2 = { header: { h: 0, overlay: false }, sections: [sec({ label: 'Story', words: ['story'], ctl: 1, texts: [T('read my full story', 80, 361, 600, 24), T('i grew up in', 80, 140, 874, 300)] })] };
  const it = openStateItems(D2, B2, 390, { stuck: ['Read My Full Story'] });
  assert.ok(it.some((x) => /^ACCORDION OPEN /.test(x)), it.join('\n'));
  assert.ok(it.some((x) => /^DEAD CONTROL 390px: a second tap does not close 1 control/.test(x)));
});

test('ACCEPTED ITEMS PER WIDTH: an entry true at 1440 no longer hides the same item at 1280 (About s1 name card)', () => {
  assert.equal(itemWidth('LOOK 1280px box-edge 2px ""Licensed in Massachusetts & Rh" 2px from its box\'s edge"'), 1280);
  assert.equal(itemWidth('PARTS TEXT STYLE big: 3 text(s) [at 390px]'), 390);
  assert.equal(itemWidth('SITE HEADER: the menu wraps onto 2 lines at 1024px'), null);
  const items = ['LOOK 1440px box-edge 2px ""Licensed in Massachusetts & Rh" 2px from its box\'s edge"', 'LOOK 1280px box-edge 2px ""Licensed in Massachusetts & Rh" 2px from its box\'s edge"', 'SITE HEADER: x'];
  const old = acceptedFor([{ pattern: '^LOOK \\d+px box-edge \\d+px ""Licensed in Massachusetts', reason: 'true at 1440' }, { pattern: '^SITE HEADER', reason: 'end step' }], 'about');
  const r = splitItems(items, old);
  assert.equal(r.open.length, 2, 'a pattern for all widths hides nothing with a width'); assert.match(r.open[1], /does not name 1280px: check this item at 1280px/);
  const named = splitItems(items, acceptedFor([{ pattern: '^LOOK \\d+px box-edge', reason: 'checked at 1440', widths: [1440] }, { pattern: '^LOOK (1920|1440)px', reason: 'x' }], 'about'));
  assert.equal(named.ok.length, 1); assert.equal(named.open.length, 2); assert.match(named.open[0], /^LOOK 1280px/);
});

test('every new kind is NOT waivable, has a fix hint and its own count', () => {
  const kinds = ['HAIRLINE PLACE', 'CARD HEIGHTS', 'HERO TOP', 'EXTRA FILL', 'CSS DROPPED', 'UNDERLINE SPAN', 'SPILL', 'ROW CENTRING', 'DECORATION LENGTH', 'TEXT SIZE', 'PHOTO COLOUR', 'LINE LENGTH',
    'LOADED PHOTO FILE', 'CARD FILL COLOUR', 'CONNECTOR SHAPE', 'SHADOW HELPER REACH', 'IN-PAGE ANCHOR', 'DEAD CONTROL', 'CONTROL PAST LINE', 'ACCORDION OPEN SPACE GAP'];
  const items = kinds.map((k) => `${k} 1440px s2 "x": y`);
  const { open } = splitItems(items, acceptedFor([{ pattern: '.*', reason: 'everything', widths: [1440] }], 'p'));
  assert.deepEqual(open, items);
  for (const t of items) { assert.match(t, NOT_WAIVABLE); assert.ok(fixHint(t), `a fix hint for ${t}`); }
  assert.match(fixHint('ACCORDION OPEN SPACE GAP 1440px s2'), /open state/);
  // CHANGED in phase 3 (3 Dec 2026): the hint names the NATIVE text link (the coded arrowLink is archived)
  assert.match(fixHint('UNDERLINE SPAN 1440px s7'), /textLink/); assert.doesNotMatch(fixHint('UNDERLINE SPAN 1440px s7'), /arrowLink/);
  assert.equal(kindCounts(['UNDERLINE SPAN a', 'UNDERLINE b', 'HAIRLINE PLACE c', 'ACCORDION OPEN SPACE GAP d']), 'UNDERLINE SPAN 1, UNDERLINE 1, HAIRLINE PLACE 1, ACCORDION OPEN 1');
});
