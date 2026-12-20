// The builder waits for the WHOLE save queue: the sum of every step limit (QUEUE_LIMIT_<STEP> counted) + 5 min.
// 13 Dec 2026: a fixed 30 min wait killed a build whose save had QUEUE_LIMIT_SAVE=2400 (40 min).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { queueTotalMs, QUEUE_LIMITS } from '../squarespace/queue-steps.mjs';

test('queue total = the sum of the default step limits + 5 min', () => {
  const sum = Object.values(QUEUE_LIMITS).reduce((a, b) => a + b, 0);
  assert.equal(queueTotalMs({}), (sum + 300) * 1000);
});
test('a longer save limit makes the total wait longer than the save alone', () => {
  const t = queueTotalMs({ QUEUE_LIMIT_SAVE: '2400' });
  assert.ok(t > 2400 * 1000 + 600 * 1000, `total ${t} must cover the 2400 s save plus the other steps`);
  assert.ok(t > 1800000, 'the old fixed 30 min is too short');
});
test('a bad override is ignored', () => {
  assert.equal(queueTotalMs({ QUEUE_LIMIT_SAVE: 'abc' }), queueTotalMs({}));
});
test('build-from-layout uses queueTotalMs, never a fixed 30 min for the queue', () => {
  const src = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  const calls = src.split('\n').filter((l) => l.includes("'squarespace/quick-queue.sh'"));
  assert.ok(calls.length >= 2);
  for (const l of calls) { assert.match(l, /queueTotalMs\(env\)/); assert.doesNotMatch(l, /timeout: 1800000/); }
});
