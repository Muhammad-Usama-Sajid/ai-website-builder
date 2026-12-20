// THE PAGE KIT PER SECTION THEME (15 Dec 2026, TOOL FIX inbox line 04:51; Northwind Delta collaboration, a LIVE-SITE
// PAGE-ONLY page). The old page CSS (squarespace/live-page-only.mjs) gave (a) every section theme the ONE kit primary,
// gold #E9C995, while the design's primary is ink #201929 + white words on light sections and gold on dark ones (gate
// "COLOUR button" + "LINK COLOUR"); (b) no line colour at all, so the native lines came out in the live site's solid
// ink / gold (gate LINE COLOUR x3 sections, ~40 OFF review lines); (c) an opacity hover on the outline button and the
// text links (gate HOVER HIDES THE WORDS, contrast 2.9 / 3.2). Each test here fails on the old tool. Neutral data
// except the last test, which reads the real Northwind files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageButtonsCss, pageButtonLooksOf, fillByTheme, pageLinesCss, pageKitCssOf, pageKitCss, pageKitFaults } from '../squarespace/live-page-only.mjs';

const PAL = { snow: '#FFFFFF', paper: '#FAF6F0', sun: '#E0C090', plum: '#40304A', night: '#1E1828', mist: '#E4DCE3', dusk: '#5B4A69' };
const SITE = { colours: { palette: PAL, themes: {
  white: { background: 'snow', heading: 'night', body: 'night', line: 'mist', button: 'night', buttonText: 'snow' },
  light: { background: 'paper', heading: 'night', body: 'night', line: 'mist', button: 'night', buttonText: 'snow' },
  dark: { background: 'plum', heading: 'snow', body: 'snow', line: 'dusk', button: 'sun', buttonText: 'night' },
} } };
const BUTTONS = {
  primary: { kind: 'fill', colour: '#E0C090', text: '#1E1828', radius: 10, h: 51 },
  secondary: { kind: 'outline', text: '#1E1828', radius: 10, h: 51, strokeW: 1 },
  tertiary: { kind: 'text', text: '#40304A', underline: true, radius: 0, h: 32 },
  extra: [{ kind: 'fill', colour: '#1E1828', text: '#FFFFFF', radius: 10, h: 51 }],
};
const rule = (css, theme, style) => new RegExp(`\\[data-section-theme="${theme}"\\] \\.sqs-button-element--${style}[^{]*\\{ background-color: ([^ ]+) !important; color: ([^ ]+) !important; \\}`).exec(css.replace(/,\n/g, ', '));

test('(a) the primary fill per section theme: the plan\'s ink + white on light themes, gold on dark (was gold everywhere)', () => {
  const css = pageButtonsCss(BUTTONS, SITE);
  assert.deepEqual(rule(css, 'white', 'primary').slice(1), ['#1E1828', '#FFFFFF']);
  assert.deepEqual(rule(css, 'light', 'primary').slice(1), ['#1E1828', '#FFFFFF']);
  assert.deepEqual(rule(css, 'dark', 'primary').slice(1), ['#E0C090', '#1E1828']);
});

test('(a) the page list\'s own button look wins in its theme; a plan colour that is no design look is not used', () => {
  const list = { sections: [{ theme: 'dark', blocks: [{ type: 'button', style: 'primary', look: { fill: '#1e1828', text: '#ffffff' } }, { type: 'text' }] }] };
  const looks = pageButtonLooksOf(list);
  assert.deepEqual(looks, { primary: { dark: { fill: '#1E1828', text: '#FFFFFF' } } });
  const by = Object.fromEntries(fillByTheme('primary', BUTTONS.primary, BUTTONS, SITE, looks));
  assert.deepEqual(by.dark, { colour: '#1E1828', text: '#FFFFFF' });
  // no "extra" look: the plan's ink is not one of the design's fills, so the kit's gold stays where it stands
  const onlyGold = Object.fromEntries(fillByTheme('primary', BUTTONS.primary, { primary: BUTTONS.primary }, SITE, {}));
  assert.deepEqual(onlyGold.white, { colour: '#E0C090', text: '#1E1828' });
  // no themes known: one rule, as before
  assert.match(pageButtonsCss({ primary: BUTTONS.primary }, {}), /\.sqs-button-element--primary \{ background-color: #E0C090 !important; color: #1E1828 !important; \}/);
});

test('(b) thin lines per section theme: the plan line as a see-through site colour on that background (was none)', () => {
  const css = pageLinesCss(SITE, { palette: ['#FFFFFF', '#FAF6F0', '#E0C090', '#40304A', '#1E1828'] });
  assert.match(css, /\[data-section-theme="white"\] \{ --tweak-line-block-line-color: rgba\(64, 48, 74, 0\.15\) !important; \}/);
  assert.match(css, /\[data-section-theme="white"\] \.sqs-block-horizontalrule hr \{ background-color: rgba\(64, 48, 74, 0\.15\) !important; \}/);
  assert.match(css, /\[data-section-theme="dark"\] \{ --tweak-line-block-line-color: rgba\(255, 255, 255, 0\.15\) !important; \}/);
  // the foundation's own line role of a theme wins
  const own = pageLinesCss(SITE, { palette: ['#FFFFFF', '#FAF6F0', '#E0C090', '#40304A', '#1E1828'], themeRoles: { light: { 'tweak-line-block-line-color': { color: 'black', alpha: 0.1 } } } });
  assert.match(own, /\[data-section-theme="light"\] \{ --tweak-line-block-line-color: rgba\(30, 24, 40, 0\.1\) !important; \}/);
  assert.equal(pageLinesCss({}, null), '');
});

test('(c) the hover keeps the words: no opacity under 1 on the outline button and the text links', () => {
  const css = pageButtonsCss(BUTTONS, SITE);
  for (const s of ['secondary', 'tertiary']) {
    const hov = new RegExp(`\\.sqs-button-element--${s}:focus-visible \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
    assert.doesNotMatch(hov, /opacity: 0\./, `${s} hover fades the words`);
    assert.match(hov, s === 'secondary' ? /box-shadow: inset 0 0 0 1px currentColor/ : /text-decoration-thickness: 2px/);
  }
});

test('the whole page CSS carries the lines part and stays clean for the checks', () => {
  const cid = '6b11baf0ea9cf843756ab9f9';
  const css = pageKitCssOf({ cid, buttons: BUTTONS, site: SITE, foundation: { palette: ['#FFFFFF', '#FAF6F0', '#E0C090', '#40304A', '#1E1828'] }, list: { sections: [] } });
  assert.match(css, /\/\* page kit: lines - /);
  assert.match(css, new RegExp(`#collection-${cid} #page \\[data-section-theme="light"\\] \\.sqs-block-horizontalrule hr`));
  assert.deepEqual(pageKitFaults(css, { collection: cid }), []);
});

test('Northwind collaboration: ink + white on the white hero, the design\'s 3 line colours', async () => {
  const cid = '6b20c03b117aa82406e563d0';
  const css = await pageKitCss('mz9f2b3d909e', cid, { page: 'new-collaboration' });
  assert.deepEqual(rule(css, 'white', 'primary').slice(1), ['#201929', '#FFFFFF']);
  assert.deepEqual(rule(css, 'dark', 'primary').slice(1), ['#E9C995', '#201929']);
  assert.match(css, /\[data-section-theme="light"\] \{ --tweak-line-block-line-color: rgba\(32, 25, 41, 0\.1\)/);
  assert.match(css, /\[data-section-theme="white"\] \{ --tweak-line-block-line-color: rgba\(61, 48, 72, 0\.15\)/);
  assert.match(css, /\[data-section-theme="dark"\] \{ --tweak-line-block-line-color: rgba\(255, 255, 255, 0\.15\)/);
  assert.deepEqual(pageKitFaults(css, { collection: cid }), []);
});
