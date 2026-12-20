// The finish gate for the owner's answers of 3 Dec 2026 ~06:40 PKT (knowledge/archive/owner-rules/section-pattern-decisions.md,
// last rows; data/clients/mz9c1e90d286/design/owner-section-decisions.md "ANSWERS 3 Dec 2026 ~06:40 PKT"; inbox TOOL
// line 2026-12-03T01:55). Each test fails on the old code:
// (a) "nativeShadow": the native card shadow that shows a little at the top / sides is accepted (old: SHADOW SHAPE was
//     NOT_WAIVABLE, always open);
// (b) "tagAcross": a tag lying across a photo edge is accepted ONLY when the design has the same tag across a photo
//     edge; text on text stays a fault (old: an entry whose pattern matched hid every LOOK overlap, text on text too);
// (c) "sideRoom": a phone text 15-16px from its card SIDE is accepted; top / bottom room and less room stay faults
//     (old: the look item did not say which room; an entry hid every box-edge item it matched);
// (d) SECTION GAP: the design's empty space BETWEEN two sections is checked (old: no item, the panel touched the band).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { splitItems, acceptedFor, NOT_WAIVABLE, lookItems, designCrossings, gridStepOff, nativeShadowWhyNot, sideRoomWhyNot, tagAcrossText } from '../squarespace/finish-page.mjs';
import { spaceItems, sectionGaps } from '../squarespace/design-match.mjs';

const DEC = 'owner 3 Dec 2026 ~06:40 PKT';
const E = (pattern, flag, more = {}) => ({ page: 'home', pattern, ownerDecision: DEC, [flag]: true, reason: 'looked at the crops', widths: [1440, 390, 360, 375], ...more });
const run = (items, entries, ctx) => splitItems(items, acceptedFor(entries, 'home'), ctx);

// (a) real items of the Wellness Home report of 3 Dec 2026
const SH = 'SHADOW SHAPE 1440px s2 "Find your path to care.": 3 shadow(s) shows 61px ABOVE (design 0px), shows 86px at the SIDES (design 30px): built drop-shadow(rgba(14, 42, 59, 0.34) 0px 24.6px 43px), design rgba(14, 42, 59, 0.45) 0px 30px 60px -30px';
test('(a) the native shadow that shows above / at the sides is accepted by a nativeShadow entry (old code: open)', () => {
  const r = run([SH, `ACCORDION OPEN ${SH.replace('1440px', '390px')}`], [E('^(ACCORDION OPEN )?SHADOW SHAPE', 'nativeShadow')]);
  assert.deepEqual(r.open, []);
  assert.ok(r.ok.every((t) => /OWNER DECISION: NATIVE SHADOW/.test(t)));
  assert.ok(NOT_WAIVABLE.test(SH), 'without the entry it stays open');
  assert.deepEqual(run([SH], []).open, [SH]);
});
test('(a) a shadow that drops / blurs unlike the design, a code shadow or no owner words stays open', () => {
  const drops = SH.replace('shows 86px at the SIDES (design 30px)', 'shows 86px at the SIDES (design 30px), drops 4px (design 30px)');
  const blur = SH.replace('shows 86px at the SIDES (design 30px)', 'blur 120px as a box-shadow (a drop-shadow blur counts twice) (design 60px)');
  const code = SH.replace('built drop-shadow(rgba(14, 42, 59, 0.34) 0px 24.6px 43px)', 'built rgba(14, 42, 59, 0.34) 0px 24px 43px 0px');
  const r = run([drops, blur, code], [E('^SHADOW SHAPE', 'nativeShadow')]);
  assert.equal(r.open.length, 3);
  assert.match(r.open[0], /nativeShadow entry: it also drops 4px/);
  assert.match(nativeShadowWhyNot(code), /not the native shape shadow/);
  assert.equal(run([SH], [{ ...E('^SHADOW SHAPE', 'nativeShadow'), ownerDecision: '' }]).open.length, 1);
});

// (b) real items of Wellness joint-tissue-health (the dark name tag across the photo's bottom edge)
const TAG = ['LOOK 390px overlap 53px ""(media)" x "Danelle DeBye, APRN during a k"" [955828 x 900245]', 'LOOK 390px box-edge 53px ""Danelle DeBye, APRN during a k" sits across its box\'s edge" [900245 on 935904]'];
const TEXT_ON_TEXT = 'LOOK 390px overlap 12px ""Danelle DeBye, APRN during a k" x "Regenerative Care, Personalized"" [900245 x 911111]';
const ACROSS = { 390: ['Danelle DeBye, APRN during a knee evaluation'] };
test('(b) a tag across a photo edge is accepted when the design has it there too (tagAcross)', () => {
  const r = run(TAG, [E('^LOOK \\d+px (overlap|box-edge) .*Danelle DeBye, APRN', 'tagAcross')], { across: ACROSS });
  assert.deepEqual(r.open, []);
  assert.ok(r.ok.every((t) => /TAG ACROSS A PHOTO EDGE LIKE THE DESIGN/.test(t)));
  assert.deepEqual(tagAcrossText(TAG[0]), { width: 390, text: 'Danelle DeBye, APRN during a k' });
});
test('(b) text on text, a design without that tag or an unmeasured width stays open (old code: the entry hid them)', () => {
  const entry = [E('^LOOK \\d+px (overlap|box-edge) .*Danelle DeBye, APRN', 'tagAcross')];
  const r = run([TEXT_ON_TEXT], entry, { across: ACROSS });
  assert.equal(r.open.length, 1, 'text on text stays a fault');
  assert.match(r.open[0], /text on text and cut text stay faults/);
  const r2 = run(TAG, entry, { across: { 390: ['Book a Consultation'] } });
  assert.equal(r2.open.length, 2);
  assert.match(r2.open[0], /the design does NOT have "Danelle DeBye, APRN during a k" across a photo edge at 390px/);
  assert.match(run(TAG, entry, {}).open[0], /the design was not measured at 390px/);
  // PHASE 2 (3 Dec 2026): an overlap is ALWAYS-FAIL, so a plain entry (no flag) no longer hides text on text (old: hidden);
  // a plain entry still hides a LOOK kind that is not on the always-fail list
  assert.equal(run([TEXT_ON_TEXT], [{ page: 'home', pattern: '^LOOK', reason: 'x', widths: [390] }]).open.length, 1);
  assert.equal(run(['LOOK 390px box-edge 9px ""a" 9px from its box edge" [1 / 2]'], [{ page: 'home', pattern: '^LOOK', reason: 'x', widths: [390] }]).open.length, 0);
  // owner Phase 2 item 10 (10 Dec 2026): a phone block gap is a real fault now (old: a plain entry hid it)
  assert.equal(run(['LOOK 390px block-gap 9px ""a" over "b"" [1 / 2]'], [{ page: 'home', pattern: '^LOOK', reason: 'x', widths: [390] }]).open.length, 1);
});
test('(b) the design measurement finds a tag across a photo edge, not one inside its photo (headless Chrome)', async () => {
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright-core');
  const PHOTO = 'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22300%22%3E%3Crect width=%22400%22 height=%22300%22 fill=%22%23789%22/%3E%3C/svg%3E';
  const PAGE = `<html><body style="margin:0;font:16px sans-serif"><section style="padding:40px">
    <div style="position:relative;width:400px"><img src="${PHOTO}" style="display:block;width:400px;height:300px">
      <div class="tag" style="position:absolute;left:-30px;bottom:-26px;background:#123;color:#fff;padding:12px"><b>Danelle DeBye, APRN</b> <span>during a knee evaluation</span></div></div>
    <div style="position:relative;width:400px;margin-top:80px"><img src="${PHOTO}" style="display:block;width:400px;height:300px">
      <div style="position:absolute;left:20px;top:20px;background:#123;color:#fff;padding:8px">Inside the photo</div></div>
    <h2>Plain heading</h2></section></body></html>`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await p.setContent(PAGE);
    const list = await p.evaluate(designCrossings);
    assert.deepEqual(list, ['Danelle DeBye, APRN during a knee evaluation']);
  } finally { await browser.close(); }
});

// (c) real items of Wellness joint-tissue-health s3 phone cards
const SIDE = 'LOOK 390px box-edge 16px ""Bone marrow–based approaches u" 16px from its box\'s edge" [937130 in 963708] (side room)';
test('(c) the look item says which room is short (old code: it did not)', () => {
  const items = lookItems({ 390: { faults: [{ type: 'box-edge', ids: 'block-yui_937130 in block-yui_963708', px: 16, text: '"Bone marrow–based approaches u" 16px from its box\'s edge', side: 'side' }] } });
  assert.deepEqual(items, [SIDE.replace('[937130 in 963708]', '[937130 in 963708]')]);
});
test('(c) a 16px SIDE room on a phone is accepted by a sideRoom entry; top / bottom, less room or desktop stay open', () => {
  const entry = [E('^LOOK (360|375|390|1440)px box-edge', 'sideRoom')];
  assert.deepEqual(run([SIDE, SIDE.replace(' 16px ""', ' 15px ""')], entry).open, []);
  const top = SIDE.replace('(side room)', '(top / bottom room)');
  const less = SIDE.replace('box-edge 16px', 'box-edge 12px');
  const desk = SIDE.replace('LOOK 390px', 'LOOK 1440px');
  const old = SIDE.replace(' (side room)', '');
  const r = run([top, less, desk, old], entry);
  assert.equal(r.open.length, 4, r.ok.join('\n'));
  assert.match(sideRoomWhyNot(top), /top \/ bottom/);
  assert.match(sideRoomWhyNot(less), /less than the accepted 16px/);
  assert.match(sideRoomWhyNot(desk), /not a phone width/);
  assert.match(sideRoomWhyNot(old), /does not say which side/);
});

// (d) SECTION GAP: Wellness regenerative-aesthetics-hair s6 "Your provider" panel -> s7 closing band (design 96px margin)
const T = (k, t, b) => ({ k, text: k, t, b, l: 100, r: 1300 });
const SEC = (label, y, h, top, bottom) => ({ label, y, h, texts: [T(`${label} first`, top, top + 40), T(`${label} last`, h - bottom - 40, h - bottom)], media: [], boxes: [] });
test('(d) the design\'s empty space between two sections is checked (old code: no item)', () => {
  // design: s6 ends with the panel (0px bottom space), then a 96px margin, then s7 starts with 120px top space
  const D = [SEC('Your provider', 0, 400, 96, 0), SEC('Explore What\'s Possible', 496, 500, 120, 110)];
  const touching = [SEC('Your provider', 0, 400, 96, 0), SEC('Explore What\'s Possible', 400, 500, 120, 110)];
  const items = spaceItems(D, touching, [0, 1], 1440);
  const gap = items.filter((t) => /^SECTION GAP/.test(t));
  assert.equal(gap.length, 1, items.join('\n'));
  assert.match(gap[0], /^SECTION GAP 1440px s1 "Your provider" -> s2 "Explore What's Possible": the design has 96px of empty space between the two sections; the space from the last block above to the first block below design 216px, built 120px \(-96px\)/);
  assert.ok(NOT_WAIVABLE.test(gap[0]));
  assert.equal(gridStepOff(gap[0]), 96);
  assert.deepEqual(sectionGaps(D, touching, [0, 1]).items, [{ i: 0, j: 0, d: 96, b: 0 }]);
});
test('(d) the gap added natively as section padding passes, in either section, without SPACE BOTTOM / TOP / HEIGHT faults', () => {
  const D = [SEC('Your provider', 0, 400, 96, 0), SEC('Closing', 496, 500, 120, 110)];
  const upper = [SEC('Your provider', 0, 496, 96, 96), SEC('Closing', 496, 500, 120, 110)];
  const lower = [SEC('Your provider', 0, 400, 96, 0), SEC('Closing', 400, 596, 216, 110)];
  assert.deepEqual(spaceItems(D, upper, [0, 1], 1440), []);
  assert.deepEqual(spaceItems(D, lower, [0, 1], 1440), []);
  // no design gap: nothing changes (the old checks as before)
  const D0 = [SEC('A', 0, 400, 96, 40), SEC('B', 400, 500, 120, 110)];
  const B0 = [SEC('A', 0, 400, 96, 40), SEC('B', 400, 500, 120, 110)];
  assert.deepEqual(spaceItems(D0, B0, [0, 1], 1440), []);
  assert.equal(sectionGaps(D0, B0, [0, 1]).items.length, 0);
  assert.ok(spaceItems(D0, [SEC('A', 0, 496, 96, 136), SEC('B', 496, 500, 120, 110)], [0, 1], 1440).some((t) => /^SPACE BOTTOM 1440px s1/.test(t)));
});
