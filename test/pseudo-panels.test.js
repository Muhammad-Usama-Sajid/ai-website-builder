// A PANEL DRAWN BY ::before / ::after IS A SHAPE (15 Dec 2026, a live site's Home: a gold block peeking out behind two
// overlapping photos and a dark block behind a book cover were CSS ::before panels; measureElements saw only ::before
// LINES, so the starter lost both blocks and the "photo over card" check could not see them in the design).
// Neutral made-up page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { measureElements } from '../scripts/design-grid-match.mjs';

const PAGE = `<!doctype html><body style="margin:0"><section style="position:relative;padding:40px;background:#fff">
<style>.wrap{position:relative;width:400px;height:300px;margin:0 0 40px 40px}
.wrap::before{content:"";position:absolute;left:-20px;top:-20px;width:50%;height:50%;border-radius:12px;background:#C8A060}
.wrap img{position:relative;display:block;width:400px;height:300px;background:#888}
.tint{position:relative;width:300px;height:200px}.tint::after{content:"";position:absolute;inset:0;background:rgba(0,0,0,.4)}
.dot{position:relative;width:200px;height:30px}.dot::before{content:"";position:absolute;left:0;top:10px;width:6px;height:6px;background:#C8A060}</style>
<div class="wrap"><img alt="x" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></div>
<div class="tint"><p>Words</p></div><div class="dot"><p>Point</p></div></section></body>`;

test('a filled ::before panel is measured as a shape; a full overlay and a small mark are not (real Chrome)', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  let els;
  try { const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); await p.setContent(PAGE); els = (await p.evaluate(measureElements)).sections[0].els; }
  finally { await b.close(); }
  const panels = els.filter((e) => e.kind === 'shape' && e.pseudo);
  assert.equal(panels.length, 1, `one panel (old code: none) ${JSON.stringify(els.filter((e) => e.kind === 'shape'))}`);
  const [s] = panels;
  assert.deepEqual([s.x, s.y, s.w, s.h], [60, 20, 200, 150], 'at the panel\'s own place and size (left/top -20px, 50%)');
  assert.equal(s.radius, 12);
  assert.ok(String(s.fill).includes('200') && String(s.fill).includes('160'), `its own colour ${JSON.stringify(s.fill)}`);
});
