// recipes/labels-mono.mjs (1 Dec 2026, Lumo's finish gate): the design's small labels have wide letter spacing; the
// build made them Paragraph 3 (no spacing). The old way left them as <p class="sqsrte-small">; now a one-paragraph
// label block becomes native Monospace (<pre><code>), keeping its words and colour, in capitals when the design shows
// them so. Longer texts, links and several paragraphs are never changed.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { monoHtml, labelChanges } from '../squarespace/recipes/labels-mono.mjs';

const label = '<p class="sqsrte-small" style="white-space:pre-wrap;" data-rte-preserve-empty="true"><strong><span class="sqsrte-text-color--custom" style="color: #FFE19D;">Events &amp; Catering</span></strong></p>';

test('a one-paragraph label becomes Monospace with its colour, in capitals when asked', () => {
  assert.equal(monoHtml(label), '<pre><code><span class="sqsrte-text-color--custom" style="color: #FFE19D;">Events &amp; Catering</span></code></pre>');
  assert.equal(monoHtml(label, true), '<pre><code><span class="sqsrte-text-color--custom" style="color: #FFE19D;">EVENTS &amp; CATERING</span></code></pre>');
});

test('links, several paragraphs and long texts stay as they are', () => {
  assert.equal(monoHtml('<p><a href="/x">Menu</a></p>'), null);
  assert.equal(monoHtml('<p>a</p><p>b</p>'), null);
  assert.equal(monoHtml(`<p>${'word '.repeat(20)}</p>`), null);
});

test('only blocks whose whole text is a design label change', () => {
  const blk = (id, html) => ({ content: { value: { id: `yui_${id}`, definitionName: 'website.components.html', value: { html } } }, layout: {} });
  const doc = { regions: [{ sections: [{ id: 'sec1234567890ab', fluidEngineContext: { gridContents: [blk('1', label), blk('2', '<h2>Events &amp; Catering for you</h2>')] } }] }] };
  const { sections, done } = labelChanges(doc, [['EVENTS & CATERING', true]]);
  assert.equal(done.length, 1);
  assert.deepEqual(sections[0].blocks.map((b) => b.id), ['1']);
  assert.match(sections[0].blocks[0].html, /^<pre><code>.*EVENTS &amp; CATERING/);
});

test('a label paragraph inside a bigger block becomes Monospace, the heading under it stays', () => {
  const html = '<p class="sqsrte-small"><span style="color: #FFE19D;">Event &amp; Catering Quote</span></p><h1>YOUR INSTANT QUOTE.</h1>';
  const blk = { content: { value: { id: 'yui_9', definitionName: 'website.components.html', value: { html } } }, layout: {} };
  const doc = { regions: [{ sections: [{ id: 'sec1234567890ab', fluidEngineContext: { gridContents: [blk] } }] }] };
  const { sections } = labelChanges(doc, [['Event & Catering Quote', true]]);
  assert.equal(sections[0].blocks[0].html, '<pre><code><span style="color: #FFE19D;">EVENT &amp; CATERING QUOTE</span></code></pre><h1>YOUR INSTANT QUOTE.</h1>');
});
