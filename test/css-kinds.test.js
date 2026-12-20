// Owner 8 Dec 2026 (tool consolidation item 21): "CSS kinds: the CSS guard accepts site-wide and
// page/section-specific CSS for bullet points and forms (field layout, pill choices, star rating look), as the owner
// allows." Site-wide = "native component: form" / "native component: bullets"; one section = "... - <page> s<n>" (every
// selector names that section); one PAGE = "... - <page>" (every selector starts with that page's body id
// #collection-<id>). Each stays inside its component; anything else is still refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cssAddCheck, componentPartCheck, PAGE_VARIANT_KINDS } from '../squarespace/recipes/native-component-css.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';
import { siteWidePart } from '../squarespace/code-rules.mjs';

const PAGE = '#collection-6b1717646afbe24bb0491803';
const SEC = 'section[data-section-id="6b17178a73d6d46711bb527c"]';
const guard = (css) => cssAddCheck(css, { cssParts });

test('bullet points: site-wide, one page, one section', () => {
  assert.equal(guard('/* native component: bullets */\n.sqs-html-content ul li::marker { color: #B5838D; }\n.sqs-html-content ul { padding-left: 1.2em; }').ok, true);
  assert.equal(guard(`/* native component: bullets - services */\n${PAGE} .sqs-html-content ul li { margin-bottom: 6px; }`).ok, true);
  assert.equal(guard(`/* native component: bullets - services s2 */\n${SEC} .sqs-html-content li { margin: 0; }`).ok, true);
});

test('forms: field layout, pill choices and the star rating look, site-wide / one page / one section', () => {
  assert.equal(guard('/* native component: form */\n.sqs-block-form .form-item.radio .option label { border-radius: 999px; padding: 6px 14px; }').ok, true, 'pill choices site-wide');
  assert.equal(guard(`/* native component: form - contact */\n${PAGE} .sqs-block-form .field-list > .form-item:nth-child(1) { width: calc(50% - 8px); }`).ok, true, 'field layout on one page');
  assert.equal(guard(`/* native component: form - contact s3 */\n${SEC} .sqs-block-form .form-item.rating svg { fill: #D4A373; }`).ok, true, 'the star rating look in one section');
});

test('still refused: outside the component, a page variant without the page id or for two pages, other kinds per page', () => {
  assert.equal(guard('/* native component: bullets */\n.header-nav ul { color: red; }').ok, false, 'the menu is not a bullet list');
  assert.match(componentPartCheck('/* native component: form - contact */\n.sqs-block-form .form-item { width: 50%; }').why, /site-wide/, 'without the page id it is judged as a site-wide form part (every page), never as a page part');
  assert.equal(guard(`/* native component: form - contact */\n${PAGE} .sqs-block-form .form-item { width: 50%; }\n#collection-aaaaaaaaaaaaaaaaaaaaaaaa .sqs-block-form .form-item { width: 40%; }`).ok, false, 'one page only');
  assert.equal(guard(`/* native component: form - contact */\n${PAGE} .sqs-block-button { color: red; }`).ok, false, 'inside the form component only');
  assert.equal(guard(`/* native component: form - contact */\n${PAGE} .sqs-block-form #block-yui_123 .form-item { width: 50%; }`).ok, false, 'never one block');
  assert.match(componentPartCheck(`/* native component: accordion - contact */\n${PAGE} .sqs-block-accordion .accordion-item { padding: 0; }`).why, /page variant is only for form \/ bullets/);
  assert.deepEqual(PAGE_VARIANT_KINDS, ['form', 'bullets']);
  assert.equal(guard('/* services tweaks */\n.sqs-html-content ul { color: red; }').ok, false, 'a heading that names no allowed kind (knowledge/OWNER-PERMISSIONS.md): refused');
});

test('the page CSS rule leaves these parts to the guard (they are judged once, as site-wide parts)', () => {
  for (const h of ['native component: bullets', 'native component: form - contact', 'native component: bullets - services s2']) assert.equal(siteWidePart(h), true, h);
});
