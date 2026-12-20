// recipes/native-text.mjs (3 Dec 2026, owner rule NO HIDDEN CODE): native text blocks had font-size:min(...),
// line-height, margins, text-shadow ... inline (768 Wellness blocks). The editor ignores them, so the owner saw another
// page in the editor. The text now takes the NEAREST site text style + native marks, and the grid rows grow where the
// text got taller. These tests fail on the old code (no recipe; text-style.mjs wrote the inline style by default).
import test from 'node:test';
import assert from 'node:assert/strict';
import { nearestStyle, nativeHtml, cleanInline, growLayout, planText, belowOf, cardsOf, rowsFor, upperText, styleKeyOf, partnerShifts, rowGroups, pillsOf, pillCols, widenPills } from '../squarespace/recipes/native-text.mjs';
import { inlineTextStyleFaults } from '../squarespace/code-rules.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// the Wellness site's own style sizes, measured 3 Dec 2026 at 1440 / 390
const site = {
  d: { h1: { fs: 71.6 }, h2: { fs: 47.5 }, h3: { fs: 32.7 }, h4: { fs: 29 }, p1: { fs: 20 }, p2: { fs: 17 }, p3: { fs: 14.9 }, mono: { fs: 12.8 } },
  m: { h1: { fs: 53.5 }, h2: { fs: 37.3 }, h3: { fs: 27.3 }, h4: { fs: 24.7 }, p1: { fs: 18.7 }, p2: { fs: 16.7 }, p3: { fs: 15.3 }, mono: { fs: 14 } },
};

test('the nearest native style: own family within 2px wins, else the nearest size (font change listed)', () => {
  assert.equal(nearestStyle({ d: 29 }, site, 'h3').key, 'h4'); // a desktop twin at 29px = Heading 4
  assert.equal(nearestStyle({ m: 27 }, site, 'h3').key, 'h3'); // its phone twin at 27px = Heading 3
  const card = nearestStyle({ d: 17, m: 17 }, site, 'h4'); // a 17px italic card text built as h4 (H4 = 29px)
  assert.equal(card.key, 'p2'); assert.ok(card.fontChange);
  assert.equal(nearestStyle({ d: 17, m: 17 }, site, 'h4', { keepFont: true }).key, 'h4');
  assert.equal(nearestStyle({ d: 50, m: 34 }, site, 'h2').key, 'h2');
  assert.deepEqual(nearestStyle({ d: 50, m: 34 }, site, 'h2').off, { d: -2.5, m: 3.3 });
  assert.equal(nearestStyle({ d: 13, m: 11.5 }, site, 'mono').key, 'mono');
  assert.equal(nearestStyle({}, site, 'p3').key, 'p3'); // not shown anywhere: kept
});

test('the html becomes native: no style but white-space / text-align / colour; italic -> <em>, bold -> <strong>, capitals typed', () => {
  const old = '<h4 style="white-space:pre-wrap;font-size:min(22px, max(1.528vw, min(17px, 4.359vw)));line-height:1.35;font-style:italic;margin:0 0 20px;" data-rte-preserve-empty="true"><span class="sqsrte-text-color--custom" style="color: #A8BBA6;">The Future</span></h4>'
    + '<p style="text-align:center;white-space:pre-wrap;font-size:14px;text-transform:uppercase;font-weight:600;max-width:520px;" data-rte-preserve-empty="true">Home &amp; care <a href="/x" style="text-decoration:none;">link</a></p>'
    + '<pre style="font-size:13px;letter-spacing:3px;text-shadow:0 1px 8px #000;margin:0 0 17px;"><code style="font-size:13px;line-height:1.4;">Four pathways</code></pre>';
  const r = nativeHtml(old, (k, e) => ['p1', 'p3', 'mono'][k]);
  assert.deepEqual(inlineTextStyleFaults(r.html), []);
  assert.equal(r.html,
    '<p class="sqsrte-large" style="white-space:pre-wrap;" data-rte-preserve-empty="true"><em><span class="sqsrte-text-color--custom" style="color: #A8BBA6;">The Future</span></em></p>'
    + '<p class="sqsrte-small" style="text-align:center;white-space:pre-wrap;" data-rte-preserve-empty="true"><strong>HOME &amp; CARE <a href="/x">LINK</a></strong></p>'
    + '<pre><code>Four pathways</code></pre>');
  assert.deepEqual(r.elements.map((e) => e.from), ['h4', 'p2', 'mono']);
  assert.ok(r.elements[0].dropped.includes('font-size') && r.elements[0].dropped.includes('margin'));
  assert.ok(r.elements[2].dropped.includes('text-shadow') && r.elements[2].dropped.includes('letter-spacing'));
  assert.equal(upperText('a &amp; b <a href="/x">c</a>'), 'A &amp; B <a href="/x">C</a>');
  assert.equal(styleKeyOf('p', ' class="sqsrte-small"'), 'p3');
});

test('inline spans: colour span keeps only its colour; a styled span becomes a native mark or goes', () => {
  const r = cleanInline('<span class="sqsrte-text-color--custom" style="color: #fff; font-weight: 500;">a</span> <span style="font-weight:700;font-size:20px">b</span> <span style="font-style:italic">c</span> <span style="font-size:9px">d</span>');
  assert.equal(r.html, '<span class="sqsrte-text-color--custom" style="color: #fff;">a</span> <strong>b</strong> <em>c</em> d');
  assert.deepEqual(r.dropped.sort(), ['font-size', 'font-weight']);
});

// THE ROW STEP, REBUILT 3 Dec 2026 (12 Wellness pages refused, 15-174 new faults each). These tests fail on the old
// growLayout (needs = { id: rows }; its "no overlap" step cut a text sharing ONE column with a block, its "free rows"
// step grew a text out of its card).
test('a text in a card never leaves the card: rows are inserted under it and the card grows (Wellness Research s6)', () => {
  // the old row step put the text at rows 1-6, ABOVE its card's top (row 3): "sits across its box's edge"
  const blocks = [
    { id: 'card', s: { x: 1, y: 3 }, e: { x: 24, y: 8 }, kind: 'website.components.shape' },
    { id: 'text', s: { x: 3, y: 4 }, e: { x: 18, y: 8 }, va: 'top' },
    { id: 'icon', s: { x: 1, y: 5 }, e: { x: 3, y: 6 }, kind: 'website.components.code' }, // shares ONE column with the text
    { id: 'photo', s: { x: 1, y: 11 }, e: { x: 13, y: 22 }, kind: 'website.components.imageFluid' },
  ];
  const plan = { shift: 0, need: 6, ins: [{ L: 8, k: 2, grow: false }] };
  const r = growLayout(blocks, { text: plan }, { rows: 26 });
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.deepEqual([by.text.s.y, by.text.e.y], [4, 9]); // not cut by the icon, not above the card
  assert.deepEqual([by.card.s.y, by.card.e.y], [3, 10]); // the card grew with it
  assert.ok(by.text.s.y >= by.card.s.y && by.text.e.y <= by.card.e.y);
  assert.deepEqual([by.icon.s.y, by.icon.e.y], [5, 6]); // the icon stays
  assert.deepEqual([by.photo.s.y, by.photo.e.y], [13, 24]); // blocks under it moved
  assert.equal(r.added, 2);
});

test('the dropped margin-top becomes whole rows: the words stay where they were (Wellness: 31-92 such texts a page)', () => {
  // words were 30px under the block top (margin-top), rows of 39.5px: the block moves down 1 row; the words end 9.5px
  // lower than before: with no room below that is a row insertion, with 40px of room it is not
  const m = (extra) => [{ pitch: 39.5, need: 2, old: { top: 30, bot: 90 }, now: { top: 0, bot: 60 }, ...extra }];
  assert.deepEqual(planText({ va: 'top', s: 4, e: 8, m: m({}) }), { shift: 1, need: 2, exact: true, ins: [{ L: 6, k: 1, grow: false }] });
  assert.deepEqual(planText({ va: 'top', s: 4, e: 8, m: m({ up: 6, down: 40 }) }), { shift: 1, need: 2, exact: true, ins: [] });
  // a 5px margin with room above: no row (the words rise 5px), not a whole row down
  assert.equal(planText({ va: 'top', s: 4, e: 8, m: [{ pitch: 39.5, need: 2, old: { top: 5, bot: 65 }, now: { top: 0, bot: 60 }, up: 30, down: 30 }] }).shift, 0);
  // the block holds the rows of the FIRST width (1440); at 1024 the native words are relatively bigger (the old vw sizes
  // shrank) and Squarespace stretches the block's rows itself: only what the stretch does not carry is inserted (the
  // old plan inserted 5 rows for 1024 and the 1440 cards were full of empty rows: Wellness Locations / Research)
  const w = planText({ va: 'top', s: 0, e: 4, m: [{ pitch: 36.5, gap: 12, need: 4, needPx: 140, old: { top: 30, bot: 126 }, now: { top: 0, bot: 131 } }, { pitch: 28.6, gap: 12, need: 7, needPx: 190, old: { top: 21.7, bot: 89.5 }, now: { top: 0, bot: 185 } }] });
  assert.equal(w.shift, 1); assert.equal(w.need, 4); assert.equal(w.ins[0].k, 2);
  // a text block with its own background keeps its rows
  assert.equal(planText({ va: 'top', s: 0, e: 6, m: [{ pitch: 40, gap: 12, need: 2, needPx: 60, filled: true, old: { top: 0, bot: 60 }, now: { top: 0, bot: 60 } }] }).need, 7);
  // a bottom-aligned text that got taller: rows above it, the text grows (its bottom stays)
  assert.deepEqual(planText({ va: 'bottom', s: 13, e: 17, m: [{ pitch: 40, need: 6, old: { top: 120, bot: 190 }, now: { top: 40, bot: 190 } }] }).ins, [{ L: 15, k: 2, grow: true }]);
});

test('an icon that starts on the first row of the text, inside its place, rides with the text (Wellness Locations clock icon)', () => {
  const blocks = [
    { id: 'icon', s: { x: 1, y: 17 }, e: { x: 3, y: 18 }, kind: 'website.components.imageFluid' },
    { id: 'text', s: { x: 1, y: 17 }, e: { x: 8, y: 19 }, kind: 'website.components.html' },
    { id: 'photo', s: { x: 9, y: 17 }, e: { x: 16, y: 18 }, kind: 'website.components.imageFluid' }, // beside: stays
  ];
  const r = growLayout(blocks, { text: { shift: 1, need: 2, exact: true, ins: [] } }, { rows: 25 });
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.deepEqual([by.text.s.y, by.text.e.y], [18, 19]);
  assert.deepEqual([by.icon.s.y, by.icon.e.y], [18, 19]);
  assert.deepEqual([by.photo.s.y, by.photo.e.y], [17, 18]);
});

test('a card whose DRAWN area holds the words is its card even when the text runs past it in the data', () => {
  // Wellness Locations phone: "Clinic hours" rows 15-20, its card rows 15-19 (the old margin kept the words inside)
  const rects = { text: { L: 40, R: 340, T: 600, B: 700 }, card: { L: 20, R: 360, T: 560, B: 720, box: true }, next: { L: 20, R: 360, T: 760, B: 900, box: true } };
  assert.deepEqual(cardsOf(rects, ['text']), { text: ['card'] });
  const blocks = [
    { id: 'card', s: { x: 1, y: 15 }, e: { x: 8, y: 19 }, kind: 'website.components.shape' },
    { id: 'text', s: { x: 1, y: 15 }, e: { x: 8, y: 20 }, kind: 'website.components.html' },
    { id: 'next', s: { x: 1, y: 21 }, e: { x: 8, y: 26 }, kind: 'website.components.shape' },
  ];
  const r = growLayout(blocks, { text: { shift: 0, need: 6, exact: true, ins: [{ L: 20, k: 2, grow: false }] } }, { rows: 30, cards: cardsOf(rects, ['text']) });
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.ok(by.card.e.y >= by.text.e.y + 2, `the card grows with its text (card ends ${by.card.e.y}, text ${by.text.e.y})`);
  assert.ok(by.next.s.y > by.card.e.y);
});

test('two texts sharing rows in the data (a label and the link its margin kept under it) stay apart', () => {
  // Wellness Research s3: "4 topics" rows 8-9 and the link "Biologic Therapies ->" rows 8-10, the link's words under
  // the label's words by its old margin-top
  const blocks = [
    { id: 'label', s: { x: 1, y: 8 }, e: { x: 8, y: 9 } },
    { id: 'link', s: { x: 1, y: 8 }, e: { x: 8, y: 10 } },
    { id: 'acc', s: { x: 10, y: 2 }, e: { x: 24, y: 17 }, kind: 'website.components.accordion' },
  ];
  const r = growLayout(blocks, { label: { shift: 0, need: 1, ins: [{ L: 8, k: 1, grow: false }] }, link: { shift: 1, need: 1, ins: [] } }, { rows: 21, below: { label: ['link'] } });
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.ok(by.link.s.y > by.label.s.y + 1, 'the link moved with the label\'s new row');
  assert.deepEqual([by.link.s.y, by.link.e.y], [10, 11]);
  assert.deepEqual([by.acc.s.y, by.acc.e.y], [2, 18]); // a block over the line grows
  assert.deepEqual(belowOf({ label: { L: 0, R: 300, T: 100, B: 115 }, link: { L: 0, R: 280, T: 139, B: 158 }, side: { L: 400, R: 900, T: 140, B: 200 } }, ['label']), { label: ['link'] });
});

test('a text that needs more rows takes the empty rows under it; a block in the way gets rows inserted first', () => {
  const free = growLayout([{ id: 't', s: { x: 0, y: 2 }, e: { x: 5, y: 3 } }, { id: 'side', s: { x: 8, y: 0 }, e: { x: 11, y: 9 } }], { t: { shift: 0, need: 5, ins: [] } }, { rows: 10 });
  assert.deepEqual([free.blocks[0].s.y, free.blocks[0].e.y], [2, 6]); assert.equal(free.added, 0);
  const way = growLayout([{ id: 't', s: { x: 0, y: 2 }, e: { x: 5, y: 3 } }, { id: 'btn', s: { x: 0, y: 5 }, e: { x: 3, y: 6 } }], { t: { shift: 0, need: 4, ins: [] } }, { rows: 8 });
  const by = Object.fromEntries(way.blocks.map((b) => [b.id, b]));
  assert.deepEqual([by.t.s.y, by.t.e.y], [2, 5]); assert.deepEqual([by.btn.s.y, by.btn.e.y], [7, 8]); assert.equal(way.added, 2);
});

test('cards side by side whose texts insert on the same row share ONE insertion (the cards stay equal)', () => {
  const cards = [0, 1, 2].flatMap((i) => [
    { id: `photo${i}`, s: { x: 1 + 6 * i, y: 0 }, e: { x: 6 + 6 * i, y: 9 }, kind: 'website.components.imageFluid' },
    { id: `text${i}`, s: { x: 1 + 6 * i, y: 6 }, e: { x: 6 + 6 * i, y: 7 } },
    { id: `go${i}`, s: { x: 1 + 6 * i, y: 8 }, e: { x: 6 + 6 * i, y: 9 } },
  ]);
  const p = (k) => ({ shift: 0, need: 2, ins: [{ L: 7, k, grow: false }] });
  const r = growLayout(cards, { text0: p(1), text1: p(2), text2: p(0) }, { rows: 10 });
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.equal(r.added, 2); // not 1 + 2 = 3
  assert.deepEqual([0, 1, 2].map((i) => by[`photo${i}`].e.y), [11, 11, 11]);
  assert.deepEqual([0, 1, 2].map((i) => by[`go${i}`].s.y), [10, 10, 10]);
});

test('LINK COLOUR: the colour goes INSIDE the link (the site link style colours the <a>; Wellness Healthy Aging card titles turned orange)', () => {
  const own = cleanInline('<a href="#brain" style="color:#FFFFFF;text-decoration:none;">Brain</a>');
  assert.equal(own.html, '<a href="#brain"><span class="sqsrte-text-color--custom" style="color: #FFFFFF;">Brain</span></a>');
  assert.ok(own.dropped.includes('link underline (site link style)'));
  const outer = cleanInline('<span class="sqsrte-text-color--custom" style="color: rgba(250,250,248,.84);"><a href="/new-home" style="color:rgba(250,250,248,.84);text-decoration:none;">Home</a></span>');
  assert.equal(outer.html, '<span class="sqsrte-text-color--custom" style="color: rgba(250,250,248,.84);"><a href="/new-home"><span class="sqsrte-text-color--custom" style="color: rgba(250,250,248,.84);">Home</span></a></span>');
  const pal = cleanInline('<span class="sqsrte-text-color--accent"><a href="/x">Go</a></span>');
  assert.equal(pal.html, '<span class="sqsrte-text-color--accent"><a href="/x"><span class="sqsrte-text-color--accent">Go</span></a></span>');
  assert.equal(cleanInline('<a href="/x">plain</a>').html, '<a href="/x">plain</a>'); // no colour: the site link style
  assert.deepEqual(inlineTextStyleFaults(`<h3 style="white-space:pre-wrap;">${own.html}</h3>`), []);
});

test('WORDS MUST FIT: a word that breaks at a narrower width takes the next smaller style, measured again (Wellness 1024px)', async () => {
  const { smallerStyle } = await import('../squarespace/recipes/native-text.mjs');
  assert.equal(smallerStyle('h3'), 'h4'); assert.equal(smallerStyle('h4'), 'p1'); assert.equal(smallerStyle('p2', 2), 'p3');
  assert.equal(smallerStyle('p3'), 'p3'); assert.equal(smallerStyle('mono'), 'mono'); assert.equal(smallerStyle('h2', 0), 'h2');
  const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'squarespace', 'recipes', 'native-text.mjs'), 'utf8');
  assert.match(src, /for \(let round = 1; round <= 4; round\+\+\)/);
  assert.match(src, /if \(!\(o\.broken \?\? \[\]\)\.includes\(k\)\) broke\.add/);
});

// CHANGED in W2 A (work order 3, owner D5, 3 Dec 2026): the old margin-top is whole rows; paddedFromMargin / padCss /
// risePad are REMOVED (they made a see-through background with padding = hidden padding). Before W2 this test
// checked that they built that padding; now it checks they are gone and the tool writes no containerStyles.
test('no hidden padding: the padding makers are gone and the job never writes a block padding', async () => {
  const NT = await import('../squarespace/recipes/native-text.mjs');
  for (const f of ['paddedFromMargin', 'padCss', 'risePad']) assert.equal(NT[f], undefined, f);
  const src = fs.readFileSync(new URL('../squarespace/recipes/native-text.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /containerStyles: cstyles|alphaModifier: 0/);
  assert.match(src, /bools\.has\('phone-copies'\)/, 'a phone copy only with --phone-copies (W2 C)');
});

test('PHONE: a style much BIGGER than the old phone size loses to a smaller one (Wellness Home hero spilled at 360px)', () => {
  // the hero title: 82px desktop, 44px phone; Heading 1 = 51.2px on phones, Heading 2 = 35.9px
  const s2 = { d: site.d, m: { ...site.m, h1: { fs: 51.2 }, h2: { fs: 35.9 } } };
  assert.equal(nearestStyle({ m: 44 }, s2, 'h1').key, 'h2');
  assert.equal(nearestStyle({ d: 82, m: 44 }, s2, 'h1').key, 'h1'); // both layouts: Heading 1 (a phone twin takes Heading 2)
  assert.equal(nearestStyle({ m: 27 }, s2, 'h3').key, 'h3'); // a smaller-or-equal phone size is not touched
  // two styles of its own family within 2px: the smaller (Wellness Locations "Get Directions" 16px: p3 14.9, not p2 17)
  assert.equal(nearestStyle({ d: 16 }, site, 'p2').key, 'p3');
});

// PHASE 3 (3 Dec 2026): the OLD inline way is GONE, not only switched off. Phase 1 kept it behind OLD_INLINE_TEXT=1
// (text-style.mjs designStyle, section-parts withTop / twinStyle) and text-gaps.mjs --old; these files are now in
// archive/phase3-2026-12-03/. This test fails on the phase 1 code (the switches and the inline writers were there).
test('no bypass switch is left: OLD_INLINE_TEXT, text-gaps --old and the inline writers are gone from the tool', () => {
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const files = []; const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(m?js|sh)$/.test(f.name)) files.push(p); } };
  for (const d of ['squarespace', 'scripts', 'server']) walk(path.join(ROOT, d));
  const hits = files.filter((f) => /OLD_INLINE_TEXT|oldInline\(/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(hits.map((f) => path.relative(ROOT, f)), []);
  for (const gone of ['text-style.mjs', 'text-gaps.mjs', 'native-offset.mjs']) assert.ok(!fs.existsSync(path.join(ROOT, 'squarespace', 'recipes', gone)), `${gone} must be in archive/`);
  // CHANGED 6 Dec 2026: archive/ deleted (owner's yes); the old files are in git history
});

// Phase 1: native-text.mjs opens ONE tab of the shared browser and always closes it (try/finally), so a failed run never
// leaves a tab open; close() closes only the tab and disconnects (the shared browser stays open).
test('native-text.mjs closes its browser tab in a finally (the shared browser stays open)', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../squarespace/recipes/native-text.mjs', import.meta.url), 'utf8');
  const main = src.slice(src.indexOf('async function main'));
  assert.match(main, /const \{ tab, close \} = await openSiteTab\(site\);\s*try \{/);
  assert.match(main, /\} finally \{ await close\(\); \}/);
  assert.ok(!/chromium\.(launch|connectOverCDP)|browser\.close\(/.test(src), 'no own browser: only openSiteTab');
  const up = fs.readFileSync(new URL('../squarespace/upload-image-data.mjs', import.meta.url), 'utf8');
  assert.match(up, /close: async \(\) => \{ await tab\.close\(\)\.catch\(\(\) => \{\}\); await browser\.close\(\)\.catch\(\(\) => \{\}\); \}/);
});

test('the job carries "compare" (quick.mjs refuses a --write job without it; first real save, Wellness 3 Dec 2026)', async () => {
  const { compareFor } = await import('../squarespace/recipes/native-text.mjs');
  const secs = [{ n: 1 }, { n: 3 }];
  const c = compareFor({ clientDir: '/x/data/clients/abc', page: 'new-regenerative-medicine', sections: secs, exists: () => true });
  assert.match(c.design.split(path.sep).join('/'), /\/x\/data\/clients\/abc\/design\/free-design-regenerative-medicine\.html$/);
  assert.deepEqual(c.sections, [[1, 1], [3, 3]]);
  assert.deepEqual(c.widths, [1440, 390]);
  assert.equal(compareFor({ designFile: '/d/own.html', sections: secs, exists: () => true }).design.split(path.sep).join('/').endsWith('/d/own.html'), true);
  // no design file: no compare (the save stays refused); never a made-up "none" reason
  assert.equal(compareFor({ clientDir: '/x', page: 'p', sections: secs, exists: () => false }), null);
  const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'squarespace', 'recipes', 'native-text.mjs'), 'utf8');
  assert.match(src, /job = \{ page, \.\.\.\(compare \? \{ compare \} : \{\}\)/);
  assert.doesNotMatch(src, /none:\s*['"`]/);
});

test('ONE normal save per page: the try shows rows, phone hide and the phone copy (no rows-first save R, no saves A + B)', () => {
  const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'squarespace', 'recipes', 'native-text.mjs'), 'utf8');
  assert.doesNotMatch(src, /QUICK_FORCE|--force/);
  assert.doesNotMatch(src, /job-R\.json|job-A\.json|job-B\.json|splitTwinJob|rowsFirstJob/);
  assert.match(src, /spawnSync\('sh', \['squarespace\/quick-queue\.sh', site, path\.join\(dir, `\$\{page\}-job\.json`\)\]/);
});

// 3 Dec 2026 afternoon 2 (owner: "remove all of the code"; the save check still refused 9 pages). Each test fails on the
// code before it.
test('a card needed end MOVES WITH ITS TEXT through later insertions above (Wellness About phone: card ended on its text)', () => {
  // the text runs one row past its card in the data (its card is known from the drawn area); 2 rows are inserted under
  // its words, and a text ABOVE inserts 1 row later (insertions go bottom-most first)
  const blocks = [
    { id: 'up', s: { x: 1, y: 2 }, e: { x: 8, y: 3 }, kind: 'website.components.html' },
    { id: 'card', s: { x: 1, y: 10 }, e: { x: 8, y: 14 }, kind: 'website.components.shape' },
    { id: 'text', s: { x: 1, y: 11 }, e: { x: 8, y: 15 }, kind: 'website.components.html' },
  ];
  const plans = { up: { shift: 0, need: 2, exact: true, ins: [{ L: 3, k: 1, grow: false }] }, text: { shift: 0, need: 5, exact: true, ins: [{ L: 15, k: 2, grow: false }] } };
  const r = growLayout(blocks, plans, { rows: 20, cards: { text: ['card'] } });
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.deepEqual([by.text.s.y, by.text.e.y], [12, 16]);
  assert.equal(by.card.e.y, by.text.e.y + 2, `the card ends 2 rows under its text (card ${by.card.e.y}, text ${by.text.e.y}); the old code ended it on the text's last row`);
});

test('ROW PARTNERS: a marker and its text on the same row take the same shift (Wellness FDA s4: a line ended under the next text)', () => {
  const blocks = [
    { id: 'dash', s: { x: 14, y: 11 }, e: { x: 14, y: 12 } },
    { id: 'text', s: { x: 14, y: 11 }, e: { x: 24, y: 12 } },
    { id: 'other', s: { x: 1, y: 11 }, e: { x: 12, y: 12 } }, // two columns away: not a partner
    { id: 'below', s: { x: 14, y: 13 }, e: { x: 24, y: 14 } }, // another row: not a partner
  ];
  const plans = { dash: { shift: 1, need: 2, exact: true, ins: [{ L: 13, k: 1 }] }, text: { shift: 0, need: 2, exact: true, ins: [{ L: 12, k: 1 }] }, other: { shift: 0, need: 2, exact: true, ins: [] }, below: { shift: 0, need: 1, exact: true, ins: [] } };
  assert.deepEqual(partnerShifts(blocks, plans), { text: 1 });
  // the text planned again with its partner's shift: its insertion is on the marker's row (one insertion, one place)
  const m = [{ px: 1440, pitch: 36.5, gap: 9, need: 2, needPx: 53, old: { top: 30.8, bot: 50.8 }, now: { top: 30.8, bot: 48.8 }, up: -3, down: -3 }];
  const free = planText({ va: 'top', s: 11, e: 12, m }); const forced = planText({ va: 'top', s: 11, e: 12, m, shift: 1 });
  assert.equal(free.shift, 0); assert.equal(forced.shift, 1);
  assert.equal(forced.ins[0].L, 13);
});

test('a text that was ALREADY taller than its rows keeps its rows while its words are not taller (Wellness Aesthetics phone tag pills)', () => {
  // a 1-row tag pill (row 22px): old words 24px tall (Squarespace stretched the row), new 26px -> kept 1 row; the old
  // code planned 2 rows, the pill grew over 40px and became a "box" to the save check (3px from its edge)
  const m = [{ px: 390, pitch: 33, gap: 11, need: 2, needPx: 26, oldNeedPx: 25, old: { top: 3, bot: 20 }, now: { top: 3, bot: 22 }, up: -19, down: -18 }];
  const p = planText({ va: 'top', s: 7, e: 7, m });
  assert.equal(p.need, 1); assert.deepEqual(p.ins, []);
  // taller than before by more than 2px: rows as its words need
  assert.equal(planText({ va: 'top', s: 7, e: 7, m: [{ ...m[0], needPx: 40, need: 2, now: { top: 3, bot: 36 } }] }).need, 2);
});

test('ROW GROUPS: a number circle that starts on its text’s row moves with the text (Wellness FDA s4: "03" stayed above the line)', () => {
  // item 02 (rows 13-14) grows 1 row at row 14; item 03 = number circle (code, rows 14-15) + its text (rows 14-15);
  // only the TEXT lies under item 02's words (the circle sits left of them)
  const blocks = [
    { id: 'item2', s: { x: 2, y: 13 }, e: { x: 12, y: 14 }, kind: 'website.components.html' },
    { id: 'circle3', s: { x: 1, y: 14 }, e: { x: 2, y: 15 }, kind: 'website.components.code' },
    { id: 'item3', s: { x: 2, y: 14 }, e: { x: 12, y: 15 }, kind: 'website.components.html' },
    { id: 'photo', s: { x: 14, y: 14 }, e: { x: 24, y: 15 }, kind: 'website.components.imageFluid' }, // no shared column
  ];
  const plans = { item2: { shift: 0, need: 2, exact: true, ins: [{ L: 14, k: 1, grow: false }] }, item3: { shift: 0, need: 2, exact: true, ins: [] } };
  assert.deepEqual(rowGroups(blocks, Object.keys(plans)).map((g) => g.sort()), [['circle3', 'item3']]);
  const r = growLayout(blocks, plans, { rows: 20, below: { item2: ['item3'] } });
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.equal(by.circle3.s.y, by.item3.s.y, `the circle starts on its text's row (circle ${by.circle3.s.y}, text ${by.item3.s.y}); the old code left it a row higher`);
  assert.equal(by.photo.s.y, 14);
});

test('a small block right beside a moved text, inside its rows, moves with it (Wellness About phone: the map pin stayed)', () => {
  // the card text grows 3 rows at row 58; "Licensed in ..." (rows 57-60) lies under its words and moves; the pin beside
  // it (row 58, the column next to it) did not, because its own words / box are not under the card text's words
  const blocks = [
    { id: 'cardText', s: { x: 2, y: 51 }, e: { x: 8, y: 58 }, kind: 'website.components.html' },
    { id: 'pin', s: { x: 1, y: 58 }, e: { x: 1, y: 58 }, kind: 'website.components.imageFluid' },
    { id: 'licensed', s: { x: 2, y: 57 }, e: { x: 8, y: 60 }, kind: 'website.components.html' },
  ];
  const r = growLayout(blocks, { cardText: { shift: 0, need: 8, exact: true, ins: [{ L: 58, k: 3, grow: false }] } }, { rows: 62, below: { cardText: ['licensed'] } });
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.equal(by.licensed.s.y, 60);
  assert.equal(by.pin.s.y - by.licensed.s.y, 1, 'the pin keeps its row beside the text (the old code left it 2 rows above)');
});

test('TAG PILLS keep one line: the pill gets the columns its words need, the next pills move right (Wellness Aesthetics 1024px)', () => {
  // "PRP" 1-2, "Exosomes" 3-4, "Wharton's jelly" 5-7 on row 8, a photo far right over many rows; at 1024 "Exosomes"
  // needs 68px in a 2-column (66px) box: it broke ("Exo|somes") and its pill grew over 40px
  const blocks = [
    { id: 'p1', s: { x: 1, y: 8 }, e: { x: 2, y: 8 }, kind: 'website.components.shape' }, { id: 't1', s: { x: 1, y: 8 }, e: { x: 2, y: 8 }, kind: 'website.components.html' },
    { id: 'p2', s: { x: 3, y: 8 }, e: { x: 4, y: 8 }, kind: 'website.components.shape' }, { id: 't2', s: { x: 3, y: 8 }, e: { x: 4, y: 8 }, kind: 'website.components.html' },
    { id: 'p3', s: { x: 5, y: 8 }, e: { x: 7, y: 8 }, kind: 'website.components.shape' }, { id: 't3', s: { x: 5, y: 8 }, e: { x: 7, y: 8 }, kind: 'website.components.html' },
    { id: 'photo', s: { x: 14, y: 2 }, e: { x: 24, y: 14 }, kind: 'website.components.imageFluid' },
    { id: 'title', s: { x: 1, y: 3 }, e: { x: 11, y: 6 }, kind: 'website.components.html' },
  ];
  const pills = pillsOf(blocks, ['t1', 't2', 't3', 'title']);
  assert.deepEqual(pills, { t1: 'p1', t2: 'p2', t3: 'p3' });
  const m2 = [{ oneLine: 60, boxW: 93, colPitch: 52, oldOneLine: 40, oldBoxW: 93 }, { oneLine: 68.4, boxW: 66, colPitch: 40.6, oldOneLine: 46, oldBoxW: 66 }];
  assert.equal(pillCols(m2), 1);
  assert.equal(pillCols([{ ...m2[1], oldOneLine: 90 }]), 0); // it wrapped before too: not a pill matter
  const r = widenPills(blocks, { t2: pillCols(m2) }, pills, { maxX: 24 });
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.deepEqual([by.t2.s.x, by.t2.e.x, by.p2.e.x], [3, 5, 5]);
  assert.deepEqual([by.t3.s.x, by.t3.e.x, by.p3.s.x], [6, 8, 6]); // the next pill moved right
  assert.deepEqual([by.photo.s.x, by.t1.e.x], [14, 2]); // far right / left: unchanged
  // no room: refused, nothing moved
  const full = widenPills(blocks, { t3: 18 }, pills, { maxX: 24 });
  assert.equal(full.widened.length, 0); assert.equal(full.refused.length, 1);
});

test('a TAG PILL keeps its rows (the old row step grew it 1-3 rows: over 40px it is a box to the save check)', async () => {
  const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'squarespace', 'recipes', 'native-text.mjs'), 'utf8');
  assert.match(src, /pills\[b\.id\] \? \{ shift: 0, need: b\.e\.y - b\.s\.y \+ 1, exact: true, ins: \[\] \}/);
});

test('a TAG PILL at the row end widens to the LEFT, the pill before it moves left (Wellness Aesthetics s5 "Sculptra")', () => {
  const blocks = [
    { id: 'pa', s: { x: 20, y: 5 }, e: { x: 22, y: 5 }, kind: 'website.components.shape' }, { id: 'ta', s: { x: 20, y: 5 }, e: { x: 22, y: 5 }, kind: 'website.components.html' },
    { id: 'pb', s: { x: 23, y: 5 }, e: { x: 24, y: 5 }, kind: 'website.components.shape' }, { id: 'tb', s: { x: 23, y: 5 }, e: { x: 24, y: 5 }, kind: 'website.components.html' },
  ];
  const pills = pillsOf(blocks, ['ta', 'tb']);
  const r = widenPills(blocks, { tb: 1 }, pills, { maxX: 24 });
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.deepEqual(r.widened, [{ id: 'tb', k: 1, side: 'left' }]);
  assert.deepEqual([by.tb.s.x, by.tb.e.x, by.pb.s.x], [22, 24, 22]);
  assert.deepEqual([by.ta.s.x, by.ta.e.x, by.pa.s.x, by.pa.e.x], [19, 21, 19, 21]);
});

test('a block that does not move does not push the blocks after it (Wellness Aesthetics s5: a title over a short line)', () => {
  const blocks = [
    { id: 'title', s: { x: 1, y: 3 }, e: { x: 12, y: 8 }, kind: 'website.components.html' },
    { id: 'line', s: { x: 1, y: 7 }, e: { x: 2, y: 8 }, kind: 'website.components.horizontalrule' },
    { id: 'pa', s: { x: 21, y: 7 }, e: { x: 22, y: 7 }, kind: 'website.components.shape' }, { id: 'ta', s: { x: 21, y: 7 }, e: { x: 22, y: 7 }, kind: 'website.components.html' },
    { id: 'pb', s: { x: 23, y: 7 }, e: { x: 24, y: 7 }, kind: 'website.components.shape' }, { id: 'tb', s: { x: 23, y: 7 }, e: { x: 24, y: 7 }, kind: 'website.components.html' },
  ];
  const r = widenPills(blocks, { tb: 1 }, pillsOf(blocks, ['ta', 'tb', 'title']), { maxX: 24 });
  assert.deepEqual(r.widened.map((w) => w.side), ['left']);
  const by = Object.fromEntries(r.blocks.map((b) => [b.id, b]));
  assert.deepEqual([by.title.s.x, by.line.s.x, by.ta.s.x], [1, 1, 20]);
});

test('a text that runs past its card in the data gets no stretch credit: rows are inserted (Wellness Biologic research cards)', () => {
  // 1024px: the words grow 76px, Squarespace stretches 38px, room under them 20px; the stretched row lies outside the card
  const m = [{ px: 1440, pitch: 36.5, gap: 9, need: 5, needPx: 152, old: { top: 24, bot: 130 }, now: { top: 24.7, bot: 148 }, up: -2, down: 22 },
    { px: 1024, pitch: 28.6, gap: 9, need: 7, needPx: 172, old: { top: 21.4, bot: 91.8 }, now: { top: 17.8, bot: 167.8 }, up: -5, down: 20 }];
  const k = (p) => p.ins.reduce((a, x) => a + x.k, 0);
  const base = planText({ va: 'top', s: 12, e: 16, m }); const p = planText({ va: 'top', s: 12, e: 16, m, noStretch: true });
  assert.equal(k(p), k(base) + 1, `${JSON.stringify(base.ins)} -> ${JSON.stringify(p.ins)}`);
});

test('a card text lying exactly on its card is no TAG PILL: only words that were ONE line before (Wellness Biologic s3)', async () => {
  const { oneLineBefore } = await import('../squarespace/recipes/native-text.mjs');
  assert.equal(oneLineBefore([{ oldOneLine: 96, oldBoxW: 120 }]), true);
  assert.equal(oneLineBefore([{ oldOneLine: 1450, oldBoxW: 490 }]), false); // a paragraph of several lines
  assert.equal(oneLineBefore([{}]), false);
});
