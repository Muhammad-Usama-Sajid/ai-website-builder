// recipes/text-colours.mjs: a design text shown in another colour on the built page gets the editor's colour span
// (30 Nov 2026: the build made every label and muted paragraph navy on all Harbor Health pages).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colourChanges } from '../squarespace/recipes/text-colours.mjs';

const c = (r, g, b) => ({ r, g, b, a: 1 });
const block = (id, html, kind = 'website.components.html') => ({ content: { value: { id: `yui_3_${id}`, definitionName: kind, value: { html } } }, layout: {} });
const doc = { regions: [{ sections: [
  { id: 'aaaaaaaaaaaa1', fluidEngineContext: { gridContents: [block('111', '<pre><code>Three pathways</code></pre><h2>Find your path</h2>')] } },
  { id: 'bbbbbbbbbbbb2', fluidEngineContext: { gridContents: [
    block('222', '<p style="white-space:pre-wrap;">Body text in grey &amp; calm.</p>'),
    block('333', '<p>Code text here</p>', 'website.components.code'),
  ] } },
] }] };

test('labels and paragraphs shown in the wrong colour get the colour span, in the right section', () => {
  const texts = {
    design: [{ y: 10, text: 'Three pathways', color: c(191, 96, 46) }, { y: 50, text: 'Body text in grey & calm.', color: c(83, 99, 107) },
      { y: 60, text: 'Find your path', color: c(14, 42, 59) }, { y: 70, text: 'Code text here', color: c(83, 99, 107) }],
    built: [{ y: 10, text: 'Three pathways', color: c(14, 42, 59) }, { y: 50, text: 'Body text in grey & calm.', color: c(14, 42, 59) },
      { y: 60, text: 'Find your path', color: c(14, 42, 59) }, { y: 70, text: 'Code text here', color: c(14, 42, 59) }],
  };
  const { sections, done, notFound } = colourChanges(doc, texts);
  assert.equal(done.length, 2);
  assert.deepEqual(sections.map((s) => [s.n, s.id, s.blocks.map((b) => b.id)]), [[1, 'aaaaaaaaaaaa', ['111']], [2, 'bbbbbbbbbbbb', ['222']]]);
  assert.match(sections[0].blocks[0].html, /<code><span class="sqsrte-text-color--accent">Three pathways<\/span><\/code>/);
  assert.match(sections[1].blocks[0].html, /<span class="sqsrte-text-color--custom" style="color: #53636B;">Body text in grey &amp; calm\.<\/span>/);
  assert.deepEqual(notFound, ['Code text here']);
});

test('a paragraph with a link and <br> inside is coloured whole; a wrong colour span is replaced', () => {
  const d2 = { regions: [{ sections: [{ id: 'dddddddddddd4', fluidEngineContext: { gridContents: [
    block('555', '<p class="sqsrte-small"><a href="/">Home</a> / Aesthetics<br>&amp; Hair</p>'),
    block('666', '<p><span class="sqsrte-text-color--custom" style="color: #53636B;">Sola Salon Studios<br>650 Bald Hill Road</span></p>'),
  ] } }] }] };
  const texts = {
    design: [{ y: 10, text: 'Home / Aesthetics & Hair', color: c(168, 187, 166) }, { y: 20, text: 'Sola Salon Studios 650 Bald Hill Road', color: c(29, 46, 56) }],
    built: [{ y: 10, text: 'Home / Aesthetics & Hair', color: c(250, 250, 248) }, { y: 20, text: 'Sola Salon Studios 650 Bald Hill Road', color: c(83, 99, 107) }],
  };
  const { sections, notFound } = colourChanges(d2, texts);
  assert.deepEqual(notFound, []);
  const h = Object.fromEntries(sections[0].blocks.map((b) => [b.id, b.html]));
  assert.equal(h['555'], '<p class="sqsrte-small"><span class="sqsrte-text-color--custom" style="color: #A8BBA6;"><a href="/">Home</a> / Aesthetics<br>&amp; Hair</span></p>');
  assert.equal(h['666'], '<p><span class="sqsrte-text-color--custom" style="color: #1D2E38;">Sola Salon Studios<br>650 Bald Hill Road</span></p>');
});

test('a text already in the right colour or already wrapped is left alone', () => {
  const texts = { design: [{ y: 10, text: 'Three pathways', color: c(191, 96, 46) }], built: [{ y: 10, text: 'Three pathways', color: c(191, 96, 46) }] };
  assert.equal(colourChanges(doc, texts).sections.length, 0);
  const wrapped = { regions: [{ sections: [{ id: 'cccccccccccc3', fluidEngineContext: { gridContents: [block('444', '<p><span class="sqsrte-text-color--accent">Three pathways</span></p>')] } }] }] };
  const t2 = { design: texts.design, built: [{ y: 10, text: 'Three pathways', color: c(14, 42, 59) }] };
  assert.equal(colourChanges(wrapped, t2).sections.length, 0);
});

test('a long paragraph is found by its first 160 characters (the parts check keeps only those), and a text with no twin is listed', () => {
  const long = 'Microneedling creates controlled microchannels in the skin. We then apply PRP prepared from your own blood, a concentration of platelets rich in growth factors, to complement your treatment.';
  const d = { regions: [{ sections: [{ id: 'cccccccccccc3', fluidEngineContext: { gridContents: [
    block('444', `<pre><code>PRP Microneedling</code></pre><h4>Refresh Your Skin.</h4><p style="white-space:pre-wrap;">${long}</p>`)] } }] }] };
  const cut = long.slice(0, 160);
  const texts = {
    design: [{ y: 100, text: cut, color: c(83, 99, 107) }, { y: 900, text: 'Only in the design here', color: c(83, 99, 107) }],
    built: [{ y: 100, text: cut, color: c(10, 34, 48) }],
    designHeight: 1000, builtHeight: 1000,
  };
  const { sections, done, notFound, noTwin } = colourChanges(d, texts);
  assert.deepEqual(notFound, []);
  assert.equal(done.length, 1);
  assert.match(sections[0].blocks[0].html, /<p style="white-space:pre-wrap;"><span class="sqsrte-text-color--custom" style="color: #53636B;">Microneedling[^<]*treatment\.<\/span><\/p>/);
  assert.match(sections[0].blocks[0].html, /<pre><code>PRP Microneedling<\/code><\/pre>/); // the label is not touched
  assert.deepEqual(noTwin, ['Only in the design here']);
});

test('the same words in several blocks: every copy gets its colour, not only the first', () => {
  const d = { regions: [{ sections: [{ id: 'dddddddddddd4', fluidEngineContext: { gridContents: [
    block('501', '<pre><code>What the research says</code></pre><p>One.</p>'),
    block('502', '<pre><code>What the research says</code></pre><p>Two.</p>'),
    block('503', '<pre><code>What the research says</code></pre><p>Three.</p>')] } }] }] };
  const texts = {
    design: [100, 200, 300].map((y) => ({ y, text: 'What the research says', color: c(191, 96, 46) })),
    built: [100, 200, 300].map((y) => ({ y, text: 'What the research says', color: c(14, 42, 59) })),
    designHeight: 1000, builtHeight: 1000,
  };
  const { sections } = colourChanges(d, texts);
  const html = sections[0].blocks.map((b) => b.html);
  assert.equal(html.length, 3);
  for (const h of html) assert.match(h, /<span class="sqsrte-text-color--accent">What the research says<\/span>/);
});

// 1 Dec 2026 (Lumo's): a change from dark text to light text (or back) is listed, never applied.
import { flips } from '../squarespace/recipes/text-colours.mjs';
test('dark/light flips are not applied', () => {
  assert.equal(flips({ r: 0, g: 0, b: 0 }, { r: 255, g: 225, b: 157 }), true, 'black -> cream on a white section');
  assert.equal(flips({ r: 255, g: 225, b: 157 }, { r: 92, g: 8, b: 0 }), true, 'cream -> maroon on a maroon card');
  assert.equal(flips({ r: 255, g: 255, b: 255 }, { r: 255, g: 225, b: 157 }), false, 'white -> cream');
  assert.equal(flips({ r: 0, g: 0, b: 0 }, { r: 122, g: 90, b: 78 }), false, 'black -> muted brown');
});

test('a text that is in the design twice is never painted by the whole-element path (Lumo Events: cream label on cream)', () => {
  const d = { regions: [{ sections: [
    { id: 'eeeeeeeeeeee5', fluidEngineContext: { gridContents: [block('777', '<pre><code>WHAT WE CATER</code></pre>')] } },
    { id: 'ffffffffffff6', fluidEngineContext: { gridContents: [block('888', '<p><a href="#x">WHAT WE CATER</a></p>')] } },
  ] }] };
  const texts = {
    design: [{ y: 10, text: 'What we cater', color: c(255, 225, 157) }, { y: 900, text: 'What we cater', color: c(92, 8, 0) }],
    built: [{ y: 10, text: 'What we cater', color: c(251, 241, 220) }, { y: 900, text: 'What we cater', color: c(92, 8, 0) }],
  };
  const { sections, notFound } = colourChanges(d, texts);
  assert.equal(sections.length, 0); // the old code painted block 777 cream
  assert.ok(notFound.some((x) => /more than once/.test(x)));
});
