// review-page.mjs (owner, 2 Dec 2026: "cut AI use without lowering quality"): the ready-made MEASURING of a review.
// Before it, every reviewer wrote its own scripts (150,000-270,000 tokens a review). These tests fail on the code before
// (no review-page.mjs; design-match gave only the gaps that were off, no text colour, no line words of 1-line texts).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  textRows, sectionRows, gapRows, cardRows, photoRows, lineRows, linkRows, iconRows, shadowRows, anchorRows, controlRows,
  sortRows, renderSheet, row, itemSection,
} from '../squarespace/review-page.mjs';
import { gapPairs, partGapRows, cardGapRows, cardPaddingRows, measureSections } from '../squarespace/design-match.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = (o) => ({ k: 'x', text: 'x', t: 0, b: 20, l: 80, r: 400, n: 1, fs: 16, fsx: 16, lh: 1.5, ls: 0, st: 'normal', ff: 'inter', fw: '400', ta: 'left', btn: false, tc: { r: 14, g: 42, b: 59, a: 1 }, lw: null, ...o });
const S = (o) => ({ h: 600, texts: [], media: [], boxes: [], cards: [], photos: [], focal: [], shadows: [], lines: [], links: [], icons: [], circles: [], ...o });

test('texts: size, weight, colour, lines, line break and place give OFF lines; equal texts are ok', () => {
  const d = S({ texts: [T({ k: 'heading words', text: 'Heading words', fsx: 28, lw: ['heading', 'words'] }), T({ k: 'body text here', text: 'Body text here', t: 40, b: 60, n: 2, lw: ['body text', 'here'] })] });
  const b = S({ texts: [T({ k: 'heading words', text: 'Heading words', fsx: 31, rfw: '500', tc: { r: 180, g: 90, b: 60, a: 1 } }), T({ k: 'body text here', text: 'Body text here', t: 40, b: 60, n: 2, l: 91, r: 411, lw: ['body', 'text here'] })] });
  const rows = textRows(d, b);
  const h = rows.find((r) => r.what.includes('Heading')); const p = rows.find((r) => r.what.includes('Body'));
  // owner 2 Dec 2026: up to 2px is accepted natively (28.96 vs 28 is no OFF now)
  assert.match(h.off, /size by 3px/); assert.match(h.off, /weight 500 vs 400/); assert.match(h.off, /colour by RGB/);
  assert.match(p.off, /line break/); assert.match(p.off, /place by 11px right/);
  assert.equal(textRows(d, S({ texts: d.texts.map((x) => ({ ...x })) })).every((r) => !r.off), true);
});

test('a design text that is not on the page is MISSING; a text built inside a longer one is found', () => {
  const d = S({ texts: [T({ k: 'home', text: 'Home' }), T({ k: 'contact us today', text: 'Contact us today' })] });
  const b = S({ texts: [T({ k: 'home regenerative', text: 'Home / Regenerative' })] });
  const miss = textRows(d, b).filter((r) => r.off === 'MISSING');
  assert.deepEqual(miss.map((r) => r.what), ['text "Contact us today"']);
});

test('gaps: the owner\'s native tolerance (8px, 2 Dec 2026), every gap listed (ok ones too)', () => {
  const d = S({ texts: [T({ k: 'a', text: 'Aaa', t: 0, b: 20 }), T({ k: 'b', text: 'Bbb', t: 45, b: 65 }), T({ k: 'c', text: 'Ccc', t: 125, b: 145 })] });
  const b = S({ texts: [T({ k: 'a', text: 'Aaa', t: 0, b: 20 }), T({ k: 'b', text: 'Bbb', t: 54, b: 74 }), T({ k: 'c', text: 'Ccc', t: 141, b: 161 })] });
  const all = gapPairs(d, b, { all: true });
  assert.equal(all.length, 2); assert.equal(gapPairs(d, b).length, 1, 'the gate keeps only the gaps that are off');
  const rows = gapRows(d, b, 1440);
  assert.match(rows[0].off, /by 9px/, '25 -> 34 is over 8px'); assert.equal(rows[1].off, null, '60 -> 67 is within 8px');
  assert.ok(Array.isArray(partGapRows(d, b, 1440)) && Array.isArray(cardGapRows(d, b, 1440)) && Array.isArray(cardPaddingRows(d, b, 1440)));
});

test('section rows: height (24px / 10%) and the space above / under the content', () => {
  const d = S({ h: 600, texts: [T({ t: 100, b: 500 })] }); const b = S({ h: 680, texts: [T({ t: 112, b: 552 })] });
  const rows = sectionRows(d, b);
  assert.equal(rows[0].off, 'by 80px', 'over max(24px, 10%)');
  assert.match(rows[1].off, /by 12px/); assert.match(rows[2].off, /by 28px/);
});

test('cards: repeated cards must be equal (4px), padding by the gap rule, button place in its panel', () => {
  const card = (l, h) => ({ l, r: l + 300, t: 100, b: 100 + h, kind: 'shape', rad: 16 });
  const d = S({ cards: [card(80, 400), card(400, 400)], texts: [T({ k: 'one', t: 132, b: 152, l: 112, r: 300 }), T({ k: 'two', t: 132, b: 152, l: 432, r: 620 }), T({ k: 'go', text: 'Go', btn: true, t: 440, b: 470, l: 180, r: 280 })] });
  const b = S({ cards: [card(80, 400), card(400, 410)], texts: [T({ k: 'one', t: 132, b: 152, l: 112, r: 300 }), T({ k: 'two', t: 150, b: 170, l: 432, r: 620 }), T({ k: 'go', text: 'Go', btn: true, t: 440, b: 470, l: 112, r: 212 })] });
  const rows = cardRows(d, b, 1440);
  assert.match(rows.find((r) => /heights equal/.test(r.what)).off, /by 10px between them/);
  assert.ok(rows.some((r) => /padding top\/bottom/.test(r.what) && /top by 18px/.test(r.off ?? '')));
  assert.match(rows.find((r) => /button "Go" in its panel/.test(r.what)).off, /middle by 68px/);
});

test('photos: loaded file too small, corners, shadow; a design photo not on the page', () => {
  const ph = (o) => ({ l: 700, r: 1292, t: 50, b: 790, rad: 16, nw: 1600, nh: 900, bw: 592, bh: 740, fit: 'cover', dpr: 1, ...o });
  const d = S({ photos: [ph({}), ph({ t: 900, b: 1100 })], shadows: [{ l: 700, r: 1292, t: 50, b: 790, css: '0 24px 48px -12px rgba(0,0,0,.2)' }] });
  const b = S({ photos: [ph({ r: 1275, rad: 0, nw: 750, nh: 422, bw: 1315 })] });
  const rows = photoRows(d, b, 1440);
  const p = rows.find((r) => r.kind === 'photo');
  assert.match(p.off, /width by 17px/);
  // PHASE 2 (3 Dec 2026): 11px narrower is inside the owner's 16px block size tolerance (old: 8px, an OFF line)
  assert.doesNotMatch(photoRows(d, S({ photos: [ph({ r: 1281 })] }), 1440).find((r) => r.kind === 'photo').off ?? '', /width/); assert.match(p.off, /corners 0 vs 16px/); assert.match(p.off, /loaded file stretched x1\.75/); assert.match(p.off, /shadow missing/);
  assert.equal(rows.filter((r) => r.off === 'MISSING').length, 1);
  assert.match(shadowRows(d, b)[0].off, /MISSING/);
});

test('shadows pair with the card they belong to, not by reading order', () => {
  const sh = (l, t, w, h, css) => ({ l, r: l + w, t, b: t + h, css });
  const d = S({ shadows: [sh(800, 678, 448, 63, '0 30px 70px -20px rgba(0,0,0,.5)'), sh(780, 681, 493, 100, '0 24px 50px -20px rgba(0,0,0,.6)')] });
  const b = S({ shadows: [sh(780, 681, 493, 100, '0 24px 50px -20px rgba(0,0,0,.6)'), sh(770, 678, 448, 63, '0 30px 70px -20px rgba(0,0,0,.5)')] }); // the name card 30px more left: reading order flips
  assert.equal(shadowRows(d, b).every((r) => !r.off), true);
});

test('lines, links and icons: ends, colour, underline, a circle past its line', () => {
  const d = S({ lines: [{ l: 768, r: 1360, t: 200, b: 201, c: { r: 14, g: 42, b: 59, a: 0.12 } }], links: [{ k: 'read more', text: 'Read more', c: { r: 107, g: 62, b: 110, a: 1 }, ul: false, us: { kind: 'border', l: 80, r: 200, y: 20, tl: 80, cr: 200, tb: 17 } }], circles: [{ l: 1308, r: 1354, t: 180, b: 226, w: 46, h: 46 }] });
  const b = S({ lines: [{ l: 779, r: 1360, t: 200, b: 201, c: { r: 196, g: 120, b: 80, a: 1 } }], links: [{ k: 'read more', text: 'Read more', c: { r: 107, g: 62, b: 110, a: 1 }, ul: false, us: null }], circles: [{ l: 1317, r: 1363, t: 180, b: 226, w: 46, h: 46 }] });
  assert.match(lineRows(d, b, 1440)[0].off, /start by 11px/); assert.match(lineRows(d, b, 1440)[0].off, /colour/);
  assert.match(linkRows(d, b)[0].off, /underline missing/);
  assert.match(iconRows(d, b, 1440)[0].off, /place by 9px right/);
});

test('clicks: an anchor that lands inside its section and an accordion that does not close are OFF', () => {
  const a = anchorRows([{ k: 'read my story', text: 'Read My Story', id: 'story', sec: 1, top: 0 }], [{ k: 'read my story', text: 'Read My Story', id: 'story', from: 0, sec: 1, top: -228 }], [0, 1]);
  assert.match(a[0].r.off, /by 228px/); assert.equal(a[0].sec, 0);
  const c = controlRows([{ k: 'more', text: 'More', sec: 1, opens: true, closes: true, grow: 216 }], [{ k: 'more', text: 'More', sec: 1, opens: true, closes: false, grow: 261 }]);
  assert.match(c[0].r.off, /does not close again/); assert.match(c[0].r.off, /section growth by 45px/);
  const nameless = controlRows([{ k: 'read my story', text: 'Read My Story', sec: 1, opens: true, closes: true, grow: 99 }], [{ k: '', text: '', sec: 1, opens: true, closes: true, grow: 78 }], [0, 1]);
  assert.match(nameless[0].r.what, /Read My Story/); assert.match(nameless[0].r.off, /section growth by 21px/);
  const dead = controlRows([{ k: 'education', text: 'Education', sec: 3, opens: true, closes: true, grow: -300 }], []);
  assert.equal(dead[0].r.off, 'MISSING');
});

test('the sheet: OFF lines first by importance, a crop named only where a table has an OFF line', () => {
  const rows = sortRows([row('icon', 'i', 1, 2, 'by 9px'), row('text', 't', 1, 1), row('missing', 'm', 1, 0, 'MISSING')]);
  assert.deepEqual(rows.map((r) => r.what), ['m', 'i', 't']);
  const md = renderSheet({ page: 'p', url: 'u', designFile: 'f', mode: 'visitor', started: 'now', seconds: 9, widths: [1440, 390], code: { share: 8, per: [{ n: 1, pct: 8 }] }, whole: ['w.jpg'],
    blocks: [{ n: 1, label: 'Hero', width: 1440, rows, crop: 'c/s1-1440.jpg' }, { n: 1, label: 'Hero', width: 390, rows: [row('text', 't', 1, 1)] }] });
  assert.match(md, /\*\*2 OFF line\(s\)\*\* in 1 section table/); assert.match(md, /Crop: c\/s1-1440\.jpg/);
  assert.match(md, /\| m \| 1 \| 0 \| OFF MISSING \|/); assert.match(md, /at 390px: all ok/);
  assert.equal(itemSection('SPACE GAP 390px s3 "Heading": x'), 3); assert.equal(itemSection('CODE SHARE 1440px: 30%'), 0);
});

test('measureSections can give every line of every text and the text colour (the gate does not ask for it)', () => {
  const src = measureSections.toString();
  assert.match(src, /allLines = false/); assert.match(src, /t\.tc = /);
});

test('the tool knows NO client: no client id, site address or client name in its code (owner 2 Dec: "think vast")', () => {
  const code = fs.readFileSync(path.join(ROOT, 'squarespace', 'review-page.mjs'), 'utf8');
  const ids = fs.existsSync(path.join(ROOT, 'data', 'clients')) ? fs.readdirSync(path.join(ROOT, 'data', 'clients')) : [];
  const found = ids.filter((id) => id.length >= 6 && code.includes(id));
  assert.deepEqual(found, [], `client ids in review-page.mjs: ${found.join(', ')}`);
  assert.doesNotMatch(code, /[a-z0-9-]+\.squarespace\.com/i, 'no site address');
  assert.doesNotMatch(code, /https?:\/\/(?!127\.0\.0\.1)[a-z0-9.-]+\.[a-z]{2,}/i, 'no web address');
  const names = new Set();
  for (const id of ids) { try { const j = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'clients', id, 'job.json'), 'utf8')); for (const n of [j.brief?.businessName, j.name]) if (n && String(n).length >= 5) names.add(String(n)); } catch { /* a folder without a card */ } }
  const named = [...names].filter((n) => code.toLowerCase().includes(n.toLowerCase()));
  assert.deepEqual(named, [], `client names in review-page.mjs: ${named.join(', ')}`);
});
