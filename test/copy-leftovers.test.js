// NOTHING OLD LEFT on a page the tool copied from another (owner, 6 Dec 2026: "home-v2 was copied from /new-home. Check
// that NOTHING old is left: no old blocks, ... no old section settings (background, theme, padding). Every section must
// come only from the approved design and its build plan."). Found on /home-v2: a 10th grid section the list does not
// have, old column gaps (11 / 16 / 24 / 28 px) and section layout values the job did not write.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { arrangeSections, arrangeFault } from '../squarespace/list-section-data.mjs';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';
import { SECTION_LAYOUT, ownPageOf } from '../squarespace/build-from-layout.mjs';

const grid = (id, extra = {}) => ({ id, styles: { sectionTheme: 'dark', contentWidth: 'content-width--narrow', sectionAnimation: 'fade' }, fluidEngineContext: { gridContents: [], gridSettings: { rowGap: { unit: 'px', value: 11 }, columnGap: { unit: 'px', value: 28 }, breakpointSettings: { desktop: { rows: 10 }, mobile: { rows: 10 } } } }, ...extra });
const docOf = (n) => ({ regions: [{ id: 'r', sections: Array.from({ length: n }, (_, i) => grid(`S${i + 1}`)) }] });

test('a page the tool made: the grid sections past the list\'s are taken off; any other page keeps them', () => {
  const kinds = ['grid', 'grid'];
  const own = docOf(3); const r = arrangeSections(own, kinds, { listJsonOf: () => ({}), dropExtra: true });
  assert.deepEqual(own.regions[0].sections.map((s) => s.id), ['S1', 'S2']); assert.equal(r.dropped, 1);
  assert.equal(arrangeFault(own, kinds, { dropExtra: true }), '');
  assert.match(arrangeFault(docOf(3), kinds, { dropExtra: true }), /3 sections, the list 2/);
  const theirs = docOf(3); arrangeSections(theirs, kinds, { listJsonOf: () => ({}) });
  assert.equal(theirs.regions[0].sections.length, 3, 'a page the tool did not make keeps its sections');
});

test('every built section gets its column gap and the grid design\'s section layout (nothing kept from the copy)', () => {
  const doc = docOf(1);
  applyLayoutChanges(doc, { sections: [{ n: 1, columnGap: 11, styles: { ...SECTION_LAYOUT, sectionTheme: 'white' } }] });
  const s = doc.regions[0].sections[0];
  assert.equal(s.fluidEngineContext.gridSettings.columnGap.value, 11);
  assert.equal(s.styles.contentWidth, 'content-width--wide'); assert.equal(s.styles.sectionAnimation, 'none'); assert.equal(s.styles.sectionTheme, 'white');
});

test('own page = recorded by pages-data on THIS site', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'own-')), 'own.json');
  fs.writeFileSync(f, JSON.stringify([{ urlId: 'home-v2', site: 'https://a.squarespace.com' }, { urlId: 'new-home' }]));
  assert.equal(ownPageOf('home-v2', 'https://a.squarespace.com/', f), true);
  assert.equal(ownPageOf('home-v2', 'https://b.squarespace.com', f), false);
  assert.equal(ownPageOf('new-home', 'https://a.squarespace.com', f), false, 'an entry without its site proves nothing');
});

// 6 Dec 2026 (Wellness About + Healthy Aging built): a new block copied from a glow kept its 60px blur and drop shadow
import { neutralDesign } from '../squarespace/layout-changes.mjs';
test('a new block copied from a page block starts with neutral Design options (blur, blend, border, shadow)', () => {
  const glow = { containerStyles: { blur: { enabled: true, filterType: 'element', blurRadius: { unit: 'px', value: 60 } }, blendMode: 'screen', stroke: { style: 'solid' }, backgroundEnabled: false }, showDropShadow: true };
  const v = neutralDesign(structuredClone(glow));
  assert.equal(v.containerStyles.blur.enabled, false);
  assert.equal(v.containerStyles.blendMode, 'normal');
  // the border is switched OFF, not deleted (a deleted stroke = Squarespace's default 1px dark outline)
  assert.equal(v.containerStyles.stroke.style, 'none');
  assert.equal(neutralDesign({ containerStyles: { blendMode: 'normal' } }).containerStyles.stroke.style, 'none');
  assert.equal(v.containerStyles.backgroundEnabled, false, 'other options stay');
  assert.equal(v.showDropShadow, false);
  // the source block itself is not changed
  const src = structuredClone(glow); const copy = { ...src }; neutralDesign(copy);
  assert.equal(src.containerStyles.blur.enabled, true);
});

test('a section drawn without a divider switches the copied page\'s old divider off (Wellness Home 6 Dec)', () => {
  const doc = docOf(2);
  doc.regions[0].sections[0].divider = { enabled: true, type: 'rounded', height: { unit: 'vw', value: 1.8 }, isFlipY: true };
  applyLayoutChanges(doc, { sections: [{ n: 1, divider: { enabled: false } }, { n: 2, divider: { enabled: false } }] });
  assert.equal(doc.regions[0].sections[0].divider.enabled, false);
  assert.equal(doc.regions[0].sections[0].divider.type, 'rounded', 'the old settings stay, only switched off');
  assert.equal('divider' in doc.regions[0].sections[1], false, 'a section that had none gets none');
});
