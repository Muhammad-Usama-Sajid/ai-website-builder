// quick-queue.sh LOAD TIMEOUT RETRY (1 Dec 2026, Wellness Root & Rise native rebuild): with several builders in the
// shared browser a page often did not load in time ("STOPPED: page.goto: Timeout 90000ms exceeded"). The old queue
// took that as a refused merged save and fell back to one-by-one saves (5-8 times slower), or stopped a single job.
// Now a job that stopped on a load timeout before anything was saved is tried again (up to 2 more times); a job
// refused for faults, or one that saved, is never repeated.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const sh = fs.readFileSync(new URL('../squarespace/quick-queue.sh', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('quick-queue.sh tries a job again after a page load timeout, never after a refusal or a save', () => {
  const line = sh.split('\n').find((l) => /Timeout \[0-9\]\+ms exceeded/.test(l) && l.trim().startsWith('if '));
  assert.ok(line, 'the queue has a load-timeout retry condition');
  const cond = line.trim().replace(/^if /, '').split('; then')[0];
  const run = (out, tmo = 0) => execFileSync('sh', ['-c', `tmo=${tmo}; out='${out}'; if ${cond}; then echo RETRY; else echo NEXT; fi`], { encoding: 'utf8' }).trim();
  assert.equal(run('[90s] STOPPED: page.goto: Timeout 90000ms exceeded.'), 'RETRY');
  assert.equal(run('[30s] STOPPED: page.screenshot: Timeout 30000ms exceeded.'), 'RETRY');
  assert.equal(run('[90s] STOPPED: page.goto: Timeout 90000ms exceeded.', 2), 'NEXT'); // at most 2 more tries
  assert.equal(run('[50s] NOT SAVED: the try shows 2 new fault(s)\nSTOPPED: x'), 'NEXT');
  assert.equal(run('[90s] page saved and read back\n[200s] STOPPED: page.screenshot: Timeout 30000ms exceeded.'), 'NEXT');
});

test('the retry counter starts at 0 for every job of the queue', () => {
  assert.match(sh, /for job in "\$@"; do\n {2}tmo=0\n/);
});
