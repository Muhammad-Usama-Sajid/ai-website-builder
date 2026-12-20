// The owner's board comments are answered at once (owner, 30 Nov 2026). Before: a board comment only waited.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ownerCommentLine, withOwnerLine, queueOwnerComment } from '../server/owner-comments.js';
import { parseInbox, pickNext, isOwnerComment, promptFor } from '../scripts/auto-work.mjs';

const job = { id: 'mz6e4a12523c', brief: { businessName: "Lumo's" } };
const comment = { id: 'c1', text: 'Please make the "menu" photos\nbigger' };

test('the owner comment line names the card and the comment, in one line, without breaking quotes', () => {
  const l = ownerCommentLine(job, comment, new Date('2026-11-30T10:05:00Z'));
  assert.equal(l, `2026-11-30T10:05 OWNER COMMENT on "Lumo's": "Please make the 'menu' photos bigger" -> our card mz6e4a12523c (comment c1) (times UTC)`);
  assert.ok(isOwnerComment(l));
  const [p] = parseInbox(`- [ ] ${l}`);
  assert.equal(p.card, 'mz6e4a12523c');
});

test("the line keeps the inbox's own line ending (the CRLF slip of 29 Nov)", () => {
  assert.equal(withOwnerLine('# x\r\n- [x] a\r\n', 'L'), '# x\r\n- [x] a\r\n- [ ] L\r\n');
  assert.equal(withOwnerLine('# x\n- [x] a', 'L'), '# x\n- [x] a\n- [ ] L\n');
});

test('queueing writes the line and starts the reply worker; switched off = queued only; a failure never throws', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'owner-comments-'));
  const inbox = path.join(dir, 'inbox.md');
  fs.writeFileSync(inbox, '# Trello inbox\r\n');
  let started = 0;
  const r = queueOwnerComment(job, comment, { inbox, start: () => { started++; }, enabled: () => true });
  assert.equal(r.started, true); assert.equal(started, 1);
  assert.match(fs.readFileSync(inbox, 'utf8'), /^- \[ \] .* OWNER COMMENT on "Lumo's": .*\(comment c1\) \(times UTC\)\r\n$/m);
  assert.equal(queueOwnerComment(job, comment, { inbox, start: () => { started++; }, enabled: () => false }).started, false);
  assert.equal(started, 1);
  assert.ok(queueOwnerComment(job, comment, { inbox: path.join(dir, 'no', 'such', 'x.md'), start: () => {} }).error);
});

test('the reply worker takes owner comments even on a busy card; the normal worker leaves them', () => {
  const inbox = [
    '- [ ] 2026-11-30T10:07 BUILD: "Lumo\'s" (card mz6e4a12523c) -> pages (times UTC) -- claimed by auto-work 10:08',
    '- [ ] 2026-11-30T10:09 OWNER COMMENT on "Lumo\'s": "how is it going?" -> our card mz6e4a12523c (comment c9) (times UTC)',
    '- [ ] 2026-11-30T10:10 NEW REVISION: "n" -> our card c3 (https://trello.com/c/z) (times UTC)',
  ].join('\r\n');
  const lines = parseInbox(inbox);
  assert.match(pickNext(lines, { ownerComments: true }).text, /OWNER COMMENT .* \(comment c9\)/);
  assert.match(pickNext(lines).text, /NEW REVISION/);
  assert.equal(pickNext(parseInbox(inbox.split('\r\n').slice(0, 2).join('\r\n'))), null, 'only an owner comment left: not for the normal worker');
});

test('the prompt tells the session to answer on the card first', () => {
  assert.match(promptFor({ text: 'x OWNER COMMENT on "a": "b"' }), /OWNER COMMENT[\s\S]*ANSWER ON THE CARD FIRST[\s\S]*card-comment\.mjs/);
});

// 30 Nov 2026: the Moms picture job (an owner comment) held the reply worker for over an hour, so the phone chat's
// questions got no answer. The reply worker answers quickly and queues long work for the main worker.
import { runConfig, DEFAULTS } from '../scripts/auto-work.mjs';

test('the reply worker has a 30 minute hard stop; the main worker keeps its hours', () => {
  assert.equal(runConfig(DEFAULTS, true).maxHours, 0.5);
  assert.equal(runConfig({ ...DEFAULTS, replyMaxMinutes: 20 }, true).maxHours, 20 / 60);
  assert.equal(runConfig(DEFAULTS, false).maxHours, DEFAULTS.maxHours);
});

test('the reply session queues long work for the main worker instead of doing it', () => {
  const p = promptFor({ text: 'x OWNER COMMENT on "a": "b"' });
  assert.match(p, /QUICK ANSWERS ONLY[\s\S]*LONG work[\s\S]*OWNER REQUEST/);
  const line = '- [ ] 2026-11-30T12:00 OWNER REQUEST: "more pictures" -> our card mze2565aaa05 (times UTC)';
  assert.match(pickNext(parseInbox(line)).text, /OWNER REQUEST/, 'the main worker takes it');
  assert.equal(pickNext(parseInbox(line), { ownerComments: true }), null, 'the reply worker does not');
});
