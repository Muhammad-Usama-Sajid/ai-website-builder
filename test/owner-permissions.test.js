// Owner 8 Dec 2026 (tool consolidation item 17b): "The CSS guard (and every other check that asks for an owner OK) must
// READ knowledge/OWNER-PERMISSIONS.md. CSS kinds already allowed there ... pass WITHOUT a board comment. Test: a
// list-dots CSS part saves with no "OK CSS" comment because the file allows it."
import test from 'node:test';
import assert from 'node:assert/strict';
import { readPermissions, ownerCssPermission, parsePermissions } from '../squarespace/owner-permissions.mjs';
import { cssAddCheck, SQS } from '../squarespace/recipes/native-component-css.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';
import { cssSaveRefusal, pageCssItems, siteWidePart } from '../squarespace/code-rules.mjs';

const PAGE = '5f0a1b2c3d4e5f60718293a4';
const DOTS = `/* list dots: site-wide */\n.sqs-html-content ul li::marker { color: #5A2849; }\n.sqs-html-content ul li { padding-left: 6px; }\n`;
const DOTS_PAGE = `/* list dots - about */\n#collection-${PAGE} .sqs-html-content ul li::marker { color: #5A2849; }\n`;

test('the file lists the kinds the owner allows, with the tool\'s own component roots', () => {
  const p = readPermissions();
  // the owner's FINAL list (8 Dec 2026): these kinds, and the older lines he left out are gone
  for (const k of ['font weight', 'gradient heading', 'button look', 'bullets', 'accordion', 'form', 'photo corners', 'card effect', 'hover', 'header footer', 'pills']) assert.ok(p.css.some((x) => x.kind === k), k);
  for (const k of ['link style', 'section space', 'heading script words', 'script line']) assert.ok(!p.css.some((x) => x.kind === k), `${k} is not in the final list`);
  for (const k of ['accordion', 'bullets', 'form']) for (const r of SQS[k].roots) assert.ok(p.css.find((x) => x.kind === k).roots.includes(r), `${k} ${r}`);
  assert.deepEqual(parsePermissions('no block here').css, [], 'no file block: nothing is allowed');
});

test('a list-dots CSS part SAVES with no "OK CSS" comment because the file allows it (site-wide and one page)', () => {
  for (const css of [DOTS, DOTS_PAGE]) {
    const g = cssAddCheck(css, { cssParts, existing: '' });
    assert.equal(g.ok, true, JSON.stringify(g.parts));
    assert.match(g.parts[0].why, /OWNER-PERMISSIONS/);
    assert.equal(cssSaveRefusal('', css), null, 'the save refuses nothing');
    assert.deepEqual(pageCssItems(cssParts(css), { ids: { collection: PAGE, sections: [], blocks: [] }, page: 'about' }), [], 'the gate asks for nothing');
  }
});

test('the file never allows hidden styling, a block id, another kind\'s selectors or an unnamed kind', () => {
  assert.equal(ownerCssPermission('list dots', '.sqs-html-content ul { display: none }').ok, false);
  // CHANGED 15 Dec 2026 (owner, lists: "Only one place uses the style: target that block's id"): a list kind may name ONE
  // block by its id (or-block-id); a kind without that option still never names a block
  assert.equal(ownerCssPermission('list dots', '#block-yui_3_17 .sqs-html-content ul { color: red }').ok, true);
  assert.equal(ownerCssPermission('accordion', '#block-yui_3_17 .sqs-block-accordion { color: red }').ok, false);
  assert.equal(ownerCssPermission('list dots', '.sqs-block-button a { color: red }').ok, false);
  assert.equal(ownerCssPermission('hero tweaks', '.sqs-html-content ul { color: red }').ok, false);
  assert.equal(siteWidePart('hero tweaks', '.sqs-html-content ul { color: red }'), false);
  // the guard still refuses a part the file does not allow (it needs his board comment)
  assert.equal(cssAddCheck(`/* hero tweaks */\nsection[data-section-id="${PAGE}"] h1 { font-size: 80px }\n`, { cssParts, existing: '' }).ok, false);
  // a form part for one section (pill choices) passes; an accordion part for one page passes
  assert.equal(ownerCssPermission('form fields: pill choices', `section[data-section-id="${PAGE}"] .sqs-block-form .form-item { border-radius: 99px }`).ok, true);
  assert.equal(ownerCssPermission('native component: accordion - faq', `#collection-${PAGE} .sqs-block-accordion .accordion-item__title { letter-spacing: 0.02em }`).ok, true);
  // 1. TEXT: a size or a font is never CSS, in any kind
  assert.match(ownerCssPermission('native component: accordion - faq', `#collection-${PAGE} .sqs-block-accordion .accordion-item__title { font-size: 20px }`).why, /sizes are native only/);
});

test('the owner\'s FINAL CSS list (8 Dec 2026): each kind with its own limits', () => {
  const ok = (h, css) => ownerCssPermission(h, css);
  // 1. TEXT: font weight allowed; size / font never; colour codes never
  assert.equal(ok('font weight: site-wide', '.sqs-html-content h2 { font-weight: 500; }').ok, true);
  assert.match(ok('font weight: site-wide', '.sqs-html-content h2 { font-weight: 500; font-size: 40px; }').why, /sizes are native only/);
  assert.match(ok('font weight: site-wide', '.sqs-html-content h2 { color: #9C3D5E; }').why, /may set only font-weight/);
  // gradient heading: one native text block by its id, site colours only
  const g = '#block-yui_3_17_2_1_1_2 h2 { background-image: linear-gradient(90deg, hsla(var(--accent-hsl), 1), hsla(var(--black-hsl), 1)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; }';
  assert.equal(ok('gradient heading: home s1', g).ok, true, ok('gradient heading: home s1', g).why);
  assert.match(ok('gradient heading: home s1', g.replace('hsla(var(--accent-hsl), 1)', '#ff00aa')).why, /colour code/);
  assert.match(ok('gradient heading: home s1', '.sqs-html-content h2 { -webkit-background-clip: text; }').why, /ONE block by its id/);
  // 7. card effect: gradient and glass by block id
  assert.equal(ok('glass card: services', '.fe-block-abc123 { backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }').ok, true);
  assert.match(ok('glass card: services', '.fe-block-abc123 { padding: 20px; }').why, /may set only/);
  // 10. hover: :hover / :focus rules only
  assert.equal(ok('link hover: site-wide', '.sqs-html-content a:hover { opacity: 0.8; }').ok, true);
  assert.match(ok('link hover: site-wide', '.sqs-html-content a { text-decoration: none; }').why, /:hover \/ :focus rules only/);
  // 12. pills: Monospace / Paragraph 3 changed SITE-WIDE
  assert.equal(ok('pills: site-wide', '.sqs-html-content pre { border-radius: 99px; }').ok, true);
  assert.match(ok('pills: services', `section[data-section-id="${PAGE}"] .sqs-html-content pre { border-radius: 99px; }`).why, /SITE-WIDE only/);
  // 6. photo corners: corner radius only
  assert.equal(ok('photo corners: services', `section[data-section-id="${PAGE}"] .sqs-block-image .fluid-image-container { border-top-left-radius: 250px !important; overflow: hidden !important; }`).ok, true);
  assert.match(ok('photo corners: services', '.sqs-block-image img { filter: blur(2px); }').why, /may set only/);
  // 8. sections: no kind points at the section itself
  assert.equal(ok('section space: top 27px', `section[data-section-id="${PAGE}"] .content-wrapper { padding-top: 27px; }`).ok, false);
  assert.equal(ok('header: site-wide', '#header .header-nav-item a:hover { opacity: 0.8; }').ok, true);
});

test('a native component part with a text size or font is no standing permission any more (owner\'s final list, 1. TEXT)', () => {
  assert.equal(siteWidePart('native component: accordion - faq', '.sqs-block-accordion .accordion-item__title { font-size: 20px }'), false);
  assert.equal(siteWidePart('native component: accordion - faq', '.sqs-block-accordion .accordion-item__title { letter-spacing: 0.02em }'), true);
});

test('the owner\'s answers (9 Dec 2026): number circles (one site-wide kit part, its own number size), slideshow, list section, link weight; old live CSS is never removed by a chat', async () => {
  const ok = (h, css) => ownerCssPermission(h, css);
  const nc = '.lk-num { width: 56px; height: 56px; border-radius: 50%; border: 1.5px solid hsla(var(--accent-hsl), 1); }\n.lk-num__n { font-family: var(--heading-font-font-family); font-size: 22px; }';
  assert.equal(ok('number circles: site-wide', nc).ok, true, ok('number circles: site-wide', nc).why);
  // CHANGED 15 Dec 2026 (owner: "A whole page uses the same style: page-wide CSS"): no longer site-wide only
  assert.equal(ok('number circles: about', `#collection-${PAGE} .lk-num { width: 56px; }`).ok, true);
  assert.equal(ok('slideshow: home', `#collection-${PAGE} .gallery-slideshow .gallery-slideshow-item { border-radius: 12px; }`).ok, true);
  assert.equal(ok('list section: cards', '.user-items-list .list-item { border-radius: 16px; }').ok, true);
  assert.equal(ok('link weight: site-wide', '.sqs-html-content a { font-weight: 600; }').ok, true);
  assert.match(ok('link weight: site-wide', '.sqs-html-content a { text-decoration-color: hsla(var(--accent-hsl), 1); }').why, /may set only font-weight/);
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync(new URL('../squarespace/code-rules.mjs', import.meta.url), 'utf8'), /OLD CSS ALREADY LIVE on a client site: never remove it yourself/);
  assert.match(readFileSync(new URL('../knowledge/OWNER-PERMISSIONS.md', import.meta.url), 'utf8'), /never removed by a chat because of this list/);
});
