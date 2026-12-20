// A THIN Squarespace shape block (a 1-column shape at Scale 2% = a 0.9px vertical divider; a phone shape at Scale 3% =
// a 1px horizontal divider) is a LINE in the measure of a built page (15 Dec 2026). Before, every live shape under 8px
// was skipped, so built dividers seen at their places were "ORIGINAL STRICT ... MISSING line". Neutral made-up data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const shape = (left, top, w, h) => `<div class="fe-block" style="position:absolute;left:${left}px;top:${top}px;width:${w}px;height:${h}px"><div class="sqs-block-content" style="width:100%;height:100%">
<div class="sqs-shape-block-container" style="width:100%;height:100%"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><path d="M0 0 H${w} V${h} H0 Z" style="fill:#D8D0D6"></path></svg></div></div></div>`;

test('(real Chrome) a 0.9px live shape is a vertical line, a 1px wide shape a horizontal line; a small square stays out', async () => {
  const { measureElements } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<body style="margin:0"><section style="position:relative;height:600px;background:#fff">
      ${shape(400, 40, 0.9, 226)}${shape(100, 320, 344, 1)}${shape(700, 320, 5, 5)}</section></body>`);
    const els = (await p.evaluate(measureElements)).sections[0].els;
    const lines = els.filter((e) => e.kind === 'line');
    const v = lines.find((e) => e.h >= 200); const h = lines.find((e) => e.w >= 300);
    assert.ok(v && v.w <= 2 && Math.abs(v.x - 400) <= 1, `vertical line: ${JSON.stringify(els)}`);
    assert.ok(h && h.h <= 2, `horizontal line: ${JSON.stringify(els)}`);
    assert.ok(!els.some((e) => e.x >= 690 && e.x <= 710 && e.y >= 310 && e.y <= 330), 'a 5px square is no line and no shape');
  } finally { await b.close(); }
});
