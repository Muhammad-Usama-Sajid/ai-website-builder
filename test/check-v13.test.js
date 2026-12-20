// CHECK VERSION 13 (owner 18 Dec 2026: "the faults of my 26 orla screenshots must never happen on future sites. v12
// checks only 6 of them. Make the other 8 real blocking checks"). Each orla fault (data/clients/mz3b4958f15b/pages/
// finish/owner-look-2026-12-17/LIST.md) is a failing case here, the right design a passing one. The in-page rules run the
// real measure (real Chrome) on a small made-up page: with v12 (the old behaviour) the fault is NOT found, with v13 it is.
// The cross-width / cross-page rules are pure. No client data is read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureCall, setThinShapes, setV12, setV13 } from '../squarespace/quick-measure.mjs';
import { V13_RULES, V13_KINDS, isV13, buttonIndented, cardWordsFarIn, quoteNotCentred, roomAboveFaults, cropCutFaults, siteGapFaults } from '../squarespace/v13-rules.mjs';
import { CHECK_VERSION, JUDGES, VERSIONS } from '../squarespace/check-version.mjs';
import { FAULT_PROBLEM } from '../scripts/phase-page.mjs';

const withChrome = async (width, fn) => { const b = await chromium.launch({ channel: 'chrome', headless: true }); try { const p = await (await b.newContext({ viewport: { width, height: 900 } })).newPage(); return await fn(p); } finally { await b.close(); } };
const blk = (id, style, inner) => `<div class="fe-block fe-block-${id}" style="position:absolute;${style}">${inner}</div>`;
const page = (blocks, h = 900) => `<body style="margin:0"><section data-section-id="s1" style="position:relative;height:${h}px">${blocks}</section></body>`;
const shape = (id, x, y, w, h) => blk(id, `left:${x}px;top:${y}px;width:${w}px;height:${h}px`, `<div class="sqs-shape-block-outer-container" style="width:100%;height:100%"><svg class="sqs-shape" width="${w}" height="${h}" style="display:block"><rect width="${w}" height="${h}" fill="#f1e5d8"/></svg></div>`);
const IMG = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#c1081b"/></svg>')}`;
const pic = (id, x, y, w, h) => blk(id, `left:${x}px;top:${y}px;width:${w}px;height:${h}px`, `<img src="${IMG}" style="display:block;width:100%;height:100%;object-fit:cover">`);
const text = (id, x, y, w, inner, css = '') => blk(id, `left:${x}px;top:${y}px;width:${w}px`, `<p style="margin:0;font:18px/30px Georgia;${css}">${inner}</p>`);
const btn = (id, kind, words, style, a = '') => blk(id, style, `<div class="sqs-block-button-container"><a class="sqs-block-button-element--small sqs-button-element--${kind}" href="#x" style="display:inline-block;font:500 15px/17px Arial;letter-spacing:2px;text-transform:uppercase;${kind === 'primary' ? 'background:#c1081b;color:#fff;padding:17px 30px' : 'color:#c1081b;padding:0 0 4px;border-bottom:1px solid #c1081b'};${a}">${words}</a></div>`);
const faults = async (p, html, v13) => { setThinShapes(true); setV12(true); setV13(v13); try { await p.setContent(html); await p.waitForTimeout(50); return (await p.evaluate(measureCall({ watch: [], cards: [] }))).faults; } finally { setV13(false); setV12(false); setThinShapes(false); } };
const kinds = (fs, re) => fs.filter((f) => re.test(f.type));

test('v13 is the tool\'s check version, judges v8-v13 sites, has its fingerprint row and the 8 rules', () => {
  assert.ok(CHECK_VERSION >= 13); assert.deepEqual(JUDGES.slice(0, 6), [8, 9, 10, 11, 12, 13]); assert.ok(isV13(13) && !isV13(12));
  assert.match(VERSIONS[13], /^[0-9a-f]{12}$/); assert.equal(V13_RULES.length, 8);
  for (const k of ['pic-cut', 'button-indent', 'card-inset', 'room-above', 'form-gap', 'quote-align', 'site-gap']) { assert.ok(V13_KINDS.test(k), k); assert.ok(FAULT_PROBLEM[k], `${k} has a problem word`); }
});

test('CUT PICTURE (real Chrome, phone; orla In Sync yarn ball): a picture past the page edge or touching one edge is found with v13; inside or full width is fine', async () => {
  await withChrome(390, async (p) => {
    const past = page(pic('y1', -40, 40, 300, 200));
    assert.deepEqual(kinds(await faults(p, past, false), /pic-cut/), [], 'v12 (old): never measured');
    const f = kinds(await faults(p, past, true), /pic-cut/); assert.equal(f.length, 1, JSON.stringify(f)); assert.match(f[0].text, /40px past the page's left edge/);
    assert.equal(kinds(await faults(p, page(pic('y2', 0, 40, 300, 200)), true), /pic-cut/).length, 1, 'touching the left edge only');
    assert.deepEqual(kinds(await faults(p, page(pic('y3', 20, 40, 350, 200)), true), /pic-cut/), [], 'inside the page margins');
    assert.deepEqual(kinds(await faults(p, page(pic('y4', 0, 40, 390, 200)), true), /pic-cut/), [], 'the full page width (a bleed photo)');
  });
});

test('CUT PICTURE, the crop (pure; orla The Book phone: the book over the watch cut at its sides): phone crop vs the computer', () => {
  const at = (W, H, L) => ({ id: 'b', src: 'book.jpg', W, H, L, T: 0, nw: 1500, nh: 1000, cL: 0, cR: 1440, cT: 0, cB: 9000 });
  const cut = cropCutFaults({ 1440: { pics: [at(500, 333, 100)] }, 390: { pics: [{ ...at(350, 400, 20), cR: 390 }] } });
  assert.equal(cut.length, 1); assert.equal(cut[0].w, 390); assert.match(cut[0].text, /cuts 42% of the picture \(its sides\)/);
  assert.deepEqual(cropCutFaults({ 1440: { pics: [at(500, 333, 100)] }, 390: { pics: [{ ...at(350, 233, 20), cR: 390 }] } }), [], 'the phone shows it whole');
  assert.deepEqual(cropCutFaults({ 1440: { pics: [at(500, 800, 100)] }, 390: { pics: [{ ...at(350, 400, 20), cR: 390 }] } }), [], 'the computer crops it too (the design)');
});

test('BUTTON INDENT (real Chrome; orla The Book hero: text x60, buttons x111): found with v13; level, or under list bullets, is fine', async () => {
  await withChrome(1440, async (p) => {
    const at = (x) => page(text('t1', 60, 40, 600, 'What if there is more to coincidence than meets the eye?') + btn('k1', 'primary', 'Keep me updated', `left:${x}px;top:130px`) + btn('k2', 'tertiary', 'About the book', `left:${x + 300}px;top:147px`));
    assert.deepEqual(kinds(await faults(p, at(111), false), /button-indent/), [], 'v12 (old)');
    const f = kinds(await faults(p, at(111), true), /button-indent/); assert.equal(f.length, 1, JSON.stringify(f)); assert.match(f[0].text, /KEEP ME UPDATED|Keep me updated/i); assert.equal(f[0].px, 51);
    assert.deepEqual(kinds(await faults(p, at(60), true), /button-indent/), [], 'the button starts where the words start');
    const list = page(blk('l1', 'left:113px;top:40px;width:600px', '<ul style="margin:0;padding-left:29px;font:18px/30px Georgia"><li>Synchronicity and meaningful coincidences</li><li>Awareness and intuition</li></ul>') + btn('r1', 'tertiary', 'Read the journal', 'left:113px;top:130px'));
    assert.deepEqual(kinds(await faults(p, list, true), /button-indent/), [], 'orla In Sync: under a list the button lines up with the bullets');
    assert.deepEqual(kinds(await faults(p, page(text('t2', 60, 40, 600, 'Centred words', 'text-align:center') + btn('c1', 'primary', 'Go', 'left:300px;top:130px')), true), /button-indent/), [], 'centred words: no left edge to keep');
  });
});

test('CARD WORDS FAR IN (real Chrome, phone; orla Home cards 44-60px, the design 26px): found with v13; the design inset is fine', async () => {
  await withChrome(390, async (p) => {
    const card = (x) => page(shape('c1', 20, 40, 350, 420) + pic('c2', 20, 40, 350, 200) + text('c3', x, 270, 370 - x - 20, 'Stories of Synchronicity'));
    assert.deepEqual(kinds(await faults(p, card(64), false), /card-inset/), [], 'v12 (old)');
    const f = kinds(await faults(p, card(64), true), /card-inset/); assert.equal(f.length, 1, JSON.stringify(f)); assert.equal(f[0].px, 44);
    assert.deepEqual(kinds(await faults(p, card(46), true), /card-inset/), [], 'the design: 26px in');
  });
  assert.ok(cardWordsFarIn(44, true) && !cardWordsFarIn(26, true) && !cardWordsFarIn(44, false) && cardWordsFarIn(70, false));
});

test('LINK UNDERLINE COLOUR (real Chrome; orla Home phone: one card link underline dark, the others red): a style-mismatch with v13 only', async () => {
  await withChrome(1440, async (p) => {
    const html = page(btn('u1', 'tertiary', 'Explore the stories', 'left:40px;top:40px') + btn('u2', 'tertiary', 'Read the journal', 'left:440px;top:40px') + btn('u3', 'tertiary', 'Keep me informed', 'left:840px;top:40px', 'border-bottom-color:#222'));
    assert.deepEqual(kinds(await faults(p, html, false), /style-mismatch/), [], 'v12 (old): font, size and Scale alike');
    const m = kinds(await faults(p, html, true), /style-mismatch/); assert.equal(m.length, 1, JSON.stringify(m)); assert.match(m[0].text, /Keep me informed/i);
    const same = page(btn('u1', 'tertiary', 'Explore the stories', 'left:40px;top:40px') + btn('u2', 'tertiary', 'Read the journal', 'left:440px;top:40px'));
    assert.deepEqual(kinds(await faults(p, same, true), /style-mismatch/), [], 'all underlines red');
  });
});

// rooms as the try on orla printed them: s<n><t|i><p|c|o|f>:<px>
const rooms = (s) => s.trim().split(/\s+/).map((x) => { const m = /^s(\d)([tib])([pcof]):(\d+)$/.exec(x); return { sid: `s${m[1]}`, n: +m[1], at: m[2] === 't' ? 'top' : 'inside', kind: { p: 'picture', c: 'card', o: 'other', f: 'form' }[m[3]], px: +m[4] }; });
test('ROOM ABOVE (pure; orla About phone ~140px above the quote cards, The Book phone ~140px before the book picture)', () => {
  const aboutNow = 's1to:70 s1ip:36 s1io:16 s1io:43 s1ic:48 s2tc:70 s2io:46 s2ic:46 s2ic:11 s2io:13 s3to:70 s3ip:32 s4to:70 s4io:43 s4ic:47 s4ic:11 s5to:74 s5io:16 s5io:58 s5ip:13';
  assert.deepEqual(roomAboveFaults(rooms(aboutNow)), [], 'orla About at 390 now: nothing far over');
  const got = roomAboveFaults(rooms(aboutNow.replace('s2ic:46', 's2ic:140')));
  assert.deepEqual(got.map((r) => [r.n, r.kind, r.px, r.usual]), [[2, 'card', 140, 36]]);
  const book = roomAboveFaults(rooms('s1to:70 s1ip:36 s1io:16 s1io:40 s1io:15 s1ip:51 s2tp:70 s2io:81 s3to:70 s3io:59 s3ip:140 s4to:74 s4io:28'));
  assert.deepEqual(book.map((r) => [r.n, r.kind]), [[3, 'picture']]);
  assert.deepEqual(roomAboveFaults(rooms('s1tp:118 s2tp:118 s3tp:118 s4tp:300')).map((r) => r.n), [4], 'a section top far over');
  assert.deepEqual(roomAboveFaults(rooms('s1to:200 s2tp:300')), [], 'under 3 rooms: no usual');
  assert.deepEqual(roomAboveFaults([...rooms('s1io:20 s2io:20 s3io:20'), { sid: 's4', n: 4, at: 'inside', kind: 'picture', px: 300, photo: true }]), [], 'a background-photo section does not count');
});

test('FORM GAP (real Chrome, phone; orla In Sync ~120px from the words to the first field): found with v13; the usual gap and a form on its own card are fine', async () => {
  await withChrome(390, async (p) => {
    const words = [40, 90, 140, 190].map((y, i) => text(`w${i}`, 20, y, 350, `Line ${i + 1} of the words`)).join('');
    const form = (y) => blk('f1', `left:20px;top:${y}px;width:350px`, '<form><input type="text" style="display:block;width:340px;height:40px;margin:0"><button type="submit" style="margin-top:12px;font:15px Arial">Join the journey</button></form>');
    const far = page(words + form(340));
    assert.deepEqual(kinds(await faults(p, far, false), /form-gap/), [], 'v12 (old)');
    const f = kinds(await faults(p, far, true), /form-gap/); assert.equal(f.length, 1, JSON.stringify(f)); assert.ok(f[0].px >= 115 && f[0].px <= 130, String(f[0].px)); // from the words' drawn bottom
    assert.deepEqual(kinds(await faults(p, page(words + form(244)), true), /form-gap/), [], 'the usual gap');
    const own = page(text('h1', 20, 40, 350, 'Get to know me') + shape('ln', 20, 140, 350, 1) + shape('fc', 20, 200, 350, 200) + blk('f2', 'left:40px;top:240px;width:300px', '<form><input type="text" style="display:block;width:290px;height:40px;margin:0"><button type="submit" style="margin-top:12px;font:15px Arial">Join the journey</button></form>'));
    assert.deepEqual(kinds(await faults(p, own, true), /form-gap/), [], 'orla Home: the form on its own card, the words above the card are another part');
  });
});

test('QUOTE CARD (real Chrome, phone; orla About: "Some have been wonderfully amusing." set left on its card)', async () => {
  await withChrome(390, async (p) => {
    const card = (al) => page(shape('q1', 20, 40, 350, 130) + blk('q2', 'left:60px;top:80px;width:270px', `<h4 style="margin:0;font:22px/30px Georgia;text-align:${al}">Some have been wonderfully amusing.</h4>`));
    assert.deepEqual(kinds(await faults(p, card('left'), false), /quote-align/), [], 'v12 (old)');
    assert.equal(kinds(await faults(p, card('left'), true), /quote-align/).length, 1);
    assert.deepEqual(kinds(await faults(p, card('center'), true), /quote-align/), [], 'centred, as a quote card');
    const info = page(shape('q1', 20, 40, 350, 200) + text('q2', 50, 70, 290, 'Sessions are online, Monday to Friday, and every first call is free of charge for you.') + btn('q3', 'primary', 'Book', 'left:50px;top:180px'));
    assert.deepEqual(kinds(await faults(p, info, true), /quote-align/), [], 'a card with words and a button is no quote card');
  });
  assert.ok(quoteNotCentred({ quote: true, alone: true, lines: 2, align: 'start' }) && !quoteNotCentred({ quote: true, alone: true, lines: 4, align: 'left' }) && !quoteNotCentred({ quote: false, alone: true, lines: 1, align: 'left' }));
});

test('SITE USUAL (pure; orla In Sync phone: 26px between a button and a link, the other pages 35-50px)', () => {
  const pair = (px) => [{ a: 'Share your story', c: 'Explore the stories', px }];
  assert.deepEqual(siteGapFaults(pair(26), [35, 42, 50]).map((r) => [r.px, r.usual]), [[26, 42]]);
  assert.deepEqual(siteGapFaults(pair(38), [35, 42, 50]), [], 'near the usual');
  assert.deepEqual(siteGapFaults(pair(26), [35, 50]), [], 'under 3 gaps on the other pages: no usual');
  assert.deepEqual(siteGapFaults(pair(11), [11, 15, 15]), [], 'orla now: 11px where the usual is 15px (under 8px less)');
  assert.ok(buttonIndented(51) && buttonIndented(-28) && !buttonIndented(8));
});
