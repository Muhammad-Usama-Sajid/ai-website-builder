// A font ROLE with its own font (2 Dec 2026, Stacy Doula: the design's script font "Great Vibes" is used by no site
// style, the site has only 3 master fonts). fonts.roles { "<role>": { "family": "...", "weight": 400 } } sets the
// role's customFontValue (Squarespace then loads that font). The old code only knew "font" (a master font) and
// "size": a "family" was ignored silently.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planFromValues } from '../squarespace/site-styles-data.mjs';

const fontsDoc = () => ({
  masterFonts: [{ name: 'heading-font', fontValue: { fontFamily: 'Cormorant Garamond', fontWeight: 500, fontStyle: 'normal', textTransform: 'none', letterSpacing: { value: 0, unit: 'em' } } }],
  masterSizes: [],
  fontMappings: [{ name: 'site-title-font', fontMapping: 'heading-font' }],
});

test('a role "family" becomes its customFontValue', () => {
  const doc = planFromValues({ fonts: { roles: { 'site-title-font': { family: 'Great Vibes', weight: 400 } } } }, { only: ['fontRoles'] }).fonts(fontsDoc());
  const m = doc.fontMappings[0];
  assert.equal(m.customFontValue.fontFamily, 'Great Vibes');
  assert.equal(m.customFontValue.fontWeight, 400);
  assert.equal(m.customFontValue.fontStyle, 'normal');
  assert.equal(m.fontMapping, 'heading-font');
});

test('a role without "family" keeps no custom font', () => {
  const doc = planFromValues({ fonts: { roles: { 'site-title-font': { size: 2 } } } }, { only: ['fontRoles'] }).fonts(fontsDoc());
  assert.equal(doc.fontMappings[0].customFontValue, undefined);
});
