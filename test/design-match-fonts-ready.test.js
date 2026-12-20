// design-match.mjs measures the design page and the built page only after their web fonts are ready (2 Dec 2026, Wellness
// Aesthetics: on a busy PC the design was measured with the fallback font; every paragraph broke differently and the gate
// listed false LINE BREAK / WRAP / SPACE GAP items). Fails on the old code (load + a fixed wait only).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../squarespace/design-match.mjs', import.meta.url), 'utf8');

test('the design page waits for document.fonts.ready before it is measured', () => {
  const go = src.indexOf('await dt.goto(designUrl');
  const measure = src.indexOf('dt.evaluate(measureSections', go);
  assert.ok(go > 0 && measure > go, 'design page load and measure found');
  assert.match(src.slice(go, measure), /dt\.evaluate\(\(\) => document\.fonts\.ready/);
});

test('the built page waits for document.fonts.ready before it is measured', () => {
  const load = src.indexOf("await fr.waitForSelector('section[data-section-id]'");
  assert.ok(load > 0);
  assert.match(src.slice(load, load + 600), /fr\.evaluate\(\(\) => document\.fonts\.ready/);
});
