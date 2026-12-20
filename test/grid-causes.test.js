// ROOT CAUSES (owner 9 Dec 2026, Stacy Services): "the tool already knew" these faults; fix the CAUSE in the measure
// and the grid so they never come back. Each test is one cause (pure, plus one real-Chrome measure of a page made here).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import {
  widenButtons, centreButtonGroups, keepApart, cardInnerSpace, paleTextColour, smallerPartStyles, nearestColour, lightBand,
  radiusPx, isRound, textStyleOf, designSections, compareMeasures, measureElements, BASIC_KINDS_MORE, TOL,
} from '../scripts/design-grid-match.mjs';
import * as M2 from '../scripts/design-grid-match.mjs';

// a 1440 grid: 26 columns of 55px (the edge columns 1 and 26), no gap
const G26 = { lines: Array.from({ length: 27 }, (_, i) => i * 55.4), colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };

test('1 a wrapped left-aligned button widens to the right only, never into the edge column; no room = a note', () => {
  const sec = { blocks: [{ dk: 5, type: 'button', d: [2, 8, 15, 18] }, { dk: 6, type: 'button', d: [8, 14, 15, 18] }] };
  const ds = { els: [{ kind: 'button', k: 5, text: 'book a consultation', x: 140, y: 500, w: 260, h: 56 }] };
  const gs = { els: [{ kind: 'button', text: 'book a consultation', label: 'Book a consultation', lines: 2 }] };
  const notes = [];
  assert.equal(widenButtons(sec, ds, gs, 'd', 27, notes), 0, 'the right is taken: it does not move left to column 1');
  assert.deepEqual(sec.blocks[0].d, [2, 8, 15, 18]);
  assert.match(notes[0], /no room to widen on its side: a shorter button text or a smaller button style/);
  // a right-aligned one widens to the left, a left one at the far right never into the last column
  const r = { blocks: [{ dk: 5, type: 'button', align: 'right', d: [10, 14, 2, 3] }] };
  widenButtons(r, ds, gs, 'd', 27); assert.deepEqual(r.blocks[0].d, [7, 14, 2, 3]);
  const e = { blocks: [{ dk: 5, type: 'button', d: [24, 26, 2, 3] }] };
  assert.equal(widenButtons(e, ds, gs, 'd', 27), 0, 'column 26 is the edge column');
  const at1 = { blocks: [{ dk: 5, type: 'button', align: 'right', d: [1, 3, 2, 3] }] };
  assert.equal(widenButtons(at1, ds, gs, 'd', 27, []), 0, 'a button the design put at column 1 may stay there');
});

test('2 two buttons in one centred row become neighbouring blocks, the row centred, left one right-aligned', () => {
  const B = (k, x, w, text) => ({ kind: 'button', k, text, label: text, href: '#', x, y: 300, w, h: 52, lines: 1, fill: [43, 38, 34], color: [255, 255, 255], font: { family: 'karla', size: 16, weight: 600 } });
  const blocks = [{ dk: 1, type: 'button', d: [3, 14, 9, 11] }, { dk: 2, type: 'button', d: [14, 22, 9, 11] }];
  const rows = centreButtonGroups(blocks, [B(1, 540, 170, 'book a call'), B(2, 724, 176, 'call 555')], 'd', G26, [720]);
  assert.equal(rows.length, 1);
  assert.equal(blocks[0].d[1], blocks[1].d[0], 'neighbours');
  const mid = (G26.lines[blocks[0].d[0] - 1] + G26.lines[blocks[1].d[1] - 1]) / 2; assert.ok(Math.abs(mid - 720) <= 30, `centred: ${mid}`);
  assert.equal(centreButtonGroups([{ dk: 1, type: 'button', d: [3, 14, 9, 11] }, { dk: 2, type: 'button', d: [14, 22, 9, 11] }], [B(1, 140, 170, 'a'), B(2, 324, 176, 'b')], 'd', G26, [720]).length, 0, 'a row on the left is not centred');
  // through designSections: the aligns
  const site = { colours: { palette: { ink: '#2B2622', paper: '#FFFFFF' }, themes: { white: { background: 'paper', button: 'ink', buttonText: 'paper' } } } };
  const r = designSections({ sections: [{ w: 1440, h: 500, bg: [255, 255, 255], els: [B(1, 540, 170, 'book a call'), B(2, 724, 176, 'call 555')] }] }, null, { d: G26, m: G26 }, { d: {}, m: {} }, site);
  const [a, b] = r.sections[0].blocks; assert.deepEqual([a.align, b.align], ['right', 'left']); assert.equal(a.d[1], b.d[0]);
});

test('3 apart in the design stays apart after snapping (the phone photo over the card top); a card counts in the overlap check', () => {
  const photo = { dk: 1, type: 'image', m: [2, 10, 13, 23] }; const card = { dk: 2, type: 'shape', m: [2, 10, 22, 43] }; const words = { dk: 3, type: 'text', m: [3, 9, 23, 26] };
  const measured = new Map([[photo, { m: 300, hm: 400, text: 'photo' }], [card, { m: 740, hm: 700, text: 'card' }], [words, { m: 770, hm: 60, text: 'words' }]]);
  const moves = keepApart([photo, card, words], 'm', measured);
  assert.equal(moves.length, 1); assert.deepEqual(card.m, [2, 10, 23, 44]); assert.deepEqual(words.m, [3, 9, 24, 27], 'what was in the card moves with it');
  // the check: a photo apart from a card in the design, over it here = BASIC OVERLAP
  const P = (els) => ({ sections: [{ i: 0, w: 390, h: 900, bg: [255, 255, 255], els }] });
  const pic = (h) => ({ kind: 'image', k: 1, src: 'a.jpg', x: 20, y: 0, w: 350, h, radius: 0, radii: [0, 0, 0, 0] });
  const box = { kind: 'shape', k: 2, x: 20, y: 140, w: 350, h: 300, fill: [255, 255, 255], radius: 0, radii: [0, 0, 0, 0] };
  assert.ok(!compareMeasures(P([pic(100), box]), P([pic(100), box]), 390).some((x) => /BASIC OVERLAP/.test(x)));
  assert.ok(compareMeasures(P([pic(100), box]), P([pic(164), box]), 390).some((x) => /BASIC OVERLAP image "a\.jpg" \+ card 350x300: apart in the design, over that card's edge here/.test(x)));
});

test('4 too much room under a text is a basic fault (phone AND desktop, Stacy chat 9 Dec 2026); phone rows follow the phone text size', () => {
  const T = (k, y, h, text) => ({ kind: 'text', k, text, x: 20, y, w: 300, h, lines: 1, font: { family: 'karla', size: 17, weight: 400, italic: false }, color: [43, 38, 34] });
  const P = (els) => ({ sections: [{ i: 0, w: 390, h: 600, bg: [255, 255, 255], els }] });
  const d = P([T(1, 0, 30, 'card heading'), T(2, 50, 20, 'card words')]); const g = P([T(1, 0, 30, 'card heading'), T(2, 145, 20, 'card words')]);
  assert.ok(compareMeasures(d, g, 390).some((x) => /390px s1 BASIC TOO MUCH ROOM under text "card heading": 115px before text "card words", the design 20px/.test(x)));
  assert.ok(compareMeasures(d, g, 1440).some((x) => /1440px s1 BASIC TOO MUCH ROOM/.test(x)), 'at 1440 too (the card heading gap)');
  // a native form between the two texts: its height is the site's Form block (14 Dec 2026: the old way counted it as rows)
  const gf = P([T(1, 0, 30, 'card heading'), T(2, 145, 20, 'card words')]); gf.sections[0].groups = [{ kind: 'form', x: 20, y: 40, w: 300, h: 95 }];
  assert.ok(!compareMeasures(d, gf, 390).some((x) => /TOO MUCH ROOM/.test(x)), 'the form fills the room');
  const gside = P([T(1, 0, 30, 'card heading'), T(2, 145, 20, 'card words')]); gside.sections[0].groups = [{ kind: 'form', x: 340, y: 40, w: 40, h: 95 }];
  assert.ok(compareMeasures(d, gside, 390).some((x) => /TOO MUCH ROOM/.test(x)), 'a form beside the column does not');
  assert.deepEqual(BASIC_KINDS_MORE.slice(0, 2), ['CONTRAST', 'TOO MUCH ROOM']);
  // the rows: a 28px heading of 2 lines that Squarespace draws at 24px on the phone takes fewer rows
  const GM = { lines: [0, 20, 64, 108, 152, 196, 240, 284, 328, 370, 390], colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };
  const head = { kind: 'text', k: 1, tag: 'h3', text: 'support before birth and after', html: 'Support before birth and after', x: 64, y: 40, w: 260, h: 200, bx: 64, bw: 260, lines: 6, align: 'left', color: [43, 38, 34], font: { family: 'cormorant garamond', size: 28, weight: 500, italic: false } };
  const st = (m) => ({ d: { h3: { family: 'Cormorant Garamond', size: 28, weight: 500 } }, m: { h3: { family: 'Cormorant Garamond', size: m, weight: 500 } } });
  const site = { colours: { palette: { ink: '#2B2622', paper: '#FFFFFF' }, themes: { white: { background: 'paper' } } } };
  const sec = (m) => designSections({ sections: [{ w: 390, h: 400, bg: [255, 255, 255], els: [head] }] }, { sections: [{ w: 390, h: 400, bg: [255, 255, 255], els: [head] }] }, { d: GM, m: GM }, st(m), site).sections[0].blocks[0].m;
  const rows = (p) => p[3] - p[2]; assert.ok(rows(sec(24.2)) < rows(sec(28)), `${sec(24.2)} vs ${sec(28)}`);
});

test('5 the owner method: a text that touches its card edge after snapping takes the full card + Scale 90% (desktop); a PHONE text goes one column in from each side, never a phone Scale', () => {
  const els = [{ kind: 'shape', k: 9, x: 20, y: 100, w: 350, h: 300 }, { kind: 'text', k: 5, text: 'words in the card', x: 44, y: 130, w: 302, h: 80 }];
  const card = { dk: 9, type: 'shape', m: [2, 10, 4, 13] }; const t = { dk: 5, type: 'text', m: [3, 10, 5, 8] };
  assert.equal(cardInnerSpace([card, t], els, 'm', 390).length, 1);
  assert.deepEqual(t.m, [3, 9, 5, 8]); assert.equal(t.mdesign, undefined, 'no phone Scale on a text (owner Phase 2 item 9)'); assert.equal(t.design, undefined);
  const dCard = { dk: 9, type: 'shape', d: [2, 10, 4, 13] }; const dt = { dk: 5, type: 'text', d: [3, 10, 5, 8] };
  assert.equal(cardInnerSpace([dCard, dt], els, 'd', 1440).length, 1);
  assert.deepEqual(dt.d, [2, 10, 5, 8]); assert.deepEqual(dt.design, { scale: [90, 90] }, 'desktop keeps the owner method');
  const t2 = { dk: 5, type: 'text', m: [3, 9, 5, 8] }; assert.equal(cardInnerSpace([card, t2], els, 'm', 390).length, 0, 'room on both sides: left as it is');
  const flush = [els[0], { ...els[1], x: 20, w: 350 }]; const t3 = { dk: 5, type: 'text', m: [2, 10, 5, 8] };
  assert.equal(cardInnerSpace([card, t3], flush, 'm', 390).length, 0, 'no inner room in the design: no Scale');
});

test('6 never silently a heading: a 22px italic note is not Heading 3 and keeps its italic as <em>', () => {
  const styles = { h1: { family: 'Cormorant Garamond', size: 66 }, h2: { family: 'Cormorant Garamond', size: 56 }, h3: { family: 'Cormorant Garamond', size: 29, weight: 500 }, h4: { family: 'Great Vibes', size: 44 }, p1: { family: 'Karla', size: 19 }, p2: { family: 'Karla', size: 17 }, p3: { family: 'Karla', size: 15 } };
  const note = { kind: 'text', k: 1, tag: 'p', text: 'compassionate care for every family we meet', html: 'Compassionate care for every family we meet', x: 100, y: 40, w: 600, h: 60, lines: 2, align: 'left', color: [43, 38, 34], font: { family: 'cormorant garamond', size: 22, weight: 400, italic: true } };
  assert.equal(textStyleOf(note, styles, { body: 17 }), 'p1');
  assert.equal(textStyleOf({ ...note, font: { ...note.font, size: 25 } }, styles, { body: 17 }), 'h3', 'within 15%: Heading 3 as before');
  const site = { colours: { palette: { ink: '#2B2622', paper: '#FFFFFF' }, themes: { white: { background: 'paper' } } } };
  const b = designSections({ sections: [{ w: 1440, h: 300, bg: [255, 255, 255], els: [note, { ...note, k: 2, text: 'x'.repeat(400), html: 'body words', y: 200, font: { family: 'karla', size: 17, weight: 400, italic: false } }] }] }, null, { d: G26, m: G26 }, { d: styles, m: styles }, site).sections[0].blocks[0];
  assert.equal(b.style, 'p1'); assert.equal(b.words, '<em>Compassionate care for every family we meet</em>');
});

test('6b an italic heading is native <em> on a site without the heading script words part (14 Dec 2026)', () => {
  const styles = { h1: { family: 'Lora', size: 46 }, h2: { family: 'Lora', size: 40 }, h3: { family: 'Lora', size: 24 }, h4: { family: 'Lora', size: 28 }, p1: { family: 'Karla', size: 24 }, p2: { family: 'Karla', size: 20 }, p3: { family: 'Karla', size: 17 } };
  const quote = { kind: 'text', k: 1, tag: 'p', text: 'what are the odds of that', html: 'What are the odds of that', x: 100, y: 40, w: 600, h: 40, lines: 1, align: 'left', color: [43, 38, 34], font: { family: 'lora', size: 28, weight: 400, italic: true } };
  const site = { colours: { palette: { ink: '#2B2622', paper: '#FFFFFF' }, themes: { white: { background: 'paper' } } } };
  const run = (kitEm) => designSections({ sections: [{ w: 1440, h: 300, bg: [255, 255, 255], els: [quote, { ...quote, k: 2, text: 'x'.repeat(400), html: 'body words', y: 200, font: { family: 'karla', size: 20, weight: 400, italic: false } }] }] }, null, { d: G26, m: G26 }, { d: styles, m: styles }, site, kitEm == null ? {} : { kitEm });
  const plain = run(false); const b = plain.sections[0].blocks[0];
  assert.match(b.style, /^h[1-4]$/); assert.equal(b.words, '<em>What are the odds of that</em>', 'the old way drew it upright');
  assert.ok(!plain.notes.some((n) => /italic on h[1-4]/.test(n)), 'no owner question for a native italic');
  const kit = run(true); assert.equal(kit.sections[0].blocks[0].words, 'What are the odds of that'); assert.ok(kit.notes.some((n) => /italic on h[1-4]/.test(n)), 'a script-words kit: still the owner list');
});

test('7 a percent radius is px; a round box is marked round', () => {
  assert.equal(radiusPx('50%', 120, 100), 50); assert.equal(radiusPx('12px', 120, 100), 12); assert.equal(radiusPx('50% 30%', 80, 80), 40);
  assert.ok(isRound(50, 100, 100)); assert.ok(!isRound(16, 300, 200));
});

test('8 colours: a dark colour stays dark (dark berry -> ink); contrast is a basic fault', () => {
  const pal = { accent: '#9C3D5E', black: '#2B2622', white: '#FFFDF9', lightAccent: '#F2DADF' };
  assert.equal(nearestColour([110, 42, 67], pal).name, 'black'); assert.equal(lightBand([110, 42, 67]), 'dark');
  assert.equal(nearestColour([150, 60, 90], pal).name, 'accent', 'a mid colour: the plain nearest');
  assert.equal(nearestColour([110, 42, 67], pal, { byLightness: false }).name, 'accent');
  const P = (color, link) => ({ sections: [{ i: 0, w: 1440, h: 400, bg: [31, 58, 46], els: [{ kind: 'text', k: 1, text: 'gentle care', x: 100, y: 40, w: 300, h: 40, lines: 1, font: { family: 'karla', size: 17, weight: 400, italic: false }, color, ...(link ? { link } : {}) }] }] });
  assert.ok(compareMeasures(P([250, 246, 240]), P([156, 61, 94]), 1440).some((x) => /BASIC CONTRAST text "gentle care": its words #9C3D5E on #1F3A2E/.test(x)));
  assert.ok(compareMeasures(P([250, 246, 240], [250, 246, 240]), P([250, 246, 240], [156, 61, 94]), 1440).some((x) => /BASIC CONTRAST .*its link #9C3D5E/.test(x)));
  assert.ok(!compareMeasures(P([60, 80, 70]), P([156, 61, 94]), 1440).some((x) => /CONTRAST/.test(x)), 'a design that did not read either: not this check');
});

test('10 a section background is held to 12, not 40', () => {
  const P = (bg) => ({ sections: [{ i: 0, w: 1440, h: 400, bg, els: [] }] });
  assert.ok(compareMeasures(P([233, 239, 229]), P([215, 217, 214]), 1440).some((x) => /SECTION COLOUR: design #E9EFE5, grid #D7D9D6/.test(x)));
  assert.ok(!compareMeasures(P([233, 239, 229]), P([229, 236, 226]), 1440).some((x) => /SECTION COLOUR/.test(x)));
  assert.equal(TOL.colour, 40); assert.equal(TOL.section, 12);
});

test('11 a parts block that does not fit: Heading 3 parts -> Paragraph 1 (bold)', () => {
  const b = { type: 'text', style: 'h3', parts: [{ style: 'h3', words: 'Before birth' }, { style: 'p3', words: 'Prenatal visits' }] };
  assert.equal(smallerPartStyles(b, { h3: { size: 29, weight: 500 }, p1: { size: 19 } }), 1);
  assert.deepEqual(b.parts, [{ style: 'p1', words: '<strong>Before birth</strong>' }, { style: 'p3', words: 'Prenatal visits' }]); assert.equal(b.style, 'p1');
});

test('12 a pale big number: the site colour nearest in hue + an opacity, written as Design opacity', () => {
  const pal = { accent: '#9C3D5E', black: '#2B2622', white: '#FFFDF9', darkAccent: '#41594A' };
  const p = paleTextColour([242, 218, 223], [255, 253, 249], pal);
  assert.equal(p.name, 'accent'); assert.ok(p.opacity >= 12 && p.opacity <= 22, `about 15-20%: ${p.opacity}`);
  assert.equal(paleTextColour([43, 38, 34], [255, 253, 249], pal), null, 'a text that reads is not pale');
  const site = { colours: { palette: pal, themes: { white: { background: 'white' } } } };
  const num = { kind: 'text', k: 1, tag: 'span', text: '01', html: '01', x: 140, y: 60, w: 90, h: 100, lines: 1, align: 'left', color: [242, 218, 223], font: { family: 'cormorant garamond', size: 88, weight: 400, italic: false } };
  const b = designSections({ sections: [{ w: 1440, h: 300, bg: [255, 253, 249], els: [num] }] }, null, { d: G26, m: G26 }, { d: { h1: { family: 'Cormorant Garamond', size: 66 } }, m: {} }, site).sections[0].blocks[0];
  assert.equal(b.color, 'accent'); assert.ok(b.design?.opacity >= 12 && b.design.opacity <= 22, JSON.stringify(b));
});

test('9 + 7 (real Chrome): a one-side border is a line along that side; a 50% radius badge is round', async () => {
  const html = `<body style="margin:0"><section style="position:relative;height:400px;background:#fff">
<p style="position:absolute;left:100px;top:50px;margin:0;font:16px/1.4 Arial"><a href="#" style="border-right:1px solid #E6DAD2;padding-right:20px;color:#2B2622">words here</a></p>
<div class="step" style="position:absolute;left:100px;top:150px;width:200px;height:80px;font:16px Arial"><span>Before birth</span><style>.step::after{content:"";position:absolute;right:0;top:0;width:0;height:80px;border-right:1px solid #E6DAD2}</style></div>
<div style="position:absolute;left:400px;top:50px;width:120px;height:120px;border-radius:50%;background:#41594A"></div></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); const m = await p.evaluate(measureElements); const els = m.sections[0].els;
    const lines = els.filter((e) => e.kind === 'line' && e.side === 'right');
    // (a link standing alone, underlined by the browser's default, is a Tertiary button since owner Phase 1 item 1, 10 Dec 2026)
    const a = els.find((e) => (e.kind === 'text' || e.kind === 'button') && e.text === 'words here');
    assert.ok(a, 'the words are still measured');
    assert.ok(lines.some((l) => l.w === 1 && l.h >= 12 && Math.abs(l.x - (a.x + a.w - 1)) <= 2), `a vertical line at the link's right edge: ${JSON.stringify(lines)}`);
    assert.ok(lines.some((l) => l.h === 80 && Math.abs(l.x - 299) <= 1), `the ::after divider: ${JSON.stringify(lines)}`);
    const seal = els.find((e) => e.kind === 'shape'); assert.equal(seal.radius, 60); assert.equal(seal.round, true);
  } finally { await b.close(); }
});

test('round: a round photo = a native mask; a round shape = the native circle shape, Stretch OFF (owner Phase 1 item 3, 10 Dec 2026; was a code-badge note); no shape under a code part', () => {
  const site = { colours: { palette: { ink: '#2B2622', paper: '#FFFFFF', sage: '#41594A' }, themes: { white: { background: 'paper' } } } };
  const pic = { kind: 'image', k: 1, src: 'a.jpg', url: 'a.jpg', x: 200, y: 40, w: 160, h: 160, radius: 80, radii: [80, 80, 80, 80], round: true };
  const seal = { kind: 'shape', k: 2, x: 600, y: 40, w: 120, h: 120, fill: [65, 89, 74], radius: 60, radii: [60, 60, 60, 60], round: true };
  const r = designSections({ sections: [{ w: 1440, h: 400, bg: [255, 255, 255], els: [pic, seal] }] }, null, { d: G26, m: G26 }, { d: {}, m: {} }, site);
  const bs = r.sections[0].blocks; assert.equal(bs.length, 2, JSON.stringify(bs));
  assert.equal(bs[0].mask, 'circle'); assert.equal(bs[0].radius, undefined);
  assert.equal(bs[1].type, 'shape'); assert.equal(bs[1].outline, 'circle'); assert.equal(bs[1].stretch, false); assert.equal(bs[1].radius, undefined, 'never a rounded rectangle');
  assert.ok(!r.notes.some((n) => /small code block that draws only the badge/.test(n)), r.notes.join('\n'));
  // a card on the code part's cells: left out
  const card = { kind: 'shape', k: 3, x: 900, y: 40, w: 200, h: 200, fill: [255, 255, 255], radius: 12, radii: [12, 12, 12, 12] };
  const r2 = designSections({ sections: [{ w: 1440, h: 400, bg: [240, 240, 240], els: [card], groups: [{ kind: 'code', k: 10, last: 12, x: 905, y: 45, w: 190, h: 190, part: 'seal' }] }] }, null, { d: G26, m: G26 }, { d: {}, m: {} }, site);
  assert.deepEqual(r2.sections[0].blocks.map((b) => b.type), ['code']);
  assert.ok(r2.notes.some((n) => /a shape under code part "seal" on the same cells: left out/.test(n)));
});

test('GRID PAGE: the list\'s Scale / Opacity and a button\'s Fill are written and drawn (the round trip keeps them)', async () => {
  const G = await import('../scripts/grid-design.mjs');
  const t = { type: 'text', d: [2, 9, 1, 3], m: [2, 10, 1, 3], style: 'p2', words: 'Hello', design: { scale: [90, 90] }, mdesign: { scale: [92, 92], opacity: 40 } };
  assert.match(G.designDataOf(t), /data-design="\{&quot;scale&quot;:\[90,90\]\}"/);
  assert.match(G.designDataOf(t), /data-mdesign=/);
  assert.deepEqual(G.designVarsOf(t), ['--dsx:0.9', '--dsy:0.9', '--msx:0.92', '--msy:0.92', '--mop:0.4']);
  const btn = { type: 'button', d: [2, 8, 1, 2], m: [2, 10, 1, 2], text: 'Book', href: '/c', mfill: true, fill: false };
  assert.match(G.designDataOf(btn), /data-fill="false" data-mfill="true"/);
  assert.equal(G.designDataOf({ type: 'text', fill: true }), '', 'fill only on buttons');
});

test('STARTER FILL: Fill when the approved button fills the width it sits in (its card, else the content), never by its own place', async () => {
  const M = await import('../scripts/design-grid-match.mjs');
  // desktop: the hero button 130 of 1160 content, a card button 126 of a 297 card; phone: 346 of 350, a card button 302 of a 350 card
  const desk = { w: 1440, els: [{ kind: 'text', x: 140, y: 10, w: 1160, h: 40 }, { kind: 'shape', x: 700, y: 100, w: 297, h: 300 }, { kind: 'button', x: 140, y: 60, w: 130, h: 40 }, { kind: 'button', x: 730, y: 340, w: 126, h: 36 }] };
  const phone = { w: 390, els: [{ kind: 'text', x: 20, y: 10, w: 350, h: 40 }, { kind: 'shape', x: 20, y: 100, w: 350, h: 300 }, { kind: 'button', x: 22, y: 60, w: 346, h: 44 }, { kind: 'button', x: 44, y: 340, w: 302, h: 44 }] };
  assert.equal(M.containerWidth(desk.els[2], desk), 1160); assert.equal(M.containerWidth(desk.els[3], desk), 297); assert.equal(M.containerWidth(phone.els[3], phone), 350);
  const hero = M.starterFill({}, desk.els[2], phone.els[2], { d: 1160, m: 350 });
  assert.equal(hero.fill, undefined, 'desktop natural width stays Fit (Stacy chat B)'); assert.equal(hero.mfill, true);
  const card = M.starterFill({}, desk.els[3], phone.els[3], { d: 297, m: 350 });
  assert.equal(card.fill, undefined); assert.equal(card.mfill, true);
  assert.equal(M.starterFill({}, { w: 180 }, { w: 200 }, { d: 1160, m: 350 }).mfill, undefined, 'a natural phone button stays Fit');
  assert.equal(M.placeWidth({ lines: [20, 63, 106, 149, 192, 235, 278, 321, 370] }, [1, 9, 1, 2]), 350);
});

// ---- the Stacy chat's 7 starter gaps (9 Dec 2026, after the root-cause batch) ----
test('A + G (real Chrome): a list\'s own li borders are no line blocks; points side by side are an INLINE list', async () => {
  const html = `<body style="margin:0"><section style="position:relative;height:500px;background:#fff;font:15px Arial">
<ul style="list-style:none;position:absolute;left:100px;top:40px;width:400px;margin:0;padding:0"><li style="padding:16px 0 16px 34px;border-top:1px solid #E6DAD2">Birth planning</li><li style="padding:16px 0 16px 34px;border-top:1px solid #E6DAD2">Partner guidance</li></ul>
<div class="pts" style="position:absolute;left:100px;top:300px;width:420px;display:flex;flex-wrap:wrap;gap:8px 26px"><span>MassHealth accepted</span><span>Direct billing available</span><span>No out-of-pocket cost for eligible services</span></div>
<style>.pts span::before{content:"\\2713";margin-right:8px}</style></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); const els = (await p.evaluate(measureElements)).sections[0].els;
    assert.equal(els.filter((e) => e.kind === 'line').length, 0, `no line block for li borders: ${JSON.stringify(els.filter((e) => e.kind === 'line'))}`);
    const pts = els.filter((e) => e.kind === 'text' && /masshealth accepted|direct billing|out of pocket/i.test(e.text));
    assert.equal(pts.length, 3, JSON.stringify(els.map((e) => [e.kind, e.text, e.list, e.inline])));
    assert.ok(pts.every((e) => e.list != null && e.inline), 'side by side = an inline list');
    assert.ok(els.filter((e) => /birth planning|partner/i.test(e.text)).every((e) => !e.inline), 'a stacked list stays a list');
  } finally { await b.close(); }
});

test('G: points side by side become ONE paragraph with their marks inline (wraps like the design, no list lines)', async () => {
  const M = await import('../scripts/design-grid-match.mjs');
  assert.equal(M.inlinePointsHtml([{ marker: { kind: 'tick' }, html: 'MassHealth accepted' }, { marker: { kind: 'cross' }, html: '<b>Direct</b> billing' }]), '✓&nbsp;MassHealth accepted&nbsp;&nbsp;&nbsp; ✕&nbsp;<strong>Direct</strong> billing');
  assert.equal(M.markChar({ kind: 'sign →' }), '→'); assert.equal(M.markChar({ kind: 'circle' }), '•');
});

test('E: a vertical divider = a thin 1-column shape (Scale X, Offset to its x, its colour); a flat line stays a line', () => {
  const geo = { lines: Array.from({ length: 27 }, (_, i) => 140 + i * 48.33).map((x, i) => (i === 0 ? 0 : x)), colGap: 11, rowH: 24, rowGap: 11, pitch: 35, top: 20 };
  geo.lines = Array.from({ length: 25 }, (_, i) => 140 + i * 48.33);
  const v = M2.verticalLine({ x: 140 + 290 - 1, y: 30, w: 1, h: 120, color: [230, 218, 210] }, geo, { bg: [255, 253, 249], palette: { white: '#FFFDF9', lightAccent: '#FAF5EE', accent: '#9C3D5E', darkAccent: '#41594A', black: '#2B2622' } });
  assert.ok(v, 'a vertical line'); assert.equal(v.place[1] - v.place[0], 1, 'one column');
  assert.ok(v.design.scale[0] <= 5 && v.design.scale[1] === 100, `thin: ${JSON.stringify(v.design)}`);
  const colCentre = geo.lines[v.place[0] - 1] + (geo.lines[v.place[0]] - geo.lines[v.place[0] - 1] - 11) / 2;
  assert.ok(Math.abs(colCentre + (v.design.offset?.[0] ?? 0) - 429.5) <= 2, 'the offset puts it on the line\'s own x');
  assert.ok(v.place[3] - v.place[2] >= 3, 'the line\'s height in rows');
  assert.equal(M2.verticalLine({ x: 0, y: 0, w: 300, h: 1 }, geo), null, 'a flat line is no vertical line');
});

test('F: the fit pass never moves a block (a card too) onto one it was apart from in the design', () => {
  const els = [{ k: 1, x: 20, y: 0, w: 350, h: 340 }, { k: 2, x: 20, y: 380, w: 350, h: 500 }];
  const photo = { dk: 1, type: 'image', m: [2, 10, 13, 23] }; const card = { dk: 2, type: 'shape', m: [2, 10, 24, 43] };
  assert.equal(M2.movesOnto(card, [2, 10, 22, 41], [photo, card], 'm', els), true, 'the card pulled up onto the photo is refused');
  assert.equal(M2.movesOnto(card, [2, 10, 23, 42], [photo, card], 'm', els), false, 'touching is fine');
  const inner = { dk: 3, type: 'text', m: [3, 9, 25, 27] }; const els2 = [...els, { k: 3, x: 44, y: 420, w: 300, h: 40 }];
  assert.equal(M2.movesOnto(inner, [3, 9, 26, 28], [photo, card, inner], 'm', els2), false, 'a text inside its card moves freely');
});

test('B/C/D/F/A checks: line through text, button width, buttons apart, photo over card, too much room at 1440', () => {
  const ds = { w: 1440, els: [
    { kind: 'text', k: 1, text: 'Pregnancy education', x: 700, y: 100, w: 300, h: 20 },
    { kind: 'button', k: 2, text: 'book a free consultation', x: 560, y: 300, w: 130, h: 40 },
    { kind: 'button', k: 3, text: 'call', x: 704, y: 300, w: 110, h: 40 },
    { kind: 'image', k: 4, x: 100, y: 400, w: 400, h: 300 }, { kind: 'shape', k: 5, x: 100, y: 740, w: 400, h: 300 },
    { kind: 'text', k: 6, text: 'What prenatal support', x: 700, y: 500, w: 300, h: 36 }, { kind: 'text', k: 7, text: 'Birth planning', x: 700, y: 556, w: 300, h: 20 },
  ] };
  const gs = { w: 1440, els: [
    { kind: 'text', text: 'Pregnancy education', x: 700, y: 100, w: 300, h: 20 }, { kind: 'line', x: 700, y: 108, w: 280, h: 1 },
    { kind: 'button', text: 'book a free consultation', x: 520, y: 300, w: 263, h: 40 },
    { kind: 'button', text: 'call', x: 830, y: 300, w: 110, h: 40 },
    { kind: 'image', x: 100, y: 400, w: 400, h: 330 }, { kind: 'shape', x: 100, y: 710, w: 400, h: 300 },
    { kind: 'text', text: 'What prenatal support', x: 700, y: 500, w: 300, h: 36 }, { kind: 'text', text: 'Birth planning', x: 700, y: 640, w: 300, h: 20 },
  ] };
  const pairs = ds.els.map((a, i) => [a, gs.els.filter((x) => x.kind !== 'line')[i]]);
  const out = M2.basicFaults(ds, gs, pairs, '1440px s3');
  for (const k of ['LINE OVER TEXT', 'BUTTON WIDTH', 'BUTTONS APART', 'TOO MUCH ROOM']) assert.ok(out.some((l) => l.includes(`BASIC ${k}`)), `${k}: ${out.join(' | ')}`);
  assert.ok(out.some((l) => /BASIC OVERLAP .*card|BASIC PHOTO OVER CARD/.test(l)), out.join(' | '));
  for (const k of ['LINE OVER TEXT', 'BUTTON WIDTH', 'BUTTONS APART', 'PHOTO OVER CARD']) assert.ok(BASIC_KINDS_MORE.includes(k));
  // the same page as designed: none of them
  const same = M2.basicFaults(ds, { w: 1440, els: ds.els.map((e) => ({ ...e })) }, ds.els.map((a) => [a, { ...a }]), '1440px s3');
  assert.deepEqual(same.filter((l) => /LINE OVER TEXT|BUTTON WIDTH|BUTTONS APART|PHOTO OVER CARD|TOO MUCH ROOM/.test(l)), []);
});

// Wellness Root & Rise, 11 Dec 2026 (390px, measured): 4 like number circles; the grid's sit ~75-95px higher, so a design
// circle is paired with the grid's next one. A number inside a like circle in both is no BASIC OVERLAP; a number put on
// a card it was apart from in the design still is.
test('BASIC OVERLAP: a number on its own circle is no fault when the pairing takes a twin circle', () => {
  const dC = [353, 443, 532, 621].map((y) => ({ kind: 'shape', x: 23, y, w: 62, h: 62 }));
  const dT = [366, 455, 544, 634].map((y, i) => ({ kind: 'text', text: String(i + 1), x: 48, y, w: 13, h: 36 }));
  const gC = [280, 350, 420, 525].map((y) => ({ kind: 'shape', x: 33, y, w: 59, h: 59 }));
  const gT = [291, 361, 431, 536].map((y, i) => ({ kind: 'text', text: String(i + 1), x: 55, y, w: 13, h: 36 }));
  const ds = { w: 390, els: [...dC, ...dT] }; const gs = { w: 390, els: [...gC, ...gT] };
  // the pairing as the round did it: design circle 3 -> grid circle 4 (nearest), the texts by their words
  const pairs = [[dC[0], gC[1]], [dC[1], gC[2]], [dC[2], gC[3]], [dC[3], null], ...dT.map((a, i) => [a, gT[i]])];
  const out = M2.basicFaults(ds, gs, pairs, '390px s2');
  assert.deepEqual(out.filter((l) => /BASIC OVERLAP/.test(l)), [], out.join(' | '));
  // a title that sat apart from every circle in the design, now inside one: still a fault
  const title = { kind: 'text', text: 'Stress', x: 110, y: 370, w: 80, h: 24 };
  const out2 = M2.basicFaults({ w: 390, els: [...ds.els, title] }, { w: 390, els: [...gs.els, { ...title, x: 70, y: 370, w: 20, h: 20 }] }, [...pairs, [title, { ...title, x: 70, y: 370, w: 20, h: 20 }]], '390px s2');
  assert.ok(out2.some((l) => /BASIC OVERLAP text "Stress" \+ card/.test(l)), out2.join(' | '));
});

// Wellness Root & Rise, 11 Dec 2026 (round 20): the compare's MISSING items that were there in another form
test('compare: an icon on a circle drawn as ONE picture is there; a moved dash is PLACE, not MISSING; the wave edge pairs by width', () => {
  const P = (w, els) => ({ sections: [{ i: 0, w, h: 900, bg: [255, 255, 255], els }] });
  const circle = (x) => ({ kind: 'shape', k: 1, x, y: 80, w: 52, h: 52, fill: [240, 230, 236], radius: 26, radii: [26, 26, 26, 26] });
  const icon = (x) => ({ kind: 'icon', k: 2, x: x + 14, y: 94, w: 24, h: 24 });
  const pic = (x) => ({ kind: 'image', k: 3, src: 'icon.png', x, y: 34, w: 52, h: 52, radius: 26, radii: [26, 26, 26, 26] });
  const d1 = P(1440, [circle(80), icon(80), circle(530), icon(530)]);
  const out = compareMeasures(d1, P(1440, [pic(80), pic(530)]), 1440);
  assert.ok(!out.some((l) => /MISSING (shape|icon)/.test(l)), out.join(' | '));
  const none = compareMeasures(d1, P(1440, [pic(80)]), 1440);
  assert.ok(none.some((l) => /MISSING icon/.test(l)), 'fewer pictures than icons: still MISSING');
  // a dash 31px right and 22px up (54px): paired, its place judged
  const dash = { kind: 'line', k: 4, x: 88, y: 430, w: 32, h: 2, color: [184, 90, 37, 1] };
  const moved = compareMeasures(P(1440, [dash]), P(1440, [{ ...dash, x: 119, y: 408 }]), 1440);
  assert.ok(!moved.some((l) => /MISSING line/.test(l)), moved.join(' | '));
  const far = compareMeasures(P(1440, [dash]), P(1440, [{ ...dash, x: 400, y: 408 }]), 1440);
  assert.ok(far.some((l) => /MISSING line/.test(l)), 'a line 300px away is no pair');
  // the section's wave edge, thinner and lower on the phone
  const wave = compareMeasures(P(390, [{ kind: 'icon', k: 5, x: 0, y: 901, w: 390, h: 12 }]), P(390, [{ kind: 'icon', k: 5, x: 0, y: 998, w: 390, h: 7 }]), 390);
  assert.ok(!wave.some((l) => /MISSING icon/.test(l)), wave.join(' | '));
});

test('the owner\'s hero minimum wins over a smaller design gap above the hero\'s first words (14 Dec 2026)', () => {
  const T = (y) => ({ kind: 'text', k: 1, text: 'the book', x: 24, y, w: 200, h: 20, lines: 1, font: { family: 'karla', size: 14, weight: 400, italic: false }, color: [17, 16, 15] });
  const P = (y) => ({ header: true, sections: [{ i: 0, w: 390, h: 900, bg: [247, 245, 241], els: [T(y)] }] });
  const gap = (d, g) => compareMeasures(P(d), P(g), 390).filter((x) => /GAP above text "the book"/.test(x));
  assert.deepEqual(gap(40, 70), [], 'the old check: design 40px, grid 70px (the grid kept the 64px minimum)');
  assert.equal(gap(40, 130).length, 1, 'far more than the minimum is still a gap fault');
  assert.equal(gap(100, 40).length, 1, 'a design gap over the minimum is compared as before');
});

test('a design picture cut off at its section bottom counts as 0px space below (14 Dec 2026)', () => {
  const pic = (h) => ({ kind: 'image', k: 1, src: 'w.png', x: 24, y: 600, w: 300, h, radius: 0 });
  const P = (h) => ({ sections: [{ i: 0, w: 390, h: 900, bg: [247, 245, 241], els: [pic(h)] }] });
  const below = (d, g) => compareMeasures(P(d), P(g), 390).filter((x) => /SPACE BELOW/.test(x));
  assert.deepEqual(below(362, 300), [], 'the old check: design -62px, grid 0px');
  assert.equal(below(200, 300).length, 1, 'a real 100px space below still counts');
});

test('GAP above a button counts from the owner\'s one empty row; a native form between two parts is no gap (14 Dec 2026)', async () => {
  const { compareMeasures } = await import('../scripts/design-grid-match.mjs');
  const T = (k, y, h, text) => ({ kind: 'text', k, text, x: 20, y, w: 300, h, lines: 1, font: { family: 'karla', size: 17, weight: 400, italic: false }, color: [43, 38, 34] });
  const Bt = (k, y) => ({ kind: 'button', k, text: 'go', x: 20, y, w: 200, h: 50, fill: [193, 8, 27], color: [255, 255, 255], radius: 4 });
  const P = (els, extra = {}) => ({ sections: [{ i: 0, w: 390, h: 900, bg: [255, 255, 255], step: { col: 43, row: 35, rgap: 11 }, els, ...extra }] });
  const gaps = (r) => r.filter((x) => / GAP above /.test(x));
  // the design: button 25px under its text; the grid: one empty row (46px) + 14px of text room = 60px
  assert.deepEqual(gaps(compareMeasures(P([T(1, 100, 100, 'words'), Bt(2, 225)]), P([T(1, 100, 100, 'words'), Bt(2, 260)]), 390)), [], 'the old way: a 35px gap fault');
  assert.equal(gaps(compareMeasures(P([T(1, 100, 100, 'words'), Bt(2, 225)]), P([T(1, 100, 100, 'words'), Bt(2, 300)]), 390)).length, 1, 'far more than one empty row stays a fault');
  // a form between two texts: the gap is the form's own height
  const d = P([T(1, 100, 40, 'above'), T(2, 600, 40, 'note')]); const g = P([T(1, 100, 40, 'above'), T(2, 800, 40, 'note')], { groups: [{ kind: 'form', x: 20, y: 150, w: 300, h: 640 }] });
  assert.deepEqual(gaps(compareMeasures(d, g, 390)), [], 'the old way: a 200px gap fault');
  assert.equal(gaps(compareMeasures(d, P([T(1, 100, 40, 'above'), T(2, 800, 40, 'note')]), 390)).length, 1, 'no form: a gap fault');
});

test('a section\'s OWN background picture (CSS url on the section) becomes the section background with its focal point (14 Dec 2026)', () => {
  assert.deepEqual(M2.bgFocal('50% 100%'), [0.5, 1]);
  assert.deepEqual(M2.bgFocal('left bottom'), [0, 1]);
  assert.deepEqual(M2.bgFocal('0% 0%'), [0, 0]);
  assert.equal(M2.bgFocal(''), null);
  const site = { colours: { palette: { ink: '#2B2622', paper: '#FFFFFF' }, themes: { white: { background: 'paper' } } } };
  const words = { kind: 'text', k: 1, tag: 'h1', text: 'a calm hero', html: 'A calm hero', x: 300, y: 100, w: 600, h: 60, lines: 1, align: 'left', color: [43, 38, 34], font: { family: 'karla', size: 40, weight: 400 } };
  const bgPic = { kind: 'image', k: -1, x: 0, y: 0, w: 1440, h: 600, src: 'hero.jpg', url: 'img/hero.jpg', radius: 0, radii: [0, 0, 0, 0], sectionBg: true, pos: '50% 100%' };
  const r = designSections({ sections: [{ w: 1440, h: 600, bg: [255, 255, 255], els: [bgPic, words] }] }, null, { d: G26, m: G26 }, { d: {}, m: {} }, site);
  const s = r.sections[0];
  assert.ok(s.background?.img, 'the section has a background picture');
  assert.deepEqual(s.background.focal, [0.5, 1]);
  assert.equal(r.images[s.background.img], 'img/hero.jpg');
  assert.ok(!s.blocks.some((b) => b.type === 'image'), 'no image block for it');
});

test('(real Chrome) a label\'s short ::after line beside its words, a vertical ::before divider and the section\'s own background picture are measured (14 Dec 2026)', async () => {
  const html = `<body style="margin:0"><style>.lab{display:inline-flex;align-items:center;gap:18px;margin:0;font:13px Arial}.lab::after{content:"";width:110px;height:1px;background:#C1081B;display:inline-block}
.pil{position:absolute;top:200px;width:200px;height:120px}.pil+.pil::before{content:"";position:absolute;left:0;top:14px;height:96px;width:1px;background:#D1A449}
section{background:#fff url(data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==) center bottom/cover no-repeat}</style>
<section style="position:relative;height:400px"><p class="lab" style="position:absolute;left:100px;top:50px">Welcome</p>
<div class="pil" style="left:100px"><p style="margin:0">one</p></div><div class="pil" style="left:300px"><p style="margin:0">two</p></div></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); const els = (await p.evaluate(measureElements)).sections[0].els;
    const word = els.find((e) => e.kind === 'text' && e.text === 'welcome'); assert.ok(word, 'the label words');
    const side = els.find((e) => e.kind === 'line' && e.labelLine); assert.ok(side, `the label's side line: ${JSON.stringify(els.filter((e) => e.kind === 'line'))}`);
    assert.equal(side.w, 110); assert.ok(side.x >= word.x + word.w + 10 && side.x <= word.x + word.w + 26, `beside the words: ${side.x} vs ${word.x + word.w}`);
    const v = els.find((e) => e.kind === 'line' && e.h === 96); assert.ok(v && v.w === 1 && Math.abs(v.x - 300) <= 1, `the vertical divider: ${JSON.stringify(v)}`);
    const bg = els.find((e) => e.kind === 'image' && e.sectionBg); assert.ok(bg && bg.w === 1440 && bg.h === 400 && /^data:/.test(bg.url) === true, 'the section picture');
    assert.deepEqual(M2.bgFocal(bg.pos), [0.5, 1]);
  } finally { await b.close(); }
});

test('(real Chrome) a section photo under an overlay gradient keeps ITS OWN place, not the gradient layer\'s 0% 0% (19 Dec 2026, Northwind About s7)', async () => {
  const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
  const html = `<body style="margin:0"><section style="position:relative;height:400px;background:linear-gradient(rgba(20,47,61,.88),rgba(20,47,61,.88)),url(${gif}) 30% 70%/cover no-repeat"><p style="margin:0;padding:100px;font:16px Arial">Words</p></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); const els = (await p.evaluate(measureElements)).sections[0].els;
    const bg = els.find((e) => e.kind === 'image' && e.sectionBg); assert.ok(bg, `the section picture: ${JSON.stringify(els.filter((e) => e.kind === 'image'))}`);
    assert.deepEqual(M2.bgFocal(bg.pos), [0.3, 0.7], `the photo layer's place, not the gradient's: ${bg.pos}`);
  } finally { await b.close(); }
});

test('(real Chrome) a section background drawn as a band ("left bottom/100% auto") is a picture at its painted place, never a cover background; a cover stays the section background (14 Dec 2026, About built)', async () => {
  const svg = (w, h) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#eee"/></svg>`)}`;
  const html = `<body style="margin:0"><section class="a" style="position:relative;height:700px;background:#fff url('${svg(2400, 520)}') left bottom/100% auto no-repeat"><p style="margin:0;padding:100px;font:16px Arial">Words</p></section>
<section class="b" style="position:relative;height:500px;background:#fff url('${svg(1600, 900)}') center bottom/cover no-repeat"><p style="margin:0;padding:100px;font:16px Arial">More</p></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); assert.equal(await p.evaluate(M2.bgSizesLoad), 2);
    const secs = (await p.evaluate(measureElements)).sections;
    const band = secs[0].els.find((e) => e.kind === 'image');
    assert.ok(band && band.bgBand && !band.sectionBg, `before: the whole section as a cover background: ${JSON.stringify(band)}`);
    assert.equal(band.w, 1440); assert.equal(band.h, 312); assert.equal(band.y, 388); assert.equal(band.x, 0);
    const cover = secs[1].els.find((e) => e.kind === 'image'); assert.ok(cover?.sectionBg && cover.h === 500, 'a cover picture stays the section background');
  } finally { await b.close(); }
});

test('(real Chrome) a link styled as a button with only a bottom border, stretched wider than its words, is a button and no loose line (14 Dec 2026)', async () => {
  const html = `<body style="margin:0"><section style="position:relative;height:300px;background:#fff"><div style="position:absolute;left:100px;top:40px;width:340px;display:flex;flex-direction:column">
<p style="margin:0 0 20px;font:16px Arial">Card words</p><a class="btn btn-text" href="/x" style="display:inline-flex;padding:.3em 0;color:#C1081B;text-decoration:none;border-bottom:1px solid #C1081B;font:13px Arial">Read the Journal</a></div></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); const els = (await p.evaluate(measureElements)).sections[0].els;
    assert.ok(els.some((e) => e.kind === 'button' && e.text === 'read the journal'), 'the tertiary button');
    assert.equal(els.filter((e) => e.kind === 'line').length, 0, `no loose line: ${JSON.stringify(els.filter((e) => e.kind === 'line'))}`);
  } finally { await b.close(); }
});

test('compare: a design vertical LINE pairs with the drawing\'s thin 1-column SHAPE (the starter\'s vertical divider), never MISSING (14 Dec 2026)', () => {
  const line = { kind: 'line', k: 1, x: 430, y: 14, w: 1, h: 96 };
  const thinShape = { kind: 'shape', k: 7, x: 433, y: 16, w: 1, h: 94 };
  const pairs = M2.pairSection([line], [thinShape]);
  assert.equal(pairs[0][1], thinShape);
  const card = { kind: 'shape', k: 8, x: 400, y: 0, w: 300, h: 200 };
  assert.equal(M2.pairSection([line], [card])[0][1], null, 'a big card is no line');
});

test('a design card with a CSS box-shadow gets the native drop shadow at the site\'s lift level, in its tint (14 Dec 2026)', () => {
  assert.deepEqual(M2.cardShadowOf('rgba(110, 80, 50, 0.35) 0px 24px 50px -28px'), { angle: 90, distance: 14, blur: 44, color: '#6E5032', alpha: 0.14 });
  assert.equal(M2.cardShadowOf('none'), null);
  assert.equal(M2.cardShadowOf('rgba(0, 0, 0, 0) 0px 0px 0px 0px'), null);
  const site = { colours: { palette: { ink: '#2B2622', paper: '#FFFFFF', ivory: '#F1E5D7' }, themes: { white: { background: 'paper' } } } };
  const card = { kind: 'shape', k: 1, x: 200, y: 40, w: 400, h: 300, fill: [241, 229, 215, 1], radius: 6, radii: [6, 6, 6, 6], shadow: 'rgba(110, 80, 50, 0.35) 0px 24px 50px -28px' };
  const words = { kind: 'text', k: 2, tag: 'p', text: 'card words', html: 'Card words', x: 240, y: 80, w: 300, h: 30, lines: 1, align: 'left', color: [43, 38, 34], font: { family: 'karla', size: 17, weight: 400 } };
  const b = designSections({ sections: [{ w: 1440, h: 400, bg: [255, 255, 255], els: [card, words] }] }, null, { d: G26, m: G26 }, { d: {}, m: {} }, site).sections[0].blocks.find((x) => x.type === 'shape');
  assert.deepEqual(b.design?.shadow, { angle: 90, distance: 14, blur: 44, color: '#6E5032', alpha: 0.14 });
});

test('the drawing shows a shape\'s native drop shadow; a 1-column shape at Scale 2% (0.9px) is measured as a line (14 Dec 2026)', async () => {
  const G2 = await import('../scripts/grid-design.mjs');
  assert.deepEqual(G2.designVarsOf({ type: 'shape', design: { shadow: { angle: 90, distance: 14, blur: 44, color: '#6E5032', alpha: 0.14 } } }), ['box-shadow:0px 14px 44px rgba(110,80,50,0.14)']);
  assert.deepEqual(G2.designVarsOf({ type: 'text', design: { shadow: { angle: 90, distance: 14, blur: 44, color: '#6E5032', alpha: 0.14 } } }), []);
  const html = `<body style="margin:0"><section style="position:relative;height:300px;background:#fff"><div style="position:absolute;left:400px;top:20px;width:45px;height:96px;background:#D1A449;transform:scale(0.02,1)"></div>
<div style="position:absolute;left:600px;top:20px;width:200px;height:150px;background:#F7F5F1;box-shadow:0px 14px 44px rgba(110,80,50,0.14)"></div></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); const els = (await p.evaluate(measureElements)).sections[0].els;
    assert.ok(els.some((e) => e.kind === 'line' && e.h === 96), `the 0.9px divider: ${JSON.stringify(els)}`);
    assert.ok(els.some((e) => e.kind === 'shape' && e.shadow), 'the card shadow is seen');
  } finally { await b.close(); }
});

test('(real Chrome) a Squarespace shape block\'s drop shadow is seen on its inner .sqs-block-content too (the list drawing puts it there) (14 Dec 2026)', async () => {
  const html = `<body style="margin:0"><section style="position:relative;height:400px;background:#fff">
<div class="fe-block" style="position:absolute;left:100px;top:40px;width:300px;height:200px"><div class="sqs-block-content" style="width:100%;height:100%;filter:drop-shadow(0px 14px 44px rgba(110,80,50,0.14))">
<div class="sqs-shape-block-container" style="width:100%;height:100%"><svg width="300" height="200" viewBox="0 0 300 200"><path d="M0 0 H300 V200 H0 Z" style="fill:#F7F5F1"></path></svg></div></div></div></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); const els = (await p.evaluate(measureElements)).sections[0].els;
    const card = els.find((e) => e.kind === 'shape' && e.live); assert.ok(card, JSON.stringify(els));
    assert.ok(card.shadow && /drop-shadow/.test(card.shadow), `the shadow: ${card.shadow}`);
  } finally { await b.close(); }
});

test('(real Chrome) a drawn card (a painted box) whose block content has a drop-shadow filter has its shadow (the list drawing; 14 Dec 2026)', async () => {
  const html = `<body style="margin:0"><section style="position:relative;height:400px;background:#fff">
<div class="fe-block" style="position:absolute;left:100px;top:40px;width:300px;height:200px"><div class="sqs-block-content" style="width:100%;height:100%;filter:drop-shadow(0px 14px 44px rgba(110,80,50,0.14))">
<div class="sqs-shape-block-container" style="width:100%;height:100%;background:#F7F5F1;border-radius:6px"></div></div></div></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html); const els = (await p.evaluate(measureElements)).sections[0].els;
    const card = els.find((e) => e.kind === 'shape'); assert.ok(card?.shadow && /drop-shadow/.test(card.shadow), JSON.stringify(els));
  } finally { await b.close(); }
});
