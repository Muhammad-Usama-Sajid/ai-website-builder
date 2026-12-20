// The finish gate for the owner's answers of 3 Dec 2026 00:10 UTC (Wellness card comment mze79fff4118; inbox TOOL line
// 2026-12-03T01:20; data/clients/mz9c1e90d286/pages/finish/research-education-progress.md "STATE AT THE END OF PART 4"):
// (a) Q2 GRID STEPS "accept up to half a row (and 1 row where the picture shows no fault)": an accepted.json entry with
//     "gridStep": true + "ownerDecision" accepts SPACE GAP / SPACE BOTTOM / HERO TOP / LINE LENGTH / HAIRLINE PLACE /
//     ROW CENTRING / CARD PADDING items up to one grid row (old code: only a site-font LINE BREAK could be accepted);
// (b) texts INSIDE a native accordion (LINE BREAK, CARD PADDING, also ACCORDION OPEN) go to "judged by the reviewer"
//     (old code: the LINE BREAK's words per line and the unnamed card kept them open);
// (c) a design link line drawn as a border-bottom counts as an underline in any display (old code: an inline-flex link
//     blockified to "flex" inside a grid box read as "no underline").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { splitItems, acceptedFor, gridStepOff, ownerGridStepOk, gridStepLimit, nativeComponentSplit, GRID_STEP_MAX_PX } from '../squarespace/finish-page.mjs';
import { cardPaddingItems, measureSections } from '../squarespace/design-match.mjs';

const DEC = 'owner 3 Dec 2026 00:10 UTC (Q2 GRID STEPS): "2a: accept up to half a row (and 1 row where the picture shows no fault)"';
const E = (pattern, more = {}) => ({ page: 'research-education', pattern, ownerDecision: DEC, gridStep: true, reason: 'looked at the picture', ...more });
// real items of the research-education report of 3 Dec 01:07 UTC
const IT = {
  gap: 'SPACE GAP 1440px s1 "Research &Education": "Selected studies on biologic t" -> "Book a Consultation" design 60px, built 71px (+11px)',
  bottom: 'SPACE BOTTOM 1440px s3 "Biologic Therapies": space under the last block design 112px, built 125px (+13px)',
  hero: 'HERO TOP 1440px s1 "Research &Education": under the header the hero parts sit unlike the design, from the page top down: "Selected studies on biologic thera" -> "Book a Consultation" 71px (design 60px) (first part 8px; gaps by the gap rule)',
  length: 'LINE LENGTH 1440px s6 "Ideas for Living Well.": 1 line(s) / divider(s) end elsewhere than the design\'s (8px): the line at y684 runs x887-983, the design x863-947',
  hair: 'HAIRLINE PLACE 1440px s7 "Curious About Your Options?": the line along the section top is 9px inside the edge, the design\'s 0px (allowed 4px)',
  centring: 'ROW CENTRING 1440px s6 "Ideas for Living Well.": 1 text(s) not centred on their row\'s icon / circle like the design: "FDA & Regulatory Information →" 5.5px under the circle\'s middle (design 3px above) (allowed 6px)',
  padding: 'CARD PADDING 1440px s6 "Ideas for Living Well.": space from its last text to the card bottom: built 50px, design 41px (1 card(s); allowed 8px)',
  cardGap: 'SPACE GAP 1440px s6 "Ideas for Living Well.": card gap (stacked, 1280x215 at y113 -> next) design 112px, built 85px (-27px; allowed 8px)',
  openBottom: 'ACCORDION OPEN SPACE BOTTOM 1440px s5 "Brain & Healthy Aging": space under the last block design 112px, built 130px (+18px)',
};

test('(a) the gate reads the size each grid-step item names', () => {
  assert.equal(gridStepOff(IT.gap), 11);
  assert.equal(gridStepOff(IT.bottom), 13);
  assert.equal(gridStepOff(IT.hero), 11);
  assert.equal(gridStepOff(IT.length), 36);
  assert.equal(gridStepOff(IT.hair), 9);
  assert.equal(gridStepOff(IT.centring), 8.5);
  assert.equal(gridStepOff(IT.padding), 9);
  assert.equal(gridStepOff(IT.cardGap), 27);
  assert.equal(gridStepOff('CARD PADDING 390px s2 "x": space from the card top to its first text: built 40/30px, design 20/20px (2 card(s); allowed 8px)'), 20);
  // not readable -> null (stays open)
  assert.equal(gridStepOff('ROW CENTRING 1440px s6 "x": 5 text(s) not centred on their row\'s icon / circle like the design: "a" 9px above the circle\'s middle (design 0px above) (allowed 6px)'), null, '5 texts, only 1 named');
  assert.equal(gridStepOff('HAIRLINE PLACE 390px s7 "x": the line along the section top is 9px OUTSIDE (in the next section) the edge, the design\'s 0px (allowed 4px)'), null);
  assert.equal(gridStepOff('SPACE GAP 1440px s1 "x": two parts too far apart'), null);
});

test('(a) a gridStep entry with the owner decision AND "pictureNoFault" accepts grid-step items up to one row (old code: all stayed open)', () => {
  const acc = acceptedFor([E('^(HERO TOP|SPACE GAP|SPACE BOTTOM|LINE LENGTH|HAIRLINE PLACE|ROW CENTRING|CARD PADDING|ACCORDION OPEN SPACE BOTTOM) 1440px ', { widths: [1440], pictureNoFault: true })], 'research-education');
  const items = Object.values(IT);
  const r = splitItems(items, acc);
  assert.deepEqual(r.open, [], `open: ${r.open.join('\n')}`);
  assert.equal(r.ok.length, items.length);
  assert.ok(r.ok.every((t) => /OWNER DECISION: GRID STEP [\d.]+px; owner 3 Dec 2026/.test(t)));
});

test('(a) PHASE 2: without "pictureNoFault" a gridStep entry accepts only up to HALF a row (owner 2a; old code: one whole row)', () => {
  const acc = acceptedFor([E('^(HERO TOP|SPACE GAP|SPACE BOTTOM|LINE LENGTH|HAIRLINE PLACE|ROW CENTRING|CARD PADDING|ACCORDION OPEN SPACE BOTTOM) 1440px ', { widths: [1440] })], 'research-education');
  const r = splitItems(Object.values(IT), acc);
  // LINE LENGTH 36px and the 27px card gap are more than half a row (24px): open, with the reason
  assert.deepEqual(r.open.map((t) => t.split(' (gridStep entry')[0]).sort(), [IT.length, IT.cardGap].sort());
  assert.ok(r.open.every((t) => /more than half a grid row \(one row only with "pictureNoFault": true after looking at the picture\) \(24px\)/.test(t)), r.open.join('\n'));
  assert.equal(r.ok.length, Object.values(IT).length - 2);
  assert.equal(gridStepLimit({ gridStep: true }), GRID_STEP_MAX_PX / 2);
  assert.equal(gridStepLimit({ gridStep: true, maxPx: 40 }), 20, 'half of the site\'s own row');
  assert.equal(gridStepLimit({ gridStep: true, maxPx: 40, pictureNoFault: true }), 40);
  assert.equal(ownerGridStepOk(IT.cardGap, E('.')), false);
  assert.equal(ownerGridStepOk(IT.cardGap, E('.', { pictureNoFault: true })), true);
});

test('(a) the narrow limits: no gridStep / no decision / too big / another kind / another width / maxPx', () => {
  const pat = '.'; const W = { widths: [1440, 390] };
  const keep = (entry, item) => assert.deepEqual(splitItems([item], acceptedFor([entry], 'research-education')).open.map((t) => t.split(' (gridStep entry')[0].split(' (accepted.json entry')[0]), [item]);
  keep({ ...E(pat, W), gridStep: undefined }, IT.gap); // a plain owner decision: only the site-font LINE BREAK, as before
  keep({ ...E(pat, W), ownerDecision: ' ' }, IT.gap);
  keep(E(pat, W), 'SPACE GAP 390px s2 "x": card gap (stacked, 334x387 at y66 -> next) design 18px, built 78px (+60px; allowed 8px)');
  keep(E(pat, { ...W, maxPx: 20 }), IT.cardGap); // 27px off, the row the builder wrote is 20px
  keep(E(pat, W), 'TEXT SIZE 1440px s1 "x": 1 text(s) more than 2px from the design\'s size: "a" 20px (design 16px)');
  keep(E(pat, W), 'LINE COLOUR 1440px s1 "x": 1 line(s) / divider(s) are rgba(250,250,248,1), the design\'s rgba(191,96,46,1)');
  keep(E(pat, W), 'CODE RULE: <style> in a code block reaches native blocks');
  keep(E(pat, W), 'SPACE TOP 1440px s2 "x": space above the first block design 80px, built 90px (+10px)');
  keep(E('^SPACE GAP ', { widths: [1440] }), IT.gap.replace('1440px', '390px'));
  assert.equal(ownerGridStepOk(IT.cardGap, E(pat, { maxPx: 999, pictureNoFault: true })), true, 'maxPx over the cap -> the cap');
  assert.equal(ownerGridStepOk('SPACE GAP 1440px s1 "x": "a" -> "b" design 10px, built 70px (+60px)', E(pat, { maxPx: 999, pictureNoFault: true })), false, `never more than ${GRID_STEP_MAX_PX}px`);
  // the reason is written on the open item
  const [o] = splitItems(['SPACE GAP 1440px s1 "x": "a" -> "b" design 10px, built 70px (+60px)'], acceptedFor([E(pat, W)], 'research-education')).open;
  assert.match(o, /60px off is more than half a grid row/);
});

// (b) the native study accordion of research-education
const NATIVE = [{ kind: 'accordion', styled: true, id: 'yui_1_123', texts: ['Healthy Aging & Chronic Conditions', 'In a randomized study of 78 people with knee osteoarthritis, PRP produced better symptom outcomes than saline injections.', 'A randomized study followed people with knee osteoarthritis for two years.'] }];
const LB = 'LINE BREAK 1440px s3 "Biologic Therapies": "In a randomized study of 78 people" breaks as "in a randomized study of 78 people with knee osteoarthritis prp produced better symptom / outcomes than saline injections", the design "in a randomized study of 78 people with knee osteoarthritis prp produced better / symptom outcomes than saline injections" [cause: a wider text (built 722px, design 708px)]';

test('(b) a LINE BREAK of a text inside a native accordion goes to the reviewer (old code: open)', () => {
  // design-match cuts a long item at 400 characters: the design quote then has no end (research-education 1440)
  const CUT = `${LB.slice(0, 330)} [cause: a wider text (built 722px, design 708px)]`;
  const r = nativeComponentSplit([LB, `ACCORDION OPEN ${LB}`, CUT], NATIVE);
  assert.equal(r.judged.length, 3, r.open.join('\n'));
  // a text outside the accordion stays open
  const out = LB.replaceAll('In a randomized study of 78 people', 'PRP concentrates platelets from yo');
  assert.deepEqual(nativeComponentSplit([out], NATIVE).open, [out]);
});

test('(b) CARD PADDING names the card texts, so a card holding only accordion text goes to the reviewer', () => {
  const T = (text, t, b) => ({ k: text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 60), text: text.slice(0, 40), t, b, l: 120, r: 600, n: 1 });
  const card = (t, b) => ({ l: 100, r: 700, t, b });
  const sec = (cards, texts) => ({ h: 900, cards, texts, icons: [], lines: [], links: [], photos: [], circles: [], boxes: cards });
  const d = sec([card(100, 300)], [T('In a randomized study of 78 people with knee', 122, 278)]);
  const b = sec([card(100, 700)], [T('In a randomized study of 78 people with knee', 324, 400)]);
  const items = cardPaddingItems(d, b, 's3 "Biologic Therapies"', 1440);
  assert.ok(items.length >= 1, 'the padding fault is found');
  assert.ok(items.every((t) => /card text\(s\): "In a randomized study of 78 people"/.test(t)), items.join('\n'));
  const r = nativeComponentSplit(items, NATIVE);
  assert.equal(r.judged.length, items.length, r.open.join('\n'));
  // the same card with a text OUTSIDE the accordion stays open
  const b2 = sec([card(100, 700)], [T('PRP concentrates platelets from your own', 324, 400)]);
  const d2 = sec([card(100, 300)], [T('PRP concentrates platelets from your own', 122, 278)]);
  assert.equal(nativeComponentSplit(cardPaddingItems(d2, b2, 's3 "x"', 1440), NATIVE).judged.length, 0);
});

test('(c) a link drawn with only a border-bottom is an underline, also blockified inside a grid box (headless Chrome)', async () => {
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright-core');
  const PAGE = `<html><body style="margin:0;font:16px sans-serif"><main><section style="padding:40px">
    <div style="display:grid;grid-template-columns:auto 1fr auto;gap:36px"><span>i</span><p>These selected studies highlight encouraging findings.</p>
      <a href="/fda" style="display:inline-flex;gap:10px;border-bottom:1px solid currentColor;padding-bottom:3px;text-decoration:none">FDA and Regulatory Information</a></div>
    <p><a href="/b" style="display:block;width:240px;border:1px solid #000;padding:12px;text-decoration:none">Book a Consultation Now</a></p>
  </section></main></body></html>`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await p.setContent(PAGE);
    const { sections } = await p.evaluate(measureSections, { built: false });
    const fda = sections[0].links.find((l) => /fda/i.test(l.text));
    assert.equal(fda?.ul, true, `the border-bottom line is an underline (old code: false) ${JSON.stringify(fda)}`);
    const box = sections[0].links.find((l) => /book/i.test(l.text));
    assert.equal(box?.ul, false, 'a box border (all four sides, display block) is not an underline');
  } finally { await browser.close(); }
});
