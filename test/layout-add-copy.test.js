// layout-changes.mjs (2 Dec 2026, Umbrella revision 2): "add" { "type": "copy", "template": <any gridContents entry> }
// copies ANY block (e.g. a native BUTTON from another page, which the text / code / image kinds cannot add) with a new
// id, its own places, its look kept and its offsets at 0. Fails on the old code ("an added block needs type ...").
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';
const L = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
const docOf = () => ({ regions: [{ sections: [{ id: 'sec1aaaaaaaaaaaa', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 10 }, mobile: { rows: 10 } } }, gridContents: [] } }] }] });
const button = () => ({ content: { definitionName: 'website.components.button', value: { id: 'yui_btn_old', value: {
  buttonText: 'ENQUIRE FOR PRICING', buttonLink: '/contact', buttonSize: 'medium',
  animations: [{ trigger: 'hover' }],
  transforms: { offset: { x: { unit: 'px', value: 5 }, y: { unit: 'px', value: 9 } }, opacity: { unit: '%', value: 100 } },
  breakpointOverrides: { system_mobile: { transforms: { offset: { y: { unit: 'px', value: 9 } } }, buttonAlignment: 'center' } } } } },
  layout: { desktop: { ...L(16, 24, 23, 25), verticalAlignment: 'center', zIndex: 13, visible: true }, mobile: { ...L(2, 10, 39, 41), verticalAlignment: 'top', zIndex: 13, visible: true } } });

test('any block (a native button) is copied with a new id, its own places, look kept, offsets 0', () => {
  const doc = docOf(); const template = button();
  applyLayoutChanges(doc, { sections: [{ n: 1, add: [{ type: 'copy', template, d: [3, 11, 23, 25], m: [2, 10, 39, 41], value: { buttonLink: '/sales' } }] }] });
  const g = doc.regions[0].sections[0].fluidEngineContext.gridContents[0];
  const v = g.content.value.value;
  assert.notEqual(g.content.value.id, 'yui_btn_old');
  assert.equal(g.content.definitionName, 'website.components.button');
  assert.equal(v.buttonText, 'ENQUIRE FOR PRICING'); assert.equal(v.buttonLink, '/sales');
  assert.deepEqual(v.animations, [{ trigger: 'hover' }], 'hover animation kept');
  assert.equal(v.transforms.offset.y.value, 0); assert.equal(v.transforms.offset.x.value, 0);
  assert.equal(v.breakpointOverrides.system_mobile.transforms, undefined, 'phone offset not copied');
  assert.equal(v.breakpointOverrides.system_mobile.buttonAlignment, 'center', 'phone look kept');
  assert.deepEqual(g.layout.desktop.start, { x: 2, y: 22 }); assert.equal(g.layout.desktop.verticalAlignment, 'center');
  assert.equal(g.layout.desktop.zIndex, 13);
  assert.equal(template.content.value.value.buttonLink, '/contact', 'the template itself is not changed');
  assert.equal(template.content.value.value.transforms.offset.y.value, 9);
});
test('a copy without a template is refused', () => {
  assert.throws(() => applyLayoutChanges(docOf(), { sections: [{ n: 1, add: [{ type: 'copy', d: [2, 3, 1, 2], m: [2, 3, 1, 2] }] }] }), /template/);
});
