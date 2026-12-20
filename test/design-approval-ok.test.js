// OWNER RULE 15 Dec 2026 (tool chat): "If I approve the design its mean its okay so you need to work on it as much as
// you can stopping right away is not the solution" -> "yes build this rule into the tool". Before, each difference to
// the approved design that a check could not accept needed its own board comment "OK ACCEPT <name>" (Northwind: about 20
// for 5 pages) and the page review waited for "OK FAULTS <page>": pages stood still for hours.
// Every test here fails on the old code.
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { designApproval } from '../squarespace/approvals.mjs';
import { approveExceptions, applyExceptions, acceptedLine, exceptionProblems } from '../squarespace/exceptions.mjs';
import { parseInbox, planBatch } from '../scripts/auto-work.mjs';
import { startQuestion } from '../server/start-questions.js';

const APPROVED = { design: { approved: true, approvedAt: '2026-12-15T01:37:45.625Z', approvedBy: 'owner (board)' } };
const ENTRY = { name: 'northwind-photo-frame', page: 'new-home', match: 's2 photo over a card', why: 'the approved design frames the photo', by: 'design' };

test('his design approval on the board is the OK; nothing else is', () => {
  assert.deepEqual(designApproval(APPROVED), { at: '2026-12-15T01:37:45.625Z' });
  assert.equal(designApproval({ design: { approved: true, approvedBy: 'a chat' } }), null, 'only the board approval counts');
  assert.equal(designApproval({ design: { approved: false, approvedBy: 'owner (board)' } }), null);
  assert.equal(designApproval({}), null);
});

test('a difference listed "by": "design" needs no OK ACCEPT comment when the design is approved', () => {
  assert.deepEqual(exceptionProblems([ENTRY]), []);
  const [e] = approveExceptions([ENTRY], [], { design: designApproval(APPROVED) });
  assert.equal(e.approved, true);
  const ex = applyExceptions(['FAULT s2 photo over a card (1440)', 'FAULT s3 text 4px off'], [e], { page: 'new-home' });
  assert.deepEqual(ex.kept, ['FAULT s3 text 4px off']);
  assert.match(acceptedLine(ex.accepted[0]), /^DESIGN-APPROVED DIFFERENCE "northwind-photo-frame" \(his design approval 2026-12-15\)/);
});

test('not before the design is approved, and never for an always-fail item', () => {
  const [e] = approveExceptions([ENTRY], [], { design: null });
  assert.equal(e.approved, false);
  const [w] = approveExceptions([{ ...ENTRY, match: 's2 hidden styling' }], [], { design: designApproval(APPROVED) });
  assert.deepEqual(applyExceptions(['FAULT s2 hidden styling on a block'], [w], { page: 'new-home' }).accepted, []);
  const noBy = { ...ENTRY }; delete noBy.by;
  assert.match(exceptionProblems([noBy])[0], /needs "commentId"/, 'an entry without "by": "design" still needs his comment');
});

test('the page review does not wait for OK FAULTS once the design is approved', () => {
  const line = '2026-12-15T05:06 PAGE REVIEW: "Northwind Delta" (card c1abc2def3gh) page collaboration (round 2) -> review (times UTC)';
  const lines = parseInbox(`# inbox\n- [ ] ${line}`);
  const base = { bootMs: 0, gateOpen: () => 40 };
  assert.equal(planBatch(lines, { max: 3, claims: { ...base, faultsOk: () => false } }).start.length, 0, 'no approval: waits');
  // the live claim: faultsOk = his OK FAULTS comment OR his design approval (auto-work.mjs liveClaims)
  assert.equal(planBatch(lines, { max: 3, claims: { ...base, faultsOk: () => !!designApproval(APPROVED) } }).start.length, 1);
  assert.ok(fs.readFileSync(new URL('../scripts/auto-work.mjs', import.meta.url), 'utf8').includes('|| !!designOk(id)),'), 'the live faultsOk reads his design approval');
});

test('the start question "OK FAULTS all" is not posted once the design is approved', () => {
  assert.equal(startQuestion({ comments: [], ...APPROVED }), null);
  assert.ok(startQuestion({ comments: [] }), 'still asked when there is no design approval');
});
