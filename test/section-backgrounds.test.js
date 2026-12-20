// SECTION BACKGROUNDS BY CSS (owner 15 Dec 2026, rule H2 changed): a section's BACKGROUND may use custom CSS, fades too;
// some sections = by section id, all sections the same = one site-wide rule; every one is LISTED in the finish report.
// Before: OWNER-PERMISSIONS 8 said "SECTIONS: NO CSS" (a site-wide fade part was refused) and the report listed none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sectionBackgrounds, statsLines } from '../squarespace/code-rules.mjs';
import { ownerCssPermission } from '../squarespace/owner-permissions.mjs';

const CSS = [
  '/* sample > gradients (block list) */',
  '#collection-abc section[data-section-id="sec2"] .section-background::after { background: linear-gradient(180deg, hsla(var(--black-hsl), .6), transparent); }',
  '/* section background: site-wide */',
  '.page-section .section-background { background-image: linear-gradient(90deg, var(--a), var(--b)); }',
  '/* header footer: footer */',
  'footer .page-section { background: linear-gradient(red, blue); }',
  '/* card effect: card */',
  '.fe-block-x1 { background: linear-gradient(red, blue); }',
  '/* other page > gradients (block list) */',
  'section[data-section-id="other9"] .section-background { background: linear-gradient(red, blue); }',
].join('\n');

test('every section fade of THIS page is found: by section id and site-wide; the footer, a card and another page are not', () => {
  const r = sectionBackgrounds(CSS, { sections: ['sec1', 'sec2'] });
  assert.deepEqual(r.map((x) => [x.scope, x.section, x.n]), [['section', 'sec2', 2], ['site-wide', null, null]]);
  assert.match(r[0].value, /linear-gradient/);
  assert.deepEqual(sectionBackgrounds(null, { sections: ['sec1'] }), []);
});

test('the finish report lists each one ("list each one in the report so I can see it")', () => {
  const s = { blocks: 3, textBlocks: 1, offsetBlocks: 0, offsets: [], phoneCopies: [], scaleText: [], desktopOnly: [],
    sectionBackgrounds: sectionBackgrounds(CSS, { sections: ['sec1', 'sec2'] }) };
  const lines = statsLines(s).join('\n');
  assert.match(lines, /section backgrounds by CSS .*: 2/);
  assert.match(lines, /section 2 \(sec2\)/);
  assert.match(lines, /SITE-WIDE \(every section\)/);
});

test('the owner\'s file allows a section background fade (by section id or site-wide) and nothing else on a section', () => {
  assert.equal(ownerCssPermission('section background: site-wide', '.page-section .section-background { background-image: linear-gradient(90deg, var(--a), var(--b)); }').ok, true);
  assert.equal(ownerCssPermission('section background: hero', 'section[data-section-id="ab12"] .section-background { background: linear-gradient(red, blue); }').ok, true);
  assert.equal(ownerCssPermission('section background: space', '.page-section { padding-top: 40px; }').ok, false, 'section space stays native');
  assert.equal(ownerCssPermission('section background: text', '.page-section h2 { font-size: 40px; }').ok, false);
});
