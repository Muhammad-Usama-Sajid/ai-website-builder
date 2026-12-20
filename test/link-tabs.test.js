// Owner, 29 Nov 2026: a link to another website opens in a new tab; a link inside the site opens in the same tab.
// Before this, every page-data button had newWindow = false (the old code fails the first two checks).
import test from 'node:test';
import assert from 'node:assert/strict';
import { opensNewTab } from '../squarespace/page-data-blocks.mjs';

test('a link to another website opens in a new tab', () => {
  assert.equal(opensNewTab('https://harborhealth.practicebetter.io/#/book'), true);
  assert.equal(opensNewTab('http://wa.me/31626024404'), true);
  assert.equal(opensNewTab('//example.com/x'), true);
});

test('a link inside the site, an email or a phone link stays in the same tab', () => {
  for (const l of ['/about', '/new-home#book', '#contact', 'mailto:a@b.c', 'tel:+123', '', null]) assert.equal(opensNewTab(l), false, String(l));
});

test("the design's own choice wins", () => {
  assert.equal(opensNewTab('https://x.com', { newWindow: false }), false);
  assert.equal(opensNewTab('/about', { target: '_blank' }), true);
  assert.equal(opensNewTab('https://x.com', { target: '_self' }), false);
});
