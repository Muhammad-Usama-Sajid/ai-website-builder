// BEFORE THE STACY SERVICES BUILD (owner 8 Dec 2026), for every site:
// 1. ONE TRUTH: the starter page and the look page are measured the same way (the look page drew its sections at the
//    shell's Medium height, 66vh + 95px, so one chat counted 0 basic faults and the other 1, a 203px band); "Apply the
//    one-text-block rule (number + title + small text) so the strip is compact" (look kit T3 / T4).
// 2. "Buttons must never break onto 2 lines: widen them, count it as a basic fault."
// 3. TEST BUILD: "a page may be built on a HIDDEN page for a test when it has 0 basic faults, even if other faults remain.
//    The other faults are listed by kind with reasons ... 'done' for real (publishable) still needs all real faults fixed
//    or explained."
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { textStacks, designSections, widenButtons } from '../scripts/design-grid-match.mjs';
import { textHtml, expandPage } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { blockStarter, faultKind, faultsByKind, testBuildRefusal, parseRounds, roundFaultLines } from '../scripts/grid-design.mjs';
import { toList } from '../scripts/html-to-layout.mjs';
import { sectionHtml } from '../scripts/design-from-layout.mjs';
import { stampList, testBuildOf, pageTestBuild } from '../squarespace/list-origin.mjs';
import { gatePassed } from '../squarespace/parts-check.mjs';

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const SITE = () => {
  const s = { colours: { palette: { paper: '#FFFDF9', cream: '#FAF5EE', rose: '#9C3D5E', forest: '#41594A', ink: '#2B2622' },
    themes: { white: { background: 'paper', heading: 'ink', body: 'ink' } } }, images: { p1: { file: 'images/p1.jpg' } }, look: { css: [], code: {} }, units: {} };
  Object.defineProperty(s, '__slots', { value: { white: '#FFFDF9', lightAccent: '#FAF5EE', accent: '#9C3D5E', darkAccent: '#41594A', black: '#2B2622' }, enumerable: false });
  return s;
};
const T = (k, x, y, w, h, o = {}) => ({ kind: 'text', k, tag: 'p', text: `t${k}`, html: `t${k}`, x, y, w, h, lines: 1, align: 'left', color: rgb('#2B2622'), font: { family: 'karla', size: 17, weight: 400 }, ...o });
const GEO = { lines: [0, 140, 189, 238, 287, 336, 385, 434, 483, 532, 581, 630, 679, 728], colGap: 11, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };

test('one text block: number + title + small text stacked close in each column of a strip; texts apart stay apart; Scale text alone', () => {
  // a 4-column step strip (number, title, small text) under a heading 100px above it
  const els = [T(1, 140, 20, 600, 40)];
  for (let c = 0; c < 4; c++) { const x = 140 + c * 300; els.push(T(10 + c * 3, x, 160, 40, 30), T(11 + c * 3, x, 196, 220, 28), T(12 + c * 3, x, 230, 240, 50)); }
  // the phone: the columns one under the other, each still stacked close
  const byK = new Map(els.map((e) => [e.k, { ...e, x: 20, y: e.k < 10 ? 20 : 300 + Math.floor((e.k - 10) / 3) * 200 + (e.y - 160) }]));
  const st = textStacks({ els }, { els: [...byK.values()] }, byK, { d: GEO, m: GEO });
  assert.deepEqual([...st.entries()].map(([k, r]) => [k, r.map((x) => x.k)]), [[10, [10, 11, 12]], [13, [13, 14, 15]], [16, [16, 17, 18]], [19, [19, 20, 21]]]);
  // apart (more than one grid row), beside (another left edge), on the phone apart, or one of them Scale text: no stack
  assert.equal(textStacks({ els: [T(1, 0, 0, 100, 20), T(2, 0, 60, 100, 20)] }, null, new Map(), { d: GEO }).size, 0);
  assert.equal(textStacks({ els: [T(1, 0, 0, 100, 20), T(2, 90, 22, 100, 20)] }, null, new Map(), { d: GEO }).size, 0);
  const two = [T(1, 0, 0, 100, 20), T(2, 0, 22, 100, 20)];
  assert.equal(textStacks({ els: two }, { els: [] }, new Map([[1, T(1, 0, 0, 100, 20)], [2, T(2, 0, 90, 100, 20)]]), { d: GEO, m: GEO }).size, 0);
  assert.equal(textStacks({ els: two }, null, new Map(), { d: GEO }, () => false, (x) => x.k === 1).size, 0);
  // a big number's words box may reach into the text under it (line height under 1): still "under" it
  assert.equal(textStacks({ els: [T(1, 0, 0, 100, 60), T(2, 0, 50, 100, 20)] }, null, new Map(), { d: GEO }).size, 1);
});

test('the measure: a stack is ONE text block with parts, each its own style and colour', () => {
  const s = SITE(); const st = { h3: { family: 'Cormorant', size: 30, weight: 400 }, p2: { family: 'Karla', size: 17, weight: 400 }, p3: { family: 'Karla', size: 14, weight: 400 } };
  const els = [T(1, 140, 40, 300, 36, { tag: 'h3', font: { family: 'cormorant', size: 30, weight: 400 }, html: '01' }), T(2, 140, 78, 300, 24, { html: 'Call', color: rgb('#9C3D5E') }), T(3, 140, 104, 300, 20, { font: { family: 'karla', size: 14, weight: 400 }, html: 'We talk' })];
  const r = designSections({ sections: [{ w: 1440, h: 300, bg: [255, 253, 249], els }] }, null, { d: GEO, m: GEO }, { d: st, m: st }, s);
  const b = r.sections[0].blocks; assert.equal(b.length, 1, JSON.stringify(b));
  // (the measure names a colour by the site list's palette; the converter writes the site colour's name)
  assert.deepEqual(b[0].parts, [{ style: 'h3', words: '01', color: 'ink' }, { style: 'p2', words: 'Call', color: 'rose' }, { style: 'p3', words: 'We talk', color: 'ink' }]);
  assert.equal(b[0].style, 'h3'); assert.deepEqual(b[0].dks, [1, 2, 3]);
  assert.ok(r.mapped.some((l) => /3 texts stacked close -> ONE text block \(h3 \+ p2 \+ p3; look kit T3\)/.test(l)), r.mapped.join('\n'));
});

test('parts through the whole path: the list check, the native html (build), the drawing and the converter', () => {
  const s = SITE();
  const good = { key: 'a', type: 'text', style: 'h3', parts: [{ style: 'h3', words: '01' }, { style: 'p3', words: 'Call', color: 'accent' }, { style: 'mono', words: 'Note' }], d: [2, 8, 1, 4], m: [2, 10, 1, 4] };
  const f = (b) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 6, m: 6 }, blocks: [b] }] }, s), s).faults.filter((t) => /part|style|colour|words/i.test(t));
  assert.deepEqual(f(good), []);
  assert.ok(f({ ...good, parts: [good.parts[0]] }).some((t) => /2 or more/.test(t)));
  assert.ok(f({ ...good, words: 'x' }).some((t) => /one of them/.test(t)));
  assert.ok(f({ ...good, color: 'accent' }).some((t) => /no own colour/.test(t)));
  assert.ok(f({ ...good, parts: [{ style: 'h9', words: 'x' }, good.parts[1]] }).some((t) => /part 1: text style "h9"/.test(t)));
  assert.ok(f({ ...good, parts: [good.parts[0], { style: 'mono', words: 'x', color: 'accent' }] }).some((t) => /part 2: no colour on Monospace/.test(t)));
  assert.ok(f({ ...good, style: 'p3' }).some((t) => /first part's \(h3\)/.test(t)));
  // the native html: one element per part, each its own style; the part's colour as the editor writes it
  const h = textHtml(good);
  assert.match(h, /^<h3 [^>]*>01<\/h3><p class="sqsrte-small"[^>]*><span class="sqsrte-text-color--accent">Call<\/span><\/p><pre><code>NOTE<\/code><\/pre>$/);
  // the drawing: the part's colour on its own element, in front of its own style (one style attribute)
  assert.match(blockStarter({ ...good, at: 's1 a' }, s), /<p class="sqsrte-small" style="color:hsla\(var\(--accent-hsl\), 1\);white-space:pre-wrap;"/);
  // the converter: the parts back, each style from its own element, the colour by its site name
  const read = [{ theme: 'white', bg: 'rgba(0, 0, 0, 0)', rd: 6, rm: 6, blocks: [{ kind: 'text', cls: 'fe-block b t h3', tag: 'div', d: '1/2/4/8', m: '1/2/4/10', kids: 3,
    parts: [{ tag: 'H3', cls: '', inner: '01', color: 'rgb(43, 38, 34)', align: 'left' }, { tag: 'P', cls: 'sqsrte-small', inner: 'Call', color: 'rgb(156, 61, 94)', align: 'left' }, { tag: 'PRE', cls: '', inner: 'Note', color: 'rgb(43, 38, 34)', align: 'left' }] }] }];
  const r = toList(read, s, { page: 'p', title: 'P' });
  assert.deepEqual(r.faults, []);
  assert.deepEqual(r.list.sections[0].blocks[0].parts, [{ style: 'h3', words: '01' }, { style: 'p3', words: 'Call', color: 'accent' }, { style: 'mono', words: 'Note' }]);
  assert.equal(r.list.sections[0].blocks[0].style, 'h3');
});

test('a button on 2 lines gets wider: inside its card, never onto another block', () => {
  const sec = { blocks: [
    { dk: 9, type: 'shape', d: [1, 7, 1, 4] },
    { dk: 5, type: 'button', d: [2, 4, 2, 3] },
    { dk: 6, type: 'text', d: [5, 8, 2, 3] },
  ] };
  const ds = { els: [{ kind: 'shape', k: 9, x: 0, y: 0, w: 600, h: 200 }, { kind: 'button', k: 5, text: 'ask about prenatal support', x: 40, y: 60, w: 200, h: 50 }] };
  const gs = { els: [{ kind: 'button', text: 'ask about prenatal support', lines: 2 }] };
  assert.equal(widenButtons(sec, ds, gs, 'd', 12), 1);
  // a left-aligned button widens to the right only, up to the text (col 5); never to the left into the edge column
  // (owner 9 Dec 2026, root causes: the hero button at x 0)
  assert.deepEqual(sec.blocks[1].d, [2, 5, 2, 3]);
  assert.equal(widenButtons(sec, ds, { els: [{ kind: 'button', text: 'ask about prenatal support', lines: 1 }] }, 'd', 12), 0, 'one line: nothing moves');
});

test('the wrapped button and the test build: fault kinds, the test gate, the TEST mark closes the real gate', () => {
  assert.equal(faultKind('- FAULT DESIGN 390px s7 ALIGN text "a" + shape 1x1'), 'ALIGN');
  assert.equal(faultKind('- FAULT DESIGN 1440px s2 BASIC EMPTY BAND: an empty band of 203px'), 'BASIC EMPTY BAND');
  assert.equal(faultKind('- FAULT 1024px: s5 b10: the button "Ask" breaks onto two lines: a wider place'), 'BASIC WRAPPED BUTTON');
  assert.equal(faultKind('- FAULT 390px: LOOK 0px box-edge "x" 0px from its box'), 'LOOK box-edge');
  assert.equal(faultKind('DESIGN 390px s7 b4: the text does not fit its 11 row(s) (needs 476px)'), 'the text does not fit its');
  const md = (lines, hash = 'abcdef123456') => `# Look rounds\n\n## Round 1 (2026-12-08T10:00): ${lines.length} fault(s), page ${hash}\nfixed the strip\n${lines.map((l) => `- FAULT ${l}`).join('\n')}\n`;
  const other = ['DESIGN 390px s7 ALIGN text "a" + shape 1x1', 'DESIGN 390px s7 ALIGN text "b" + shape 1x1', '1440px: LOOK 14px box-edge "x" 14px'];
  assert.equal(testBuildRefusal(parseRounds(md(other)), 'abcdef123456'), null, 'other faults may remain');
  // THE GATE (owner 9 Dec 2026): a text on its card's edge at a phone width blocks now (build-gate.test.js)
  assert.match(testBuildRefusal(parseRounds(md([...other, '390px: LOOK 0px box-edge "x" 0px'])), 'abcdef123456'), /1 LOOK box-edge/);
  assert.match(testBuildRefusal(parseRounds(md([...other, '1024px: s5 b10: the button "Ask" breaks onto two lines: x'])), 'abcdef123456'), /1 BASIC WRAPPED BUTTON/);
  assert.match(testBuildRefusal(parseRounds(md([...other, 'DESIGN 1440px s2 BASIC EMPTY BAND: 203px'])), 'abcdef123456'), /1 BASIC EMPTY BAND/);
  assert.match(testBuildRefusal(parseRounds(md(other)), '999999999999'), /changed after round 1/);
  assert.match(testBuildRefusal([], 'x'), /no look round/);
  const k = faultsByKind(roundFaultLines(parseRounds(md(other))[0]));
  assert.deepEqual(Object.keys(k), ['ALIGN', 'LOOK box-edge']); assert.equal(k.ALIGN.count, 2); assert.match(k.ALIGN.lines[0], /^DESIGN 390px s7 ALIGN/);
  // the converter's stamp carries the TEST mark; a client with a TEST list never passes the real gate
  const list = stampList({ page: 'p', sections: [] }, { gridRel: 'design/grid-p.html', gridText: '<html></html>', test: { at: 'now', record: 'design/layout/build/p-test-build.json' } });
  assert.deepEqual(testBuildOf(list), { at: 'now', record: 'design/layout/build/p-test-build.json' });
  assert.equal(testBuildOf(stampList({ page: 'p', sections: [] }, { gridRel: 'g', gridText: '' })), null);
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-')); const layout = path.join(data, 'clients', 'zz', 'design', 'layout');
  try {
    fs.mkdirSync(layout, { recursive: true }); fs.writeFileSync(path.join(layout, 'p.json'), JSON.stringify(list));
    assert.ok(pageTestBuild(path.join(data, 'clients', 'zz'), 'p'));
    assert.equal(gatePassed('zz', 'p', { data }), false);
  } finally { fs.rmSync(data, { recursive: true, force: true }); }
});

test('one truth: the look page draws a section at the build\'s own height setting (custom), never the shell\'s Medium', () => {
  const samples = { gridCss: '', section: '<section class="page-section section-height--medium content-width--wide" data-section-theme="%%THEME%%" data-section-id="%%SID%%">%%BG%%%%FE%%</section>' };
  const h = sectionHtml({ theme: 'white', rows: { d: 4, m: 4 }, blocks: [] }, 'L1', { samples, site: SITE(), look: { codeOf: () => '' } });
  assert.match(h, /class="page-section section-height--custom content-width--wide"/);
  assert.ok(!/section-height--medium/.test(h));
});
