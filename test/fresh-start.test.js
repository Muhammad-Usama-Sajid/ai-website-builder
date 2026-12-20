// 16 Dec 2026 (owner OK to plan C): every AI step reads the whole session again; on 15 Dec a step read 134k tokens on
// average and 99% of the AI went on this re-reading. A session past FRESH_AT_TOKENS hands over to a fresh one BETWEEN two
// steps (never while a command or a background command runs) and goes on at once in a CONTINUE line.
// Fails on the old code (no freshWatch / freshLine; sessions grew up to 364k tokens).
import test from 'node:test';
import assert from 'node:assert/strict';
import { freshWatch, freshLine, FRESH_AT_TOKENS, FRESH_STARTS, runConfig } from '../scripts/auto-work.mjs';

const ask = (id, ctx, input = { command: 'node x' }, name = 'Bash') => JSON.stringify({ type: 'assistant', message: { usage: { input_tokens: 5, cache_read_input_tokens: ctx - 5, cache_creation_input_tokens: 0 }, content: [{ type: 'tool_use', id, name, input }] } });
const answer = (id) => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'ok' }] } });
const T = 1_000_000_000_000;

test('hands over only between two steps, past the limit', () => {
  const w = freshWatch(160000);
  assert.equal(w(ask('a', 120000), T), null); assert.equal(w(answer('a'), T), null, 'under the limit');
  assert.equal(w(ask('b', 170000), T), null, 'a command runs: never stopped in the middle');
  assert.match(w(answer('b'), T) ?? '', /^fresh start: the session's context is 170k tokens/);
  assert.equal(FRESH_AT_TOKENS, 160000);
});

test('never within 30 minutes of a background command; never an owner reply session', () => {
  const w = freshWatch(160000);
  w(ask('a', 170000, { command: 'node squarespace/finish-page.mjs check', run_in_background: true }), T);
  assert.equal(w(answer('a'), T + 60e3), null);
  w(ask('b', 175000), T + 31 * 60e3);
  assert.match(w(answer('b'), T + 31 * 60e3) ?? '', /^fresh start/);
  assert.equal(runConfig({ model: 'opus', maxHours: 3 }, true).freshAtTokens, 0);
});

test('the CONTINUE line keeps the job and its marks; at most FRESH_STARTS', () => {
  const src = '2026-12-16T01:00 CONTINUE: (card abc123def456) (outage restart 1 of 8) (limit restart 1 of 5) (new budget from 2026-12-16T00:10:00.000Z) -> x. THE JOB: PAGE BUILD: "Northwind" (card abc123def456) page home (round 2) -> fix the faults (times UTC) -- claimed by auto-work 2026-12-16T01:01 (log a.log)';
  const n = freshLine(src, { rel: 'a.log', last: 'step 4 done', now: new Date('2026-12-16T02:00:00Z') });
  assert.match(n, /^2026-12-16T02:00 CONTINUE: \(card abc123def456\) \(fresh start 1 of 8\) \(limit restart 1 of 5\) \(new budget from 2026-12-16T00:10:00.000Z\) \(outage restart 1 of 8\) -> /);
  assert.match(n, /THE JOB: PAGE BUILD: "Northwind" \(card abc123def456\) page home \(round 2\) -> fix the faults \(times UTC\)$/);
  assert.match(n, /step 4 done/);
  assert.equal(freshLine(`x (fresh start ${FRESH_STARTS} of ${FRESH_STARTS}) (card abc123def456) y`, {}), null);
});
