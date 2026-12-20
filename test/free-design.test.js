import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approveFreeDesign } from '../server/free-design.js';
import { roleList } from '../server/lists.js';

const card = (design) => ({ id: 't1', listId: 'review', status: 'new', comments: [], design });

test('approving a free design records it, moves the card to Building and asks Claude to build', () => {
  const job = card({ free: true, freePages: ['home', 'about', 'contact'], approved: false });
  approveFreeDesign(job, 'owner (board)', new Date('2026-11-28T19:00:00Z'));
  assert.equal(job.design.approved, true);
  assert.equal(job.design.approvedAt, '2026-11-28T19:00:00.000Z');
  assert.equal(job.design.approvedBy, 'owner (board)');
  assert.equal(job.design.buildRequestedAt, '2026-11-28T19:00:00.000Z');
  assert.equal(job.listId, roleList('building')?.id ?? 'review');
  assert.equal(job.status, 'new', 'a free design has no AI copy: the status must not become review/building');
  assert.equal(job.comments.length, 1);
  assert.match(job.comments[0].text, /approved on the board \(3 pages\)/);
});

test('a card without a free design, without pages, or already approved cannot be approved', () => {
  assert.throws(() => approveFreeDesign(card(null)), /no free design/);
  assert.throws(() => approveFreeDesign(card({ free: false, freePages: ['home'] })), /no free design/);
  assert.throws(() => approveFreeDesign(card({ free: true, freePages: [] })), /No designed pages/);
  assert.throws(() => approveFreeDesign(card({ free: true, freePages: ['home'], approved: true })), /already approved/);
});
