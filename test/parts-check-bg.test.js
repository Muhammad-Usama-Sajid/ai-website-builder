// parts-check.mjs inventory(): a see-through text colour is mixed onto the background a visitor SEES. 1 Dec 2026
// (Cobalt New Home): the dark background was a code block BEHIND the text blocks (a sibling, not a parent), so the old
// check mixed white .76 onto white (or onto the light section colour the glow block covers) and reported 30 false "TEXT COLOUR ... built rgb(253,253,255)".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { inventory } from '../squarespace/parts-check.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

test('white .76 text over a sibling navy background block reads as grey-blue, not white', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    await p.setContent(`<html><body style="margin:0"><main><section style="position:relative;height:600px"><div class="section-background" style="position:absolute;inset:0;background:#F5F5FD"></div>
      <div style="position:absolute;inset:0;background:radial-gradient(400px 300px at 50% 50%,rgba(2,0,194,.8),transparent),#070826"></div>
      <div style="position:relative;padding:100px"><p style="color:rgba(255,255,255,.76);font-size:20px">Exploring the business world with Britain's best leaders</p></div>
    </section></main></body></html>`);
    const inv = await p.evaluate(inventory);
    const t = inv.texts.find((x) => /Exploring the business/.test(x.text));
    assert.ok(t, JSON.stringify(inv.texts));
    assert.ok(t.color.r < 210 && t.color.g < 210, `seen colour ${JSON.stringify(t.color)} (old code: 253,253,255)`);
  } finally { await browser.close(); }
});
