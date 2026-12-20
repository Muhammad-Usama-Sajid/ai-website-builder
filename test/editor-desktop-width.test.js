// The editor's "Add Block" (2 Dec 2026, TEST SITE Quillmoor form: "the section menu has no Add Block"). The editor had
// NOT changed: the tab was opened on the RAW shared-browser context (a job script passed b.contexts()[0] to enterEdit),
// so it kept the shared window's size, 762x484. Under 768px Squarespace edits the PHONE layout, whose section menu has
// no "Add Block" (data/editor-map/fail-add-block.jpg: Edit Section, a greyed View Layouts, move, Remove, layers).
// Now every editor tab gets the desktop size, whoever opened it, and the block menu step refuses the phone layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openPracticePage, EDITOR_VIEWPORT, PHONE_EDITOR_BELOW, PRACTICE } from '../squarespace/practice.js';

test('an editor tab is set to the desktop size even on a raw context (the old code kept 762px: phone layout)', async () => {
  const calls = [];
  const frame = { url: () => `${PRACTICE}/zz-width-test`, waitForLoadState: async () => {} };
  const page = { setViewportSize: async (v) => { calls.push(['size', v]); }, goto: async () => { calls.push(['goto']); }, mainFrame: () => null, frames: () => [frame], close: async () => {} };
  const rawCtx = { newPage: async () => page }; // like b.contexts()[0]: no size of its own
  const r = await openPracticePage(rawCtx, 'zz-width-test');
  assert.equal(r.page, page);
  assert.deepEqual(calls[0], ['size', EDITOR_VIEWPORT], 'sized BEFORE the editor loads');
  assert.ok(EDITOR_VIEWPORT.width >= PHONE_EDITOR_BELOW && PHONE_EDITOR_BELOW === 768);
});

test('the block menu step sets the desktop size when the editor shows the phone layout', () => {
  const src = fs.readFileSync(new URL('../squarespace/practice.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export async function openBlockMenu'), src.indexOf('export async function openBlockMenu') + 900);
  assert.match(body, /innerWidth[\s\S]*?< PHONE_EDITOR_BELOW[\s\S]*?setViewportSize\(EDITOR_VIEWPORT\)[\s\S]*?for \(let attempt = 1/, 'checked before the first try');
});
