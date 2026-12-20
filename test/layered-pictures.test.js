// 14 Dec 2026: a picture lying wholly inside a bigger picture (a book cover on its faded backdrop, as an approved design
// draws it) is layered pictures, not an overlap; a picture that only partly covers another still counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureCall } from '../squarespace/quick-measure.mjs';

const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACw=';
const PAGE = (inner) => `<!doctype html><style>body{margin:0}section{position:relative}
.fluid-engine{display:grid;grid-template-columns:repeat(24,1fr);grid-template-rows:repeat(12,40px);row-gap:0;width:1440px}
.fe-block{position:relative}.sqs-block{height:100%}img{display:block;width:100%;height:100%}</style>
<section data-section-id="s1"><div class="fluid-engine">
<div class="fe-block fe-block-back" style="grid-area:1/12/12/22"><div class="sqs-block image-block"><img alt="" src="${GIF}"></div></div>
${inner}
</div></section>`;

test('a picture wholly inside a bigger picture is layered, not an overlap; a partly covering one still counts', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(PAGE(`<div class="fe-block fe-block-book" style="grid-area:3/13/10/20;z-index:2"><div class="sqs-block image-block"><img alt="" src="${GIF}"></div></div>`));
    const inside = await p.evaluate(measureCall({ watch: [] }));
    assert.ok(!inside.faults.some((f) => f.type === 'overlap'), `layered: ${JSON.stringify(inside.faults.filter((f) => f.type === 'overlap'))}`);
    await p.setContent(PAGE(`<div class="fe-block fe-block-book" style="grid-area:3/8/10/15;z-index:2"><div class="sqs-block image-block"><img alt="" src="${GIF}"></div></div>`));
    const partly = await p.evaluate(measureCall({ watch: [] }));
    assert.ok(partly.faults.some((f) => f.type === 'overlap'), 'a picture half over another is still an overlap: ' + JSON.stringify(partly.faults));
  } finally {
    await b.close();
  }
});

test('a form right under its heading is no button gap; a button right under a text still is (14 Dec 2026)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const PAGE2 = (below) => `<!doctype html><style>body{margin:0}section{position:relative}
.fluid-engine{display:grid;grid-template-columns:repeat(24,1fr);grid-template-rows:repeat(12,40px);row-gap:0;width:1440px}
.fe-block{position:relative}p{margin:0;font:16px/20px sans-serif}input,button{display:block;height:40px}</style>
<section data-section-id="s1"><div class="fluid-engine">
<div class="fe-block fe-block-head" style="grid-area:1/2/2/12"><div class="sqs-block html-block"><div class="sqs-block-content"><p>Stay in sync</p></div></div></div>
${below}
</div></section>`;
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(PAGE2('<div class="fe-block fe-block-form" style="grid-area:2/2/6/12"><div class="sqs-block sqs-block-form"><form><input placeholder="First name"><button class="sqs-button-element--primary">Send</button></form></div></div>'));
    const form = await p.evaluate(measureCall({ watch: [] }));
    assert.ok(!form.faults.some((f) => f.type === 'button-gap'), `a form: ${JSON.stringify(form.faults.filter((f) => f.type === 'button-gap'))}`);
    await p.setContent(PAGE2('<div class="fe-block fe-block-btn" style="grid-area:2/2/3/12"><div class="sqs-block button-block"><a class="sqs-block-button-element sqs-button-element--primary" style="display:block;height:40px">Send</a></div></div>'));
    const btn = await p.evaluate(measureCall({ watch: [] }));
    assert.ok(btn.faults.some((f) => f.type === 'button-gap'), `a button right under a text is still a button gap: ${JSON.stringify(btn.faults)}`);
  } finally {
    await b.close();
  }
});
