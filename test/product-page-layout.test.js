// recipes/product-page-layout.mjs (1 Dec 2026, Northwind Delta): the new Squarespace product pages are changed in the
// shared PDP_DETAILS section of /api/pages/by-content-item-id/<item>, NOT by the old tweak-product-basic-item-* tweaks
// (setting those changed nothing on the page: the photo still touched the header).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pdpChanges, pdpSection } from '../squarespace/recipes/product-page-layout.mjs';

const doc = () => ({ regions: [
  { type: 'PDP_DETAILS', sections: [{ sectionDefinitionName: 'product-item', jsonData: { styles: { layoutType: 'wrap', sectionTheme: 'light' }, layoutStyles: { simple: { widthOption: 'full', galleryAspectRatio: '3 / 4', galleryWidth: { value: 50, unit: '%' } }, wrap: { variantDisplay: 'dropdown' } } } }] },
  { type: 'USER_PRIMARY', sections: [] },
] });

test('wrap -> simple + inset + square photo: only those keys change, the rest is kept, the input is not touched', () => {
  const d = doc();
  const { doc: out, diffs } = pdpChanges(d, { layoutType: 'simple', simple: { widthOption: 'inset', galleryAspectRatio: '1 / 1' } });
  assert.equal(diffs.length, 3);
  const j = pdpSection(out);
  assert.equal(j.styles.layoutType, 'simple');
  assert.equal(j.styles.sectionTheme, 'light');
  assert.deepEqual(j.layoutStyles.simple, { widthOption: 'inset', galleryAspectRatio: '1 / 1', galleryWidth: { value: 50, unit: '%' } });
  assert.deepEqual(j.layoutStyles.wrap, { variantDisplay: 'dropdown' });
  assert.equal(pdpSection(d).styles.layoutType, 'wrap');
});

test('values outside the editor lists are refused before anything is sent', () => {
  assert.throws(() => pdpChanges(doc(), { layoutType: 'Inset' }), /not one of/);
  assert.throws(() => pdpChanges(doc(), { simple: { galleryAspectRatio: '1:1 Square' } }), /not one of/);
  assert.throws(() => pdpChanges(doc(), { grid: { x: 1 } }), /not a layout/);
});

test('a page document without the Product details section is refused (wrong id = no write)', () => {
  assert.throws(() => pdpChanges({ regions: [{ type: 'USER_PRIMARY', sections: [] }] }, { layoutType: 'simple' }), /no Product details section/);
});

test('the same values again = no change to send', () => {
  const first = pdpChanges(doc(), { layoutType: 'simple' }).doc;
  assert.equal(pdpChanges(first, { layoutType: 'simple' }).diffs.length, 0);
});
