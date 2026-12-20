// squarespace/editor-pause.mjs (30 Nov 2026): a pause file makes the next page wait before its editor opens, so
// page-data saves get their turn; a forgotten file (over 2 h old) never stops a chain. Plain code, a temp folder.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { paused, pauseFile, waitIfPaused, MAX_PAUSE_MS } from '../squarespace/editor-pause.mjs';

test('pause on, off and stale', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pause-'));
  const site = 'https://abc-def.squarespace.com/';
  assert.equal(paused(site, { dir }), false);
  fs.writeFileSync(pauseFile(site, dir), 'x');
  assert.equal(paused(site, { dir }), true);
  assert.equal(paused('https://other.squarespace.com', { dir }), false);
  assert.equal(paused(site, { dir, now: Date.now() + MAX_PAUSE_MS + 1000 }), false);
  let n = 0;
  const waited = await waitIfPaused(site, { dir, every: 1, log: () => {}, sleep: async () => { if (++n === 3) fs.rmSync(pauseFile(site, dir)); } });
  assert.ok(waited >= 0); assert.equal(n, 3);
});
