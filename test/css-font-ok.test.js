// Owner 8 Dec 2026 (tool consolidation item 22): "The owner's font OK (e.g. "OK CSS font: Great Vibes")
// passes through to the builder, so the approved font is used on the built page." Before: the CSS guard inside the build
// refused the kit part "font: Great Vibes - Paragraph 1 ..." because the builder's job never names css.commentId, so the
// chat had to build with --look-except and save the font part alone. Now cssPartsApproval (quick.mjs, the build's save
// queue) finds his own board comment "OK CSS <words>" whose words are in the part heading.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cssPartsApproval, ownerCssComment } from '../squarespace/approvals.mjs';

const FONT = { heading: 'font: Great Vibes - Paragraph 1 (large text) is the script style (LOOK-KIT row 12)', text: '/* font: Great Vibes - Paragraph 1 */\n.sqs-html-content p.sqsrte-large { font-family: "Great Vibes", cursive !important; }' };
const owner = (id, text) => ({ id, from: 'board', by: 'owner', text });

test('the owner\'s "OK CSS font: Great Vibes" on the card approves that kit part with no commentId in the job', () => {
  const comments = [owner('c1', 'looks good'), owner('mz216edf64ec', 'OK CSS font: Great Vibes')];
  const r = cssPartsApproval([FONT], { comments });
  assert.equal(r.ok, true, r.lines.join(' | '));
  assert.match(r.lines[0], /owner comment mz216edf64ec/);
  assert.equal(ownerCssComment(comments, FONT.heading).id, 'mz216edf64ec');
});

test('still refused: no OK, an OK for another part, a one-word OK, an OK not written by the owner on the board', () => {
  assert.equal(cssPartsApproval([FONT], { comments: [] }).ok, false);
  assert.equal(cssPartsApproval([FONT], { comments: [owner('a', 'OK CSS font: Playfair Display')] }).ok, false, 'another font');
  assert.equal(cssPartsApproval([FONT], { comments: [owner('b', 'OK CSS font')] }).ok, false, 'too short to name a part');
  assert.equal(cssPartsApproval([FONT], { comments: [{ id: 'c', from: 'trello', text: 'OK CSS font: Great Vibes' }] }).ok, false, 'a Trello comment is not his OK');
  assert.equal(cssPartsApproval([FONT], { comments: [owner('d', 'OK CODE font: Great Vibes')] }).ok, false, 'another kind of OK');
  const other = { heading: 'hero overlay text size', text: '/* hero overlay text size */ h1 { font-size: 90px; }' };
  assert.equal(cssPartsApproval([FONT, other], { comments: [owner('e', 'OK CSS font: Great Vibes')] }).ok, false, 'one OK approves only its own part');
});

test('the build job carries its client, so the save queue finds the card comments', () => {
  const src = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(src, /madeBy: 'build-from-layout', client, page: x\.page/);
  assert.match(fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8'), /cssPartsApproval\(refused, \{ client: job\.client \?\? null, commentId: job\.css\.commentId \?\? null \}\)/);
});

// Stacy chat 9 Dec 2026: her "OK CSS font: Great Vibes" did not reach the kit's two generated script parts ("heading
// script words", "script line: Heading 4"), whose headings do not name the font, and both wrote her berry as a colour
// code (1. TEXT: never CSS colour codes). Now the kit writes the nearest site colour, and his font OK covers every part
// whose only font is that font and that sets only the letters' look.
test('his font OK covers the kit\'s script parts (by their font, not their heading); the colour is a site colour', async () => {
  const K = await import('../scripts/site-kit.mjs');
  const palette = ['#FFFDF9', '#FAF5EE', '#9C3D5E', '#41594A', '#2B2622'];
  const sw = { font: 'Great Vibes', color: '#9C3D5E', ratio: 1, line: 1 };
  const words = K.scriptWordsPart(sw, palette); const line = K.scriptLinePart(sw, 'Cormorant Garamond', palette);
  for (const p of [words, line]) { assert.match(p, /color: hsla\(var\(--accent-hsl\), 1\);/); assert.doesNotMatch(p, /#9C3D5E/i); }
  assert.equal(K.siteColourCss('#6E2A43', palette), 'hsla(var(--black-hsl), 1)', 'a dark wine stays dark: ink, not the mid berry (lightness first, 9 Dec 2026)');
  assert.equal(K.siteColourCss('#A3445F', palette), 'hsla(var(--accent-hsl), 1)', 'a mid berry stays the berry');
  assert.equal(K.siteColourCss('#F7EFE6', palette), 'hsla(var(--lightAccent-hsl), 1)', 'a light cream stays light');
  assert.equal(K.siteColourCss('#2A2622', palette), 'hsla(var(--black-hsl), 1)');
  assert.equal(K.siteColourCss('#9C3D5E', null), '#9C3D5E', 'no palette: the code stays (and needs an OK)');
  const comments = [owner('mz216edf64ec', 'OK CSS font: Great Vibes')];
  const parts = [{ heading: K.SCRIPT_WORDS_HEADING, text: words }, { heading: K.SCRIPT_LINE_HEADING, text: line }];
  const r = cssPartsApproval(parts, { comments });
  assert.equal(r.ok, true, r.lines.join(' | '));
  assert.equal(r.lines.filter((l) => /owner comment mz216edf64ec/.test(l)).length, 2);
});

test('the font OK covers no other font, no text size, no colour code and nothing beyond the letters\' look', async () => {
  const { ownerFontComment } = await import('../squarespace/approvals.mjs');
  const ok = [owner('f', 'OK CSS font: Great Vibes')];
  const part = (decl) => `/* script x */\n.sqs-html-content h4 { font-family: "Great Vibes", cursive; ${decl} }`;
  assert.equal(ownerFontComment(ok, part('font-weight: 400;')).id, 'f');
  assert.equal(ownerFontComment(ok, part('font-size: 1.1em;')), null, 'a size is native only');
  assert.equal(ownerFontComment(ok, part('color: #9C3D5E;')), null, 'a colour code');
  assert.equal(ownerFontComment(ok, part('display: none;')), null, 'nothing hidden');
  assert.equal(ownerFontComment(ok, part('') + '\nh2 { font-family: "Allura", cursive; }'), null, 'two fonts in one part');
  assert.equal(ownerFontComment([owner('g', 'OK CSS font: Allura')], part('')), null, 'another font');
  assert.equal(ownerFontComment([{ id: 'h', from: 'trello', text: 'OK CSS font: Great Vibes' }], part('')), null, 'not his board comment');
  assert.equal(ownerFontComment(ok, '/* x */\n.sqs-html-content h4 { font-weight: 600; }'), null, 'no font in the part');
});
