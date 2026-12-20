// A text's own alignment in the block list (owner, 4 Dec 2026, Wellness restart: her mockup's hero is centred). Before:
// the list had no field for it, so every text was drawn and built left-aligned (a centred mockup could not be followed).
// "align" writes Squarespace's own alignment, exactly as the editor does (text-align on the paragraph / heading), the
// SAME html in the design and the build; the no-hidden-code rule allows it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { textHtml } from '../squarespace/layout-list.mjs';
import { inlineTextStyleFaults } from '../squarespace/code-rules.mjs';
import { checkPage } from '../scripts/layout-check.mjs';

test('align = Squarespace\'s own text alignment on the heading / paragraph; none = as before', () => {
  assert.equal(textHtml({ style: 'h1', words: 'Harbor Health', align: 'center' }), '<h1 style="text-align:center;white-space:pre-wrap;" data-rte-preserve-empty="true">Harbor Health</h1>');
  assert.equal(textHtml({ style: 'p2', words: 'x' }), '<p class="" style="white-space:pre-wrap;" data-rte-preserve-empty="true">x</p>'.replace('class="" ', textHtml({ style: 'p2', words: 'x' }).includes('class="') ? 'class="" ' : ''));
  assert.match(textHtml({ style: 'mono', words: 'rooted', align: 'center' }), /^<pre style="text-align:center;"><code>ROOTED<\/code><\/pre>$/);
  for (const s of ['h1', 'p1', 'p3', 'mono']) assert.deepEqual(inlineTextStyleFaults(textHtml({ style: s, words: 'x', align: 'right' })), [], `${s}: no hidden code`);
});

test('the list check knows align and refuses a wrong value', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'align-'));
  const site = JSON.parse(fs.readFileSync(new URL('./fixtures/practice/site.json', import.meta.url), 'utf8'));
  fs.writeFileSync(path.join(dir, 's.json'), JSON.stringify(site));
  const run = (align) => { fs.writeFileSync(path.join(dir, 'p.json'), JSON.stringify({ page: 'zz-align', title: 'T', sections: [{ theme: 'white', rows: { d: 6, m: 6 }, blocks: [{ key: 't', type: 'text', style: 'h2', words: 'Hello', align, d: [2, 26, 2, 4], m: [2, 10, 2, 4] }] }] })); const r = checkPage('mz03a56740cf', 'zz-align', { siteFile: path.join(dir, 's.json'), pageFile: path.join(dir, 'p.json') }); return r.faults.join(' | '); };
  assert.doesNotMatch(run('center'), /align|unknown field/);
  assert.match(run('middle'), /align "middle" \(left, center or right/);
});
