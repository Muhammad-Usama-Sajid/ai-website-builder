// 14 Dec 2026 (a site's Case Studies page): "PARTS SHORT LINES: the design has 3 short line(s) in rgb(207,227,241), the
// built page 0" while the 3 native line blocks were there: Squarespace keeps the theme line colour see-through
// (rgba(0,112,184,.2)), and the check skipped every colour under 50%. On white that line IS rgb(204,226,241).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { inventory } from '../squarespace/parts-check.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

test('a see-through short line is read in the colour a visitor sees', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await p.setContent(`<html><body style="margin:0"><main><section style="position:relative;height:600px"><div class="section-background" style="position:absolute;inset:0;background:#FFFFFF"></div>
      <div style="position:relative;padding:100px"><hr style="border:0;height:1px;width:40px;margin:8px 0;background-color:rgba(0,112,184,0.2)"><p>Case study</p></div>
    </section></main></body></html>`);
    const inv = await p.evaluate(inventory);
    const r = (inv.rules ?? []).find((x) => x.w === 40);
    assert.ok(r, `the line is read (old code: skipped): ${JSON.stringify(inv.rules)}`);
    assert.ok(Math.abs(r.color.r - 204) <= 3 && Math.abs(r.color.g - 226) <= 3 && Math.abs(r.color.b - 241) <= 3, JSON.stringify(r.color));
  } finally { await browser.close(); }
});
