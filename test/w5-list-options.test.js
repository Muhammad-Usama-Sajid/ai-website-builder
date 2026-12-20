// Owner W5D (4 Dec 2026): "remove the big empty space under the accordion", "a gap between the photos" of the list.
// The space is Squarespace's OWN list setting (verticalPaddingTop 6.6vmax, spaceBetweenColumns 17px), so it is set
// natively on the site's sample list section (layout-shell.mjs --list-options), never by CSS. Before this, the tool
// had no way to set them (only CSS was possible).
import test from 'node:test';
import assert from 'node:assert/strict';
import { withListOptions, LIST_OPTION_KEYS } from '../squarespace/list-section-data.mjs';

const jd = () => ({ userItemsListOptions: { layout: 'simple', simpleOptions: {
  verticalPaddingTop: { value: 6.6, unit: 'vmax' }, spaceBetweenColumns: { value: 17, unit: 'px' }, spaceBetweenRows: { value: 20, unit: 'px' }, cardPaddingTop: { value: 20, unit: 'px' } } } });

test('list options: Squarespace\'s own spacing settings are changed in the list data, nothing else', () => {
  const before = jd();
  const r = withListOptions(before, 'simple', { verticalPaddingTop: { value: 3, unit: 'vmax' }, spaceBetweenColumns: { value: 32, unit: 'px' }, spaceBetweenRows: { value: 20, unit: 'px' } });
  assert.equal(r.changed, 2);
  assert.deepEqual(r.jsonData.userItemsListOptions.simpleOptions.verticalPaddingTop, { value: 3, unit: 'vmax' });
  assert.deepEqual(r.jsonData.userItemsListOptions.simpleOptions.spaceBetweenColumns, { value: 32, unit: 'px' });
  assert.deepEqual(r.jsonData.userItemsListOptions.simpleOptions.cardPaddingTop, { value: 20, unit: 'px' });
  assert.deepEqual(before, jd(), 'the input is not changed');
});

test('list options: an unknown option, a wrong unit or a bad value is refused', () => {
  assert.throws(() => withListOptions(jd(), 'simple', { cardPaddingTop: { value: 0, unit: 'px' } }), /not one the tool sets/);
  assert.throws(() => withListOptions(jd(), 'simple', { verticalPaddingTop: { value: 40, unit: 'px' } }), /unit is vmax/);
  assert.throws(() => withListOptions(jd(), 'simple', { spaceBetweenRows: { value: -4, unit: 'px' } }), /expected/);
  assert.throws(() => withListOptions(jd(), 'carousel', { spaceBetweenRows: { value: 4, unit: 'px' } }), /no carouselOptions/);
  assert.ok(!LIST_OPTION_KEYS.some((k) => /card|padding(Left|Right)/i.test(k)), 'no card padding (hidden padding stays refused)');
});

// Owner W5D (4 Dec 2026): "the pill style must change only labels inside the page content, never the header or
// footer". The labels part is scoped with `#page ` (the page content). The old CSS guard refused that scope.
import { componentPartCheck } from '../squarespace/recipes/native-component-css.mjs';
test('CSS guard: a labels part limited to the page content (#page) is allowed; other scopes stay refused', () => {
  const head = '/* native component: labels - site-wide, page content only */\n';
  assert.equal(componentPartCheck(`${head}#page .sqs-block-html .sqs-html-content pre { border-radius: 999px; }`).ok, true);
  assert.equal(componentPartCheck(`${head}.sqs-block-html .sqs-html-content pre { border-radius: 999px; }`).ok, true);
  for (const sel of ['#footer-sections .sqs-block-html pre', '#page #block-abc .sqs-html-content pre', '#page .fe-block-x pre', 'header .sqs-block-html pre', '#pagex .sqs-block-html pre', '#page section[data-section-id="1"] .sqs-block-html pre']) {
    assert.equal(componentPartCheck(`${head}${sel} { border-radius: 999px; }`).ok, false, sel);
  }
});

// W5 (4 Dec 2026): the look kit file is drawn raw in the design, but the site's Custom CSS is LESS: a colour function
// with var() made the save queue stop ("would break ALL custom CSS"). The build now sends it through lessSafeCss.
import fs from 'node:fs';
import { lessSafeCss } from '../squarespace/layout-list.mjs';
test('look kit CSS: colour functions with var() are LESS-escaped for the site, nothing else changes', () => {
  const css = '.a { background-color: hsla(var(--accent-hsl), 1) !important; border: 1px solid hsla(var(--accent-hsl), 0.5); color: rgba(0, 0, 0, 0.5); }\n.b { color: ~"hsla(var(--black-hsl), 1)"; width: calc(100% - 2px); }';
  const out = lessSafeCss(css);
  assert.match(out, /background-color: ~"hsla\(var\(--accent-hsl\), 1\)" !important;/);
  assert.match(out, /1px solid ~"hsla\(var\(--accent-hsl\), 0\.5\)";/);
  assert.match(out, /color: rgba\(0, 0, 0, 0\.5\);/);
  assert.match(out, /color: ~"hsla\(var\(--black-hsl\), 1\)";/);
  assert.ok(!out.includes('~"~"'));
  // (11 Dec 2026, Wellness build 6: a calc() with mixed units is escaped too, or the site's compiler works it out itself)
  assert.match(out, /width: ~"calc\(100% - 2px\)";/);
  const build = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(build, /lookNew \? lessSafeCss\(lookText\)/, 'the build sends the look kit LESS-safe');
});
