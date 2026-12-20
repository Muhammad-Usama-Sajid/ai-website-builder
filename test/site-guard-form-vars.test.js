import test from 'node:test';
import assert from 'node:assert/strict';
import { siteChanges } from '../squarespace/site-guard.js';

test('a form colour variable that appears with the first form block is not a site style change', () => {
  const before = { vars: { '--sqs-site-max-width': '1500px' } };
  const after = { vars: { '--sqs-site-max-width': '1500px', '--sqs-donation-form-text-color-on-form-background': 'hsla(240,4.76%,4.12%,1)' } };
  assert.deepEqual(siteChanges(before, after), []);
});

test('a CHANGED form variable and any other new variable still count', () => {
  const before = { vars: { '--sqs-form-field-color': 'red' } };
  const after = { vars: { '--sqs-form-field-color': 'blue', '--sqs-site-gutter': '4vw' } };
  assert.deepEqual(siteChanges(before, after).map((c) => c.name).sort(), ['--sqs-form-field-color', '--sqs-site-gutter']);
});
