// CHECK VERSION 9 (owner 14 Dec 2026: "yes", only for NEW sites): a button that goes nowhere and a link to a place
// that does not exist fail. A v8 site is judged exactly as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { linkItems, ALWAYS_FAIL } from '../squarespace/finish-page.mjs';

const host = 'site.example.com';
const links = [
  { href: 'https://site.example.com/contact#apply', text: 'Work with us', status: 200, anchorOk: true },
  { href: 'https://site.example.com/contact#book', text: 'Book a call', status: 200, anchorOk: false },
  { href: 'https://site.example.com/about', text: 'About', status: 200 },
];
const dead = [{ text: 'Book now', href: '#' }, { text: 'Learn more', href: null }];

test('v9: a dead button and a link to a missing place are items, and they always fail', () => {
  const items = linkItems(links, host, { version: 9, dead });
  assert.deepEqual(items, [
    'DEAD BUTTON: "Book now" goes nowhere (address "#")',
    'DEAD BUTTON: "Learn more" goes nowhere (address none)',
    'LINK lands nowhere: "Book a call" -> /contact#book (that page has no place "book": the visitor lands at its top)',
  ]);
  for (const t of items) assert.ok(ALWAYS_FAIL.test(t), t);
});
test('v8 (a site started before 14 Dec): the same page gives the v8 items only (old code had no such items at all)', () => {
  assert.deepEqual(linkItems(links, host, { version: 8, dead }), []);
  assert.deepEqual(linkItems(links, host), [], 'no version = v8 behaviour');
});
test('the gate reads the places of linked pages and the dead buttons, and passes the site version', () => {
  const s = fs.readFileSync(new URL('../squarespace/finish-page.mjs', import.meta.url), 'utf8');
  assert.match(s, /anchorOk: ids\[base\]\.includes\(decodeURIComponent\(hash\)\)/);
  assert.match(s, /dead: \[\.\.\.document\.querySelectorAll\('a'\)\]/);
  assert.match(s, /linkItems\(built\.links, new URL\(url\)\.host, \{ version: judgeVersion\(clientId\) \?\? CHECK_VERSION, dead: built\.dead \}\)/);
});
