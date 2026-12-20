// OWNER ANSWER IG (3 Dec 2026): "YES: use the "gap under images" line on every site that has a blog grid list. Only
// there." Before this (W3, owner N5 "SHOW ME FIRST"), no tool part added the line. These tests fail on that old tool:
// native-component-css.mjs had no blog grid part, and its CSS guard refused a "native component: blog grid" part.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blogGridPart, hasBlogGrid, componentPartCheck, cssAddCheck, BLOG_HEADING } from '../squarespace/recipes/native-component-css.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';
import { cssSaveRefusal } from '../squarespace/code-rules.mjs';

test('IG: the blog grid part is his exact Solopreneur line, site-wide, and passes the CSS guard', () => {
  const p = blogGridPart();
  assert.equal(p.heading, BLOG_HEADING);
  assert.match(p.css, /\.blog-list\.blog-basic-grid \.blog-article-spacer \{\s*display: none !important;\s*\}/);
  assert.deepEqual(componentPartCheck(p.css), { ok: true, kind: 'blog', why: 'site-wide native component part' });
  assert.equal(cssAddCheck(p.css, { cssParts }).ok, true);
  // the save check of the Custom CSS lets it in (a site-wide native component part, not a page rule)
  assert.equal(cssSaveRefusal('/* buttons */\n.sqs-button-element--primary { color: red; }\n', p.css), null);
  // and refuses it twice (a part is REPLACED, never added again)
  assert.match(cssSaveRefusal(p.css, p.css + p.css) ?? '', /more than once/);
});

test('IG: only a site that HAS a blog grid list gets it (one element with blog-list AND blog-basic-grid)', () => {
  assert.equal(hasBlogGrid('<div class="blog-list blog-basic-grid collection-content-wrapper">'), true);
  assert.equal(hasBlogGrid('<div class="blog-basic-grid blog-list">'), true);
  assert.equal(hasBlogGrid('<div class="blog-list blog-side-by-side">'), false); // another blog layout
  assert.equal(hasBlogGrid('<div class="blog-masonry">'), false);
  assert.equal(hasBlogGrid('<section class="page-section"><div class="fluid-engine"></div></section>'), false);
  assert.equal(hasBlogGrid(''), false);
});

test('IG: a blog grid rule outside the blog list is refused by the guard (the part stays inside its own component)', () => {
  const bad = `/* ${BLOG_HEADING} */\n.blog-article-spacer { display: none !important; }\n`;
  assert.equal(componentPartCheck(bad).ok, false);
});
