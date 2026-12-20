// 2 Dec 2026: the plan's weekly limit stopped every session with HTTP 429. The worker must not start sessions that fail at
// once (they would mark lines as stopped); it waits until autoWork.pausedUntil and then goes on by itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pausedNow } from '../scripts/auto-work.mjs';

test('the worker pauses until pausedUntil, then goes on', () => {
  const cfg = { pausedUntil: '2026-12-04T05:10:00Z' };
  assert.equal(pausedNow(cfg, Date.parse('2026-12-02T22:00:00Z')), true);
  assert.equal(pausedNow(cfg, Date.parse('2026-12-04T05:11:00Z')), false);
  assert.equal(pausedNow({}, Date.now()), false);
});
