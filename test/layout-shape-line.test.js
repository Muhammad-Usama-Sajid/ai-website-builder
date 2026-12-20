// SHAPE LINES in the block list (owner 4 Dec 2026, Wellness Home: "I need 3 images borders"; the owner's frame method
// of 26 Nov: a thin line over a photo = a native shape with NO fill and a 1px stroke; map row shape.stroke, proven
// 3 Dec 2026). Fails on the old tool: the checker refused the field "stroke" and fill "none", the design drew no line,
// the build sent no containerStyles.stroke, and a containerStyles in a change replaced the block's whole object.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandPage, strokeFaults, strokeColourCss, strokeValue } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { blockHtml } from '../scripts/design-from-layout.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';
import { nativeColor } from '../squarespace/recipes/section-parts.mjs';

const SITE = { site: 'https://example.invalid', images: {}, look: { css: [], code: {} }, units: {} };
const FRAME = { key: 'frame', type: 'shape', fill: 'none', radius: 12, stroke: { color: 'white', alpha: 0.5, w: 1 }, d: [2, 10, 1, 5], m: [2, 10, 1, 5] };
const faultsOf = (b) => checkExpanded(expandPage({ page: 'zz-t', sections: [{ rows: { d: 10, m: 10 }, blocks: [b] }] }, SITE), SITE).faults;

test('the checker takes a frame (fill "none" + stroke) and refuses a bad one', () => {
  assert.deepEqual(faultsOf(FRAME), []);
  assert.ok(faultsOf({ ...FRAME, stroke: undefined }).some((f) => /needs a stroke/.test(f)));
  assert.ok(faultsOf({ ...FRAME, stroke: { color: 'pink', w: 1 } }).some((f) => /stroke color/.test(f)));
  assert.ok(faultsOf({ ...FRAME, stroke: { color: 'white', w: 0 } }).some((f) => /stroke w/.test(f)));
  assert.ok(faultsOf({ ...FRAME, stroke: { color: 'white', w: 1, dash: 3 } }).some((f) => /stroke field "dash"/.test(f)));
  assert.ok(faultsOf({ ...FRAME, fill: 'transparent' }).some((f) => /needs fill/.test(f)), 'only "none" means no fill');
  assert.deepEqual(faultsOf({ ...FRAME, fill: 'accent', stroke: undefined }), [], 'a plain filled shape still passes');
  assert.deepEqual(strokeFaults(null), []);
});

test('the design draws the line inside the box (no fill, border at the alpha)', () => {
  const h = blockHtml('x1', { ...FRAME, at: 's1 frame' }, { samples: { blocks: {} }, site: SITE, codeOf: () => '' });
  assert.match(h, /background:transparent/);
  // 5 Dec 2026: Squarespace's CSS hides the shape box until its script runs; the design must show it itself
  assert.match(h, /class="sqs-shape-block-container[^"]*" style="display:block;/);
  assert.match(h, /box-sizing:border-box/);
  assert.match(h, /border:1px solid hsla\(var\(--white-hsl\), 0\.5\)/);
  assert.match(h, /border-radius:12px/);
  assert.equal(strokeColourCss({ color: '#FFFFFF', alpha: 0.4, w: 1 }), 'rgba(255, 255, 255, 0.4)');
});

test('the build sends Squarespace\'s own stroke and a transparent palette fill', () => {
  const p = partOf({ ...FRAME, at: 's1 frame' }, { nativeColor });
  assert.equal(p.type, 'shape');
  assert.deepEqual(p.value.backgroundColor, { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'white', alphaModifier: 0 } });
  const st = p.value.containerStyles.stroke;
  assert.equal(st.style, 'solid'); assert.deepEqual(st.thickness, { unit: 'px', value: 1 });
  assert.deepEqual(st.color, { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'white', alphaModifier: 0.5 } });
  assert.equal(p.value.borderRadii.topLeft.value, 12);
  assert.equal(strokeValue({ color: '#B68A70', w: 2 }, nativeColor).color.type, 'CUSTOM_COLOR');
});

test('a containerStyles in a change is merged into the block\'s own (its blend and blur stay)', () => {
  const L = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
  const doc = { regions: [{ sections: [{ id: 's1', styles: {}, fluidEngineContext: { gridSettings: {}, gridContents: [] } }] }] };
  const template = { content: { definitionName: 'website.components.shape', value: { id: 'old', value: { shape: 'rectangle',
    containerStyles: { blendMode: 'multiply', blur: { enabled: false }, stroke: { style: 'none' } } } } },
  layout: { desktop: { ...L(2, 4, 1, 3), zIndex: 5 }, mobile: { ...L(2, 4, 1, 3), zIndex: 5 } } };
  const stroke = strokeValue(FRAME.stroke, nativeColor);
  applyLayoutChanges(doc, { sections: [{ n: 1, add: [{ type: 'copy', template, d: [2, 4, 1, 3], m: [2, 4, 1, 3], value: { containerStyles: { stroke } } }] }] });
  const cs = doc.regions[0].sections[0].fluidEngineContext.gridContents[0].content.value.value.containerStyles;
  assert.deepEqual(cs.blur, { enabled: false }, 'blur kept');
  assert.equal(cs.blendMode, 'multiply', 'blend kept');
  assert.equal(cs.stroke.style, 'solid', 'the new line');
});
