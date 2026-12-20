// 17 Dec 2026 (orla label-line fix, Contact round 41): the live site writes a Monospace label as <pre><code>words</code></pre>
// and the site look part draws its red line as an IN-FLOW ::after of the flex <pre> (gap 18px), as the designs do. The <pre>
// has no own words, so measureElements' general ::before / ::after path ALSO took that line and put it at the label's
// LEFT edge (a non-absolute pseudo = its box's left), over the words: 4 false "BASIC LINE OVER TEXT" at 1440 + 390.
// The label path (the text unit's flex ::after) measures it right: ONE line, after the words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements } from '../scripts/design-grid-match.mjs';

test('(real Chrome) a <pre><code> label with an in-flow ::after line gives ONE line, after the words, never over them', async () => {
  const html = `<body style="margin:0"><style>pre.lab{display:flex;align-items:center;gap:18px;margin:0;font:13px monospace;white-space:pre-wrap}
pre.lab::after{content:"";width:110px;height:1px;background:#C1081B;flex:none}</style>
<section style="position:relative;height:300px"><div style="position:absolute;left:100px;top:50px;width:600px"><pre class="lab"><code>MEET THE AUTHOR</code></pre></div></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); const els = (await p.evaluate(measureElements)).sections[0].els;
    const word = els.find((e) => e.kind === 'text' && e.text === 'meet the author'); assert.ok(word, 'the label words');
    const lines = els.filter((e) => e.kind === 'line');
    assert.equal(lines.length, 1, `one line only: ${JSON.stringify(lines)}`);
    assert.ok(lines[0].labelLine && lines[0].w === 110, JSON.stringify(lines[0]));
    assert.ok(lines[0].x >= word.x + word.w + 10 && lines[0].x <= word.x + word.w + 26, `after the words: ${lines[0].x} vs ${word.x + word.w}`);
  } finally { await b.close(); }
});
