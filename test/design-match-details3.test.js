// 1 Dec 2026, the THIRD review (Wellness Locations & Telehealth, new-locations-telehealth): design-match said 24 items,
// the reviewer found more kinds: card top bars with square ends past the 16px round corners, the native shape shadow as
// a haze on all sides (design: below only), body texts broken at other words, the hero BACKGROUND photo at 50% where
// the design has 62% on the phone, the telehealth button 38px left and 19px high in its panel, repeated cards whose
// inner gaps differ (42 / 27px), 11px gaps where the design has 16-18px (under 8px off, but clearly tighter), and the
// Instagram link full white with a full underline (design 84% white, a 40% line). Every test here fails on the code
// before (missing exports, the 8px rule for small gaps, body texts / background photos not measured).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  gapLimit, gapPairs, parseShadow, shadowReach, shadowShapeItems, cornerItems, placeInCardItems, cardInnerGapItems,
  linkColourItems, lineBreakItems, focalItems, detailItems, kindCounts,
} from '../squarespace/design-match.mjs';
import { NOT_WAIVABLE, splitItems, acceptedFor, fixHint } from '../squarespace/finish-page.mjs';

const sec = (o = {}) => ({ h: 800, label: 'Sec', words: ['care'], texts: [], media: [], boxes: [], grads: [], code: [], shadows: [], photos: [], icons: [], circles: [], lines: [], cards: [], focal: [], links: [], corners: [], ...o });
const R = (l, t, w, h, o = {}) => ({ l, t, r: l + w, b: t + h, ...o });
const T = (k, l, t, w, h, o = {}) => ({ k, text: k, ...R(l, t, w, h), n: 1, fs: 16, ta: 'start', btn: false, ul: false, tsh: null, lw: null, ...o });
const L = 'S2 "x"';
const SRC = fs.readFileSync(new URL('../squarespace/design-match.mjs', import.meta.url), 'utf8');

test('SMALL GAPS: the owner\'s native tolerance (2 Dec 2026): every gap may be 8px off (was 4px under 32px)', () => {
  assert.equal(gapLimit(16), 8); assert.equal(gapLimit(18), 8); assert.equal(gapLimit(28), 8); assert.equal(gapLimit(40), 8);
  const d = sec({ texts: [T('hours mondays', 22, 100, 300, 40), T('book hyannis', 22, 158, 200, 20)] });
  const b = sec({ texts: [T('hours mondays', 22, 100, 300, 40), T('book hyannis', 22, 149, 200, 20)] });
  assert.equal(gapPairs(d, b).length, 1, '18 -> 9px (9px off) is a gap item');
  assert.equal(gapPairs(d, sec({ texts: [T('hours mondays', 22, 100, 300, 40), T('book hyannis', 22, 151, 200, 20)] })).length, 0, '18 -> 11px (7px off) is accepted natively');
});

test('SHADOW SHAPE: the native haze on all sides against the design\'s shadow below only', () => {
  const ds = parseShadow('rgba(14, 42, 59, 0.35) 0px 30px 60px -40px'); assert.deepEqual([ds.x, ds.y, ds.blur, ds.spread], [0, 30, 60, -40]);
  const bs = parseShadow('drop-shadow(rgba(14, 42, 59, 0.16) 0px 18px 40px)'); assert.deepEqual([bs.y, bs.blur, bs.spread], [18, 40, 0]);
  assert.ok(shadowReach(ds).up <= 0 && shadowReach(bs).up === 62); // gate batch 2 Dec 2026: a drop-shadow blur counts twice (2 x 40 - 18)
  const d = sec({ shadows: [R(80, 270, 411, 542, { css: 'rgba(14, 42, 59, 0.35) 0px 30px 60px -40px' })] });
  const b = sec({ shadows: [R(80, 270, 411, 567, { css: 'drop-shadow(rgba(14, 42, 59, 0.16) 0px 18px 40px)' })] });
  const it = shadowShapeItems(d, b, L, 1440);
  assert.equal(it.length, 1); assert.match(it[0], /^SHADOW SHAPE 1440px S2 "x": 1 shadow\(s\) shows 62px ABOVE \(design 0px\), shows 80px at the SIDES \(design 20px\), drops 18px \(design 30px\)/);
  assert.deepEqual(shadowShapeItems(d, structuredClone(d), L, 1440), []);
});

test('CORNER: a top bar with square ends past the card\'s round corners (the design\'s follows the curve)', () => {
  const b = sec({ corners: [R(80, 0, 411, 4, { out: 11, cr: 16 }), R(515, 0, 411, 4, { out: 11, cr: 16 })] });
  const it = cornerItems(sec(), b, L, 1440);
  assert.equal(it.length, 1); assert.match(it[0], /^CORNER 1440px S2 "x": 2 part\(s\) stick out past a card's 16px round corners with square ends \(up to 11px/);
  assert.deepEqual(cornerItems(sec({ corners: b.corners }), b, L, 1440), [], 'the design has them too');
  assert.match(SRC, /CORNERS \(3rd review\)/, 'the page measure finds them (painted parts at round card corners, not clipped)');
});

test('LINE BREAK in card BODY text and FOCAL POINT of a section BACKGROUND photo are measured', () => {
  const d = sec({ texts: [T('welcoming clients', 100, 300, 330, 50, { n: 2, lw: ['welcoming clients from east greenwich', 'and surrounding communities'] })] });
  const b = sec({ texts: [T('welcoming clients', 100, 300, 330, 50, { n: 2, lw: ['welcoming clients from east greenwich and', 'surrounding communities'] })] });
  assert.match(lineBreakItems(d, b, L, 390)[0], /^LINE BREAK 390px .*east greenwich and \/ surrounding/);
  assert.match(SRC, /t\.n <= \(\(parseFloat\(cs\(el\)\.fontSize\) \|\| 0\) >= 20 \? 6 : 4\)/, 'body texts of 2-4 lines get their line words (was: 20px+ only)');
  assert.match(SRC, /focal\.push\(\{ \.\.\.focalOf\(el, st, r\), bg: true \}\)/, 'a section background photo is measured (was: left out)');
  const f = focalItems(sec({ focal: [R(0, 0, 390, 744, { fx: 62, fy: 50, sx: 600, sy: 0 })] }), sec({ focal: [R(0, 0, 390, 851, { fx: 50, fy: 50, sx: 745, sy: 0, bg: true })] }), L, 390);
  assert.equal(f.length, 1); assert.match(f[0], /^FOCAL POINT 390px .*placed at 50% 50%, the design 62% 50%/);
  // the same 60% in a taller frame (the header over the built hero) is the same view; x has no slack at 1440
  assert.deepEqual(focalItems(sec({ focal: [R(0, 0, 1440, 744, { fx: 50, fy: 60, sx: 0, sy: 336 })] }), sec({ focal: [R(0, 0, 1440, 851, { fx: 62, fy: 60, sx: 0, sy: 229, bg: true })] }), L, 1440), []);
});

test('PLACE IN CARD: the telehealth button 38px left and 19px high in its panel; panel texts kept their left edge', () => {
  const d = sec({ cards: [R(80, 100, 1280, 405, { kind: 'box' })], texts: [T('telehealth', 200, 165, 300, 18), T('book a telehealth consultation', 979, 276, 317, 54, { btn: true })] });
  const b = sec({ cards: [R(80, 100, 1280, 413, { kind: 'shape' })], texts: [T('telehealth', 200, 159, 300, 18), T('book a telehealth consultation', 941, 268, 317, 54, { btn: true })] });
  const it = placeInCardItems(d, b, L, 1440);
  assert.equal(it.length, 1, it.join('\n'));
  assert.match(it[0], /^PLACE IN CARD 1440px S2 "x": 1 part\(s\) placed off inside their card: "book a telehealth consultation" right edge 102px inside the card \(design 64px\), 12px above the card's middle \(design centred\)/);
  assert.deepEqual(placeInCardItems(d, structuredClone(d), L, 1440), []);
});

test('CARD GAPS: repeated cards whose inner gaps differ card to card (hours -> Book 42 / 27px, design 34 / 34)', () => {
  const card = (l, gap) => [T(`hours ${l}`, l + 24, 300, 280, 40), T(`book ${l}`, l + 24, 340 + gap, 120, 20)];
  const d = sec({ cards: [R(22, 250, 346, 300), R(22, 570, 346, 300)].map((c, i) => ({ ...c, t: c.t, l: c.l })), texts: [] });
  // two stacked cards at 390: card 1 at y250, card 2 at y570
  d.texts = [T('hours w', 46, 300, 280, 40), T('book w', 46, 374, 120, 20), T('hours h', 46, 620, 280, 40), T('book h', 46, 694, 120, 20)];
  const b = sec({ cards: [R(28, 250, 334, 300), R(28, 570, 334, 300)], texts: [T('hours w', 52, 300, 280, 40), T('book w', 52, 382, 120, 20), T('hours h', 52, 620, 280, 40), T('book h', 52, 687, 120, 20)] });
  const it = cardInnerGapItems(d, b, L, 390);
  assert.equal(it.length, 1, it.join('\n')); assert.match(it[0], /^CARD GAPS 390px S2 "x": the gap .* differs card to card: built 42\/27px, design 34\/34px/);
  assert.equal(typeof card, 'function');
});

test('LINK COLOUR and UNDERLINE COLOUR: Instagram full white with a full underline (design 84% white, a 40% line)', () => {
  const w = (a) => ({ r: 250, g: 250, b: 248, a });
  const it = linkColourItems(sec({ links: [{ k: 'instagram', text: 'Instagram', ul: true, c: w(0.84), ulc: w(0.4) }] }), sec({ links: [{ k: 'instagram', text: 'Instagram', ul: true, c: w(1), ulc: w(1) }] }), L, 1440);
  assert.equal(it.length, 2); assert.match(it[0], /^LINK COLOUR 1440px .*"Instagram" rgba\(250,250,248,1\) \(design rgba\(250,250,248,\.84\)\)/); assert.match(it[1], /^UNDERLINE COLOUR 1440px .*rgba\(250,250,248,1\) \(design rgba\(250,250,248,\.4\)\)/);
  assert.deepEqual(linkColourItems(sec({ links: [{ k: 'a', text: 'a', c: w(0.84) }] }), sec({ links: [{ k: 'a', text: 'a', c: w(0.8) }] }), L, 1440), []);
});

test('the third set is in detailItems, cannot be waived, and each has a fix hint', () => {
  const b = sec({ corners: [R(80, 0, 411, 4, { out: 11, cr: 16 })] });
  assert.ok(detailItems([sec()], [b], [0], 1440).some((x) => /^CORNER/.test(x)));
  const items = ['SHADOW SHAPE 1440px s2', 'CORNER 1440px s2', 'PLACE IN CARD 1440px s3', 'CARD GAPS 390px s2', 'LINK COLOUR 1440px s4', 'UNDERLINE COLOUR 1440px s4'];
  const { open } = splitItems(items, acceptedFor([{ pattern: '.*', reason: 'everything' }], 'locations-telehealth'));
  assert.deepEqual(open, items);
  for (const t of items) { assert.match(t, NOT_WAIVABLE); assert.ok(fixHint(t), `a fix hint for ${t}`); }
  // CHANGED in W3 A (work order 3, 3 Dec 2026): the hint advised an inline text-decoration-color, which the save
  // refuses; now it names the native underline (text.highlight) or the site-wide text links part (test/hint-advice.test.js)
  assert.match(fixHint('UNDERLINE COLOUR 1440px s4'), /text\.highlight/);
  assert.doesNotMatch(fixHint('UNDERLINE COLOUR 1440px s4'), /text-decoration-color inline/);
  assert.match(fixHint('CORNER 1440px s2'), /radius/);
  assert.equal(kindCounts(['UNDERLINE COLOUR a', 'UNDERLINE b', 'CORNER c']), 'UNDERLINE COLOUR 1, UNDERLINE 1, CORNER 1');
});
