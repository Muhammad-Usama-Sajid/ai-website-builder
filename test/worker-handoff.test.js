// 16 Dec 2026 (owner "whats the progress now"): after a tool commit the worker started NO new session until its running
// ones ended; 4 Northwind reviews waited an hour+ behind one fix job. Now a worker whose code changed hands over at once:
// it frees its lock (only its own) and starts the fresh worker, which counts the old worker's sessions in its slots.
// Fails on the old code (no releaseLock / otherSessions; slotsFree ignored other workers' sessions).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { slotsFree, releaseLock, otherSessions } from '../scripts/auto-work.mjs';

test('the fresh worker fills only the slots the old worker does not use', () => {
  assert.equal(slotsFree({ running: 0, max: 5, others: 1 }), 4);
  assert.equal(slotsFree({ running: 2, max: 5, others: 3 }), 0);
  assert.equal(slotsFree({ running: 1, max: 5, codeChanged: true, others: 0 }), 0, 'the old worker starts nothing');
  // owner replies run beside the main worker and never take its slots
  assert.equal(otherSessions([{ pid: 11, kind: 'work', line: 'x' }, { pid: 12, kind: 'reply' }, { pid: 13, line: '2026-12-16T01:00 OWNER COMMENT on x' }, { pid: 99 }], 99), 1);
});

test('a worker removes only its own lock (the fresh worker may hold it already)', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lock-')), 'auto-work.lock');
  fs.writeFileSync(f, JSON.stringify({ pid: 222 }));
  assert.equal(releaseLock(f, 111), false); assert.ok(fs.existsSync(f));
  assert.equal(releaseLock(f, 222), true); assert.ok(!fs.existsSync(f));
});
