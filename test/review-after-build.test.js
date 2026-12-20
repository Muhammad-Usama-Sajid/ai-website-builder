// 16 Dec 2026 (owner "whats the northwind progress now"): the PAGE REVIEW lines of 3 Northwind pages were "LEFT FOR the build
// chain: the page is not built yet" in the morning. The builds finished in the evening, but the worker still read the old
// LEFT FOR note as "needs a look", so the reviews never started and 2 of 5 slots stood empty. A review left waiting goes
// on by itself when a LATER build line of its page is closed and no build line of that page is open.
// Every test here fails on the old code (no reviveReadyReviews).
import test from 'node:test';
import assert from 'node:assert/strict';
import { reviveReadyReviews, parseInbox, blockReason } from '../scripts/auto-work.mjs';

const C = 'mz9f2b3d909e';
const REVIEW = `2026-12-15T03:31 PAGE REVIEW: "Northwind Delta" (card ${C}) page research-profile -> SEPARATE REVIEW (not the builder): every section against the design (times UTC)`;
const BUILD = `2026-12-15T19:57 CONTINUE BUILD: "Northwind Delta" (card ${C}) page research-profile (fix round 2) -> fix items 1-8 (times UTC)`;
const NOW = new Date('2026-12-15T23:50:00Z');

test('a review LEFT FOR the build chain goes on as a fresh line once the later build line is closed', () => {
  const inbox = [
    `- [ ] ${REVIEW} -- claimed by auto-work 2026-12-15T04:59 (log x.log) -- LEFT FOR the research-profile build chain: the page is NOT built yet`,
    `- [x] ${BUILD} -- claimed by auto-work 2026-12-15T19:58 (log y.log)`,
  ].join('\n') + '\n';
  const out = reviveReadyReviews(inbox, { now: NOW });
  assert.ok(out, 'the review is written again');
  const lines = parseInbox(out);
  assert.equal(lines[0].open, false);
  assert.match(lines[0].text, /the review goes on in a new line/);
  const fresh = lines.at(-1);
  assert.equal(fresh.open, true); assert.equal(fresh.claimed, false);
  assert.equal(fresh.job, 'review'); assert.equal(fresh.page, 'research-profile'); assert.equal(fresh.card, C);
  assert.match(fresh.text, /^2026-12-15T23:50 PAGE REVIEW: /);
  assert.doesNotMatch(fresh.text, /LEFT FOR|claimed by/);
  // the fresh line is startable (the old one said "needs a look")
  const before = parseInbox(inbox);
  assert.match(blockReason(before[0], before) ?? '', /needs a look/);
  assert.equal(blockReason(fresh, lines, { faultsOk: () => true }), null);
});

test('an unclaimed review LEFT FOR a build line is revived the same way', () => {
  const inbox = `- [ ] ${REVIEW} -- LEFT FOR the CONTINUE BUILD line of 04:02: the page is not built yet\n- [x] ${BUILD}\n`;
  assert.ok(reviveReadyReviews(inbox, { now: NOW }));
});

test('not while a build line of the page is still open', () => {
  const inbox = `- [ ] ${REVIEW} -- LEFT FOR the build chain\n- [x] ${BUILD}\n- [ ] ${BUILD.replace('19:57', '21:00')}\n`;
  assert.equal(reviveReadyReviews(inbox, { now: NOW }), null);
});

test('not without a LATER closed build line, not for the owner, not beside another open review', () => {
  assert.equal(reviveReadyReviews(`- [x] ${BUILD}\n- [ ] ${REVIEW} -- LEFT FOR the build chain\n`, { now: NOW }), null);
  assert.equal(reviveReadyReviews(`- [ ] ${REVIEW} -- LEFT FOR owner: PAUSED until RESUME\n- [x] ${BUILD}\n`, { now: NOW }), null);
  assert.equal(reviveReadyReviews(`- [ ] ${REVIEW} -- LEFT FOR the build chain\n- [x] ${BUILD}\n- [ ] ${REVIEW.replace('03:31', '22:00')}\n`, { now: NOW }), null);
  // a review of ANOTHER page is not touched
  assert.equal(reviveReadyReviews(`- [ ] ${REVIEW.replace('research-profile', 'home')} -- LEFT FOR the build chain\n- [x] ${BUILD}\n`, { now: NOW }), null);
});
