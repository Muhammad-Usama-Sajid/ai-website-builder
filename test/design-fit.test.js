// THE STACY SERVICES FIT (owner 8 Dec 2026: "The Services test starts only when the basic checks show 0 faults"; 35
// BASIC items at first). The general rules found on that page, each for every site:
//   a row of marked points = one list; a code part's words pair only with a code part; texts side by side keep their
//   own columns; a picture under a text stays under it; a one-line text keeps its words' width; a card holds its parts;
//   a text in the heading font = a heading style; a bold text = bold words; a big one-line text = Scale text; the
//   drawing's Scale text sizes like Squarespace's; a page without its styles stops the run; the compare finds the
//   kit's button map by itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { measureElements, pairSection, resolveOverlaps, refineRows, snapPlace, textStyleOf, designSections, stylesProblem, stylesError, kitButtonsNear, buttonMapOf } from '../scripts/design-grid-match.mjs';
import { SCALE_TEXT } from '../scripts/design-from-layout.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GEO = { lines: [0, 140, 189, 238, 287, 336, 385, 434, 483], colGap: 11, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };

test('measure (real Chrome): a row of marked points is ONE list; a code part\'s words are marked; a page without styles is found', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<style>body{margin:0;font-family:Arial}.pts{display:flex;gap:20px}.pts span::before{content:"\\2713";margin-right:8px}</style>
<section><div class="seal" data-code="seal"><p>MassHealth accepted</p></div>
<p>A paragraph above the points.</p><div class="pts"><span>MassHealth accepted</span><span>Direct billing</span><span>No cost</span></div></section>`);
    const m = await p.evaluate(measureElements);
    const els = m.sections[0].els.filter((e) => e.kind === 'text');
    const pts = els.filter((e) => e.list != null);
    assert.equal(pts.length, 3, 'the three marked spans are the points of one list');
    assert.equal(new Set(pts.map((e) => e.list)).size, 1);
    assert.ok(pts.every((e) => e.marker?.kind === 'tick'));
    const seal = els.find((e) => e.inPart); assert.equal(seal?.text, 'masshealth accepted', 'the code part\'s words are marked inPart');
    assert.ok(!pts[0].inPart);
    // the guard: a Squarespace page in Times (no styles) and a style sheet that did not load
    await p.setContent('<div class="sqs-block"><p>Hello there</p><h2>A heading</h2></div>');
    assert.match(await p.evaluate(stylesProblem), /default font of the browser \(Times\)/);
    // a web font that did not load (a 404): the run must stop, not measure the fallback font
    await p.route('https://static1.squarespace.com/**', (r) => r.fulfill({ status: 404, contentType: 'text/html', body: 'not found' }));
    await p.setContent('<style>@font-face{font-family:"Karla";src:url(https://static1.squarespace.com/fonts/karla.woff2) format("woff2")}p{font-family:"Karla",sans-serif}</style><div class="sqs-block"><p>Hello</p></div>');
    await p.evaluate(() => document.fonts.ready);
    assert.match(await p.evaluate(stylesProblem), /the font "karla" did not load/);
    await p.setContent('<div class="sqs-block"><p style="font-family:Arial">Hello</p></div>');
    assert.equal(await p.evaluate(stylesProblem), null, 'styles there: no problem');
    assert.match(stylesError('grid-services.html', 390, 'x'), /^STYLES NOT LOADED: grid-services\.html at 390px: x\. The run stopped and reports nothing/);
    // Scale text in the drawing: the container gets .loaded (the site CSS wraps the line until then)
    await p.setContent(`<style>.sqsrte-scaled-text-container:not(.loaded) *{white-space:normal!important}</style><div style="width:120px"><div class="sqsrte-scaled-text-container"><span class="sqsrte-scaled-text"><h1 style="white-space:pre-wrap;margin:0;font:400 40px Arial">Let's connect</h1></span></div></div>${SCALE_TEXT}`);
    await p.waitForTimeout(100);
    const sc = await p.evaluate(() => { const c = document.querySelector('.sqsrte-scaled-text-container'); const h = c.querySelector('h1'); return { loaded: c.classList.contains('loaded'), lines: Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight || h.getBoundingClientRect().height)) , w: Math.round(c.querySelector('.sqsrte-scaled-text').getBoundingClientRect().width) }; });
    assert.ok(sc.loaded); assert.ok(sc.w <= 121 && sc.w >= 110, `one line filling 120px (got ${sc.w})`);
  } finally { await b.close(); }
});

test('pairing: words inside a code part pair only with words inside a code part', () => {
  const t = (o) => ({ kind: 'text', k: 1, text: 'masshealth accepted', x: 0, y: 0, w: 100, h: 20, ...o });
  const design = [t({ k: 1, y: 200, inPart: true }), t({ k: 2, y: 330 })];
  const drawn = [t({ k: 9, y: 340 }), t({ k: 8, y: 210, inPart: true })];
  const pairs = pairSection(design, drawn);
  assert.equal(pairs.find(([a]) => a.k === 1)[1].k, 8);
  assert.equal(pairs.find(([a]) => a.k === 2)[1].k, 9);
});

test('pairing: the same words twice pair with the NEAREST drawn one, not the first in the page (19 Dec 2026)', () => {
  // Northwind 2 Research Library: the card pill "Research paper" (right) and the side list link "Research Paper" (left);
  // the old code took the first drawn one for both = OUTSIDE ITS CARD + LINK LOST
  const t = (o) => ({ kind: 'text', text: 'research paper', w: 120, h: 20, ...o });
  const design = [t({ k: 1, x: 711, y: 120 }), t({ k: 2, x: 120, y: 600 })];
  const drawn = [t({ k: 9, x: 120, y: 610 }), t({ k: 8, x: 720, y: 130 })];
  const pairs = pairSection(design, drawn);
  assert.equal(pairs.find(([a]) => a.k === 1)[1].k, 8);
  assert.equal(pairs.find(([a]) => a.k === 2)[1].k, 9);
});

test('overlaps: texts side by side keep their own columns; a picture below a text stays below it', () => {
  const mk = (type, d, text) => ({ type, d: [...d], m: [...d], text });
  const big = mk('text', [2, 5, 4, 8], '01'); const script = mk('text', [4, 8, 5, 7], 'before birth');
  const measured = new Map([[big, { d: 95, x: 140, w: 94, h: 145, text: '01' }], [script, { d: 169, x: 239, w: 141, h: 55, text: 'before birth' }]]);
  const moves = resolveOverlaps([big, script], 'd', measured, { d: GEO });
  assert.deepEqual(moves, [], 'no move down');
  assert.deepEqual(big.d, [2, 4, 4, 8], 'the one word ends at the next text\'s start line (it may reach into the gap)');
  assert.deepEqual(script.d, [4, 8, 5, 7]);
  // a picture that was under the text in the design
  const intro = mk('text', [2, 8, 9, 13], 'prepare for birth'); const pic = mk('image', [2, 8, 11, 21], 'nursery.jpg');
  const m2 = new Map([[intro, { d: 240, x: 22, w: 340, h: 115 }], [pic, { d: 400, x: 22, w: 346, h: 340 }]]);
  const out = resolveOverlaps([intro, pic], 'd', m2, { d: GEO });
  assert.deepEqual(pic.d, [2, 8, 13, 23]); assert.match(out[0], /^picture "": moved down 2 row\(s\)/);
  // a picture the design put UNDER the words (a hero) is not moved
  const hero = mk('image', [1, 8, 1, 20], 'hero.jpg'); const head = mk('text', [2, 6, 5, 8], 'welcome');
  const m3 = new Map([[hero, { d: 0, x: 0, w: 1440, h: 700 }], [head, { d: 150, x: 140, w: 400, h: 80 }]]);
  resolveOverlaps([hero, head], 'd', m3, { d: GEO });
  assert.deepEqual(hero.d, [1, 8, 1, 20]);
});

test('snap: a one-line text whose start snapped right keeps its words\' width; a list or a long text does not grow', () => {
  const g = { lines: [0, 23.4, 67.7, 111.9, 156.2, 200.5], colGap: 11, rowGap: 11, pitch: 35, top: 20 };
  assert.deepEqual(snapPlace({ x: 46, y: 40, w: 46, h: 37, lines: 1 }, g, { text: true }).slice(0, 2), [3, 5], '"I do": two columns, not one');
  assert.deepEqual(snapPlace({ x: 46, y: 40, w: 46, h: 37, lines: 3 }, g, { text: true }).slice(0, 2), [3, 4], 'a text of 3 lines re-wraps (no growth)');
});

test('fit: a card grows to hold its parts and what was under it starts under it', () => {
  const T = (k, y, h, o = {}) => ({ kind: 'text', k, text: `t${k}`, x: 20, y, w: 200, h, ...o });
  const design = { sections: [{ w: 1440, h: 500, els: [{ kind: 'shape', k: 1, x: 0, y: 100, w: 300, h: 200 }, T(2, 120, 40), T(3, 320, 30)] }] };
  const drawn = { sections: [{ w: 1440, h: 500, els: [{ kind: 'shape', k: 11, x: 0, y: 100, w: 300, h: 200 }, T(2, 120, 220), T(3, 320, 30)] }] };
  const sh = { type: 'shape', dk: 1, d: [1, 8, 3, 9] }; const t2 = { type: 'text', dk: 2, d: [2, 7, 4, 5] }; const t3 = { type: 'text', dk: 3, d: [1, 8, 10, 11] };
  const sections = [{ blocks: [sh, t2, t3], rows: { d: 20, m: 20 } }];
  assert.ok(refineRows(sections, design, drawn, { pitch: 35 }, 'd') >= 2);
  assert.deepEqual(sh.d, [1, 8, 3, 15], 'the words end at 340, +140 of its own room: 180px = 6 rows more');
  assert.deepEqual(t3.d, [1, 8, 15, 16], 'the text under the card starts under it');
});

test('roles: a text in the heading font is a heading style by size; a bold text has bold words; a big one-line text is Scale text', () => {
  const styles = { h1: { family: 'Cormorant Garamond', size: 66, weight: 400 }, h2: { family: 'Cormorant Garamond', size: 56, weight: 400 }, h3: { family: 'Cormorant Garamond', size: 29, weight: 500 }, h4: { family: 'Great Vibes', size: 44, weight: 400 }, p1: { family: 'Karla', size: 19, weight: 400 }, p2: { family: 'Karla', size: 17, weight: 400 }, p3: { family: 'Karla', size: 15, weight: 400 }, mono: { family: 'Karla', size: 13, weight: 700, caps: true } };
  const t = (o) => ({ kind: 'text', tag: 'p', text: 'x', lines: 3, font: { family: 'cormorant garamond', size: 25, weight: 400 }, ...o });
  assert.equal(textStyleOf(t({}), styles, { body: 17 }), 'h3', 'a card intro in the heading font (25px) = Heading 3, not a paragraph');
  assert.equal(textStyleOf(t({ tag: 'span', lines: 1, font: { family: 'cormorant garamond', size: 120, weight: 400 } }), styles, { body: 17 }), 'h1', 'the big number: the largest heading (then Scale text)');
  assert.equal(textStyleOf(t({ font: { family: 'karla', size: 17, weight: 400 } }), styles, { body: 17 }), 'p2', 'body text stays a paragraph');
  assert.equal(textStyleOf(t({ tag: 'h2', lines: 1, font: { family: 'cormorant garamond', size: 48, weight: 400 } }), styles, { body: 17 }), 'h2', 'a section heading stays Heading 2');
  // designSections: Scale text and bold words
  const geo = { ...GEO, rowH: 24, inset: { left: 0, right: 0 } };
  const el = (o) => ({ kind: 'text', k: 1, tag: 'span', text: '01', html: '01', x: 140, y: 60, w: 90, h: 140, lines: 1, align: 'left', color: [43, 38, 34], font: { family: 'cormorant garamond', size: 120, weight: 400, italic: false }, ...o });
  const desk = { sections: [{ w: 1440, h: 400, bg: [255, 255, 255], els: [el({}), el({ k: 2, tag: 'p', text: 'masshealth covered', html: 'MassHealth-covered', y: 260, w: 200, h: 20, font: { family: 'karla', size: 15, weight: 700, italic: false } })] }] };
  const site = { colours: { palette: { ink: '#2B2622', paper: '#FFFFFF' }, themes: { white: { background: 'paper', button: 'ink', buttonText: 'paper' } } } };
  const r = designSections(desk, null, { d: geo, m: geo }, { d: styles, m: styles }, site);
  const blocks = r.sections[0].blocks;
  const big = blocks.find((b) => b.words === '01'); assert.equal(big.style, 'h1'); assert.equal(big.scale, true, '120px on one line = Scale text');
  const note = blocks.find((b) => /MassHealth/.test(b.words ?? '')); assert.match(note.style, /^p[23]$/, 'a body-font note stays a paragraph'); assert.equal(note.words, '<strong>MassHealth-covered</strong>'); assert.ok(!note.scale);
});

test('the compare finds the kit\'s button map next to the design (design/ or design/approved/)', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-')); fs.mkdirSync(path.join(d, 'approved'));
  assert.equal(kitButtonsNear(path.join(d, 'free-design-x.html')), null);
  fs.writeFileSync(path.join(d, 'site-kit.json'), JSON.stringify({ buttons: { primary: { kind: 'fill', colour: '#9C3D5E' }, secondary: { kind: 'outline' }, tertiary: { kind: 'fill', colour: '#41594A' } } }));
  assert.deepEqual(buttonMapOf(kitButtonsNear(path.join(d, 'approved', 'free-design-x.html'))).tertiary, { kind: 'fill', colour: '#41594A' });
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'design-grid-match.mjs'), 'utf8');
  assert.match(src, /if \(buttons === undefined\) buttons = buttonMapOf\(kitButtonsNear\(designFile\)\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts', 'design-vs-built.mjs'), 'utf8'), /GM\.stylesProblem[\s\S]{0,120}GM\.stylesError/, 'the built page measure stops on a page without styles');
});

test('fit: a card holds its parts at the top too; a part keeps its place IN its card; one round never counts a move twice', () => {
  const S = (els) => ({ sections: [{ w: 1440, h: 600, els }] });
  const sh = (k, y, h) => ({ kind: 'shape', k, x: 0, y, w: 300, h });
  const T = (k, y, h) => ({ kind: 'text', k, text: `t${k}`, x: 20, y, w: 200, h });
  // (1) a part 3px over the card's top, rows free above: the card starts a row earlier
  let card = { type: 'shape', dk: 1, d: [1, 8, 4, 10] }; let t2 = { type: 'text', dk: 2, d: [2, 7, 4, 5] };
  refineRows([{ blocks: [card, t2], rows: { d: 20 } }], S([sh(1, 100, 200), T(2, 106, 40)]), S([sh(1, 100, 200), T(2, 97, 40)]), { pitch: 35 }, 'd');
  assert.deepEqual(card.d, [1, 8, 3, 10]); assert.deepEqual(t2.d, [2, 7, 4, 5]);
  // (2) the same with another card right above: its parts move down a row inside it, and it grows at the bottom
  card = { type: 'shape', dk: 1, d: [1, 8, 4, 10] }; t2 = { type: 'text', dk: 2, d: [2, 7, 4, 5] }; const above = { type: 'shape', dk: 3, d: [1, 8, 1, 4] };
  refineRows([{ blocks: [above, card, t2], rows: { d: 20 } }], S([sh(3, 0, 90), sh(1, 100, 200), T(2, 106, 40)]), S([sh(1, 100, 200), T(2, 97, 40)]), { pitch: 35 }, 'd');
  assert.deepEqual(card.d, [1, 8, 4, 11]); assert.deepEqual(t2.d, [2, 7, 5, 6]); assert.deepEqual(above.d, [1, 8, 1, 4]);
  // (3) a card that cannot move up (row 1) but was drawn 70px low: its part keeps its place in the card (no move)
  card = { type: 'shape', dk: 1, d: [1, 8, 1, 7] }; t2 = { type: 'text', dk: 2, d: [2, 7, 2, 3] };
  refineRows([{ blocks: [card, t2], rows: { d: 20 } }], S([sh(1, 0, 200), T(2, 30, 30)]), S([sh(1, 70, 200), T(2, 100, 30)]), { pitch: 35 }, 'd');
  assert.deepEqual(t2.d, [2, 7, 2, 3], 'not pulled up out of its card');
  // (4) a part one row too low moves up; the card does not ALSO grow for its old (stale) place
  card = { type: 'shape', dk: 1, d: [1, 8, 4, 7] }; t2 = { type: 'text', dk: 2, d: [2, 7, 5, 7] };
  refineRows([{ blocks: [card, t2], rows: { d: 20 } }], S([sh(1, 100, 100), T(2, 110, 60)]), S([sh(1, 100, 100), T(2, 145, 60)]), { pitch: 35 }, 'd');
  assert.deepEqual(t2.d, [2, 7, 4, 6]); assert.deepEqual(card.d, [1, 8, 4, 7]);
});

test('measure (real Chrome): words shown on a new line by CSS get a line break (never "Book or callPick")', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<style>body{margin:0;font:16px Arial}.st{display:flex;flex-direction:column}</style><section>
<ol><li><div class="st"><b>Book or call</b><span>Pick a time online.</span></div></li><li><div class="st"><b>We talk</b><span>About your wishes.</span></div></li></ol>
<p>One <b>bold</b> word in a line.</p><div class="two"><h4>Title</h4><p>text under it</p></div></section>`);
    const els = (await p.evaluate(measureElements)).sections[0].els.filter((e) => e.kind === 'text');
    const li = els.find((e) => /^book or call/.test(e.text)); assert.match(li.html, /<b>Book or call<\/b><br><span>Pick/);
    assert.doesNotMatch(els.find((e) => /^one bold/.test(e.text)).html, /<br>/, 'an inline bold word stays in its line');
    assert.ok(els.every((e) => !/<br><(p|h4)\b/.test(e.html)), 'real blocks are not given a second break');
  } finally { await b.close(); }
});
