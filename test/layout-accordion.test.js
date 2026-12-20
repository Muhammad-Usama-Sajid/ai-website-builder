// layout-changes.mjs (30 Nov 2026): an ACCORDION can be added from a template block (a converted FAQ / directory that
// came out as plain text is rebuilt as a native accordion), and a library PICTURE can be added by its imageId.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';
const L = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
const docOf = () => ({ regions: [{ sections: [{ id: 'sec1aaaaaaaaaaaa', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 10 }, mobile: { rows: 10 } } }, gridContents: [] } }] }] });
test('an accordion is added from a template with its own items and places', () => {
  const doc = docOf();
  const template = { content: { value: { id: 'yui_old', definitionName: 'website.components.accordion', value: { accordionItems: [{ title: 'old', description: 'x', id: 'a' }], accordionTitleFont: 'heading-4' } } }, layout: { desktop: L(2, 10, 1, 5), mobile: L(2, 10, 1, 5) } };
  applyLayoutChanges(doc, { sections: [{ n: 1, add: [{ type: 'accordion', template, items: [{ title: 'Parkinson’s Disease', description: '<p>x</p>' }, { title: 'Stroke Recovery', description: '<p>y</p>' }], d: [3, 25, 5, 16], m: [2, 10, 5, 20], z: 7 }] }] });
  const g = doc.regions[0].sections[0].fluidEngineContext.gridContents[0];
  assert.notEqual(g.content.value.id, 'yui_old');
  assert.deepEqual(g.content.value.value.accordionItems.map((i) => i.title), ['Parkinson’s Disease', 'Stroke Recovery']);
  assert.equal(g.content.value.value.accordionTitleFont, 'heading-4');
  assert.deepEqual(g.layout.desktop.start, { x: 2, y: 4 }); assert.deepEqual(g.layout.desktop.end, { x: 23, y: 14 });
  assert.equal(template.content.value.value.accordionItems[0].title, 'old', 'the template itself is not changed');
});
test('an accordion without a template is refused', () => {
  assert.throws(() => applyLayoutChanges(docOf(), { sections: [{ n: 1, add: [{ type: 'accordion', items: [{ title: 'a' }], d: [2, 3, 1, 2], m: [2, 3, 1, 2] }] }] }), /template/);
});
