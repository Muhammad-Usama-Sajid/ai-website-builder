// HOURLY STUCK CHECK, NO AI (owner 19 Dec 2026: "can we add hourly check if there is no stuck job or error if that not
// cost too much ai"). Fails on the old code (no stuck-check.mjs / repairCutPageLines; the sync never looked for lines that
// wait for hours while other work runs: 2 Northwind 2 pages stood still 7 h and nobody was told).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stuckFindings, toTell, commentText, normalWait, QUIET_H } from '../scripts/stuck-check.mjs';
import { repairCutPageLines } from '../scripts/line-notes.mjs';
import { parseInbox } from '../scripts/auto-work.mjs';

const NOW = Date.parse('2026-12-19T13:00:00Z');
const L = (raw) => parseInbox(raw)[0];

test('a line that waits 3 h is found; normal waits are not', () => {
  const page = L('- [ ] 2026-12-19T05:00 CONTINUE BUILD: "S" (card mzafcb0430ab) page research -> go (times UTC)');
  const site = L('- [ ] 2026-12-19T05:00 CONTINUE: (card mzafcb0430ab) (fresh start 3 of 8) -> rest (times UTC)');
  const end = L('- [ ] 2026-12-19T04:00 SITE END: "S" (card mzafcb0430ab) -> header + footer (times UTC)');
  const limit = L('- [ ] 2026-12-19T05:00 CONTINUE BUILD: "S" (card a1b2c3d4e5f6) page home (not before 2026-12-19T14:00Z) (times UTC)');
  const r = stuckFindings({ now: NOW, waiting: [
    { line: page, why: 'a whole-site line of this card runs (inbox line 9)' },
    { line: site, why: 'page about of this card runs (inbox line 802)' },
    { line: end, why: 'page about of this card runs (inbox line 802)' },
    { line: limit, why: 'waits: not before 14:00 UTC (the last session was stopped by an outage: account limit or network)' },
  ] });
  assert.equal(r.findings.length, 1);
  assert.match(r.findings[0].text, /card mzafcb0430ab page research\) has waited 8 h/);
  assert.ok(normalWait(L('- [ ] 2026-12-19T05:00 TOOL FIX (commit only): commit when clean'), 'x'));
  // a new line is no finding yet
  const fresh = L('- [ ] 2026-12-19T12:30 CONTINUE BUILD: "S" (card mzafcb0430ab) page about -> go');
  assert.equal(stuckFindings({ now: NOW, waiting: [{ line: fresh, why: 'a whole-site line of this card runs' }] }).findings.length, 0);
});

test('an ended line is found after 1 h, unless it is a review waiting for its open build', () => {
  const ended = L('- [ ] 2026-12-19T07:00 CONTINUE BUILD: "S" (card mzafcb0430ab) page about -> go -- claimed by auto-work 2026-12-19T10:00 (log x.log) -- LEFT FOR research builder: not built');
  const why = 'the worker ended / stopped it earlier or left it for a chat (needs a look); not started again by itself';
  assert.equal(stuckFindings({ now: NOW, waiting: [{ line: ended, why }] }).findings[0].kind, 'ended');
  const review = L('- [ ] 2026-12-19T03:58 PAGE REVIEW: "S" (card mzafcb0430ab) page research -> check -- claimed by auto-work 2026-12-19T07:44 (log y.log) -- LEFT FOR research builder: not built');
  const build = L('- [ ] 2026-12-19T04:52 CONTINUE BUILD: "S" (card mzafcb0430ab) page research -> build');
  assert.equal(stuckFindings({ now: NOW, waiting: [{ line: review, why }], lines: [review, build] }).findings.length, 0);
});

test('a silent running job and a sync error are found; the same finding is told once in 12 h', () => {
  const r = stuckFindings({ now: NOW, running: [{ card: 'mzafcb0430ab', page: 'about', log: 'a.log', mtimeMs: NOW - 50 * 60e3 }, { card: 'x', log: 'b.log', mtimeMs: NOW - 5 * 60e3 }],
    syncLog: '2026-12-19T12:30:00.000Z dead-line sweep failed: boom\n2026-12-19T10:00:00.000Z old check failed: old' });
  assert.deepEqual(r.findings.map((f) => f.kind), ['silent', 'error']);
  const one = toTell(r.findings, {}, NOW); assert.equal(one.tell.length, 2);
  assert.equal(toTell(r.findings, one.told, NOW + 3600e3).tell.length, 0);
  assert.equal(toTell(r.findings, one.told, NOW + (QUIET_H + 1) * 3600e3).tell.length, 2);
  assert.match(commentText(one.tell, 1), /^HOURLY CHECK \(no AI\): 2 thing\(s\) may be stuck\. 1 fixed by itself\./);
});

test('a cut page line that lost its page gets the page mark back from its task file', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stuck-'));
  fs.mkdirSync(path.join(root, 'n'));
  fs.writeFileSync(path.join(root, 'n', 't.md'), '# full\n\n2026-12-19T05:13 CONTINUE: (card mzafcb0430ab) x THE JOB: 2026-12-19T03:58 PAGE BUILD: "S" (card mzafcb0430ab) page psychedelic-afterglow-project -> build');
  const inbox = '- [ ] 2026-12-19T05:13 CONTINUE: (card mzafcb0430ab) (outage restart 1 of 8) -> words ... THE FULL TASK: n/t.md (read it first) (times UTC)\n';
  assert.equal(L(inbox).page, null);
  const r = repairCutPageLines(inbox, { root });
  assert.equal(r.fixed, 1);
  assert.equal(L(r.text).page, 'psychedelic-afterglow-project');
  assert.equal(repairCutPageLines(r.text, { root }), null, 'once only');
});

test('the Trello sync runs the hourly check (plain code, no AI)', () => {
  const sync = fs.readFileSync(new URL('../scripts/trello-sync.mjs', import.meta.url), 'utf8');
  assert.match(sync, /stuckTick\(\)/);
  const src = fs.readFileSync(new URL('../scripts/stuck-check.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /'-p'|claude(\.exe)?['"]|--model/, 'no AI session is started by the check');
});

// AUTO FIX (owner 19 Dec 2026: "yes auto fix but for major change ask me"). Fails on the old code (no stuckFixLine).
test('new findings get ONE STUCK FIX line for the worker: small fixes now, a major change only after the owner says YES; capped', async () => {
  const { stuckFixLine, AI_FIX_PER_DAY } = await import('../scripts/stuck-check.mjs');
  const tell = [{ key: 'k', kind: 'waits', card: 'mzafcb0430ab', text: 'Line 761 (card mzafcb0430ab page research) has waited 7 h: x' }];
  const line = stuckFixLine(tell, { now: NOW });
  assert.match(line, /^2026-12-19T13:00 TOOL FIX: STUCK FIX \(hourly check; owner 19 Dec 2026 "yes auto fix but for major change ask me"\): \(1\) Line 761/);
  assert.match(line, /SMALL FIX = do it now/);
  assert.match(line, /MAJOR CHANGE = do NOT do it/);
  assert.match(line, /Say YES to do it\..*-- LEFT FOR owner/);
  assert.match(line, /Never build or change a client page here/);
  assert.equal(parseInbox(`- [ ] ${line}`)[0].card, null, 'a tool line, no client card');
  assert.equal(stuckFixLine([], { now: NOW }), null, 'nothing found: no AI');
  assert.equal(stuckFixLine(tell, { now: NOW, inbox: `- [ ] ${line}\n` }), null, 'one open at a time');
  assert.equal(stuckFixLine(tell, { now: NOW, fixesToday: AI_FIX_PER_DAY }), null, 'day cap');
  assert.match(commentText(tell, 0, true), /A fix job has started by itself \(small fixes only; for a big change it asks you first\)/);
});
