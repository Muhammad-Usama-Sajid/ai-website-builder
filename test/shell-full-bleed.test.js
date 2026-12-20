// The drawing's section frame = the built section's width (12 Dec 2026, FutureWave: an inset template Home section
// made every drawing boxed, while build-from-layout writes background-width--full-bleed on every section).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fullBleedSection } from '../scripts/layout-shell.mjs';
import { SECTION_LAYOUT } from '../squarespace/build-from-layout.mjs';

test('an inset shell section is drawn full width, like the build', () => {
  const tpl = '<section class="page-section full-bleed-section layout-engine-section background-width--inset section-height--custom content-width--wide">';
  const out = fullBleedSection(tpl);
  assert.ok(!/background-width--inset/.test(out));
  assert.ok(out.includes(SECTION_LAYOUT.backgroundWidth));
  assert.equal(fullBleedSection(out), out);
});

test('a sample block is kept shown: no animation start class (12 Dec 2026, FutureWave: invisible buttons)', async () => {
  const { shownState } = await import('../scripts/layout-shell.mjs');
  const html = '<div class="sqs-block-button-container sqs-stretched preFade" data-animation-role="button"><a>Go</a></div><img class="x preSlide">';
  const out = shownState(html);
  assert.ok(!/pre(Fade|Slide)/.test(out));
  assert.ok(out.includes('sqs-stretched"'));
});

test('the button sample is drawn natural width unless the list says Fill (12 Dec 2026, FutureWave)', async () => {
  const { buttonSampleFit } = await import('../scripts/layout-shell.mjs');
  const html = '<div class="sqs-block-button-container sqs-button-block-container-system_desktop sqs-block-button-container--center sqs-stretched" data-animation-role="button"><a>Go</a></div>';
  const out = buttonSampleFit(html);
  assert.ok(!out.includes('sqs-stretched'));
  assert.ok(out.includes('sqs-block-button-container--center"'));
});
