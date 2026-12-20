// Samples with one copy per content mode (desktop / phone) and the footer in the fit check (4 Dec 2026, Wellness
// restart). Her site's image and button samples hold TWO copies (Squarespace content modes): layout-shell made only the
// first replaceable, so the phone design showed the sample's OLD picture in all three cards and the old button text
// "Book a Consultation" in place of "Explore Our Approach". And the fit check measured the site's old footer (from the
// shell), giving "null" faults that no page list can fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('layout-shell makes EVERY copy in a sample replaceable (text, picture, its link and alt, button)', () => {
  const s = src('scripts/layout-shell.mjs');
  assert.match(s, /const hs = c\.querySelectorAll\('\.sqs-html-content'\)/);
  assert.match(s, /const imgs = c\.querySelectorAll\('img'\)/);
  assert.match(s, /img\.setAttribute\('alt', '%%ALT%%'\)/);
  assert.match(s, /setAttribute\('href', '%%IMGHREF%%'\)/);
  assert.match(s, /const as = c\.querySelectorAll\('a'\)/);
  assert.match(s, /--image-component-focal-point:\[\^;\]\*;\/g/);
  // (9 Dec 2026, owner: tests use neutral data, never data/clients: the check of one client's real samples file is
  // gone; the sample maker's code is checked above)
});

test('the design fills every copy; the fit check skips the site\'s OLD footer and the header', () => {
  const d = src('scripts/design-from-layout.mjs');
  for (const k of ['%%SRC%%', '%%DIMS%%', '%%FOCAL%%', '%%RADIUS%%', '%%ALT%%', '%%IMGHREF%%', '%%HREF%%', '%%TEXT%%']) assert.ok(d.includes(`.split('${k}').join(`), `${k}: every copy`);
  // 5 Dec 2026 (owner: the planned footer, test/footer-plan.test.js): the header and the site's old footer are still
  // skipped; the PLANNED footer (data-footer-plan) is measured like the page
  assert.match(d, /if \(fe\.closest\('header'\) \|\| \(fe\.closest\('footer, #footer-sections'\) && !fe\.closest\('\[data-footer-plan\]'\)\)\) continue;/);
});
