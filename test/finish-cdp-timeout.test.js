// finish-page.mjs readBuilt (the "site" and "links" steps): the shared browser with 30+ tabs answers its connect
// slowly; Playwright's 30 s default made both steps "DID NOT RUN" three gate runs in a row (1 Dec 2026, Wellness
// Regenerative Medicine). Now 120 s, tried up to 3 times, like quick.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

test('the site step connects to the shared browser with a 120 s timeout and retries', () => {
  const src = fs.readFileSync(new URL('../squarespace/finish-page.mjs', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('async function readBuilt'), src.indexOf('async function readBuilt') + 1200);
  assert.match(fn, /connectOverCDP\([^)]*\{ timeout: 120000 \}\)/);
  assert.match(fn, /for \(let i = 0; i < 3 && !browser; i\+\+\)/);
});
