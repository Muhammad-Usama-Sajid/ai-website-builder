// layout-changes.mjs (6 Dec 2026, WRK HRD revision "Meet your coach"): the editor's block Pin (sticky while the section
// scrolls) = layout.<device>.stickyScroll (sqsp-map block.toolbar.pin, proven 3 Dec 2026). "dpin" / "mpin" set it.
// Fails on the old code (the fields were ignored).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';
const L = (c1, c2, r1, r2) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
const off = () => ({ enabled: false, position: 'top', offset: { unit: 'px', value: 0 } });
const docOf = () => ({ regions: [{ sections: [{ id: 'sec1aaaaaaaaaaaa', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 10 }, mobile: { rows: 10 } } }, gridContents: [
  { content: { value: { id: 'yui_photo_1', value: {} } },
    layout: { desktop: { ...L(2, 12, 1, 9), verticalAlignment: 'top', zIndex: 4, visible: true, stickyScroll: off() }, mobile: { ...L(2, 10, 1, 5), verticalAlignment: 'top', zIndex: 4, visible: true, stickyScroll: off() } } },
] } }] }] });

test('dpin true pins the block on desktop only, with an offset when given', () => {
  const doc = docOf();
  applyLayoutChanges(doc, { sections: [{ n: 1, blocks: [{ id: 'photo_1', dpin: { offset: 120 } }] }] });
  const g = doc.regions[0].sections[0].fluidEngineContext.gridContents[0];
  assert.deepEqual(g.layout.desktop.stickyScroll, { enabled: true, position: 'top', offset: { unit: 'px', value: 120 } });
  assert.equal(g.layout.mobile.stickyScroll.enabled, false);
});

test('dpin false takes the pin off again; mpin works on the phone', () => {
  const doc = docOf();
  applyLayoutChanges(doc, { sections: [{ n: 1, blocks: [{ id: 'photo_1', dpin: true, mpin: true }] }] });
  applyLayoutChanges(doc, { sections: [{ n: 1, blocks: [{ id: 'photo_1', dpin: false }] }] });
  const g = doc.regions[0].sections[0].fluidEngineContext.gridContents[0];
  assert.equal(g.layout.desktop.stickyScroll.enabled, false);
  assert.equal(g.layout.mobile.stickyScroll.enabled, true);
});
