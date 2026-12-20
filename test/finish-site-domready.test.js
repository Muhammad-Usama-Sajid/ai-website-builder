// 1 Dec 2026: the finish gate's site + links steps never ran on Wellness Regenerative Medicine - the page's 'load'
// event did not come within 120 s on a busy PC. The step opens on 'domcontentloaded' and waits for the pictures itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the site step does not wait for the full load event', () => {
  const s = fs.readFileSync(new URL('../squarespace/finish-page.mjs', import.meta.url), 'utf8');
  const site = s.slice(s.indexOf('const settle = (p) => settlePage(p);'), s.indexOf('out.lock = await unlock(p, url);'));
  assert.doesNotMatch(site, /waitUntil: 'load'/);
  assert.match(site, /waitUntil: 'domcontentloaded'/);
  const unlock = s.slice(s.indexOf('export async function unlock'), s.indexOf('export async function unlock') + 700);
  assert.doesNotMatch(unlock, /waitUntil: 'load'/);
});
