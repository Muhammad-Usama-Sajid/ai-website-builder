// W4B-2 (owner, 5 Dec 2026, "yes to all three"): 1. "The design draws the colour plan's colours." Before: the design
// drew the site's CURRENT theme colours, so 42 colours of the approved Regenerative Medicine page differed (dark text
// #FAFAF8 instead of the plan's ivory / mineral, white headings #0E2A3B instead of deep teal). Also found while
// drawing it: a coloured text that is a LINK was drawn in the site's link colour (the colour span sat outside the <a>);
// and the owner's eye check needs the html design and the design from its list side by side.
import test from 'node:test';
import assert from 'node:assert/strict';
import { colourPlanCss, PLAN_VARS } from '../scripts/design-from-layout.mjs';
import { sideBySideHtml } from '../scripts/html-to-layout.mjs';
import { textHtml } from '../squarespace/layout-list.mjs';

const colours = {
  palette: { ink: '#0F2A3B', ivory: '#F7F6F2', mineral: '#D8DDD3', copper: '#B68A70', btn: '#B85A25', white: '#FFFFFF', teal: '#263C3B', label: '#D9AD8E' },
  themes: {
    dark: { background: 'ink', heading: 'ivory', body: 'mineral', label: 'label', line: 'copper', button: 'btn', buttonText: 'white', overlay: 'ink' },
    white: { background: 'ivory', heading: 'teal', body: 'teal', label: 'label', line: 'copper', button: 'btn', buttonText: 'white', overlay: 'ink' },
  },
};

test('the design draws each planned theme with the plan colours (Squarespace theme variables)', () => {
  const css = colourPlanCss(colours);
  assert.match(css, /<style id="colour-plan">/);
  const dark = /\[data-section-theme="dark"\] \{([^}]*)\}/.exec(css)[1];
  assert.match(dark, /--siteBackgroundColor: #0F2A3B;/);
  for (const v of PLAN_VARS.heading) assert.match(dark, new RegExp(`--${v}: #F7F6F2;`));
  for (const v of PLAN_VARS.body) assert.match(dark, new RegExp(`--${v}: #D8DDD3;`));
  assert.match(dark, /--primaryButtonBackgroundColor: #B85A25;/);
  assert.match(dark, /--primaryButtonTextColor: #FFFFFF;/);
  assert.match(dark, /--tweak-line-block-line-color: #B68A70;/);
  // the outline (secondary) button in the heading colour (W4B-4: it was invisible on a light band)
  assert.match(dark, /--secondaryButtonBackgroundColor: #F7F6F2;/);
  assert.match(css, /\[data-section-theme="white"\] \{[^}]*--headingLargeColor: #263C3B;/);
  // Squarespace has no Monospace colour: the label colour is not a theme variable (asked as W4B-3)
  assert.doesNotMatch(css, /#D9AD8E/);
});

test('no plan = nothing drawn over the shell; an unknown palette name is skipped, never guessed', () => {
  assert.equal(colourPlanCss(undefined), '');
  assert.equal(colourPlanCss({ palette: {}, themes: {} }), '');
  const css = colourPlanCss({ palette: { a: '#111111' }, themes: { light: { background: 'a', heading: 'nope' } } });
  assert.match(css, /--siteBackgroundColor: #111111;/);
  assert.doesNotMatch(css, /headingLargeColor/);
});

test('a coloured LINK keeps its colour: the colour span is also inside the <a>', () => {
  const h = textHtml({ style: 'h4', color: '#F7F6F2', words: '<a href="/joint">Joint &amp;<br>Tissue Health</a>' });
  assert.match(h, /<a href="\/joint"><span class="sqsrte-text-color--custom" style="color: #F7F6F2;">Joint &amp;<br>Tissue Health<\/span><\/a>/);
  // text without a link is unchanged: one span
  assert.equal((textHtml({ style: 'p2', color: '#D8DDD3', words: 'plain' }).match(/<span/g) ?? []).length, 1);
});

test('the side-by-side page shows the html design left and the list design right at the same width', () => {
  const h = sideBySideHtml('a.png', 'b.png', 390);
  assert.ok(h.indexOf('a.png') < h.indexOf('b.png'));
  assert.match(h, /width:390px/);
  assert.match(sideBySideHtml('a.png', 'b.png', 1440), /width:50%/);
});

test('the approved pill part (W4B-1) passes the CSS guard; a pill selector outside a text card does not', async () => {
  const { componentPartCheck } = await import('../squarespace/recipes/native-component-css.mjs');
  // a neutral pill part of the approved shape (9 Dec 2026, owner: tests never read data/clients)
  const pill = '/* native component: pill - site-wide: Monospace text inside a text card takes the pill text colour */\n.sqs-background-enabled .sqs-html-content pre, .sqs-background-enabled .sqs-html-content pre * { color: #2F4A44; }\n';
  assert.equal(componentPartCheck(pill).ok, true, componentPartCheck(pill).why);
  assert.equal(componentPartCheck('/* native component: pill */\n.sqs-html-content pre { color: #263C3B; }').ok, false);
});

test('the card-photo gradient is built: one photo shade per card photo in the page gradient part, same gradient as the design', async () => {
  const { gradientPart } = await import('../squarespace/build-from-layout.mjs');
  const { cardGradient } = await import('../squarespace/layout-list.mjs');
  const { cssSaveRefusal } = await import('../squarespace/code-rules.mjs');
  const x = { page: 'zz-t', sections: [{ blocks: [{ type: 'image', img: 'door', gradient: 'card', overlayColor: '#1F3B30' }, { type: 'image', img: 'plain' }] }] };
  const part = gradientPart(x, ['SEC1'], { images: { door: { file: 'img/zz/work-door.jpg' } } });
  assert.match(part, /section\[data-section-id="SEC1"\] \.fe-block:has\(img\[data-src\*="work-door"\]\) \.fluid-image-container::after,/);
  assert.ok(part.includes(cardGradient('#1F3B30')));
  assert.doesNotMatch(part, /plain/);
  assert.match(part, /opacity: 1;/); // Squarespace sets this ::after to opacity .1 (proof page, 5 Dec 2026)
  assert.equal(cssSaveRefusal('', part, { allowed: [] }), null);
});

test('W4B-3: the labels part is made from the colour plan, per section theme, not in text cards; the guard accepts it', async () => {
  const { labelColoursPart } = await import('../squarespace/layout-list.mjs');
  const { componentPartCheck } = await import('../squarespace/recipes/native-component-css.mjs');
  const p = labelColoursPart(colours);
  assert.match(p, /^\/\* native component: labels/);
  assert.match(p, /\[data-section-theme="dark"\] \.sqs-block-html:not\(\.sqs-background-enabled\) \.sqs-html-content pre \* \{ color: #D9AD8E; \}/);
  assert.equal(componentPartCheck(p).ok, true, componentPartCheck(p).why);
  assert.equal(labelColoursPart(undefined), '');
  // a theme prefix narrows; it never lets a selector outside the component through
  assert.equal(componentPartCheck('/* native component: labels */\n[data-section-theme="dark"] .header-nav a { color: red; }').ok, false);
});
