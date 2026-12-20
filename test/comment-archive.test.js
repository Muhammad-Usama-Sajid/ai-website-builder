// THE CARD'S COMMENT LIMIT (owner, 11 Dec 2026: "message limit reaches, I can't post new comments; very raw comments
// not needed"). Before: the board refused the OWNER at 300 comments while the tool's scripts wrote past it. These tests
// fail on the old code (no comment-archive.js; addComment refused at 300). Neutral made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { archivePlan, archiveComments, keepOnCard, roomForComment, COMMENT_LIMIT } from '../server/comment-archive.js';

const tool = (i) => ({ id: `t${i}`, at: `2026-01-01T00:00:${String(i % 60).padStart(2, '0')}Z`, text: `Design of page-${i} made again from its list` });
const card = (n, extra = []) => ({ id: 'card1', comments: [...Array.from({ length: n }, (_, i) => tool(i)), ...extra] });

test('kept on the card: the owner, the client\'s Trello words, questions / stops / approvals / OK lines', () => {
  assert.equal(keepOnCard({ text: 'anything', by: 'owner' }), true);
  assert.equal(keepOnCard({ text: 'Trello comment (client, 2026-01-01): new photo please' }), true);
  for (const t of ['QUESTION Q-AB-1: which colour?', 'STOPPED at home (stage failed)', 'HOME IS BUILT - READY FOR YOUR APPROVAL', 'OK PUBLISH given']) assert.equal(keepOnCard({ text: t }), true, t);
  assert.equal(keepOnCard({ text: 'Design of home made again from its list' }), false);
  assert.equal(keepOnCard({ text: 'Started automatically (page home): build' }), false);
});

test('the plan moves only old routine lines; the newest stay; the order is kept', () => {
  const owner = { id: 'o1', text: 'my words', by: 'owner' };
  const c = [tool(1), owner, tool(2), { id: 'q', text: 'QUESTION Q-X-1' }, tool(3), tool(4)];
  const { keep, moved } = archivePlan(c, { recent: 2 });
  assert.deepEqual(moved.map((x) => x.id), ['t1', 't2']);
  assert.deepEqual(keep.map((x) => x.id), ['o1', 'q', 't3', 't4']);
});

test('archiving MOVES lines to the card\'s archive file (never deletes) and leaves one note', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-'));
  const job = card(50, [{ id: 'o', text: 'owner words', by: 'owner' }]);
  assert.equal(archiveComments(job, { dir, recent: 30, dry: true }), 21);
  assert.equal(job.comments.length, 51, 'dry changes nothing');
  assert.equal(archiveComments(job, { dir, recent: 30 }), 21);
  const lines = fs.readFileSync(path.join(dir, 'comments-archive.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 21); assert.equal(lines[0].id, 't0'); assert.ok(lines[0].archivedAt);
  assert.equal(job.comments.length, 51 - 21 + 1);
  assert.ok(job.comments.some((x) => x.by === 'owner'));
  assert.match(job.comments.at(-1).text, /21 old tool comments moved to the archive/);
});

test('a full card makes room; the OWNER is never refused, even when nothing can move', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-'));
  const full = card(COMMENT_LIMIT + 10);
  assert.equal(roomForComment(full, { byOwner: false, dir }), true, 'old routine lines moved, room again');
  assert.ok(full.comments.length < COMMENT_LIMIT);
  const owners = { id: 'card2', comments: Array.from({ length: COMMENT_LIMIT }, (_, i) => ({ id: `o${i}`, text: 'x', by: 'owner' })) };
  assert.equal(roomForComment(owners, { byOwner: true, dir }), true);
  assert.equal(roomForComment(owners, { byOwner: false, dir }), false, 'a tool line on a card full of the owner\'s words: refused');
});

test('the board uses it: no plain refusal at 300 any more', () => {
  const src = fs.readFileSync(new URL('../server/board.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /if \(job\.comments\.length >= 300\) throw/);
  assert.match(src, /roomForComment\(job, \{ byOwner/);
});
