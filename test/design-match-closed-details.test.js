// design-match.mjs measureSections(): text inside a CLOSED <details> is not shown, so it is not measured (2 Dec 2026,
// Wellness About). The design's "Read My Full Story" row is a closed <details>; Chrome still gives the hidden paragraph
// boxes, and the old measure counted it as shown: the gate asked for a SPACE BOTTOM of 33px (1440) / -108px (390) that
// no built page can have (pilot zz-direct-about, Wellness new-about). The summary and an OPEN details are measured.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const PAGE = `<html><body style="margin:0"><main><section style="position:relative;padding:40px">
  <p>Visible story text above the row.</p>
  <details class="more"><summary>Read My Full Story</summary><div><p>My own experiences during pregnancy were hidden.</p></div></details>
  <details open><summary>Education and Training</summary><div><p>Board certifications are shown.</p></div></details>
</section></main></body></html>`;

test('text in a closed <details> is not measured; its summary and an open <details> are', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 800, height: 900 } });
    await p.setContent(PAGE);
    const { sections } = await p.evaluate(measureSections, { built: false });
    const words = sections[0].texts.map((t) => t.text);
    assert.ok(words.some((t) => t.startsWith('Read My Full Story')), `the closed row's summary is measured: ${words}`);
    assert.ok(!words.some((t) => t.startsWith('My own experiences')), `the hidden paragraph is not measured (old code: it was): ${words}`);
    assert.ok(words.some((t) => t.startsWith('Board certifications')), 'the open details content is measured');
  } finally { await browser.close(); }
});
