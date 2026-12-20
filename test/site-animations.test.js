// Site animations like the design (1 Dec 2026, Cobalt & Co): the live site's slide animations left half the page
// faded in every check picture, and the approved design has no scroll-reveal. A design without reveal effects ->
// foundation.animations = 'none' -> site-styles-data.mjs apply turns Site Styles > Animations off.
// The old code had no animations value at all (the site's own animations stayed on).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { planFromValues } from '../squarespace/site-styles-data.mjs';
import { designHasReveal } from '../server/design/foundation-from-design.js';

const stylesDoc = () => ({ packs: [{ packId: 'default-animation-pack', type: 'animations', subtypes: [{ id: 'default-animation', options: [
  { type: 'boolean', id: 'enabled', value: true }, { type: 'enum', id: 'animation-type', value: 'slide' }] }] }] });

test('animations "none" switches the site animations off', () => {
  const doc = planFromValues({ animations: 'none' }).styles(stylesDoc());
  assert.equal(doc.packs[0].subtypes[0].options.find((o) => o.id === 'enabled').value, false);
});

test('a named animation keeps them on with that type; no value leaves the site as it is', () => {
  const doc = planFromValues({ animations: 'fade' }).styles(stylesDoc());
  const o = doc.packs[0].subtypes[0].options;
  assert.equal(o.find((x) => x.id === 'enabled').value, true);
  assert.equal(o.find((x) => x.id === 'animation-type').value, 'fade');
  const same = planFromValues({}).styles(stylesDoc());
  assert.deepEqual(same, stylesDoc());
});

test('--only without animations does not touch them', () => {
  const doc = planFromValues({ animations: 'none' }, { only: ['palette'] }).styles(stylesDoc());
  assert.equal(doc.packs[0].subtypes[0].options.find((o) => o.id === 'enabled').value, true);
});

test('designHasReveal finds scroll-reveal designs only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reveal-'));
  const a = path.join(dir, 'a.html'); fs.writeFileSync(a, '<style>@keyframes tick{}</style><div class="ticker"></div>');
  const b = path.join(dir, 'b.html'); fs.writeFileSync(b, '<div class="card reveal">x</div><script>new IntersectionObserver(()=>{})</script>');
  assert.equal(designHasReveal(a), false);
  assert.equal(designHasReveal(b), true);
  assert.equal(designHasReveal(path.join(dir, 'missing.html')), false);
});

// Same day: the heading weight came from every 18px+ text of the heading family, so a one-font design (Poppins for
// headings AND text) got its lead paragraphs' 400 instead of its headings' 600.
import { headingWeight } from '../server/design/foundation-from-design.js';
test('headingWeight counts the real headings, not big paragraphs of the same font', () => {
  const heads = [
    { level: 1, weight: '600', chars: 60 }, { level: 2, weight: '600', chars: 120 },
    { level: 0, weight: '400', chars: 400 }, { level: 0, weight: '400', chars: 400 },
  ];
  assert.equal(headingWeight(heads), '600');
  assert.equal(headingWeight([{ level: 0, weight: '500', chars: 10 }]), '500');
});
test('heading letter spacing comes from the real headings (it was always 0em)', () => {
  const heads = [{ level: 1, ls: -0.03, chars: 60 }, { level: 2, ls: -0.03, chars: 120 }, { level: 0, ls: 0, chars: 800 }];
  assert.equal(headingWeight(heads, 'ls'), -0.03);
});
