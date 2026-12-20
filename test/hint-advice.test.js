// WORK ORDER 3, W3 A (3 Dec 2026): NO GATE HINT MAY ADVISE WHAT THE SAVE STEP REFUSES.
// On 3 Dec the finish-page.mjs hints still sent builders to an inline text-decoration on a link (UNDERLINE,
// UNDERLINE COLOUR), a coded <details> (DEAD CONTROL), an id in a small code block (IN-PAGE ANCHOR), pointer-events in
// an overlay code block (LINK not clickable), svg sizes in icon code blocks (ICON SIZE), a box-shadow in a code block
// (SHADOW MISSING) and accepted.json entries with only free words (no "OK ACCEPT" comment, W2 F). The save refused
// each one. Here:
//   1. every refused way of finish-page.mjs REFUSED_WAYS is proven refused by the real save functions of code-rules.mjs;
//   2. no FIXES hint advises one (wrongAdvice), and the old hints of 3 Dec DO fail this test;
//   3. each concrete example a hint gives is run through code-rules.mjs and passes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageSaveRefusal, cssSaveRefusal, inlineTextStyleFaults } from '../squarespace/code-rules.mjs';
import { FIXES, fixHint, REFUSED_WAYS, wrongAdvice } from '../squarespace/finish-page.mjs';
import { entryApproval } from '../squarespace/approvals.mjs';
import { sectionGradientRule, photoGradientRule, gradientPart } from '../squarespace/recipes/image-cards.mjs';
import { span as colourSpan } from '../squarespace/recipes/text-colours.mjs';

const L = (x1, x2, y1, y2, extra = {}) => ({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, verticalAlignment: 'top', ...extra });
const blk = (id, def, value, { d = L(1, 8, 0, 2), m = L(1, 8, 0, 2) } = {}) => ({ content: { value: { id, definitionName: `website.components.${def}`, value } }, layout: { desktop: d, mobile: m } });
const text = (id, html, value = {}, lay) => blk(id, 'html', { engine: 'wysiwyg', html, ...value }, lay);
const code = (id, html) => blk(id, 'code', { html });
const page = (extra = [], section = {}) => ({ regions: [{ sections: [{ id: 's1', ...section, fluidEngineContext: { gridContents: [text('t0', '<p style="white-space:pre-wrap;">Hello</p>'), ...extra] } }] }] });
const save = (extra, opts = {}, section = {}) => pageSaveRefusal(page(), page(extra, section), opts);
const off = (x, y) => ({ offset: { x: { unit: 'px', value: x }, y: { unit: 'px', value: y } } });
const see = { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'white', alphaModifier: 0 } };
const pad = { top: { unit: '%', value: 3 }, right: { unit: '%', value: 0 }, bottom: { unit: '%', value: 0 }, left: { unit: '%', value: 3 } };
const board = (id, t) => ({ id, at: '2026-12-03T10:00:00Z', text: t, from: 'board' });

// 1. each refused way, proven refused by the save step (pageSaveRefusal / cssSaveRefusal) or the approvals (entryApproval)
const PROOF = {
  'an inline style on a text': () => save([text('t1', '<p><a href="/x" style="text-decoration:none">More</a></p>')]),
  'a code block not approved by the owner': () => save([code('c1', '<div class="pill">New</div><style>.pill{padding:4px 10px;border-radius:99px}</style>')]),
  'a hand-built accordion': () => save([code('c2', '<details><summary>Q</summary>A</details>')]),
  'a script': () => save([code('c3', '<div class="x">x</div><script>document.title = 1</script>')]),
  'Scale / Skew': () => save([blk('o1', 'shape', { transforms: { scale: { x: { value: 100 }, y: { value: 110 } } } })]),
  'an Offset without its why': () => save([blk('o2', 'shape', { transforms: off(0, 8), breakpointOverrides: { system_mobile: { transforms: off(0, 0) } } })]),
  'page CSS on a button / link or on a size / spacing': () => cssSaveRefusal('', '/* New home: buttons */\nsection[data-section-id="s1"] .sqs-block-button-element { padding: 2px 8px; }\n'),
  'a see-through background with padding': () => save([text('t2', '<p>x</p>', { containerStyles: { backgroundEnabled: true, backgroundColor: see, padding: pad } })]),
  'a phone copy without its why': () => save([text('d1', '<h2>Calm care close to home</h2>', {}, { d: L(1, 8, 2, 4), m: L(1, 8, 2, 4, { visible: false }) }), text('p1', '<h3>Calm care close to home</h3>', {}, { d: L(1, 8, 4, 6, { visible: false }), m: L(1, 8, 4, 6) })]),
  'an approval entry without his "OK" comment': () => (entryApproval({ page: 'home', pattern: '^HOVER', ownerDecision: 'owner said it is fine', reason: 'looked' }, { file: 'accepted.json', comments: [] }).via == null ? 'NOT COUNTED' : null),
};

test('W3 A: every way in REFUSED_WAYS is refused by the real save step / approvals (the list is honest)', () => {
  for (const w of REFUSED_WAYS) {
    assert.ok(PROOF[w.way], `no proof for "${w.way}"`);
    assert.ok(PROOF[w.way](), `"${w.way}" is NOT refused by code-rules.mjs: take it out of REFUSED_WAYS`);
  }
});

test('W3 A: no FIXES hint advises a way the save refuses', () => {
  const wrong = FIXES.map(([re, h]) => [re.source, wrongAdvice(h)]).filter(([, w]) => w.length);
  assert.deepEqual(wrong, []);
});

test('W3 A: the old hints of 3 Dec 2026 fail the check (they advised refused ways)', () => {
  const OLD = {
    'UNDERLINE COLOUR': 'the underline\'s colour / strength as the design (e.g. a faint 40% line): text-decoration-color inline on the link in the native text html, or the site\'s link style; never a heavier line than the design',
    UNDERLINE: 'a link underlined where the design has none (or the other way): the link\'s own style inline (text-decoration:none on the <a> in the native text html), or the site\'s link style (Site Styles > links; check every page first)',
    'DEAD CONTROL': 'the design\'s control opens and closes (a <details> row, a +/- button): build it as a NATIVE accordion block (or a coded <details> that really toggles), never a static title / minus; a second tap must close it',
    'IN-PAGE ANCHOR': 'a link to #id must land where the design\'s does (the section top): put the id on an element at the top of the target section (a small code block in its first row, or the section\'s anchor), not on a rule further down',
    'LINK not clickable': 'something lies on the link: give the link\'s block a higher layer (dz/mz) or pointer-events:none on the overlay code block',
    'ICON SIZE': 'the icon / icon tile at the design\'s size: the svg width / height (and viewBox) in its code block, or the image block\'s size (grid columns / rows) by a quick.mjs job',
    'SHADOW MISSING': 'the design\'s shadow on a card / tag / photo: a native SHAPE block has its own shadow (page data: dropShadow + showDropShadow true, the design\'s blur / distance / colour); a card drawn by a code block gets the box-shadow in its own code; an IMAGE block has no native shadow',
    'CODE TEXT': 'a heading or a paragraph inside a code block: move that text into a NATIVE text block by a quick.mjs job (squarespace/add-blocks-data.js text block, edit-text-data.js style) and keep only the small styled part (badge, icon, button) in the code block',
    HOVER: 'squarespace/hover-check.mjs <site> <page> <block ids>; then accept this item in pages/finish/accepted.json with the result',
  };
  for (const [k, h] of Object.entries(OLD)) assert.ok(wrongAdvice(h).length > 0, `old ${k} hint not caught`);
});

// 3. the concrete things the hints tell a builder to make, each run through code-rules.mjs (all must pass)
const AT = 'COMMENT-1';
const EXAMPLES = [
  { item: 'GRADIENT 1440px section 2: the design has a gradient', says: 'sectionGradientRule', run: () => cssSaveRefusal('', gradientPart('New home: closing gradient', [sectionGradientRule('s1', 'linear-gradient(115deg,#0E2A3B 0%,#4B3157 100%)')])) },
  { item: 'GRADIENT MISSING 1440px card 1: small gradient', says: 'photoGradientRule', run: () => cssSaveRefusal('', gradientPart('New home: card tints', [photoGradientRule('s1', 'b1', 'linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,.4))')])) },
  { item: 'SHADOW MISSING 1440px photo', says: 'page Custom CSS shadow part on that image block', run: () => cssSaveRefusal('', '/* New home: photo shadow */\nsection[data-section-id="s1"] .fe-block-b1 .sqs-block-content { box-shadow: 0 8px 24px rgba(14,42,59,.12); }\n') },
  { item: 'TEXT SHADOW 1440px hero', says: 'photo-treatment / gradient CSS part', run: () => cssSaveRefusal('', gradientPart('New home: hero shade', [sectionGradientRule('s1', 'linear-gradient(180deg,rgba(0,0,0,.45),rgba(0,0,0,0))')])) },
  { item: 'LINK COLOUR 1440px "Read more"', says: 'native text colour span', run: () => save([text('t1', `<p style="white-space:pre-wrap;"><a href="/x">${colourSpan({ r: 214, g: 220, b: 224 })}Read more</span></a></p>`)]) },
  { item: 'UNDERLINE COLOUR 1440px "Read more"', says: 'text.highlight', run: () => save([text('t1', '<p><a href="/x"><span class="sqsrte-text-highlight" data-text-attribute-id="u1">Read more</span></a></p>', { textAttributes: [{ id: 'u1', type: 'highlight', shape: 'underline', color: { type: 'CUSTOM_COLOR' }, thickness: 1 }] })]) },
  { item: 'LINE BREAK 1440px heading', says: 'shift+enter = <br>', run: () => save([text('t1', '<h2 style="white-space:pre-wrap;">Calm care,<br>close to home</h2>')]) },
  { item: 'LINK to another site 1440px "Book"', says: 'target="_blank"', run: () => save([text('t1', '<p><a href="https://example.com" target="_blank">Book</a></p>')]) },
  { item: 'PARTS TEXT STYLE italic "calm"', says: 'italic = <em>', run: () => save([text('t1', '<p><em>calm</em> <strong>care</strong></p>')]) },
  { item: 'IN-PAGE ANCHOR #book', says: 'section.customId', run: () => save([], {}, { customId: 'book' }) },
  { item: 'LINK not clickable 1440px "Book"', says: 'layout zIndex', run: () => save([text('t1', '<p><a href="/book">Book</a></p>', {}, { d: L(1, 8, 0, 2, { zIndex: 5 }), m: L(1, 8, 0, 2, { zIndex: 5 }) })]) },
  { item: 'DEAD CONTROL 1440px FAQ', says: 'NATIVE accordion block', run: () => save([blk('a1', 'accordion', { accordionItems: [{ title: 'Q', description: '<p>A</p>' }] })]) },
  { item: 'ROW CENTRING 1440px row 2', says: 'an Offset with its why', run: () => save([blk('o1', 'shape', { transforms: off(0, 8), breakpointOverrides: { system_mobile: { transforms: off(0, -4) } } })], { reasons: { offsets: { o1: 'the text centres on its icon only 8px lower than any grid row allows' } } }) },
  { item: 'CODE TEXT [block c1]: a heading in a code block', says: 'keeps a real heading tag', run: () => save([code('c1', '<h2 class="gh">Calm care</h2><style>.gh{background:linear-gradient(90deg,#0E2A3B,#4B3157);-webkit-background-clip:text;color:transparent}</style>')], { allowed: [{ kind: 'code', match: 'class="gh"', name: 'gradient heading', commentId: AT, _approval: { via: 'comment', commentId: AT } }] }) },
];

test('W3 A: each example a hint gives passes code-rules.mjs (and the hint really names it)', () => {
  for (const e of EXAMPLES) {
    assert.ok(fixHint(e.item).includes(e.says), `${e.item}: its hint does not say "${e.says}"`);
    assert.equal(e.run(), null, `${e.item}: the example the hint gives is refused`);
  }
  // the colour span the LINK COLOUR hint names is the editor's own (no inline-style fault)
  assert.deepEqual(inlineTextStyleFaults(`<p>${colourSpan({ r: 214, g: 220, b: 224 })}x</span></p>`), []);
});

test('W3 A: the accepted.json entries the hints describe count only with his "OK ACCEPT <name>" board comment', () => {
  for (const item of ['SHADOW SHAPE 1440px card 1: drop', 'LOOK 1440px overlap text "NEW" (media)', 'LOOK 390px box-edge "x" (side room)', 'HOVER 1440px card', 'CODE SHARE 31% of the page']) {
    assert.match(fixHint(item), /"commentId"/, `${item}: the hint must ask for commentId`);
  }
  const entry = { page: 'home', pattern: '^SHADOW SHAPE', nativeShadow: true, ownerDecision: 'owner 3 Dec 2026: native card shadows accepted', reason: 'looked at 1440', name: 'native shadow', commentId: AT };
  assert.equal(entryApproval(entry, { file: 'accepted.json', comments: [board(AT, 'OK ACCEPT native shadow')] }).via, 'comment');
  assert.equal(entryApproval({ ...entry, commentId: undefined }, { file: 'accepted.json', comments: [board(AT, 'OK ACCEPT native shadow')] }).via, null);
});
