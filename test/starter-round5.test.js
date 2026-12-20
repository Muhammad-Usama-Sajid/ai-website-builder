// STARTER FIXES from a services page's 5th look round (owner 9 Dec 2026, item 1b): C a centred button pair stays
// together, D no empty rows under a text the site draws shorter, E a strip line never runs through a title and keeps
// its own colour, H a phone card button fills its card centred, the seal badge block keeps the badge's width, and a
// see-through section colour is read as seen. Neutral made-up data only (never a client folder).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import {
  phoneAlignHarmless, fillRoomNearer, holdPart, bigNumber, numberStyleOf, textStyleOf, textColourTo, buttonsHold, cardInnerSpace, centreSpan, verticalLine, linesOffText, shorterTexts, basicFaults,
  BASIC_KINDS_MORE, measureElements,
} from '../scripts/design-grid-match.mjs';
import { blockingFault } from '../scripts/grid-design.mjs';

// a made-up grid: column lines every 45px (phone-like) / 50px, no gap
const G45 = { lines: Array.from({ length: 10 }, (_, i) => i * 45), colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top: 0 };
const G50 = { lines: Array.from({ length: 13 }, (_, i) => i * 50), colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top: 0 };

test('C: a centred pair takes right + left alignment when the phone buttons are Fill, hidden or about their own width', () => {
  assert.equal(phoneAlignHarmless({ mfill: true, m: [2, 10] }, { wm: 300 }, G45), true);
  assert.equal(phoneAlignHarmless({ mvis: false, m: [2, 10] }, null, G45), true);
  assert.equal(phoneAlignHarmless({ m: [2, 4] }, { wm: 80 }, G45), true); // a 90px block for an 80px button
  assert.equal(phoneAlignHarmless({ m: [2, 10] }, { wm: 80 }, G45), false); // a wide block: right-aligned would show
});

test('H: a Fill button in a card takes the full card + Scale when that room is nearer the design than the snapped columns', () => {
  // the card is columns 2-10 (360px); the button snapped 1 column in on each side (45px room); the design has 24px
  assert.equal(fillRoomNearer({ type: 'button', mfill: true }, 'm', [3, 9], [2, 10], 24, 90, G45), true);
  assert.equal(fillRoomNearer({ type: 'button' }, 'm', [3, 9], [2, 10], 24, 90, G45), false); // a Fit button: not this rule
  assert.equal(fillRoomNearer({ type: 'button', mfill: true }, 'm', [3, 9], [2, 10], 44, 90, G45), false); // the design has a column of room
  const els = [{ kind: 'shape', k: 1, x: 45, y: 0, w: 360, h: 400 }, { kind: 'button', k: 2, text: 'ask about support', x: 69, y: 330, w: 312, h: 50 }];
  const blocks = [{ type: 'shape', dk: 1, m: [2, 10, 1, 12] }, { type: 'button', dk: 2, mfill: true, m: [3, 9, 10, 12] }];
  const out = cardInnerSpace(blocks, els, 'm', 450, { geo: G45 });
  assert.deepEqual(blocks[1].m, [2, 10, 10, 12]); assert.deepEqual(blocks[1].mdesign?.scale, [90, 90]); assert.equal(out.length, 1);
  // without the grid (old callers): as before, a button with room on both sides stays
  const b2 = [{ type: 'shape', dk: 1, m: [2, 10, 1, 12] }, { type: 'button', dk: 2, mfill: true, m: [3, 9, 10, 12] }];
  cardInnerSpace(b2, els, 'm', 450); assert.deepEqual(b2[1].m, [3, 9, 10, 12]);
});

test('H gate: a button centred in its card in the design but off its middle here = BASIC BUTTON OFF CENTRE (blocks)', () => {
  const card = { kind: 'shape', k: 1, x: 22, y: 0, w: 346, h: 500 }; const btn = { kind: 'button', k: 2, text: 'ask about support', x: 47, y: 420, w: 296, h: 50 };
  const ds = { w: 390, els: [card, btn] };
  const gs = { w: 390, els: [{ kind: 'shape', x: 22, y: 0, w: 346, h: 500 }, { kind: 'button', text: 'ask about support', x: 70, y: 420, w: 298, h: 50 }] };
  const out = basicFaults(ds, gs, [[card, gs.els[0]], [btn, gs.els[1]]], '390px s3');
  const line = out.find((l) => l.includes('BASIC BUTTON OFF CENTRE')); assert.ok(line, out.join(' | '));
  assert.equal(blockingFault(`DESIGN ${line}`), 'BASIC BUTTON OFF CENTRE'); assert.ok(BASIC_KINDS_MORE.includes('BUTTON OFF CENTRE'));
  const same = basicFaults(ds, { w: 390, els: ds.els.map((e) => ({ ...e })) }, ds.els.map((a) => [a, { ...a }]), '390px s3');
  assert.equal(same.filter((l) => l.includes('OFF CENTRE')).length, 0);
});

test('seal: a code part keeps its own width when it is centred on an axis (no empty card around the badge)', () => {
  const p = [5, 9, 3, 8]; // 4 columns of 50px for a 170px badge
  const free = centreSpan(p, 325, G50); const fixed = centreSpan(p, 325, G50, { fixed: true });
  assert.equal(fixed[1] - fixed[0], 4, JSON.stringify(fixed));
  assert.ok(Math.abs((G50.lines[fixed[0] - 1] + G50.lines[fixed[1] - 1]) / 2 - 325) <= 25, JSON.stringify(fixed));
  assert.ok(free[1] - free[0] >= 4);
});

test('seal: the block of a code part takes enough columns to hold the part, on the side nearer its middle', () => {
  // 45px columns, no gap: a 126px badge snapped to 3 columns (135px) holds; at 2 columns (90px) it widens to 3
  assert.deepEqual(holdPart([2, 5, 1, 4], { x: 50, w: 126 }, G45), [2, 5, 1, 4]);
  const q = holdPart([2, 4, 1, 4], { x: 40, w: 126 }, G45); assert.equal(q[1] - q[0], 3, JSON.stringify(q));
  assert.deepEqual(holdPart([2, 4, 1, 4], { x: 40, w: 126 }, { ...G45, lines: [] }), [2, 4, 1, 4], 'no grid: as it was');
});

test('E: a strip line in a site colour keeps that colour (not a tint of another one)', () => {
  const v = verticalLine({ x: 429, y: 0, w: 1, h: 175, color: [230, 218, 210, 1] }, G50, { bg: [255, 253, 249, 1], palette: { gold: '#EBC15A', sand: '#E6DAD2', ink: '#2B2622' } });
  assert.equal(v.fill, 'sand'); assert.equal(v.design.opacity, undefined);
});

test('E: a horizontal line never shares rows with the title under it (the title and what follows move down a row)', () => {
  const els = [{ kind: 'text', k: 1, text: 'prenatal support', x: 0, y: 0, w: 340, h: 100 }, { kind: 'line', k: 2, x: 0, y: 120, w: 340, h: 1 },
    { kind: 'text', k: 3, text: '02 labor', x: 0, y: 140, w: 340, h: 100 }];
  const blocks = [{ type: 'text', dk: 1, m: [2, 10, 1, 5] }, { type: 'line', dk: 2, m: [2, 10, 5, 6] }, { type: 'text', dk: 3, m: [2, 10, 5, 8] }];
  const out = linesOffText(blocks, els, 'm');
  assert.deepEqual(blocks[1].m, [2, 10, 5, 6]); assert.deepEqual(blocks[2].m, [2, 10, 6, 9]); assert.equal(out.length, 1);
  // a line the design draws through its text is left as it is; a line already apart: nothing
  const b2 = [{ type: 'text', dk: 1, m: [2, 10, 1, 4] }, { type: 'line', dk: 2, m: [2, 10, 4, 5] }, { type: 'text', dk: 3, m: [2, 10, 5, 8] }];
  assert.deepEqual(linesOffText(b2, els, 'm'), []);
});

test('D: a text the site draws a row shorter gives its rows back; what follows in its columns moves up', () => {
  const head = { kind: 'text', k: 1, text: 'what support can include', x: 0, y: 0, w: 300, h: 72 };
  const list = { kind: 'text', k: 2, text: 'birth planning', x: 0, y: 92, w: 300, h: 100 };
  const side = { kind: 'text', k: 3, text: 'beside', x: 400, y: 92, w: 200, h: 40 };
  const pairs = [[head, { ...head, h: 30 }], [list, { ...list }], [side, { ...side }]];
  const sec = { blocks: [{ type: 'text', dk: 1, m: [2, 10, 1, 4] }, { type: 'text', dk: 2, m: [2, 10, 4, 7] }] };
  const lost = shorterTexts(pairs, G45, sec, 'm');
  assert.equal(lost.any, true); assert.equal(lost.above(list), 35); assert.equal(lost.above(side), 0);
  assert.deepEqual(sec.blocks[0].m, [2, 10, 1, 3]); // ceil((30 + 11) / 35) = 2 rows
  assert.equal(lost.end, 35);
  // the same height as designed: nothing
  const none = shorterTexts([[head, { ...head }], [list, { ...list }]], G45, { blocks: [] }, 'm'); assert.equal(none.any, false); assert.equal(none.above(list), 0);
});

test('a see-through section colour is read as seen (mixed over what is under it), so contrast is judged right', async () => {
  const html = `<body style="margin:0;background:#FAF5EE"><section style="position:relative;height:300px;background:rgba(65,89,74,0.115)">
<p style="position:absolute;left:100px;top:50px;margin:0;font:20px Arial;color:#2B2622">Quality support</p></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); const m = await p.evaluate(measureElements); const bg = m.sections[0].bg;
    // 11.5% deep sage over cream = about #E9E5DD, never the full #41594A
    assert.ok(bg[0] > 200 && bg[1] > 200 && bg[2] > 190, JSON.stringify(bg)); assert.equal(bg[3], 1);
  } finally { await b.close(); }
});

test('01/02/03: a big number is its own block in the heading style of its own font (owner method 2)', () => {
  const styles = { h1: { family: 'Serif A', size: 66, weight: 500, italic: false }, h2: { family: 'Serif A', size: 56, weight: 500, italic: false },
    h3: { family: 'Serif A', size: 29, weight: 500, italic: false }, h4: { family: 'Serif A', size: 44, weight: 400, italic: true }, p1: { family: 'Sans B', size: 19 } };
  const num = { kind: 'text', text: '01', font: { family: 'Serif A', size: 54, weight: 400, italic: true } };
  assert.equal(bigNumber(num), true); assert.equal(bigNumber({ ...num, font: { ...num.font, size: 26 } }), false, 'a small strip number stays in its stack');
  assert.equal(bigNumber({ ...num, text: 'Before birth' }), false);
  assert.equal(numberStyleOf(num.font, styles), 'h4'); assert.equal(textStyleOf(num, styles), 'h4');
  assert.equal(numberStyleOf({ ...num.font, italic: false, weight: 500 }, styles), 'h2', 'upright: the nearest upright heading');
  assert.equal(numberStyleOf({ ...num.font, family: 'Other', italic: false }, styles), null, 'an upright number in a font the site lacks: no rule');
  // the owner's Stacy case: every serif style upright, Heading 4 the script style -> the italic number takes Heading 4
  const upright = { ...styles, h4: { family: 'Great Vibes', size: 44, weight: 400, italic: false } };
  assert.equal(numberStyleOf(num.font, upright), 'h4');
});

test('a text on a dark card takes a colour that reads on the card (not on the section), even against a decided colour', () => {
  const site = { __slots: { white: '#FFFDF9', lightAccent: '#FAF5EE', accent: '#9C3D5E', darkAccent: '#41594A', black: '#2B2622' },
    colours: { palette: { paper: '#FFFDF9', cream: '#FAF5EE', berry: '#9C3D5E', sage: '#41594A', ink: '#2B2622', blush: '#F2DADF', deep: '#6E2A43' }, themes: { white: { background: 'paper', body: 'ink' } } } };
  const pale = [242, 218, 223];
  const onCard = textColourTo(pale, { theme: 'white', site, rules: new Map([['blush', 'accent']]), bg: [110, 42, 67] });
  assert.ok(onCard && onCard.hex !== '#9C3D5E', JSON.stringify(onCard)); assert.match(onCard.why, /reads/);
  const onSection = textColourTo(pale, { theme: 'white', site, rules: new Map([['blush', 'accent']]) });
  assert.equal(onSection.hex, '#9C3D5E', 'on the light section the decided colour stays');
});

test('a button block is never narrower than its button; the button beside it moves over', () => {
  const a = { type: 'button', d: [2, 7, 14, 16] }; const b = { type: 'button', d: [7, 12, 14, 16] };
  const measured = new Map([[a, { w: 262, text: 'ask if you are covered' }], [b, { w: 200, text: 'call' }]]);
  const out = buttonsHold([a, b], 'd', measured, G50);
  assert.deepEqual(a.d, [2, 8, 14, 16], 'left-aligned: it grows to the right'); assert.deepEqual(b.d, [8, 13, 14, 16]);
  assert.equal(a.fill, true, 'the first of a left-aligned pair is Fill (300px block, 262px button): the pair sits together'); assert.equal(b.fill, undefined); assert.equal(out.length, 2);
});

test('a text the site draws taller than its rows takes the rows it needs; what follows in its columns moves down', () => {
  const hero = { kind: 'text', k: 1, text: 'doula care covered', x: 0, y: 0, w: 600, h: 300 };
  const btn = { kind: 'button', k: 2, text: 'ask', x: 0, y: 320, w: 240, h: 60 };
  const pairs = [[hero, { ...hero, h: 380 }], [btn, { ...btn, y: 400 }]];
  const sec = { blocks: [{ type: 'text', dk: 1, d: [2, 15, 1, 10] }, { type: 'button', dk: 2, d: [2, 7, 10, 12] }] };
  const lost = shorterTexts(pairs, G45, sec, 'd');
  // 9 rows = 304px of room; 380px drawn -> 3 more rows; the drawn text is 80px over its design height -> 2 rows down (to the nearest row)
  assert.deepEqual(sec.blocks[0].d, [2, 15, 1, 13]); assert.equal(lost.above(btn), -70);
  // the same pass again (the rows already hold it): the same push, the rows stay
  const again = shorterTexts(pairs, G45, sec, 'd'); assert.deepEqual(sec.blocks[0].d, [2, 15, 1, 13]); assert.equal(again.above(btn), -70);
});

test('a grown text pushes the block that starts inside its new rows down by cells (no two texts on the same cells)', () => {
  const s = { kind: 'text', k: 1, text: 'lets talk', x: 100, y: 90, w: 200, h: 57 }; const h = { kind: 'text', k: 2, text: 'ask about', x: 0, y: 145, w: 390, h: 82 };
  const sec = { blocks: [{ type: 'text', dk: 1, m: [3, 9, 4, 6] }, { type: 'text', dk: 2, m: [1, 11, 6, 9] }, { type: 'button', dk: 3, m: [2, 11, 9, 11] }] };
  shorterTexts([[s, { ...s, h: 84 }], [h, { ...h, y: 180 }]], G45, sec, 'm');
  assert.deepEqual(sec.blocks[0].m, [3, 9, 4, 7]); assert.deepEqual(sec.blocks[1].m, [1, 11, 7, 10]); assert.deepEqual(sec.blocks[2].m, [2, 11, 10, 12]);
});

test('DECIDED COLOURS: a colour her decisions (or the "site\'s 5" rule) produce is a note, not a fault; a wrong site colour stays', async () => {
  const { decidedColours, splitDecided } = await import('../scripts/design-grid-match.mjs');
  const site = { __slots: { white: '#FFFDF9', lightAccent: '#FAF5EE', accent: '#9C3D5E', darkAccent: '#41594A', black: '#2B2622' },
    colours: { palette: { paper: '#FFFDF9', cream: '#FAF5EE', berry: '#9C3D5E', sage: '#41594A', ink: '#2B2622', muted: '#6A605B', rose: '#EBCBD5' },
      themes: { white: { background: 'paper', heading: 'ink', body: 'ink', label: 'berry' } } } };
  const ok = decidedColours(site, ["muted -> the theme's paragraph colour"]);
  assert.equal(ok('#6A605B', '#2B2622'), true, 'muted -> theme: ink');
  assert.equal(ok('#EBCBD5', '#FAF5EE'), true, 'a light colour outside the 5 -> a light site colour');
  assert.equal(ok('#EBCBD5', '#9C3D5E'), false, 'a light colour drawn mid berry: a fault');
  assert.equal(ok('#2B2622', '#9C3D5E'), false, 'one of the 5 itself must match');
  const r = splitDecided(['1440px s1 COLOUR text "a note": design #6A605B, grid #2B2622', '1440px s1 COLOUR text "a title": design #2B2622, grid #9C3D5E', '1440px s2 COLOUR shape 10x10 at 0,0 fill: design #EBCBD5, grid #FAF5EE'], ok);
  assert.equal(r.decided.length, 1); assert.equal(r.faults.length, 2); assert.match(r.decided[0], /^DECIDED COLOUR /);
});

test('an accordion takes the title style of the design question font (Heading 1-4), checked, drawn in that tag and built as accordionTitleFont', async () => {
  const { accordionTitleTag } = await import('../scripts/design-from-layout.mjs');
  const row = '<li class="accordion-item"><h4 class="\n accordion-item__title-wrapper" data-x=""><button>Q</button></h4><div>A</div></li>';
  const h3 = accordionTitleTag(row, 'h3'); assert.match(h3, /<h3 class="\n accordion-item__title-wrapper"/); assert.match(h3, /<\/button><\/h3>/); assert.doesNotMatch(h3, /h4/);
  const { checkExpanded } = await import('../scripts/layout-check.mjs'); const { expandPage } = await import('../squarespace/layout-list.mjs');
  const { partOf } = await import('../squarespace/build-from-layout.mjs');
  const items = [{ title: 'Q', body: 'A' }]; const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const list = (titleStyle) => expandPage({ page: 'p', sections: [{ rows: { d: 10, m: 12 }, blocks: [{ key: 'faq', type: 'accordion', d: [2, 20, 1, 8], m: [2, 10, 1, 10], items, titleStyle }] }] }, s2);
  const bad = (x) => checkExpanded(list(x), s2).faults.filter((l) => /titleStyle|field/.test(l));
  assert.deepEqual(bad('h3'), []); assert.ok(bad('p1').some((l) => /titleStyle is h1, h2, h3 or h4/.test(l)));
  const ctx = { accordion: { content: { value: { id: 't', value: {} } } }, nativeColor: () => null };
  const blk = { type: 'accordion', at: 's1 faq', d: [2, 20, 1, 8], m: [2, 10, 1, 10], items };
  assert.equal(partOf({ ...blk, titleStyle: 'h3' }, ctx).value.accordionTitleFont, 'heading-3');
  assert.equal(partOf(blk, ctx).value.accordionTitleFont, 'heading-4', 'no titleStyle: the site accordion style as before');
});

test('the grid page draws a turned block (an upright line: design.rotate -> --drot / --mrot)', async () => {
  const { designVarsOf } = await import('../scripts/grid-design.mjs');
  assert.deepEqual(designVarsOf({ design: { rotate: 90 } }), ['--drot:90deg']);
  assert.deepEqual(designVarsOf({ mdesign: { rotate: 90, scale: [50, 100] } }), ['--msx:0.5', '--msy:1', '--mrot:90deg']);
});

test('a look-round fault the owner accepted ("OK ACCEPT <name>") is a note; the same words at another width and a stop are not', async () => {
  const { applyExceptions } = await import('../squarespace/exceptions.mjs');
  const list = [{ name: 'p ask button 1024', page: 'p', match: '^1024px: s1 b2: the button "Ask now" breaks onto two lines', why: 'wraps at 1024 only', commentId: 'c1', approved: true, re: /^1024px: s1 b2: the button "Ask now" breaks onto two lines/i }];
  const faults = ['1024px: s1 b2: the button "Ask now" breaks onto two lines: a wider place', '1440px: s1 b2: the button "Ask now" breaks onto two lines: a wider place', 'STOPPED EARLY: 1024px: s1 b2: the button "Ask now" breaks onto two lines'];
  const r = applyExceptions(faults, list, { page: 'p-v2' });
  assert.equal(r.accepted.length, 1); assert.deepEqual(r.kept, [faults[1], faults[2]]);
});

test('MassHealth round 13 tool kinds: a step text never pairs with its circle number; a site button frame is decided; the owner split is no JOINED and its room is under the whole block', async () => {
  const { pairSection, decidedColours, splitDecided, compareMeasures } = await import('../scripts/design-grid-match.mjs');
  // 1 the number "1" sits inside "(617)": no pair by containment for a short text
  const step = { kind: 'text', text: 'book a free consultation pick a time online call 617 905 9861', x: 100, y: 100, w: 400, h: 40 };
  const g = [{ kind: 'text', text: '1', x: 40, y: 100, w: 20, h: 30 }, { kind: 'text', text: 'we plan your support', x: 100, y: 300, w: 300, h: 30 }];
  assert.equal(pairSection([step], g)[0][1], null, 'not the number');
  // 2 a button frame in the site's own button colour (the nearest site colour), the same width = decided
  const site = { __slots: { white: '#FFFDF9', lightAccent: '#FAF5EE', accent: '#9C3D5E', darkAccent: '#41594A', black: '#2B2622' }, colours: { palette: {}, themes: {} } };
  const ok = decidedColours(site, []);
  const r = splitDecided(['1440px s6 BUTTON button "send an email" frame: design #6E2A43 1px, grid #9C3D5E 1px', '1440px s6 BUTTON button "send an email" frame: design #6E2A43 1px, grid #9C3D5E 2px', '1440px s6 BUTTON button "x" frame: design #6E2A43 1px, grid #FFFDF9 1px'], ok);
  assert.equal(r.decided.length, 1); assert.equal(r.faults.length, 2, 'another width or a far colour stays a fault');
  // 3 the owner's split: the design's one mixed line = 2 lines of ONE grid block
  const sec = (els) => ({ sections: [{ i: 0, w: 390, h: 900, bg: [255, 253, 249, 1], els }] });
  const a = { kind: 'text', k: 1, text: 'book a free consultation pick a time online', mixed: true, x: 90, y: 100, w: 280, h: 60, font: { family: 'karla', size: 16, weight: 400 }, color: [43, 38, 34, 1], align: 'left', lines: 2 };
  const n = { kind: 'text', k: 2, text: 'we check your coverage together', mixed: true, x: 90, y: 200, w: 280, h: 60, font: { family: 'karla', size: 16, weight: 400 }, color: [43, 38, 34, 1], align: 'left', lines: 2 };
  const t1 = { kind: 'text', k: 10, blk: 9, text: 'book a free consultation', x: 90, y: 100, w: 280, h: 30, font: { family: 'karla', size: 16, weight: 400 }, color: [43, 38, 34, 1], align: 'left', lines: 1 };
  const t2 = { kind: 'text', k: 11, blk: 9, text: 'pick a time online', x: 90, y: 134, w: 280, h: 26, font: { family: 'karla', size: 16, weight: 400 }, color: [43, 38, 34, 1], align: 'left', lines: 1 };
  const t3 = { kind: 'text', k: 12, blk: 20, text: 'we check your coverage together', x: 90, y: 200, w: 280, h: 60, font: { family: 'karla', size: 16, weight: 400 }, color: [43, 38, 34, 1], align: 'left', lines: 2 };
  const out = compareMeasures(sec([a, n]), sec([t1, t2, t3]), 390);
  assert.ok(!out.some((l) => / JOINED text "book a free/.test(l)), out.join('\n'));
  assert.ok(!out.some((l) => /TOO MUCH ROOM under text "book a free/.test(l)), out.join('\n'));
});

test('an approved exception matches the same fault in the build record ("DESIGN 1024px ..."); the build test gate applies it', async () => {
  const { applyExceptions } = await import('../squarespace/exceptions.mjs');
  const { testRecordRefusal } = await import('../scripts/grid-design.mjs');
  const ex = [{ name: 'p ask 1024', page: 'p', match: '^1024px: s1 b2: the button "Ask now" breaks onto two lines', approved: true, re: /^1024px: s1 b2: the button "Ask now" breaks onto two lines/i, why: 'w', commentId: 'c' }];
  const line = 'DESIGN 1024px s1 b2: the button "Ask now" breaks onto two lines: a wider place';
  assert.equal(applyExceptions([line], ex, { page: 'p' }).accepted.length, 1, 'the build record form: DESIGN prefix, no colon');
  const rec = { page: 'p', byKind: { 'BASIC WRAPPED BUTTON': { count: 1, lines: ['1024px: s1 b2: the button "Ask now" breaks onto two lines: a wider place'] } } };
  assert.match(testRecordRefusal(rec) ?? '', /1 blocking fault/, 'without the exceptions: refused');
  assert.equal(testRecordRefusal(rec, { exceptions: ex, page: 'p', apply: applyExceptions }), null, 'with his approved exception: passes');
});

test('ONE FAULT ID: an exception approved in a check round is applied the same way by the gate and the builder', async () => {
  const { applyExceptions, faultId } = await import('../squarespace/exceptions.mjs');
  const { testRecordRefusal } = await import('../scripts/grid-design.mjs');
  const round = '1024px: s1 b2: the button "Ask now" breaks onto two lines: a wider place'; // the look round
  const record = 'DESIGN 1024px s1 b2: the button "Ask now" breaks onto two lines: a wider place'; // the build record
  const listed = '- FAULT 1024px: s1 b2: the button "Ask now" breaks onto two lines: a wider place'; // the rounds file
  assert.equal(faultId(record), faultId(round)); assert.equal(faultId(listed), faultId(round));
  const ex = [{ name: 'p ask 1024', page: 'p', approved: true, re: /^1024px: s1 b2: the button "Ask now" breaks onto two lines/i, why: 'w', commentId: 'c' }];
  for (const l of [round, record, listed]) assert.equal(applyExceptions([l], ex, { page: 'p' }).accepted.length, 1, l);
  assert.equal(applyExceptions(['1440px: s1 b2: the button "Ask now" breaks onto two lines'], ex, { page: 'p' }).accepted.length, 0, 'another width: no');
  const rec = { page: 'p', drawingFaults: { byKind: { 'BASIC WRAPPED BUTTON': { count: 1, lines: [record] } } } };
  assert.equal(testRecordRefusal(rec, { exceptions: ex, page: 'p', apply: applyExceptions }), null, 'the builder gate takes it');
});
