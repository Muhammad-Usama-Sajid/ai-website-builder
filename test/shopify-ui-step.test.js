// shopify/ui-step.js with two chats in ONE Chrome (1 Dec 2026: the Avanti and the Kestrel chat overwrote each other's
// picture data/shopify/ui-step.png and could act on the other store's tab).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pickTab, shotFile } from '../shopify/ui-step.js';

test('every step file (or "shot" name) has its own picture, never one shared file', () => {
  const a = shotFile('data/shopify/gsc-avanti-3.json', {});
  const b = shotFile('C:\\x\\kestrel-markets.json', {});
  assert.notEqual(a, b);
  assert.equal(path.basename(a), 'ui-step-gsc-avanti-3.png');
  assert.equal(path.basename(b), 'ui-step-kestrel-markets.png');
  assert.equal(path.basename(shotFile('s.json', { shot: 'avanti ga/1' })), 'ui-step-avanti-ga-1.png');
  assert.notEqual(path.basename(a), 'ui-step.png');
});

test('the tab must belong to the expected store when "expect" is given', () => {
  const urls = ['https://admin.shopify.com/store/ixp6dc-gx/markets', 'https://chatgpt.com/', 'https://admin.shopify.com/store/avanti-demo/settings'];
  assert.equal(pickTab(urls, { match: 'admin.shopify.com' }), 0); // old behaviour: the first tab, whichever store
  assert.equal(pickTab(urls, { match: 'admin.shopify.com', expect: 'avanti-demo' }), 2);
  assert.equal(pickTab(urls, { match: 'admin.shopify.com', expect: 'other-store' }), -1);
  assert.equal(pickTab(urls, {}), -1);
});
