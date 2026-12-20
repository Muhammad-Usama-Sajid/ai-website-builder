// Owner 8 Dec 2026 ("OK CSS SECTION SPACE"; the Stacy compare: s2 top space 27px in the design, 95px in the drawing).
// The 95px was the shell's section height setting (Medium = 6.6vmax), which the build never saves (it saves Custom, 0):
// the drawing now uses the build's setting, so the design's space is drawn with empty rows. The permission for section
// space CSS was WITHDRAWN in the owner's final list (8 Dec 2026): sections get no CSS (Fill Screen, Row Count, Gap).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sectionStarter } from '../scripts/grid-design.mjs';
import { ownerCssPermission, readPermissions } from '../squarespace/owner-permissions.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('a section is drawn with the height setting the build saves (Custom), whatever the shell had', () => {
  for (const h of ['small', 'medium', 'large', 'custom']) {
    const section = `<section class="page-section layout-engine-section section-height--${h} content-width--wide %%THEMECLS%%" data-section-id="%%SID%%" id="%%ANCHOR%%">%%BG%%<div class="content-wrapper">%%FE%%</div></section>`;
    const html = sectionStarter({ theme: 'white', rows: { d: 4, m: 4 }, blocks: [] }, 2, { samples: { section }, site: { images: {} }, codeOf: () => '' });
    assert.match(html, /section-height--custom\b/, h);
    assert.doesNotMatch(html, /section-height--(small|medium|large)\b/, h);
  }
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-from-layout.mjs'), 'utf8');
  assert.match(src, /sectionHeight: 'section-height--custom', customSectionHeight: 0/, 'the build saves Custom, 0 (the drawing matches it)');
});

test('section space CSS is WITHDRAWN (the owner\'s final list 8 Dec 2026: SECTIONS: NO CSS; Fill Screen, Row Count, Gap)', () => {
  assert.ok(!readPermissions().css.some((k) => k.kind === 'section space'));
  const shared = 'section[data-section-id="a1"] .content-wrapper, section[data-section-id="b2"] .content-wrapper { padding-top: 27px !important; }';
  assert.equal(ownerCssPermission('section space: top 27px', shared).ok, false);
  assert.equal(ownerCssPermission('section space: top 27px', '.fe-block-x { padding-top: 27px; }').ok, false, 'never one block');
});

test('only the FIRST section keeps the shell\'s header offset on its background (19 Dec 2026, samleedesign Home: a 115px dark band above section photos)', () => {
  const section = '<section class="page-section %%THEMECLS%%" data-section-id="%%SID%%" id="%%ANCHOR%%"><div class="section-border">\n    <div class="section-background" style="top: 114.984px;">%%BG%%</div>\n  </div>%%FE%%</section>';
  const first = sectionStarter({ theme: 'white', rows: { d: 4, m: 4 }, blocks: [] }, 1, { samples: { section }, site: { images: {} }, codeOf: () => '' });
  const later = sectionStarter({ theme: 'white', rows: { d: 4, m: 4 }, blocks: [] }, 2, { samples: { section }, site: { images: {} }, codeOf: () => '' });
  assert.match(first, /section-background" style="top: 114\.984px;"/, 'section 1 sits under the header: offset kept');
  assert.doesNotMatch(later, /top: 114\.984px/, 'section 2 has no header above it: no offset');
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'design-from-layout.mjs'), 'utf8');
  assert.match(src, /sectionBgOffset\(samples\.section, fe === 'L1'\)/, 'the look page draws the same');
});
