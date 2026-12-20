// WHERE A GRID PAGE'S CODE PART IS WRITTEN (19 Dec 2026): html-to-layout.mjs wrote look/code/<name>.html without making
// the folder (ENOENT on a new site) and moved a SHARED part (site.json look.code -> code-parts/<file>) to a page copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { codePartTarget } from '../scripts/html-to-layout.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cpt-'));

test('a shared part with the same text keeps its own file (nothing written)', () => {
  const dir = tmp(); fs.mkdirSync(path.join(dir, 'code-parts'));
  fs.writeFileSync(path.join(dir, 'code-parts', 'bar.html'), '<div class="x-bar"></div>\n');
  const r = codePartTarget(dir, { code: { 'x-bar': 'code-parts/bar.html' } }, 'x-bar', '<div class="x-bar"></div>');
  assert.deepEqual(r, { to: 'code-parts/bar.html', write: false });
});

test('a part with other text, or a new part, goes to look/code (written)', () => {
  const dir = tmp(); fs.mkdirSync(path.join(dir, 'code-parts'));
  fs.writeFileSync(path.join(dir, 'code-parts', 'bar.html'), '<div class="x-bar"></div>\n');
  assert.deepEqual(codePartTarget(dir, { code: { 'x-bar': 'code-parts/bar.html' } }, 'x-bar', '<div class="x-bar b"></div>'), { to: 'look/code/x-bar.html', write: true });
  assert.deepEqual(codePartTarget(dir, {}, 'seal', '<div></div>'), { to: 'look/code/seal.html', write: true });
});

test('the writer makes the look/code folder (a new site has none)', () => {
  const src = fs.readFileSync(new URL('../scripts/html-to-layout.mjs', import.meta.url), 'utf8');
  const at = src.indexOf('codePartTarget(dir, s.look');
  assert.ok(at > 0, 'the write uses codePartTarget');
  assert.match(src.slice(at, at + 300), /mkdirSync\(path\.dirname/);
});

test('the code text comes from the grid page file, not the browser after the script ran', async () => {
  const { codeFromSource } = await import('../scripts/html-to-layout.mjs');
  const src = '<div class="b code"><!-- ===== code block: x-bar (start) ===== -->\n<div class="x-bar"></div><script>1</script>\n<!-- ===== code block: x-bar (end) ===== --></div>';
  const read = [{ blocks: [{ kind: 'code', part: 'x-bar', code: '<div class="x-bar x-bar--js" data-on="1"></div><script>1</script>' }, { kind: 'text', inner: 'a' }] }];
  codeFromSource(read, src);
  assert.equal(read[0].blocks[0].code, '<div class="x-bar"></div><script>1</script>');
  assert.equal(read[0].blocks[1].inner, 'a');
});
