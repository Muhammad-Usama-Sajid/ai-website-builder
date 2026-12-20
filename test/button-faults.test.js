// The free-design build must report a button whose words break onto 2 lines, or that sticks out of the content edge
// (30 Nov 2026, Moms On Duty Home v2: "SEE OPEN / DATES" in a narrow grid column; the side-scroll check said nothing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { buttonFaults } from '../scripts/button-faults.mjs';
import { sideScroll } from '../scripts/side-scroll.mjs';

// a band like the Home "Book in a minute" row: text that may not break + a button in an auto column
const BAND = (btnCss, width = 600) => `<!doctype html><style>body{margin:0}
.wrap{width:${width}px;padding:0 40px;display:grid;grid-template-columns:1fr auto;gap:30px;align-items:center}
.flow{white-space:nowrap;width:460px}.btn{display:inline-flex;padding:0 30px;font:600 14px/1 sans-serif;letter-spacing:.12em;${btnCss}}</style>
<section><div class="wrap"><div class="flow">Choose a class - Pick a date and pay - Meet us there</div>
<a class="btn" href="#">See open dates</a></div></section>`;

async function desk(b, html) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 800 } });
  const p = await ctx.newPage();
  await p.setContent(html);
  return { p, ctx };
}

test('a button that wraps or sticks out is reported (the side-scroll check misses both)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    let t = await desk(b, BAND(''));
    const wrapped = await buttonFaults(t.p);
    assert.ok(wrapped.some((x) => x.startsWith('WRAPS a.btn')), wrapped.join(' | '));
    assert.equal((await sideScroll(t.p, 1440)).over, 0, 'the old check sees nothing here');
    await t.ctx.close();

    t = await desk(b, BAND('white-space:nowrap'));
    const outside = await buttonFaults(t.p);
    assert.ok(outside.some((x) => x.startsWith('OUTSIDE a.btn')), outside.join(' | '));
    await t.ctx.close();

    t = await desk(b, BAND('white-space:nowrap', 900));
    assert.deepEqual(await buttonFaults(t.p), []);
    await t.ctx.close();
  } finally {
    await b.close();
  }
});
