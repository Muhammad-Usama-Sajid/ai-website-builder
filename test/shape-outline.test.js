// THE SHAPE BLOCK'S OUTLINE AND STRETCH (owner 9 Dec 2026, method 4: a number circle = a native CIRCLE shape with
// Stretch OFF, so it stays a true circle at every size; the root cause: the native survey never mapped Stretch, so the
// builder could not write it). Squarespace stores them as value.shape (rectangle / circle / arched-window) and
// containerStyles.stretchedToFill (true = fill the block: a circle becomes an oval; false = keep the proportions).
// Neutral made-up data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { blockStarter, sectionStarter } from '../scripts/grid-design.mjs';
import { toList, readDesign } from '../scripts/html-to-layout.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';
import { shapeContainer } from '../scripts/design-from-layout.mjs';
import { checkExpanded } from '../scripts/layout-check.mjs';
import { expandPage } from '../squarespace/layout-list.mjs';

const site = { colours: { palette: { paper: '#FFFDF9', sage: '#9DB49A', ink: '#2B2622' }, themes: { white: { background: 'paper', heading: 'ink', body: 'ink', label: 'ink', button: 'ink', buttonText: 'paper', overlay: 'ink' } }, photoOverlay: 'ink' } };
const circle = { type: 'shape', at: 's1 c1', fill: 'paper', stroke: { color: 'sage', alpha: 1, w: 1 }, outline: 'circle', stretch: false, d: [3, 5, 2, 4], m: [2, 4, 2, 4] };

test('the builder writes the outline (value.shape) and Stretch OFF (containerStyles.stretchedToFill false), no corner radius', () => {
  const ctx = { nativeColor: (c) => ({ c }) };
  const v = partOf(circle, ctx).value;
  assert.equal(v.shape, 'circle'); assert.equal(v.containerStyles.stretchedToFill, false); assert.ok(v.containerStyles.stroke, 'the ring stays');
  assert.equal(v.borderRadii, undefined, 'a circle takes no corner radius');
  const plain = partOf({ type: 'shape', at: 's1 r', fill: 'paper', radius: 6, d: [3, 9, 2, 6], m: [2, 6, 2, 6] }, ctx).value;
  // owner 11 Dec 2026: every shape setting explicit (a card left to Squarespace's default was saved Stretch OFF)
  assert.equal(plain.shape, 'rectangle'); assert.equal(plain.containerStyles.stretchedToFill, true, 'a card: Stretch ON, written');
  assert.equal(partOf({ ...circle, stretch: undefined }, ctx).value.containerStyles.stretchedToFill, false, 'a circle with no value: Stretch OFF, written');
  assert.equal(partOf({ ...circle, stretch: true }, ctx).value.containerStyles.stretchedToFill, true);
});

test('the list check: outline rectangle / circle / arched-window, stretch true / false, a circle takes no radius', () => {
  const s2 = { units: {}, look: { css: [], code: {} }, images: {}, colours: site.colours };
  const f = (b) => checkExpanded(expandPage({ page: 'p', sections: [{ rows: { d: 8, m: 8 }, blocks: [{ key: 'c', ...b }] }] }, s2), s2).faults.filter((l) => /outline|stretch|radius|field/.test(l));
  assert.deepEqual(f(circle), []);
  assert.ok(f({ ...circle, outline: 'star' }).some((l) => /outline "star"/.test(l)));
  assert.ok(f({ ...circle, stretch: 'no' }).some((l) => /stretch is true or false/.test(l)));
  assert.ok(f({ ...circle, radius: 30 }).some((l) => /a circle outline takes no radius/.test(l)));
});

test('the drawing and the grid page draw a no-stretch circle as a true circle in its block, a stretched one as an oval', () => {
  const ink = (c) => `#${c}`;
  const off = shapeContainer(circle, ink, () => '#9DB49A'); const on = shapeContainer({ ...circle, stretch: true }, ink, () => '#9DB49A');
  assert.match(off, /width:min\(100cqw,100cqh\);height:min\(100cqw,100cqh\)/); assert.match(off, /border-radius:50%/); assert.doesNotMatch(off, /data-stretched-to-fill/);
  assert.match(on, /width:100%;height:100%/); assert.match(on, /data-stretched-to-fill=""/);
  const g = blockStarter(circle, site);
  assert.match(g, /data-shape="circle" data-stretch="false"/); assert.match(g, /class="sh-outline"[^>]*min\(100cqw,100cqh\)/);
});

test('a no-stretch circle round trip (real Chrome): drawn round in a wide block, read back with its outline and stretch', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  let read; let box;
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    await p.setContent(`<!doctype html><head><style>.fe{display:grid;grid-template-columns:repeat(26,48px);grid-template-rows:repeat(8,30px)}.fe>.b{grid-area:var(--d);position:relative}.fe>.b.shape{align-self:stretch}</style></head><body>${sectionStarter({ theme: 'white', rows: { d: 8, m: 8 }, blocks: [{ ...circle, d: [3, 7, 2, 4] }] }, 1, { samples: { gridCss: '.fe{display:grid;grid-template-columns:repeat(26,48px);grid-template-rows:repeat(8,30px)}.fe>.b{grid-area:var(--d)}.fe>.b.shape{align-self:stretch}', section: '<section class="page-section %%THEMECLS%%" data-section-theme="%%THEME%%" data-section-id="%%SID%%" id="%%ANCHOR%%">%%BG%%<div class="content-wrapper"><div class="content">%%FE%%</div></div></section>' }, site, codeOf: () => '' })}</body>`);
    box = await p.evaluate(() => { const r = document.querySelector('.sh-outline').getBoundingClientRect(); const B = document.querySelector('.b.shape').getBoundingClientRect(); return { w: r.width, h: r.height, bw: B.width, bh: B.height }; });
    read = await p.evaluate(readDesign);
  } finally { await b.close(); }
  assert.ok(box.bw > box.bh + 20, `a wide block (${box.bw}x${box.bh})`); assert.ok(Math.abs(box.w - box.h) < 1, `the circle is round (${box.w}x${box.h})`);
  const r = toList(read, site, { page: 'p', title: 'P' });
  const sh = r.list.sections.flatMap((s) => s.blocks).find((x) => x.type === 'shape');
  assert.equal(sh.outline, 'circle'); assert.equal(sh.stretch, false); assert.equal(sh.radius, undefined, 'no "50%" read as 50px'); assert.equal(sh.fill, '#FFFDF9', 'its colour (the converter keeps a shape colour as its code)');
});

// owner 11 Dec 2026: a shape block the save adds or changes without its outline or Stretch is refused before the save
test('the pre-save check refuses a shape without outline or Stretch; an untouched old shape is not judged', async () => {
  const { shapeSettingRefusal } = await import('../squarespace/code-rules.mjs');
  const sh = (id, value) => ({ id, definitionName: 'website.components.shape', value });
  const doc = (...b) => ({ sections: [{ fluidEngineContext: { gridContents: b.map((c) => ({ content: { value: c } })) } }] });
  const ok = sh('a', { shape: 'rectangle', containerStyles: { stretchedToFill: true } });
  assert.equal(shapeSettingRefusal(doc(), doc(ok)), null);
  assert.match(shapeSettingRefusal(doc(), doc(sh('b', { shape: 'rectangle' }))), /^SHAPE SETTING MISSING: NOT SAVED - 1 shape block\(s\).*b: no Stretch/);
  assert.match(shapeSettingRefusal(doc(), doc(sh('c', { containerStyles: { stretchedToFill: false } }))), /c: no its outline/);
  const old = sh('d', { shape: 'rectangle' });
  assert.equal(shapeSettingRefusal(doc(old), doc(old, ok)), null, 'an old shape the save leaves as it is');
});

// measured live 13 Dec 2026 (a built page): Squarespace draws a Stretch OFF circle at the TOP of a tall block
// (39x63 block: 39px circle at its top) and centred left-right in a wide one; the drawings did it in the middle,
// so a number on its circle looked centred in the drawing and sat 12px off the circle on the built page
test('a no-stretch circle is drawn at the TOP of a tall block and centred in a wide one (real Chrome)', async () => {
  const ink = (c) => `#${c}`;
  assert.match(shapeContainer(circle, ink, () => '#9DB49A'), /left:0;right:0;top:0;margin:0 auto/);
  assert.match(blockStarter(circle, site), /left:0;right:0;top:0;margin:0 auto/);
  assert.match(shapeContainer({ ...circle, stretch: true }, ink, () => '#9DB49A'), /inset:0;margin:auto/, 'a stretched shape fills its block');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  let tall; let wide;
  try {
    const p = await b.newPage({ viewport: { width: 800, height: 600 } });
    const box = (w, h) => `<div class="blk" style="width:${w}px;height:${h}px;position:relative">${shapeContainer(circle, ink, () => '#9DB49A')}</div>`;
    await p.setContent(`<!doctype html><body style="margin:0">${box(39, 63)}${box(78, 59)}</body>`);
    [tall, wide] = await p.evaluate(() => [...document.querySelectorAll('.blk')].map((x) => { const B = x.getBoundingClientRect(); const r = x.querySelector('.sh-outline').getBoundingClientRect(); return { dx: r.left - B.left, dy: r.top - B.top, w: r.width, h: r.height }; }));
  } finally { await b.close(); }
  assert.deepEqual([tall.dx, tall.dy, tall.w, tall.h], [0, 0, 39, 39], `tall block: circle at the top (${JSON.stringify(tall)})`);
  assert.deepEqual([wide.dx, wide.dy, wide.w, wide.h], [9.5, 0, 59, 59], `wide block: circle in the middle (${JSON.stringify(wide)})`);
});
