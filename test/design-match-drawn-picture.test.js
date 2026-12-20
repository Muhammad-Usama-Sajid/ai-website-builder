// design-match.mjs measureSections(): a FIT picture (object-fit: contain) counts as the box it is DRAWN in, not its
// element box (2 Dec 2026, Wellness Regenerative Medicine s3: under the owner's rule an icon / symbol is a picture in a
// native image block with Fit; the gate measured the block - "ICON SIZE 97x67" - and the gaps to the block's empty
// band). Old code: the icon was the element box (120x120 here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const SVG = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="40"><rect width="60" height="40" fill="#b5652d"/></svg>');
const PAGE = `<html><body style="margin:0"><main>
<section style="position:relative;height:600px">
  <img id="i" src="data:image/svg+xml,${SVG}" style="position:absolute;left:100px;top:100px;width:120px;height:120px;object-fit:contain">
  <p style="position:absolute;top:300px;margin:0">Text</p>
</section></main></body></html>`;

test('a Fit (contain) picture is measured by its drawn box: 120x80 inside a 120x120 block (old: 120x120)', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(PAGE);
    await p.waitForFunction(() => document.getElementById('i').complete && document.getElementById('i').naturalWidth > 0);
    const { sections } = await p.evaluate(measureSections, { built: false });
    const ic = sections[0].icons.find((x) => x.l === 100);
    assert.ok(ic, JSON.stringify(sections[0].icons));
    assert.deepEqual([ic.w, ic.h, ic.t, ic.b], [120, 80, 120, 200]);
    const m = sections[0].media.find((x) => x.l === 100);
    assert.deepEqual([m.t, m.b], [120, 200], 'the gaps use the drawn picture too');
  } finally { await browser.close(); }
});
