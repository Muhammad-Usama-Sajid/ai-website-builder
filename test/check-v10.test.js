// CHECK VERSION 10 (owner's plan, 14 Dec 2026, knowledge/PLAN.md steps 2 + 7): design-number compares are NOTES on a
// v10 site and stay blocking on v8 / v9 sites; the priority table; the phone card text room; thin lines; the work list.
// Each test fails on the v9 tool (no v10-rules.mjs, no version option, every item open).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v10Split, workList, priorityOf, PRIORITY_TABLE, isDesignNumberItem } from '../squarespace/v10-rules.mjs';
import { blockingFault, testRecordRefusal } from '../scripts/grid-design.mjs';
import { phoneTextFaults } from '../scripts/design-grid-match.mjs';
import { CHECK_VERSION, JUDGES } from '../squarespace/check-version.mjs';
import { measureCall, setThinShapes } from '../squarespace/quick-measure.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STRICT_GAP = 'ORIGINAL STRICT 390px s1 GAP above text "support for every stage": design 2px, built 24px (under half a built step: 18px)';
const STRICT_PLACE = 'ORIGINAL STRICT 1440px s1 PLACE button "book a free consultation": design x 140, built x 0 (under half a built step: 28px)';
const SPACE_GAP = 'SPACE GAP 1440px s4 "Ancient Wisdom": card gap (stacked) design 24px, built 37px (+13px; allowed 8px)';
const MISSING = 'ORIGINAL STRICT 390px s1 MISSING shape 230x73 at 40,894: in the approved design, not in the built page';
const BOX_EDGE = 'LOOK 360px box-edge 40px ""Licensed in Massachusetts" sits across its box\'s edge" [901281 on 963492]';
const BUTTONS_APART = 'ORIGINAL STRICT 1440px s1 BASIC BUTTONS APART button "work with us" + button "book a call": side by side 14px apart in the design, not on one line here';

test('v10 is judged (the tool is on v11 since 14 Dec); v8 and v9 sites are still judged', () => {
  assert.ok(CHECK_VERSION >= 10);
  assert.ok([8, 9, 10].every((v) => JUDGES.includes(v)));
});

test('finish gate: a design-number compare is a NOTE on v10 and stays OPEN on v9 / v8', () => {
  const items = [STRICT_GAP, STRICT_PLACE, SPACE_GAP, MISSING, BOX_EDGE, BUTTONS_APART];
  const v10 = v10Split(items, { version: 10 });
  assert.deepEqual(v10.notes, [STRICT_GAP, STRICT_PLACE, SPACE_GAP]);
  assert.deepEqual(v10.open, [MISSING, BOX_EDGE, BUTTONS_APART], 'missing parts, box-edge and the button pair still block');
  for (const v of [8, 9]) { const old = v10Split(items, { version: v }); assert.equal(old.open.length, 6); assert.equal(old.notes.length, 0); }
});

test('the priority table: owner rule > the design\'s number > the tool\'s default', () => {
  assert.deepEqual(PRIORITY_TABLE.map((p) => p.who), ['owner rule', 'the design\'s number', 'the tool\'s default']);
  assert.equal(priorityOf(BOX_EDGE), 1);
  assert.equal(priorityOf(SPACE_GAP), 2);
  assert.ok(isDesignNumberItem(`~ ${STRICT_GAP}`));
});

test('test-build gate: PLACE and phone gaps block on v9 and are notes on v10 (orla\'s stops)', () => {
  const place = '- FAULT DESIGN 1440px s1 PLACE picture "book": design x 850, grid x 892 (42px, limit 40)';
  const phoneGap = '- FAULT DESIGN 390px s2 GAP above button "join": design 30px, grid 126px (x)';
  const boxEdge = '- FAULT DESIGN 390px LOOK 390px box-edge 2px "a text" [1 on 2]';
  assert.equal(blockingFault(place), 'PLACE');
  assert.equal(blockingFault(place, { version: 9 }), 'PLACE');
  assert.equal(blockingFault(place, { version: 10 }), null);
  assert.equal(blockingFault(phoneGap, { version: 9 }), 'PHONE GAP');
  assert.equal(blockingFault(phoneGap, { version: 10 }), null);
  assert.equal(blockingFault(boxEdge, { version: 10 }), 'LOOK box-edge', 'an eye fault still blocks on v10');
  const rec = { byKind: { PLACE: { count: 1, why: [place.slice(8)] } } };
  assert.match(testRecordRefusal(rec, { version: 9 }) ?? '', /1 blocking fault/);
  assert.equal(testRecordRefusal(rec, { version: 10 }), null);
});

test('phone TEXT NARROW in a card: v10 counts the room one column inside the card edge (Q-PHONE-TEXT-IN-CARD)', () => {
  const card = { kind: 'shape', x: 20, y: 50, w: 350, h: 200 };
  const b = { kind: 'text', x: 60, y: 100, w: 270, h: 40, lines: 3 };
  const gs = { w: 390, inner: { l: 20, r: 370 }, step: { col: 40 }, els: [card, b] };
  const pairs = [[{ kind: 'text', text: 'Story Submission', lines: 1 }, b]];
  assert.equal(phoneTextFaults(gs, pairs, '390px s1', 390, { version: 9 }).length, 1, 'v9: room up to the card edge = a fault');
  assert.equal(phoneTextFaults(gs, pairs, '390px s1', 390, { version: 10 }).length, 0, 'v10: one column in = no fault');
});

test('thin line shapes count in phone-space on v10 (Q-CONTACT-PHONE 1): measure + quick.mjs pass it', () => {
  const qm = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick-measure.mjs'), 'utf8');
  assert.match(qm, /const thinShapes = !!arguments\[0\]\?\.thinShapes/);
  assert.match(qm, /\.\.\.thin\.filter\(/);
  const q = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(q, /setThinShapes\(await thinFor\(/);
  assert.ok(!measureCall({ watch: [] }).includes('"thinShapes":true'));
  setThinShapes(true); assert.ok(measureCall({ watch: [] }).includes('"thinShapes":true'), 'a v10 run sends it'); setThinShapes(false);
});

test('the WORK LIST: biggest first, 15 first, the rest counted', () => {
  const small = Array.from({ length: 18 }, (_, i) => `LOOK 1440px block-gap ${i}px "a" over "b"`);
  const wl = workList([...small, MISSING, 'LINK broken (HTTP 404): "x" -> /y']);
  assert.equal(wl.first.length, 15);
  assert.equal(wl.rest, 5);
  assert.ok([MISSING, 'LINK broken (HTTP 404): "x" -> /y'].includes(wl.first[0]), 'a missing part / broken link comes first');
});

test('the finish gate uses the split and writes notes + the work list', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'finish-page.mjs'), 'utf8');
  assert.match(src, /v10Split\(v11Filter\(native\.open, \{ version: ver \}\), \{ version: ver \}\)/); // v11: the v11-only kinds are taken out first
  assert.match(src, /notes: v10\.notes, notesCount/);
  assert.match(src, /## WORK LIST/);
});
