// 18 Dec 2026, 11:57:36 UTC: two `auto-work.mjs --fresh` workers (pid 39356 + 38748) were started in the same second
// (the old worker's hand-over found the worker lock free while the first fresh one still waited its 60 s). Both read
// "no live lock", both wrote one, and both claimed the SAME Northwind inbox line at 11:58:58: 2 sessions, 2 "Started
// automatically" comments. Now: the worker lock and every line claim are ONE atomic lock file (fs.openSync 'wx'), and
// only one fresh worker may start. Fails on the old code (no lockFileTake / claimLine / freshLockOf; read-then-write lock).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { lockFileTake, claimLine, freshLockOf, releaseLock } from '../scripts/auto-work.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'claim-'));
const live = () => true;

test('of two takers of the same lock exactly one wins; a dead holder\'s lock is taken over', () => {
  const f = path.join(tmp(), 'auto-work.lock');
  assert.equal(lockFileTake(f, { pid: 111, isAlive: live }), true);
  assert.equal(lockFileTake(f, { pid: 222, isAlive: live }), false, 'the 2nd worker must NOT get the lock');
  assert.equal(lockFileTake(f, { pid: 111, isAlive: live }), true, 'its own lock stays its own');
  assert.equal(lockFileTake(f, { pid: 333, isAlive: (p) => p !== 111 }), true, 'a dead worker\'s lock is taken over');
  assert.equal(JSON.parse(fs.readFileSync(f, 'utf8')).pid, 333);
  assert.ok(!fs.readdirSync(path.dirname(f)).some((n) => n.endsWith('.stale')), 'no leftover');
});

test('one inbox line is claimed once; another line is free; a released claim can be taken again', () => {
  const dir = tmp();
  const raw = '- [ ] 2026-12-18T10:50 OWNER REQUEST: "x" -> our card mz9f2b3d909e (times UTC)';
  const a = claimLine(raw, { dir, pid: 39356, isAlive: live });
  assert.ok(a);
  assert.equal(claimLine(raw, { dir, pid: 38748, isAlive: live }), null, 'the 2nd worker must step back');
  assert.ok(claimLine(`${raw} other`, { dir, pid: 38748, isAlive: live }), 'a different line is free');
  assert.equal(releaseLock(a, 39356), true);
  assert.ok(claimLine(raw, { dir, pid: 38748, isAlive: live }));
});

test('real race: 6 processes claim the same line in the same moment, exactly one wins', async () => {
  const dir = tmp();
  const mod = pathToFileURL(fileURLToPath(new URL('../scripts/auto-work.mjs', import.meta.url))).href;
  const at = Date.now() + 4000;
  const code = `const { claimLine } = await import(${JSON.stringify(mod)});
    while (Date.now() < ${at}) {}
    const won = !!claimLine('- [ ] same line', { dir: ${JSON.stringify(dir)} });
    console.log(won ? 'WON' : 'LOST');
    await new Promise((ok) => setTimeout(ok, 2500));`;
  const runs = Array.from({ length: 6 }, () => new Promise((ok) => {
    const c = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; c.stdout.on('data', (d) => { out += d; }); c.on('close', () => ok(out.trim()));
  }));
  const res = await Promise.all(runs);
  assert.equal(res.filter((r) => r === 'WON').length, 1, `results: ${res.join(', ')}`);
});

test('only ONE fresh worker: it holds its own lock, the old worker starts no 2nd one, a 2nd --fresh exits', () => {
  assert.equal(freshLockOf('x/auto-work.lock'), 'x/auto-work.lock.fresh');
  const f = freshLockOf(path.join(tmp(), 'auto-work.lock'));
  assert.equal(lockFileTake(f, { pid: 39356, isAlive: live }), true);
  assert.equal(lockFileTake(f, { pid: 38748, isAlive: live }), false);
  const s = fs.readFileSync(new URL('../scripts/auto-work.mjs', import.meta.url), 'utf8');
  assert.match(s, /function startFresh[\s\S]{0,300}lockHeldByLive\(freshLockOf\(/, 'the old worker checks for a starting fresh worker');
  assert.match(s, /if \(fresh\) \{\s*if \(!lockFileTake\(freshLock\)\) \{[^\n]*return; \}/, 'a 2nd --fresh exits at once');
  assert.match(s, /const claim = claimLine\(line\.raw\);\s*if \(!claim\) \{[^\n]*return; \}/, 'runLine claims atomically first');
  assert.doesNotMatch(s, /function takeLock[^}]*fs\.writeFileSync\(file/, 'no read-then-write worker lock');
});
