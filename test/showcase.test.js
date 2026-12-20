// THE HOME SHOWCASE FOR THE PARTNER (owner, tool chat, 19 Dec 2026: "whenever you deliver to the partner, make the Home
// page screenshot nice, the way we made it for the Wix website; only the Home page"). Fails on the old code (no
// scripts/showcase.mjs; deliver-site.mjs sent only the message and the videos).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { showcaseColours, showcaseCuts, showcaseHtml, LEFT, RIGHT } from '../scripts/showcase.mjs';

test('showcase colours: the dark COLOURED site colour is the canvas (not the near-black), the accent glows', () => {
  const eli = showcaseColours(['#F7EFE4', '#E8C4C0', '#C9A15A', '#0F3B2E', '#1A1412']); // Brightleaf
  const g = parseInt(eli.canvas.slice(3, 5), 16); const r = parseInt(eli.canvas.slice(1, 3), 16);
  assert.ok(g > r, `green canvas, got ${eli.canvas}`);
  assert.match(eli.glow, /^rgba\(201,161,90,/); // gold
  const ndi = showcaseColours(['#F2EDE4', '#9DB5B5', '#B99A70', '#315C68', '#142F3D']); // Northwind 2: deep petrol
  assert.ok(parseInt(ndi.canvas.slice(5, 7), 16) > parseInt(ndi.canvas.slice(1, 3), 16), `petrol canvas, got ${ndi.canvas}`);
  assert.ok(showcaseColours([]).canvas); // no palette: a default, never a crash
});

test('showcase cuts: the right frame starts at a section top after the left frame, never past the page end', () => {
  const pageW = 1440; const leftEnd = LEFT.h * pageW / LEFT.w; const rightH = RIGHT.h * pageW / RIGHT.w;
  const c = showcaseCuts({ pageW, pageH: 9000, sectionTops: [0, 900, Math.round(leftEnd) + 120, 4000] });
  assert.equal(c.rightStart, Math.round(leftEnd) + 120);
  const pageH = Math.round(leftEnd + rightH / 2); // a short page: the right frame would run past its end
  const short = showcaseCuts({ pageW, pageH, sectionTops: [] });
  assert.equal(short.rightStart, Math.round(Math.max(0, pageH - rightH)));
  const html = showcaseHtml({ src: 'data:image/png;base64,AA', colours: showcaseColours(['#0F3B2E', '#C9A15A']), cuts: c, pageW });
  assert.match(html, /class="p l"/); assert.match(html, /class="p r"/); assert.match(html, /border-radius:14px 14px 0 0/);
});

test('deliver-site makes the showcase in step 1 and attaches it in step 2', () => {
  const src = fs.readFileSync(new URL('../scripts/deliver-site.mjs', import.meta.url), 'utf8');
  assert.match(src, /makeShowcase\(jobId/);
  assert.match(src, /attachFile\(trelloCard, showcaseFile\)/);
});
