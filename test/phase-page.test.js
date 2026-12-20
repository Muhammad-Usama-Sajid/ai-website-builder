// PLAN STEP 6 (15 Dec 2026): a fix round gets the phase 5 page + the look problems' tips; the look check prints each
// fault's problem and its tips. Proven by the step 5 trial (data/trials/step5): same fixes, fewer steps, 30% cheaper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { phaseOfLine, phasePage, tipsFor, checkTips, phaseBlock, FAULT_PROBLEM, problemOf } from '../scripts/phase-page.mjs';
import { promptFor } from '../scripts/auto-work.mjs';
import { PROBLEMS } from '../scripts/rule-ledger.mjs';

const ROUND = '- [ ] 2026-12-15T01:00 PAGE BUILD: "alexmorgan" (card mz489306c447) page services (round 2) -> fix the review faults in pages/finish/services-review.json (times UTC)';
const BUILD = '- [ ] 2026-12-15T01:00 PAGE BUILD: "x" (card y) page home -> build the page (times UTC)';
const REVIEW = '- [ ] 2026-12-15T01:00 PAGE REVIEW: "x" (card y) page home (times UTC)';

test('a fix round is phase 5, a review phase 6; a first build gets no phase page (not proven there yet)', () => {
  assert.equal(phaseOfLine(ROUND), 5);
  assert.equal(phaseOfLine(REVIEW), 6);
  assert.equal(phaseOfLine(BUILD), null);
});

test('the worker prompt of a fix round carries the phase 5 page and the look tips (the old prompt did not)', () => {
  const p = promptFor({ card: 'mz489306c447', text: ROUND });
  assert.match(p, /THE PHASE WAY/);
  assert.match(p, /# PHASE 5: look \+ fix in place/);
  assert.match(p, /Next phase after this: 6 review \(separate\)/);
  assert.match(p, /- \[spacing\] \(/);
  assert.doesNotMatch(promptFor({ card: 'y', text: BUILD }), /THE PHASE WAY/);
});

test('the worker prompt of a review carries the phase 6 page and the review tips (trial 15 Dec; the old prompt did not)', () => {
  const p = promptFor({ card: 'y', text: REVIEW });
  assert.match(p, /this line is PHASE 6, the separate review/);
  assert.match(p, /# PHASE 6: review/);
  assert.match(p, /REVIEW PROBLEMS: spacing, alignment/);
  assert.doesNotMatch(p, /PHASE 5, look/);
});

test('the phase page holds the book rules of phase 5 and of every phase', () => {
  const page = phasePage(5);
  assert.ok(page.split('\n').filter((l) => /^- [A-Z]\d+ \[/.test(l)).length >= 20, 'phase 5 has its rules');
});

test('every look fault type has a problem word of the book', () => {
  const src = fs.readFileSync(new URL('../squarespace/quick-measure.mjs', import.meta.url), 'utf8') + fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  const types = new Set([...src.matchAll(/type: ?'([a-z]+(?:-[a-z]+)+|spill|overlap)'/g)].map((m) => m[1]));
  for (const t of types) assert.ok(FAULT_PROBLEM[t], `look fault type "${t}" has no problem word in scripts/phase-page.mjs FAULT_PROBLEM`);
  for (const v of Object.values(FAULT_PROBLEM)) assert.ok(PROBLEMS.includes(v), `${v} is a book problem word`);
  assert.equal(problemOf('unknown-kind'), 'check');
});

test('the look check prints the problems of its faults and the tips for them', () => {
  const ledger = { 'a.md': {} }; const text = '- a tip about gaps between blocks\n';
  const read = () => text; // a file with no marks gives no tips
  const out = checkTips(['overlap', 'spill', 'overlap']);
  assert.match(out, /^PROBLEMS: spacing, button /);
  assert.match(out, /TIPS \(from the book\):/);
  assert.equal(checkTips([]), '');
  assert.deepEqual(tipsFor(['spacing'], 5, { ledger, read }), []);
  const q = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(q, /async function cmdCheck[\s\S]{0,900}checkTips\(/, 'quick.mjs check prints the tips');
});
