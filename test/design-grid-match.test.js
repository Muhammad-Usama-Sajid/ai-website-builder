// Owner 8 Dec 2026 (tool consolidation item 14): "Grid redraw: make it measure the APPROVED design automatically
// (positions, sizes, fonts, every element) and snap it to the grid, instead of redrawing by eye. Then the design-vs-grid
// check compares against the approved design with tolerance (text +-2px, gaps +-8px) and fails on missing elements, a
// different font, a changed shape or colour."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { measureElements, snapPlace, compareMeasures, pickStyle, nearestColour, measureFile, TOL } from '../scripts/design-grid-match.mjs';
import { startFromDesign, gridFile } from '../scripts/grid-design.mjs';
import { designDir } from '../squarespace/layout-list.mjs';
import { shellDir } from '../scripts/layout-shell.mjs';

const GEO = { lines: [0, 40, 80, 120, 160, 200], colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top: 20 };

test('snap: a box goes to the nearest grid lines and rows', () => {
  assert.deepEqual(snapPlace({ x: 42, y: 20, w: 75, h: 59 }, GEO), [2, 4, 1, 3]);
  assert.deepEqual(snapPlace({ x: 0, y: 92, w: 3, h: 10 }, GEO), [1, 2, 3, 4], 'never empty: one column and one row at least');
  assert.equal(pickStyle({ family: 'playfair display', size: 44 }, { h1: { family: '"Playfair Display", serif', size: 72 }, h2: { family: 'Playfair Display', size: 46 }, p1: { family: 'Inter', size: 44 } }), 'h2', 'the same family first');
  assert.equal(nearestColour([16, 59, 63], { teal: '#103B3F', ivory: '#FBF7F0' }).name, 'teal');
});

const T = (o = {}) => ({ kind: 'text', k: 1, text: 'the section heading', x: 100, y: 40, w: 400, h: 50, font: { family: 'playfair display', size: 44, weight: 400, italic: false }, color: [16, 59, 63], lines: 1, ...o });
const C = (o = {}) => ({ kind: 'shape', k: 2, x: 100, y: 120, w: 300, h: 200, fill: [251, 247, 240], radius: 16, ...o });
const P = (els) => ({ sections: [{ i: 0, w: 1440, h: 600, bg: [255, 255, 255], els }] });

test('compare: within the tolerances passes; missing, font, text size, colour, shape, gap fail', () => {
  assert.deepEqual(compareMeasures(P([T(), C()]), P([T({ x: 106, y: 44, font: { family: 'playfair display', size: 45.5, weight: 400, italic: false } }), C({ x: 106, w: 306 })]), 1440), [], 'text 1.5px, place 6px, size 6px: accepted (boxes +-8px, item 14 strict; both moved: they share a left line)');
  const items = compareMeasures(P([T(), C(), T({ k: 3, text: 'a small label', y: 340, h: 20 })]), P([T({ font: { family: 'inter', size: 40, weight: 400, italic: false }, y: 52 }), C({ radius: 0, fill: [90, 40, 73], y: 160 })]), 1440);
  const has = (rx) => assert.ok(items.some((x) => rx.test(x)), `${rx} in:\n${items.join('\n')}`);
  has(/^1440px s1 MISSING text "a small label"/);
  has(/FONT text "the section heading": design playfair display, grid inter/);
  has(/TEXT SIZE text "the section heading": design 44px, grid 40px/);
  has(/COLOUR shape 300x200 .* fill: design #FBF7F0, grid #5A2849/);
  has(/SHAPE shape 300x200 .* corners: design 16px, grid 0px/);
  has(/GAP above shape 300x200 .*: design 30px, grid 58px/);
  assert.equal(TOL.text, 2); assert.equal(TOL.gap, 8);
});

const DESIGN = (o = {}) => `<!doctype html><style>${o.faces ?? ""}body{margin:0;font-family:Georgia,serif}section{position:relative;padding:40px 80px;background:#FBF7F0}
h2{font:${o.hw ?? 400} ${o.h2 ?? 44}px/1.1 ${o.font ?? 'Georgia, serif'};margin:0 0 ${o.gap ?? 24}px;color:#103B3F}p{font:${o.p ?? "16px/1.5"} ${o.pfont ?? 'Arial, sans-serif'};margin:0 0 24px;color:#333;max-width:600px}
.card{background:#fff;border-radius:${o.radius ?? 16}px;padding:24px;width:300px;margin:0 0 24px}.btn{display:inline-block;font-family:${o.pfont ?? 'inherit'};padding:14px 28px;background:#B85A25;color:#fff;border-radius:4px;text-decoration:none}
hr{border:0;border-top:1px solid #B85A25;width:120px;margin:24px 0}</style>
<header>The header</header>
<section><h2>The section heading</h2><p>A short paragraph of two lines, long enough to wrap on a phone screen.</p>${o.noCard ? '' : '<div class="card"><p>Inside the card</p></div>'}<hr><a class="btn" href="#">Book a Consultation</a></section>
<footer>The footer</footer>`;

test('measure (real Chrome): every element of a design, then the check finds each change and nothing on the same page', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const m = async (html) => { await p.setContent(html); return p.evaluate(measureElements); };
    const d = await m(DESIGN());
    assert.equal(d.sections.length, 1, 'header and footer are not sections');
    const kinds = d.sections[0].els.map((e) => e.kind).sort();
    assert.deepEqual(kinds, ['button', 'line', 'shape', 'text', 'text', 'text']);
    const h = d.sections[0].els.find((e) => e.text === 'the section heading');
    assert.deepEqual([h.font.family, h.font.size, h.x], ['georgia', 44, 80]);
    assert.deepEqual(d.sections[0].bg.slice(0, 3), [251, 247, 240]);
    assert.deepEqual(compareMeasures(d, await m(DESIGN()), 1440), [], 'the same page: no item');
    const items = compareMeasures(d, await m(DESIGN({ font: 'Arial, sans-serif', radius: 0, gap: 48, noCard: true, h2: 40 })), 1440);
    for (const rx of [/FONT text "the section heading": design georgia, grid arial/, /TEXT SIZE text "the section heading"/, /MISSING shape/, /GAP above text "a short paragraph/]) assert.ok(items.some((x) => rx.test(x)), `${rx} in:\n${items.join('\n')}`);
  } finally {
    await b.close();
  }
});

test('start --from-design (real Chrome, the practice shell): measured and snapped; a real grid page comes back on the same places', async () => {
  const client = 'mz03a56740cf'; const page = 'zz-measure-test';
  const dir = designDir(client); const approved = path.join(dir, `free-design-${page}.html`); const grid = gridFile(client, page);
  // THE BUTTON PLAN of the practice site, pinned (15 Dec 2026): the kit plan (design/site-kit.json, not in git) is made
  // from the approved designs; since cc69909 (14 Dec) underlined text links count, so a fresh plan says "primary = text"
  // while the practice site's real primary is the brass fill (its header button). The round trip measures buttons drawn
  // with the SITE's styles, so the plan must match the site; this test kept passing only on an older plan file.
  const kitFile = path.join(dir, 'site-kit.json'); const kitWas = fs.existsSync(kitFile) ? fs.readFileSync(kitFile, 'utf8') : null;
  fs.writeFileSync(kitFile, JSON.stringify({ ...(kitWas ? JSON.parse(kitWas) : {}), buttons: { primary: { kind: 'fill', colour: '#B07A45', text: '#FFFFFF', radius: 2, h: 66, count: 2 }, secondary: { kind: 'text', text: '#22211F', radius: 0, h: 24, underline: true, count: 9 }, tertiary: { kind: 'fill', colour: '#1F3A2E', text: '#F4EFE6', radius: 2, h: 56, count: 2 }, extra: [], notes: [] } }, null, 1));
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const tab = await (await b.newContext()).newPage();
    // 1. any design: the site's grid and styles come back with it (and a size that is not a site size is a note)
    // the site's own fonts loaded, as an approved design loads its fonts (else the words are measured narrower than the
    // site draws them, and a heading wraps on the grid page)
    const faces = (fs.readFileSync(path.join(shellDir(client), 'shell.html'), 'utf8').match(/@font-face\s*\{[^}]*\}/g) ?? []).join('');
    fs.writeFileSync(approved, DESIGN({ font: 'Fraunces, serif', pfont: 'Inter, sans-serif', faces }));
    const first = await startFromDesign(client, page, { tab, log: () => {} });
    assert.ok(first.geo.d.pitch > 30 && first.geo.d.pitch < 45, `desktop row pitch ${first.geo.d.pitch} (rows at their own height)`);
    assert.equal(first.geo.d.lines.length, 27, 'desktop lines 1-27'); assert.equal(first.geo.m.lines.length, 11, 'phone lines 1-11');
    // (two of the three texts sit close, one under the other: ONE text block with 2 parts; owner 8 Dec 2026, look kit T3)
    assert.deepEqual(first.sections[0].blocks.map((x) => x.type).sort(), ['button', 'line', 'shape', 'text', 'text']);
    assert.equal(first.sections[0].blocks.filter((x) => x.parts?.length === 2).length, 1, JSON.stringify(first.sections[0].blocks));
    assert.ok(first.notes.some((n) => /^NO NATIVE WAY s1 text "the section heading": 44px; the site's h\d is/.test(n)), first.notes.join('\n'));
    assert.ok(first.mapped.some((n) => /^s1 text "the section heading" -> text style h\d/.test(n)), first.mapped.join('\n'));
    assert.ok(fs.existsSync(path.join(dir, `no-native-${page}.md`)), 'the owner list is written');
    // 2. a design ON THE SITE'S TYPE SCALE (item 14: the design step uses only the site's styles; the practice site's h2
    // is Fraunces 300 54px, its p2 Inter 17px): its grid page is the clean start of the round trip
    fs.writeFileSync(approved, DESIGN({ font: 'Fraunces, serif', pfont: 'Inter, sans-serif', faces, h2: 54, hw: 300, p: '17px/1.65' }));
    const base = await startFromDesign(client, page, { tab, log: () => {} });
    // 3. ROUND TRIP: a page drawn in the site's real shell (real fonts, real grid) used as the approved design is
    // measured back onto the SAME places, and the check finds no difference
    // (without its block-list mark: a list drawing is never an approved design, item 26)
    const was = fs.readFileSync(grid, 'utf8'); fs.writeFileSync(approved, was.replace(/<meta name="layout-list"[^>]*>/gi, ''));
    const r = await startFromDesign(client, page, { tab, log: () => {} });
    // (row NUMBERS may differ: rows that grew around tall words are measured at their real height; what counts is the drawing)
    assert.deepEqual(r.sections[0].blocks.map((x) => `${x.type} ${x.style ?? ''}`).sort(), base.sections[0].blocks.map((x) => `${x.type} ${x.style ?? ''}`).sort());
    assert.deepEqual(r.sections[0].blocks.map((x) => x.d.slice(0, 2).join(',')).sort(), base.sections[0].blocks.map((x) => x.d.slice(0, 2).join(',')).sort(), 'the same columns');
    // the check: nothing missing, no other font, text size, colour, corners or line breaks; a gap or a size may be off
    // by LESS THAN ONE GRID ROW (the grid cannot place a part between rows; the look round fixes that by hand, and the
    // check names each one as a fault until then)
    const d = await measureFile(tab, approved); const g = await measureFile(tab, grid);
    const items = [...compareMeasures(d[1440], g[1440], 1440), ...compareMeasures(d[390], g[390], 390)];
    assert.deepEqual(items.filter((x) => !/ (GAP above|SIZE|SECTION HEIGHT|SPACE BELOW)\b/.test(x)), [], items.join('\n'));
    for (const x of items) {
      const gap = x.match(/design (-?\d+)px, grid (-?\d+)px/); const size = x.match(/design \d+x(\d+), grid \d+x(\d+)/);
      const [a, b] = (gap ?? size).slice(1).map(Number);
      assert.ok(Math.abs(a - b) < r.geo.d.pitch, `${x}: under one row`);
    }
  } finally {
    await b.close();
    if (kitWas == null) fs.rmSync(kitFile, { force: true }); else fs.writeFileSync(kitFile, kitWas); // (the plan file as it was)
    for (const f of fs.readdirSync(dir)) if (f.startsWith(`grid-${page}.html`) || f === `free-design-${page}.html` || f === `no-native-${page}.md`) fs.rmSync(path.join(dir, f), { force: true });
  }
});

// OK GRID STEP (owner 8 Dec 2026, Stacy's card) with his 3 safety rules: off by less than half a grid step is not a fault;
// text stays +-2px; parts aligned in the design stay exactly aligned; centred stays centred; a section's height may
// differ by at most one grid row.
test('OK GRID STEP: snap distances pass, the 3 safety rules still fail', async () => {
  const { stepTol, centreSpan } = await import('../scripts/design-grid-match.mjs');
  const step = { col: 59, row: 36 };
  const G = (els, o = {}) => ({ sections: [{ i: 0, w: 1440, h: 600, bg: [255, 255, 255], els, step, ...o }] });
  const D = (els, o = {}) => ({ sections: [{ i: 0, w: 1440, h: 600, bg: [255, 255, 255], els, ...o }] });
  assert.deepEqual(stepTol(TOL, step), { place: 29.5, gap: 18, w: 59, h: 36, height: 36, step });
  assert.deepEqual(stepTol(TOL, null).place, 8, 'a page without a grid keeps +-8px');
  // snap distances: place 21px (< 29.5), gap 17px (< 18), card 50px wider (< one column), section 30px taller (< one row)
  const card = C({ x: 100, y: 200, w: 300, h: 200 }); const head = T({ x: 100, y: 40 }); const sub = T({ k: 3, text: 'a sub line', x: 700, y: 40, h: 50 });
  const near = compareMeasures(D([head, sub, card]), G([T({ x: 121, y: 57 }), T({ k: 3, text: 'a sub line', x: 721, y: 57, h: 50 }), C({ x: 121, y: 217, w: 350, h: 200 })], { h: 630 }), 1440);
  assert.deepEqual(near, [], near.join('\n'));
  // the same moves at +-8px (no grid) are faults
  assert.ok(compareMeasures(D([head, sub, card]), D([T({ x: 121, y: 57 }), T({ k: 3, text: 'a sub line', x: 721, y: 57, h: 50 }), C({ x: 121, y: 217, w: 350, h: 200 })], { h: 630 }), 1440).length > 0);
  const has = (items, rx) => assert.ok(items.some((x) => rx.test(x)), `${rx} in:\n${items.join('\n')}`);
  // rule 1: text size +-2px even on a grid
  has(compareMeasures(D([head]), G([T({ font: { family: 'playfair display', size: 47, weight: 400, italic: false } })]), 1440), /TEXT SIZE text "the section heading": design 44px, grid 47px \(\+-2px\)/);
  // rule 2: the heading and the card share a left line in the design; 21px apart in ours = a fault (each alone would pass)
  has(compareMeasures(D([head, card]), G([T({ x: 121 }), C({ x: 100, y: 200, w: 300, h: 200 })]), 1440), /ALIGN text "the section heading" \+ shape 300x200 at 100,200: the same left line in the design \(100px\), 121px and 100px in the grid/);
  // ... and the same top line
  has(compareMeasures(D([head, sub]), G([T({ y: 40 }), T({ k: 3, text: 'a sub line', x: 700, y: 60, h: 50 })]), 1440), /ALIGN .*: the same top line in the design \(40px\), 40px and 60px in the grid/);
  // rule 3: a centred text stays centred (its middle +-2px), a part centred on the section stays centred
  const mid = T({ align: 'center', x: 520, w: 400 });
  has(compareMeasures(D([mid]), G([T({ align: 'center', x: 535, w: 400 })]), 1440), /CENTRE text "the section heading": centred in the design/);
  has(compareMeasures(D([C({ x: 570, w: 300 })]), G([C({ x: 590, w: 300 })]), 1440), /CENTRE shape 300x200 .*: centred in the design, its middle 740px in the grid/);
  // rule 4: a section's height at most one grid row off
  has(compareMeasures(D([head]), G([T()], { h: 640 }), 1440), /SECTION HEIGHT: design 600px, grid 640px \(under one grid row: 36px\)/);
  // the snap keeps a centred part centred: the column span whose middle is the part's middle
  const geo = { lines: Array.from({ length: 25 }, (_, i) => 120 + i * 50), colGap: 0 }; // middle of the grid: 720
  assert.deepEqual(centreSpan([9, 15, 1, 2], 720, geo), [10, 16, 1, 2], 'cols 10-16 (570..870) are centred on 720');
  assert.deepEqual(centreSpan([9, 16, 1, 2], 720, geo, { text: true }), [9, 17, 1, 2], 'a text never narrower: 8 columns around 720');
});

// Owner 8 Dec 2026 (the Stacy compare): native limits are logged, not faults; phone spacing inside a card within one
// grid step; the hero top under the header is a real fault (measured from under the header on both sides).
test('native limits: the phone formula and one weight per style are logged, not faults (pure)', async () => {
  const { splitNativeLimits } = await import('../scripts/design-grid-match.mjs');
  const items = [
    '390px s1 TEXT SIZE text "kind words": design 20px, grid 17px (+-2px)',
    '1440px s2 TEXT SIZE text "big words": design 44px, grid 30px (+-2px)', '390px s2 TEXT SIZE text "big words": design 30px, grid 22px (+-2px)',
    '1440px s1 FONT text "a title": design 600, grid 500', '1440px s1 FONT text "a name": design 700, grid 400',
    '1440px s1 FONT text "a quote": design 500 italic, grid 500', '1440px s1 FONT text "a head": design georgia, grid inter',
    'STRICT 390px s3 TEXT SIZE text "small": design 15px, built 13px (+-2px)'];
  const r = splitNativeLimits(items);
  // (owner, Phase 2 item 9, 10 Dec 2026: "Squarespace can't size text separately on the phone ... NOT a fault": every
  // phone TEXT SIZE is a native limit now; before, only when the same text matched at 1440)
  assert.deepEqual(r.limits.map((x) => x.replace(/ [(](the phone text|one font weight)[^)]*[)]$/, '')), [
    'NATIVE LIMIT 390px s1 TEXT SIZE text "kind words": design 20px, grid 17px (+-2px)',
    'NATIVE LIMIT 390px s2 TEXT SIZE text "big words": design 30px, grid 22px (+-2px)',
    'NATIVE LIMIT 1440px s1 FONT text "a title": design 600, grid 500',
    'NATIVE LIMIT STRICT 390px s3 TEXT SIZE text "small": design 15px, built 13px (+-2px)']);
  assert.ok(r.limits.every((x) => /\((the phone text is Squarespace's own formula for the style: the block as wide as the grid allows, the words wrap|one font weight per text style)\)$/.test(x)), r.limits.join('\n'));
  assert.deepEqual(r.faults, [items[1], items[4], items[5], items[6]], 'off by more than 20% at 1440, bold vs regular, a slant, another family: faults (the 1440 size judges the text)');
  const near = splitNativeLimits(['1440px s4 TEXT SIZE text "a card title": design 34px, grid 29px (+-2px)', '390px s4 TEXT SIZE text "a card title": design 34px, grid 24.2px (+-2px)']);
  assert.equal(near.limits.length, 1); assert.equal(near.faults.length, 1);
  assert.equal(splitNativeLimits([items[0]]).faults.length, 0, 'a phone size alone is never a fault (owner, Phase 2 item 9)');
  assert.equal(splitNativeLimits(['390px s1 LINE BREAKS text "x": design 2 line(s), grid 3']).faults.length, 0, 'the phone wraps: not a fault');
  assert.equal(splitNativeLimits(['1440px s1 LINE BREAKS text "x": design 2 line(s), grid 3']).faults.length, 1, 'at 1440 it still is');
});

test('phone spacing inside a card: accepted within ONE grid step at a phone width, half a step elsewhere (pure)', () => {
  const step = { col: 44, row: 30 };
  const card = C({ k: 9, x: 16, y: 20, w: 358, h: 300 });
  const D = (els, w = 390) => ({ sections: [{ i: 0, w, h: 600, bg: [255, 255, 255], els }] });
  const G = (els, w = 390) => ({ sections: [{ i: 0, w, h: 600, bg: [255, 255, 255], els, step }] });
  const inside = T({ x: 40, y: 60, w: 200 }); const moved = T({ x: 70, y: 60, w: 200 }); // 30px: over half a step (22), under one (44)
  assert.deepEqual(compareMeasures(D([card, inside]), G([card, moved]), 390).filter((x) => / PLACE /.test(x)), [], 'inside a card at 390: accepted');
  assert.ok(compareMeasures(D([inside]), G([moved]), 390).some((x) => / PLACE .*under half a grid step: 22px/.test(x)), 'not in a card: half a step');
  assert.ok(compareMeasures(D([card, T({ x: 40, y: 60, w: 200 })]), G([card, T({ x: 90, y: 60, w: 200 })]), 390).some((x) => / PLACE /.test(x)), 'more than one step: a fault');
  assert.ok(compareMeasures(D([C({ k: 9, x: 16, y: 20, w: 600, h: 300 }), inside], 1440), G([C({ k: 9, x: 16, y: 20, w: 600, h: 300 }), moved], 1440), 1440).some((x) => / PLACE /.test(x)), 'at 1440: half a step');
});

test('the hero top (real Chrome): measured from under a header that lies over the first section, as in Squarespace', async () => {
  const { measureElements, gridGeometry } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const m = async (html) => { await p.setContent(html); return p.evaluate(measureElements); };
    const words = '<h1 style="margin:0;font:40px/1.2 Georgia">Home services</h1>';
    // the approved design: the header ABOVE the hero; the words 83px under the header
    const design = await m(`<body style="margin:0"><header style="height:121px;background:#eee">Logo</header><section style="padding:83px 80px 80px;background:#FAF5EE">${words}</section></body>`);
    // Squarespace: the header lies OVER the hero, whose grid starts under it (padding 121 + 83)
    const over = `<body style="margin:0"><header style="position:absolute;top:0;left:0;right:0;height:121px">Logo</header><section style="padding:204px 80px 80px;background:#FAF5EE"><div class="fluid-engine" style="display:grid;grid-template-columns:repeat(24,50px);grid-template-rows:48px;row-gap:12px">${words.replace('style="', 'style="grid-column:1/-1;')}</div></section></body>`;
    const drawn = await m(over);
    assert.equal(drawn.sections[0].under, 121, 'the header over the hero is measured');
    assert.equal(drawn.sections[0].els[0].y, design.sections[0].els[0].y, 'the words: the same distance under the header');
    assert.equal(drawn.sections[0].h, design.sections[0].h, 'the hero: the same height under the header');
    assert.deepEqual(compareMeasures(design, drawn, 1440).filter((x) => / GAP |SECTION HEIGHT/.test(x)), []);
    // a hero whose words sit 219px under the top (as the round found) is a real fault: 136px further down
    const low = await m(over.replace('padding:204px', 'padding:340px'));
    assert.ok(compareMeasures(design, low, 1440).some((x) => /GAP above text "home services": design 8\dpx, grid 2[12]\dpx/.test(x)), 'the hero top as the round found it (83 vs 219px)');
    // the grid's first row is measured from under the header too (the snap uses it)
    await p.setContent(over); const g = await p.evaluate(gridGeometry);
    assert.equal(g.top, 83); assert.equal(g.under, 121);
  } finally { await b.close(); }
});

// STYLES BY ROLE (owner 8 Dec 2026, order b): "label -> Monospace; page heading -> Heading 1; section heading ->
// Heading 2; card / small heading -> Heading 3; script line -> Heading 4 or Scale text; body -> Paragraph 2; small notes
// -> Paragraph 3." (+ a lead paragraph clearly bigger than the body -> Paragraph 1.) Never the nearest size.
test('text styles by role, not by the nearest size', async () => {
  const { textRole, textStyleOf, bodySize, ROLE_STYLE } = await import('../scripts/design-grid-match.mjs');
  const F = (size, o = {}) => ({ family: 'cormorant garamond', size, weight: 500, letterSpacing: 0, caps: false, ...o });
  const styles = { h1: { family: 'Cormorant Garamond', size: 66 }, h2: { family: 'Cormorant Garamond', size: 56 }, h3: { family: 'Cormorant Garamond', size: 30 }, h4: { family: 'Great Vibes', size: 40 }, p1: { family: 'Karla', size: 22 }, p2: { family: 'Karla', size: 17 }, p3: { family: 'Karla', size: 14 }, mono: { family: 'Karla', size: 12 } };
  const at = (e) => textStyleOf(e, styles, { body: 17 });
  assert.equal(at({ tag: 'h3', font: F(56) }), 'h3', 'a small heading as big as H2 is still a card heading (H3), never "nearest size" H2');
  assert.equal(at({ tag: 'h2', font: F(34) }), 'h2', 'a section heading is H2 whatever its size');
  assert.equal(at({ tag: 'h1', font: F(54) }), 'h1');
  assert.equal(at({ tag: 'p', cls: 'eyebrow', font: F(12, { family: 'karla', letterSpacing: 2 }), upper: true }), 'mono', 'a label');
  assert.equal(at({ tag: 'p', font: F(13, { family: 'karla', letterSpacing: 1.8 }), upper: true }), 'mono', 'capitals with spacing = a label');
  assert.equal(at({ tag: 'p', cls: 'tag', font: F(44, { family: 'great vibes' }) }), 'h4', 'a script line = Heading 4');
  assert.equal(at({ tag: 'p', font: F(17, { family: 'karla' }) }), 'p2', 'body');
  assert.equal(at({ tag: 'p', cls: 'small', font: F(16, { family: 'karla' }) }), 'p3', 'a small note');
  assert.equal(at({ tag: 'p', font: F(14, { family: 'karla' }) }), 'p3', 'smaller than the body = a note');
  assert.equal(at({ tag: 'p', cls: 'big', font: F(23, { family: 'karla' }) }), 'p1', 'a lead paragraph');
  assert.equal(at({ tag: 'li', items: true, font: F(23, { family: 'karla' }) }), 'p2', 'list points are body text');
  assert.equal(at({ tag: 'b', font: F(26), lines: 1 }), 'h3', 'a short bold text in the heading font (a card title in a <b>)');
  assert.equal(textRole({ tag: 'h2', font: F(56) }), 'section'); assert.equal(ROLE_STYLE.script, 'h4');
  assert.equal(bodySize([{ tag: 'p', text: 'x'.repeat(300), font: { size: 17.2 } }, { tag: 'p', text: 'short', font: { size: 23 } }, { tag: 'h2', text: 'y'.repeat(900), font: { size: 56 } }]), 17);
});

// INLINE SCRIPT WORDS IN HEADINGS (owner 8 Dec 2026, order c): "the converter recognises a script span inside a heading
// and writes it as an ITALIC word; one site-wide CSS rule makes italic words in headings the script font in the accent
// colour. Editable by the client."
test('a script span inside a heading is measured as an italic word (not a mixed-style fault); the kit makes ONE rule', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent('<body style="margin:0"><section style="padding:80px"><h2 style="font:56px/1.1 \'Cormorant Garamond\', serif;margin:0">You deserve support <span class="script" style="font-family:\'Great Vibes\', cursive;color:#9C3D5E;font-size:1.1em">every step of the way</span></h2><p style="font:17px Karla">Body <b>bold</b></p></section></body>');
    const m = await p.evaluate(measureElements);
    const h = m.sections[0].els.find((e) => e.tag === 'h2');
    assert.match(h.html, /^You deserve support <em>every step of the way<\/em>$/);
    assert.deepEqual(h.scriptWords, { family: 'great vibes', color: [156, 61, 94, 1], ratio: 1.1 });
    assert.equal(h.mixed, false, 'a script word is a native italic word, not "another style inside one line"');
    assert.equal(m.sections[0].els.find((e) => e.tag === 'p').scriptWords, undefined);
  } finally { await b.close(); }
  const K = await import('../scripts/site-kit.mjs');
  const sw = K.scriptWordsOf([{ sections: [{ els: [{ kind: 'text', tag: 'h2', scriptWords: { family: 'great vibes', color: [156, 61, 94, 1], ratio: 1.1 } }, { kind: 'text', tag: 'p', scriptWords: { family: 'allura', color: [0, 0, 0, 1] } }] }] }]);
  assert.deepEqual({ font: sw.font, color: sw.color, ratio: sw.ratio }, { font: 'Great Vibes', color: '#9C3D5E', ratio: 1.1 }, 'from headings (a paragraph span is not a heading word)');
  const part = K.scriptWordsPart(sw);
  assert.match(part, /\.sqs-html-content h1 em, \.sqs-html-content h2 em, \.sqs-html-content h4 em \{ font-family: "Great Vibes", cursive; font-style: normal; font-weight: 400; font-size: 1\.1em; color: #9C3D5E; \}/, 'no palette: the code');
  assert.match(K.scriptWordsPart(sw, ['#FFFDF9', '#FAF5EE', '#9C3D5E', '#41594A', '#2B2622']), /color: hsla\(var\(--accent-hsl\), 1\); \}/, 'the site colour (no colour codes)');
  assert.equal(K.scriptWordsPart(null), '');
  const { ownerCssPermission } = await import('../squarespace/owner-permissions.mjs');
  // the owner's final list (8 Dec 2026): another font (and a size) needs his "OK CSS font"; no standing permission
  assert.equal(ownerCssPermission(K.SCRIPT_WORDS_HEADING, part).ok, false);
  // the kit: the script font must be a site font; the build saves the same part (lookKitText reads the kit plan)
  const plan = K.kitPlan({ scriptWords: sw, foundation: { fonts: { headings: { font: 'Cormorant Garamond' } } } });
  assert.equal(K.kitRows(plan, { siteTitle: 'X', stylesDiffs: 0 }).find((r) => r.part === 'script font').ok, false);
  assert.equal(K.kitRows(K.kitPlan({ scriptWords: sw, foundation: { fonts: { h4: 'Great Vibes' } } }), { siteTitle: 'X', stylesDiffs: 0 }).find((r) => r.part === 'script font').ok, true);
  const os = await import('node:os'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'));
  fs.writeFileSync(path.join(dir, 'site-kit.json'), JSON.stringify({ scriptWords: sw }));
  assert.match(K.lookKitText({}, dir), /heading script words: site-wide/);
  fs.rmSync(dir, { recursive: true, force: true });
});

// BASIC CHECKS (owner 8 Dec 2026, order d): "a word broken in the middle; text outside its card/shape; overlapping
// blocks; a big empty band compared with the approved design; a heading whose script word is not script" FAIL the gate
// before any pixel tolerance, on the drawing and the built page (compareMeasures), desktop and phone.
test('basic checks: a broken word, a text out of its card, an overlap, an empty band, a lost script word and a wrapped button each fail', async () => {
  const { BASIC_KINDS } = await import('../scripts/design-grid-match.mjs');
  const card = (inner, top = 40) => `<div style="position:absolute;left:80px;top:${top}px;width:300px;height:160px;background:#F2DADF;border-radius:12px"></div>${inner}`;
  const page = (body, h = 600) => `<body style="margin:0"><section style="position:relative;height:${h}px;background:#fff">${body}</section></body>`;
  const H = (s) => `<h2 style="position:absolute;left:600px;top:40px;margin:0;width:600px;font:40px/1.2 Georgia">What we <span style="font-family:'Great Vibes';${s}">do</span></h2>`;
  const P = (style, words = 'Gentle support for families') => `<p style="position:absolute;margin:0;font:17px/1.5 Arial;${style}">${words}</p>`;
  const BTN = (w) => `<a href="#" style="position:absolute;left:600px;top:300px;display:block;${w};padding:14px 20px;background:#41594A;color:#fff;font:16px/1.3 Arial;text-decoration:none">Ask about prenatal support</a>`;
  const design = page(card(P('left:100px;top:60px;width:260px')) + P('left:100px;top:260px;width:260px', 'Second line of words') + P('left:100px;top:330px;width:260px', 'Third') + H('') + BTN('white-space:nowrap'));
  const drawn = page(card(P('left:100px;top:190px;width:260px')) // out of its card (over the edge)
    + P('left:100px;top:262px;width:40px;word-break:break-all', 'Second line of words') // words broken in a narrow box
    + P('left:100px;top:280px;width:260px', 'Third') // over the text above it
    + `<h2 style="position:absolute;left:600px;top:600px;margin:0;width:600px;font:40px/1.2 Georgia">What we <em>do</em></h2>` // script lost; an empty band above it
    + BTN('width:110px'), 900); // a button on 3 lines
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const m = async (html) => { await p.setContent(html); return p.evaluate(measureElements); };
    const d = await m(design); const g = await m(drawn);
    assert.deepEqual(compareMeasures(d, d, 1440).filter((x) => / BASIC /.test(x)), [], 'the design against itself: no basic fault');
    const items = compareMeasures(d, g, 1440).filter((x) => / BASIC /.test(x));
    for (const k of BASIC_KINDS) assert.ok(items.some((x) => x.includes(`BASIC ${k}`)), `${k} in:\n${items.join('\n')}`);
    assert.ok(items.some((x) => /BROKEN WORD text "second line of words": "\w+" breaks in the middle/.test(x)), items.join('\n'));
    const built = compareMeasures(d, g, 390, undefined, { other: 'built' }).filter((x) => / BASIC /.test(x));
    assert.ok(built.length >= 4, 'the same checks on a built page');
  } finally { await b.close(); }
});

// BUTTON STYLES (owner 8 Dec 2026, order e): "map the design's button looks to the 3 native styles (primary /
// secondary / tertiary); extra looks (e.g. a light pink button) via section CSS. The wrong button style is a fault."
test('button styles: filled = primary, framed = secondary, text = tertiary; an extra look = section CSS; a wrong style fails', async () => {
  const { buttonStyleOf, extraButtonLook } = await import('../scripts/design-grid-match.mjs');
  const { buttonLookPart, buttonLookHeading } = await import('../squarespace/build-from-layout.mjs');
  const { ownerCssPermission } = await import('../squarespace/owner-permissions.mjs');
  const { checkLayout } = await import('../scripts/layout-check.mjs').catch(() => ({}));
  const berry = [156, 61, 94, 1]; const white = [255, 255, 255, 1]; const pink = [242, 218, 223, 1];
  assert.equal(buttonStyleOf({ fill: berry }), 'primary'); assert.equal(buttonStyleOf({ stroke: berry, strokeW: 1 }), 'secondary'); assert.equal(buttonStyleOf({ underline: true }), 'tertiary');
  const pal = { berry: '#9C3D5E', paper: '#FFFFFF' }; const theme = { button: 'berry', buttonText: 'paper' };
  assert.equal(extraButtonLook({ fill: berry, color: white }, theme, pal), null, 'the theme\'s own button colours: native');
  assert.deepEqual(extraButtonLook({ fill: pink, color: berry }, theme, pal), { fill: '#F2DADF', text: '#9C3D5E' }, 'a light pink button = an extra look');
  const x = { page: 'services', sections: [{ blocks: [{ type: 'button', style: 'primary', look: { fill: '#F2DADF', text: '#9C3D5E' } }] }, { blocks: [{ type: 'button', style: 'primary', look: { fill: '#F2DADF', text: '#9C3D5E' } }, { type: 'button', style: 'primary' }] }] };
  const part = buttonLookPart(x, ['a1', 'b2']);
  assert.match(part, /section\[data-section-id="a1"\] \.sqs-button-element--primary,\nsection\[data-section-id="b2"\] \.sqs-button-element--primary \{ background-color: #F2DADF !important; border-color: #F2DADF !important; color: #9C3D5E !important; \}/, 'one shared rule per look');
  assert.equal(ownerCssPermission(buttonLookHeading('services'), part).ok, true, ownerCssPermission(buttonLookHeading('services'), part).why);
  assert.equal(buttonLookPart({ page: 'p', sections: [{ blocks: [{ type: 'button' }] }] }, ['a']), '');
  void checkLayout;
  // the compare: a filled design button built as a secondary button is a fault
  const btn = (o) => ({ kind: 'button', k: 1, text: 'book', x: 100, y: 100, w: 200, h: 50, font: { family: 'karla', size: 15, weight: 700, italic: false, lineHeight: 18, letterSpacing: 0.9, caps: false }, color: white, fill: berry, radius: 25, lines: 1, ...o });
  const S = (e) => ({ width: 1440, sections: [{ i: 0, w: 1440, h: 300, bg: [255, 255, 255, 1], els: [e] }] });
  assert.ok(compareMeasures(S(btn()), S(btn({ style: 'secondary' })), 1440, undefined, { other: 'built' }).some((x) => /BUTTON STYLE button "book": the design's look is primary, here secondary/.test(x)));
  assert.ok(!compareMeasures(S(btn()), S(btn({ style: 'primary' })), 1440).some((x) => /BUTTON STYLE/.test(x)));
  // a drawing / built button tells its style by Squarespace's own class
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent('<body style="margin:0"><section style="padding:80px"><div data-button-type="tertiary"><a href="#" class="sqs-block-button-element sqs-button-element--tertiary" style="display:inline-block;padding:12px;border:1px solid #000;background:#eee">Read more</a></div></section></body>');
    assert.equal((await p.evaluate(measureElements)).sections[0].els.find((e) => e.kind === 'button').style, 'tertiary');
  } finally { await b.close(); }
});

// Stacy Services finish check, 9 Dec 2026: "ORIGINAL STRICT SECTIONS: the approved design has 8, the built page 1" and
// "s2..s8 MISSING SECTION". A newer Squarespace page wraps its sections in article#page-regions > section.region; the
// top <section> was that one wrapper. A Squarespace page is measured by its own sections (section[data-section-id]).
test('a built page whose sections sit in a region wrapper is measured section by section; a design is as before', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const sec = (id, h, c) => `<section data-section-id="${id}" class="page-section" style="height:${h}px;background:${c}"><p style="margin:0;padding:40px">Text ${id}</p></section>`;
    await p.setContent(`<body style="margin:0"><main><article id="page-regions"><section class="region">${sec('a', 400, '#41594A')}${sec('b', 300, '#FFFDF9')}${sec('c', 500, '#FAF5EE')}</section></article></main></body>`);
    const m = await p.evaluate(measureElements);
    assert.deepEqual(m.sections.map((s) => Math.round(s.h)), [400, 300, 500]);
    // a design (no Squarespace sections): its top sections, a section inside a section is no section of its own
    await p.setContent('<body style="margin:0"><section style="height:400px"><p>a</p><section style="height:100px"><p>in</p></section></section><section style="height:300px"><p>b</p></section></body>');
    assert.equal((await p.evaluate(measureElements)).sections.length, 2);
  } finally { await b.close(); }
});

test('a button look is scoped to its own button by its link, not to every button of its style in the section (Stacy MassHealth s4)', async () => {
  const { buttonLookPart, buttonHrefSel } = await import('../squarespace/build-from-layout.mjs');
  assert.equal(buttonHrefSel('/contact'), '[href$="/contact"]');
  assert.equal(buttonHrefSel('https://x.com/book'), '[href*="x.com/book"]');
  assert.equal(buttonHrefSel('#'), ''); assert.equal(buttonHrefSel(''), '');
  const x = { page: 'masshealth', sections: [{ blocks: [{ type: 'button', style: 'primary', href: '/insurance', look: { fill: '#F2DADF', text: '#9C3D5E' } }, { type: 'button', style: 'primary', href: '/contact' }] }] };
  const part = buttonLookPart(x, ['s4']);
  assert.match(part, /section\[data-section-id="s4"\] \.sqs-button-element--primary\[href\$="\/insurance"\] \{/);
  assert.doesNotMatch(part, /contact/, 'the other primary button keeps the theme look');
});

test('a native form: its inside (labels, chips, its button) is not compared part by part (a NATIVE LIMIT note); the page around it still is; a form missing in the grid is a fault (Stacy Contact)', async () => {
  const { compareMeasures, splitNativeLimits } = await import('../scripts/design-grid-match.mjs');
  const label = (o = {}) => T({ k: 5, text: 'Your name', y: 300, h: 20, w: 120, font: { family: 'karla', size: 14, weight: 700, italic: false }, inForm: true, ...o });
  const chip = T({ k: 6, text: 'prenatal', y: 340, h: 20, w: 80, inForm: true });
  const D = { sections: [{ i: 0, w: 1440, h: 600, bg: [255, 255, 255], els: [T(), label(), chip], groups: [{ kind: 'form', k: 4, last: 9 }] }] };
  const G = { sections: [{ i: 0, w: 1440, h: 600, bg: [255, 255, 255], els: [T(), label({ font: { family: 'arial', size: 14, weight: 500, italic: false }, y: 320 })], groups: [{ kind: 'form', k: 4, last: 9 }] }] };
  const items = compareMeasures(D, G, 1440);
  assert.ok(!items.some((x) => /Your name|prenatal/.test(x)), items.join(' | '));
  const r = splitNativeLimits(items);
  assert.deepEqual(r.faults, [], r.faults.join(' | '));
  assert.match(r.limits.join(' '), /NATIVE LIMIT 1440px s1 FORM INSIDE/);
  const off = compareMeasures(D, G, 1440).length; assert.ok(off >= 1);
  const moved = compareMeasures(D, { sections: [{ ...G.sections[0], els: [T({ font: { family: 'arial', size: 44, weight: 400, italic: false } }), ...G.sections[0].els.slice(1)] }] }, 1440);
  assert.ok(splitNativeLimits(moved).faults.some((x) => /FONT/.test(x)), 'a heading outside the form is still compared');
  const none = compareMeasures(D, { sections: [{ ...G.sections[0], els: [T()], groups: [] }] }, 1440);
  assert.match(splitNativeLimits(none).faults.join(' '), /s1 MISSING FORM/);
});

test('measure (real Chrome): the parts inside a <form> or a drawn form sample [data-form] are marked inForm; the rest are not', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<!doctype html><style>body{margin:0}section{padding:40px}</style><header>h</header><section><h2>Get in touch</h2><form><label>Your name</label><input><button>Send</button></form></section><section><div data-form="contact"><p>Your email</p></div><p>Outside</p></section><footer>f</footer>`);
    const d = await p.evaluate(measureElements);
    const of = (t) => d.sections.flatMap((s) => s.els).find((e) => e.text?.toLowerCase() === t.toLowerCase());
    assert.equal(!!of('Your name')?.inForm, true); assert.equal(!!of('Your email')?.inForm, true);
    assert.equal(!!of('Get in touch')?.inForm, false); assert.equal(!!of('Outside')?.inForm, false);
  } finally { await b.close(); }
});

test('measure (real Chrome): a text under Transforms > Scale has its SEEN scale and the TEXT SIZE compare uses it (Stacy Contact: Scale 75 on a 29px heading = 21.8px); an unscaled one is unchanged', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<!doctype html><style>body{margin:0}section{padding:40px}h3{font:29px/1.2 Georgia;margin:0}</style><header>h</header><section><div style="transform:scale(.75)"><h3>Scaled heading</h3></div><h3>Plain heading</h3></section><footer>f</footer>`);
    const d = await p.evaluate(measureElements);
    const of = (t) => d.sections[0].els.find((e) => e.text === t);
    assert.equal(of('scaled heading').seen, 0.75); assert.equal(of('scaled heading').font.size, 29, 'the style size stays (the starter picks the style from it)');
    assert.equal(of('plain heading').seen, undefined);
    // the compare: a design 24px heading drawn as h3 29px with Scale 75 = 21.8px seen: a 2.2px item, not 5px
    const D1 = { sections: [{ i: 0, w: 1440, h: 600, bg: [255, 255, 255], els: [T({ font: { family: 'georgia', size: 24, weight: 400, italic: false } })] }] };
    const G1 = (seen) => ({ sections: [{ i: 0, w: 1440, h: 600, bg: [255, 255, 255], els: [T({ font: { family: 'georgia', size: 29, weight: 400, italic: false }, ...(seen ? { seen } : {}) })] }] });
    assert.match(compareMeasures(D1, G1(0.75), 1440).join(' '), /TEXT SIZE .*design 24px, grid 21\.8px \(Scale 75%\)/);
    assert.deepEqual(compareMeasures(D1, G1(0.83), 1440).filter((x) => /TEXT SIZE/.test(x)), [], '29 x 0.83 = 24.1px: the same size');
    assert.match(compareMeasures(D1, G1(null), 1440).join(' '), /TEXT SIZE .*design 24px, grid 29px/);
  } finally { await b.close(); }
});

test('a DECIDED SPLIT (one design line in two fonts = one text block: title line + text below) is compared as the whole block: no FONT / TEXT SIZE against the text below, the room above measured from its title line (Stacy Contact round 14)', async () => {
  const { compareMeasures } = await import('../scripts/design-grid-match.mjs');
  const { blockingFault } = await import('../scripts/grid-design.mjs');
  const step1 = (o = {}) => T({ k: 1, text: 'choose a day and time', x: 100, y: 40, w: 400, h: 20, font: { family: 'karla', size: 14, weight: 400, italic: false }, ...o });
  const dLine = T({ k: 2, text: 'we talk about your pregnancy', x: 100, y: 104, w: 400, h: 30, mixed: true, font: { family: 'cormorant garamond', size: 24, weight: 600, italic: false } });
  const gTitle = T({ k: 2, blk: 7, text: 'we talk', x: 100, y: 110, w: 120, h: 60, font: { family: 'cormorant garamond', size: 29, weight: 400, italic: false }, seen: 0.83 });
  const gText = T({ k: 3, blk: 7, text: 'about your pregnancy', x: 100, y: 174, w: 400, h: 20, font: { family: 'karla', size: 14, weight: 400, italic: false } });
  const D = { sections: [{ i: 0, w: 1440, h: 600, bg: [255, 255, 255], els: [step1(), dLine] }] };
  const G = { sections: [{ i: 0, w: 1440, h: 600, bg: [255, 255, 255], els: [step1(), gTitle, gText] }] };
  const items = compareMeasures(D, G, 1440);
  assert.ok(!items.some((x) => /(FONT|TEXT SIZE|TOO MUCH ROOM) /.test(x)), items.join(' | '));
  const note = items.find((x) => /DECIDED SPLIT text "we talk about your pregnancy": .* 2 lines of ONE text block/.test(x)); assert.ok(note, items.join(' | '));
  assert.equal(blockingFault(note), null, 'a decided split is a note');
  // two texts in DIFFERENT blocks are not a decided split: still compared
  const apart = compareMeasures(D, { sections: [{ ...G.sections[0], els: [step1(), { ...gTitle, blk: 8 }, gText] }] }, 1440);
  assert.ok(apart.some((x) => / FONT /.test(x)), apart.join(' | '));
});

test('measure (real Chrome): a link underline drawn as a border under an inline link is not a line; a bordered box still is (Stacy Contact, the "Coverage" link)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<!doctype html><style>body{margin:0}section{padding:40px}.link{border-bottom:1.5px solid #9C3D5E;padding-bottom:2px;text-decoration:none}.rule{border-bottom:1px solid #333;width:200px;height:20px}</style><header>h</header><section><p>No cost for eligible services. <a class="link" href="/masshealth">Coverage</a></p><a class="link" style="display:inline-block" href="/x">Read more</a><div style="display:grid"><a class="link" style="justify-self:start" href="/y">In a grid</a></div><div class="rule"></div><a href="/row" style="display:block;width:600px;padding:20px;border-bottom:1px solid #333">A row link</a></section><footer>f</footer>`);
    const d = await p.evaluate(measureElements);
    const lines = d.sections[0].els.filter((e) => e.kind === 'line');
    assert.deepEqual(lines.map((l) => l.w).sort(), [200, 640], `the rule and the wide row link's divider only: ${JSON.stringify(lines)}`);
  } finally { await b.close(); }
});

test('the seen colour: a text under Design > Opacity is mixed over the colour behind it (Stacy Home "01": berry at 12% on cream = blush); a line block colour is a NATIVE LIMIT (owner rule: by theme)', async () => {
  const { compareMeasures, splitNativeLimits, seenColour } = await import('../scripts/design-grid-match.mjs');
  const cream = [250, 245, 238]; const berry = [156, 61, 94, 1]; const blush = [242, 218, 223, 1];
  assert.deepEqual(seenColour({ bg: cream, els: [] }, { color: berry, seenOp: 0.12, x: 0, y: 0, w: 10, h: 10 }).slice(0, 3), [239, 223, 221]);
  assert.deepEqual(seenColour({ bg: cream, els: [] }, { color: berry }), berry, 'no opacity: its own colour');
  const sec = (els) => ({ sections: [{ i: 0, w: 1440, h: 600, bg: cream, els }] });
  const num = (o = {}) => T({ text: '01', color: blush, ...o });
  assert.ok(!compareMeasures(sec([num()]), sec([num({ color: berry, seenOp: 0.12 })]), 1440).some((x) => / COLOUR /.test(x)));
  assert.match(compareMeasures(sec([num()]), sec([num({ color: berry })]), 1440).join(' '), /COLOUR text "01": design #F2DADF, grid #9C3D5E/);
  const ln = (c) => ({ kind: 'line', k: 4, x: 22, y: 113, w: 346, h: 1, color: c });
  const r = splitNativeLimits(compareMeasures(sec([ln([230, 218, 210, 1])]), sec([ln([43, 38, 34, 1])]), 390), { desk: false });
  assert.deepEqual(r.faults, [], r.faults.join(' | ')); assert.match(r.limits.join(' '), /NATIVE LIMIT 390px s1 COLOUR line 346x1 .*by theme|section theme's line colour/);
});

test('measure (real Chrome): a text under an opacity has its seen opacity (the product up to its section)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<!doctype html><style>body{margin:0}section{padding:40px;background:#FAF5EE}</style><header>h</header><section><div style="opacity:.5"><p style="opacity:.24;color:#9C3D5E;font:80px Georgia">01</p></div><p>Plain words</p></section><footer>f</footer>`);
    const d = await p.evaluate(measureElements);
    const of = (t) => d.sections[0].els.find((e) => e.text === t);
    assert.equal(of('01').seenOp, 0.12); assert.equal(of('plain words').seenOp, undefined);
  } finally { await b.close(); }
});

test('a photo section with a strong colour layer takes the theme of that colour, not white (Northwind 2, 19 Dec 2026)', async () => {
  const { sectionThemeOf } = await import('../scripts/design-grid-match.mjs');
  const site = { colours: { palette: { ivory: '#F1ECE4', petrol: '#142F3D' }, themes: { white: { background: 'ivory' }, black: { background: 'petrol' } } } };
  const photo = { kind: 'image', w: 1440, h: 800 };
  // the old way: the gradient over the url() was not seen, bg fell back to the page's ivory -> white
  assert.equal(sectionThemeOf({ bg: [241, 236, 228, 1], w: 1440, h: 800, els: [photo], overlay: { pct: 90, color: [20, 47, 61] } }, site), 'black');
  assert.equal(sectionThemeOf({ bg: [241, 236, 228, 1], w: 1440, h: 800, els: [photo], overlay: { pct: 30, color: [20, 47, 61] } }, site), 'white', 'a weak layer: the seen colour decides');
  assert.equal(sectionThemeOf({ bg: [241, 236, 228, 1], w: 1440, h: 800, els: [{ kind: 'image', w: 400, h: 300 }], overlay: { pct: 90, color: [20, 47, 61] } }, site), 'white', 'no section photo: the background decides');
  assert.equal(sectionThemeOf({ bg: [20, 47, 61, 1], w: 1440, h: 800, els: [] }, site), 'black');
});

test('the compare sees a dark photo band as its colour layer: no false SECTION COLOUR (Northwind 2, 19 Dec 2026)', async () => {
  const { compareMeasures, sectionSeenColour } = await import('../scripts/design-grid-match.mjs');
  const photo = { kind: 'image', x: 0, y: 0, w: 1440, h: 800 };
  const design = { sections: [{ bg: [241, 236, 228, 1], w: 1440, h: 800, els: [photo], overlay: { pct: 90, color: [20, 47, 61] } }] };
  const grid = { sections: [{ bg: [20, 47, 61, 1], w: 1440, h: 800, els: [] }] };
  assert.deepEqual(sectionSeenColour(design.sections[0]), [20, 47, 61]);
  const sc = (d, g) => compareMeasures(d, g, 1440).filter((l) => /SECTION COLOUR/.test(l));
  // the old way: the design's ivory page colour vs the grid's petrol band = a false fault
  assert.deepEqual(sc(design, grid), []);
  const light = { sections: [{ ...grid.sections[0], bg: [241, 236, 228, 1] }] };
  assert.equal(sc(design, light).length, 1, 'a light band where the design shows petrol stays a fault');
});

// Brightleaf Home s7, 19 Dec 2026: the 84px step circles, "corners: design 42px, built 50px" - the same circle
test('corners past half the short side are one round end: radius 42 and 50 on an 84px circle are the same', () => {
  const circle = (r) => C({ w: 84, h: 84, radius: r });
  assert.ok(!compareMeasures(P([circle(42)]), P([circle(50)]), 1440).some((x) => /corners/.test(x)), 'the old check called them different');
  assert.ok(compareMeasures(P([circle(42)]), P([circle(20)]), 1440).some((x) => /corners/.test(x)), 'a smaller radius is still a fault');
});

// Brightleaf Home s4, 19 Dec 2026: "design 143/143/0/0px, built 134/134/0/0px (an arch)" - a 286px and a 268px wide
// picture, both a FULL arch; the old check called it a corner fault
test('two full arches of slightly different widths are the same arch; a flatter arch is still a fault', () => {
  const arch = (w, r) => ({ kind: 'image', k: 2, x: 100, y: 120, w, h: 330, radii: [r, r, 0, 0], src: 'a.jpg' });
  assert.ok(!compareMeasures(P([arch(286, 143)]), P([arch(268, 134)]), 1440).some((x) => /corners/.test(x)), 'the old check called them different');
  assert.ok(compareMeasures(P([arch(286, 143)]), P([arch(286, 100)]), 1440).some((x) => /corners/.test(x)), 'a flatter top is still a fault');
});

test('a full circle in a slightly bigger built box (100px, radius 50) is the design\'s 84px circle (radius 42)', () => {
  assert.ok(!compareMeasures(P([C({ w: 84, h: 84, radius: 42 })]), P([C({ w: 100, h: 100, radius: 50 })]), 1440).some((x) => /corners/.test(x)));
});

test('the photo alt text is measured and kept (19 Dec 2026, Brightleaf Portfolio: every alt became "")', async () => {
  const { measureElements } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const px = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    await p.setContent(`<body style="margin:0"><section style="padding:80px;background:#fff"><img src="${px}" alt="Gold champagne coupes" style="display:block;width:300px;height:375px"></section></body>`);
    const m = await p.evaluate(measureElements);
    const im = m.sections[0].els.find((e) => e.kind === 'image');
    assert.ok(im, 'the photo is measured');
    assert.equal(im.alt, 'Gold champagne coupes');
  } finally { await b.close(); }
});

test('a design text link with no underline pairs with the same words drawn as an underlined link: no MISSING text (19 Dec 2026, Brightleaf Services strip)', async () => {
  const { measureElements } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const at = async (html) => { await p.setContent(`<body style="margin:0;font:16px Arial"><section style="padding:40px 80px;background:#fff">${html}</section></body>`); return p.evaluate(measureElements); };
    const d = await at('<a href="#makeup" style="text-decoration:none;color:#123">Makeup</a>');
    const g = await at('<p style="margin:0"><a href="#makeup" style="text-decoration:underline;color:#123">Makeup</a></p>');
    const dt = d.sections[0].els.find((e) => e.text === 'makeup'); const gb = g.sections[0].els.find((e) => e.text === 'makeup');
    assert.equal(dt.kind, 'text'); assert.equal(dt.textLink, true, 'the design text is a link');
    assert.equal(gb.kind, 'button'); assert.equal(gb.alone, true, 'the drawn one is an underlined link standing alone');
    const lines = compareMeasures(d, g, 1440);
    assert.ok(!lines.some((l) => /MISSING text "makeup"/.test(l)), lines.join('\n'));
    assert.ok(lines.some((l) => /LINK UNDERLINE text "makeup"/.test(l)), 'a note names the underline');
    assert.ok(!lines.some((l) => /LINK LOST/.test(l)), 'the link is kept');
  } finally { await b.close(); }
});

test('a see-through frame is compared by the colour SEEN (19 Dec 2026: petrol 18% on ivory = the design hairline)', () => {
  // the old compare read the built petrol frame at 100%: "SHAPE frame: design #D6CEC0, grid #142F3D" on 13 cards / tabs
  const d = P([C({ fill: null, stroke: [214, 206, 192, 1] })]);
  const g = P([C({ fill: null, stroke: [20, 47, 61, 0.18], strokeSeen: [202, 203, 198, 1] })]);
  assert.deepEqual(compareMeasures(d, g, 1440).filter((x) => /frame/.test(x)), []);
  const dark = P([C({ fill: null, stroke: [20, 47, 61, 1] })]);
  assert.match(compareMeasures(d, dark, 1440).join('\n'), /SHAPE .* frame: design #D6CEC0, grid #142F3D/, 'a solid dark frame still differs');
  const src = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..', 'scripts', 'design-grid-match.mjs'), 'utf8');
  assert.match(src, /strokeOpacity/, 'the live SVG frame takes its stroke-opacity');
});

test('a see-through frame MEASURED in a browser gets its seen colour (the helper runs inside the page)', async () => {
  // 19 Dec 2026: round 26 stopped early, "seenStroke is not defined" (the helper sat inside another function)
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent('<!doctype html><style>body{margin:0}section{padding:40px;background:#F2EDE4}.box{width:300px;height:120px;border:1px solid rgba(20,47,61,.18)}</style><main><section><div class="box"></div></section></main>');
    const d = await p.evaluate(measureElements);
    const sh = d.sections[0].els.find((e) => e.kind === 'shape');
    assert.ok(sh?.strokeSeen, 'the frame has a seen colour');
    assert.ok(Math.abs(sh.strokeSeen[0] - 202) <= 3 && Math.abs(sh.strokeSeen[2] - 198) <= 3, `petrol 18% on ivory: ${sh.strokeSeen}`);
  } finally { await b.close(); }
});
