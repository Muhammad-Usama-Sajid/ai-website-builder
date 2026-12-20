// THE COLOUR PLAN and NO PHONE COPY OF ANY BLOCK (owner, 5 Dec 2026, work order 4 W4-A, every site): "Colour plan
// first, once per site ... Store it in site.json as colours ... Every page then uses only this plan. Check text contrast
// (body text at least 4.5:1, large headings 3:1)." and "The phone-copy rule covers every block kind (buttons, images,
// shapes), not only text." Before: no colour plan existed, a page could use any #rrggbb, and twin desktop / phone
// buttons passed the list check (Wellness Regenerative Medicine, bookPhone / explorePhone).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkColours, contrastRatio, pageColourFaults, siteDesignFaults, checkExpanded, COLOUR_ROLES } from '../scripts/layout-check.mjs';
import { expandPage } from '../squarespace/layout-list.mjs';

const plan = {
  about: 'test',
  palette: { night: '#0F2A3B', paper: '#F7F6F2', rust: '#C0602E', mist: '#D8DDD3', faint: '#C9CCC4' },
  themes: {
    dark: { background: 'night', heading: 'paper', body: 'mist', label: 'paper', line: 'rust', button: 'rust', buttonText: 'paper', overlay: 'night' },
    white: { background: 'paper', heading: 'night', body: 'night', label: 'night', line: 'rust', button: 'rust', buttonText: 'paper', overlay: 'night' },
  },
  photoOverlay: 'night',
};

test('contrast ratio as WCAG computes it', () => {
  assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
  assert.equal(contrastRatio('#FFFFFF', '#FFFFFF'), 1);
  assert.equal(contrastRatio('#F7F6F2', '#C0602E'), contrastRatio('#C0602E', '#F7F6F2'), 'order does not matter');
});

test('a good plan passes; every role of every theme is a palette name; button text under 4.5:1 is a warning', () => {
  const r = checkColours({ colours: plan });
  assert.deepEqual(r.faults, []);
  assert.ok(r.warnings.some((w) => /buttonText paper on rust = [\d.]+:1/.test(w)));
  assert.deepEqual(COLOUR_ROLES, ['background', 'heading', 'body', 'label', 'line', 'button', 'buttonText', 'overlay']);
  assert.ok(r.contrast.find((c) => c.theme === 'dark' && c.role === 'body').ratio >= 4.5);
});

test('low contrast, missing roles, unknown names and fields are faults', () => {
  const bad = structuredClone(plan);
  bad.themes.white.body = 'faint'; // light grey on paper
  bad.themes.dark.heading = 'night'; // same as the background
  delete bad.themes.dark.line;
  bad.themes.white.button = 'orange';
  bad.palette.oops = 'red';
  bad.spare = true; // an unknown field ("extra" became a real field in work order 6: the approved extra colours)
  delete bad.photoOverlay;
  const f = checkColours({ colours: bad }).faults.join('\n');
  assert.match(f, /colours\.themes\.white: body faint on paper = [\d.]+:1 contrast \(at least 4\.5:1\)/);
  assert.match(f, /colours\.themes\.dark: heading night on night = 1:1 contrast \(at least 3:1\)/);
  assert.match(f, /colours\.themes\.dark: line is missing/);
  assert.match(f, /colours\.themes\.white\.button: "orange" is not a name in the palette/);
  assert.match(f, /palette oops = "red" is not #rrggbb/);
  assert.match(f, /colours: field "spare"/);
  assert.match(f, /photoOverlay .* is missing/);
});

test('a site without a colour plan (or footer plan) is a DESIGN FAULT', () => {
  assert.equal(siteDesignFaults({ footer: {} }).length, 1);
  assert.match(siteDesignFaults({ footer: {} })[0], /no colour plan/);
  assert.deepEqual(siteDesignFaults({ colours: plan, footer: {} }), []);
});

test('a page uses only the plan: its themes and every #rrggbb it uses', () => {
  const site = { colours: plan, units: {} };
  const x = expandPage({ page: 'p', sections: [
    { theme: 'dark', rows: { d: 4, m: 4 }, blocks: [{ key: 't', type: 'text', style: 'p1', words: 'a', color: '#F7F6F2', d: [2, 10, 1, 2], m: [2, 10, 1, 2] }] },
    { theme: 'light', rows: { d: 4, m: 4 }, background: { gradient: { angle: 90, stops: ['#0E2A3B 0%', '#0F2A3B 100%'] } },
      blocks: [{ key: 'box', type: 'shape', fill: '#123456', d: [2, 10, 1, 3], m: [2, 10, 1, 3] }] },
  ] }, site);
  const f = pageColourFaults(x, site).join('\n');
  assert.doesNotMatch(f, /s1 t/, 'a plan colour is fine');
  assert.match(f, /colour theme "light" has no colour plan/);
  assert.match(f, /s2 box: colour #123456 is not in the site's colour plan/);
  assert.match(f, /s2: gradient colour #0E2A3B is not in the site's colour plan/);
  assert.deepEqual(pageColourFaults(x, { units: {} }), [], 'no plan: the design fault says it, not every page');
});

test('NO PHONE COPY OF ANY BLOCK: a desktop-only button with a phone-only twin is a fault; one block with its own phone place is fine', () => {
  const site = { units: {}, look: { css: [], code: {} }, images: {} };
  const book = { key: 'book', type: 'button', text: 'Book', href: '/book', style: 'primary', d: [2, 10, 2, 4], m: [2, 10, 2, 4] };
  const twin = expandPage({ page: 'p', sections: [{ rows: { d: 8, m: 8 }, blocks: [{ ...book, mvis: false }, { ...book, key: 'bookPhone', align: 'center', dvis: false, m: [2, 10, 5, 7] }] }] }, site);
  assert.match(checkExpanded(twin, site).faults.join('\n'), /s1 bookPhone: PHONE COPY of a button \(the same content as s1 book, desktop only\)/);
  const one = expandPage({ page: 'p', sections: [{ rows: { d: 8, m: 8 }, blocks: [book] }] }, site);
  assert.doesNotMatch(checkExpanded(one, site).faults.join('\n'), /PHONE COPY/);
  const img = { key: 'pic', type: 'image', img: 'a', d: [2, 10, 2, 6], m: [2, 10, 2, 6] };
  const twinImg = expandPage({ page: 'p', sections: [{ rows: { d: 8, m: 8 }, blocks: [{ ...img, mvis: false }, { ...img, key: 'picPhone', dvis: false }] }] }, { ...site, images: { a: { file: 'a.jpg' } } });
  assert.match(checkExpanded(twinImg, { ...site, images: { a: { file: 'a.jpg' } } }).faults.join('\n'), /PHONE COPY of a image/);
});
