// The site kit sets the native form settings the site-wide form part needs (14 Dec 2026): with Site Styles > Forms
// "field-hover-focus" = Outline, Squarespace leaves the field's box layer (span.form-input-effects-border) an empty
// inline span, so the form part's border + fill never showed (every field without a box). The form's submit button
// has its own colour roles (navy by default): they follow the primary button. Neutral made-up data only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { foundationWithFormBox, FORM_BOX_HOVER } from '../scripts/site-kit.mjs';

const FORM_PART = '/* native component: form - site-wide, every form */\n.sqs-block-form .form-item .form-input-effects-border { border: 1px solid #ccc; }\n';
const foundation = {
  palette: ['#FFFFFF', '#EEF0F2', '#3355AA', '#77AADD', '#111111'],
  forms: { 'field-hover-focus': 'Outline' },
  themeRoles: {
    primaryButtonBackgroundColor: { color: 'accent', alpha: 1, themes: ['white', 'light'] },
    primaryButtonTextColor: { color: 'white', alpha: 1, themes: ['white', 'light'] },
    bright: { primaryButtonBackgroundColor: { color: 'white' }, primaryButtonTextColor: { color: 'accent' } },
  },
};

test('a form part turns Outline (no field box) into Opacity and sets a solid field', () => {
  const { foundation: f, notes } = foundationWithFormBox(foundation, FORM_PART);
  assert.equal(f.forms['field-hover-focus'], 'Opacity');
  assert.equal(f.forms['field-style'], 'Solid');
  assert.equal(notes.length, 1);
  assert.equal(foundation.forms['field-hover-focus'], 'Outline', 'the input is not changed');
});

test('the form submit button follows the primary button roles, top level and per theme', () => {
  const { foundation: f } = foundationWithFormBox(foundation, FORM_PART);
  assert.deepEqual(f.themeRoles['tweak-form-block-button-background-color'], { color: 'accent', alpha: 1, themes: ['white', 'light'] });
  assert.deepEqual(f.themeRoles['tweak-form-block-button-text-color-on-background'], { color: 'white', alpha: 1, themes: ['white', 'light'] });
  assert.deepEqual(f.themeRoles.bright['tweak-form-block-button-background-color'], { color: 'white' });
  assert.deepEqual(f.themeRoles.bright['tweak-form-block-button-text-color'], { color: 'accent' });
});

test('a value that draws the box and an own form button role stay; no form part = no change', () => {
  const own = { ...foundation, forms: { 'field-hover-focus': 'Accent', 'field-style': 'Outline' }, themeRoles: { ...foundation.themeRoles, 'tweak-form-block-button-background-color': { color: 'black' } } };
  const { foundation: f, notes } = foundationWithFormBox(own, FORM_PART);
  assert.ok(FORM_BOX_HOVER.includes('Accent'));
  assert.equal(f.forms['field-hover-focus'], 'Accent');
  assert.equal(f.forms['field-style'], 'Outline');
  assert.deepEqual(f.themeRoles['tweak-form-block-button-background-color'], { color: 'black' });
  assert.equal(notes.length, 0);
  assert.equal(foundationWithFormBox(foundation, '/* native component: accordion */\n.x{}').foundation, foundation);
  assert.equal(foundationWithFormBox(null, FORM_PART).foundation, null);
});
