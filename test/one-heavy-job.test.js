import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { otherHeavyJobs, waitForOtherHeavyJobs, mayStart } from '../squarespace/one-heavy-job.mjs';

const P = (pid, ppid, name, cmd) => ({ pid, ppid, name, cmd });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'heavy-'));

test('a build of another chain counts; my own chain, my children and non-node wrappers do not', () => {
  const procs = [
    P(1, 0, 'bash.exe', 'bash data/clients/a/pages/build-chain.sh'),
    P(2, 1, 'node.exe', '"node.exe" squarespace/build-card.js a --parallel 1'), // me
    P(3, 2, 'node.exe', 'node squarespace/build-design.js a'), // my child
    P(4, 1, 'node.exe', 'node server/design/exact-place.js a --write'), // same chain
    P(10, 0, 'bash.exe', 'bash -c "node squarespace/build-card.js b"'), // wrapper, not node
    P(11, 10, 'node.exe', 'C:\\x\\node.exe squarespace\\build-card.js b --parallel 1'), // OTHER build
    P(12, 0, 'node.exe', 'node squarespace/quick.mjs site check home'), // light
  ];
  assert.deepEqual(otherHeavyJobs(procs, 2).map((p) => p.pid), [11]);
});

// 1 Dec 2026: the worker runs several Claude sessions at once. The old climb went up through the worker (and the
// desktop app), so every session's build was "my chain" and two builds ran at once. Fails on the old code ([]).
test('two Claude sessions under ONE worker (or one app) are two jobs: their builds wait for each other', () => {
  const procs = [
    P(100, 1, 'node.exe', '"C:\\Program Files\\nodejs\\node.exe" scripts\\auto-work.mjs'),
    P(101, 100, 'cmd.exe', 'C:\\WINDOWS\\system32\\cmd.exe /d /s /c ""C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd" -p --permission-mode auto"'),
    P(102, 101, 'claude.exe', '"C:\\Users\\u\\AppData\\Roaming\\npm\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe" -p'),
    P(103, 102, 'bash.exe', 'bash -c "source C:\\Users\\u\\.claude\\shell-snapshots\\s.sh && node squarespace/build-card.js a"'),
    P(104, 103, 'node.exe', 'node squarespace/build-card.js a --parallel 1'),
    P(111, 100, 'cmd.exe', 'C:\\WINDOWS\\system32\\cmd.exe /d /s /c ""C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd" -p"'),
    P(112, 111, 'claude.exe', 'claude.exe -p'),
    P(113, 112, 'bash.exe', 'bash -c "node server/design/exact-place.js b --write"'),
    P(114, 113, 'node.exe', 'node server/design/exact-place.js b --write'),
    P(115, 113, 'node.exe', 'node squarespace/quick.mjs site check home'),
  ];
  assert.deepEqual(otherHeavyJobs(procs, 104).map((p) => p.pid), [114]);
  assert.deepEqual(otherHeavyJobs(procs, 114).map((p) => p.pid), [104]);
  // my own chain under my session still does not count (a chain script running exact-place, then build-card)
  const chain = [...procs, P(105, 103, 'node.exe', 'node server/design/exact-phone.js a --write')];
  assert.deepEqual(otherHeavyJobs(chain, 104).map((p) => p.pid), [114]);
});

test('exact-phone of another card counts as heavy', () => {
  const procs = [P(2, 0, 'node.exe', 'node squarespace/build-card.js a'), P(5, 0, 'node.exe', 'node server/design/exact-phone.js b --write')];
  assert.deepEqual(otherHeavyJobs(procs, 2).map((p) => p.pid), [5]);
});

test('two WAITING steps never block each other: the oldest waiter goes first', () => {
  const procs = [P(2, 0, 'node.exe', 'node build-card.js a'), P(9, 0, 'node.exe', 'node exact-place.js b x --write')];
  const queue = [{ pid: 9, at: 100 }, { pid: 2, at: 200 }];
  assert.equal(mayStart(procs, queue, 9).go, true, 'oldest waiter starts');
  const later = mayStart(procs, queue, 2);
  assert.equal(later.go, false);
  assert.equal(later.before.pid, 9);
});

test('a running step (not in the queue) blocks every waiter', () => {
  const procs = [P(2, 0, 'node.exe', 'node build-card.js a'), P(9, 0, 'node.exe', 'node build-card.js b')];
  assert.equal(mayStart(procs, [{ pid: 2, at: 1 }], 2).go, false);
});

test('waits while another build runs, joins the queue, then goes on and leaves the queue', async () => {
  const dir = tmp();
  let calls = 0;
  const lists = [
    [P(2, 0, 'node.exe', 'node build-card.js a'), P(9, 0, 'node.exe', 'node build-card.js b')],
    [P(2, 0, 'node.exe', 'node build-card.js a'), P(9, 0, 'node.exe', 'node build-card.js b')],
    [P(2, 0, 'node.exe', 'node build-card.js a')],
  ];
  const logs = [];
  let queued = false;
  await waitForOtherHeavyJobs({
    self: 2, dir, list: () => lists[Math.min(calls++, 2)], log: (m) => logs.push(m), env: {},
    sleep: async () => { queued ||= fs.existsSync(path.join(dir, '2.json')); },
  });
  assert.equal(calls, 3);
  assert.equal(queued, true, 'it was in the queue while waiting');
  assert.equal(fs.existsSync(path.join(dir, '2.json')), false, 'it left the queue');
  assert.equal(logs.filter((l) => /waiting/.test(l)).length, 1, 'the same wait is logged once');
  assert.match(logs.at(-1), /my turn now/);
});

test('a dead waiter in the queue is cleaned up and blocks nobody', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, '77.json'), JSON.stringify({ pid: 77, at: 1 }));
  await waitForOtherHeavyJobs({ self: 2, dir, list: () => [P(2, 0, 'node.exe', 'node build-card.js a')], log: () => {}, env: {}, sleep: async () => { throw new Error('should not wait'); } });
  assert.equal(fs.existsSync(path.join(dir, '77.json')), false);
});

// CHANGED W3b G1 (3 Dec 2026): ONE_HEAVY_JOB=0 used to skip the wait; the switch is removed, the check always runs.
test('ONE_HEAVY_JOB=0 no longer skips the wait', async () => {
  let listed = false;
  await waitForOtherHeavyJobs({ env: { ONE_HEAVY_JOB: '0' }, dir: tmp(), list: () => { listed = true; return []; }, log: () => {} });
  assert.equal(listed, true);
});

test('a process list error never blocks the build', async () => {
  const ms = await waitForOtherHeavyJobs({ env: {}, dir: tmp(), list: () => { throw new Error('no powershell'); }, log: () => {} });
  assert.equal(typeof ms, 'number');
});
