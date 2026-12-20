// WORK ORDER 3, W2 A-E (owner D1, D5, D6, answers 6 and 16; 3 Dec 2026): for every new rule ONE refused case and ONE
// allowed case, run through the real functions the save step (pageSaveRefusal / assertPageSave) and the gate
// (hiddenStyling, design-match, the report lines) use. Before W2: hidden padding, combined text and phone copies were
// saved without a word, every Offset was refused (even a small one with a reason), there was no OFFSET NOT NEEDED and
// no numbers in the report: each test here fails on the old tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageSaveRefusal, hiddenStyling, pageStats, statsLines, OFFSET_MAX_PX } from '../squarespace/code-rules.mjs';
import { offsetNotNeededItems, OFFSET_NOT_NEEDED_PX } from '../squarespace/design-match.mjs';
import { NOT_WAIVABLE } from '../squarespace/finish-page.mjs';
import * as P from '../squarespace/recipes/section-parts.mjs';
import { phoneHeadingChanges } from '../squarespace/recipes/phone-heading.mjs';
import { CHECK_VERSION, VERSIONS, W2_RULES } from '../squarespace/check-version.mjs';

const L = (x1, x2, y1, y2, extra = {}) => ({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, verticalAlignment: 'top', ...extra });
const blk = (id, def, value, { d = L(1, 8, 0, 2), m = L(1, 8, 0, 2) } = {}) => ({ content: { value: { id, definitionName: `website.components.${def}`, value } }, layout: { desktop: d, mobile: m } });
const text = (id, html, value = {}, lay) => blk(id, 'html', { engine: 'wysiwyg', html, ...value }, lay);
const page = (...extra) => ({ regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridContents: [text('t0', '<p style="white-space:pre-wrap;">Hello</p>'), ...extra] } }] }] });
const save = (extra, reasons = {}) => pageSaveRefusal(page(), page(...extra), { reasons });
const pad = (v) => ({ top: { unit: '%', value: v }, right: { unit: '%', value: 0 }, bottom: { unit: '%', value: 0 }, left: { unit: '%', value: v } });
const see = { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'white', alphaModifier: 0 } };
const solid = { type: 'SITE_PALETTE_COLOR', sitePaletteColor: { colorName: 'white', alphaModifier: 1 } };
const off = (x, y) => ({ offset: { x: { unit: 'px', value: x }, y: { unit: 'px', value: y } } });

test('A. HIDDEN PADDING: a see-through background with padding is refused; a REAL visible card with padding is allowed', () => {
  assert.match(save([text('t1', '<p>x</p>', { containerStyles: { backgroundEnabled: true, backgroundColor: see, padding: pad(3) } })]) ?? '', /CODE RULE hidden padding \[block t1\]: desktop/);
  assert.match(save([text('t2', '<p>x</p>', { containerStyles: { backgroundEnabled: true, backgroundColor: solid, padding: pad(3) }, breakpointOverrides: { system_mobile: { containerStyles: { backgroundColor: see } } } })]) ?? '', /hidden padding \[block t2\]: phone/, 'see-through on the phone only');
  assert.equal(save([text('t3', '<p>x</p>', { containerStyles: { backgroundEnabled: true, backgroundColor: solid, padding: pad(3) } })]), null);
  assert.equal(save([text('t4', '<p>x</p>', { containerStyles: { backgroundEnabled: true, backgroundColor: see, padding: pad(0) } })]), null, 'no padding: nothing pushed');
});

test(`B. OFFSET: at most ${OFFSET_MAX_PX}px, both devices, with a reason is allowed; without the reason, larger, desktop only, scale or skew is refused`, () => {
  const b = (id, d, m) => blk(id, 'shape', { transforms: d, ...(m ? { breakpointOverrides: { system_mobile: { transforms: m } } } : {}) });
  assert.equal(save([b('o1', off(0, 12), off(0, 0))], { offsets: { o1: 'the tag sits across the photo edge' } }), null);
  assert.match(save([b('o1', off(0, 12), off(0, 0))]) ?? '', /CODE RULE offset without a reason \[block o1\]/);
  assert.match(save([b('o2', off(0, 24), off(0, 0))], { offsets: { o2: 'x' } }) ?? '', /block transform \[block o2\]: desktop offset 0\/24px is more than 20px/);
  assert.match(save([b('o3', off(8, 0))], { offsets: { o3: 'x' } }) ?? '', /desktop offset without the phone's own value/);
  assert.match(save([b('o4', { scale: { x: { value: 100 }, y: { value: 110 } } })]) ?? '', /desktop scale y 110%/);
  assert.match(save([b('o5', { skew: { x: { value: 4 }, y: { value: 0 } } })]) ?? '', /desktop skew x 4°/);
  assert.equal(save([blk('l1', 'horizontalrule', { transforms: { rotation: { z: { unit: 'deg', value: 90 } } } })]), null, 'a line turned a quarter turn');
});

test('B. OFFSET NOT NEEDED (measured): a text whose place without its Offset is within 8px of the design is an item; one that needs it is not', () => {
  const d = { texts: [{ k: 'our story', text: 'Our story', t: 100, b: 130, l: 200, r: 400 }] };
  const b = (t, offv) => ({ texts: [{ k: 'our story', text: 'Our story', t, b: t + 30, l: 200, r: 400, blk: 'b7', off: offv }] });
  assert.equal(OFFSET_NOT_NEEDED_PX, 8);
  assert.match(offsetNotNeededItems(d, b(112, [0, 9]), 's1', 1440)[0] ?? '', /^OFFSET NOT NEEDED 1440px s1: "Our story" \[block b7\] has an Offset 0\/9px; without it the text is 3px/);
  assert.deepEqual(offsetNotNeededItems(d, b(100, [0, -14]), 's1', 1440), [], 'without the Offset it would be 14px off: needed');
  assert.deepEqual(offsetNotNeededItems(d, b(103, undefined), 's1', 1440), [], 'no Offset');
  assert.ok(NOT_WAIVABLE.test('OFFSET NOT NEEDED 1440px s1: x'), 'not waivable');
});

test('C. PHONE COPY: the same words and style is refused; a copy that differs needs its reason; a decoration hidden on one screen is no copy', () => {
  const dOnly = (id, html) => text(id, html, {}, { d: L(1, 8, 0, 2), m: L(1, 8, 0, 2, { visible: false }) });
  const pOnly = (id, html) => text(id, html, {}, { d: L(1, 8, 0, 2, { visible: false }), m: L(1, 8, 3, 5) });
  assert.match(save([dOnly('a1', '<h2>Book your visit today</h2>'), pOnly('a2', '<h2>Book your visit today</h2>')]) ?? '', /CODE RULE phone copy not needed \[block a2, twin a1\]/);
  assert.match(save([dOnly('a1', '<h2>Book your visit today</h2>'), pOnly('a2', '<h3>Book your visit today</h3>')]) ?? '', /phone copy without a reason \[block a2, twin a1\]: the phone copy differs \(style\)/);
  assert.equal(save([dOnly('a1', '<h2>Book your visit today</h2>'), pOnly('a2', '<h3>Book your visit today</h3>')], { phoneCopies: { a1: 'Heading 2 is too big on the phone' } }), null);
  assert.equal(save([dOnly('a3', '<p>Seen on desktop</p>'), pOnly('a4', '<p>Phone test</p>')]), null, 'two decorations, no shared words');
  // the library: textTwins is no default any more
  const G = { d: { g0: 0, pitch: 38.5, gap: 11 }, m: { g0: 0, pitch: 35, gap: 11 } };
  const args = { grid: G, dc: [2, 10], mc: [2, 10], d: { t: 0, b: 60 }, m: { t: 0, b: 60 } };
  assert.throws(() => P.textTwins({ ...args, html: (w) => (w === 'd' ? '<h1>Hi</h1>' : '<h2>Hi</h2>') }), /very last choice.*give its why/);
  assert.throws(() => P.textTwins({ ...args, why: 'x', html: () => '<h2>Hi</h2>' }), /same words and style/);
  assert.equal(P.textTwins({ ...args, why: 'the phone needs Heading 2', html: (w) => (w === 'd' ? '<h1>Hi</h1>' : '<h2>Hi</h2>') }).length, 2);
  // phone-heading's job carries the reason of every copy it makes
  const r = phoneHeadingChanges(page(text('h9', '<h1>Big title</h1>')));
  assert.match(r.reasons.phoneCopies.h9, /the text style must differ/);
});

test('D. SEVERAL NATIVE STYLES in one text block are allowed (owner 8 Dec 2026, newer rule wins over work order 3); real inline styling inside is still refused', () => {
  assert.equal(save([text('c1', '<h3>Card title</h3><p>Short card text.</p>')]), null);
  assert.equal(save([text('c2', '<pre><code>01</code></pre><h3 style="white-space:pre-wrap;">Heading</h3><p class="sqsrte-small">Small text.</p>')]), null);
  const bad = save([text('c5', '<h3>Title</h3><p style="font-size:13px">Small</p>')]) ?? '';
  assert.match(bad, /HIDDEN STYLING: NOT SAVED .*\[blocks: c5\].*inline text style \[block c5\]: font-size/);
  assert.doesNotMatch(bad, /combined text/);
  assert.equal(save([text('c3', '<p>One.</p><p>Two.</p><ul><li><p>Three.</p></li></ul>')]), null);
  assert.equal(save([text('c4', '<h2>Title with <em>an accent</em></h2>')]), null);
});

test('E. REPEAT DRIFT: a unit copy that differs from copy 1 is an item; copies with the same values are not', () => {
  const card = (k, h = 6, va = 'top') => [blk(`k${k}`, 'shape', {}, { d: L(1 + k * 8, 7 + k * 8, 0, h), m: L(1, 8, k * 10, k * 10 + h) }), text(`t${k}`, '<h3>Title</h3>', {}, { d: L(2 + k * 8, 6 + k * 8, 1, 2, { verticalAlignment: va }), m: L(2, 7, k * 10 + 1, k * 10 + 2, { verticalAlignment: va }) })];
  const units = [{ name: 'card', copies: [['k0', 't0x'], ['k1', 't1x'], ['k2', 't2x']].map(([a]) => [a, a.replace('k', 't')]) }];
  const same = { regions: [{ sections: [{ id: 's', fluidEngineContext: { gridContents: [...card(0), ...card(1), ...card(2)] } }] }] };
  assert.deepEqual(hiddenStyling({ doc: same, css: '', units }), []);
  const drift = { regions: [{ sections: [{ id: 's', fluidEngineContext: { gridContents: [...card(0), ...card(1, 7), ...card(2, 6, 'bottom')] } }] }] };
  const items = hiddenStyling({ doc: drift, css: '', units });
  assert.equal(items.length, 2, items.join(' | '));
  assert.match(items[0], /CODE RULE repeat drift \[unit card, copy 2, block k1\]: differs from copy 1 in desktop size, mobile size/);
  assert.match(items[1], /\[unit card, copy 3, block t2\]: differs from copy 1 in desktop align, mobile align/);
});

test('the REPORT numbers: offsets N of M (WARNING above 20 of 100), phone copies N of M text blocks (above 7 of 100), every Scale text', () => {
  const shapes = Array.from({ length: 8 }, (_, i) => blk(`s${i}`, 'shape', i < 2 ? { transforms: off(0, 6), breakpointOverrides: { system_mobile: { transforms: off(0, 0) } } } : {}));
  const doc = page(...shapes, text('sc', '<div class="sqsrte-scaled-text-container"><span class="sqsrte-scaled-text"><h1>Huge</h1></span></div>'),
    text('d1', '<h2>Book your visit today</h2>', {}, { d: L(1, 8, 0, 2), m: L(1, 8, 0, 2, { visible: false }) }), text('p1', '<h3>Book your visit today</h3>', {}, { d: L(1, 8, 0, 2, { visible: false }), m: L(1, 8, 3, 5) }));
  const st = pageStats(doc);
  assert.deepEqual([st.blocks, st.textBlocks, st.offsetBlocks, st.phoneCopies.length, st.scaleText.length], [12, 4, 2, 1, 1]);
  const lines = statsLines(st, { offsets: { s0: 'tag on the photo edge' }, phoneCopies: { d1: 'the phone needs Heading 3' } });
  assert.match(lines[0], /^- offsets: 2 of 12 blocks \(17%\)$/, 'under 20 of 100: no warning');
  assert.ok(lines.includes('  - offset s0 desktop 0/6px: tag on the photo edge'));
  assert.ok(lines.includes('  - offset s1 desktop 0/6px: NO REASON'));
  assert.match(lines.find((l) => l.startsWith('- phone copies')), /1 of 4 text blocks \(25%\) WARNING: more than 7 of 100/);
  assert.ok(lines.includes('  - phone copy p1 (desktop twin d1): the phone needs Heading 3'));
  assert.match(lines.find((l) => l.startsWith('- Scale text')), /1 text block/);
  assert.match(statsLines(pageStats(page(...Array.from({ length: 4 }, (_, i) => blk(`o${i}`, 'shape', { transforms: off(3, 0), breakpointOverrides: { system_mobile: { transforms: off(0, 0) } } })))))[0], /offsets: 4 of 5 blocks \(80%\) WARNING: more than 20 of 100/);
});

// CHANGED in W3 (work order 3, 3 Dec 2026): the tool moved on to v3 (W3 C / D); the W2 rules stay in version 2 and
// every later version (before W3 this test said the tool IS on v2).
test('G. these rules came with check version 2 (a new version with its own fingerprint) and stay in later versions', () => {
  assert.ok(CHECK_VERSION >= 2);
  assert.ok(VERSIONS[1] && VERSIONS[2] && VERSIONS[1] !== VERSIONS[2]);
  assert.ok(W2_RULES.includes('hidden padding') && W2_RULES.includes('combined text') && W2_RULES.includes('repeat drift'));
});
