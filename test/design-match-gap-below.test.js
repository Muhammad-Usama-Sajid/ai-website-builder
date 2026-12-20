// design-match.mjs SPACE BETWEEN SECTIONS, 2 Dec 2026 (Wellness Regenerative Aesthetics & Hair, review round 1): the
// design's closing band has margin-top:96px, so 96px of page background lies OUTSIDE both design sections. The old gate
// measured the panel section as ending at the panel (space under the last block 0) and never asked for the gap; the
// built panel touched the closing band and only the separate review saw it. Now the gap counts into the section above.
// Fails on the code before (archive/backups-2026-12-02/design-match.mjs.before-design-gap-below: h 331, no gapBelow,
// and the built page WITHOUT the gap passes spaceItems).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { measureSections, spaceItems } from '../squarespace/design-match.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const DESIGN = `<html><body style="margin:0;background:#FAFAF8"><main>
  <section style="padding:96px 0 0"><div style="margin:0 80px;height:235px;background:#2F6B5C;border-radius:16px"><p style="margin:0;padding:40px">Your provider</p></div></section>
  <section style="margin-top:96px;height:578px;background:#EDC9AE"><p style="margin:0;padding-top:120px">Explore</p></section>
</main></body></html>`;
const built = (gap) => `<html><body style="margin:0;background:#FAFAF8"><main>
  <section data-section-id="a" style="padding:96px 0 ${gap}px"><div style="margin:0 80px;height:235px;background:#2F6B5C;border-radius:16px"><p style="margin:0;padding:40px">Your provider</p></div></section>
  <section data-section-id="b" style="height:578px;background:#EDC9AE"><p style="margin:0;padding-top:120px">Explore</p></section>
</main></body></html>`;

test('a design gap between two sections is asked of the section above', async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(DESIGN); await p.waitForTimeout(100);
    const D = await p.evaluate(measureSections, {});
    assert.equal(D.sections[0].gapBelow, 96, `the 96px margin is found (old code: none), got ${D.sections[0].gapBelow}`);
    assert.equal(D.sections[0].h, 331 + 96, 'the panel section counts the gap');
    await p.setContent(built(0)); await p.waitForTimeout(100);
    const B0 = await p.evaluate(measureSections, { built: true });
    const touch = spaceItems(D.sections, B0.sections, [0, 1], 1440);
    assert.ok(touch.some((x) => /^SPACE (HEIGHT|BOTTOM) 1440px/.test(x)), `a panel touching the next band is an item: ${JSON.stringify(touch)}`);
    await p.setContent(built(96)); await p.waitForTimeout(100);
    const B1 = await p.evaluate(measureSections, { built: true });
    assert.equal(B1.sections[0].gapBelow, undefined, 'built sections are never changed');
    assert.deepEqual(spaceItems(D.sections, B1.sections, [0, 1], 1440), [], 'the same 96px of space below passes');
  } finally { await browser.close(); }
});
