// recipes/card-border.mjs (1 Dec 2026, Lumo's): light cards on a light section get a thin 1px border; narrow shapes
// (lines, strips) are left; the shape's other container styles are kept (the whole object is sent).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { borderChanges } from '../squarespace/recipes/card-border.mjs';
const at = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
const shape = (id, d) => ({ content: { value: { id: `yui_${id}`, definitionName: 'website.components.shape', value: { containerStyles: { blur: { enabled: false }, stroke: { style: 'none' } } } } }, layout: { desktop: at(...d), mobile: at(2, 10, 1, 5) } });
const doc = { regions: [{ sections: [{ id: 'sec1234567890ab', fluidEngineContext: { gridContents: [shape('1', [3, 10, 2, 9]), shape('2', [11, 12, 2, 9])] } }] }] };

test('a card shape gets stroke solid 1px accent 0.16, other styles kept; a 1-column strip is left', () => {
  const { sections, count } = borderChanges(doc, [1]);
  assert.equal(count, 1);
  const cs = sections[0].blocks[0].value.containerStyles;
  assert.deepEqual(cs.blur, { enabled: false });
  assert.deepEqual(cs.stroke, { style: 'solid', thickness: { unit: 'px', value: 1 }, color: { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'accent', alphaModifier: 0.16 } } });
  assert.equal(sections[0].blocks[0].id, '1');
});
