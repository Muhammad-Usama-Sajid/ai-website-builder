// THE HOVER KEEPS THE WORDS (15 Dec 2026): on a live site with the "outline" button style, Squarespace hovers a button
// with background var(--<style>ButtonBackgroundColor) and words var(--<style>ButtonTextColor). The page CSS made the
// hover background transparent but left the words' colour to Squarespace: on a band where no theme colour was pinned
// (a dark band) the text links turned the band's colour (contrast 8.5 -> 1.0). Fails on the old pageButtonsCss.
// Neutral made-up colours and names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageButtonsCss } from '../squarespace/live-page-only.mjs';

const SITE = { colours: { palette: { paper: '#FAFAF7', night: '#1A1A22', sand: '#D9C29A' }, themes: { light: { background: 'paper' }, black: { background: 'night' } } } };
const BUTTONS = { primary: { kind: 'fill', colour: '#1A1A22', text: '#FFFFFF', radius: 8 }, secondary: { kind: 'outline', text: '#1A1A22', radius: 8 }, tertiary: { kind: 'text', text: '#1C1C25', underline: true } };

test('text link hover: the words keep the site\'s own word colour where no colour is pinned (the dark band)', () => {
  const css = pageButtonsCss(BUTTONS, SITE);
  assert.match(css, /\.sqs-button-element--tertiary:hover, \.sqs-button-element--tertiary:focus-visible \{ color: var\(--tertiaryButtonBackgroundColor\) !important; \}/);
});

test('text link hover: on the themes where the page pins the words\' colour, the hover pins the same colour', () => {
  const css = pageButtonsCss(BUTTONS, SITE);
  assert.match(css, /\[data-section-theme="light"\] \.sqs-button-element--tertiary:hover,\n\[data-section-theme="light"\] \.sqs-button-element--tertiary:focus-visible \{ color: #1C1C25 !important; \}/);
  assert.doesNotMatch(css, /\[data-section-theme="black"\] \.sqs-button-element--tertiary:hover/); // the light words never on the dark band
});

test('outline hover keeps its words too; a filled button keeps its own hover (no word colour)', () => {
  const css = pageButtonsCss(BUTTONS, SITE);
  assert.match(css, /\.sqs-button-element--secondary:hover, \.sqs-button-element--secondary:focus-visible \{ color: var\(--secondaryButtonBackgroundColor\) !important; \}/);
  assert.doesNotMatch(css, /--primaryButtonBackgroundColor/);
});
