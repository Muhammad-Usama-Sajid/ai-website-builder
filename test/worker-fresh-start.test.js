// After its code changed, the worker starts the fresh code ITSELF (14 Dec 2026: it waited for the next Trello sync,
// up to 30 min with nothing running, although the Case Studies review was free).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { freshStartArgs, FRESH_WAIT_S } from '../scripts/auto-work.mjs';

test('the fresh start runs the same worker (and the reply worker as itself) with --fresh', () => {
  assert.match(freshStartArgs(false)[0], /auto-work\.mjs$/);
  assert.deepEqual(freshStartArgs(false).slice(1), ['--fresh']);
  assert.deepEqual(freshStartArgs(true).slice(1), ['--owner-comments', '--fresh']);
  assert.ok(FRESH_WAIT_S > 0 && FRESH_WAIT_S <= 120, 'waits a little for the files to settle, never long');
});
test('both code-changed exits start the fresh code; a fresh start that finds a change again does not (no loop)', () => {
  const s = fs.readFileSync(new URL('../scripts/auto-work.mjs', import.meta.url), 'utf8');
  assert.match(s, /if \(codeFingerprint\(\) !== startPrint\) \{ startFresh\(owner, fresh\); return; \}/);
  // 16 Dec 2026: the hand-over starts the fresh code at once (handedOff); else at the end, as before
  assert.match(s, /if \(end === 'code-changed'\) \{ if \(!handedOff \|\| !lockHeldByLive\(lock\)\) startFresh\(owner, false\); return; \}/);
  assert.match(s, /if \(running\.size && !handedOff\) \{ handedOff = true; releaseLock\(lock\); startFresh\(owner, false\); \}/);
  assert.match(s, /if \(fresh\) \{ console\.log\(.*CODE CHANGED again/);
  assert.doesNotMatch(s, /this worker exits; the next Trello sync run starts the fresh code/);
});
