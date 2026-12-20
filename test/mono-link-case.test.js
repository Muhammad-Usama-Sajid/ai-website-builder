// A Monospace label with a link in it (19 Dec 2026): the list writer upper-cased the WHOLE html, so the link became
// <A HREF="#SUGARING"> and the in-page anchor "sugaring" was never found (gate: LINK lands nowhere). Only the words
// are written in capitals; tags, addresses and &entities; stay as they are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { textHtml } from '../squarespace/layout-list.mjs';

test('mono: words in capitals, the link address and the tag stay as typed', () => {
  const h = textHtml({ style: 'mono', words: '<a href="#first-place">First &amp; second</a>' });
  assert.match(h, /<a href="#first-place">FIRST &amp; SECOND<\/a>/);
  assert.doesNotMatch(h, /HREF|#FIRST-PLACE/);
});

test('mono: plain words as before (capitals, &amp; and &nbsp; kept)', () => {
  assert.equal(textHtml({ style: 'mono', words: 'a &amp; b&nbsp;c' }), '<pre><code>A &amp; B&nbsp;C</code></pre>');
});
