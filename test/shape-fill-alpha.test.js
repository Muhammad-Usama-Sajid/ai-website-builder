// A SEE-THROUGH SHAPE FILL (15 Dec 2026, Northwind Delta Afterglow s7: the design's card is white at 5% on the ink section;
// the list had no way to hold it, the card was built in the section's own colour = invisible). Map row shape.colour:
// the fill colour "with see-through (alpha)" (proven-data). The list field fillAlpha 0-1 goes through the converter,
// the drawing, the build (palette alphaModifier / rgba custom colour) and the live read-back. No client data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expandPage } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { toList } from '../scripts/html-to-layout.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';
import { shapeContainer, fillCss, seeThroughCss } from '../scripts/design-from-layout.mjs';
import { nativeColor } from '../squarespace/recipes/section-parts.mjs';
import { blockOf } from '../squarespace/live-back.mjs';

const SITE = () => {
  const s = { colours: { palette: { paper: '#FFFFFF', ink: '#201929', aub: '#3D3048' },
    themes: { white: { background: 'paper', heading: 'ink', body: 'ink' }, black: { background: 'ink', heading: 'paper', body: 'paper' } } }, images: {}, look: { css: [], code: {} }, units: {} };
  Object.defineProperty(s, '__slots', { value: { white: '#FFFFFF', black: '#201929', accent: '#3D3048' }, enumerable: false });
  return s;
};

test('a see-through shape fill: list check, converter, drawing, build and read-back keep the alpha', () => {
  const s = SITE();
  const card = { key: 'c', type: 'shape', fill: '#FFFFFF', fillAlpha: 0.05, radius: 18, d: [2, 14, 1, 8], m: [2, 10, 1, 8] };
  const page = (blocks) => expandPage({ page: 'p', sections: [{ theme: 'black', rows: { d: 9, m: 9 }, blocks }] }, s);
  const f = (blocks) => checkExpanded(page(blocks), s).faults.filter((t) => /fillAlpha|field|shape needs fill/.test(t));
  assert.deepEqual(f([card]), [], 'fillAlpha is a list field of a shape');
  assert.ok(f([{ ...card, fillAlpha: 1 }]).some((t) => /fillAlpha is a number between 0 and 1/.test(t)));
  assert.ok(f([{ ...card, fill: 'theme' }]).some((t) => /fillAlpha/.test(t)));

  // the converter: a drawn rgba fill keeps its alpha (before: the alpha was dropped = an opaque white card)
  const sec = (fill) => [{ theme: 'black', bg: 'rgb(32, 25, 41)', rd: 9, rm: 9, blocks: [{ kind: 'shape', cls: 'fe-block b shape fill', tag: 'div', d: '1/2/8/14', m: '1/2/8/10', fill, radius: 18 }] }];
  const conv = toList(sec('rgba(255, 255, 255, 0.05)'), s, { page: 'p', title: 'P' });
  const sh = conv.list.sections[0].blocks[0];
  assert.equal(sh.fill, '#FFFFFF'); assert.equal(sh.fillAlpha, 0.05);
  assert.ok(!conv.faults?.some?.((t) => /colour plan/.test(t)), 'white is in the colour plan');
  assert.equal(toList(sec('rgb(61, 48, 72)'), s, { page: 'p', title: 'P' }).list.sections[0].blocks[0].fillAlpha, undefined, 'an opaque fill has no fillAlpha');

  // the drawing shows the see-through card
  assert.match(shapeContainer(card, fillCss, () => ''), /background:rgba\(255,255,255,0\.05\)/);
  assert.equal(seeThroughCss('accent', 0.3), 'hsla(var(--accent-hsl), 0.3)');

  // the build: an rgba custom colour (a #hex fill) / the palette colour's own alphaModifier (a palette name)
  const ctx = { img: {}, site: s, nativeColor, textCS: {} };
  const built = partOf({ ...page([card]).sections[0].blocks[0], at: 's1' }, ctx);
  assert.equal(built.value.backgroundColor.type, 'CUSTOM_COLOR'); assert.equal(built.value.backgroundColor.customColor.hslaValue.alpha, 0.05);
  const pal = partOf({ ...page([{ ...card, fill: 'white' }]).sections[0].blocks[0], at: 's1' }, ctx);
  assert.deepEqual(pal.value.backgroundColor, { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'white', alphaModifier: 0.05 } });
  const opaque = partOf({ ...page([{ ...card, fillAlpha: undefined }]).sections[0].blocks[0], at: 's1' }, ctx);
  assert.equal(opaque.value.backgroundColor.customColor.hslaValue.alpha, 1, 'no fillAlpha = opaque as before');

  // the live read-back: the same list again (before: "a shape colour the list cannot hold")
  const g = (bc) => ({ type: 2, layout: { desktop: { start: { x: 2, y: 1 }, end: { x: 14, y: 8 } }, mobile: { start: { x: 2, y: 1 }, end: { x: 10, y: 8 } } },
    content: { value: { definitionName: 'website.components.shape', value: { backgroundColor: bc, shape: 'rectangle', containerStyles: { stretchedToFill: true } } } } });
  const r1 = blockOf(g(nativeColor('rgba(255,255,255,0.05)')));
  assert.equal(r1.why, undefined, r1.why); assert.equal(r1.block?.fill ?? r1.fill, '#FFFFFF'); assert.equal(r1.block?.fillAlpha ?? r1.fillAlpha, 0.05);
  const r2 = blockOf(g(nativeColor({ palette: 'white', alpha: 0.05 })));
  assert.equal(r2.block?.fill ?? r2.fill, 'white'); assert.equal(r2.block?.fillAlpha ?? r2.fillAlpha, 0.05);
  const r3 = blockOf(g(nativeColor({ palette: 'white', alpha: 0 })));
  assert.equal(r3.block?.fill ?? r3.fill, 'none', 'white at 0 stays "none"');
});
