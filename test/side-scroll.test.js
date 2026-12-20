// The free-design side-scroll check must catch a phone page that is wider than the screen (29 Nov 2026: the Kestrel
// Shop page was 509 px wide at 390 and the old check, scrollWidth - innerWidth, said nothing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { sideScroll } from '../scripts/side-scroll.mjs';

const TOO_WIDE = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0}.bar{display:flex;flex-direction:column;flex-wrap:wrap}.chips{display:flex;gap:8px;white-space:nowrap}.chips b{flex:none;width:120px}</style>
<div class="bar"><div class="chips"><b>All</b><b>Muscle</b><b>Performance</b><b>Strength</b></div></div>`;
const FITS = `<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><p>fits</p>`;

async function phonePage(b, html) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.setContent(html);
  return { p, ctx };
}

test('side scroll on a phone page is found by the screen width (the old innerWidth check misses it)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const { p, ctx } = await phonePage(b, TOO_WIDE);
    const r = await sideScroll(p, 390);
    assert.ok(r.over > 0, `expected side scroll, got ${r.over}`);
    assert.ok(r.wide.some((x) => x.startsWith('div.chips') || x.startsWith('b')), r.wide.join(','));
    const old = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.equal(old, 0, 'the old check (innerWidth) is blind on a phone tab; if this changes, keep the new check anyway');
    await ctx.close();
    const ok = await phonePage(b, FITS);
    assert.equal((await sideScroll(ok.p, 390)).over, 0);
    await ok.ctx.close();
  } finally {
    await b.close();
  }
});
