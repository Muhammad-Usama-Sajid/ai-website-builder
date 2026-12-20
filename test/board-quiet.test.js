// A QUIET BOARD (owner, 8 Dec 2026, for the whole tool): "I don't need these baseless messages on my board, only
// necessary ones and any question from you". Routine tool lines (EDITOR FOR ONE TASK, "Design of ... made") went on
// every card; now they go to the client's activity log and only what he must see or answer reaches the card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { boardWorthy, logInstead, activityLog } from '../squarespace/board-quiet.mjs';
import { writeCardComment } from '../squarespace/stop-tell.mjs';
import { cardComment } from '../squarespace/fast-methods.mjs';

test('routine lines are not for the board', () => {
  for (const t of ['EDITOR FOR ONE TASK: zz-layout-samples, add one form block in section 3: the page data failed after no tries',
    'Design of masshealth-v2 made again from its changed block list (desktop and phone pictures under Design on this card); 0 design faults.',
    'Long job: part 2 continues automatically', 'LOOK at the first copies of the units']) assert.equal(boardWorthy(t), false, t);
});

test('what he must see or answer stays on the board', () => {
  for (const t of ['QUESTION q1 (home): the grid page cannot draw a map block', 'STOPPED (sign-in lost): ...', 'SAVE QUEUE STOPPED (time limit): ...',
    'QUICK FULL TEST FAILED (practice site): ...', 'BUILD FAILED - the live check found 2 item(s)', 'NEEDS A LOOK: the automatic worker stopped',
    'NOT BUILT AGAIN BY ITSELF: Home', 'Home: the build stopped (x); NOT tried again by itself', 'DAILY SUMMARY 2026-12-08', 'Got your comment. Claude is reading it',
    'Tool fix committed (d217eb1), Wellness can resume', 'The script font waits for your board OK: "OK CSS font: Great Vibes"', 'DELIVERED to the partner',
    'BLOCKED: the automatic add-to-cart test (Shopify bot check), the second time',
    'ALARM (automatic worker): open work but nothing running for 15 min. 13 open line(s), nothing running.']) assert.equal(boardWorthy(t), true, t);
});

test('the tool writers log a routine line instead of posting it; a stop is still posted', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'quiet-'));
  const dir = path.join(data, 'clients'); fs.mkdirSync(path.join(dir, 'c1'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'c1', 'job.json'), JSON.stringify({ comments: [] }));
  const comments = () => JSON.parse(fs.readFileSync(path.join(dir, 'c1', 'job.json'), 'utf8')).comments;
  assert.equal(writeCardComment('c1', 'EDITOR FOR ONE TASK: x', { data }), false);
  assert.equal(cardComment('c1', 'Design of home made from its block list', { dir }), false);
  assert.equal(comments().length, 0);
  assert.equal(fs.readFileSync(activityLog(dir, 'c1'), 'utf8').trim().split('\n').length, 2);
  assert.equal(writeCardComment('c1', 'STOPPED (sign-in lost): the site answered 401', { data }), true);
  assert.equal(cardComment('c1', 'QUESTION q2: which colours?', { dir }), true);
  assert.equal(comments().length, 2);
  assert.equal(logInstead(dir, 'c1', 'x'), false);
});

test('8 Dec 2026: approvals, client / partner messages and owner lines are NEVER hidden by the quiet board', () => {
  // every approval word the tool knows, and lines that ask for or report an approval
  for (const t of ['Map waits: please write here: OK SCRIPT wrkhrd-pt-map', 'needs OK SWITCH QUICK_FORCE on the card', 'OK WAIVER map.embed needed',
    'Bloom: OK BLOOM needed', 'OK ACCEPT home spacing', 'OK ROUND 3 home', 'The design is ready for your approval', 'Waits for the owner: the empty page',
    'approved by the owner (comment mx1)']) assert.equal(boardWorthy(t), true, t);
  // client / partner messages relayed to the card
  for (const t of ['Trello comment (abdulmoiz30, 2026-12-03 17:10): please change the menu', 'New card from Trello (list "Revision"): 3 comments',
    'New files/links from Trello: logo.png', 'The client wrote: can we move the map?', "Partner's message: the client paid"]) assert.equal(boardWorthy(t), true, t);
  // whoever wrote it: an owner / client / partner line always reaches the board, whatever it says
  for (const from of ['owner', 'board', 'client', 'partner', 'Trello']) assert.equal(boardWorthy('thanks', { from }), true, from);
  assert.equal(boardWorthy('thanks', { from: 'tool' }), false);
  // the routes that carry them do not go through the filter at all: the Trello sync and the board's own comment box
  const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  for (const f of ['scripts/trello-sync.mjs', 'server/index.js', 'server/store.js']) {
    const src = fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), 'utf8') : '';
    assert.doesNotMatch(src, /board-quiet|boardWorthy/, `${f} must never filter a comment`);
  }
});

test('14 Dec 2026: a reply to his latest board comment reaches the card, whatever its words (10 replies were hidden)', async () => {
  const { awaitsOwnerReply, postOnBoard } = await import('../squarespace/board-quiet.mjs');
  const now = Date.parse('2026-12-13T17:21:45Z');
  const owner = { id: 'o1', at: '2026-12-13T17:18:00Z', text: 'Please continue', by: 'owner', from: 'board' };
  const ack = { id: 'a1', at: '2026-12-13T17:18:01Z', text: 'Got your comment. Claude is reading it and answers here in a few minutes.' };
  const reply = 'Thank you, I am continuing. Here is what is left on Kestrel: (1) BURN gym photo ...';
  // the old filter hid it (no ANSWER / QUESTION word): the words alone are not board-worthy
  assert.equal(boardWorthy(reply), false);
  assert.equal(awaitsOwnerReply([owner, ack], now), true);
  assert.equal(postOnBoard(reply, [owner, ack], now), true);
  assert.equal(postOnBoard('Here is the direct download link for the HTML file', [owner, { ...ack, text: 'Started automatically: x' }], now), true);
  // 14 Dec 2026 (embed corners: the RESULT went only to the log): the second real reply (the result) reaches the card too
  const r1 = { id: 'r', at: '2026-12-13T17:21:00Z', text: reply };
  assert.equal(postOnBoard('The players now have round corners', [owner, ack, r1], now), true);
  // after the start AND the result, later routine lines go to the log again
  assert.equal(postOnBoard('Design of home made again', [owner, ack, r1, { ...r1, id: 'r2', text: 'Done: round corners saved' }], now), false);
  // an old owner comment (over 12 h) does not open the door
  assert.equal(postOnBoard('Design of home made again', [owner, ack], now + 13 * 3600e3), false);
  // the writers use it: card-comment.mjs-style writers post the reply on the card
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'quiet-reply-'));
  const dir = path.join(data, 'clients'); fs.mkdirSync(path.join(dir, 'c1'), { recursive: true });
  const fresh = { ...owner, at: new Date(Date.now() - 60e3).toISOString() };
  fs.writeFileSync(path.join(dir, 'c1', 'job.json'), JSON.stringify({ comments: [fresh, ack] }));
  assert.equal(cardComment('c1', reply, { dir }), true);
  fs.writeFileSync(path.join(dir, 'c1', 'job.json'), JSON.stringify({ comments: [fresh, ack] }));
  assert.equal(writeCardComment('c1', reply, { data }), true);
  const src = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'scripts', 'card-comment.mjs'), 'utf8');
  assert.match(src, /postOnBoard\(text, job\.comments\)/, 'card-comment.mjs must post a reply to his comment');
});
