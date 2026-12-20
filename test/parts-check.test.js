// parts-check.mjs: a built page that lacks a part of the design FAILS (30 Nov 2026, Harbor Health Home "passed" the
// position checks with its addresses, green band, label colours and square icons missing).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compareParts, gatePassed, gateFile } from '../squarespace/parts-check.mjs';
import { CHECK_VERSION, startSite } from '../squarespace/check-version.mjs';

const c = (r, g, b) => ({ r, g, b, a: 1 });
const design = {
  height: 1000,
  pictures: [{ y: 100, w: 300, h: 200, src: 'a.jpg' }, { y: 400, w: 300, h: 200, src: 'b.jpg' }],
  icons: [{ y: 50, w: 24, h: 24 }, { y: 60, w: 24, h: 24 }],
  texts: [
    { y: 10, text: 'Three pathways', color: c(191, 96, 46) },
    { y: 600, text: 'Sola Salon Studios 650 Bald Hill Road', color: c(83, 99, 107) },
    { y: 700, text: 'Aesthetics & Hair', color: c(255, 255, 255) },
    { y: 900, text: 'Aesthetics & Hair', color: c(83, 99, 107) },
  ],
  boxes: [{ y: 800, w: 1280, h: 180, kind: 'solid', color: c(47, 107, 92) }],
};

test('a complete built page passes', () => {
  const built = JSON.parse(JSON.stringify(design));
  assert.deepEqual(compareParts(design, built), []);
});

test('missing picture, icon, text, coloured box and a wrong label colour all fail', () => {
  const built = {
    height: 1000,
    pictures: [design.pictures[0]],
    icons: [{ y: 50, w: 30, h: 66 }],
    texts: [{ y: 10, text: 'Three pathways', color: c(14, 42, 59) }, design.texts[2], design.texts[3]],
    boxes: [{ y: 800, w: 1280, h: 180, kind: 'solid', color: c(236, 238, 233) }],
  };
  const f = compareParts(design, built).join('\n');
  assert.match(f, /PICTURES: the design has 2, the built page 1/);
  assert.match(f, /ICONS: the design has 2, the built page 1/);
  assert.match(f, /ICONS SQUEEZED/);
  assert.match(f, /TEXT MISSING .*Sola Salon Studios/);
  assert.match(f, /COLOURED BOX MISSING/);
  assert.match(f, /TEXT COLOUR .*Three pathways/);
});

test('a built page much taller than the design (empty space) fails', () => {
  const built = { ...JSON.parse(JSON.stringify(design)), height: 1370 };
  assert.match(compareParts(design, built).join('\n'), /PAGE TOO TALL: 1370px built vs 1000px design \(\+37%\)/);
  assert.equal(compareParts(design, { ...JSON.parse(JSON.stringify(design)), height: 1150 }).length, 0);
});

test('repeated words are matched by their place on the page, not the first one found', () => {
  const built = JSON.parse(JSON.stringify(design));
  assert.equal(compareParts(design, built).filter((x) => x.includes('Aesthetics')).length, 0);
});

test('a page is done only after a passed check AND a later signed look', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'gate-'));
  const f = gateFile('c1', 'home', data); fs.mkdirSync(path.dirname(f), { recursive: true });
  const t0 = '2026-11-30T10:00:00.000Z';
  fs.writeFileSync(f, JSON.stringify({ passed: false, checkedAt: t0, signedAt: '2026-11-30T11:00:00.000Z' }));
  assert.equal(gatePassed('c1', 'home', { data }), false);
  fs.writeFileSync(f, JSON.stringify({ passed: true, checkedAt: t0 }));
  assert.equal(gatePassed('c1', 'home', { data }), false);
  fs.writeFileSync(f, JSON.stringify({ passed: true, checkedAt: t0, signedAt: '2026-11-30T09:00:00.000Z' }));
  assert.equal(gatePassed('c1', 'home', { data }), false);
  fs.writeFileSync(f, JSON.stringify({ passed: true, checkedAt: t0, signedAt: '2026-11-30T11:00:00.000Z' }));
  // 1 Dec 2026: a signed parts check is NOT enough any more - the page also needs a clean finish check with a look
  assert.equal(gatePassed('c1', 'home', { data }), false);
  const fin = path.join(data, 'clients', 'c1', 'pages', 'finish', 'home.json'); fs.mkdirSync(path.dirname(fin), { recursive: true });
  fs.writeFileSync(fin, JSON.stringify({ open: [], steps: [{ name: 'look', ran: true }], checkVersion: CHECK_VERSION, checkedAt: t0, lookedAt: '2026-11-30T10:30:00.000Z' }));
  // PHASE 2 (3 Dec 2026): without the site's stored check version the finish report does not count
  assert.equal(gatePassed('c1', 'home', { data }), false);
  startSite('c1', { data });
  assert.equal(gatePassed('c1', 'home', { data }), true);
  assert.equal(gatePassed('c1', 'about', { data }), false);
});

test('a difference waiting for an open owner question is ACCEPTED (and still listed); one without a question is not', async () => {
  const { splitAccepted } = await import('../squarespace/parts-check.mjs');
  const faults = ['PAGE TOO TALL: 8233px built vs 5696px design (+45%): empty space or spread-out sections', 'BUTTON SHAPE x'];
  const r = splitAccepted(faults, [{ match: '^PAGE TOO TALL', question: 'CLIENT-QUESTIONS 30 Nov #3', default: 'stacked' }, { match: 'BUTTON SHAPE' }]);
  assert.equal(r.open.length, 1);
  assert.match(r.open[0], /BUTTON SHAPE/);
  assert.match(r.ok[0], /ACCEPTED while CLIENT-QUESTIONS 30 Nov #3 is open/);
  // PHASE 2 (3 Dec 2026): a WRONG COLOUR or a MISSING text is always-fail (ALWAYS_FAIL): an open question no longer
  // hides it (old: the TEXT COLOUR fault was accepted while the question was open)
  const af = ['TEXT COLOUR (design y=5) "Explore Research & Education": design rgb(106,61,111), built rgb(191,96,46)', 'TEXT MISSING (design y=9): "Hip"'];
  assert.deepEqual(splitAccepted(af, [{ match: '.*', question: 'CLIENT-QUESTIONS 30 Nov #3', default: 'copper' }]).open, af);
});

test('when a text appears twice in the design but once alone on the page, it is not paired with a copy far away', async () => {
  const { twinOf } = await import('../squarespace/parts-check.mjs');
  const c = (r, g, b) => ({ r, g, b, a: 1 });
  const design = { height: 1000, texts: [{ y: 470, text: 'Dual Board-Certified', color: c(168, 187, 166) }, { y: 900, text: 'Dual Board-Certified', color: c(83, 99, 107) }] };
  const built = { height: 1000, texts: [{ y: 480, text: 'Dual Board-Certified', color: c(168, 187, 166) }] };
  assert.equal(twinOf(design.texts[1], design, built), null);
  assert.equal(twinOf(design.texts[0], design, built), built.texts[0]);
});

test('an accepted rule with a page holds only for that page (a page-wide fault is never accepted for every page)', async () => {
  const { splitAccepted } = await import('../squarespace/parts-check.mjs');
  const faults = ['PAGE TOO TALL: 8233px built vs 5696px design (+45%): empty space or spread-out sections'];
  const rule = [{ match: '^PAGE TOO TALL', page: 'healthy-aging', question: 'CLIENT-QUESTIONS 30 Nov #5', default: 'stacked' }];
  assert.equal(splitAccepted(faults, rule, 'healthy-aging').open.length, 0);
  assert.equal(splitAccepted(faults, rule, 'home').open.length, 1);
});

test('a text shown twice nearby (white card title + navy panel heading) is paired with the copy in the design colour', async () => {
  const { twinOf } = await import('../squarespace/parts-check.mjs');
  const c = (r, g, b) => ({ r, g, b, a: 1 });
  const design = { height: 1000, texts: [{ y: 500, text: 'Neurodevelopmental Research', color: c(255, 255, 255) }] };
  const built = { height: 1000, texts: [{ y: 505, text: 'Neurodevelopmental Research', color: c(14, 42, 59) }, { y: 470, text: 'Neurodevelopmental Research', color: c(255, 255, 255) }] };
  assert.deepEqual(twinOf(design.texts[0], design, built).color, c(255, 255, 255));
  // no copy in the design colour nearby: the closest copy is still the twin (so a real wrong colour is reported)
  const built2 = { height: 1000, texts: [{ y: 505, text: 'Neurodevelopmental Research', color: c(14, 42, 59) }, { y: 900, text: 'Neurodevelopmental Research', color: c(255, 255, 255) }] };
  assert.deepEqual(twinOf(design.texts[0], design, built2).color, c(14, 42, 59));
});

test('a text lying under a picture or shape on a higher layer is a fault (TEXT HIDDEN)', async () => {
  const { compareParts } = await import('../squarespace/parts-check.mjs');
  const base = { height: 1000, pictures: [], icons: [], texts: [], boxes: [] };
  const f = compareParts(base, { ...base, hidden: [{ y: 400, text: 'What the research says' }] });
  assert.ok(f.some((x) => /^TEXT HIDDEN .*What the research says/.test(x)), f.join('\n'));
  assert.deepEqual(compareParts(base, base), []);
});

test('a picture block that shows nothing (broken library item) fails, even when the count matches', () => {
  // 30 Nov 2026, Lumo's New Menu: 4 picture blocks pointed at library items that never load; the old check counted them
  const built = JSON.parse(JSON.stringify(design));
  built.pictures[1].broken = true;
  const f = compareParts(design, built);
  assert.ok(f.some((x) => x.startsWith('PICTURES NOT LOADING: 1')), f.join('\n'));
  assert.ok(f.some((x) => x.startsWith('PICTURES: the design has 2, the built page 1')), f.join('\n'));
});

test('a heading whose design copy skips its inner span words is not "missing" (Lumo\'s, 30 Nov)', () => {
  const d = JSON.parse(JSON.stringify(design)); d.texts.push({ y: 950, text: 'Not your matcha.', color: c(92, 8, 0) });
  const built = JSON.parse(JSON.stringify(design)); built.texts.push({ y: 950, text: 'NOT YOUR', color: c(92, 8, 0) }, { y: 950, text: 'ORDINARY', color: c(126, 159, 62) }, { y: 950, text: 'MATCHA.', color: c(92, 8, 0) });
  assert.ok(!compareParts(d, built).some((f) => f.includes('TEXT MISSING')), compareParts(d, built).join('\n'));
  const gone = JSON.parse(JSON.stringify(design));
  assert.ok(compareParts(d, gone).some((f) => f.includes('TEXT MISSING') && f.includes('Not your matcha')), 'a really missing text must still fail');
});

// 1 Dec 2026 (owner, Harbor Health Home next to its design: "the little detailing is completely ignored"): labels not
// in capitals, texts too big with tight lines, the copper lines under headings and the button arrows missing - all of
// it passed the parts check before.
test('the small details are faults: capitals, size, line height, letter spacing, short lines, button arrows', async () => {
  const { styleFaults } = await import('../squarespace/parts-check.mjs');
  const st = (o) => ({ size: 16, upper: false, italic: false, font: 'inter', ls: 0, lh: 1.6, ...o });
  const long = 'A personalized program that combines advanced testing, targeted nutrition and support.';
  const d = { height: 1000, arrows: [{ y: 300, w: 14, h: 14, ctx: 'Book a Consultation' }, { y: 500, w: 14, h: 14, ctx: 'Book Warwick' }],
    rules: [{ y: 120, x: 40, w: 84, h: 2, color: c(191, 96, 46) }, { y: 620, x: 40, w: 84, h: 2, color: c(191, 96, 46) }],
    texts: [{ y: 100, text: 'Three pathways', color: c(191, 96, 46), st: st({ size: 13, upper: true, ls: 3.6 }) },
      { y: 200, text: long, color: c(29, 46, 56), st: st({ size: 23, font: 'playfair display', lh: 1.55 }) },
      { y: 400, text: 'Welcoming clients from East Greenwich', color: c(83, 99, 107), st: st({ size: 14, italic: true, font: 'playfair display' }) },
      { y: 700, text: 'Find your path to care', color: c(29, 46, 56), st: st({ size: 44, font: 'playfair display', lh: 1.15 }) }] };
  const same = structuredClone(d);
  assert.deepEqual(styleFaults(d, same), []);
  const b = structuredClone(d);
  b.texts[0].st = st({ size: 13, upper: false, ls: 0.5 }); // sentence case, spacing lost
  b.texts[1].st = st({ size: 23, font: 'playfair display', lh: 1.2 }); // tight lines
  b.texts[2].st = st({ size: 24, italic: true, font: 'playfair display' }); // far too big
  b.rules = [{ y: 130, x: 40, w: 84, h: 2, color: c(14, 42, 59) }]; // a navy line, no copper one
  b.arrows = [];
  const f = styleFaults(d, b);
  const has = (re) => assert.ok(f.some((x) => re.test(x)), `${re} not in:\n${f.join('\n')}`);
  has(/^TEXT STYLE capitals: 1 text\(s\) are CAPITALS in the design.*Three pathways/);
  has(/^TEXT STYLE spacing: 1 text/);
  has(/^TEXT STYLE tight: 1 text.*1\.55 -> 1\.2/);
  has(/^TEXT STYLE big: 1 text.*14px -> 24px/);
  has(/^SHORT LINES: the design has 2 short line\(s\) in rgb\(191,96,46\).*the built page 0/);
  has(/^BUTTON ARROWS: the design has 2 .* the built page 0/);
  assert.equal(f.length, 6, f.join('\n'));
  // an arrow typed as a character counts; a small size change does not
  b.arrows = []; b.texts.push({ y: 301, text: 'Book a Consultation →', color: c(255, 255, 255), st: st({}) }, { y: 501, text: 'Book Warwick →', color: c(0, 0, 0), st: st({}) });
  b.texts[2].st.size = 15; // 1px (1 Dec 2026: 14 -> 16 is now a fault, see the next test)
  const g = styleFaults(d, b);
  assert.ok(!g.some((x) => /BUTTON ARROWS|TEXT STYLE big/.test(x)), g.join('\n'));
  // old inventories without styles (saved gate files) never crash
  assert.deepEqual(styleFaults({ height: 1, texts: [{ y: 1, text: 'Hello there world', color: c(0, 0, 0) }] }, { height: 1, texts: [{ y: 1, text: 'Hello there world', color: c(0, 0, 0) }] }), []);
});

// 1 Dec 2026 (owner, Home next to its design: "the icons are also not the same"): enough icons were there, so the
// count passed - but they were other drawings, in another colour, on tinted circles.
test('an icon must be the DESIGN\'S icon: same drawing, colour and badge (the count alone is not enough)', async () => {
  const { styleFaults } = await import('../squarespace/parts-check.mjs');
  const white = { fill: c(255, 255, 255), line: null, round: true };
  const d = { height: 1000, texts: [], icons: [
    { y: 100, w: 22, h: 22, ctx: '', sig: 'svg:2:80:111', color: c(191, 96, 46), bg: white },
    { y: 200, w: 22, h: 22, ctx: '', sig: 'svg:3:95:222', color: c(191, 96, 46), bg: white },
    { y: 300, w: 28, h: 28, ctx: '', sig: 'svg:1:40:333', color: c(168, 187, 166), bg: { fill: null, line: c(168, 187, 166), round: true } }] };
  assert.deepEqual(styleFaults(d, structuredClone(d)), []);
  const b = structuredClone(d);
  b.icons[0].sig = 'svg:1:60:999'; // a generic heart where the design has a sprout
  b.icons[1].color = c(255, 255, 255); // right drawing, wrong colour
  b.icons[1].bg = { fill: { r: 191, g: 96, b: 46, a: 0.15 }, line: null, round: true }; // on a tinted circle
  b.icons.push({ y: 400, w: 20, h: 20, ctx: '', sig: 'svg:1:10:5', color: c(0, 0, 0) }); // an extra icon is not a fault
  const f = styleFaults(d, b);
  assert.ok(f.some((x) => /^ICONS NOT THE DESIGN'S: 1 of 3 design icon\(s\).*y=100/.test(x)), f.join('\n'));
  assert.ok(f.some((x) => /^ICON COLOUR: 1 icon.*rgb\(191,96,46\) -> rgb\(255,255,255\)/.test(x)), f.join('\n'));
  assert.ok(f.some((x) => /^ICON BADGE: 1 icon.*filled -> tinted/.test(x)), f.join('\n'));
  assert.equal(f.length, 3, f.join('\n'));
  // a built icon inside a link (counted with the arrows) still pairs with the design's icon
  const g = structuredClone(d); g.arrows = [g.icons.pop()];
  assert.deepEqual(styleFaults(d, g), []);
  // inventories without drawings (saved before 1 Dec) are not compared
  assert.deepEqual(styleFaults({ height: 1, texts: [], icons: [{ y: 1, w: 20, h: 20 }] }, { height: 1, texts: [], icons: [] }), []);
});

test('an icon inside a whole-row link is still compared; the arrow repeated on every row is not (Home list, 1 Dec)', async () => {
  const { styleFaults } = await import('../squarespace/parts-check.mjs');
  const row = (y, sig) => ({ y, w: 22, h: 22, ctx: 'Regenerative Aesthetics', sig, color: c(191, 96, 46) });
  const arrow = (y) => ({ y, w: 14, h: 14, ctx: 'Regenerative Aesthetics', sig: 'svg:1:46:7', color: c(14, 42, 59) });
  const d = { height: 1000, texts: [], icons: [], arrows: [row(100, 'svg:3:1:1'), arrow(100), row(200, 'svg:3:2:2'), arrow(200), row(300, 'svg:3:3:3'), arrow(300)] };
  const b = { height: 1000, texts: [], icons: [row(100, 'svg:9:9:9'), row(200, 'svg:3:2:2'), row(300, 'svg:3:3:3')], arrows: [arrow(100), arrow(200), arrow(300)] };
  const f = styleFaults(d, b);
  assert.ok(f.some((x) => /^ICONS NOT THE DESIGN'S: 1 of 3 design icon/.test(x)), f.join('\n'));
  assert.ok(!f.some((x) => /BUTTON ARROWS/.test(x)), f.join('\n'));
});

// 2 Dec 2026 (owner rule: icons = the design's icon as a picture in a NATIVE image block, short rules = native shapes;
// Wellness About: "7 of 7 icons not the design's" although every icon was a picture of the design's icon at its place)
test('a design SVG icon drawn by a native PICTURE icon at the same place and size passes; its shape badge is compared', async () => {
  const { styleFaults, pictureTwin, shapeBadge } = await import('../squarespace/parts-check.mjs');
  const white = c(255, 255, 255);
  const d = { height: 5000, texts: [], rules: [], arrows: [], icons: [
    { y: 699, x: 100, w: 22, h: 22, sig: 'svg:2:98:111', color: c(191, 96, 46) },
    { y: 4179, x: 300, w: 24, h: 24, sig: 'svg:3:179:222', color: c(14, 42, 59), bg: { fill: white, line: c(14, 42, 59), round: true } },
  ] };
  const b = { height: 4900, texts: [], rules: [], arrows: [], icons: [
    { y: 690, x: 100, w: 22, h: 22, sig: 'img:about-fit-pin.png' },
    { y: 4080, x: 286, w: 52, h: 52, sig: 'svg:1:35:9', color: white, shape: { fill: white, line: null, round: true } },
    { y: 4094, x: 300, w: 24, h: 24, sig: 'img:about-fit-ocean.png' },
  ] };
  assert.deepEqual(styleFaults(d, b).filter((f) => /ICON/.test(f)), []);
  // old behaviour: only the same SVG drawing counted
  const far = structuredClone(b); far.icons[0].y = 2000; far.icons[2].w = 60;
  assert.match(styleFaults(d, far).find((f) => /ICONS NOT/.test(f)), /2 of 2/);
  // a picture icon on a DARK badge where the design has a white one is an ICON BADGE fault
  const dark = structuredClone(b); dark.icons[1].shape.fill = c(14, 42, 59);
  assert.ok(styleFaults(d, dark).some((f) => /^ICON BADGE/.test(f)));
  assert.equal(pictureTwin(d.icons[0], [], new Set(), d, b, (t, inv) => t.y / inv.height), null);
  assert.equal(shapeBadge({ y: 0, x: 0, w: 24, h: 24 }, []), null);
});

test('a thin native SHAPE counts as a short line: the browser inventory reads its FILL colour', async () => {
  const { inventory } = await import('../squarespace/parts-check.mjs');
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 800, height: 600 } });
    await p.setContent(`<div class="fe-block" style="position:absolute;top:100px;left:40px;width:84px;height:2px">
      <svg class="sqs-shape sqs-shape-rectangle" width="84" height="2" style="display:block;stroke:rgb(250,250,248)"><rect width="84" height="2" style="fill:rgb(191,96,46);stroke:none"></rect></svg></div>
      <p style="position:absolute;top:300px">Some words here for text</p>`);
    const inv = await p.evaluate(inventory);
    assert.ok((inv.rules ?? []).some((r) => r.w === 84 && r.h === 2 && r.color.r === 191 && r.color.g === 96), JSON.stringify(inv.rules));
  } finally { await browser.close(); }
});

// 19 Dec 2026 (samleedesign Home phone): the build uploads a design SVG as its PNG copy (<name>.svg.png). The design star
// in a WIDER box (78x24, drawn by contain) and the built star (39x24) are the same drawing: no ICONS NOT THE DESIGN'S.
test('a design SVG icon and its uploaded .svg.png copy are the same drawing, also in a wider box', async () => {
  const { styleFaults, iconSig } = await import('../squarespace/parts-check.mjs');
  assert.equal(iconSig('img:star-gold-c.svg.png'), 'img:star-gold-c.svg');
  const d = { height: 10549, texts: [], icons: [{ y: 119, x: 23, w: 33, h: 21, ctx: '', sig: 'img:star-gold-r.svg' }, { y: 9651, x: 156, w: 78, h: 24, ctx: '', sig: 'img:star-gold-c.svg' }] };
  const b = { height: 10540, texts: [], icons: [{ y: 119, x: 23, w: 33, h: 21, ctx: '', sig: 'img:star-gold-r.svg.png' }, { y: 9648, x: 176, w: 39, h: 24, ctx: '', sig: 'img:star-gold-c.svg.png' }] };
  const f = styleFaults(d, b);
  assert.ok(!f.some((x) => /ICONS NOT THE DESIGN/.test(x)), f.join('\n'));
  // another drawing is still a fault
  b.icons[1].sig = 'img:heart.svg.png';
  assert.ok(styleFaults(d, b).some((x) => /ICONS NOT THE DESIGN'S: 1 of 2/.test(x)));
});
