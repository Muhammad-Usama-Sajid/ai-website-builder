// Owner, 1 Dec 2026: "if we have free PC and RAM we can also expand the tasks" - the worker runs MORE sessions when the
// PC has room and fewer when it is busy (the old code looked at memory only and stopped at 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { roomFor, cpuNow, DEFAULTS } from '../scripts/auto-work.mjs';

test('more sessions only while memory AND CPU have room; the first always starts', async () => {
  const cfg = { minFreeGb: 4, maxCpu: 80 };
  assert.equal(roomFor({ running: 0, freeGb: 0.5, cpu: 100, cfg }), '', 'the first session always starts');
  assert.equal(roomFor({ running: 3, freeGb: 12, cpu: 35, cfg }), '', 'free PC: a 4th starts');
  assert.match(roomFor({ running: 2, freeGb: 1.9, cpu: 30, cfg }), /GB free/);
  assert.match(roomFor({ running: 2, freeGb: 10, cpu: 100, cfg }), /CPU 100%/);
  // CHANGED 3 Dec 2026 (tool fix phase 7): the default cap is 3 again (plan: "default 3; the owner may raise it");
  // roomFor still lets a raised cap use a free PC (above: a 4th starts when there is room).
  assert.equal(DEFAULTS.parallel, 3);
  const c = await cpuNow(200); assert.ok(c >= 0 && c <= 100);
});
