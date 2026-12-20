// 19 Dec 2026 (samleedesign Home, closing section): the design's ornament ".orn" is a centred flex row: a 64px gold line
// (::before), the star, a 64px gold line (::after), gap 16px. measureElements took only the ::before and put it at the
// box's LEFT edge (a non-absolute pseudo = its box's left: x 100 at 1440, 24 at 390), so every look round showed a false
// "MISSING line 64x1" and the ::after line was never measured. Now: TWO lines, one each side of the star.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements } from '../scripts/design-grid-match.mjs';

test('(real Chrome) a centred flex row with ::before and ::after lines gives TWO lines beside its star, not one at its left edge', async () => {
  const html = `<body style="margin:0"><style>.orn{display:flex;align-items:center;justify-content:center;gap:16px}
.orn::before,.orn::after{content:"";width:64px;height:1px;background:#C9A24B}.star{font:20px serif;color:#C9A24B}</style>
<section style="position:relative;height:300px;padding:0 100px"><div class="orn" style="padding-top:100px"><span class="star">&#10022;</span></div></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html);
    const star = await p.evaluate(() => { const r = document.querySelector('.star').getBoundingClientRect(); return { l: r.left, r: r.right }; });
    const lines = (await p.evaluate(measureElements)).sections[0].els.filter((e) => e.kind === 'line').sort((x, y) => x.x - y.x);
    assert.equal(lines.length, 2, `two lines (old code: one): ${JSON.stringify(lines)}`);
    assert.ok(lines.every((l) => l.w === 64 && l.h === 1), JSON.stringify(lines));
    assert.ok(Math.abs(lines[0].x + 64 + 16 - star.l) <= 2, `the left line ends one gap before the star (old code: x 100): ${lines[0].x} vs star ${star.l}`);
    assert.ok(Math.abs(lines[1].x - (star.r + 16)) <= 2, `the right line starts one gap after the star: ${lines[1].x} vs star ${star.r}`);
  } finally { await b.close(); }
});

test('(real Chrome) a flex row with only its ::after line (::before hidden) gives ONE line AFTER the star', async () => {
  const html = `<body style="margin:0"><style>.orn{display:flex;align-items:center;justify-content:flex-start;gap:16px}
.orn::before,.orn::after{content:"";width:64px;height:1px;background:#C9A24B}.orn::before{display:none}.star{font:20px serif;color:#C9A24B}</style>
<section style="position:relative;height:300px;padding:0 24px"><div class="orn" style="padding-top:60px"><span class="star">&#10022;</span></div></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 900 } })).newPage();
    await p.setContent(html);
    const star = await p.evaluate(() => document.querySelector('.star').getBoundingClientRect().right);
    const lines = (await p.evaluate(measureElements)).sections[0].els.filter((e) => e.kind === 'line');
    assert.equal(lines.length, 1, JSON.stringify(lines));
    assert.ok(Math.abs(lines[0].x - (star + 16)) <= 2, `after the star: ${lines[0].x} vs ${star + 16}`);
  } finally { await b.close(); }
});

test('(real Chrome) the grid page\'s own line block (a flex box with only its ::before, no items) stays a line across its box', async () => {
  const html = `<body style="margin:0"><style>.ln{display:flex;align-items:center;width:200px;height:20px;margin-left:300px}
.ln::before{content:"";width:100%;height:1px;background:#C9A24B}</style>
<section style="position:relative;height:200px;padding-top:50px"><div class="ln"></div></section></body>`;
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await p.setContent(html);
    const lines = (await p.evaluate(measureElements)).sections[0].els.filter((e) => e.kind === 'line');
    assert.equal(lines.length, 1, JSON.stringify(lines));
    assert.equal(lines[0].x, 300); assert.equal(lines[0].w, 200);
  } finally { await b.close(); }
});
