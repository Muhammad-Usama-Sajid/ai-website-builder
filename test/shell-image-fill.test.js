// 17 Dec 2026 (orla look round 41): after the owner published, the shell page "home" was the NEW Home, whose first
// picture is a Fit one. Its sample markup kept "--image-component-container-width: 144.5px", so every designed picture
// was drawn 145px wide (envelope-seal 145x621 for a 486x608 design). The shell's image sample must be a FILL picture at
// 100% of its block (design-from-layout.mjs imageFitHtml makes Fit from Fill where the list says so).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillImageSample, isFitImageSample } from '../scripts/layout-shell.mjs';
import { imageFitHtml } from '../scripts/design-from-layout.mjs';

const FIT = '<div class="fe-block"><div class="sqs-block image-block"><div class="fluid-image-component-root" style="--image-component-object-fit: contain; --image-component-native-aspect-ratio: 2.125; --image-component-container-height: 100%; --image-component-container-width: 144.5px;"><div class="fluid-image-container sqs-image-content content-fit" style="object-fit: contain"><img data-stretch="false" src="%%SRC%%" style="display:block;object-fit: var(--image-component-object-fit);"></div></div></div></div>';

test('a Fit image sample (fixed 144.5px container) becomes a FILL sample at 100% of its block', () => {
  assert.ok(isFitImageSample(FIT));
  const h = fillImageSample(FIT);
  assert.ok(!/144\.5px/.test(h), h);
  assert.match(h, /--image-component-container-width: 100%/);
  assert.match(h, /data-stretch="true"/); assert.match(h, /content-fill/); assert.match(h, /--image-component-object-fit: cover/);
  assert.ok(!isFitImageSample(h));
  assert.equal(fillImageSample(h), h, 'a Fill sample stays as it is');
});

test('the design still turns the Fill sample into Fit where the list says "fit"', () => {
  const fit = imageFitHtml(fillImageSample(FIT), 'fit');
  assert.match(fit, /data-stretch="false"/); assert.match(fit, /content-fit/); assert.match(fit, /--image-component-object-fit:\s*contain/);
  assert.ok(!/144\.5px/.test(fit), 'no fixed container width comes back');
});

test('the image sample has NO overlay (19 Dec 2026, samleedesign: the template hero sample darkened every drawn picture)', () => {
  const dark = FIT.replace('--image-component-object-fit: contain;', '--image-component-object-fit: contain; --image-component-overlay-opacity: 1; --image-component-overlay-blend-mode: multiply;');
  const h = fillImageSample(dark);
  assert.match(h, /--image-component-overlay-opacity: 0;/);
  assert.equal(fillImageSample(h), h);
});
