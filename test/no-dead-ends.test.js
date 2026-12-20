// NO DEAD ENDS (owner 16 Dec 2026: "many problem and stuck i cant affoard that for future site"): any stop of a job goes
// on by itself (at most RETRIES times); only a hold, the page limit past its restarts, a pause / hand-over and a saved
// patch's commit stay stopped. Fails on the old code (no retryLine / reviveDeadLines: such a line stayed dead).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { retryLine, reviveDeadLines, staysStopped, RETRIES } from '../scripts/auto-work.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = new Date('2026-12-16T03:00:00Z');
const job = (extra, { at = '2026-12-16T01:50', page = 'about' } = {}) => `- [ ] 2026-12-16T00:42 PAGE REVIEW: "orla_demo" (card mz3b4958f15b) page ${page} -> SEPARATE REVIEW (times UTC) -- claimed by auto-work ${at} (log data/trello-sync/auto-work/x.log) -- auto-work ${extra}`;

test(`retryLine: a CONTINUE line "(retry n of ${RETRIES})" that keeps the budget marks; null past the retries`, () => {
  const one = retryLine(job('ended without finishing (exit 1); NOT started again by itself').slice(6) + ' (new budget from 2026-12-16T01:00:00.000Z)', { why: 'ended without finishing (exit 1)', rel: 'x.log', now: NOW });
  assert.match(one, /^2026-12-16T03:00 CONTINUE: \(card mz3b4958f15b\) \(retry 1 of 3\) \(new budget from 2026-12-16T01:00:00\.000Z\) -> the last session ended without finishing \(exit 1\)/);
  assert.match(one, /THE JOB: .*page about/);
  let t = one; for (let i = 1; i < RETRIES; i++) t = retryLine(t, { now: NOW });
  assert.equal(retryLine(t, { now: NOW }), null);
});

test('staysStopped: only a hold and the page limit', () => {
  assert.ok(staysStopped('on hold (sign-in lost)'));
  assert.ok(staysStopped('over the page limit: 25.1M of 25M'));
  for (const s of ['no new step for 25 min (stuck)', 'the same step with the same answer 5 times (x)', '', null]) assert.equal(staysStopped(s), false);
});

test('reviveDeadLines: a dead line goes on; a hold, a pause, an older one, a too-new one and a superseded one stay', () => {
  const dead = job('ended without finishing (exit 1); NOT started again by itself');
  const out = reviveDeadLines(dead, { now: NOW });
  assert.match(out, /- \[x\] .*restarted by itself in a CONTINUE line \(no dead ends\)/);
  assert.match(out, /\n- \[ \] 2026-12-16T03:00 CONTINUE: \(card mz3b4958f15b\) \(retry 1 of 3\)/);
  assert.equal(reviveDeadLines(job('STOPPED: on hold (page data changed); NOT started again by itself'), { now: NOW }), null);
  assert.equal(reviveDeadLines(`${dead} -- LEFT FOR owner: PAUSED 2026-12-16T02:00 UTC`, { now: NOW }), null);
  assert.equal(reviveDeadLines(job('ended without finishing (exit 1); NOT started again by itself', { at: '2026-12-14T10:00' }), { now: NOW }), null, 'older than 24 h: a chat looks');
  assert.equal(reviveDeadLines(job('ended without finishing (exit 1); NOT started again by itself', { at: '2026-12-16T02:55' }), { now: NOW }), null, 'too new');
  assert.equal(reviveDeadLines(`${dead}\n- [x] 2026-12-16T02:10 PAGE REVIEW: "orla_demo" (card mz3b4958f15b) page about -> again -- DONE`, { now: NOW }), null, 'a later line took over');
});

test('the worker end retries before the dead end, and the sync sweeps', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'auto-work.mjs'), 'utf8');
  const retry = src.indexOf('const again = retryLine(after.text'); const dead = src.indexOf("changeLine(after, `-- auto-work ${why}; NOT started again by itself`)");
  assert.ok(retry > 0 && dead > retry);
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts', 'trello-sync.mjs'), 'utf8'), /reviveDeadLines\(fs\.readFileSync\(INBOX/);
});
