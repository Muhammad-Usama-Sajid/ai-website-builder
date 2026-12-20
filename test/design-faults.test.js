// Owner 8 Dec 2026 (tool consolidation item 14): "A STRICT automatic comparison (approved vs grid page AND approved vs
// built page, 1440 + 390) that fails on any of these fault kinds, tolerance text +-2px, gaps +-8px." The test set is
// NEUTRAL test data in test/fixtures/design-faults/ (no client, no client folder): approved.html = the kinds of parts an
// approved free design had; redraw.html = the same page redrawn by hand with the 7 kinds of faults the owner found
// (1 capitals lost, 2 text sizes / weights, 3 buttons narrow / one colour, 4 joined parts split, 5 list look, 6 photo
// shapes, 7 section heights / centring).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { compareFiles, compareMeasures } from '../scripts/design-grid-match.mjs';

const F = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'design-faults');

test('strict compare (real Chrome): the approved design against itself = no item; against the hand redraw = every fault kind, at 1440 and 390', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const tab = await (await b.newContext()).newPage();
    // the same page: no compare item; only the owner's hero minimum (Phase 2 item 11, 10 Dec 2026), which this sample
    // page itself breaks on the phone (its hero words 56px under the top, the minimum 64px)
    assert.deepEqual(await compareFiles(tab, path.join(F, 'approved.html'), path.join(F, 'approved.html')), ["390px s1 BASIC HERO SPACE: the hero's first words are 56px under the section top (at least 64px)"], 'the same page: no item but the hero minimum');
    const limits = []; const items = await compareFiles(tab, path.join(F, 'approved.html'), path.join(F, 'redraw.html'), { limits });
    const has = (w, rx) => assert.ok(items.some((x) => x.startsWith(`${w}px `) && rx.test(x)), `${w}px ${rx} in:\n${items.join('\n')}`);
    // owner 8 Dec 2026 (the Stacy compare): list marks are left out of the DRAWING compare and checked on the BUILT page;
    // a weight off by less than 200 (one weight per text style) is a NATIVE LIMIT, logged, not a fault
    assert.ok(!items.some((x) => / LIST /.test(x)), `no LIST item in the drawing compare:\n${items.filter((x) => / LIST /.test(x)).join('\n')}`);
    const { measureFile } = await import('../scripts/design-grid-match.mjs');
    const md = await measureFile(tab, path.join(F, 'approved.html')); const mb = await measureFile(tab, path.join(F, 'redraw.html'));
    const built = [1440, 390].flatMap((w) => compareMeasures(md[w], mb[w], w, undefined, { other: 'built' }));
    for (const w of [1440, 390]) {
      has(w, /CAPITALS text "welcome to the sample studio": design capitals, grid typed case/); // 1 capitals
      // 2 sizes (owner 9 Dec 2026: within 20% at 1440, the phone size is the style's own formula: a logged NATIVE LIMIT at 390)
      if (w === 1440) has(w, /TEXT SIZE text "kind support for growing families"/);
      else assert.ok(items.some((x) => x.startsWith('390px ') && /TEXT SIZE text "kind support for growing families"/.test(x)) || limits.some((x) => /^NATIVE LIMIT 390px s\d+ TEXT SIZE text "kind support for growing families"/.test(x)), limits.join('\n'));
      assert.ok(limits.some((x) => x.startsWith(`NATIVE LIMIT ${w}px `) && /FONT text "what planning can include": design 600, grid 500 \(one font weight per text style\)/.test(x)), limits.join('\n')); // 2 weights: a native limit
      assert.ok(!items.some((x) => /FONT text "what planning can include"/.test(x)));
      has(w, /COLOUR button "ask about planning" fill/); // 3 button colour
      has(w, /BUTTON button "call the studio" frame/); // 3 outline button drawn filled
      has(w, /JOINED text "/); // 4 joined parts
      const hasBuilt = (rx) => assert.ok(built.some((x) => x.startsWith(`${w}px `) && rx.test(x)), `${w}px ${rx} in:\n${built.join('\n')}`);
      hasBuilt(/LIST text "a written plan and the steps to it": design circle, built dot/); // 5 list look: on the BUILT page
      hasBuilt(/LIST text "give steady support and calm words": design tick/);
      hasBuilt(/LIST text "do medical tasks": design cross/);
      hasBuilt(/LIST text "a written plan and the steps to it" line: design top, built none/);
      has(w, /SHAPE picture .* \(an arch\)/); // 6 photo shapes
      has(w, /SHAPE picture .* \(two opposite round corners\)/);
      has(w, /SECTION HEIGHT/); // 7 heights / space
      has(w, /CENTRE text "good to know"/); // 7 centring
      if (w === 1440) has(w, /LINE HEIGHT text /); else assert.ok(limits.some((x) => /^NATIVE LIMIT 390px s\d+ LINE HEIGHT text /.test(x)), limits.join('\n')); // (owner, Phase 2 item 9: the phone's own formula)
    }
    has(1440, /SIZE button "book a free call": design \d+x\d+, grid \d+x\d+/); // 3 buttons narrower
    has(1440, /JOINED CARD /); // 4 a card of two halves drawn as two cards
    has(1440, /JOINED text "01" \+ text "before the start": one line in the design, split in the grid/);
    has(1440, /JOINED text "what we do": one line with a word in another style in the design; split into 3 texts/);
    // (owner, Phase 2 item 9: the phone wraps; a phone LINE BREAKS is a native limit, logged)
    assert.ok(limits.some((x) => /^NATIVE LIMIT 390px s\d+ LINE BREAKS /.test(x)), limits.join('\n'));
  } finally {
    await b.close();
  }
});

test('strict compare (pure): a button that wraps, and the BUILT page is named as built', () => {
  const btn = (o = {}) => ({ kind: 'button', k: 1, text: 'book a free call', x: 80, y: 40, w: 200, h: 56, font: { family: 'karla', size: 15, weight: 700, italic: false }, color: [255, 255, 255], fill: [156, 61, 94], lines: 1, ...o });
  const P = (els) => ({ sections: [{ i: 0, w: 1440, h: 300, bg: [255, 255, 255], els }] });
  const items = compareMeasures(P([btn()]), P([btn({ w: 120, h: 80, lines: 2 })]), 1440, undefined, { other: 'built' });
  // a button on 2 lines is a BASIC fault (owner 8 Dec 2026: "buttons must never break onto 2 lines")
  assert.ok(items.some((x) => /BASIC WRAPPED BUTTON button "book a free call": 2 lines/.test(x)), items.join('\n'));
  assert.ok(items.every((x) => !/\bgrid\b/.test(x)), `"built", never "grid":\n${items.join('\n')}`);
});

test('the finish gate: the approved design vs the BUILT page at 1440 + 390 (STRICT items, never waived, never skipped)', async () => {
  const { strictItems, STRICT_WIDTHS } = await import('../scripts/design-vs-built.mjs');
  const { NOT_WAIVABLE, fixHint } = await import('../squarespace/finish-page.mjs');
  assert.deepEqual(STRICT_WIDTHS, [1440, 390]);
  const T = (o = {}) => ({ kind: 'text', k: 1, text: 'a label', x: 80, y: 40, w: 300, h: 20, font: { family: 'karla', size: 13, weight: 700, italic: false, caps: true }, color: [0, 0, 0], lines: 1, upper: true, ...o });
  const P = (els) => ({ sections: [{ i: 0, w: 1440, h: 200, bg: [255, 255, 255], els }] });
  const items = strictItems({ 1440: P([T()]), 390: P([T()]) }, { 1440: P([T({ upper: false, font: { ...T().font, caps: false } })]) }, [1440, 390], compareMeasures);
  assert.ok(items.some((x) => /^STRICT 1440px s1 CAPITALS text "a label": design capitals, built typed case/.test(x)), items.join('\n'));
  assert.ok(items.includes('STRICT 390px NOT MEASURED: the built page was not measured (run again)'), 'a width not measured is an item');
  assert.deepEqual(strictItems({ 1440: P([T()]) }, { 1440: P([T()]) }, [1440], compareMeasures), []);
  const gate = `ORIGINAL ${items[0]}`; // the gate's step "original" puts ORIGINAL before each item
  assert.match(gate, NOT_WAIVABLE); assert.match(fixHint(gate), /APPROVED design/);
  const src = fs.readFileSync(path.join(F, '..', '..', '..', 'scripts', 'design-vs-built.mjs'), 'utf8');
  assert.match(src, /strictItems\(sd, sb, strictW, GM\.compareMeasures, limits, \{ buttons: GM\.buttonMapOf\(/, 'design-vs-built runs it (native limits logged apart)');
});

test('the native map: each measured part -> the nearest native setting; what has none goes on the owner list', async () => {
  const { nativeWays, upperWords } = await import('../scripts/design-grid-match.mjs');
  const styles = { d: { h2: { family: 'Cormorant Garamond', size: 54, weight: 500, caps: false, lineHeight: 1.08, letterSpacing: 0 }, mono: { family: 'Karla', size: 13, weight: 700, caps: false, lineHeight: 1.2, letterSpacing: 0.24 }, p2: { family: 'Karla', size: 17, weight: 400, caps: false, lineHeight: 1.7, letterSpacing: 0 } } };
  const site = { colours: { palette: { berry: '#9C3D5E', white: '#FFFFFF' }, themes: { white: { button: 'berry', buttonText: 'white' } } } };
  const f = (o) => ({ family: 'karla', size: 17, weight: 400, italic: false, lineHeight: 28.9, letterSpacing: 0, caps: false, ...o });
  const lines = (e) => nativeWays(e, 0, styles, site).map((x) => `${x.native ? 'YES' : 'NO'} ${x.line}`);
  assert.deepEqual(lines({ kind: 'text', text: 'good to know', font: f({ size: 13, weight: 700, caps: true, letterSpacing: 3.1, lineHeight: 15.6 }), upper: true, lines: 1 }), ['YES s1 text "good to know" -> text style mono, the words typed in capitals']);
  assert.match(lines({ kind: 'text', text: 'what we do', font: f({ family: 'cormorant garamond', size: 54, weight: 500, lineHeight: 58.3 }), mixed: true, lines: 1, align: 'center' }).join('\n'), /YES .* -> text style h2, aligned center\nNO .*a word in another style inside one line/);
  assert.match(lines({ kind: 'text', text: 'a point', font: f(), marker: { kind: 'tick' }, rule: ['top'], lines: 1 }).join('\n'), /YES .* -> owner-allowed CSS "bullets" \(tick markers, a line between points\)/);
  assert.match(lines({ kind: 'text', text: 'a lead', font: f({ size: 25, lineHeight: 37.5 }), lines: 2 }).join('\n'), /NO .*25px; the site's p2 is 17px/);
  // arch photos (owner 8 Dec 2026): FIRST the image block's own corner radius per corner (fully native, no CSS)
  assert.match(lines({ kind: 'image', w: 600, h: 520, radii: [260, 260, 0, 0] }).join('\n'), /YES s1 image "600x520" -> photo corners 260\/260\/0\/0px \(an arch\) -> the image block's native corner radius, each corner its own/, 'arch photos: decided, not an owner question');
  assert.match(lines({ kind: 'image', w: 600, h: 520, radii: [16, 16, 16, 16] }).join('\n'), /YES .* -> image corner radius 16px/);
  assert.deepEqual(lines({ kind: 'button', text: 'book', font: f(), fill: [156, 61, 94], color: [255, 255, 255] }), ['YES s1 button "book" -> button primary']);
  assert.match(lines({ kind: 'button', text: 'ask', font: f(), fill: [242, 218, 223], color: [156, 61, 94] }).join('\n'), /NO s1 button "ask": colours fill #F2DADF \+ text #9C3D5E: not a button colour of any section theme/);
  assert.equal(upperWords('Good <em>to</em> know &amp; more'), 'GOOD <em>TO</em> KNOW &amp; MORE');
});

// Gaps found by a real page run (8 Dec 2026): (1) every section after the first was placed with the FIRST section's grid
// top (the header sits over the first), so its parts went 121px too high; (2) a section without its own colour was read
// as white; (3) the points of one list became one text block each.
test('measure gaps: the grid top per section, one list = one block with its items', async () => {
  const { designSections } = await import('../scripts/design-grid-match.mjs');
  const lines = Array.from({ length: 25 }, (_, i) => 40 + i * 56);
  const G = (top, topNext) => ({ lines, colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top, topNext, inset: { left: 0, right: 0 } });
  const f = { family: 'karla', size: 17, weight: 400, italic: false, lineHeight: 28.9, letterSpacing: 0, caps: false };
  const T = (k, y, o = {}) => ({ kind: 'text', k, text: `point ${k}`, html: `point ${k}`, x: 96, y, w: 400, h: 29, font: f, color: [43, 38, 34], lines: 1, align: 'start', ...o });
  const sec = (els) => ({ i: 0, w: 1440, h: 600, bg: [255, 253, 249, 1], els });
  const desk = { sections: [sec([T(1, 216)]), sec([T(2, 100), T(3, 140, { list: 9, marker: { kind: 'dot' } }), T(4, 180, { list: 9, marker: { kind: 'dot' } }), T(5, 220, { list: 9, marker: { kind: 'dot' } })])] };
  const styles = { d: { p2: { family: 'Karla', size: 17, weight: 400, caps: false, lineHeight: 1.7, letterSpacing: 0 } } };
  const r = designSections(desk, null, { d: G(216, 95), m: G(158, 59) }, styles, { colours: { palette: { paper: '#FFFDF9' }, themes: {} } });
  const s2 = r.sections[1].blocks;
  assert.equal(s2[0].d[2], 1, 'the first part of section 2 at 100px sits on row 1 (grid top 95px), not clamped from 216px');
  assert.equal(s2.filter((b) => b.type === 'text').length, 2, 'one heading + ONE list block');
  assert.deepEqual(s2[1].items, ['point 3', 'point 4', 'point 5']);
  assert.ok(s2[1].d[2] >= 2 && s2[1].d[3] >= s2[1].d[2] + 3, `the list block spans its points' rows: ${s2[1].d}`);
  assert.ok(!r.notes.some((n) => /s2: the design's top space 100px is less than/.test(n)), r.notes.join('\n'));
});

test('measure gaps (real Chrome): a section without its own colour shows the page colour, not white', async () => {
  const { measureElements } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent('<body style="margin:0;background:#FAF5EE"><section style="padding:80px"><p>words</p></section><section style="padding:80px;background:#2B2622;color:#fff"><p>more</p></section></body>');
    const m = await p.evaluate(measureElements);
    assert.deepEqual(m.sections.map((s) => s.bg.slice(0, 3)), [[250, 245, 238], [43, 38, 34]]);
  } finally {
    await b.close();
  }
});

// Gap 5 (8 Dec 2026): content that starts ABOVE the site's first grid row was clamped part by part to row 1 (a hero's
// texts all on one row); it moves down AS A WHOLE, and the fit pass keeps that shift.
test('measure gaps: content above the grid top moves down as a whole; the fit pass keeps the shift', async () => {
  const { designSections, refineRows } = await import('../scripts/design-grid-match.mjs');
  const lines = Array.from({ length: 25 }, (_, i) => 40 + i * 56);
  const G = (top, topNext) => ({ lines, colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top, topNext, inset: { left: 0, right: 0 } });
  const f = { family: 'karla', size: 17, weight: 400, italic: false, lineHeight: 28.9, letterSpacing: 0, caps: false };
  // (every other line 10px to the right: not texts stacked on one left edge, which are ONE text block, look kit T3)
  const T = (k, y) => ({ kind: 'text', k, text: `line ${k}`, html: `line ${k}`, x: k % 2 ? 96 : 106, y, w: 400, h: 29, font: f, color: [43, 38, 34], lines: 1, align: 'start' });
  const desk = { sections: [{ i: 0, w: 1440, h: 700, bg: [255, 253, 249, 1], els: [T(1, 83), T(2, 125), T(3, 170), T(4, 240)] }] };
  const styles = { d: { p2: { family: 'Karla', size: 17, weight: 400, caps: false, lineHeight: 1.7, letterSpacing: 0 } } };
  const r = designSections(desk, null, { d: G(216, 95), m: G(158, 59) }, styles, { colours: { palette: { paper: '#FFFDF9' }, themes: {} } });
  const rows = r.sections[0].blocks.map((b) => b.d[2]);
  assert.deepEqual(rows, [1, 3, 5, 7], "each part on its own row, never on the cells of the one above (before: [1, 1, 1, 1])");
  assert.equal(r.sections[0].shift.d, 133);
  assert.ok(r.notes.some((n) => /^NO NATIVE WAY s1: the design's top space 83px is less than the site's section padding 216px/.test(n)), 'noted once');
  // the drawing shows them 133px lower than the design: that is the shift, not a fault to move back
  const drawn = { sections: [{ ...desk.sections[0], els: desk.sections[0].els.map((e) => ({ ...e, y: e.y + 133 })) }] };
  assert.equal(refineRows(r.sections, desk, drawn, G(216, 95), 'd'), 0);
  assert.deepEqual(r.sections[0].blocks.map((b) => b.d[2]), [1, 3, 5, 7]);
});

// Gap 6 (8 Dec 2026): texts closer than one grid row ("01" at y+0, a title at y+28, a line at y+54; the row pitch is
// 35px) snapped onto the same row and printed over each other. Gap 7: a list whose points hold a title was drawn as
// <li><h4>..</h4></li> (the converter refuses markup in a point).
test('measure gaps: texts closer than one row stack in reading order; list points with a title stay a paragraph list', async () => {
  const { designSections, refineRows } = await import('../scripts/design-grid-match.mjs');
  const lines = Array.from({ length: 25 }, (_, i) => 40 + i * 56);
  const G = (top) => ({ lines, colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top, inset: { left: 0, right: 0 } });
  const f = (size, family = 'karla') => ({ family, size, weight: 400, italic: false, lineHeight: size * 1.2, letterSpacing: 0, caps: false });
  const T = (k, y, text, size, o = {}) => ({ kind: 'text', k, text, html: text, x: 96, y, w: 300, h: Math.round(size * 1.2), font: f(size), color: [43, 38, 34], lines: 1, align: 'start', ...o });
  const desk = { sections: [{ i: 0, w: 1440, h: 500, bg: [255, 253, 249, 1], els: [
    { kind: 'shape', k: 1, x: 80, y: 90, w: 400, h: 200, fill: [255, 255, 255], radius: 0 },
    T(2, 100, '01', 22), T(3, 128, 'prenatal support', 22), T(4, 154, 'before birth', 15), T(5, 300, 'a line further down', 17),
    T(6, 360, 'title one text one', 17, { list: 7, marker: { kind: 'number' }, ordered: true, html: '<h4>Title one</h4><p>text one</p>', font: { ...f(17), weight: 700 } }),
    T(8, 400, 'title two text two', 17, { list: 7, marker: { kind: 'number' }, ordered: true, html: '<h4>Title two</h4><p>text two</p>', font: { ...f(17), weight: 700 } })] }] };
  const styles = { d: { h4: { family: 'Karla', size: 17, weight: 700, caps: false, lineHeight: 1.2, letterSpacing: 0 }, p2: { family: 'Karla', size: 17, weight: 400, caps: false, lineHeight: 1.7, letterSpacing: 0 }, p3: { family: 'Karla', size: 15, weight: 400, caps: false, lineHeight: 1.5, letterSpacing: 0 } } };
  const r = designSections(desk, null, { d: G(95), m: G(59) }, styles, { colours: { palette: { paper: '#FFFDF9' }, themes: {} } });
  const B = r.sections[0].blocks; const t = (w) => B.find((b) => (b.words ?? '').toLowerCase() === w);
  // number + title + small text closer than one row = ONE text block with its parts (owner 8 Dec 2026, look kit T3:
  // "number + title + small text" in one block, so nothing prints over anything)
  const stack = B.find((b) => b.parts); const far = t('a line further down');
  assert.deepEqual(stack.parts.map((p) => p.words.toLowerCase()), ['01', 'prenatal support', 'before birth']);
  assert.ok(stack.d[3] - stack.d[2] >= 2, `the block holds all three: ${stack.d}`);
  assert.ok(far.d[2] >= stack.d[3], `the parts below are under it: ${far.d}`);
  const card = B.find((b) => b.type === 'shape'); assert.ok(card.d[3] >= stack.d[3], `the card holds it: ${card.d}`);
  const list = B.find((b) => b.items);
  assert.equal(list.style, 'p2', 'a list takes a paragraph style'); assert.equal(list.ordered, true);
  assert.deepEqual(list.items, ['<strong>Title one</strong><br>text one', '<strong>Title two</strong><br>text two']);
  // the fit pass never moves a text back onto another text's cells (the line below, drawn a row too low, moves up only
  // as far as the end of the stacked block)
  const drawn = { sections: [{ ...desk.sections[0], els: desk.sections[0].els.map((e) => (e.k === 5 ? { ...e, y: e.y + 72 } : e)) }] };
  refineRows(r.sections, desk, drawn, G(95), 'd');
  assert.ok(far.d[2] >= stack.d[3], `still under the stacked block after the fit pass: ${far.d} / ${stack.d}`);
});

// Gap 8 (8 Dec 2026): a button's words were lower-cased, stripped of punctuation and capitalised per word
// ("MassHealth on mass.gov" -> "Masshealth On Mass Gov"): the visitor reads the design's own words.
test('measure gaps (real Chrome): a button keeps its own words', async () => {
  const { measureElements, designSections } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent('<body style="margin:0"><section style="padding:80px"><a href="#" style="display:inline-block;padding:14px 28px;background:#9C3D5E;color:#fff;text-transform:uppercase">MassHealth   on mass.gov</a></section></body>');
    const m = await p.evaluate(measureElements);
    const btn = m.sections[0].els.find((e) => e.kind === 'button');
    assert.equal(btn.label, 'MassHealth on mass.gov', 'the typed words (capitals by CSS stay the button style\'s job)');
    const lines = Array.from({ length: 25 }, (_, i) => 40 + i * 56);
    const G = { lines, colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top: 80, inset: { left: 0, right: 0 } };
    const r = designSections(m, null, { d: G, m: G }, { d: {} }, { colours: { palette: {}, themes: {} } });
    assert.equal(r.sections[0].blocks[0].text, 'MassHealth on mass.gov');
  } finally {
    await b.close();
  }
});

// Gaps 8b + 9 (8 Dec 2026): a button lost its own link (every href was "#"), a section lost its id (the page's anchor
// links broke), a link inside a paragraph was dropped; a <form> was drawn as loose texts and boxes, not the site's
// native Form block; a part marked data-code="<name>" likewise.
test('measure gaps (real Chrome): links, section ids, a form and a code part stay what they are', async () => {
  const { measureElements, designSections } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(`<body style="margin:0"><section id="contact" style="padding:80px">
      <p style="font:17px/1.6 Arial;max-width:500px">Call <a href="tel:+16175550100">our office</a> any day.</p>
      <a href="/book" style="display:inline-block;padding:14px 28px;background:#9C3D5E;color:#fff">Book a visit</a>
      <form style="width:500px;margin-top:24px"><label>Your name</label><input name="n"><label>Your email</label><input name="e">
        <textarea name="m"></textarea><button type="submit">Send</button></form>
      <div data-code="calendar" style="width:300px;height:200px;margin-top:24px;background:#eee"><p>Mon</p><p>Tue</p></div>
    </section></body>`);
    const m = await p.evaluate(measureElements);
    const s = m.sections[0];
    assert.equal(s.id, 'contact');
    assert.equal(s.els.find((e) => e.kind === 'button' && e.label === 'Book a visit')?.href, '/book');
    assert.deepEqual(s.groups.map((g) => [g.kind, g.fields ?? g.part]), [['form', 3], ['code', 'calendar']]);
    const lines = Array.from({ length: 25 }, (_, i) => 40 + i * 56);
    const G = { lines, colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top: 80, inset: { left: 0, right: 0 } };
    const site = { colours: { palette: {}, themes: {} }, forms: { message: { about: 'contact form (7 fields)' }, review: { about: 'review form (3 fields)' } } };
    const r = designSections(m, null, { d: G, m: G }, { d: {} }, site);
    const sec = r.sections[0]; const B = sec.blocks;
    assert.equal(sec.anchor, 'contact', 'the section keeps its id as its anchor');
    assert.equal(B.find((x) => x.type === 'button')?.href, '/book', 'the button keeps its own link');
    assert.ok(B.some((x) => x.type === 'text' && /Call <a href="tel:\+16175550100">our office<\/a> any day/.test(x.words ?? '')), B.map((x) => x.words).join('\n'));
    assert.deepEqual(B.filter((x) => x.type === 'form').map((x) => x.form), ['review'], 'the form with the same number of fields');
    assert.deepEqual(B.filter((x) => x.type === 'code').map((x) => x.part), ['calendar']);
    assert.ok(!B.some((x) => /^(your name|your email|send|mon|tue)$/i.test(x.words ?? x.text ?? '')), 'the parts of a form / code part are not drawn one by one');
    assert.ok(r.mapped.some((x) => /^s1 form "review" -> the site's native Form block/.test(x)), r.mapped.join('\n'));
    // a form the site does not have: on the owner list, its parts stay loose
    const r2 = designSections(m, null, { d: G, m: G }, { d: {} }, { ...site, forms: { message: { about: '(7 fields)' }, review: { about: '(5 fields)' } } });
    assert.ok(r2.notes.some((x) => /^NO NATIVE WAY s1: a form with 3 field\(s\) is not one of the site's forms/.test(x)), r2.notes.join('\n'));
    assert.ok(!r2.sections[0].blocks.some((x) => x.type === 'form'));
  } finally {
    await b.close();
  }
});

// 19 Dec 2026 (Brightleaf Home): an ARCH photo (999px 999px 0 0) was read by its top-left corner only = "round", so the
// converter gave it the oval mask and 7 arches were drawn as ovals. Round = all four corners round.
test('measure (real Chrome): an arch photo is NOT round (no oval mask); a circle photo still is', async () => {
  const { measureElements } = await import('../scripts/design-grid-match.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    const px = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#c66"/></svg>');
    await p.setContent(`<body style="margin:0"><section style="padding:80px;display:flex;gap:40px">
      <div style="width:300px;height:380px;border-radius:999px 999px 0 0;overflow:hidden"><img src="${px}" style="width:100%;height:100%;display:block"></div>
      <div style="width:200px;height:200px;border-radius:50%;overflow:hidden"><img src="${px}" style="width:100%;height:100%;display:block"></div>
    </section></body>`);
    const m = await p.evaluate(measureElements);
    const [arch, circle] = m.sections[0].els.filter((e) => e.kind === 'image').sort((a, c) => a.x - c.x);
    assert.deepEqual(arch.radii, [150, 150, 0, 0]);
    assert.equal(arch.round, undefined, 'an arch is not a round photo');
    assert.equal(circle.round, true);
  } finally {
    await b.close();
  }
});
