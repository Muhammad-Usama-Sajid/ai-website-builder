// layout-changes.mjs: a section's own ANCHOR by page data ("customId") - 2 Dec 2026, Wellness Regenerative Aesthetics &
// Hair round 3 (owner's NO HIDDEN CODE rule: the anchors #skin / #hair / #injectables were <span id> in code blocks).
// The old code ignored "customId" (the section kept no anchor and the job changed nothing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';

const doc = () => ({ regions: [{ sections: [{
  id: '6afc6bfb2c4b0000', styles: { sectionTheme: 'light' },
  fluidEngineContext: { gridContents: [], gridSettings: { breakpointSettings: { desktop: { rows: 10 }, mobile: { rows: 12 } } } },
}] }] });

test('customId sets the section anchor (a leading # is dropped)', () => {
  const d = doc();
  const r = applyLayoutChanges(d, { sections: [{ n: 1, id: '6afc6bfb2c4b', customId: '#skin' }] });
  assert.equal(d.regions[0].sections[0].customId, 'skin');
  assert.equal(r.changed, 1);
});

test('customId "" takes the anchor off; no customId leaves it', () => {
  const d = doc(); d.regions[0].sections[0].customId = 'hair';
  applyLayoutChanges(d, { sections: [{ n: 1, id: '6afc6bfb2c4b', desktopRows: 11 }] });
  assert.equal(d.regions[0].sections[0].customId, 'hair');
  applyLayoutChanges(d, { sections: [{ n: 1, id: '6afc6bfb2c4b', customId: '' }] });
  assert.equal('customId' in d.regions[0].sections[0], false);
});
