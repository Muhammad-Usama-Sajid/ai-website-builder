// Owner 8 Dec 2026 (WRK HRD Personal Training map): "the live check must wait for code-block embeds (maps) to load
// before measuring; a map is not an empty space". The try could not run the map's script, so the map block looked
// empty and gave false phone-space faults (the save needed a forced switch). Now:
//   - the try marks new code with a script (data-quick-embed) and the measure counts it as its whole block;
//   - after loading a page, quick.mjs waits (at most 20 s) until each script code block drew something, else marks it;
//   - a DRAWN map is measured by its real box, so a real gap under it (the 78px gap at 1440) is still found.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { measureCall, embedsCall, EMBED_RX } from '../squarespace/quick-measure.mjs';

// a section: a heading at the top, then a code block 400px tall holding a map div (300px) and its script
const PAGE = (mapInner = '') => `<!doctype html><style>body{margin:0}section{position:relative}
.fluid-engine{display:grid;grid-template-columns:repeat(24,1fr);grid-template-rows:repeat(10,40px);row-gap:0;width:1440px}
.fe-block{position:relative}</style>
<section data-section-id="s1"><div class="fluid-engine">
<div class="fe-block fe-block-head" style="grid-area:1/2/2/20"><div class="sqs-block-content"><h2 style="margin:0;font:32px/40px sans-serif">Where I coach</h2></div></div>
<div class="fe-block fe-block-map" style="grid-area:2/2/12/20"><div class="sqs-block sqs-block-code"><div class="sqs-block-content">
<div id="the-map" style="height:300px">${mapInner}</div><script>/* the map script (not run in a try) */</script></div></div></div>
</div></section>`;

const bandOf = (m) => m.bands.find((b) => b.sec === 's1');

test('a map that has not drawn counts as its whole block once marked; a drawn map is measured by its real box', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    // 1. not drawn: the block looks empty (the old false gap), embedsPending finds it, marking fills it
    await p.setContent(PAGE());
    const before = bandOf(await p.evaluate(measureCall({ watch: [] })));
    assert.ok(before.px >= 300, `unmarked, the empty map block is a big gap (${before.px}px)`);
    assert.equal(await p.evaluate(embedsCall(false)), 1, 'one code block with a script drew nothing');
    assert.equal(await p.evaluate(embedsCall(true)), 1);
    assert.equal(await p.evaluate(() => document.querySelector('.fe-block-map').getAttribute('data-quick-embed')), '1');
    const marked = await p.evaluate(measureCall({ watch: [] }));
    assert.ok(!bandOf(marked) || bandOf(marked).px < 10, `marked, the map is no empty space (${JSON.stringify(bandOf(marked))})`);
    assert.ok(!marked.faults.some((f) => f.type === 'spill' && f.ids === 'map'), 'the whole block is no spill');

    // 2. drawn (tiles in a 300px box inside a 400px block): no pending embed, and the real gap under it stays
    await p.setContent(PAGE('<div style="height:300px;background:#ddd"><img alt="" style="width:256px;height:256px" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></div>'));
    assert.equal(await p.evaluate(embedsCall(false)), 0, 'a drawn map is not waited for');
    const drawn = bandOf(await p.evaluate(measureCall({ watch: [] })));
    assert.ok(drawn && drawn.at === 'bottom' && drawn.px >= 50, `the real gap under a drawn map is still found (${JSON.stringify(drawn)})`);
  } finally {
    await b.close();
  }
});

test('the try marks new html with a script, the view waits for maps, a code copy gets its html', () => {
  assert.ok(EMBED_RX.test('<div id="m"></div><script src="leaflet.js"></script>'));
  assert.ok(EMBED_RX.test('<iframe src="https://www.openstreetmap.org/export/embed.html"></iframe>'));
  assert.ok(!EMBED_RX.test('<p>Plain text</p>'));
  const q = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(q, /await scrollAll\(\); curW = width;\n  await waitEmbeds\(\);/, 'every page load waits for maps');
  assert.match(q, /EMBED_RX\.test\(t\.html\) \? \{ \.\.\.t, embed: true \}/, 'touched html with a script is marked');
  assert.match(q, /cl\.querySelector\('\.sqs-html-content'\) \?\? cl\.querySelector\('\.sqs-block-content'\)/, 'a code copy gets its html');
});
