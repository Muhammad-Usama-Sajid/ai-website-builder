// LOOK-ROUND EDITS BY COMMAND (owner 9 Dec 2026, item 6): scripts/grid-edit.mjs on a made-up grid page (neutral data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readGrid, findBlock, editPlace, editBlock, editRows, replayEdits, wordsOf, partWithVar } from '../scripts/grid-edit.mjs';

const PAGE = `<html><body>
<section><div class="fluid-engine fe-L1 fe" style="--rd:12;--rm:20">
  <div class="fe-block b t h1" style="--d:2/2/5/14;--m:2/2/6/11"><div class="sqs-html-content"><h1>A calm start</h1></div></div>
  <div class="fe-block b btn-b" data-fill="true" style="--d:6/2/8/7;--m:7/2/9/11"><a class="btn">Book a call</a></div>
  <div class="fe-block b btn-b" style="--d:6/7/8/12;--m:9/2/11/11"><a class="btn">Send an email</a></div>
</div></section>
<section><div class="fluid-engine fe-L2 fe" style="--rd:8;--rm:10">
  <div class="fe-block b code" style="--d:2/4/6/8;--m:2/2/5/6"><!-- ===== code block: seal (start) ===== --><div class="seal">Book a call</div><style>.seal{width:100px}</style><!-- ===== code block: seal (end) ===== --></div>
</div></section>
</body></html>`;

test('the grid page read: sections, rows, blocks with places (lines [c1, c2, r1, r2]) and words', () => {
  const g = readGrid(PAGE);
  assert.equal(g.length, 2); assert.deepEqual(g[0].rows, { d: 12, m: 20 }); assert.equal(g[0].blocks.length, 3);
  assert.deepEqual(g[0].blocks[1].d, [2, 7, 6, 8]); assert.deepEqual(g[0].blocks[1].m, [2, 11, 7, 9]); assert.equal(g[0].blocks[1].words, 'Book a call');
  assert.equal(g[1].blocks[0].words, 'Book a call', 'comments and style text are no words');
  assert.equal(wordsOf('<p>A &amp; B&nbsp;C</p>'), 'A & B C');
});

test('a block by "s<n> b<n>", by words in a section, or by words on the page (one match only)', () => {
  const g = readGrid(PAGE);
  assert.equal(findBlock(g, 's1 b3').block.words, 'Send an email');
  assert.equal(findBlock(g, 'send an email').b, 2);
  assert.equal(findBlock(g, 's2 Book a call').s, 1);
  assert.throws(() => findBlock(g, 'Book a call'), /2 blocks have the words/);
  assert.throws(() => findBlock(g, 'nothing here'), /no block with the words/);
  assert.throws(() => findBlock(g, 's1 b9'), /no block "s1 b9"/);
});

test('move / size / place / widen give whole grid lines inside the grid, or say why not', () => {
  assert.deepEqual(editPlace([2, 7, 6, 8], 'move', ['1', '-1'], 'd'), [3, 8, 5, 7]);
  assert.deepEqual(editPlace([2, 7, 6, 8], 'size', ['2', '1'], 'd'), [2, 9, 6, 9]);
  assert.deepEqual(editPlace([2, 7, 6, 8], 'place', ['3', '9', '6', '8'], 'd'), [3, 9, 6, 8]);
  assert.deepEqual(editPlace([3, 7, 6, 8], 'widen', ['1', 'both'], 'd'), [2, 8, 6, 8]);
  assert.deepEqual(editPlace([3, 7, 6, 8], 'widen', ['1'], 'd'), [3, 8, 6, 8], 'right by default');
  assert.throws(() => editPlace([2, 11, 7, 9], 'widen', ['1'], 'm'), /outside 1-11/);
  // a full-width band (desktop lines 1-27) moves and is placed like any block (15 Dec 2026: 27 was refused)
  assert.deepEqual(editPlace([1, 27, 13, 20], 'move', ['0', '-2'], 'd'), [1, 27, 11, 18]);
  assert.deepEqual(editPlace([1, 27, 13, 20], 'place', ['1', '27', '11', '18'], 'd'), [1, 27, 11, 18]);
  assert.throws(() => editPlace([2, 27, 7, 9], 'widen', ['1'], 'd'), /outside 1-27/);
  assert.throws(() => editPlace([2, 7, 1, 3], 'move', ['0', '-1'], 'd'), /before row 1/);
  assert.throws(() => editPlace([2, 7, 6, 8], 'tilt', [], 'd'), /unknown edit/);
});

test('an edit changes only that block\'s place in the markup; rows change the section; a replay does the log again after a fresh start', () => {
  const e = editBlock(PAGE, 'Send an email', 'move', 'd', ['1', '0']);
  assert.match(e.html, /style="--d:6\/8\/8\/13;--m:9\/2\/11\/11"/); assert.deepEqual(e.before, [7, 12, 6, 8]); assert.deepEqual(e.after, [8, 13, 6, 8]);
  assert.equal(e.html.replace('--d:6/8/8/13', '--d:6/7/8/12'), PAGE, 'nothing else changed');
  assert.deepEqual(e.ref, { section: 1, block: 3, words: 'Send an email' });
  const r = editRows(PAGE, 1, 'm', 22); assert.match(r.html, /--rd:12;--rm:22/); assert.equal(r.before, 20);
  assert.throws(() => editRows(PAGE, 1, 'd', 4), /needs at least 7 row/);
  // a fresh start (the same page again) + the log = the same edits
  const log = [{ cmd: 'move', block: 'Send an email', ref: e.ref, dev: 'd', args: ['1', '0'] }, { cmd: 'rows', section: 1, dev: 'm', args: [22] }, { cmd: 'size', block: 'gone', ref: { section: 1, block: 9, words: 'a block no longer there' }, dev: 'd', args: ['1'] }];
  const p = replayEdits(PAGE, log);
  assert.match(p.html, /--d:6\/8\/8\/13/); assert.match(p.html, /--rm:22/); assert.equal(p.done.length, 2); assert.equal(p.skipped.length, 1);
});

test('the last block of a section never takes the words of the next section or the footer', () => {
  const page = PAGE.replace('</body>', '<footer><p>Footer words Book a call</p></footer></body>');
  const g = readGrid(page); assert.equal(g[1].blocks[0].words, 'Book a call'); assert.equal(g[0].blocks[2].words, 'Send an email');
});

test('ONE part with a setting: the literal number between two tags becomes {{n}}, the old name in its comment the new one', () => {
  const part = '<div class="x-step"><span>1</span></div>\n<style>\n/* code part "x-step-1": a circle */\n.x-step { width: 50px; }\n</style>';
  const out = partWithVar(part, '1', 'n', { from: 'x-step-1', to: 'x-step' });
  assert.match(out, /<span>\{\{n\}\}<\/span>/); assert.match(out, /code part "x-step": a circle/); assert.match(out, /width: 50px/, 'numbers in the style stay');
  assert.throws(() => partWithVar(part, '7', 'n'), /no "7" between two tags/);
  assert.throws(() => partWithVar(part, '1', '9x'), /setting name/);
});
