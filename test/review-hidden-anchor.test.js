// 14 Dec 2026 (a new site's book page): a Squarespace button block keeps its desktop copy in the page, hidden on the
// phone (0x0 inside a display:none container). The review clicked that hidden copy at 390, nothing moved, and the sheet
// said "anchor Keep Me Updated -> #register OFF by 4681px". A link the visitor cannot see is not clicked. Neutral page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { clickables } from '../squarespace/review-page.mjs';

test('the review clicks only the anchor links a visitor can see', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const t = await b.newPage(); await t.setViewportSize({ width: 390, height: 800 });
    await t.setContent(`<section><div style="display:none"><a href="#join">Join now</a></div><div><a href="#join" style="display:block;height:50px">JOIN NOW</a></div></section><section id="join" style="height:900px">x</section>`);
    const { anchors } = await t.evaluate(clickables, { built: false });
    assert.deepEqual(anchors.map((a) => a.text), ['JOIN NOW']);
  } finally { await b.close(); }
});

test('an anchor whose smooth scroll starts late (1.1 s) is still followed to its section', async () => {
  const { tapAnchor } = await import('../squarespace/review-page.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const t = await b.newPage(); await t.setViewportSize({ width: 390, height: 800 });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'anchor-')); const file = path.join(dir, 'p.html');
    fs.writeFileSync(file, `<!doctype html><section style="height:1500px"><a href="#join" style="display:block;height:50px">JOIN</a></section><section id="join" style="height:1500px">x</section>
      <script>document.querySelector('a').addEventListener('click', (e) => { e.preventDefault(); setTimeout(() => document.getElementById('join').scrollIntoView(), 1100); });</script>`);
    await t.goto(pathToFileURL(file).href);
    await t.evaluate(clickables, { built: false });
    const r = await t.evaluate(tapAnchor, { i: 0, built: false });
    assert.equal(r.sec, 1); assert.ok(Math.abs(r.top) <= 2, JSON.stringify(r));
  } finally { await b.close(); }
});
