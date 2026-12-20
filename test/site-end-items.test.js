// 16 Dec 2026 (owner OK to plan B): every Northwind page's gate listed the same site-wide items (header, footer, site code,
// links to pages not switched yet, cookie banner) and every page round checked and explained them again. They are
// SITE END items now: named apart, not counted as the page's open items by the worker. "Finished" is unchanged (the
// check set fingerprint stays the same). Fails on the old code (no site-end-items.mjs; gateOpenOf counted them).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isSiteEndItem, siteEndSplit, siteEndCtx } from '../squarespace/site-end-items.mjs';
import { gateOpenOf } from '../scripts/auto-work.mjs';

const OPEN = [
  'SITE HEADER: the menu wraps onto 2 lines at 1000px (the design keeps it on one line or shows the menu button)',
  'SITE FOOTER: 10 design text(s) missing: "Our work"',
  'CODE RULE code injection [site footerInjectCode]: 34755 characters of SITE-WIDE code injection (<script>) -> remove it',
  'LINK broken (HTTP 404): "Explore collaboration →" -> /collaboration',
  'LOOK 1440px style-mismatch 0px "tertiary link "MANAGE COOKIES": 12px 500 1px uppercase 11px " [?]',
  'PARTS TEXT STYLE tight: 7 text(s) have TIGHTER lines than the design (line height); e.g. "A portfolio" 1.5 -> 1.3',
  // the page's own work
  'LINK broken (HTTP 404): "Products" -> /products-1',
  'LOOK 1440px style-mismatch 0px "primary link "EXPLORE COLLABORATION →": 14px 500 1px upperca" [973198]',
  'PLACE IN CARD 1440px s3 "Four Avenues": 33 part(s) placed off inside their card',
  'HOVER the design has hover effects: check them on the built page',
];
const CTX = { sitePages: ['home', 'collaboration', 'research-profile'], pageOnly: true };

test('site-wide items are SITE END, the page keeps its own', () => {
  const s = siteEndSplit(OPEN, CTX);
  assert.equal(s.site.length, 6); assert.equal(s.page.length, 4);
  assert.ok(s.page.some((t) => /products-1/.test(t)), 'a broken link to a page that is not this site\'s stays the page\'s');
  // the site's text styles are site end only on a live page-only site
  assert.equal(isSiteEndItem(OPEN[5], { ...CTX, pageOnly: false }), false);
});

test('the worker counts only the page\'s items (also in an older report)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-end-'));
  fs.mkdirSync(path.join(dir, 'pages', 'finish'), { recursive: true }); fs.mkdirSync(path.join(dir, 'design', 'layout'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'design', 'layout', 'site.json'), JSON.stringify({ liveSite: { pageOnly: true } }));
  for (const f of ['home.built.json', 'new-collaboration.json', 'research-profile.built.json']) fs.writeFileSync(path.join(dir, 'design', 'layout', f), '{}');
  assert.deepEqual(siteEndCtx(dir).sitePages.sort(), ['collaboration', 'home', 'research-profile']);
  fs.writeFileSync(path.join(dir, 'pages', 'finish', 'new-research-profile.json'), JSON.stringify({ open: OPEN }));
  assert.equal(gateOpenOf(dir, 'research-profile'), 4);
});

// A NEW SITE BUILDS HOME FIRST (Northwind 2, 19 Dec 2026): its links to the other approved pages (a free design, no block
// list yet) are 404 until those pages are built and switched = SITE END, not 15 items of Home's own work
test('a link to a page with a free design but no list yet is SITE END; an unknown page stays the page\'s', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'site-end-'));
  fs.mkdirSync(path.join(dir, 'design', 'layout'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'design', 'layout', 'home.json'), '{}');
  fs.writeFileSync(path.join(dir, 'design', 'free-design-home.html'), '');
  fs.writeFileSync(path.join(dir, 'design', 'free-design-research-library.html'), '');
  const ctx = siteEndCtx(dir);
  assert.equal(isSiteEndItem('LINK broken (HTTP 404): "Open the Library" -> /research-library', ctx), true);
  assert.equal(isSiteEndItem('LINK broken (HTTP 404): "Typo" -> /reserch', ctx), false);
  fs.rmSync(dir, { recursive: true, force: true });
});
