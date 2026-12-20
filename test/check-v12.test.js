// CHECK VERSION 12 (owner 17 Dec 2026, his look review of 26 screenshots: "these kind of faults never happens again").
// Each fault he showed passed the v11 look check. Every test here runs the real in-page measure (real Chrome) on a small
// made-up page: with v11 (the old behaviour) the fault is NOT found, with v12 it is. No client data is read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureCall, setThinShapes, setV12 } from '../squarespace/quick-measure.mjs';
import { bottomRoomFaults, buttonStackTight, buttonsNotLevel, isV12 } from '../squarespace/v12-rules.mjs';
import { breakOnlyAt1000, v11LookFilter } from '../squarespace/v11-rules.mjs';
import { CHECK_VERSION, JUDGES } from '../squarespace/check-version.mjs';

const withChrome = async (width, fn) => { const b = await chromium.launch({ channel: 'chrome', headless: true }); try { const p = await (await b.newContext({ viewport: { width, height: 900 } })).newPage(); return await fn(p); } finally { await b.close(); } };
const blk = (id, style, inner) => `<div class="fe-block fe-block-${id}" style="position:absolute;${style}">${inner}</div>`;
const page = (blocks, h = 700) => `<body style="margin:0"><section data-section-id="s1" style="position:relative;height:${h}px">${blocks}</section></body>`;
const line = (id, x, y, w = 100) => blk(id, `left:${x}px;top:${y}px;width:${w}px;height:1px`, `<div class="sqs-shape-block-outer-container" style="width:100%;height:100%"><svg class="sqs-shape" width="${w}" height="1" style="display:block"><rect width="${w}" height="1" fill="#c1081b"/></svg></div>`);
const label = (id, x, y, words) => blk(id, `left:${x}px;top:${y}px;width:300px`, `<pre style="margin:0;font:500 20px/24px Georgia;letter-spacing:4px;white-space:nowrap">${words}</pre>`);
const btn = (id, kind, words, style, wrap = '') => blk(id, style, `<div class="sqs-block-button-container"${wrap ? ` style="${wrap}"` : ''}><a class="sqs-block-button-element--small sqs-button-element--${kind}" href="#x" style="display:inline-block;font:500 15px/17px Arial;letter-spacing:2px;text-transform:uppercase;${kind === 'primary' ? 'background:#c1081b;color:#fff;padding:17px 30px' : 'color:#c1081b;padding:0 0 4px;border-bottom:1px solid #c1081b'}">${words}</a></div>`);
const faults = async (p, html, v12) => { setThinShapes(true); setV12(v12); try { await p.setContent(html); return (await p.evaluate(measureCall({ watch: [], cards: [] }))).faults; } finally { setV12(false); setThinShapes(false); } };
const kinds = (fs, re) => fs.filter((f) => re.test(f.type));

test('v12 is judged by the tool (v13 since 18 Dec 2026, test/check-v13.test.js) with v8-v11 sites', () => {
  assert.ok(CHECK_VERSION >= 12); assert.deepEqual(JUDGES.slice(0, 5), [8, 9, 10, 11, 12]); assert.ok(isV12(12) && !isV12(11));
});

test('LINE ON TEXT (real Chrome): a 1px label line over the label\'s words is found with v12; v11 never saw it; a line after the words is fine', async () => {
  await withChrome(1000, async (p) => {
    const over = page(label('lab', 40, 40, 'ABOUT THE BOOK') + line('ln', 150, 52));
    assert.deepEqual(kinds(await faults(p, over, false), /line-on-text/), [], 'v11 (old): a 1px block was skipped, the line was never measured');
    const found = kinds(await faults(p, over, true), /line-on-text/);
    assert.equal(found.length, 1, JSON.stringify(found)); assert.match(found[0].text, /ABOUT THE BOOK/);
    const after = page(label('lab', 40, 40, 'THE BOOK') + line('ln', 260, 52));
    assert.deepEqual(kinds(await faults(p, after, true), /line-on-text/), [], 'a line 18px+ after the words is the design');
  });
});

test('DRAWN SIZE (real Chrome): a link drawn smaller by a Scale is a style-mismatch with v12; v11 compared font sizes only', async () => {
  await withChrome(1440, async (p) => {
    const html = page(btn('a1', 'tertiary', 'Explore the stories', 'left:40px;top:40px') + btn('a2', 'tertiary', 'Read the journal', 'left:440px;top:40px') + btn('a3', 'tertiary', 'Keep me informed', 'left:840px;top:40px', 'transform:scale(0.9);transform-origin:left top'));
    assert.deepEqual(kinds(await faults(p, html, false), /style-mismatch/), [], 'v11 (old): the same font size passed');
    const m = kinds(await faults(p, html, true), /style-mismatch/);
    assert.equal(m.length, 1, JSON.stringify(m)); assert.match(m[0].text, /Keep me informed.*Scale 0\.90/i);
  });
});

test('BUTTON STACK (real Chrome, phone): a link 4px under a button is found with v12; 20px is fine; v11 had no such rule', async () => {
  await withChrome(390, async (p) => {
    const at = (gap) => page(btn('b1', 'primary', 'Share your story', 'left:40px;top:40px') + btn('b2', 'tertiary', 'Explore the stories', `left:40px;top:${40 + 51 + gap}px`));
    assert.deepEqual(kinds(await faults(p, at(4), false), /button-stack/), [], 'v11 (old)');
    assert.equal(kinds(await faults(p, at(4), true), /button-stack/).length, 1);
    assert.deepEqual(kinds(await faults(p, at(20), true), /button-stack/), []);
  });
});

test('BUTTON LEVEL (real Chrome, computer): a link beside a button with its words 17px higher is found with v12; level is fine', async () => {
  await withChrome(1440, async (p) => {
    const at = (y) => page(btn('c1', 'primary', 'Share your story', 'left:40px;top:40px') + btn('c2', 'tertiary', 'Explore the stories', `left:420px;top:${y}px`));
    assert.deepEqual(kinds(await faults(p, at(40), false), /button-level/), [], 'v11 (old)');
    assert.equal(kinds(await faults(p, at(40), true), /button-level/).length, 1, 'words 17px apart in height');
    assert.deepEqual(kinds(await faults(p, at(57), true), /button-level/), [], 'words level');
  });
});

test('BOTTOM ROOM (pure): a section with far more room under its last part than the page\'s usual is found', () => {
  const b = (px, n, photo = false) => ({ sid: `s${n}`, n, px, photo });
  const got = bottomRoomFaults([b(0, 1), b(87, 2), b(165, 3), b(86, 4), b(118, 5)]); // orla In Sync at 1440
  assert.deepEqual(got.map((r) => [r.n, r.usual]), [[3, 87]]);
  assert.deepEqual(bottomRoomFaults([b(118, 1), b(79, 2), b(79, 3), b(118, 4)]), [], 'orla About: nothing far over');
  assert.deepEqual(bottomRoomFaults([b(80, 1), b(300, 2)]), [], 'under 3 sections with room: no usual room');
  assert.deepEqual(bottomRoomFaults([b(80, 1), b(90, 2), b(85, 3), b(400, 4, true)]), [], 'a background-photo section does not count');
  assert.ok(buttonStackTight(8) && !buttonStackTight(11) && buttonsNotLevel(12.5) && !buttonsNotLevel(0.5));
});

test('AT 1000 (pure): v12 keeps overlaps and lines on words at 1000; v11 keeps only line breaks', () => {
  const m = () => ({ 1000: { faults: [{ type: 'overlap' }, { type: 'line-on-text' }, { type: 'one-word-line' }, { type: 'box-edge' }] } });
  assert.deepEqual(breakOnlyAt1000(m())[1000].faults.map((f) => f.type), ['one-word-line'], 'v11 as before');
  assert.deepEqual(breakOnlyAt1000(m(), { v12: true })[1000].faults.map((f) => f.type), ['overlap', 'line-on-text', 'one-word-line']);
  const items = ['LOOK 1000px line-on-text 45px "ABOUT THE BOOK" x (line)', 'LOOK 1000px box-edge 3px "x"', 'LOOK 1000px one-word-line 1px "y"'];
  assert.deepEqual(v11LookFilter(items, { version: 11 }), [items[2]]);
  assert.deepEqual(v11LookFilter(items, { version: 12 }), [items[0], items[2]]);
});
