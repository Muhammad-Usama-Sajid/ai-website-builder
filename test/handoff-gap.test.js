// A HANDED-OFF WORKER LEAVES NO GAP (16 Dec 2026, orla): after a code change the fresh worker found nothing to start
// and exited; the old worker finished its reviews and started nobody, so the next step waited for the next sync (up to
// 30 min). Now a session end of a handed-off worker starts a fresh worker when no live worker holds the lock.
// Fails on the old code (no lockHeldByLive).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lockHeldByLive } from '../scripts/auto-work.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('lockHeldByLive: a live pid yes; a gone pid, no file or a broken file no', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gap-')); const f = path.join(dir, 'auto-work.lock');
  assert.equal(lockHeldByLive(f), false);
  fs.writeFileSync(f, JSON.stringify({ pid: process.pid })); assert.equal(lockHeldByLive(f), true);
  fs.writeFileSync(f, JSON.stringify({ pid: 2147483000 })); assert.equal(lockHeldByLive(f), false);
  fs.writeFileSync(f, 'x'); assert.equal(lockHeldByLive(f), false);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a session end of a handed-off worker, and its exit, start a fresh worker when none holds the lock', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'auto-work.mjs'), 'utf8');
  assert.match(src, /if \(handedOff && running\.size < lastRunning && !lockHeldByLive\(lock\)\) startFresh\(owner, false\);/);
  assert.match(src, /if \(end === 'code-changed'\) \{ if \(!handedOff \|\| !lockHeldByLive\(lock\)\) startFresh\(owner, false\); return; \}/);
});
