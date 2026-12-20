// 13 Dec 2026 (owner: "the worker is not working ... not creating websites ... permanently fix that"): the sites
// waited all night because (1) rule G5 held every site job after another chat changed the tool code and nobody ran the
// quick full test, and (2) a PAUSED line ("-- LEFT FOR owner: PAUSED") was not skipped, so the paused site was the
// "one website now" and held the priority sites behind it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInbox, planBatch, focusCard, focusGroup, blockReason } from '../scripts/auto-work.mjs';
import { autoTestDecision } from '../scripts/full-test-auto.mjs';

const INBOX = [
  '- [ ] 2026-12-12T17:25 CONTINUE BUILD: "orla" (card cA) -> go on (times UTC) -- LEFT FOR owner: PAUSED by the owner. To go on: the owner writes "RESUME orla" on the card',
  '- [ ] 2026-12-12T17:59 BUILD: "Kestrel" (card cK) -> 8 pages (times UTC)',
  '- [ ] 2026-12-12T18:37 START NEW SITE: "alex" (card cL) -> free design Home (times UTC)',
].join('\n');

test('a PAUSED line (LEFT FOR owner) never starts by itself', () => {
  const lines = parseInbox(INBOX);
  assert.match(blockReason(lines[0], lines), /^left for owner/);
  const { start, waiting } = planBatch(lines, { max: 3 });
  assert.ok(!start.some((l) => l.card === 'cA'));
  assert.match(waiting.find((w) => w.line.card === 'cA').why, /^left for owner/);
});

test('a PAUSED site is not the "one website now": the next site goes first', () => {
  const lines = parseInbox(INBOX);
  assert.equal(focusCard(lines, {}), 'cK');
  assert.equal(focusCard(lines, { siteOrder: ['cL', 'cK'] }), 'cL');
  const { start } = planBatch(lines, { max: 3, oneSite: true, siteOrder: ['cL'] });
  assert.deepEqual(start.map((l) => l.card), ['cL']);
});

const BASE = { enabled: true, passed: false, waitsOnlyForTest: true, last: { ok: true, fingerprint: 'old', at: 'x' }, fingerprint: 'new', auto: null, autoRunning: false, newestMs: 0, now: 10 * 3600e3 };

test('the worker runs the quick full test itself when site work waits only for it', () => {
  assert.equal(autoTestDecision(BASE).run, true);
});

test('the automatic full test waits: worker off, passed, nothing waiting, running, code still changing, too soon', () => {
  assert.equal(autoTestDecision({ ...BASE, enabled: false }).run, false);
  assert.equal(autoTestDecision({ ...BASE, passed: true }).run, false);
  assert.equal(autoTestDecision({ ...BASE, waitsOnlyForTest: false }).run, false);
  assert.equal(autoTestDecision({ ...BASE, autoRunning: true }).run, false);
  assert.match(autoTestDecision({ ...BASE, newestMs: BASE.now - 5 * 60e3 }).why, /quiet for 20 min/);
  assert.match(autoTestDecision({ ...BASE, auto: { at: new Date(BASE.now - 30 * 60e3).toISOString() } }).why, /at most one per 60 min/);
});

test('code that FAILED the full test is not tested again until it changes', () => {
  assert.match(autoTestDecision({ ...BASE, last: { ok: false, fingerprint: 'new', at: 'x' } }).why, /FAILED on exactly this code/);
  assert.equal(autoTestDecision({ ...BASE, last: { ok: false, fingerprint: 'older', at: 'x' } }).run, true);
});

// 13 Dec 2026 (owner, Kestrel card comment mz12a6509ba6: "You can do both at the same time"): a LIST in siteOrder is
// one "website now": alexmorgan and Kestrel run side by side; a third site still waits.
test('sites listed together in siteOrder run at the same time; others still wait', () => {
  const lines = parseInbox([
    INBOX,
    '- [ ] 2026-12-12T19:00 BUILD: "wellness" (card cW) -> pages (times UTC)',
  ].join('\n'));
  const opts = { max: 3, oneSite: true, siteOrder: [['cL', 'cK'], 'cW'] };
  assert.equal(focusCard(lines, opts), 'cL');
  assert.deepEqual([...focusGroup(lines, opts)].sort(), ['cK', 'cL']);
  const { start, waiting } = planBatch(lines, opts);
  assert.deepEqual(start.map((l) => l.card).sort(), ['cK', 'cL'], 'Kestrel no longer waits behind alexmorgan');
  assert.match(waiting.find((w) => w.line.card === 'cW').why, /one website at a time: card cL \+ cK first/);
  // the old flat order still holds Kestrel behind alexmorgan
  assert.deepEqual(planBatch(lines, { ...opts, siteOrder: ['cL', 'cK', 'cW'] }).start.map((l) => l.card), ['cL']);
});

// 13 Dec 2026 morning: the worker's own full test failed twice with "PAGE CLAIMED ... by another chat (chat process-)":
// outside a chat, the build and its save queue had different process ids. A run names itself once; children inherit it.
test('a run outside a chat is ONE chat for the page claim (its child processes inherit the name)', async () => {
  const { nameThisRun, claimPage, chatId } = await import('../squarespace/page-claim.mjs');
  const os = await import('node:os'); const fs = await import('node:fs'); const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'claim-'));
  const parent = {};
  const id = nameThisRun('full-test', parent);
  assert.match(id, /^full-test-\d+$/);
  const child = { ...parent }; // what a child process gets
  claimPage('https://x.squarespace.com', 'zz', { by: id, dir });
  assert.doesNotThrow(() => claimPage('https://x.squarespace.com', 'zz', { by: chatId(child), dir }));
  // inside a chat nothing changes
  const chat = { CLAUDE_CODE_SESSION_ID: 'abc' };
  assert.equal(nameThisRun('build', chat), 'abc');
  assert.equal(chat.SQSP_CHAT, undefined);
});

// 13 Dec 2026 (owner, alexmorgan card: "isnt it need to restart by itself"): a job stopped at the AI limit waited for
// ever. It now goes on by itself with a new budget, at most LIMIT_RESTARTS times; then it asks the owner as before.
test('a job stopped at the AI limit restarts by itself with a new budget, at most N times (5 by default; owner 13 Dec)', async () => {
  const { limitRestartLine, LIMIT_RESTARTS } = await import('../scripts/auto-work.mjs');
  const { lineBudgetSince, limitWhy } = await import('../scripts/page-limit.mjs');
  const stoppedText = '2026-12-13T21:00 OWNER REQUEST: "fix Home" -> our card cL (times UTC) -- claimed by auto-work 2026-12-12T20:58 (log a.log)';
  const now = new Date('2026-12-13T02:30:00Z');
  const one = limitRestartLine(stoppedText, { rel: 'a.log', now, max: 2 });
  assert.match(one, /^2026-12-13T02:30 CONTINUE: \(card cL\) \(limit restart 1 of 2\) \(new budget from 2026-12-13T02:30:00.000Z\)/);
  assert.match(one, /THE JOB: 2026-12-13T21:00 OWNER REQUEST: "fix Home" -> our card cL \(times UTC\)$/);
  assert.equal(lineBudgetSince(one), Date.parse('2026-12-13T02:30:00Z'));
  const two = limitRestartLine(one, { now, max: 2 });
  assert.match(two, /\(limit restart 2 of 2\)/);
  assert.equal(limitRestartLine(two, { now, max: 2 }), null, "after max restarts the owner decides");
  assert.equal(LIMIT_RESTARTS, 5, "owner 13 Dec 2026: dont wait for me");
  assert.match(limitRestartLine(stoppedText, { now }), /limit restart 1 of 5/);
  // the old use no longer counts for the restarted line
  const cfg = { pageLimit: { tokens: 10, byJob: { revision: { tokens: 10, per: 'card' } } } };
  const usage = [{ card: 'cL', tokens: 50, minutes: 1, startedAt: Date.parse('2026-12-13T01:00:00Z'), log: 'a.log' }];
  const lines = [{ card: 'cL', text: stoppedText }];
  const blockedBefore = limitWhy('cL', null, { cfg, usage, lines, comments: [], line: { text: stoppedText } });
  const restarted = limitWhy('cL', null, { cfg, usage, lines, comments: [], line: { text: one } });
  if (blockedBefore) assert.equal(restarted, null);
});

// 13 Dec 2026 (owner: "run the test but it must fix when it fails"): a failed automatic full test writes ONE
// "QUICK TEST FIX" line; G5 and the one-website rule do not hold it; at most 3 in 24 h.
test('a failed automatic full test is fixed by the worker: the QUICK TEST FIX line is not held by G5', async () => {
  const { testFixLine } = await import('../scripts/full-test-auto.mjs');
  const now = new Date('2026-12-13T05:00:00Z');
  const r = testFixLine('', { why: 'PAGE CLAIMED', fingerprint: 'abc', card: 'cC', now });
  assert.match(r.line, /^- \[ \] 2026-12-13T05:00 QUICK TEST FIX: \(card cC\) -> the automatic quick full test FAILED on tool code abc: PAGE CLAIMED/);
  assert.match(testFixLine(r.line, { now }).why, /still open/);
  const three = ['01:00', '02:00', '03:00'].map((h) => `- [x] 2026-12-13T${h} QUICK TEST FIX: (card cC) -> x`).join('\n');
  assert.match(testFixLine(three, { now }).why, /max 3/);
  // G5 holds every site line, but not the fix line; the one-website rule does not hold it either
  const lines = parseInbox([INBOX, r.line.trim()].join('\n'));
  const claims = { testWhy: () => 'QUICK FULL TEST (owner rule G5): failed' };
  const { start } = planBatch(lines, { max: 3, oneSite: true, siteOrder: ['cL'], claims });
  assert.deepEqual(start.map((l) => l.card), ['cC']);
});
