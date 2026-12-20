// 15 Dec 2026 (Northwind mz9f2b3d909e, a LIVE page-only site): the redesigned Home could not be built. build-from-layout
// refused /new-home "Home (new build)" as a "NEW COPY of the existing page /home", but on that site the live pages are
// never touched (site.json liveSite.pageOnly), so change-only on /home was not allowed either: a dead end.
// A live page-only site may build a redesigned existing page ONCE as its hidden new-<slug> page. The old code refuses it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rebuildRefusal } from '../squarespace/page-rules.mjs';

const LIVE = [{ group: 'main', url: 'home', title: 'Home', id: 'a1' }, { group: 'main', url: 'contact', title: 'Contact', id: 'a2' }];
const NEW = { page: 'new-home', title: 'Home (new build)', pageExists: false };

test('a live page-only site builds the hidden new-home once beside the live /home', () => {
  assert.equal(rebuildRefusal({ ...NEW, pages: LIVE, pageOnly: true }), null);
});

test('still refused: on a normal site, a second copy, or a page that is not new-<slug>', () => {
  assert.match(rebuildRefusal({ ...NEW, pages: LIVE }), /NEW COPY of the existing page \/home/);
  const withCopy = [...LIVE, { group: '_hidden', url: 'home-v2', title: 'Home (new build)', id: 'b1' }];
  assert.match(rebuildRefusal({ ...NEW, pages: withCopy, pageOnly: true }), /NEW COPY/);
  const withNew = [...LIVE, { group: '_hidden', url: 'new-home-2', title: 'Home', id: 'b2' }];
  assert.match(rebuildRefusal({ page: 'new-home-2b', title: 'Home', pageExists: false, pages: withNew, pageOnly: true }), /NEW COPY/);
  assert.match(rebuildRefusal({ page: 'home-v3', title: 'Home', pageExists: false, pages: LIVE, pageOnly: true }), /NEW COPY/);
});

test('a built new-home is still never rebuilt from scratch on a page-only site', () => {
  assert.match(rebuildRefusal({ ...NEW, pageExists: true, pages: LIVE, pageOnly: true, madeByTool: true, built: true }), /built already/);
});

test('the builder passes the site\'s page-only setting to the refusal', () => {
  const s = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.ok(s.includes("pageOnly: !!(await import('./live-page-only.mjs')).pageOnlyOf(r.site),"));
});
