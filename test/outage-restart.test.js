// 15 Dec 2026: from 17:15 PKT the Claude account hit its 5-hour limit and then the internet dropped. 7 Northwind / orla
// sessions ended "exit 1" and were marked "NOT started again by itself": nothing ran for 5 hours, although the limit
// reset at 17:50. An outage is not a dead end now: the line goes on in a CONTINUE line that waits for the reset.
// Every test here fails on the old code (no outageOf / reviveOutageLines; "not before" was not read).
import test from 'node:test';
import assert from 'node:assert/strict';
import { outageOf, outageLine, reviveOutageLines, parseInbox, planBatch } from '../scripts/auto-work.mjs';

const rec = (result, at) => JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result, written_at: at });
const STOP = '2026-12-15T12:15:30.000Z'; // 17:15 PKT

test('the account limit waits until its reset (+5 min), counted from when the session stopped', () => {
  const o = outageOf(`x\n${rec("You've hit your 5-hour limit · resets 5:50pm (Asia/Karachi)", STOP)}\n`, new Date('2026-12-15T17:31:00Z'));
  assert.equal(o.kind, 'the Claude account limit');
  assert.equal(o.until.toISOString(), '2026-12-15T12:55:00.000Z'); // 17:50 PKT + 5 min
});

test('no internet waits 15 minutes; an ordinary failure is no outage', () => {
  const o = outageOf(rec("API Error: Can't reach the API server — check your internet or DNS (ENOTFOUND)", STOP));
  assert.equal(o.kind, 'no internet (API not reachable)');
  assert.equal(o.until.toISOString(), '2026-12-15T12:30:30.000Z');
  assert.equal(outageOf(rec('the build refused: 3 faults', STOP)), null);
  assert.equal(outageOf('no result record'), null);
});

const LINE = '2026-12-15T11:14 PAGE REVIEW: "Northwind Delta" (card mz9f2b3d909e) page collaboration (round 3) -> review (times UTC) -- claimed by auto-work 2026-12-15T12:32 (log data/x.log) -- auto-work ended without finishing (exit 1); NOT started again by itself';

test('the sync sweep closes the stopped line and adds a waiting CONTINUE line of the same page', () => {
  const now = new Date('2026-12-15T12:20:00Z');
  const out = reviveOutageLines(`# inbox\n- [ ] ${LINE}\n`, { readTail: () => rec("You've hit your 5-hour limit · resets 5:50pm (Asia/Karachi)", STOP), now });
  assert.ok(out);
  const lines = parseInbox(out);
  assert.match(lines[0].raw, /^- \[x\] .*not a fault\) restarted by itself/);
  const next = lines[1];
  assert.ok(next.open && next.card === 'mz9f2b3d909e' && next.page === 'collaboration' && next.job === 'review');
  assert.match(next.text, /\(outage restart 1 of 8\) \(not before 2026-12-15T12:55Z\)/);
  // it waits until the reset, then starts
  assert.match(planBatch(lines, { max: 3, claims: { bootMs: 0, now: now.getTime() } }).waiting.find((w) => w.line.index === 2)?.why ?? '', /not before 12:55 UTC/);
  assert.equal(planBatch(lines, { max: 3, claims: { bootMs: 0, now: Date.parse('2026-12-15T13:00:00Z') } }).start[0]?.index, 2);
});

test('never circles: past 8 outage restarts the line stays for a look', () => {
  assert.equal(outageLine('x (card c1) (outage restart 8 of 8) -> y', { kind: 'k', until: new Date() }), null);
});

test('a restart keeps the job\'s budget marks, so the page does not count its minutes from long ago', () => {
  const src = '2026-12-15T11:42 CONTINUE: (card mz9f2b3d909e) (limit restart 1 of 5) (new budget from 2026-12-15T11:42:38.563Z) -> go on. THE JOB: 2026-12-15T11:14 PAGE BUILD: "Northwind Delta" (card mz9f2b3d909e) page collaboration (round 3) -> fix (times UTC)';
  const next = outageLine(src, { kind: 'no internet (API not reachable)', until: new Date('2026-12-15T12:50:00Z') });
  assert.match(next, /\(outage restart 1 of 8\) \(limit restart 1 of 5\) \(new budget from 2026-12-15T11:42:38\.563Z\) \(not before 2026-12-15T12:50Z\)/);
  assert.deepEqual(parseInbox(`- [ ] ${next}`)[0].page, 'collaboration');
});
