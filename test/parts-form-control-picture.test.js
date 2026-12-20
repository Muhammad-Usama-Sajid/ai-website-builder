// The parts check counts PHOTOS; a form control's background picture (the design's <select> draws its chevron as an svg
// background) is not one (2 Dec 2026, TEST SITE Quillmoor: "PICTURES: the design has 8, the built page 7" with every
// photo built). Headless Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { inventory } from '../squarespace/parts-check.mjs';

test('a select with an svg background arrow is not a picture; a real background photo still is', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 800, height: 600 } });
    const svg = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8'%3E%3Cpath d='m1 1 5 5 5-5'/%3E%3C/svg%3E";
    await p.setContent(`<body style="margin:0"><select style="display:block;width:520px;height:52px;background:#fff url(&quot;${svg}&quot;) no-repeat right 16px center"><option>Fitted furniture</option></select>
      <div style="width:300px;height:200px;background:url(&quot;${svg}&quot;) center/cover"></div></body>`);
    const inv = await p.evaluate(inventory);
    assert.equal(inv.pictures.length, 1, 'only the div with a background photo');
  } finally { await b.close(); }
});
