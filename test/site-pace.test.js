// Owner 9 Dec 2026 (the Stacy Services build failed 4 times: Squarespace answered in 35-121 s and with 503, several
// chats calling one site at once): a request limit per site, a back-off on 503 / slow answers, one heavy run per site,
// a pre-flight that waits for a slow site instead of failing half way, and a safe browser restart.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { afterAnswer, nextStart, paceWait, paceAfter, paced, heavyRun, heavyHolder, joinLine, aheadInLine, leaveLine, LINE_SEEN_MS, liveHeavyRuns, processStartMs, BACKOFF_FIRST_MS, BACKOFF_MAX_MS } from '../squarespace/site-pace.mjs';
import { restartRefusal } from '../squarespace/browser-restart.mjs';
import { signInPreflight } from '../squarespace/site-signin.mjs';

const SITE = 'https://example-site.squarespace.com';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pace-'));

test('a 503, a 429, no answer or a slow answer backs every caller off (doubling, capped); a fast answer ends it', () => {
  let s = afterAnswer({}, { status: 503, ms: 300 }, 1000);
  assert.equal(s.backoffMs, BACKOFF_FIRST_MS); assert.equal(s.backoffUntil, 1000 + BACKOFF_FIRST_MS);
  s = afterAnswer(s, { status: 200, ms: 72000 }, 2000); assert.equal(s.backoffMs, 2 * BACKOFF_FIRST_MS, 'a 72 s answer is slow');
  for (let i = 0; i < 10; i++) s = afterAnswer(s, { status: 0, ms: 10 }, 3000);
  assert.equal(s.backoffMs, BACKOFF_MAX_MS);
  assert.equal(nextStart(s, 3000), 3000 + BACKOFF_MAX_MS);
  s = afterAnswer(s, { status: 200, ms: 400 }, 4000); assert.equal(s.backoffMs, 0, 'a fast answer ends the back-off');
  assert.equal(nextStart({ nextAt: 5000 }, 4000), 5000, 'the gap since the last start');
});

test('calls to one site start apart, across callers; an answer is shared with every process (the state file)', async () => {
  const data = tmp();
  const t0 = Date.now();
  await paceWait(SITE, { data, minGapMs: 120 }); await paceWait(SITE, { data, minGapMs: 120 }); await paceWait(SITE, { data, minGapMs: 120 });
  assert.ok(Date.now() - t0 >= 230, `three calls take at least two gaps (${Date.now() - t0} ms)`);
  await paceWait('https://other.squarespace.com', { data, minGapMs: 120 });
  assert.ok(Date.now() - t0 < 600, 'another site is not held up');
  const s = paceAfter(SITE, { status: 503, ms: 10 }, { data });
  assert.equal(JSON.parse(fs.readFileSync(path.join(data, 'builder', 'pace', 'example-site.squarespace.com.json'), 'utf8')).backoffMs, s.backoffMs);
  const r = await paced('https://third.squarespace.com', async () => ({ status: 200 }), { data, minGapMs: 10 });
  assert.equal(r.status, 200);
});

test('ONE heavy run per site: another waits its turn or stops before doing anything; its child processes share the turn', async () => {
  const data = tmp(); const host = 'example-site.squarespace.com';
  const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' });
  try {
    fs.mkdirSync(path.join(data, 'builder', 'pace'), { recursive: true });
    fs.writeFileSync(path.join(data, 'builder', 'pace', `${host}.heavy.json`), JSON.stringify({ pid: other.pid, name: 'build services', at: new Date().toISOString() }));
    assert.equal(heavyHolder(SITE, { data, inherited: '' }).name, 'build services');
    assert.equal(liveHeavyRuns({ data }).length, 1);
    let ran = false;
    await assert.rejects(heavyRun(SITE, 'finish check services', async () => { ran = true; }, { data, waitMs: 60, pollMs: 20, log: () => {} }), /SITE BUSY: build services .* works on example-site\.squarespace\.com; finish check services did not start \(nothing was done\)/);
    assert.equal(ran, false);
    // a child of the holder (any depth) works in the holder's turn
    assert.equal(heavyHolder(SITE, { data, inherited: `${host}:${other.pid}` }), null);
  } finally { other.kill(); }
  await new Promise((r) => setTimeout(r, 300));
  // the holder ended: the next heavy run starts at once, holds the site, and lets it go after
  let inside = null;
  await heavyRun(SITE, 'build about', async () => { inside = JSON.parse(fs.readFileSync(path.join(data, 'builder', 'pace', `${host}.heavy.json`), 'utf8')); assert.match(process.env.SITE_HEAVY_HOLDER, new RegExp(`${host}:${process.pid}`)); }, { data, waitMs: 60, log: () => {} });
  assert.equal(inside.name, 'build about'); assert.equal(inside.pid, process.pid);
  assert.equal(fs.existsSync(path.join(data, 'builder', 'pace', `${host}.heavy.json`)), false);
});

test('THE LINE: a free site goes to the run that waits LONGEST; a stopped run keeps its place (samleedesign Contact 19 Dec 2026)', async () => {
  const data = tmp(); const host = 'example-site.squarespace.com'; const dir = path.join(data, 'builder', 'pace'); const wf = path.join(dir, `${host}.waiting.json`);
  fs.mkdirSync(dir, { recursive: true });
  const other = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)'], { stdio: 'ignore' });
  try {
    // the site is FREE, but another finish check waits longer: this run must not jump the line (the old code ran it)
    fs.writeFileSync(wf, JSON.stringify([{ pid: other.pid, name: 'finish check about', since: Date.now() - 600000, seen: Date.now() }]));
    let ran = false;
    await assert.rejects(heavyRun(SITE, 'finish check contact', async () => { ran = true; }, { data, waitMs: 60, pollMs: 20, log: () => {} }), /SITE BUSY: finish check about \(waits longer, first in the line\)/);
    assert.equal(ran, false);
    const line = JSON.parse(fs.readFileSync(wf, 'utf8'));
    const mine = line.find((e) => e.name === 'finish check contact');
    assert.ok(mine.left, 'the stopped run keeps its place (marked left, not removed)');
    // the next try with the same name gets the OLD place: before a newer waiter
    const l2 = joinLine([...line, { pid: other.pid + 1, name: 'build book', since: Date.now(), seen: Date.now() }], { pid: 999999, name: 'finish check contact' }, { isAlive: () => true });
    assert.equal(l2.find((e) => e.pid === 999999).since, mine.since);
    assert.equal(aheadInLine(l2, 999999, { isAlive: () => true }).name, 'finish check about');
    assert.equal(aheadInLine(l2, other.pid + 1, { isAlive: () => true }).name, 'finish check about');
  } finally { other.kill(); }
  // a waiter that died or stopped polling does not block: the run starts and leaves the line
  fs.writeFileSync(wf, JSON.stringify([{ pid: 2147483000, name: 'finish check about', since: Date.now() - 600000, seen: Date.now() }, { pid: process.pid + 7, name: 'old', since: 1, seen: Date.now() - LINE_SEEN_MS - 1000 }]));
  let ran = false;
  await heavyRun(SITE, 'finish check contact', async () => { ran = true; }, { data, waitMs: 60, pollMs: 20, log: () => {} });
  assert.equal(ran, true);
  assert.equal(JSON.parse(fs.readFileSync(wf, 'utf8')).some((e) => e.pid === process.pid), false);
  // leaveLine: a turn taken = gone; a stop = kept with "left"
  assert.deepEqual(leaveLine([{ pid: 5, name: 'a', since: 1, seen: 2 }], 5, { took: true }), []);
  assert.equal(leaveLine([{ pid: 5, name: 'a', since: 1, seen: 2 }], 5, { now: 9 })[0].left, 9);
});

test('the pre-flight WAITS for a slow site and checks again; after the last try it stops before making anything', async () => {
  const ctx = { cookies: async () => [{ domain: 'example-site.squarespace.com', name: 'member-session', expires: -1 }] };
  const waits = [];
  const common = { log: () => {}, signIn: async () => ({ status: 200 }), sleepFn: async (ms) => { waits.push(ms); }, waitMs: 60000, fastMs: 50 };
  // slow first (a 503), fast after one wait: the build goes on
  let n = 0; const r = await signInPreflight(ctx, {}, SITE, { ...common, statusFn: async () => (++n <= 1 ? 503 : 200) });
  assert.equal(r.ok, true); assert.deepEqual(waits, [60000]);
  // slow every time: 3 tries (waits 1 and 2 min), then SITE SLOW, nothing made
  waits.length = 0;
  await assert.rejects(signInPreflight(ctx, {}, SITE, { ...common, statusFn: async () => 503 }), /SITE SLOW: example-site\.squarespace\.com .* after 3 tries: the build did not start \(nothing was made\); try later/);
  assert.deepEqual(waits, [60000, 120000]);
  // a lost sign-in is no slow site: it stops at once (no waiting)
  waits.length = 0;
  await assert.rejects(signInPreflight(ctx, {}, SITE, { ...common, signIn: async () => { throw new Error('sign-in lost: HTTP 401 again'); } }), /SIGN-IN PRE-FLIGHT: sign-in lost/);
  assert.deepEqual(waits, []);
});

test('the browser restart is refused while a save, a build or a heavy run is live', () => {
  assert.equal(restartRefusal({}), null);
  assert.match(restartRefusal({ saveLockAgeMs: 4000 }), /REFUSED \(nothing done\): a save is in progress/);
  assert.equal(restartRefusal({ saveLockAgeMs: 400000 }), null, 'a stale save lock (3 min+) is no save');
  assert.match(restartRefusal({ build: { file: 'lock-x.json', pid: 12, at: 'now' } }), /a build is running/);
  assert.match(restartRefusal({ heavy: [{ host: 'a.squarespace.com', name: 'full test', pid: 3, at: 'now' }] }), /full test works on a\.squarespace\.com/);
});

test('a lock whose pid now belongs to a NEWER process is old (Windows reuses pids; alexmorgan Contact 13 Dec 2026)', () => {
  const data = tmp(); const host = 'example-site.squarespace.com';
  fs.mkdirSync(path.join(data, 'builder', 'pace'), { recursive: true });
  const at = '2026-12-13T18:29:42.001Z';
  fs.writeFileSync(path.join(data, 'builder', 'pace', `${host}.heavy.json`), JSON.stringify({ pid: 49072, name: 'build home', at }));
  const now = Date.parse('2026-12-13T19:27:00Z');
  const isAlive = () => true;
  // the pid is alive but its process started at 19:25, after the lock: the old build is gone
  assert.equal(heavyHolder(SITE, { data, inherited: '', now, isAlive, startedAt: () => Date.parse('2026-12-13T19:25:09Z') }), null);
  assert.equal(liveHeavyRuns({ data, now, isAlive, startedAt: () => Date.parse('2026-12-13T19:25:09Z') }).length, 0);
  // the real holder (started before the lock) still holds the site; an unknown start time keeps the old rule
  assert.equal(heavyHolder(SITE, { data, inherited: '', now, isAlive, startedAt: () => Date.parse('2026-12-13T18:29:00Z') }).name, 'build home');
  assert.equal(heavyHolder(SITE, { data, inherited: '', now, isAlive, startedAt: () => null }).name, 'build home');
});

test('processStartMs reads the start time of a live process', () => {
  const t = processStartMs(process.pid);
  assert.ok(t != null && Math.abs(t - (Date.now() - process.uptime() * 1000)) < 120000, `start ${t}`);
});
