// layout-changes.mjs: a section's background photo by page data ("backgroundImageId") - 30 Nov 2026, proven on the
// practice site (zz-lumen-faqs section 1: saved, read back, the photo shows) before it went into the tool.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';

const doc = () => ({ regions: [{ sections: [{
  id: '6afc6bfb2c4b0000', styles: { sectionTheme: 'dark', backgroundMode: 'color' },
  fluidEngineContext: { gridContents: [], gridSettings: { breakpointSettings: { desktop: { rows: 10 }, mobile: { rows: 12 } } } },
}] }] });

test('backgroundImageId sets the photo and the image background mode, nothing else', () => {
  const d = doc();
  const r = applyLayoutChanges(d, { sections: [{ n: 1, id: '6afc6bfb2c4b', backgroundImageId: 'abc123' }] });
  const s = d.regions[0].sections[0];
  assert.equal(s.backgroundImageId, 'abc123');
  assert.equal(s.styles.backgroundMode, 'image');
  assert.equal(s.styles.sectionTheme, 'dark');
  assert.equal(r.changed, 1);
});

test('without backgroundImageId the section background is untouched', () => {
  const d = doc();
  applyLayoutChanges(d, { sections: [{ n: 1, id: '6afc6bfb2c4b', desktopRows: 11 }] });
  assert.equal(d.regions[0].sections[0].backgroundImageId, undefined);
  assert.equal(d.regions[0].sections[0].styles.backgroundMode, 'color');
});

// 1 Dec 2026 (Wellness Home s9: the CTA had a background photo the design does not have): null takes the photo OFF.
// The old code ignored null (the photo stayed and the job reported nothing changed).
test('backgroundImageId null takes the section photo off, the theme stays', () => {
  const d = doc(); const s = d.regions[0].sections[0];
  s.backgroundImageId = 'photo1'; s.styles.backgroundMode = 'image';
  const r = applyLayoutChanges(d, { sections: [{ n: 1, id: '6afc6bfb2c4b', backgroundImageId: null }] });
  assert.equal('backgroundImageId' in s, false);
  assert.equal(s.styles.sectionTheme, 'dark');
  assert.equal(r.changed, 1);
});
