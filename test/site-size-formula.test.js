// Squarespace's text size formula, MEASURED on the practice site 3 Dec 2026 (tool fix phase 8,
// data/clients/mz03a56740cf/build/phase8/zz-size-probe.mjs): a size value v (rem) renders at
//   desktop min((v - 1) x 1.2vw + 1rem, v rem), phone (v - 1) x 1.2% of min(vh, 900) + 1rem.
// The OLD tool formula ((px - 16) / 17.28 + 1) set H1 84px as 4.935rem = 79px at 1440 (all headings too small).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planFromValues, renderedPx, remFor1440 } from '../squarespace/site-styles-data.mjs';

// the sizes measured on the practice site (value -> px), 3 Dec 2026
const MEASURED = [
  { v: 4.935, vw: 1440, vh: 900, px: 78.96 }, { v: 3.199, vw: 1440, vh: 900, px: 51.18 }, { v: 1.694, vw: 1440, vh: 900, px: 27.10 },
  { v: 4.935, vw: 1920, vh: 1080, px: 78.96 }, { v: 0.938, vw: 1696, vh: 1000, px: 14.74 }, { v: 0.938, vw: 1440, vh: 900, px: 14.93 },
  { v: 4.935, vw: 1024, vh: 768, px: 64.35 }, { v: 1.694, vw: 1024, vh: 768, px: 24.53 },
  { v: 4.935, vw: 390, vh: 844, px: 55.85 }, { v: 3.199, vw: 390, vh: 844, px: 38.27 }, { v: 0.938, vw: 390, vh: 844, px: 15.37 }, { v: 4.935, vw: 360, vh: 740, px: 50.94 },
];

test('renderedPx matches every size measured on the practice site (0.1px)', () => {
  for (const m of MEASURED) assert.ok(Math.abs(renderedPx(m.v, m) - m.px) < 0.1, `${m.v}rem at ${m.vw}x${m.vh}: ${renderedPx(m.v, m)} vs measured ${m.px}`);
});

test('remFor1440 gives the value that renders the design size at 1440 (the old formula gave 79px for 84px)', () => {
  const old = (px) => +(((px - 16) / 17.28) + 1).toFixed(3);
  assert.ok(renderedPx(old(84)) < 80, 'the old value renders about 79px (the bug)');
  for (const px of [84, 54, 28, 21, 17, 15, 12]) assert.ok(Math.abs(renderedPx(remFor1440(px)) - px) < 0.05, `${px}px -> ${remFor1440(px)}rem -> ${renderedPx(remFor1440(px))}px`);
  assert.equal(remFor1440(84), 5.25);
});

test('planFromValues writes the 1440 value for headings and paragraphs', () => {
  const doc = { masterSizes: ['heading-1-size', 'heading-2-size', 'normal-text-size', 'small-text-size'].map((name) => ({ name, value: { value: 1, unit: 'rem' } })) };
  const plan = planFromValues({ fonts: { headings: { px: { 'Heading 1': 84, 'Heading 2': 54 } }, paragraphs: { px: { 'Paragraph 2': 17, 'Paragraph 3': 15 } } } }, { only: ['sizes'] });
  for (const f of Object.values(plan)) if (typeof f === 'function') f(doc);
  const v = Object.fromEntries(doc.masterSizes.map((s) => [s.name, s.value.value]));
  assert.equal(v['heading-1-size'], 5.25);
  assert.equal(v['heading-2-size'], 3.375);
  assert.ok(Math.abs(renderedPx(v['small-text-size']) - 15) < 0.05);
});

test('foundation.js uses the same measured formula (no second copy of the old one)', () => {
  const src = fs.readFileSync(new URL('../squarespace/foundation.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\/\s*17\.28\)\s*\+\s*1\)/);
  assert.match(src, /import \{ remFor1440 \} from '\.\/site-styles-data\.mjs'/);
});
