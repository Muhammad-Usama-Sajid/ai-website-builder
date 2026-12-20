// CLIENT MOCKUPS ARE THE DESIGN (owner 6 Dec 2026): a page with a client mockup and no mockup-vs-design difference list
// fails; free-design-build.mjs refuses to put it on the card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { mockupFaults, differenceRows } from '../scripts/mockup-check.mjs';

const nrm = (p) => p.split(String.fromCharCode(92)).join('/');
const files = (have, texts = {}, times = {}) => ({ exists: (p) => have.some((h) => nrm(p).endsWith(h)), read: (p) => texts[Object.keys(texts).find((k) => nrm(p).endsWith(k))] ?? '', mtime: (p) => times[Object.keys(times).find((k) => nrm(p).endsWith(k))] ?? 0 });
const TABLE = '| # | Her mockup | Our design |\n|---|---|---|\n| 1 | white header | dark header |\n';

test('a page with a client mockup and NO difference list fails; a page without a mockup passes', () => {
  const f = mockupFaults({ home: ['home.png'], about: ['about.png'] }, files(['mockups/home.png']), '/c');
  assert.equal(f.length, 1); assert.equal(f[0].slug, 'home'); assert.match(f[0].why, /no difference list/);
});
test('an empty difference list fails; a list with rows passes; a design changed after the list fails', () => {
  assert.match(mockupFaults({ home: ['h.png'] }, files(['mockups/h.png', 'differences/home.md'], { 'differences/home.md': '| # | a |\n|---|---|\n' }), '/c')[0].why, /no difference rows/);
  assert.deepEqual(mockupFaults({ home: ['h.png'] }, files(['mockups/h.png', 'differences/home.md'], { 'differences/home.md': TABLE }), '/c'), []);
  const late = files(['mockups/h.png', 'differences/home.md', 'pages/home.html'], { 'differences/home.md': TABLE }, { 'differences/home.md': 1000, 'pages/home.html': 9000 });
  assert.match(mockupFaults({ home: ['h.png'] }, late, '/c')[0].why, /changed after/);
  assert.equal(differenceRows(TABLE).length, 1);
});
test('free-design-build.mjs runs the mockup check before the card', () => {
  const s = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'scripts', 'free-design-build.mjs'), 'utf8');
  assert.match(s, /mockup-check\.mjs/); assert.match(s, /REFUSED \(mockup check\)/);
});
