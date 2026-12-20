// recipes/fix-links.mjs (30 Nov 2026): after the switch, links to /new-<slug> become /<slug> (only the client's slugs).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rewrite, linkChanges } from '../squarespace/recipes/fix-links.mjs';
test('only the given slugs, only whole addresses', () => {
  assert.equal(rewrite('<a href="/new-gallery">G</a> <a href="/new-gallery-old">x</a> <a href="/new-home">H</a>', ['gallery', 'home']), '<a href="/">H</a>'.length ? '<a href="/gallery">G</a> <a href="/new-gallery-old">x</a> <a href="/">H</a>' : '');
  assert.equal(rewrite('<a href="/new-about#team">A</a>', ['about']), '<a href="/about#team">A</a>');
  assert.equal(rewrite('<a href="/new-about">A</a>', ['gallery']), '<a href="/new-about">A</a>');
});
test('buttons, html and accordion texts of a page document', () => {
  const g = (id, value) => ({ content: { value: { id: `yui_${id}`, value } } });
  const doc = { regions: [{ sections: [{ id: 'abcdef123456zz', fluidEngineContext: { gridContents: [
    g('1', { buttonLink: '/new-gallery' }), g('2', { html: '<p><a href="/new-about">x</a></p>' }), g('3', { accordionItems: [{ title: 't', description: '<a href="/new-about">y</a>' }] }), g('4', { buttonLink: '/contact' }) ] } }] }] };
  const s = linkChanges(doc, ['gallery', 'about']);
  assert.deepEqual(s[0].blocks.map((b) => b.id), ['1', '2', '3']);
  assert.equal(s[0].blocks[0].value.buttonLink, '/gallery');
  assert.equal(s[0].blocks[1].html, '<p><a href="/about">x</a></p>');
  assert.equal(s[0].blocks[2].value.accordionItems[0].description, '<a href="/about">y</a>');
});
// 1 Dec 2026 (Lumo's finish gate): before the switch the hidden preview pages must link to each other.
import { rewriteToNew } from '../squarespace/recipes/fix-links.mjs';
test('--to-new: preview links go to the hidden /new- pages', () => {
  assert.equal(rewriteToNew('<a href="/catering-inquiry">Q</a> <a href="/catering-inquiry-old">x</a> <a href="/">H</a> <a href="/menu#a">M</a>', ['catering-inquiry', 'home', 'menu']),
    '<a href="/new-catering-inquiry">Q</a> <a href="/catering-inquiry-old">x</a> <a href="/new-home">H</a> <a href="/new-menu#a">M</a>');
  assert.equal(rewriteToNew('<a href="/new-menu">M</a> <a href="/about/team">T</a>', ['menu']), '<a href="/new-menu">M</a> <a href="/about/team">T</a>');
  const g = (id, value) => ({ content: { value: { id: `yui_${id}`, value } } });
  const doc = { regions: [{ sections: [{ id: 'abcdef123456zz', fluidEngineContext: { gridContents: [g('1', { buttonLink: '/catering-inquiry' }), g('2', { buttonLink: '/new-menu' })] } }] }] };
  const s = linkChanges(doc, ['catering-inquiry', 'menu'], { toNew: true });
  assert.deepEqual(s[0].blocks.map((b) => b.id), ['1']);
  assert.equal(s[0].blocks[0].value.buttonLink, '/new-catering-inquiry');
});
