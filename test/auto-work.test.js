import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInbox, pickNext, withLine, usageOf, promptFor } from '../scripts/auto-work.mjs';

const INBOX = [
  '# Trello inbox',
  '',
  '- [x] 2026-11-28T17:24 NEW REVISION: "a" -> our card c1 (https://trello.com/c/x) (times UTC)',
  '- [ ] 2026-11-29T04:52 BUILD: "W" (card c2) -> 13 pages (times UTC) -- claimed by Wellness chat 2026-11-29T05:00',
  '- [ ] 2026-11-29T06:00 WORK on "w" (Trello list "Revision") -> our card c2 "W" (https://trello.com/c/y) (times UTC)',
  '- [ ] 2026-11-29T07:00 NEW REVISION: "n" -> our card c3 (https://trello.com/c/z) (times UTC)',
].join('\n');

test('reads the open, done and claimed lines and their cards', () => {
  const lines = parseInbox(INBOX);
  assert.equal(lines.length, 4);
  assert.deepEqual(lines.map((l) => [l.open, l.claimed, l.card]), [[false, false, 'c1'], [true, true, 'c2'], [true, false, 'c2'], [true, false, 'c3']]);
});

test('skips done and claimed lines, and lines of a card another chat is working on', () => {
  assert.equal(pickNext(parseInbox(INBOX)).card, 'c3');
});

test('nothing to do when every open line is claimed', () => {
  const all = INBOX.replace('(times UTC)\n- [ ] 2026-11-29T07:00', '(times UTC) -- claimed by x\n- [ ] 2026-11-29T07:00')
    .replace(/\(https:\/\/trello.com\/c\/z\) \(times UTC\)$/, '(https://trello.com/c/z) (times UTC) -- claimed by y');
  assert.equal(pickNext(parseInbox(all)), null);
});

test('changes one line by its exact text and keeps lines added meanwhile', () => {
  const line = pickNext(parseInbox(INBOX));
  const added = `${INBOX}\n- [ ] 2026-11-29T08:00 NEW TODO: "m" -> our card c4 (https://trello.com/c/q) (times UTC)`;
  const out = withLine(added, line.raw, `${line.raw} -- claimed by auto-work`);
  assert.match(out, /our card c3 .* -- claimed by auto-work/);
  assert.match(out, /our card c4/);
  assert.equal(withLine(INBOX, 'no such line', 'x'), null);
});

test('the prompt names the one line and the closing command', () => {
  const p = promptFor(pickNext(parseInbox(INBOX)));
  assert.match(p, /NEW REVISION: "n"/);
  assert.match(p, /close-card\.mjs/);
  assert.match(p, /CURRENT-METHODS\.md/);
});

test('reads the cost of a finished session from its JSON result', () => {
  const log = 'some text\n{"type":"result","is_error":false,"total_cost_usd":1.25,"num_turns":30,"duration_ms":600000}';
  assert.deepEqual(usageOf(log), { cost: 1.25, turns: 30, ms: 600000, error: 'no' });
  assert.equal(usageOf('no json'), null);
  // the real CLI puts "type" late and has nested objects (29 Nov smoke test)
  const real = '{"duration_api_ms":4033,"total_cost_usd":0.004,"usage":{"input_tokens":2},"type":"result","num_turns":1,"duration_ms":5000,"is_error":false}';
  assert.deepEqual(usageOf(`warning line\n${real}\n`), { cost: 0.004, turns: 1, ms: 5000, error: 'no' });
});

import { loopWatch, stopReason, DEFAULTS } from '../scripts/auto-work.mjs';

let ids = 0;
const call = (input) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: `t${++ids}`, name: 'Bash', input }] } });
const result = (content) => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: `t${ids}`, content }] } });
const step = (feed, input, answer) => feed(call(input)) ?? feed(result(answer));

test('the watchdog stops the same step with the same answer 5 times, even when its notes differ', () => {
  const feed = loopWatch(5);
  for (let i = 1; i < 5; i++) assert.equal(step(feed, { command: 'echo same-step', description: `test ${i} of 8` }, 'same-step'), null);
  assert.match(step(feed, { command: 'echo same-step', description: 'test 5 of 8' }, 'same-step'), /same answer 5 times/);
});

test('the same check after different edits (different answers) is normal work, not a loop', () => {
  const feed = loopWatch(5);
  for (let i = 0; i < 12; i++) assert.equal(step(feed, { command: 'node squarespace/quick.mjs x check home' }, `faults: ${12 - i}`), null);
});

test('different steps and non-JSON lines never count as a loop', () => {
  const feed = loopWatch(3);
  for (let i = 0; i < 10; i++) assert.equal(step(feed, { command: `step ${i}` }, 'ok'), null);
  assert.equal(feed('not json'), null);
  assert.equal(feed(JSON.stringify({ type: 'user', message: { content: [] } })), null);
});

test('the watchdog stops a silent (stuck) session and one over its time cap, never a working one', () => {
  const cfg = DEFAULTS;
  const t0 = 1_000_000;
  assert.equal(stopReason({ startedAt: t0, lastStepAt: t0 + 60e3, now: t0 + 20 * 60e3, cfg }), null);
  assert.match(stopReason({ startedAt: t0, lastStepAt: t0, now: t0 + 26 * 60e3, cfg }), /stuck/);
  assert.match(stopReason({ startedAt: t0, lastStepAt: t0 + 3 * 3600e3, now: t0 + 3 * 3600e3 + 1, cfg }), /time cap/);
});

import { handedOver } from '../scripts/auto-work.mjs';

test('a line left for another chat or a running build is a correct result, not "needs a look"', () => {
  assert.equal(handedOver('BUILD: "W" (card c2) -- claimed by auto-work 14:26 (log x) -- LEFT FOR the Wellness chat: build-chain-v2 runs'), true);
  assert.equal(handedOver('BUILD: "W" (card c2) -- claimed by auto-work 14:26 (log x)'), false);
  assert.equal(handedOver('x -- LEFT FOR y: z -- auto-work STOPPED: stuck'), false);
});

test('the prompt tells the session how to leave a job that is already being done', () => {
  assert.match(promptFor({ text: 'BUILD: "W"' }), /-- LEFT FOR <who>/);
});

// Long jobs go on by themselves (owner, 29 Nov 2026 night). The old worker stopped every time-cap job for a look,
// so these fail on it (no continuationLine).
test('a job stopped only by the time cap continues in a CONTINUE line, part by part, up to the cap', async () => {
  const { continuationLine, parseInbox, pickNext } = await import('../scripts/auto-work.mjs');
  const now = new Date('2026-11-30T01:00:00Z');
  const orig = '2026-11-29T18:17 BUILD: "Kestrel Labs (Shopify)" (card mzb8de5a376f) -> READ BUILD-SCOPE.md FIRST (times UTC) -- claimed by auto-work 2026-11-29T18:20 (log x.log)';
  const p2 = continuationLine(orig, 'over the time cap of 3 h', { rel: 'a.log', now });
  assert.match(p2, /CONTINUE: \(card mzb8de5a376f\) \(part 2 of 5\)/);
  assert.match(p2, /THE JOB: .*BUILD: "Kestrel Labs \(Shopify\)"/);
  assert.doesNotMatch(p2, /claimed by/);
  const p3 = continuationLine(`${p2} -- claimed by auto-work x`, 'over the time cap of 3 h', { rel: 'b.log', now });
  assert.match(p3, /\(part 3 of 5\)/);
  assert.equal((p3.match(/THE JOB:/g) ?? []).length, 1, 'the job text is not nested part after part');
  assert.equal(continuationLine(orig, 'no new step for 25 min (stuck)', { now }), null, 'stuck still stops');
  assert.equal(continuationLine(orig, 'the same step with the same answer 5 times', { now }), null, 'loops still stop');
  assert.equal(continuationLine(p2.replace('part 2 of 5', 'part 5 of 5'), 'over the time cap of 3 h', { now }), null, 'max parts');
  assert.equal(pickNext(parseInbox(`- [ ] ${p2}`))?.card, 'mzb8de5a376f', 'the worker picks the CONTINUE line');
});

test('the sync revives a line an OLD worker stopped at the time cap; stuck lines stay stopped', async () => {
  const { reviveTimeCapLines, parseInbox, pickNext } = await import('../scripts/auto-work.mjs');
  const cap = '- [ ] 2026-11-29T18:17 BUILD: "K" (card mzb8de5a376f) -> do it (times UTC) -- claimed by auto-work 2026-11-29T18:20 (log data/a.log) -- auto-work STOPPED: over the time cap of 3 h; NOT started again by itself';
  const stuck = '- [ ] 2026-11-29T18:00 BUILD: "Z" (card zz1) -> x (times UTC) -- claimed by auto-work 2026-11-29T18:01 (log b.log) -- auto-work STOPPED: no new step for 25 min (stuck); NOT started again by itself';
  const out = reviveTimeCapLines(`# inbox\n${cap}\n${stuck}\n`, { now: new Date('2026-11-29T21:30:00Z') });
  assert.ok(out);
  assert.match(out, /- \[x\] 2026-11-29T18:17 BUILD.*revived as a CONTINUE line/);
  assert.match(out, /- \[ \] 2026-11-29T21:30 CONTINUE: \(card mzb8de5a376f\) \(part 2 of 5\).*log data\/a\.log/);
  assert.ok(out.includes(stuck), 'a stuck job is not revived');
  assert.equal(pickNext(parseInbox(out))?.card, 'mzb8de5a376f');
  assert.equal(reviveTimeCapLines(`${stuck}\n`), null);
});
