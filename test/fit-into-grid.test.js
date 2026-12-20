// THE BUILD RECORD TAKES THE FIT'S PLACES (14 Dec 2026, orla The Book): fit-short-texts widened 2 blocks after the
// build (layout-edit.mjs save); the grid page and the live record still had the old places, so the next change-only
// STOPPED "LIVE PAGE CHANGED" (the tool's own fit seen as a foreign change) and the 2 widenings were put into the grid
// page by hand. Old code: no fitIntoGrid / fitIntoRecords, the live record kept the build's save.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fitIntoGrid, fitSaved, fitIntoRecords } from '../squarespace/build-from-layout.mjs';
import { staleListCheck, liveFingerprint, savedRecord, readLiveRecord, writeLiveRecord } from '../squarespace/live-seen.mjs';

const GRID = `<html><body>
<section><div class="fluid-engine fe" style="--rd:12;--rm:20">
  <div class="fe-block b t" style="--d:5/3/11/13;--m:2/2/6/11"><div class="sqs-html-content"><p>The book Miss Coincidence</p></div></div>
  <div class="fe-block b btn-b" style="--d:12/3/13/8;--m:7/2/9/11"><a class="btn">Order the book</a></div>
</div></section>
<section><div class="fluid-engine fe" style="--rd:10;--rm:12">
  <div class="fe-block b t" style="--d:4/3/10/12;--m:2/2/6/11"><div class="sqs-html-content"><p>Inside the book</p></div></div>
</div></section>
</body></html>`;
// the expanded list: grid places [c1, c2, r1, r2]
const X = { sections: [
  { n: 1, blocks: [{ key: 'b1', type: 'text', d: [3, 13, 5, 11], m: [2, 11, 2, 6] }, { key: 'b2', type: 'button', d: [3, 8, 12, 13], m: [2, 11, 7, 9] }] },
  { n: 2, blocks: [{ key: 'b1', type: 'text', d: [3, 12, 4, 10], m: [2, 11, 2, 6] }] },
] };
const lay = ([c1, c2, r1, r2]) => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 } });
const blk = (id, kind, d, m) => ({ content: { value: { id: `yui_3_17_2_1_${id}`, definitionName: `website.components.${kind}`, value: {} } }, layout: { desktop: lay(d), mobile: lay(m) } });
const docOf = (d1, d3) => ({ regions: [{ sections: [
  { fluidEngineContext: { gridContents: [blk('1797_944391', 'html', d1, [2, 11, 2, 6]), blk('1797_921195', 'button', [3, 8, 12, 13], [2, 11, 7, 9])] } },
  { fluidEngineContext: { gridContents: [blk('1797_917163', 'html', d3, [2, 11, 2, 6])] } },
] }] });
const BEFORE = docOf([3, 13, 5, 11], [3, 12, 4, 10]);
const AFTER = docOf([3, 15, 5, 11], [3, 13, 4, 10]);
const FIT = { at: '2026-12-14T09:00:00.000Z', sections: [{ n: 1, blocks: [{ id: '1797_944391', d: [3, 15, 5, 11] }] }, { n: 2, blocks: [{ id: '1797_917163', d: [3, 13, 4, 10] }] }] };

test('the fit\'s widened blocks go into the grid page at their list key (the orla case: 2 blocks)', () => {
  const r = fitIntoGrid(GRID, FIT, X, BEFORE);
  assert.deepEqual(r.skipped, []);
  assert.equal(r.done.length, 2);
  assert.match(r.html, /--d:5\/3\/11\/15/);
  assert.match(r.html, /--d:4\/3\/10\/13/);
  assert.equal(r.edits[0].block, 's1 b1'); assert.deepEqual(r.edits[0].args, [3, 15, 5, 11]);
  // a second run: the grid page has the place already = nothing changes
  const again = fitIntoGrid(r.html, FIT, X, BEFORE);
  assert.equal(again.html, r.html); assert.deepEqual(again.skipped, []);
});

test('a grid page block that is not at the list\'s place is NOT moved (NEEDS A LOOK)', () => {
  const moved = GRID.replace('--d:4/3/10/12', '--d:4/4/10/12');
  const r = fitIntoGrid(moved, FIT, X, BEFORE);
  assert.equal(r.done.length, 1); assert.equal(r.skipped.length, 1); assert.match(r.skipped[0], /^s2 b1: the grid page has \[4,12,4,10\]/);
});

test('a Fill set by the fit goes into the grid page; the phone keeps its own', () => {
  const fit = { at: FIT.at, sections: [{ n: 1, blocks: [{ id: '1797_921195', d: [3, 9, 12, 13], fill: true }] }] };
  const r = fitIntoGrid(GRID, fit, X, BEFORE);
  assert.match(r.html, /data-fill="true" data-mfill="false"/);
  // the place already in the grid page, only the Fill is new: the Fill still goes in
  const same = fitIntoGrid(GRID, { at: FIT.at, sections: [{ n: 1, blocks: [{ id: '1797_921195', d: [3, 8, 12, 13], fill: true }] }] }, X, BEFORE);
  assert.match(same.html, /data-fill="true"/); assert.deepEqual(same.skipped, []); assert.equal(same.edits.length, 0);
});

test('only blocks the page really has at the fit\'s place count as saved; an old fit file counts nothing', () => {
  assert.equal(fitSaved(FIT, AFTER, 0).sections.length, 2);
  assert.equal(fitSaved(FIT, BEFORE, 0).sections.length, 0); // the save failed: nothing goes into the grid page
  assert.equal(fitSaved(FIT, AFTER, Date.parse('2026-12-14T10:00:00Z')).sections.length, 0);
});

test('after the fit the live record is the page after the fit: no LIVE PAGE CHANGED, the grid page has the places', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fit-rec-'));
  try {
    const design = path.join(root, 'design'); const le = path.join(root, 'le');
    fs.mkdirSync(design, { recursive: true }); fs.mkdirSync(path.join(le, 'hibiscus', 'the-book'), { recursive: true });
    fs.writeFileSync(path.join(design, 'grid-the-book.html'), GRID);
    fs.writeFileSync(path.join(le, 'hibiscus', 'the-book', 'fit-short-texts.json'), JSON.stringify(FIT));
    // the build's own save record (quick.mjs) = the page BEFORE the fit
    writeLiveRecord('c1', 'the-book', savedRecord(BEFORE, { by: 'quick.mjs the-book-all-job.json', list: 'L1', now: Date.parse('2026-12-14T08:58:00Z') }), root);
    // old behaviour: the record of the build vs the page after the fit = STOP
    assert.match(staleListCheck(readLiveRecord('c1', 'the-book', root), { live: liveFingerprint(AFTER), list: 'L1', listAt: Date.parse('2026-12-14T08:55:00Z') }).stop, /^LIVE PAGE CHANGED/);
    const r = await fitIntoRecords({ client: 'c1', page: 'the-book', site: 'https://hibiscus.squarespace.com', x: X, before: BEFORE, after: AFTER, since: 0, log: () => {}, dirs: { design, layoutEdit: le, backups: path.join(root, 'bk'), root } });
    assert.equal(r.done.length, 2);
    assert.match(fs.readFileSync(path.join(design, 'grid-the-book.html'), 'utf8'), /--d:5\/3\/11\/15/);
    assert.equal(fs.readFileSync(path.join(design, 'grid-rounds', 'the-book-edits.jsonl'), 'utf8').trim().split('\n').length, 2);
    const rec = readLiveRecord('c1', 'the-book', root);
    // the old list (made before the fit): no "LIVE PAGE CHANGED"; it is older than the fit, so the way on is named
    const old = staleListCheck(rec, { live: liveFingerprint(AFTER), list: 'L1', listAt: Date.parse('2026-12-14T08:55:00Z') });
    assert.doesNotMatch(old.stop, /LIVE PAGE CHANGED/); assert.match(old.stop, /short-text fit \/ fix ladders saved 2 block place\(s\).*in the grid page now/);
    // the list converted again from the grid page (it has the fit's places): change-only goes on
    assert.equal(staleListCheck(rec, { live: liveFingerprint(AFTER), list: 'L2', listAt: Date.now() + 1000 }).stop, null);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the records take the fix ladders\' saves too (old: only fit-short-texts.json; a ladders-only save = LIVE PAGE CHANGED later)', async () => {
  const { mergeFitSections } = await import('../squarespace/build-from-layout.mjs');
  const fit = { sections: [{ n: 1, blocks: [{ id: 'a', d: [3, 15, 5, 11] }] }, { n: 3, blocks: [{ id: 'c', d: [3, 13, 4, 10] }] }] };
  const lad = { sections: [{ n: 1, blocks: [{ id: 'a', d: [3, 16, 5, 11] }, { id: 'b', d: [2, 9, 12, 14] }] }] };
  assert.deepEqual(mergeFitSections(fit, lad), { sections: [{ n: 1, blocks: [{ id: 'a', d: [3, 16, 5, 11] }, { id: 'b', d: [2, 9, 12, 14] }] }, { n: 3, blocks: [{ id: 'c', d: [3, 13, 4, 10] }] }] });
  assert.deepEqual(mergeFitSections({ sections: [] }, lad).sections.length, 1);
  const src = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(src, /path\.join\(path\.dirname\(fitFile\), 'fix-ladders\.json'\)/);
  assert.doesNotMatch(src, /if \(!fit\.sections\.length\) return \{ done: \[\], skipped: \[\], record: null \}/, 'no early return: the live record is refreshed after any tool save');
});
