// Shopify drops section files with these schema faults silently on a theme ZIP upload (Kestrel build, 30 Nov 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { schemaLimitErrors, sectionFileErrors, valueOnStep } from '../server/shopify/schema-limits.js';

const sec = (schema) => `<div></div>\n{% schema %}\n${JSON.stringify(schema)}\n{% endschema %}`;

test('a good section passes', () => {
  assert.deepEqual(sectionFileErrors(sec({ name: 'Why this formula', settings: [{ type: 'range', id: 'pt', label: 'Space above', min: 0, max: 200, step: 2, default: 100 }] })), []);
});

test('section name over 25 characters is caught (Shopify refused "Why this formula (numbers)")', () => {
  assert.match(sectionFileErrors(sec({ name: 'Why this formula (numbers)', settings: [] }))[0], /name > 25/);
});

test('label over 70 characters is caught', () => {
  const label = 'The last product photo is the supplement facts label (show it in its own tab, not in the gallery)';
  assert.match(schemaLimitErrors({ name: 'Product', settings: [{ type: 'checkbox', id: 'x', label }] })[0], /label > 70/);
});

test('range with more than 101 steps or a default off the step is caught', () => {
  assert.ok(schemaLimitErrors({ name: 'S', settings: [{ type: 'range', id: 'pt', label: 'a', min: 0, max: 400, step: 2, default: 0 }] }).length);
  assert.ok(schemaLimitErrors({ name: 'S', settings: [{ type: 'range', id: 'pt', label: 'a', min: 0, max: 200, step: 4, default: 30 }] }).length);
});

test('a template value must sit on the range step ("Setting pb must be a step in the range")', () => {
  const pb = { type: 'range', id: 'pb', min: 0, max: 200, step: 4 };
  assert.equal(valueOnStep(pb, 30), false);
  assert.equal(valueOnStep({ ...pb, step: 2 }, 30), true);
});

test('missing or broken schema is reported', () => {
  assert.deepEqual(sectionFileErrors('<div></div>'), ['no {% schema %}']);
  assert.match(sectionFileErrors('{% schema %}{ "name": }{% endschema %}')[0], /not valid JSON/);
});
