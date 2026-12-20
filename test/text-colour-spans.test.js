// 19 Dec 2026 (samleedesign Home): every heading's italic words were gold / emerald in the approved design
// ("comes <em>to you</em>", em {color: gold}), but the measure kept only "<em>to you</em>", so the list, the grid page and
// the built page showed them in the heading's own colour (white / black). Now the measure marks an inline part whose
// colour differs from its parent's, and the list words get the editor's own colour span (sqsrte-text-color--<slot>).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements, textColourSpans, listItemHtml } from '../scripts/design-grid-match.mjs';

const SLOTS = { white: '#F7EFE4', lightAccent: '#E8C4C0', accent: '#C9A15A', darkAccent: '#0F3B2E', black: '#1A1412' };

test('a coloured part becomes the editor\'s colour span by its site colour name', () => {
  assert.equal(textColourSpans('Luxury beauty that comes <em>\u0003201,161,90\u0004to&nbsp;you\u0005</em>', SLOTS, { own: 'white' }),
    'Luxury beauty that comes <em><span class="sqsrte-text-color--accent">to&nbsp;you</span></em>');
  assert.equal(textColourSpans('A <em>\u000315,59,46\u0004b\u0005</em>', SLOTS, { own: 'darkAccent' }), 'A <em>b</em>', 'the block\'s own colour: no span');
  const notes = [];
  assert.equal(textColourSpans('x <em>\u0003255,0,0\u0004red\u0005</em>', SLOTS, { notes }), 'x <em>red</em>', 'not a site colour: plain words');
  assert.equal(notes.length, 1);
  assert.equal(listItemHtml('<p>a <em>\u00031,2,3\u0004b\u0005</em></p>'), 'a <em>b</em>', 'list points never keep the marks');
});

test('(real Chrome) the measure marks an italic word in its own colour (old code: no mark, the colour was lost)', async () => {
  const html = `<body style="margin:0;background:#0F3B2E"><style>h1{font:48px serif;color:#F7EFE4;margin:0} h1 em{color:#C9A15A} p em{color:inherit}</style>
<section style="position:relative;height:400px;padding:100px"><h1>Luxury beauty that comes <em>to&nbsp;you</em></h1><p style="color:#F7EFE4">plain <em>same colour</em></p></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html);
    const texts = (await p.evaluate(measureElements)).sections[0].els.filter((e) => e.kind === 'text');
    const h = texts.find((t) => /luxury/i.test(t.text)); const q = texts.find((t) => /plain/i.test(t.text));
    assert.ok(h && /\u0003201,161,90\u0004/.test(h.html), `the gold word is marked: ${JSON.stringify(h?.html)}`);
    assert.ok(q && !/\u0003/.test(q.html), `a word in its parent's colour is not marked: ${JSON.stringify(q?.html)}`);
    assert.equal(textColourSpans(h.html.replace(/<(?!\/?em\b)[^>]+>/g, ''), SLOTS, { own: 'white' }).includes('sqsrte-text-color--accent'), true);
  } finally { await b.close(); }
});
