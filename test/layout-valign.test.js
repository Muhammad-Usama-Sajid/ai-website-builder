// layout-changes.mjs (2 Dec 2026, Wellness Research & Education part 3): a block's vertical alignment "middle" made the
// whole page save fail with HTTP 400 (Squarespace knows top / center / bottom). "middle" -> "center", an unknown value
// stops the job before the save. Fails on the old code ("middle" was written as it was).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';
const L = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
const docOf = () => ({ regions: [{ sections: [{ id: 'sec1aaaaaaaaaaaa', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 10 }, mobile: { rows: 10 } } }, gridContents: [] } }] }] });
const button = () => ({ content: { definitionName: 'website.components.button', value: { id: 'yui_btn_old', value: { buttonText: 'Book', buttonLink: '/book', buttonSize: 'medium', transforms: {} } } },
  layout: { desktop: { ...L(2, 6, 1, 3), verticalAlignment: 'top', zIndex: 4, visible: true }, mobile: { ...L(2, 10, 1, 3), verticalAlignment: 'top', zIndex: 4, visible: true } } });

test('"middle" is saved as Squarespace\'s "center"', () => {
  const doc = docOf();
  applyLayoutChanges(doc, { sections: [{ n: 1, add: [{ type: 'copy', template: button(), d: [2, 7, 3, 5], m: [2, 10, 3, 5], dva: 'middle', va: 'middle' }] }] });
  const g = doc.regions[0].sections[0].fluidEngineContext.gridContents[0];
  assert.equal(g.layout.desktop.verticalAlignment, 'center');
  assert.equal(g.layout.mobile.verticalAlignment, 'center');
});

test('an unknown vertical alignment stops the job before any save', () => {
  const doc = docOf();
  assert.throws(() => applyLayoutChanges(doc, { sections: [{ n: 1, add: [{ type: 'copy', template: button(), d: [2, 7, 3, 5], m: [2, 10, 3, 5], dva: 'centre' }] }] }), /not a Squarespace value/);
});
