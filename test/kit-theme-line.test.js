// The site kit writes each colour theme's LINE colour from the colour plan (13 Dec 2026): before, the native lines kept
// Squarespace's own theme line colour, because the plan's thin-line colour is often not one of the 5 site colours.
// Now: the site colour + see-through amount that looks the same on that theme's background. Neutral made-up colours.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { foundationWithThemeText, lineMix, LINE_ROLE } from '../scripts/site-kit.mjs';

const foundation = { palette: ['#FFFFFF', '#F0F0F0', '#2040A0', '#60A0E0', '#101820'] };
const site = { colours: {
  palette: { paper: '#FFFFFF', fog: '#F0F0F0', sea: '#2040A0', sky: '#60A0E0', ink: '#101820', thin: '#D2D9EC', dusk: '#3A4148' },
  themes: { white: { background: 'paper', line: 'thin' }, black: { background: 'ink', line: 'dusk' }, bright: { background: 'sea', line: 'sky' } },
} };

test('each plan theme gets its line role: a site colour + alpha that matches the line on that background', () => {
  const { foundation: f } = foundationWithThemeText(foundation, site);
  assert.deepEqual(f.themeRoles.white[LINE_ROLE], { color: 'accent', alpha: 0.2 }); // #D2D9EC = 20% sea on white
  assert.equal(f.themeRoles.bright[LINE_ROLE].color, 'darkAccent');
  assert.equal(f.themeRoles.bright[LINE_ROLE].alpha, 1); // a line that IS a site colour stays solid
  assert.ok(['white', 'lightAccent'].includes(f.themeRoles.black[LINE_ROLE].color)); // light lines on the dark theme
  assert.equal(foundation.themeRoles, undefined); // the input is not changed
});

test("the theme's own background colour is never chosen; a line role the foundation sets stays", () => {
  const m = lineMix([250, 250, 250], [255, 255, 255], [[255, 255, 255], [16, 24, 32]]);
  assert.equal(m.slot, 1);
  const own = { ...foundation, themeRoles: { white: { [LINE_ROLE]: { color: 'black', alpha: 0.1 } } } };
  assert.deepEqual(foundationWithThemeText(own, site).foundation.themeRoles.white[LINE_ROLE], { color: 'black', alpha: 0.1 });
});
