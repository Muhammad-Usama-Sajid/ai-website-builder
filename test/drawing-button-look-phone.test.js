// Brightleaf Home, 19 Dec 2026: a button sample with a desktop AND a phone copy (system_desktop / system_mobile
// containers) drew the extra look (fill + words colour) on the desktop copy only; at 390 the drawing showed the plain
// style ("fill design #0F3B2E, grid #C9A15A") and the look round blocked the build. Every copy gets the look and type.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockHtml } from '../scripts/design-from-layout.mjs';

const copy = (dev) => `<div class="sqs-block-button-container sqs-button-block-container-system_${dev}" data-button-type="primary"><a href="%%HREF%%" class="sqs-block-button-element--medium sqs-button-element--%%BTNSTYLE%% sqs-block-button-element">%%TEXT%%</a></div>`;
const tpl = `<div class="fe-block fe-block-%%ID%%"><div class="sqs-block button-block">${copy('desktop')}${copy('mobile')}</div></div>`;

test('an extra button look and its style are drawn on the desktop AND the phone copy of the button', () => {
  const site = { colours: { palette: { darkAccent: '#0f3b2e', white: '#f7efe4' } } };
  const h = blockHtml('b1', { type: 'button', at: 's7 b', text: 'Open the calendar', href: '/book', style: 'secondary', look: { fill: 'darkAccent', text: 'white' }, d: [2, 8, 1, 2], m: [2, 10, 1, 2] }, { samples: { blocks: { button: { html: tpl } } }, site, codeOf: () => '' });
  assert.equal((h.match(/style="background-color:#0F3B2E !important;border-color:#0F3B2E !important;color:#F7EFE4 !important;"/g) ?? []).length, 2, h);
  assert.equal((h.match(/data-button-type="secondary"/g) ?? []).length, 2);
});

// samleedesign Contact, 19 Dec 2026: the list's form carried the design's filled Emerald submit (form.look), but the look
// page drew the plain gold submit, so every look round said "FORM BUTTON fill design #0F3B2E, here #C9A15A".
test('a form look is drawn on the form\'s submit button', () => {
  const site = { colours: { palette: { darkAccent: '#0f3b2e', white: '#f7efe4' } }, forms: { contact: { id: 'f1' } } };
  const form = `<div class="fe-block fe-block-%%ID%%"><div class="sqs-block form-block"><form><button type="submit" class="button form-submit-button">Send</button></form></div></div>`;
  const h = blockHtml('b2', { type: 'form', at: 's2 b', form: 'contact', look: { fill: 'darkAccent', text: 'white' }, d: [2, 8, 1, 2], m: [2, 10, 1, 2] }, { samples: { blocks: { 'form:f1': { html: form } } }, site, codeOf: () => '' });
  assert.match(h, /<button type="submit" class="button form-submit-button" style="background-color:#0F3B2E !important;border-color:#0F3B2E !important;color:#F7EFE4 !important;">/);
  const plain = blockHtml('b3', { type: 'form', at: 's2 b', form: 'contact', d: [2, 8, 1, 2], m: [2, 10, 1, 2] }, { samples: { blocks: { 'form:f1': { html: form } } }, site, codeOf: () => '' });
  assert.doesNotMatch(plain, /background-color/);
});
