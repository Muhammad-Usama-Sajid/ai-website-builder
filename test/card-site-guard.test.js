// The site guard (29 Nov 2026): a site written in a card's SITE FIELD counts as chosen by the owner before the build
// too, so measure-site-grid / exact-place / exact-phone are not refused on a new card. An address only in the card's
// text, or a site no card names, is still refused. Plain code only: a temporary data folder, no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

delete process.env.SQSP_SITE_URL; // importing practice.js must not pick a client site
const { registerCardSite } = await import('../squarespace/practice.js');

function tempData(jobs) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'card-site-'));
  for (const [id, job] of Object.entries(jobs)) {
    fs.mkdirSync(path.join(d, 'clients', id), { recursive: true });
    fs.writeFileSync(path.join(d, 'clients', id, 'job.json'), JSON.stringify(job));
  }
  return d;
}
const own = (d) => JSON.parse(fs.readFileSync(path.join(d, 'builder', 'own-sites.json'), 'utf8'));

test('a site in a card site field is added to own-sites.json once', () => {
  const d = tempData({ c1: { brief: { businessName: 'Clinic' }, build: { siteUrl: 'https://alpha-beta-1234.squarespace.com/' } } });
  assert.equal(registerCardSite('https://alpha-beta-1234.squarespace.com', d), true);
  assert.equal(registerCardSite('https://alpha-beta-1234.squarespace.com/', d), true);
  const list = own(d);
  assert.equal(list.length, 1);
  assert.equal(list[0].url, 'https://alpha-beta-1234.squarespace.com');
  assert.equal(list[0].clientId, 'c1');
  assert.equal(list[0].kind, 'card-url');
});

test('a site no card field names is refused, and nothing is written', () => {
  const d = tempData({
    c1: { build: { siteUrl: 'new' }, notes: 'see https://gamma-delta-9999.squarespace.com' },
    c2: { build: { siteUrl: 'https://other-site-1111.squarespace.com' } },
  });
  assert.equal(registerCardSite('https://gamma-delta-9999.squarespace.com', d), false);
  assert.equal(fs.existsSync(path.join(d, 'builder', 'own-sites.json')), false);
});

// The tool's own-pages list per site (29 Nov 2026): a rename on one site must not move another site's entry.
const { rememberOwnPage, renameOwnPage, ownPages } = await import('../squarespace/practice.js');
test('own pages are kept per site: a rename on site A leaves site B alone', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'own-pages-'));
  const file = path.join(d, 'own-pages.json');
  rememberOwnPage('new-home', 'New Home', { site: 'https://a.squarespace.com', file });
  rememberOwnPage('new-home', 'New Home', { site: 'https://b.squarespace.com', file });
  rememberOwnPage('new-home', 'New Home', { site: 'https://b.squarespace.com/', file }); // same site: no second entry
  assert.equal(ownPages(file).length, 2);
  renameOwnPage('new-home', 'zz-old-new-home', { site: 'https://a.squarespace.com', file });
  const list = ownPages(file);
  assert.deepEqual(list.map((e) => [e.site, e.urlId]).sort(), [['https://a.squarespace.com', 'zz-old-new-home'], ['https://b.squarespace.com', 'new-home']]);
});
test('an old entry without a site is still renamed when no entry of this site exists', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'own-pages-'));
  const file = path.join(d, 'own-pages.json');
  fs.writeFileSync(file, JSON.stringify([{ urlId: 'new-page', title: 'New Page' }]));
  renameOwnPage('new-page', 'new-about', { site: 'https://c.squarespace.com', file });
  assert.deepEqual(ownPages(file).map((e) => [e.urlId, e.site]), [['new-about', 'https://c.squarespace.com']]);
});
