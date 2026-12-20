// A SEE-THROUGH Squarespace shape block (fill white at 6% on a dark section) is measured as the colour SEEN: the fill
// mixed over the section's colour (15 Dec 2026). Before, the live measure took the path's rgba fill as solid white, so
// every white text on such a card was "BASIC CONTRAST #FFFFFF on #FFFFFF" and the card "COLOUR fill design dark, built
// #FFFFFF". Neutral made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const shape = (left, top, w, h, fill) => `<div class="fe-block" style="position:absolute;left:${left}px;top:${top}px;width:${w}px;height:${h}px"><div class="sqs-block-content" style="width:100%;height:100%">
<div class="sqs-shape-block-container" style="width:100%;height:100%"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="M0 0 H${w} V${h} H0 Z" style="fill:${fill}"></path></svg></div></div></div>`;

test('(real Chrome) a live shape at 6% white on a dark section reads as the mixed colour; an opaque one stays as it is', async () => {
  const { measureElements } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<body style="margin:0"><section style="position:relative;height:600px;background:rgb(61,48,72)">
      ${shape(80, 40, 600, 200, 'rgba(255,255,255,0.06)')}${shape(760, 40, 600, 200, 'rgb(200,180,140)')}</section></body>`);
    const els = (await p.evaluate(measureElements)).sections[0].els.filter((e) => e.kind === 'shape');
    const see = els.find((e) => e.x < 400); const solid = els.find((e) => e.x > 700);
    assert.ok(see && solid, JSON.stringify(els));
    // 255*.06 + 61*.94 = 72.6; 255*.06 + 48*.94 = 60.4; 255*.06 + 72*.94 = 83
    assert.deepEqual(see.fill.slice(0, 3), [73, 60, 83], `see-through card: ${JSON.stringify(see.fill)}`);
    assert.deepEqual(solid.fill.slice(0, 3), [200, 180, 140]);
  } finally { await b.close(); }
});
