// Owner 8 Dec 2026 (tool consolidation item 16): "SCALE TEXT: the block list, the converter, the design
// drawing and the builder must support Squarespace's native Scale text (a one-line text fills its block width; map row
// text.scale-text, page data <div class="sqsrte-scaled-text-container"><span class="sqsrte-scaled-text"><hN>...), so big
// script lines match the approved size." Live (practice site, measured 8 Dec 2026): Squarespace's script gives the span
// an inline font-size (1 decimal) so the line is exactly the block width; the drawings run the same rule (SCALE_TEXT).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { textHtml, expandPage } from '../squarespace/layout-list.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { toList } from '../scripts/html-to-layout.mjs';
import { SCALE_TEXT } from '../scripts/design-from-layout.mjs';
import { blockStarter } from '../scripts/grid-design.mjs';

const site = { colours: { palette: { ink: '#0E2A3B', ivory: '#FAF6EE' }, themes: { white: { background: 'ivory', heading: 'ink', body: 'ink', label: 'ink', button: 'ink', buttonText: 'ivory', overlay: 'ink' } }, photoOverlay: 'ink' }, images: {} };

test('"scale": true writes Squarespace\'s own Scale text markup (the builder and the drawings use the same html)', () => {
  assert.equal(textHtml({ style: 'h2', words: 'every step of the way', scale: true }), '<div class="sqsrte-scaled-text-container"><span class="sqsrte-scaled-text"><h2 style="white-space:pre-wrap;" data-rte-preserve-empty="true">every step of the way</h2></span></div>');
  assert.doesNotMatch(textHtml({ style: 'h2', words: 'x' }), /scaled/, 'without it: a normal text');
  assert.match(blockStarter({ type: 'text', style: 'h2', words: 'Support', scale: true, d: [2, 12, 1, 3], m: [2, 10, 1, 3] }, site), /<div class="sqsrte-scaled-text-container"><span class="sqsrte-scaled-text"><h2/, 'the grid page draws it');
});

test('the list check: Scale text is one line (no list, no <br>, no card); the converter reads it back', () => {
  const s2 = { units: {}, look: { css: [], code: {} }, images: {} };
  const f = (b) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 6, m: 6 }, blocks: [{ key: 't', type: 'text', style: 'h2', words: 'Support', d: [2, 12, 1, 3], m: [2, 10, 1, 3], ...b }] }] }, s2), s2).faults.filter((t) => /scale|Scale|field/.test(t));
  assert.deepEqual(f({ scale: true }), []);
  assert.ok(f({ scale: true, words: 'Support<br>Educate' }).some((t) => /Scale text is ONE line/.test(t)));
  assert.ok(f({ scale: 'yes' }).some((t) => /scale is true or false/.test(t)));
  const read = (scale) => [{ theme: 'white', bg: 'rgba(0, 0, 0, 0)', rd: 6, rm: 6, blocks: [{ kind: 'text', cls: 'fe-block b t h2', tag: 'div', d: '1/2/3/12', m: '1/2/3/10', kids: 1, tagIn: 'h2', inner: 'every step of the way', kidCls: '', color: 'rgb(14, 42, 59)', align: 'start', card: null, scale }] }];
  const r = toList(read(true), site, { page: 'p', title: 'P' });
  assert.deepEqual(r.faults, []);
  assert.equal(r.list.sections[0].blocks[0].scale, true);
  assert.equal(toList(read(false), site, { page: 'p', title: 'P' }).list.sections[0].blocks[0].scale, undefined);
});

test('the drawing sizes a scaled line as the live script does: the line fills its block width (real Chrome)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(`<!doctype html><body style="margin:0;font-family:Georgia,serif"><div id="blk" style="width:562px">${textHtml({ style: 'h2', words: 'Scaled heading', scale: true })}</div>
      <div id="ph" style="width:343px">${textHtml({ style: 'p1', words: 'every step of the way', scale: true })}</div>${SCALE_TEXT}</body>`);
    await p.waitForTimeout(300);
    const m = await p.evaluate(() => ['blk', 'ph'].map((id) => { const s = document.querySelector(`#${id} .sqsrte-scaled-text`); const h = s.firstElementChild; return { box: document.getElementById(id).getBoundingClientRect().width, line: s.getBoundingClientRect().width, fs: s.style.fontSize, hfs: getComputedStyle(h).fontSize, lines: Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight === 'normal' ? parseFloat(getComputedStyle(h).fontSize) * 1.2 : getComputedStyle(h).lineHeight)) }; }));
    for (const x of m) {
      assert.ok(x.line <= x.box + 0.5 && x.line >= x.box - 2, `the line fills its block: ${x.line} of ${x.box}px`);
      assert.match(x.fs, /^\d+(\.\d)?px$/, 'an inline size with one decimal, as live');
      assert.equal(x.hfs, x.fs, 'the line takes that size');
      assert.equal(x.lines, 1, 'one line');
    }
    assert.ok(parseFloat(m[0].fs) > 40, `a big heading (${m[0].fs})`);
  } finally { await b.close(); }
});

// The Stacy chat (8 Dec 2026): in grid-look-<page>.html every scaled line sat at left -9226px (in the page at the right
// size, but off screen), so the round compare called each Scale text MISSING / PLACE. The site's own CSS (measured in
// the practice shell: position:absolute; left:-10000px) hides it until Squarespace's script runs; the drawing undoes it.
test('the drawing shows a scaled line IN its block, also under the site\'s own hiding rule (real Chrome)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(`<!doctype html><head><style>.sqsrte-scaled-text{position:absolute;left:-10000px}</style></head><body style="margin:0;font-family:Georgia,serif">
      <div id="blk" style="position:relative;margin-left:200px;width:562px">${textHtml({ style: 'h2', words: 'Scaled heading', scale: true })}</div>${SCALE_TEXT}</body>`);
    await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const s = document.querySelector('#blk .sqsrte-scaled-text').getBoundingClientRect(); const k = document.getElementById('blk').getBoundingClientRect(); return { left: s.left, right: s.right, kl: k.left, kr: k.right, kh: k.height }; });
    assert.ok(r.left >= r.kl - 0.5 && r.right <= r.kr + 0.5, `inside its block: ${r.left}..${r.right} in ${r.kl}..${r.kr}`);
    assert.ok(r.kh > 40, `the block holds the line (height ${r.kh}px)`);
  } finally { await b.close(); }
});
