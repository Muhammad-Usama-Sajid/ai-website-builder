// The owner's plain "OK RESUME" ends a hold (4 Dec 2026). The stop message asks for exactly that; okComment() needs a
// word after the kind ("OK RESUME something"), so his "OK RESUME" on the board did not end the hold. Only HIS board
// comment counts (a tool comment with the same words does not), and only one written after the stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { activeHold, resumeWord } from '../squarespace/stop-tell.mjs';

const hold = (data) => { fs.mkdirSync(path.join(data, 'stops'), { recursive: true }); fs.writeFileSync(path.join(data, 'stops', 'hold.json'), JSON.stringify({ at: '2026-12-04T13:08:32.072Z', kind: 'sign-in lost', what: 'x', card: 'c1' })); };

test('plain "OK RESUME" from the owner on the board ends the hold', () => {
  assert.equal(resumeWord('OK RESUME'), true); assert.equal(resumeWord(' ok resume '), true); assert.equal(resumeWord('OK RESUMED'), false); assert.equal(resumeWord('not OK RESUME'), false);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-')); hold(data);
  assert.equal(activeHold({ data, comments: [{ at: '2026-12-04T13:29:23.220Z', text: 'OK RESUME', by: 'owner', from: 'board' }] }), null);
  assert.equal(fs.existsSync(path.join(data, 'stops', 'hold.json')), false, 'the hold is removed');
});

test('a tool comment, or an owner comment from before the stop, does not end it', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-')); hold(data);
  assert.ok(activeHold({ data, comments: [{ at: '2026-12-04T13:19:00Z', text: 'OK RESUME (written by Claude for him)' }] }), 'not from the board');
  assert.ok(activeHold({ data, comments: [{ at: '2026-12-04T13:00:00Z', text: 'OK RESUME', by: 'owner', from: 'board' }] }), 'before the stop');
});

// Owner 9 Dec 2026: "every run must read the main hold file (from the main folder or a working copy)". A working copy
// (git worktree) has its own data folder; before, its runs did not see the hold of the main folder.
test('a run in a working copy obeys the MAIN folder\'s hold; the main folder\'s OK RESUME ends it', async () => {
  const { mainDataOf } = await import('../squarespace/stop-tell.mjs');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wt-'));
  const main = path.join(root, 'main'); const wt = path.join(main, '.worktrees', 'tools');
  fs.mkdirSync(path.join(main, '.git', 'worktrees', 'tools'), { recursive: true }); fs.mkdirSync(path.join(wt, 'data'), { recursive: true });
  fs.writeFileSync(path.join(wt, '.git'), `gitdir: ${path.join(main, '.git', 'worktrees', 'tools').split(path.sep).join('/')}\n`);
  const mainData = path.join(main, 'data'); const wtData = path.join(wt, 'data');
  assert.equal(path.resolve(mainDataOf(wtData)), path.resolve(mainData));
  assert.equal(mainDataOf(mainData), null, 'the main folder has no other main');
  hold(mainData);
  assert.equal(activeHold({ data: wtData, comments: [] })?.kind, 'sign-in lost', 'the working copy sees the main hold');
  assert.equal(activeHold({ data: mainData, comments: [] })?.kind, 'sign-in lost');
  assert.equal(activeHold({ data: wtData, comments: [{ at: '2026-12-04T13:29:23.220Z', text: 'OK RESUME', by: 'owner', from: 'board' }] }), null);
  assert.equal(fs.existsSync(path.join(mainData, 'stops', 'hold.json')), false, 'his OK RESUME removes the main hold');
  // the working copy's own hold still counts
  hold(wtData); assert.equal(activeHold({ data: wtData, comments: [] })?.kind, 'sign-in lost');
  fs.rmSync(root, { recursive: true, force: true });
});

test('"OK RESUME" in any spelling ends a hold (owner 9 Dec 2026: "okay resume" too)', () => {
  for (const t of ['okay resume', 'Okay Resume', 'OKAY RESUME please', 'ok, resume', 'okey resume', 'OK-RESUME']) assert.equal(resumeWord(t), true, t);
  for (const t of ['not okay resume', 'okay resumed', 'okay', 'resume']) assert.equal(resumeWord(t), false, t);
});
