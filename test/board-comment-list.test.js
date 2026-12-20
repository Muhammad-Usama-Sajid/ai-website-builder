// 14 Dec 2026 (owner, alexmorgan card: "this is one more error"): a comment with numbered lines ("1) FOOTER: ...")
// showed its text in a 32px column, letter by letter. The comment list's row rule (.feed li: avatar 32px + text) also
// hit the list items INSIDE a comment. Now only the feed's own rows (.feed > li) get it. Real Chrome; fails on the old CSS.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('a numbered list inside a board comment uses the comment\'s full width (real Chrome)', async () => {
  const { chromium } = await import('playwright-core');
  const css = ['base.css', 'card.css'].map((f) => fs.readFileSync(path.join(ROOT, 'extension', 'css', f), 'utf8')).join('\n');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 600, height: 800 } });
    await p.setContent(`<style>${css}</style><ul class="feed" style="width:500px"><li class="event"><span class="avatar">Y</span><div class="md"><p>HEADER + FOOTER DONE</p><ol><li id="item">FOOTER: now the approved navy footer on every page: logo, tagline, columns, line, copyright.</li></ol></div></li></ul>`);
    const r = await p.evaluate(() => { const li = document.getElementById('item'); const row = li.closest('.feed > li'); return { item: li.getBoundingClientRect().width, row: row.getBoundingClientRect().width, cols: getComputedStyle(li).gridTemplateColumns }; });
    assert.ok(r.item > 300, `the comment's list item is ${Math.round(r.item)}px wide (old CSS: about 32px, letter by letter)`);
    assert.equal(r.cols, 'none', 'no avatar grid on a list item inside a comment');
  } finally { await b.close(); }
});
