// squarespace/new-site.js: a new client site is made in the SHARED signed-in browser (1 Dec 2026, Stacy Doula
// Services). The old separate Chrome with copied cookies stopped on "Setting things up..." twice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sharedBrowserCdp, newSiteUrl } from '../squarespace/new-site.js';

test('the shared browser is the default when it runs (the old way launched a separate Chrome)', () => {
  assert.equal(sharedBrowserCdp({}, { port: 9555 }), 'http://127.0.0.1:9555');
  assert.equal(sharedBrowserCdp({ SQSP_SHARED_CDP: 'http://127.0.0.1:9600' }, { port: 9555 }), 'http://127.0.0.1:9600');
});

// CHANGED W3b G1 (3 Dec 2026): the OLD_NEW_SITE switch is removed; it no longer turns the shared browser off.
test('no shared browser = the old separate Chrome; OLD_NEW_SITE=1 changes nothing', () => {
  assert.equal(sharedBrowserCdp({ OLD_NEW_SITE: '1' }, { port: 9555 }), 'http://127.0.0.1:9555');
  assert.equal(sharedBrowserCdp({}, null), null);
});

test('only a site editor address counts, never the account, www or login pages', () => {
  assert.equal(newSiteUrl(['https://www.squarespace.com/templates/blank-fluid-demo', 'https://account.squarespace.com/config']), '');
  assert.equal(newSiteUrl(['https://login.squarespace.com/config', 'https://rowan-delta-j7b6.squarespace.com/config/pages']),
    'https://rowan-delta-j7b6.squarespace.com/config/pages');
});
