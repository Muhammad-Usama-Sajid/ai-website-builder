// 1 Dec 2026, the SECOND review (Wellness Regenerative Medicine, new-regenerative-medicine): design-match said 0, the
// reviewer found: section bottoms 22px / 12px off (passed by 24px / 10%), the lotus -> heading gap and the note ->
// cards gap not measured, a heading broken at other words, numbers 35px under their card top (design 24) and uneven
// between repeated cards, no text shadow on the numbers, a per-card tint, the breadcrumb "Home" underlined, the
// section's top hairline missing, and the hero photo cropped at 50% where the design has 62%. Every test here fails on
// the gate before this change (missing exports, the old 24px rule for top / bottom).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  spaceItems, partGapItems, lineBreakItems, cardPaddingItems, smallGradientItems, textShadowItems, underlineItems,
  hairlineItems, focalItems, detailItems, kindCounts,
} from '../squarespace/design-match.mjs';
import { NOT_WAIVABLE, splitItems, acceptedFor, fixHint } from '../squarespace/finish-page.mjs';

const sec = (o = {}) => ({ h: 800, label: 'Sec', words: ['care'], texts: [], media: [], boxes: [], grads: [], code: [], shadows: [], photos: [], icons: [], circles: [], lines: [], cards: [], focal: [], ...o });
const R = (l, t, w, h, o = {}) => ({ l, t, r: l + w, b: t + h, ...o });
const T = (k, l, t, w, h, o = {}) => ({ k, text: k, ...R(l, t, w, h), n: 1, fs: 16, ta: 'start', btn: false, ul: false, tsh: null, lw: null, ...o });
const L = 'S3 "x"';

test('SPACE TOP / BOTTOM follow the 8px rule (s3 bottom -22px and the s1 phone bottom +12px passed before)', () => {
  const d = [sec({ h: 547, texts: [T('a personalized approach', 270, 120, 900, 120), T('book a consultation', 600, 369, 240, 54)] })];
  const b = [sec({ h: 528, texts: [T('a personalized approach', 240, 120, 957, 120), T('book a consultation', 600, 372, 240, 54)] })];
  const items = spaceItems(d, b, [0], 1440);
  assert.ok(items.some((x) => /^SPACE BOTTOM 1440px s1 .*design 124px, built 102px \(-22px\)/.test(x)), items.join('\n'));
  assert.ok(!items.some((x) => /^SPACE HEIGHT/.test(x)), 'the height keeps max(24px, 10%)');
  const d2 = [sec({ h: 600, texts: [T('see the four pathways', 22, 480, 240, 60)] })];
  assert.ok(spaceItems(d2, [sec({ h: 612, texts: [T('see the four pathways', 22, 480, 240, 60)] })], [0], 390).some((x) => /^SPACE BOTTOM 390px .*\+12px/.test(x)));
});

test('SPACE GAP from an icon to a heading and from a note to the cards below (lotus -10px, note -> card 28 vs 36)', () => {
  const d = sec({ icons: [R(690, 112, 60, 40, { w: 60, h: 40 })], texts: [T('a personalized approach', 270, 178, 900, 120)] });
  const b = sec({ icons: [R(690, 112, 60, 40, { w: 60, h: 40 })], texts: [T('a personalized approach', 240, 168, 957, 120)] });
  const it = partGapItems(d, b, L, 1440);
  assert.equal(it.length, 1, it.join('\n')); assert.match(it[0], /^SPACE GAP 1440px S3 "x": icon 60x40 -> "a personalized approach" design 26px, built 16px \(-10px/);
  const dn = sec({ texts: [T('four ways to begin', 22, 300, 300, 40)], cards: [R(22, 376, 346, 400, { kind: 'box' })] });
  const bn = sec({ texts: [T('four ways to begin', 22, 300, 300, 40)], cards: [R(28, 366, 334, 409, { kind: 'photo' })] });
  assert.match(partGapItems(dn, bn, L, 390)[0], /"four ways to begin" -> card 334x409 design 36px, built 26px/);
  // the review's real case is 28 vs 36 = exactly 8px: inside the owner's rule (more than 8px is marked)
  assert.deepEqual(partGapItems(dn, sec({ ...bn, cards: [R(28, 368, 334, 409, { kind: 'photo' })] }), L, 390), []);
});

test('LINE BREAK: the same number of lines, broken at other words', () => {
  const d = sec({ texts: [T('a personalized', 270, 120, 900, 120, { n: 2, lw: ['a personalized biologydriven approach', 'to healing and healthy aging'] })] });
  const b = sec({ texts: [T('a personalized', 240, 120, 957, 120, { n: 2, lw: ['a personalized biologydriven approach to', 'healing and healthy aging'] })] });
  const it = lineBreakItems(d, b, L, 1440);
  assert.equal(it.length, 1); assert.match(it[0], /^LINE BREAK 1440px .*breaks as "a personalized biologydriven approach to \/ healing and healthy aging", the design "a personalized biologydriven approach \/ to healing/);
  assert.deepEqual(lineBreakItems(d, structuredClone(d), L, 1440), []);
});

test('CARD PADDING: text to card top / bottom against the design, and repeated cards alike (numbers 35/35/23/23 vs 24)', () => {
  const card = (l) => R(l, 300, 330, 400, { kind: 'photo' });
  const inner = (l, top, bot) => [T(`0${l}`, l + 24, 300 + top, 30, 14), T(`explore ${l}`, l + 24, 700 - bot - 20, 200, 20)];
  const ls = [22, 400, 780, 1160];
  const d = sec({ cards: ls.map(card), texts: ls.flatMap((l) => inner(l, 24, 26)) });
  const b = sec({ cards: ls.map(card), texts: [...inner(22, 35, 28), ...inner(400, 35, 31), ...inner(780, 23, 34), ...inner(1160, 23, 37)] });
  const it = cardPaddingItems(d, b, L, 1440);
  assert.equal(it.length, 2, it.join('\n'));
  assert.match(it[0], /^CARD PADDING 1440px S3 "x": space from the card top to its first text: built 35\/35\/23\/23px, design 24\/24\/24\/24px .*repeated cards differ/);
  assert.match(it[1], /space from its last text to the card bottom: built 28\/31\/34\/37px, design 26\/26\/26\/26px/);
  assert.deepEqual(cardPaddingItems(d, structuredClone(d), L, 1440), []);
});

test('small gradients (a card tint) and TEXT SHADOW are compared', () => {
  const tint = 'linear-gradient(180deg, rgba(14, 42, 59, 0) 40%, rgba(14, 42, 59, 0.85) 100%)';
  const d = sec({ grads: [R(22, 300, 330, 400, { css: tint, cov: 0.12, op: 1, small: true })] });
  assert.match(smallGradientItems(d, sec(), L, 390)[0], /^GRADIENT MISSING 390px S3 "x": 1 small gradient\(s\) \/ card tint\(s\)/);
  assert.deepEqual(smallGradientItems(d, sec({ grads: [R(28, 296, 334, 409, { css: tint, cov: 0.12, op: 1, small: true })] }), L, 390), []);
  const sh = 'rgba(14, 42, 59, 0.6) 0px 1px 8px';
  const it = textShadowItems(sec({ texts: [T('01', 0, 0, 20, 14, { tsh: sh }), T('04', 400, 0, 20, 14, { tsh: sh })] }), sec({ texts: [T('01', 0, 0, 20, 14), T('04', 400, 0, 20, 14)] }), L, 1440);
  assert.equal(it.length, 1); assert.match(it[0], /^TEXT SHADOW 1440px .*2 text\(s\) have a text shadow in the design \(rgba\(14, 42, 59, 0\.6\) 0px 1px 8px\)/);
});

test('UNDERLINE, HAIRLINE MISSING and FOCAL POINT (breadcrumb "Home", s3 top line, hero 62% vs 50% on the phone)', () => {
  const u = underlineItems(sec({ texts: [T('home', 80, 100, 40, 16)] }), sec({ texts: [T('home', 80, 100, 40, 16, { ul: true })] }), L, 1440);
  assert.equal(u.length, 1); assert.match(u[0], /^UNDERLINE 1440px .*"home" .*underlined, the design has no underline|^UNDERLINE 1440px .*are underlined, the design has no underline: "home"/);
  const navy = { r: 14, g: 42, b: 59, a: 0.12 };
  const h = hairlineItems(sec({ h: 547, lines: [R(0, 0, 1440, 1, { c: navy, edge: 'top' })] }), sec({ h: 528 }), L, 1440);
  assert.equal(h.length, 1); assert.match(h[0], /^HAIRLINE MISSING 1440px .*1px line rgba\(14,42,59,\.12\) along the section top/);
  assert.deepEqual(hairlineItems(sec({ lines: [R(0, 0, 1440, 1, { c: navy, edge: 'top' })] }), sec({ lines: [R(0, 10, 1440, 1, { c: navy })] }), L, 1440), []);
  const f = focalItems(sec({ focal: [R(0, 0, 390, 640, { fx: 62, fy: 50, sx: 440, sy: 0 })] }), sec({ focal: [R(0, 0, 390, 652, { fx: 50, fy: 50, sx: 440, sy: 0 })] }), L, 390);
  assert.equal(f.length, 1); assert.match(f[0], /^FOCAL POINT 390px .*placed at 50% 50%, the design 62% 50%: the picture is about 53px off sideways/);
  assert.deepEqual(focalItems(sec({ focal: [R(0, 0, 1066, 700, { fx: 50, fy: 45, sx: 0, sy: 60 })] }), sec({ focal: [R(0, 0, 1091, 700, { fx: 50, fy: 50, sx: 0, sy: 60 })] }), L, 1440), [], '5% of 60px = 3px is no item');
  // the same 50% on pictures of other sizes is the same view (was "32px off" on the Regenerative Medicine cards)
  assert.deepEqual(focalItems(sec({ focal: [R(0, 0, 302, 520, { fx: 50, fy: 50, sx: 120, sy: 0 })] }), sec({ focal: [R(0, 0, 302, 528, { fx: 50, fy: 50, sx: 56, sy: 0 })] }), L, 1440), []);
  // a link that is part of a bigger text block built ("Home" in the breadcrumb at 1440) is compared as a link
  const lk = underlineItems(sec({ links: [{ k: 'home', text: 'Home', ul: false }] }), sec({ links: [{ k: 'home', text: 'Home', ul: true }] }), L, 1440);
  assert.equal(lk.length, 1); assert.match(lk[0], /underlined, the design has no underline: "Home"/);
});

test('the second set is in detailItems, cannot be waived, and each has a fix hint', () => {
  const d = sec({ texts: [T('home', 80, 100, 40, 16)] }); const b = sec({ texts: [T('home', 80, 100, 40, 16, { ul: true })] });
  assert.ok(detailItems([d], [b], [0], 1440).some((x) => /^UNDERLINE/.test(x)));
  const items = ['LINE BREAK 1440px s3', 'CARD PADDING 390px s2', 'TEXT SHADOW 390px s2', 'UNDERLINE 1440px s1', 'HAIRLINE MISSING 1440px s3', 'FOCAL POINT 390px s1', 'GRADIENT MISSING 390px s2: 1 small gradient(s)', 'SPACE BOTTOM 1440px s3', 'SPACE GAP 1440px s3: icon 60x40 -> "a"'];
  const { open } = splitItems(items, acceptedFor([{ pattern: '.*', reason: 'everything' }], 'regenerative-medicine'));
  assert.deepEqual(open, items);
  for (const t of items) { assert.match(t, NOT_WAIVABLE); assert.ok(fixHint(t), `a fix hint for ${t}`); }
  assert.match(fixHint('GRADIENT MISSING 390px s2: 1 small gradient(s)'), /card/);
  assert.match(fixHint('FOCAL POINT 390px s1'), /focal point/);
  assert.equal(kindCounts(['FOCAL POINT a', 'CARD PADDING b', 'CARD PADDING c']), 'FOCAL POINT 1, CARD PADDING 2');
});

test('CARD PADDING: repeated cards are compared within their OWN group (2 Dec 2026, Healthy Aging: 28px panels + 49px cards)', () => {
  // three wide panels (design 28px to the first text) and three small cards (design 49px); built 27 and 49 = like the design
  const panel = (t) => R(100, t, 800, 600, { kind: 'shape' }); const card = (t) => R(1000, t + 100, 320, 260, { kind: 'shape' });
  const ts = [0, 1000, 2000];
  const texts = (pTop, cTop) => ts.flatMap((t) => [T(`panel ${t}`, 130, t + pTop, 300, 20), T(`panel end ${t}`, 130, t + 560, 300, 20), T(`card ${t}`, 1026, t + 100 + cTop, 200, 20), T(`card end ${t}`, 1026, t + 100 + 220, 200, 20)]);
  const d = sec({ h: 3000, cards: [...ts.map(panel), ...ts.map(card)], texts: texts(28, 49) });
  const b = sec({ h: 3000, cards: [...ts.map(panel), ...ts.map(card)], texts: texts(27, 49) });
  assert.deepEqual(cardPaddingItems(d, b, L, 1440), []);
  // within one group a real difference is still found: one panel 40px where its two siblings are 27px
  const b2 = structuredClone(b); b2.texts.find((x) => x.k === 'panel 1000').t = 1040;
  const it = cardPaddingItems(d, b2, L, 1440);
  assert.equal(it.length, 1, it.join('\n')); assert.match(it[0], /space from the card top to its first text: .*repeated cards differ/);
});
