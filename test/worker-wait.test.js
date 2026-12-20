// A SESSION THAT WAITS FOR ITS OWN BACKGROUND JOB IS NOT STUCK (owner 16 Dec 2026, orla In Sync review: its finish
// check ran in the background, waited its turn behind 3 other reviews of the same site, and the 25-min stuck guard
// stopped the review for good). Fails on the old code (no waitWatch; 25 silent min always = stuck, never restarted).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopReason, waitWatch, waitRestartLine, WAIT_MINUTES, WAIT_RESTARTS } from '../scripts/auto-work.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = { maxHours: 3, stallMinutes: 25 };
const row = (o) => JSON.stringify(o);
const bgUse = row({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'PowerShell', input: { command: 'node squarespace/finish-page.mjs check x', run_in_background: true } }] } });

test('waitWatch: waiting only after a background launch AND the end of the turn; a new message ends it', () => {
  const w = waitWatch();
  assert.equal(w(bgUse), false);
  assert.equal(w(row({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] } })), false);
  assert.equal(w(row({ type: 'result', subtype: 'success' })), true);
  assert.equal(w(row({ type: 'user', message: { content: [{ type: 'text', text: 'task done' }] } })), false);
  const plain = waitWatch(); plain(row({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'Read', input: {} }] } }));
  assert.equal(plain(row({ type: 'result' })), false, 'no background job: an ended turn is not a wait');
});

test(`stopReason: ${WAIT_MINUTES} quiet min for a waiting session, 25 for others`, () => {
  const now = Date.now(); const at = (min) => ({ startedAt: now - 60 * 60e3, lastStepAt: now - min * 60e3, now, cfg });
  assert.match(stopReason({ ...at(30) }), /no new step for 25 min \(stuck\)/);
  assert.equal(stopReason({ ...at(30), waiting: true }), null);
  assert.match(stopReason({ ...at(WAIT_MINUTES + 1), waiting: true }), /while it waited for its own background job/);
});

test(`a stop while waiting goes on by itself in a CONTINUE line, at most ${WAIT_RESTARTS} times`, () => {
  const job = '2026-12-16T00:42 PAGE REVIEW: "orla_demo" (card mz3b4958f15b) page in-sync -> SEPARATE REVIEW (times UTC) -- claimed by auto-work 2026-12-16T01:50 (log x.log)';
  const one = waitRestartLine(job, { rel: 'x.log', now: new Date('2026-12-16T02:40:00Z') });
  assert.match(one, /^2026-12-16T02:40 CONTINUE: \(card mz3b4958f15b\) \(wait restart 1 of 2\) .*THE JOB: .*page in-sync/);
  assert.doesNotMatch(one, /claimed by/);
  let t = one; for (let i = 1; i < WAIT_RESTARTS; i++) t = waitRestartLine(t);
  assert.equal(waitRestartLine(t), null);
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'auto-work.mjs'), 'utf8');
  assert.match(src, /stopReason\(\{ startedAt, lastStepAt, now: Date\.now\(\), cfg, waiting \}\)/);
  assert.match(src, /while it waited for its own background job\/\.test\(stopped \?\? ''\) \? waitRestartLine/);
});
