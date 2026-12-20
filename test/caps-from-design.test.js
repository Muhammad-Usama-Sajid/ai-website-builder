// recipes/caps-from-design.mjs (1 Dec 2026, Lumo's finish gate): design labels in capitals by CSS were built in
// small letters ("New York City" for the design's "NEW YORK CITY"); the page-level fix writes the words in capitals.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capsHtml, capsChanges } from '../squarespace/recipes/caps-from-design.mjs';
test('only whole text runs that the design shows in capitals', () => {
  const caps = ['New York City', '01 — Fried Sweets', 'of NY'];
  assert.equal(capsHtml('<p class="sqsrte-small"><strong><span style="color: #FFE19D;">New York City</span></strong></p>', caps), '<p class="sqsrte-small"><strong><span style="color: #FFE19D;">NEW YORK CITY</span></strong></p>');
  assert.equal(capsHtml('<p>01 &mdash; Fried Sweets</p>', caps), '<p>01 &mdash; FRIED SWEETS</p>');
  assert.equal(capsHtml('<p>01 — Fried Sweets</p>', caps), '<p>01 — FRIED SWEETS</p>');
  assert.equal(capsHtml('<p>Visit New York City today</p>', caps), '<p>Visit New York City today</p>', 'part of a longer text stays');
  assert.equal(capsHtml('<div><style>.hero-ny p{color:#fff}</style><p>of NY</p></div>', caps), '<div><style>.hero-ny p{color:#fff}</style><p>OF NY</p></div>', 'code block: CSS untouched');
});
test('a page document gives one html change per block', () => {
  const g = (id, value) => ({ content: { value: { id: `yui_${id}`, value } } });
  const doc = { regions: [{ sections: [{ id: 'abcdef123456zz', fluidEngineContext: { gridContents: [g('1', { html: '<p>New York City</p>' }), g('2', { html: '<p>Hello</p>' }), g('3', { buttonText: 'x' })] } }] }] };
  const { sections } = capsChanges(doc, ['new york city']);
  assert.deepEqual(sections, [{ n: 1, id: 'abcdef123456', blocks: [{ id: '1', html: '<p>NEW YORK CITY</p>' }] }]);
});
import { capsOnly } from '../squarespace/recipes/caps-from-design.mjs';
test('a text the design ALSO shows as typed is left as it is (Kunafa Cups strip word + card heading)', () => {
  assert.deepEqual(capsOnly({ caps: ['Kunafa Cups', 'New York City', "Lumo's"], plain: ['Kunafa Cups', "Lumo's", 'Other'] }), ['New York City']);
});
