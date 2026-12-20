// The one sign-in handshake when a tool opens a site tab (4 Dec 2026, Wellness restart). After a PC restart no tab of
// her site had opened its editor; pages-data.mjs list (through openSiteTab) read the page list at once, got 401 and
// put a G4 hold on everything, while the site WAS signed in (opening /config made the same call answer 200). Before:
// openSiteTab had no handshake; quick.mjs and focal-points.mjs did. Now openSiteTab runs ensureSignedIn (ONE
// handshake; a real lost sign-in still stops and tells the board).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ensureSignedIn } from '../squarespace/site-signin.mjs';

test('openSiteTab runs the one sign-in handshake before a tool uses the tab', () => {
  const src = fs.readFileSync(new URL('../squarespace/upload-image-data.mjs', import.meta.url), 'utf8');
  assert.match(src, /import \{ ensureSignedIn \} from '\.\/site-signin\.mjs';/);
  const fn = src.slice(src.indexOf('export async function openSiteTab'), src.indexOf('return { tab, close'));
  assert.match(fn, /await ensureSignedIn\(browser\.contexts\(\)\[0\], tab, new URL\(siteUrl\)\.origin/);
  assert.ok(fn.indexOf('ensureSignedIn(') > fn.indexOf('robots.txt'), 'after the tab is on the site');
});

test('the handshake: 401 -> the editor opened once (read only) -> 200 = signed in, no stop', async () => {
  let status = 401; const opened = [];
  const tab = { evaluate: async () => status };
  const ctx = { newPage: async () => ({ route: async () => {}, goto: async (u) => { opened.push(u); status = 200; }, close: async () => {} }) };
  const told = [];
  const r = await ensureSignedIn(ctx, tab, 'https://zz-handshake-test.squarespace.com', { waitMs: 4000, tell: (k) => { told.push(k); return new Error(k); }, noHold: () => {} });
  assert.equal(r.ok, true); assert.deepEqual(opened, ['https://zz-handshake-test.squarespace.com/config/pages']); assert.deepEqual(told, []);
});
