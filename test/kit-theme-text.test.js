// The site kit writes each colour theme's heading + paragraph colours from the colour plan (13 Dec 2026): before, only
// the button roles went to the site, so headings kept Squarespace's own theme colour (light blue instead of the plan's
// dark navy). Neutral made-up colours only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { foundationWithThemeText } from '../scripts/site-kit.mjs';

const foundation = { palette: ['#FFFFFF', '#EEF0F2', '#3355AA', '#77AADD', '#111111'] };
const site = { colours: {
  palette: { paper: '#FFFFFF', mist: '#EEF0F2', sea: '#3355AA', sky: '#77AADD', ink: '#111111', odd: '#FF00FF' },
  themes: { white: { background: 'paper', heading: 'ink', body: 'ink' }, bright: { background: 'sea', heading: 'paper', body: 'mist' }, light: { background: 'mist', heading: 'odd' } },
} };

test('every plan theme gets Heading 1-4 and Paragraph 1-3 as the site slot of its colour', () => {
  const { foundation: f, notes } = foundationWithThemeText(foundation, site);
  assert.deepEqual(f.themes.white.colours, { 'Heading 1': 'black', 'Heading 2': 'black', 'Heading 3': 'black', 'Heading 4': 'black', 'Paragraph 1': 'black', 'Paragraph 2': 'black', 'Paragraph 3': 'black' });
  assert.equal(f.themes.bright.colours['Heading 2'], 'white');
  assert.equal(f.themes.bright.colours['Paragraph 2'], 'lightAccent');
  assert.equal(f.themes.light, undefined); // a colour that is not a site colour is not written
  assert.equal(notes.length, 1);
  assert.equal(foundation.themes, undefined); // the input is not changed
});

test("a row the foundation's own themes set stays; no plan = no change", () => {
  const own = { ...foundation, themes: { white: { colours: { 'Heading 1': 'accent' } } } };
  const { foundation: f } = foundationWithThemeText(own, site);
  assert.equal(f.themes.white.colours['Heading 1'], 'accent');
  assert.equal(f.themes.white.colours['Heading 2'], 'black');
  assert.equal(foundationWithThemeText(foundation, {}).foundation, foundation);
});
