// LINE BREAK is NOT_WAIVABLE; the ONE narrow exception (owner, 2 Dec 2026: "keep Squarespace's Fraunces"; its wider
// cut breaks 2 phone headings of the TEST SITE Quillmoor at other words, on the same number of lines): an
// accepted.json entry with "ownerDecision" accepts a LINE BREAK item only when the line count is the same AND
// design-match.mjs found the cause is the site font. Without ownerDecision, nothing changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitItems, acceptedFor, ownerLineBreakOk } from '../squarespace/finish-page.mjs';
import { lineBreakItems, lineBreakCause } from '../squarespace/design-match.mjs';

const FONT = 'LINE BREAK 390px s1 "Made to measure, for one house onl": "Made to measure, for one house onl" breaks as "made to / measure for one / house only", the design "made to measure / for one house / only" [cause: the site font (same size, spacing and font name; text 334px wide, design 330px)]';
const NARROW = FONT.replace(/\[cause: .*\]$/, '[cause: a narrower text (built 300px, design 330px)]');
const MORE_LINES = 'LINE BREAK 390px s1 "x": "x" breaks as "a / b / c", the design "a b / c" [cause: the site font (same size, spacing and font name; text 334px wide, design 330px)]';
const DECISION = { page: 'home', pattern: '^LINE BREAK 390px', reason: 'Squarespace Fraunces is wider than the design font', ownerDecision: "owner 2 Dec 2026: keep Squarespace's Fraunces" };

test('a site-font LINE BREAK on the same lines is accepted ONLY with the owner\'s decision (the old code kept it open)', () => {
  const r = splitItems([FONT], acceptedFor([DECISION], 'home'));
  assert.deepEqual(r.open, []);
  assert.equal(r.ok.length, 1); assert.match(r.ok[0], /OWNER DECISION: owner 2 Dec 2026: keep Squarespace's Fraunces/);
});

test('a LINE BREAK without ownerDecision still cannot be waived', () => {
  const { ownerDecision, ...plain } = DECISION;
  assert.deepEqual(splitItems([FONT], acceptedFor([plain], 'home')).open, [FONT]);
  assert.deepEqual(splitItems([FONT], acceptedFor([{ ...DECISION, ownerDecision: '  ' }], 'home')).open, [FONT]);
});

test('the owner decision never covers another cause, another line count, another kind of item or another page', () => {
  const acc = acceptedFor([{ ...DECISION, pattern: '.' }], 'home');
  assert.deepEqual(splitItems([NARROW], acc).open, [NARROW], 'a narrower text box is a builder fault');
  assert.deepEqual(splitItems([MORE_LINES], acc).open, [MORE_LINES], 'more lines = a WRAP matter');
  const wrap = 'WRAP 390px s1 "Made to measure": 4 lines, the design 3';
  assert.deepEqual(splitItems([wrap], acc).open, [wrap]);
  assert.deepEqual(splitItems([FONT], acceptedFor([DECISION], 'about')).open, [FONT]);
  assert.equal(ownerLineBreakOk(NARROW.replace(' [cause', ' [cause: the site font] [cause'), DECISION), false, 'only the cause at the end counts');
  // an entry without a pattern (an ownerNamedCoded note) never matches every item
  assert.deepEqual(splitItems(['LOOK 390px overlap'], acceptedFor([{ page: 'home', section: 2, ownerNamedCoded: 'owner 1 Dec' }], 'home')).open, ['LOOK 390px overlap']);
});

test('design-match names the cause: the site font only when size, spacing, font, weight and width match', () => {
  const T = (lw, more = {}) => ({ k: 'made to measure for one house only', text: 'Made to measure, for one house only.', t: 100, b: 220, l: 22, r: 340, n: 3, lw, fs: 44, ls: 0, ff: 'fraunces', fw: '400', cw: 330, ...more });
  const sec = (t) => ({ texts: [t], cards: [], icons: [], lines: [], links: [], photos: [] });
  const d = sec(T(['made to measure', 'for one house', 'only']));
  const b = sec(T(['made to', 'measure for one', 'house only'], { cw: 334 }));
  const it = lineBreakItems(d, b, 's1', 390);
  assert.equal(it.length, 1); assert.match(it[0], /\[cause: the site font /);
  assert.equal(ownerLineBreakOk(it[0], DECISION), true);
  assert.match(lineBreakCause(T([]), T([], { cw: 300 })), /^a narrower text/);
  assert.match(lineBreakCause(T([]), T([], { fs: 46.5 })), /^the size/);
  // PHASE 2 (3 Dec 2026): a size within the owner's 2px text tolerance is not the cause (old: 0.5px, so the gate's accepted
  // 2px text size blocked the site-font line break exception)
  assert.match(lineBreakCause(T([]), T([], { fs: 46 })), /^the site font/);
  assert.match(lineBreakCause(T([]), T([], { ls: 1 })), /^the letter spacing/);
  assert.match(lineBreakCause(T([]), T([], { ff: 'georgia' })), /^another font/);
  assert.equal(lineBreakCause({}, {}), 'not measured');
});
