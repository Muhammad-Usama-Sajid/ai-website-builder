// quick.mjs "Spacing against the design" (14 Dec 2026, alexmorgan case-studies s5, 2 runs): the report said only
// "compare failed: node:internal/modules/run_main:111" - the old code kept the FIRST stderr line, which is the place
// Node prints an uncaught error from; the error itself was lost. compareFailure keeps the error, or says TIMEOUT.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareFailure } from '../squarespace/section-compare.mjs';

const NODE_CRASH = ['node:internal/modules/run_main:111', '    triggerUncaughtException(', '    ^', '',
  'Error: the built page did not load in the signed-in view', '    at main (file:///D:/x/squarespace/section-compare.mjs:180:9)', '    at async file:///D:/x/squarespace/section-compare.mjs:200:1', '', 'Node.js v26.15.0', ''].join('\r\n');

test('a crashed compare keeps the error itself, not Node\'s first line', () => {
  const s = compareFailure({ status: 1, stderr: NODE_CRASH, message: 'Command failed: node section-compare.mjs' });
  assert.match(s, /^compare failed \(exit 1\): Error: the built page did not load in the signed-in view/);
  assert.doesNotMatch(s, /run_main|triggerUncaught|Node\.js v/);
  // the old message, for the record
  assert.equal(`compare failed: ${String(NODE_CRASH).split(String.fromCharCode(10))[0]}`.trim(), 'compare failed: node:internal/modules/run_main:111');
});

test('a compare stopped by the time limit says TIMEOUT', () => {
  const s = compareFailure({ code: 'ETIMEDOUT', signal: 'SIGTERM', status: null, stderr: '', message: 'spawnSync node ETIMEDOUT' }, { timeoutMs: 360000 });
  assert.match(s, /^compare failed: TIMEOUT after 360s/);
});

test('a playwright timeout inside the run is named with its next line', () => {
  const err = ['node:internal/modules/run_main:111', 'triggerUncaughtException(', '^', 'page.goto: Timeout 90000ms exceeded.', 'Call log:', '  - navigating to "https://x/robots.txt"', 'Node.js v26.15.0'].join('\n');
  assert.match(compareFailure({ status: 1, stderr: err }), /page\.goto: Timeout 90000ms exceeded\. \| Call log:/);
});
