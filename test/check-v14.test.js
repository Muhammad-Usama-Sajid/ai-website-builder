// CHECK VERSION 14 (owner 19 Dec 2026, tool chat, after his own look at Northwind 2 and Brightleaf: "mostly spacing and
// alignment issues ... on the phone many spacing and alignment errors ... next time these issues must not come again").
// The test data = the two sites' live pages AS HE SAW THEM, measured on 19 Dec 2026 ~18:40 UTC before the fix lines
// changed them (squarespace/layout-facts.mjs -> test/fixtures/v14/*.json). Every rule FAILS on his finds there; the
// old checks (v13) did not see them (shown below on the same data); a well-made layout passes. No browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { V14_RULES, V14_KINDS, isV14, v14Faults, v14AtWidth, sectionGaps, drawnOnly } from '../squarespace/v14-rules.mjs';
import { phoneSpaceFaults } from '../squarespace/quick-compare.mjs';
import { CHECK_VERSION, JUDGES, VERSIONS } from '../squarespace/check-version.mjs';
import { FAULT_PROBLEM } from '../scripts/phase-page.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const facts = (name, w) => JSON.parse(fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'v14', `${name}.json`), 'utf8')).widths[w];
const found = (name, w, type, re) => v14Faults(facts(name, w)).filter((f) => f.type === type && re.test(f.text));

test('v14 is the tool\'s check version, judges v8-v14, has its fingerprint row, its rules and problem words', () => {
  assert.equal(CHECK_VERSION, 14); assert.deepEqual(JUDGES, [8, 9, 10, 11, 12, 13, 14]); assert.ok(isV14(14) && !isV14(13));
  assert.match(VERSIONS[14], /^[0-9a-f]{12}$/); assert.equal(V14_RULES.length, 7);
  for (const k of ['phone-gap', 'row-unequal', 'hero-place', 'centre-off', 'text-past', 'pair-gap', 'phone-indent', 'cut-off']) { assert.ok(V14_KINDS.test(k), k); assert.ok(FAULT_PROBLEM[k], `${k} has a problem word`); }
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(q, /V14_ON = v >= 14/, 'the look check turns v14 on for a v14 site');
  assert.ok(q.indexOf('v14AtWidth(list') > q.indexOf('breakOnlyAt1000(res'), 'v14 faults are added after the 1000 filter');
  const checks = fs.readFileSync(path.join(ROOT, 'knowledge', 'CHECKS.md'), 'utf8');
  assert.match(checks, new RegExp(`CHECK VERSION 14 \\(fingerprint ${VERSIONS[14]}\\)`));
});

test('(a) PHONE GAP: his phone finds fail (Northwind img13 Collaboration, Home; Brightleaf About img20, Book); the old phone-space did not see them', () => {
  assert.equal(found('northwind-collaboration', 390, 'phone-gap', /79px empty before the button "WAYS TO COLLABORATE"/).length, 1, 'img13');
  assert.equal(found('northwind-home', 390, 'phone-gap', /143px empty before the button "RESEARCH LIBRARY"/).length, 1);
  assert.equal(found('brightleaf-about', 390, 'phone-gap', /132px empty before the button "THE SERVICES"/).length, 1);
  assert.equal(found('brightleaf-book', 390, 'phone-gap', /empty before the button "OPEN THE CALENDAR"/).length, 1);
  assert.equal(found('brightleaf-bridal-parties', 390, 'phone-gap', /between the heading "Pick a date/).length, 1, 'heading and its text');
  // img11: the room under the words of a framed item far over the room above them
  assert.ok(found('northwind-collaboration', 390, 'phone-gap', /an item between two lines with 77px empty under its last part and 28px above/).length >= 1, 'img11');
  // img14: the book photo with an empty band under it, inside its card
  assert.equal(found('northwind-about', 390, 'phone-gap', /105px empty under a picture inside its card/).length, 1, 'img14');
  // THE OLD CHECK (v4 phone-space, one grid row unit; a card shape counts as content) on the same section: nothing
  const f = facts('northwind-about', 390); const s = f.sections.find((x) => x.n === 3); const g = s.grid;
  const iv = s.blocks.map((b) => [b.ink[1], b.ink[3]]).sort((x, y) => x[0] - y[0]); let end = s.box[1]; const old = [];
  for (const [t, b] of iv) { if (t > end) old.push({ px: t - end }); end = Math.max(end, b); }
  assert.ok(!phoneSpaceFaults(old, g.row + 2 * g.rowGap).some((x) => Math.abs(x.px - 105) <= 2), 'old: the card shape covered the band, no phone-space fault for it');
  assert.equal(sectionGaps(drawnOnly(f).sections[2]).some((x) => x.px === 105), true, 'v14: the card is only its two edges, the band is seen');
});

test('(b) UNEQUAL ROW: Brightleaf "Four rituals" (img5) 267/323/323/267px fails; the 3-photo rows too; tabs next to a search box are no row to centre', () => {
  assert.equal(found('brightleaf-home', 1440, 'row-unequal', /^section 4: 4 pictures in a row .*widths 267\/323\/323\/267px/).length, 1, 'img5');
  assert.equal(found('brightleaf-home', 1440, 'row-unequal', /3 pictures in a row .*widths 379\/434\/379px/).length, 2, 'two 3-photo rows');
  assert.deepEqual(found('northwind-research-library', 1440, 'row-unequal', /./), [], 'the 5 kind tabs share their line with the search box');
});

test('(c) HERO PLACE: Northwind Contact (img2) words at the content edge, Home photo not the right half; a right-half hero with words one column in passes', () => {
  assert.equal(found('northwind-contact', 1440, 'hero-place', /the hero words start at 120px, one grid column in is 171px/).length, 1, 'img2');
  assert.equal(found('northwind-home', 1440, 'hero-place', /its left edge at 826px, the page middle 720px/).length, 1);
  const good = { VW: 1440, header: 100, sections: [{ n: 1, box: [0, 0, 1440, 800], grid: { cols: [[120, 159], [170, 210], [221, 260]], colW: 39.4, gap: 11, L: 120, R: 1320 },
    blocks: [{ id: 'p', k: 'picture', ink: [720, 100, 1440, 800], box: [720, 100, 1440, 800], text: '' }, { id: 't', k: 'text', ink: [171, 350, 650, 550], box: [170, 340, 660, 560], align: 'start', head: true, text: 'Get in touch' }] }] };
  assert.deepEqual(v14Faults(good).filter((x) => x.type === 'hero-place'), []);
});

test('(d) CENTRED SECTION: Brightleaf button pairs off the centred heading fail (img10); a centred pair, step titles in a row and a 7px heading overhang pass; words past the page edge fail', () => {
  assert.equal(found('brightleaf-portfolio', 1440, 'centre-off', /2 buttons "BOOK \+ HOLD YOUR DATE" \+ "SEE THE SERVICES" on one line are 35px left/).length, 1, 'img10 kind');
  assert.equal(found('brightleaf-home', 1440, 'centre-off', /"BOOK NOW" \+ "BRIDAL PARTIES" on one line are 22px right/).length, 1);
  assert.deepEqual(found('brightleaf-bridal-parties', 1440, 'centre-off', /OPEN THE CALENDAR/), [], 'centred under HOW IT WORKS; the step titles are no centred heading');
  assert.deepEqual(found('brightleaf-about', 1024, 'centre-off', /./), [], 'a 7px italic overhang of the heading is within 8px');
  const past = { VW: 940, sections: [{ n: 1, box: [0, 0, 940, 600], grid: { cols: [[40, 70]], colW: 30, gap: 11, L: 40, R: 900 }, blocks: [{ id: 'x', k: 'text', col: [2, 26], ink: [-60, 300, 1000, 330], box: [40, 290, 900, 340], align: 'center', text: 'Everything comes to you' }] }] };
  assert.match(v14Faults(past).find((x) => x.type === 'text-past').text, /runs 60px past the page edge/, 'img10: the intro text ran out of the screen');
  assert.equal(v14AtWidth(v14Faults({ ...past, VW: 1000 }), 1000).length, 1, 'kept at 1000 (the line-break width)');
  assert.deepEqual(v14AtWidth([{ type: 'pair-gap' }], 1000), [], 'other v14 kinds are not judged at 1000');
});

test('(e) BUTTON PAIR: Northwind About 107px and Research Library 171px fail (img3: "2 grid blocks between the buttons"); card buttons each in their own card are no pair', () => {
  assert.equal(found('northwind-about', 1440, 'pair-gap', /107px between the buttons "VIEW MY CV" and "RESEARCH OUTPUTS" \(one empty grid column = 61px\)/).length, 1);
  assert.equal(found('northwind-research-library', 1440, 'pair-gap', /171px between the buttons "REQUEST ACCESS" and "COLLABORATE WITH US"/).length, 1);
  assert.deepEqual(found('northwind-home', 1440, 'pair-gap', /./), [], 'the hero pair 15px apart and S11 24px apart pass');
  assert.deepEqual(found('brightleaf-home', 1024, 'pair-gap', /LEARN MORE/), [], 'the 4 service cards each close with their own "Learn more"');
  // why D1 missed: it was only a FIXER after the first build (fit-short-texts.mjs), never a gate step
  const fp = fs.readFileSync(path.join(ROOT, 'squarespace', 'finish-page.mjs'), 'utf8');
  assert.doesNotMatch(fp, /fit-short-texts/, 'the gate has no D1 step of its own: v14 pair-gap in the look step is the gate check');
});

test('F5 PHONE INDENT + CUT: the Research Library card labels 44px in from the photo (img17) fail; a circle cut by its section fails', () => {
  assert.equal(found('northwind-research-library', 390, 'phone-indent', /"RESEARCH PAPER" starts 44px in from the left edge of the picture/).length, 1, 'img17');
  const cut = { VW: 390, sections: [{ n: 1, box: [0, 100, 390, 600], grid: null, blocks: [{ id: 'c', k: 'shape', ring: true, fill: true, ink: [150, 80, 240, 170], box: [150, 80, 240, 170], text: '' }] }] };
  assert.match(v14Faults(cut).find((x) => x.type === 'cut-off').text, /a circle cut 20px by the section's top edge/, 'img16 kind');
});

test('a well-made phone page passes: even gaps, a balanced card, the label lined up with its photo', () => {
  const b = (id, k, T, B, extra = {}) => ({ id, k, ink: [24, T, 366, B], box: [24, T, 366, B], text: id, ...extra });
  const good = { VW: 390, sections: [{ n: 1, box: [0, 0, 390, 900], grid: { cols: [[24, 57]], colW: 33, gap: 11, L: 24, R: 366, row: 24, rowGap: 11 }, blocks: [
    b('h', 'text', 40, 100, { head: true }), b('t', 'text', 130, 200), b('btn', 'button', 232, 280),
    b('card', 'shape', 320, 560), b('p', 'picture', 344, 480), b('lab', 'text', 500, 530), b('t2', 'text', 590, 640)] }] };
  good.sections[0].blocks.find((x) => x.id === 'p').ink = [48, 344, 342, 480]; good.sections[0].blocks.find((x) => x.id === 'lab').ink = [48, 500, 200, 530];
  assert.deepEqual(v14Faults(good), []);
});
