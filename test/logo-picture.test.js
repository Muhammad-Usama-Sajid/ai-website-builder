// THE LOGO PICTURE IS THE INK, NOT THE BOX (owner via the Stacy chat, 9 Dec 2026: the top of the script "Stacy" was cut
// off, because the picture was the brand element's own box; "bigger and clear").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { trimBox, padBox, captureRoom } from '../scripts/site-kit.mjs';

test('the ink box of a picture, grown by a margin and kept inside it (pure)', () => {
  const w = 6; const h = 5; const a = new Uint8Array(w * h);
  a[1 * w + 2] = 255; a[3 * w + 4] = 120; a[4 * w + 0] = 5; // the last one is under the threshold
  assert.deepEqual(trimBox(a, w, h), { x: 2, y: 1, w: 3, h: 3 });
  assert.equal(trimBox(new Uint8Array(4), 2, 2), null, 'nothing drawn');
  assert.deepEqual(padBox({ x: 2, y: 1, w: 3, h: 3 }, 2, w, h), { x: 0, y: 0, w: 6, h: 5 });
  assert.deepEqual(padBox({ x: 10, y: 10, w: 5, h: 5 }, 3, 100, 100), { x: 7, y: 7, w: 11, h: 11 });
  assert.equal(captureRoom({ height: 20 }), 40); assert.equal(captureRoom({ height: 90 }), 90);
});

test('a brand whose letters overflow its own box is pictured whole, at 2x, trimmed (real Chrome)', async (t) => {
  let browser;
  try { const { chromium } = await import('playwright-core'); browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', { timeout: 15000 }); } catch { t.skip('no shared browser on 9555'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logo-')); const file = path.join(dir, 'd.html'); const out = path.join(dir, 'logo.png');
  // line-height 0.3 + a fixed short height + overflow hidden: the glyphs stand far out of the element's box, above and below
  fs.writeFileSync(file, '<!doctype html><body style="margin:0;background:#123"><header style="padding:60px;overflow:hidden"><a class="brand" style="display:inline-block;height:18px;overflow:hidden;font:italic 64px/0.3 Georgia,serif;color:#9C3D5E">Stacy</a></header><main style="height:400px;background:#fff">x</main></body>');
  const tab = await browser.contexts()[0].newPage(); // only for reading the saved picture back
  try {
    const { logoPictureIn } = await import('../scripts/site-kit.mjs');
    const r = await logoPictureIn(browser, pathToFileURL(file).href, 'header .brand', out);
    assert.ok(r.height >= 40, `the whole glyph height is in the picture (${r.height}px at 1x; the element box is 18px)`);
    // the saved picture: its ink starts after the margin, never at the very edge (nothing clipped)
    const chk = await tab.evaluate(async (b64) => {
      const im = new Image(); im.src = `data:image/png;base64,${b64}`; await im.decode();
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; const row = (y) => { for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 8) return true; return false; };
      const col = (x) => { for (let y = 0; y < c.height; y++) if (d[(y * c.width + x) * 4 + 3] > 8) return true; return false; };
      return { w: c.width, h: c.height, top: row(0), bottom: row(c.height - 1), left: col(0), right: col(c.width - 1), corner: d[3] };
    }, fs.readFileSync(out).toString('base64'));
    assert.deepEqual([chk.top, chk.bottom, chk.left, chk.right], [false, false, false, false], `the ink touches no edge: ${JSON.stringify(chk)}`);
    assert.equal(chk.corner, 0, 'transparent around the letters (no page background)');
    assert.ok(Math.abs(chk.w - r.width * 2) <= 1, `made at 2x (${chk.w} for ${r.width}px)`);
  } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('THE LOGO HEIGHT: the approved header\'s brand height -> Squarespace\'s own logo height tweaks, checked against the live site (pure)', async () => {
  const K = await import('../scripts/site-kit.mjs');
  assert.deepEqual(K.LOGO_TWEAKS, { d: 'header-logo-height', m: 'header-mobile-logo-max-height' });
  // a picture logo of the design: its own box; a styled brand: the logo picture's height, scaled like the brand's box
  assert.equal(K.logoHeightOf({ box1440: { height: 56 }, boxAt: { height: 56 } }), 56);
  assert.equal(K.logoHeightOf({ logoPictureH: 68, box1440: { height: 50 }, boxAt: { height: 40 } }), 54);
  assert.equal(K.logoHeightOf({ logoPictureH: 68, box1440: { height: 50 }, boxAt: null }), null);
  assert.deepEqual(K.logoHeightDiffs({ d: 56, m: 40 }, { 'header-logo-height': '37px', 'header-mobile-logo-max-height': '40px' }), [{ key: 'd', tweak: 'header-logo-height', want: 56, live: '37px' }]);
  assert.deepEqual(K.logoHeightDiffs({ d: 56 }, { 'header-logo-height': '57px' }), [], '1px is the same');
  const header = { brand: { texts: ['Stacy', 'Doula'], styled: true, img: null, selector: 'header .brand' }, title: 'Stacy', menu: [] };
  const plan = K.kitPlan({ header, logoFile: 'kit/logo.png', logoHash: 'h1', logoHeight: { d: 68, m: 52 } });
  assert.deepEqual(plan.logoHeight, { d: 68, m: 52 });
  assert.equal(K.kitPlan({ header: { ...header, brand: null }, logoHeight: { d: 68 } }).logoHeight, undefined, 'no logo, no logo height');
  const live = { siteTitle: 'Stacy', logoImageId: null, header: {}, logoTweaks: { 'header-logo-height': '37px', 'header-mobile-logo-max-height': '30px' } };
  const row = K.kitRows(plan, live).find((r) => r.part === 'logo height');
  assert.equal(row.ok, false); assert.match(row.why, /header-logo-height is 37px, the design's 68px; header-mobile-logo-max-height is 30px, the design's 52px/);
  assert.equal(K.kitRows(plan, { ...live, logoTweaks: { 'header-logo-height': '68px', 'header-mobile-logo-max-height': '52px' } }).find((r) => r.part === 'logo height').ok, true);
  assert.equal(K.KIT_PARTS.logoHeight, 'logo height', 'apply --only logoHeight');
});
