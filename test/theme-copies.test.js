// SECTION BACKGROUNDS BY COLOUR THEMES (owner, 8 Dec 2026: "section backgrounds (blush, light sage, berry-dark) ->
// colour THEMES"; Squarespace stores a theme colour as a site colour + a strength). Stacy needs 3 light-looking
// section colours and has only 2 spare themes like her "light": themeCopies copies every colour of one theme into an
// unused one, then themeRoles change only its background (and what differs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planFromValues } from '../squarespace/site-styles-data.mjs';

const theme = (name, bg, heading) => ({ themeName: name, mappings: [
  { variableName: 'siteBackgroundColor', paletteColorMapping: { colorName: bg, alphaModifier: 1 } },
  { variableName: 'headingLargeColor', paletteColorMapping: { colorName: heading, alphaModifier: 1 } },
  { variableName: 'paragraphMediumColor', paletteColorMapping: { colorName: heading, alphaModifier: 1 } }] });

test('a theme copied from another, then only its background and paragraphs changed', () => {
  const doc = { palette: [], colorThemes: [theme('light', 'lightAccent', 'black'), theme('black', 'black', 'white')] };
  const plan = planFromValues({ themeCopies: { black: 'light' }, themeRoles: {
    siteBackgroundColor: { color: 'accent', alpha: 0.15, themes: ['black'] },
    paragraphMediumColor: { color: 'black', alpha: 0.72, themes: ['light', 'black'] } } }, { only: ['themeRoles'] });
  const out = plan.colors(doc);
  const m = (t, v) => out.colorThemes.find((x) => x.themeName === t).mappings.find((x) => x.variableName === v).paletteColorMapping;
  assert.deepEqual(m('black', 'siteBackgroundColor'), { colorName: 'accent', alphaModifier: 0.15 });
  assert.deepEqual(m('black', 'headingLargeColor'), { colorName: 'black', alphaModifier: 1 }, 'copied from light');
  assert.deepEqual(m('light', 'siteBackgroundColor'), { colorName: 'lightAccent', alphaModifier: 1 }, 'the source stays');
  assert.deepEqual(m('light', 'paragraphMediumColor'), { colorName: 'black', alphaModifier: 0.72 });
  assert.notEqual(out.colorThemes[0].mappings[0], out.colorThemes[1].mappings[0], 'a real copy, not the same object');
  assert.throws(() => planFromValues({ themeCopies: { black: 'nope' } }, { only: ['themeRoles'] }).colors(doc), /no colour theme "nope"/);
});

test('one item, a different value in each theme (owner 8 Dec 2026, Stacy: 3 section backgrounds)', () => {
  const doc = { palette: [], colorThemes: [theme('light', 'lightAccent', 'black'), theme('light-bold', 'lightAccent', 'black'),
    theme('white-bold', 'white', 'black'), theme('black', 'black', 'white')] };
  const out = planFromValues({ themeCopies: { black: 'light' }, themeRoles: {
    paragraphMediumColor: { color: 'black', alpha: 0.72 },
    'light-bold': { siteBackgroundColor: { color: 'accent', alpha: 0.085 } },
    'white-bold': { siteBackgroundColor: { color: 'darkAccent', alpha: 0.115 } },
    black: { siteBackgroundColor: { color: 'accent', alpha: 0.17 }, paragraphMediumColor: { alpha: 0.8 } } } }, { only: ['themeRoles'] }).colors(doc);
  const m = (t, v) => out.colorThemes.find((x) => x.themeName === t).mappings.find((x) => x.variableName === v).paletteColorMapping;
  assert.deepEqual(m('light-bold', 'siteBackgroundColor'), { colorName: 'accent', alphaModifier: 0.085 });
  assert.deepEqual(m('white-bold', 'siteBackgroundColor'), { colorName: 'darkAccent', alphaModifier: 0.115 });
  assert.deepEqual(m('black', 'siteBackgroundColor'), { colorName: 'accent', alphaModifier: 0.17 }, 'after the copy from light');
  assert.deepEqual(m('light', 'siteBackgroundColor'), { colorName: 'lightAccent', alphaModifier: 1 }, 'a theme not named stays');
  assert.deepEqual(m('light', 'paragraphMediumColor'), { colorName: 'black', alphaModifier: 0.72 }, 'an item for every theme');
  assert.deepEqual(m('black', 'paragraphMediumColor'), { colorName: 'black', alphaModifier: 0.8 }, 'the theme\'s own value wins');
  assert.throws(() => planFromValues({ themeRoles: { 'no-such': { siteBackgroundColor: { alpha: 0.1 } } } }, { only: ['themeRoles'] }).colors(doc),
    /no colour theme "no-such"/);
});
