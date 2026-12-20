// The owner approves a delivery on HIS board; a new order gets one "work started" comment (owner, 1 Dec 2026:
// "move to Preview Ready when I approve on my own Trello"; "comment that the work is started ... no more updates").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { requestReview, approveDelivery, deliveryApproved, approvedCommand, partnerPushAllowed, startedCommentFor } from '../server/delivery-approval.js';
import { promptFor } from '../scripts/auto-work.mjs';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');

test('nothing is approved until the OWNER approves after the request', () => {
  const job = { id: 'c1' };
  assert.equal(approveDelivery(job), false, 'no request: a move to Done approves nothing');
  assert.equal(deliveryApproved(job), false);
  requestReview(job, { argv: ['--site', 'https://x'], site: 'https://x' }, new Date('2026-12-01T10:00:00Z'));
  assert.equal(deliveryApproved(job), false);
  assert.equal(approveDelivery(job, 'owner (board)', new Date('2026-12-01T11:00:00Z')), true);
  assert.equal(deliveryApproved(job), true);
  assert.equal(approveDelivery(job), false, 'only once');
  assert.equal(approvedCommand(job), 'node scripts/deliver-site.mjs c1 --approved');
  // a NEW request (the site changed again) needs a NEW approval
  requestReview(job, { argv: [] }, new Date('2026-12-01T12:00:00Z'));
  assert.equal(deliveryApproved(job), false);
});

test('the Trello sync never tells the partner about a NEW site by itself; revisions close as before', () => {
  assert.equal(partnerPushAllowed({ id: 'c1' }, { revision: true }).ok, true);
  assert.equal(partnerPushAllowed({ id: 'c1' }).ok, false, 'a card moved to Done by a script: nothing to the partner');
  const waiting = { id: 'c1', deliveryReview: { requestedAt: '2026-12-01T10:00:00Z' } };
  assert.equal(partnerPushAllowed(waiting).ok, false);
  const sent = { id: 'c1', deliveryReview: { requestedAt: '2026-12-01T10:00:00Z', approvedAt: '2026-12-01T11:00:00Z', deliveredAt: '2026-12-01T11:05:00Z' } };
  assert.equal(partnerPushAllowed(sent).ok, false, 'no second, generic comment after the delivery message');
  assert.match(read('../scripts/trello-sync.mjs'), /partnerPushAllowed\(job, \{ revision \}\)/);
});

test('deliver-site.mjs: step 1 asks the owner (card to Review, nothing to the partner); step 2 needs his approval', () => {
  const src = read('../scripts/deliver-site.mjs');
  const review = src.indexOf("job.listId = 'review'"); const trello = src.indexOf('await comment(trelloCard, message)');
  assert.ok(review > 0 && trello > review, 'the review step ends (process.exit) before the Trello post');
  assert.match(src.slice(review, trello), /process\.exit\(0\)/);
  assert.match(src, /if \(approved && !deliveryApproved\(job\)\)/);
  assert.match(src, /NOT SENT: the owner has not approved/);
  assert.ok(src.indexOf('NOT SENT: the owner has not approved') < src.indexOf('// 1. password'), 'refused before anything else');
  // only the board's own move approves (scripts never call moveJob)
  assert.match(read('../server/board.js'), /if \(list\.role === 'done'\) approveDelivery\(job\)/);
  assert.match(read('../server/index.js'), /DELIVER \(OWNER APPROVED\)/);
});

test('a new ORDER gets one "work started" comment from the sync; a revision or a second run does not', () => {
  const config = { startedComment: 'Thank you, we have started.', workLists: ['Urgent', 'Todo', 'Revision'] };
  assert.equal(startedCommentFor('Todo', config, {}), true);
  assert.equal(startedCommentFor('Urgent', config, {}), true);
  assert.equal(startedCommentFor('Revision', config, {}), false);
  assert.equal(startedCommentFor('Awaiting Info', config, {}), false);
  assert.equal(startedCommentFor('Todo', config, { startedPosted: '2026-12-01T10:00' }), false);
  assert.equal(startedCommentFor('Todo', { ...config, startedComment: '' }, {}), false);
  assert.match(read('../scripts/trello-sync.mjs'), /startedCommentFor\(card\.list, config, st\)/);
});

test('the worker is told: styles first with a backup, header + footer + publish at the end, approval before the partner', () => {
  const p = promptFor({ text: 'NEW TODO: "X" -> our card c1' });
  assert.match(p, /SITE STYLES FIRST/);
  assert.match(p, /site-backup\.mjs/);
  assert.match(p, /HEADER and FOOTER and the\s+pages PUBLISHED/);
  assert.match(p, /READY FOR YOUR APPROVAL/);
  assert.match(p, /NEVER move a new-site card to Done\s+yourself/);
  assert.match(p, /deliver-site\.mjs <id> --approved/);
  assert.match(p, /ONE message on the partner's card/);
  assert.doesNotMatch(p, /PREVIEW GOES TO THE PARTNER AT ONCE \(owner/);
});

// Owner, 1 Dec 2026 evening: "that rule is for the initial design to approve the build" - his approvals are for the
// DESIGNS; once approved, the build goes through ALL pages without stopping (no "built Home" approval).
test('the BUILD goes through all approved pages without stopping for a built-Home approval', async () => {
  const { BUILD_CHAIN } = await import('../server/latest-method.js');
  assert.match(BUILD_CHAIN, /ALL approved pages straight through WITHOUT STOPPING/);
  assert.doesNotMatch(BUILD_CHAIN, /home-built.mjs|and STOP|BUILD THE OTHER PAGES line/);
  assert.match(BUILD_CHAIN, /SEPARATE review/);
  const p = promptFor({ text: 'BUILD: "X" (card c1) -> 8 approved pages' });
  assert.match(p, /THE BUILD GOES THROUGH ALL PAGES[\s\S]*WITHOUT STOPPING for an approval/);
  assert.doesNotMatch(p, /Build NO other page before a line BUILD THE|home-built.mjs/);
  assert.ok(!fs.existsSync(new URL('../scripts/home-built.mjs', import.meta.url)), 'the old Home stop is archived');
});

test('OK FAULTS: a page under his comment does not stop the delivery, the others still do (17 Dec 2026)', async () => {
  const { deliveryBlockers } = await import('../server/delivery-approval.js');
  const { faultsApproval } = await import('../squarespace/approvals.mjs');
  const ok = (comments) => (p) => faultsApproval(comments, p);
  assert.deepEqual(deliveryBlockers(['home', 'about'], ok([{ id: 'c1', by: 'owner', text: 'OK FAULTS all' }])), []);
  assert.deepEqual(deliveryBlockers(['home', 'about'], ok([{ id: 'c2', by: 'owner', text: 'OK FAULTS home' }])), ['about']);
  assert.deepEqual(deliveryBlockers(['home'], ok([{ id: 'c3', text: 'OK FAULTS all' }])), ['home']);
});
