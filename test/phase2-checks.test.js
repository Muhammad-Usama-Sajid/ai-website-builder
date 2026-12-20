// PHASE 2, THE CHECKS (owner's 5-phase plan, 10 Dec 2026; knowledge/tool-fix-progress.md): one test per fix, neutral
// data only (no client folder is read).
//   8  no block outside the grid margins (list check, starter, live check)
//   9  phone text: a phone wrap / size is Squarespace's own formula (a limit); a narrow block that could be wider and a
//      phone Scale on a text are faults
//  10  phone layout: a gap / align / space below clearly off (24px) blocks
//  11  hero space, layer order, the form button, links lost, the footer measured on its own
//  12  false items: an italic h3 is no script word; a native circle's ring is no border
//  16b a knowledge use check (underline -> Tertiary, calendar -> Scheduling, round badge -> circle shape)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
  knowledgeFaults, linkFaults, formButtonFaults, phoneTextFaults, heroSpaceFaults, HERO_MIN, insideMargins,
  splitNativeLimits, linkWordsOf, KNOWLEDGE_RULES, measureElements, footerItems,
} from '../scripts/design-grid-match.mjs';
import { marginFaults, phoneScaleFaults, layerFaults } from '../scripts/layout-check.mjs';
import { docLookItems } from '../squarespace/look-rules.mjs';
import { scriptWordsPart } from '../scripts/site-kit.mjs';
import fs from 'node:fs';

const T = (text, x, y, w, h, more = {}) => ({ kind: 'text', text, x, y, w, h, ...more });
const B = (text, x, y, w, h, more = {}) => ({ kind: 'button', text, x, y, w, h, ...more });

test('16b a: an underlined link alone in the design built as a text (+ a line) = KNOWLEDGE NOT USED', () => {
  const a = B('read more', 100, 200, 120, 24, { link: true });
  const ds = { els: [a] }; const gs = { els: [T('read more', 100, 200, 120, 24), { kind: 'line', x: 100, y: 226, w: 120, h: 1 }] };
  const r = knowledgeFaults(ds, gs, [[a, null]], '1440px s1');
  assert.equal(r.length, 1);
  assert.match(r[0], /^1440px s1 BASIC KNOWLEDGE NOT USED \(playbook: An underlined link standing alone\): "read more" is a text \+ a line here -> the native Tertiary button/);
  // the same link built as a button: paired, no item
  assert.deepEqual(knowledgeFaults(ds, { els: [B('read more', 100, 200, 120, 24)] }, [[a, B('read more', 100, 200, 120, 24)]], 'x'), []);
});

test('16b a: a calendar picture needs a native Scheduling block; a code calendar or a round code badge is a fault', () => {
  const ds = { els: [], groups: [{ kind: 'calendar', x: 0, y: 0, w: 300, h: 300 }] };
  const code = knowledgeFaults(ds, { els: [], groups: [{ kind: 'calendar', code: true }] }, [], '390px s2');
  assert.match(code[0], /BASIC KNOWLEDGE NOT USED \(playbook: A calendar picture\): the calendar is drawn by a code block here -> the native Scheduling/);
  assert.match(knowledgeFaults(ds, { els: [] }, [], 'x')[0], /no Scheduling block here/);
  assert.deepEqual(knowledgeFaults(ds, { els: [], scheduling: [{ x: 0, y: 0, w: 300, h: 300 }] }, [], 'x'), [], 'a Scheduling block: no item');
  const badge = knowledgeFaults({ els: [] }, { els: [], codeBadges: [{ x: 10, y: 20, w: 120, h: 120 }] }, [], '1440px s3');
  assert.match(badge[0], /playbook: A round badge \/ seal \/ circle with words\): a code block draws a round badge 120x120 at x 10, y 20 -> a native circle shape \(Stretch OFF\)/);
  // every rule names a real row of the playbook's Owner methods table
  const play = fs.readFileSync(new URL('../knowledge/NATIVE-PLAYBOOK.md', import.meta.url), 'utf8');
  for (const r of KNOWLEDGE_RULES) assert.ok(play.includes(`| ${r.row} |`), `playbook row "${r.row}"`);
});

test('11 links: a linked text or a button address lost on the page = BASIC LINK LOST', () => {
  assert.deepEqual(linkWordsOf('See <a href="/services">our services</a> and <a href="#x">More</a>'), ['our services', 'more']);
  const a = T('see our services', 0, 0, 300, 20, { html: 'see <a href="/services">our services</a>' });
  const r = linkFaults([[a, T('see our services', 0, 0, 300, 20, { html: 'see our services' })]], '1440px s1');
  assert.equal(r.length, 1); assert.match(r[0], /^1440px s1 BASIC LINK LOST "our services": a link in the design/);
  assert.deepEqual(linkFaults([[a, T('see our services', 0, 0, 300, 20, { html: 'see <a href="/s">our services</a>' })]], 'x'), []);
  // (19 Dec 2026, Northwind 2: a link with its colour span INSIDE the <a> carries the measure's colour mark; its digits
  // made "142 47 61 consciousness" and every coloured link read as LOST; fails on the old wordsOf)
  assert.deepEqual(linkWordsOf('<a href="/s?q=c"><span>\u0003142,47,61\u0004Consciousness\u0005</span></a>'), ['consciousness']);
  assert.deepEqual(linkFaults([[T('consciousness', 0, 0, 300, 20, { html: '<a href="/s">Consciousness</a>' }), T('consciousness', 0, 0, 300, 20, { html: '<a href="/s"><span>\u0003142,47,61\u0004Consciousness\u0005</span></a>' })]], 'x'), []);
  const btn = B('Book', 0, 0, 100, 40, { href: '/contact' });
  assert.match(linkFaults([[btn, B('Book', 0, 0, 100, 40, { href: null })]], 'x')[0], /BASIC LINK LOST button "Book": the design's button opens \/contact, here it has no address/);
});

test('11 form button: compared again (missing, no fill, other fill); a matching button = no item', () => {
  const d = { els: [B('Send', 0, 0, 100, 40, { inForm: true, fill: [65, 89, 74, 1] })] };
  assert.match(formButtonFaults(d, { els: [] }, 'x')[0], /BASIC FORM BUTTON button "Send": the design's form button is not on the page/);
  assert.match(formButtonFaults(d, { els: [B('Send', 0, 0, 100, 40, { inForm: true, fill: null })] }, 'x')[0], /no fill here, the design #41594A/);
  assert.match(formButtonFaults(d, { els: [B('Send', 0, 0, 100, 40, { inForm: true, fill: [200, 0, 0, 1] })] }, 'x')[0], /BASIC FORM BUTTON button "Send" fill: design #41594A, here #C80000/);
  assert.deepEqual(formButtonFaults(d, { els: [B('Send', 0, 0, 100, 40, { inForm: true, fill: [65, 89, 74, 1] })] }, 'x'), []);
});

test('9 phone text: a phone wrap / size is a native limit; a narrow block with free room is a fault', () => {
  const { faults, limits } = splitNativeLimits(['390px s1 TEXT SIZE text "a": design 40px, grid 32px', '390px s1 LINE BREAKS text "a": design 2, grid 3', '1440px s1 TEXT SIZE text "a": design 40px, grid 32px']);
  assert.equal(limits.length, 2); assert.ok(limits.every((l) => /^NATIVE LIMIT 390px .* \(the phone text is Squarespace's own formula/.test(l)));
  assert.deepEqual(faults, ['1440px s1 TEXT SIZE text "a": design 40px, grid 32px']);
  const a = T('a long heading', 24, 40, 340, 80, { lines: 2 });
  const narrow = T('a long heading', 24, 40, 160, 160, { lines: 4 });
  const gs = { w: 390, inner: { l: 24, r: 366 }, step: { col: 40 }, els: [narrow] };
  const r = phoneTextFaults(gs, [[a, narrow]], '390px s1', 390);
  assert.equal(r.length, 1); assert.match(r[0], /BASIC PHONE TEXT NARROW text "a long heading": 4 lines here, the design 2; its block is 160px of 342px free/);
  const wide = T('a long heading', 24, 40, 340, 120, { lines: 3 });
  assert.deepEqual(phoneTextFaults({ ...gs, els: [wide] }, [[a, wide]], 'x', 390), [], 'as wide as the grid allows: the wrap is no fault');
  assert.deepEqual(phoneTextFaults(gs, [[a, narrow]], 'x', 1440), [], 'desktop widths: not this check');
  // a neighbour beside it takes the room
  const nb = T('side', 200, 40, 160, 40);
  assert.deepEqual(phoneTextFaults({ ...gs, els: [narrow, nb] }, [[a, narrow]], 'x', 390), []);
  // the list: a phone Scale of its own on a text is a fault; the card method (the same Scale on both) is not
  assert.match(phoneScaleFaults([{ at: 's1 t', type: 'text', design: {}, mdesign: { scale: 80 } }])[0], /^s1 t: PHONE SCALE 80 on a text/);
  assert.deepEqual(phoneScaleFaults([{ at: 's1 t', type: 'text', design: { scale: 90 }, mdesign: { scale: 90 } }]), []);
});

test('11 hero space: 96px on desktop, 64px on a phone, under the header and below the hero', () => {
  assert.deepEqual(HERO_MIN, { desktop: 96, phone: 64 });
  const page = (top, bottomSpace) => ({ header: true, sections: [
    { w: 1440, h: 600, under: 80, els: [T('Hero', 100, top, 600, 80)] },
    { w: 1440, h: 400, els: [T('Next', 100, bottomSpace, 600, 40)] },
  ] });
  assert.deepEqual(heroSpaceFaults(page(96, 0), 1440).filter((x) => !/below/.test(x)), []);
  assert.deepEqual(heroSpaceFaults(page(83, 20), 1440), ['1440px s1 BASIC HERO SPACE: the hero\'s first words are 83px under the header (at least 96px)']);
  const short = page(120, 20); short.sections[0].h = 230; // the hero's last part ends at 200: 30px + 20px
  assert.deepEqual(heroSpaceFaults(short, 1440), ["1440px s1 BASIC HERO SPACE below: 50px between the hero's last part and the next section's first part (at least 96px)"]);
  assert.deepEqual(heroSpaceFaults(page(70, 200), 390), [], 'phone: 64px');
  assert.deepEqual(heroSpaceFaults({ sections: page(10, 0).sections }, 1440), [], 'no header (a design file): not judged here');
  assert.deepEqual(heroSpaceFaults(page(83, 0), 1440, { below: false }).length, 1, 'the gate: only the top');
});

test('8 margins: the starter keeps every block inside lines 2-26 / 2-10; the list check refuses an edge column', () => {
  const blocks = [{ key: 't1', type: 'text', d: [1, 14, 2, 4], m: [1, 11, 2, 4] }, { key: 's1', type: 'scrolling', d: [1, 27, 1, 2], m: [1, 11, 1, 2] }];
  const said = insideMargins(blocks);
  assert.deepEqual(blocks[0].d, [2, 14, 2, 4]); assert.deepEqual(blocks[0].m, [2, 10, 2, 4]);
  assert.deepEqual(blocks[1].d, [1, 27, 1, 2], 'a Scrolling band may run across');
  assert.equal(said.length, 2); assert.match(said[0], /^t1: inside the grid margins on desktop \[1,14,2,4\] -> \[2,14,2,4\]/);
  const f = marginFaults([{ at: 's1 photo', type: 'image', d: [2, 27, 1, 5], m: [2, 10, 1, 5] }, { at: 's1 ok', type: 'text', d: [2, 26, 1, 2], m: [2, 10, 1, 2] }, { at: 's1 hid', type: 'text', d: [2, 26, 1, 2], m: [1, 11, 1, 2], mvis: false }]);
  assert.equal(f.length, 1); assert.match(f[0], /^s1 photo: OUTSIDE THE GRID MARGINS on desktop \[2,27,1,5\]/);
});

test('11 layer order: a block on a photo must be on a higher layer than the photo', () => {
  const photo = { at: 's1 photo', type: 'image', d: [2, 14, 1, 10], z: 20 };
  assert.deepEqual(layerFaults([photo, { at: 's1 seal', type: 'shape', d: [4, 8, 2, 6], z: 25 }]), []);
  const r = layerFaults([{ ...photo, z: undefined }, { at: 's1 seal', type: 'shape', d: [4, 8, 2, 6] }]);
  assert.equal(r.length, 1); assert.match(r[0], /^s1 seal: LAYER ORDER - the shape lies on the photo s1 photo \(desktop\) but its layer 30 is not above the photo's 30/);
  assert.deepEqual(layerFaults([photo, { at: 's1 beside', type: 'text', d: [14, 26, 1, 4] }]), [], 'beside the photo: no item');
  // v8 (owner answer Q-LAYER-BACKING, 11 Dec 2026): a shape set BELOW the photo on purpose, part of it showing = a backing shape
  const back = { at: 's1 back', type: 'shape', d: [8, 16, 5, 12], z: 10 };
  assert.deepEqual(layerFaults([photo, back]), [], 'below the photo, peeking out on the right and below');
  assert.equal(layerFaults([photo, { ...back, z: 20 }]).length, 1, 'the same layer as the photo: still a fault');
  assert.equal(layerFaults([photo, { ...back, d: [4, 10, 2, 8] }]).length, 1, 'wholly under the photo: hidden, still a fault');
  assert.equal(layerFaults([photo, { ...back, type: 'text' }]).length, 1, 'words below a photo: still a fault');
});

test('12 false items: an italic h3 keeps its italic; the ring of a native circle shape is no border', () => {
  const part = scriptWordsPart({ font: 'Great Vibes', color: '#9C3D5E', ratio: 1.1 });
  assert.match(part, /h1 em, \.sqs-html-content h2 em, \.sqs-html-content h4 em \{/); assert.doesNotMatch(part, /h3 em/);
  const shape = (v) => ({ blocks: [{ id: 'b1', definitionName: 'website.components.shape', value: v }] });
  const dark = { containerStyles: { stroke: { style: 'solid', thickness: 2, color: { hslaValue: { hue: 0, saturation: 0, lightness: 0.1, alpha: 1 } } } } };
  const card = docLookItems(shape(dark));
  assert.equal(card.filter((x) => /^BORDER/.test(x)).length, 1, `a card with a dark frame stays an item: ${card}`);
  assert.deepEqual(docLookItems(shape({ ...dark, shape: 'circle' })).filter((x) => /^BORDER/.test(x)), [], 'a step circle ring: no item');
});

test('measure (real Chrome): grid inner edges, a fill-less form submit, a code calendar, a round code badge, Scheduling, the footer alone', async () => {
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright-core');
  const days = Array.from({ length: 28 }, (_, i) => `<span>${i + 1}</span>`).join('');
  const PAGE = `<html><body style="margin:0;font:16px sans-serif">
    <section style="padding:40px 0"><div class="fluid-engine" style="display:grid;grid-template-columns:20px repeat(8,30px) 20px;column-gap:10px">
      <p style="grid-column:2 / 10">Words</p></div>
      <form><input name="a"><button type="submit" style="background:none;border:0">Send now</button></form></section>
    <section style="padding:40px"><div class="sqs-block-code" style="width:300px">${days}</div>
      <div class="sqs-block-code" style="width:120px;margin-top:20px"><div style="width:120px;height:120px;border-radius:50%;background:#41594A;color:#fff">Since 2010</div></div>
      <div class="sqs-block-scheduling" style="width:300px;height:200px;margin-top:20px"></div></section>
    <footer style="padding:40px;background:#2B2622;color:#fff"><p>Footer words</p></footer></body></html>`;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await p.setContent(PAGE);
    const m = await p.evaluate(measureElements);
    assert.equal(m.sections.length, 2, 'the footer is not a page section');
    const [s1, s2] = m.sections;
    assert.deepEqual(s1.inner, { l: 30, r: 340 }, 'line 2 to the second-last line minus its gap');
    assert.ok(s1.els.some((e) => e.kind === 'button' && e.text === 'send now' && e.inForm), 'a form submit without fill is measured');
    assert.ok((s2.groups ?? []).some((g) => g.kind === 'calendar' && g.code), 'a calendar in a real code block');
    assert.equal((s2.codeBadges ?? []).length, 1, 'a round badge drawn by a code block');
    assert.equal((s2.scheduling ?? []).length, 1, 'a native Scheduling block');
    await p.evaluate(() => { window.__measurePart = 'footer'; });
    const f = await p.evaluate(measureElements);
    assert.equal(f.sections.length, 1); assert.ok(f.sections[0].els.some((e) => e.text === 'footer words'));
  } finally { await browser.close(); }
});

test('11 footer: the built footer against the approved footer (her logo picture stays a picture)', () => {
  const sec = (els) => ({ sections: [{ w: 1440, h: 300, bg: [43, 38, 34, 1], els }] });
  const logo = { kind: 'image', x: 100, y: 40, w: 160, h: 60, src: 'logo.png' };
  const words = T('call us', 100, 140, 300, 20, { font: { size: 16, family: 'a', weight: 400, lh: 24 }, color: [255, 255, 255, 1] });
  const d = sec([logo, words]);
  assert.deepEqual(footerItems(d, sec([{ ...logo }, { ...words }]), 1440), [], 'the same footer: no item');
  const asText = footerItems(d, sec([T('her brand', 100, 40, 160, 60), { ...words }]), 1440);
  assert.match(asText[0], /^SITE FOOTER 1440px LOGO PICTURE: the approved footer has 1 picture\(s\), the built footer 0/);
  assert.ok(asText.slice(1).every((x) => x.startsWith('SITE FOOTER ')), asText.join(' | '));
  assert.deepEqual(footerItems(d, { sections: [] }, 390), ['SITE FOOTER 390px: the built site has no footer (the approved design has one)']);
  assert.deepEqual(footerItems({ sections: [] }, d, 1440), [], 'no footer in the design: nothing to compare');
});

// OWNER ANSWER Q-P2-MARGINS (10 Dec 2026): "photos / image blocks may touch the page edge ONLY when the approved design
// shows it. Text, buttons and other content: never."
test('margins answer: a photo the design shows to the page edge keeps its edge column; nothing else does', async () => {
  const { photoBleed, edgePhotoFaults } = await import('../scripts/design-grid-match.mjs');
  const { pageRuleFaults } = await import('../squarespace/live-check.mjs');
  assert.deepEqual(photoBleed({ x: 0, w: 700 }, 1440, { x: 20, w: 350 }, 390), ['d']);
  assert.deepEqual(photoBleed({ x: 740, w: 700 }, 1440, { x: 0, w: 390 }, 390), ['d', 'm']);
  assert.deepEqual(photoBleed({ x: 140, w: 600 }, 1440), []);
  // the starter: the marked photo stays at the edge, a text beside it moves inside
  const blocks = [{ key: 'p', type: 'image', bleed: ['d'], d: [1, 14, 1, 10], m: [1, 11, 1, 5] }, { key: 't', type: 'text', bleed: ['d'], d: [1, 14, 10, 12], m: [2, 10, 5, 6] }];
  insideMargins(blocks);
  assert.deepEqual(blocks[0].d, [1, 14, 1, 10], 'the photo keeps the edge on desktop (the design shows it)');
  assert.deepEqual(blocks[0].m, [2, 10, 1, 5], 'not on the phone (the design keeps it inside there)');
  assert.deepEqual(blocks[1].d, [2, 14, 10, 12], 'a text never stays at the edge');
  // the list check: a marked photo passes on its device; a mark on another kind or a wrong value is a fault
  assert.deepEqual(marginFaults([{ at: 's1 p', type: 'image', bleed: ['d'], d: [1, 14, 1, 10], m: [2, 10, 1, 5] }]), []);
  assert.match(marginFaults([{ at: 's1 p', type: 'image', bleed: ['d'], d: [2, 14, 1, 10], m: [1, 11, 1, 5] }])[0], /OUTSIDE THE GRID MARGINS on phone/);
  assert.match(marginFaults([{ at: 's1 t', type: 'text', bleed: ['d'], d: [1, 14, 1, 2], m: [2, 10, 1, 2] }]).join(' '), /BLEED \["d"\] on a text block: only a photo/);
  assert.match(marginFaults([{ at: 's1 p', type: 'image', bleed: ['x'], d: [2, 14, 1, 10], m: [2, 10, 1, 5] }])[0], /BLEED \["x"\]/);
  // the live check: the saved photo on the marked columns passes; another photo at the edge does not
  const img = (D) => ({ v: { value: { imageId: 'i' } }, D, M: [1, 8, 0, 4], dv: true, mv: true, dz: 20, mz: 20 });
  assert.deepEqual(pageRuleFaults([img([0, 12, 0, 9])], 1, [{ type: 'image', bleed: ['d'], d: [1, 14, 1, 10] }]), []);
  assert.match(pageRuleFaults([img([0, 12, 0, 9])], 1, [])[0], /LIVE CHECK s1: image \[0,12,0,9\] OUTSIDE THE GRID MARGINS on desktop/);
  // the compare: at the edge here, inside in the approved design = a fault; at the edge in both = none
  const a = { kind: 'image', x: 140, y: 0, w: 600, h: 400, src: 'p.jpg' }; const b = { ...a, x: 0, w: 740 };
  assert.match(edgePhotoFaults({ w: 1440 }, { w: 1440 }, [[a, b]], '1440px s1')[0], /^1440px s1 BASIC PHOTO AT THE PAGE EDGE picture p\.jpg 600x400: it touches the page edge here/);
  assert.deepEqual(edgePhotoFaults({ w: 1440 }, { w: 1440 }, [[{ ...a, x: 0 }, b]], 'x'), []);
});

test('margins answer (real Chrome): the starter marks a design photo at the page edge; the grid page and the converter keep the mark', async () => {
  const require = createRequire(import.meta.url);
  const { chromium } = require('playwright-core');
  const { designSections } = await import('../scripts/design-grid-match.mjs');
  const { casePage, caseSite, CASE_GEO, CASE_STYLES } = await import('../scripts/knowledge-coverage.mjs');
  const { sectionStarter } = await import('../scripts/grid-design.mjs');
  const { toList, readDesign } = await import('../scripts/html-to-layout.mjs');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(casePage('<section><img src="PHOTO" style="display:block;margin-left:-140px;width:700px;height:400px;object-fit:cover"><p>Words beside</p></section><section><img src="PHOTO" style="display:block;width:500px;height:300px;object-fit:cover"></section>'));
    const r = designSections(await p.evaluate(measureElements), null, { d: CASE_GEO, m: CASE_GEO }, { d: CASE_STYLES, m: CASE_STYLES }, caseSite());
    const [edge, inside] = r.sections.map((s) => s.blocks.find((x) => x.type === 'image'));
    assert.deepEqual(edge.bleed, ['d']); assert.equal(edge.d[0], 1, 'the photo keeps the edge column');
    assert.equal(inside.bleed, undefined); assert.ok(inside.d[0] >= 2);
    assert.ok(r.sections[0].blocks.filter((x) => x.type === 'text').every((x) => x.d[0] >= 2), 'the words stay inside');
    // the grid page draws the mark and the converter reads it back
    const site = { colours: { palette: { paper: '#FFFDF9', ink: '#2B2622' }, themes: { white: { background: 'paper', heading: 'ink', body: 'ink', label: 'ink' } } }, images: { ph: { file: 'ph.jpg' } } };
    const sec = sectionStarter({ theme: 'white', rows: { d: 16, m: 14 }, blocks: [{ key: 'ph', at: 's1 ph', type: 'image', img: 'ph', alt: '', bleed: ['d'], d: [1, 14, 1, 9], m: [2, 10, 1, 7] }] }, 1, { samples: { gridCss: '', section: '<section class="page-section %%THEMECLS%%" data-section-theme="%%THEME%%" data-section-id="%%SID%%" id="%%ANCHOR%%">%%BG%%<div class="content-wrapper"><div class="content">%%FE%%</div></div></section>' }, site, codeOf: () => '' });
    assert.match(sec, /data-bleed="d"/);
    await p.setContent(`<!doctype html><head><style>.fe{display:grid;grid-template-columns:repeat(26,48px);grid-template-rows:repeat(16,30px)}.fe>.b{grid-area:var(--d);position:relative}</style></head><body>${sec}</body>`);
    const got = toList(await p.evaluate(readDesign), site, { page: 'p', title: 'P' }).list.sections.flatMap((x) => x.blocks);
    assert.deepEqual(got.find((x) => x.type === 'image')?.bleed, ['d'], JSON.stringify(got));
  } finally { await b.close(); }
});
