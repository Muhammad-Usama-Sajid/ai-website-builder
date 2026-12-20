// THE OWNER'S WORDS IN THE TOOL CHAT COUNT AS HIS CARD COMMENT (owner, tool chat, 19 Dec 2026: "if I tell you here, I
// do not need to say it on the card"; "do all this, then publish both websites"). Fails on the old code (no
// scripts/owner-said.mjs; recentOk ignored validUntil, so an OK PUBLISH for later expired after 24 hours).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ownerSaidComment, MAX_DAYS } from '../scripts/owner-said.mjs';
import { recentOk } from '../squarespace/hard-rules.mjs';
import { boardComment, oksOf } from '../squarespace/approvals.mjs';

const now = new Date('2026-12-19T19:00:00Z');

test('a chat OK becomes the owner\'s comment with his words; checks read it', () => {
  const { comment } = ownerSaidComment({ ok: 'OK CODE stats bars', words: 'make them with code blocks, with animation', now, id: 'x1' });
  assert.equal(comment.by, 'owner'); assert.equal(comment.from, 'chat'); assert.match(comment.said, /code blocks/);
  assert.ok(boardComment(comment)); assert.equal(oksOf(comment.text, 'CODE')[0].what, 'stats bars');
  assert.match(ownerSaidComment({ ok: 'please publish', words: 'x', now }).error, /must start with "OK/);
  assert.match(ownerSaidComment({ ok: 'OK PUBLISH menu', words: '', now }).error, /--words/);
  assert.match(ownerSaidComment({ ok: 'OK PUBLISH menu', words: 'x', days: MAX_DAYS + 1, now }).error, /--days/);
});

test('OK PUBLISH for later: valid --days days, not only 24 hours; never more than 7 days', () => {
  const { comment } = ownerSaidComment({ ok: 'OK PUBLISH northwind2 menu', words: 'do all this, then publish both websites', days: 5, now, id: 'p1' });
  const day3 = Date.parse('2026-12-22T19:00:00Z'); const day6 = Date.parse('2026-12-25T19:00:00Z');
  assert.ok(recentOk([comment], 'PUBLISH', { now: day3 }), 'valid on day 3');
  assert.equal(recentOk([comment], 'PUBLISH', { now: day6 }), null, 'expired after 5 days');
  const plain = { ...comment, validUntil: undefined };
  assert.equal(recentOk([plain], 'PUBLISH', { now: day3 }), null, 'without validUntil: 24 hours as before');
  const forged = { ...comment, validUntil: '2027-03-01T00:00:00Z' };
  assert.equal(recentOk([forged], 'PUBLISH', { now: day6 }), null, 'a window longer than 7 days is never read');
});

test('a worker session can never run owner-said.mjs (its PreToolUse hook refuses it)', async () => {
  const { ownerWordsRef } = await import('../scripts/worker-hooks/no-archive.mjs');
  assert.ok(ownerWordsRef(JSON.stringify({ command: 'node scripts/owner-said.mjs mx1 "OK PUBLISH menu" --words x' })));
  assert.equal(ownerWordsRef(JSON.stringify({ command: 'node scripts/auto-work.mjs --dry' })), false);
});
