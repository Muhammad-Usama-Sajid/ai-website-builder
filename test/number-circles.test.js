// NUMBER CIRCLES FOUND BY THE STARTER (owner 9 Dec 2026, method 4: "the starter finds a round element holding a number
// and builds it as a native circle shape with Stretch OFF + a text block with the number on top, centred + a native
// connecting line"; no code, no CSS). Neutral made-up pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements, designSections, numberOnCircle } from '../scripts/design-grid-match.mjs';

const PAGE = `<!doctype html><body style="margin:0"><section style="position:relative;padding:40px;background:#fff">
<ol style="list-style:none;counter-reset:n;position:relative;margin:0;padding:0;width:600px">
<style>li{counter-increment:n;display:grid;grid-template-columns:64px 1fr;gap:26px;padding:0 0 38px}
li::before{content:counter(n);width:64px;height:64px;border-radius:50%;background:#FFFDF9;border:1.5px solid #9DB49A;display:grid;place-items:center;font:italic 26px Georgia;color:#9C3D5E}
.own{width:50px;height:50px;border-radius:50%;background:#41594A;color:#fff;display:flex;align-items:center;justify-content:center;font:20px Arial}</style>
<li><div><b>Book a call</b><span>Pick a time online.</span></div></li>
<li><div><b>We check together</b><span>Tell me about your plan.</span></div></li>
</ol><div class="own">7</div><div style="width:50px;height:50px;border-radius:8px;background:#ccc">9</div></section></body>`;

test('the measure finds number circles: a CSS counter ::before and a real round element; a square with a number is not one (real Chrome)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  let els;
  try { const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); await p.setContent(PAGE); els = (await p.evaluate(measureElements)).sections[0].els; }
  finally { await b.close(); }
  const circles = els.filter((e) => e.kind === 'shape' && e.circle); const nums = els.filter((e) => e.kind === 'text' && e.numberIn);
  assert.equal(circles.length, 3, JSON.stringify(els.filter((e) => e.kind === 'shape')));
  assert.deepEqual(nums.map((e) => e.text).sort(), ['1', '2', '7']);
  const c1 = circles.find((e) => Math.round(e.w) === 64); assert.ok(c1 && Math.abs(c1.w - c1.h) <= 1, 'the counter circle: 64px round');
  assert.ok(!els.some((e) => e.numberIn && e.text === '9'), 'a rounded square is no circle');
});

test('the starter builds each circle as a native circle shape with Stretch OFF and its number centred on the same cells', () => {
  const G26 = { lines: Array.from({ length: 27 }, (_, i) => i * 55.4), colGap: 0, rowH: 24, rowGap: 11, pitch: 35, top: 20, inset: { left: 0, right: 0 } };
  const site = { colours: { palette: { paper: '#FFFDF9', sage: '#9DB49A', berry: '#9C3D5E', ink: '#2B2622' }, themes: { white: { background: 'paper', heading: 'ink', body: 'ink', label: 'berry' } } }, __slots: { white: '#FFFDF9', accent: '#9C3D5E', black: '#2B2622' } };
  const circle = { kind: 'shape', k: 5.1, x: 120, y: 100, w: 64, h: 64, fill: [255, 253, 249, 1], stroke: [157, 180, 154, 1], strokeW: 1.5, radius: 32, circle: true };
  const num = { kind: 'text', k: 5.2, numberIn: true, tag: 'p', text: '1', html: '1', x: 120, y: 100, w: 64, h: 64, bx: 120, bw: 64, font: { family: 'georgia', size: 26, weight: 400, italic: true }, color: [156, 61, 94, 1], align: 'center', lines: 1, upper: false };
  const sec = { w: 1440, h: 400, bg: [255, 255, 255, 1], els: [circle, num] };
  const r = designSections({ sections: [sec] }, { sections: [{ ...sec, w: 390 }] }, { d: G26, m: G26 }, { d: {}, m: {} }, site);
  const bs = r.sections[0].blocks; const sh = bs.find((b) => b.type === 'shape'); const tx = bs.find((b) => b.type === 'text');
  assert.equal(sh.outline, 'circle'); assert.equal(sh.stretch, false); assert.equal(sh.radius, undefined); assert.equal(sh.fill, 'paper'); assert.equal(sh.stroke.color, 'sage');
  assert.deepEqual(tx.d, sh.d); assert.deepEqual(tx.m, sh.m); assert.equal(tx.align, 'center'); assert.equal(tx.dva, 'center'); assert.ok(tx.z > sh.z, 'the number over its circle');
  assert.ok(!bs.some((b) => b.type === 'code'), 'no code block');
});

test('a number put back on its circle after the circle moved (pure)', () => {
  const els = [{ kind: 'shape', k: 1, x: 0, y: 0, w: 60, h: 60, circle: true }, { kind: 'text', k: 2, x: 0, y: 0, w: 60, h: 60, numberIn: true, text: '3' }];
  const blocks = [{ type: 'shape', outline: 'circle', dk: 1, d: [3, 5, 6, 8], m: [2, 4, 6, 8], z: 12 }, { type: 'text', dk: 2, d: [3, 5, 2, 4], m: [2, 4, 2, 4] }];
  assert.equal(numberOnCircle(blocks, els).length, 1); assert.deepEqual(blocks[1].d, [3, 5, 6, 8]); assert.equal(blocks[1].z, 13);
});
