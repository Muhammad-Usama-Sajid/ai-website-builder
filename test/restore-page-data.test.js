// Whole-page restore from a page-document backup (1 Dec 2026, Bloom put back to before the automatic worker's saves).
// The old tool (restore-section-desktop.mjs) put back only ONE section's desktop places: phone places, texts, added
// and removed blocks and other sections stayed changed. These tests fail on that behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreChange, restoreCheck, docDiff, samePage } from '../squarespace/restore-page-data.mjs';

const block = (id, html, d, m) => ({ layout: { desktop: { start: { x: d[0], y: d[1] }, end: { x: d[2], y: d[3] } }, mobile: { start: { x: m[0], y: m[1] }, end: { x: m[2], y: m[3] } } }, content: { value: { id, value: { html } } } });
const section = (id, rows, blocks) => ({ id, fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows }, mobile: { rows: rows + 10 } } }, gridContents: blocks } });
const backupDoc = () => ({ regions: [{ sections: [
  section('s1', 20, [block('a', '<h1>Train</h1>', [1, 1, 10, 5], [1, 1, 8, 4]), block('b', '<p>Copy</p>', [12, 1, 20, 4], [1, 5, 8, 9])]),
  section('s2', 14, [block('c', '<h2>Teams</h2>', [2, 2, 12, 6], [1, 1, 8, 3])]),
] }] });

test('the whole page comes back: texts, phone places, row counts, other sections, added and removed blocks', () => {
  const backup = backupDoc();
  const now = backupDoc();
  const s1 = now.regions[0].sections[0]; const s2 = now.regions[0].sections[1];
  s1.fluidEngineContext.gridContents[0].content.value.value.html = '<h1>Train with purpose</h1>'; // text changed
  s1.fluidEngineContext.gridContents[1].layout.mobile.start.y = 7; // phone place changed
  s1.fluidEngineContext.gridContents.push(block('new-phone-copy', '<h2>Train</h2>', [1, 1, 10, 5], [1, 1, 8, 4])); // added block
  s2.fluidEngineContext.gridContents.splice(0, 1); // removed block
  s2.fluidEngineContext.gridSettings.breakpointSettings.mobile.rows = 30; // other section's rows
  assert.ok(docDiff(now, backup).length >= 5);
  const plan = restoreChange(now, backup);
  assert.ok(plan.changed >= 5, 'every changed field is counted');
  assert.deepEqual(docDiff(now, backup), [], 'the document is now the backup in every field');
  assert.equal(now.regions[0].sections[0].fluidEngineContext.gridContents.length, 2, 'the added block is gone');
  assert.equal(now.regions[0].sections[1].fluidEngineContext.gridContents[0].content.value.id, 'c', 'the removed block is back');
  assert.equal(restoreCheck(now, backup), null);
});

test('the read-back check fails on any field that differs from the backup', () => {
  const backup = backupDoc(); const after = backupDoc();
  after.regions[0].sections[1].fluidEngineContext.gridContents[0].layout.mobile.end.y = 4;
  assert.match(restoreCheck(after, backup), /1 field\(s\) differ.*mobile\.end\.y/);
});

test('key order does not count as a difference (the server re-orders keys)', () => {
  const a = { regions: [{ sections: [{ id: 's1', x: 1, y: 2 }] }] };
  const b = { regions: [{ sections: [{ y: 2, x: 1, id: 's1' }] }] };
  assert.deepEqual(docDiff(a, b), []);
});

test('a backup of another page or a file that is not a page document is refused, nothing changed', () => {
  const now = backupDoc(); const other = backupDoc();
  for (const s of other.regions[0].sections) s.id = `x-${s.id}`;
  assert.equal(samePage(now, other), false);
  assert.throws(() => restoreChange(now, other), /not a document of this page/);
  assert.throws(() => restoreChange(now, { css: '' }), /not a page document/);
  assert.deepEqual(docDiff(now, backupDoc()), [], 'the page document is untouched after a refusal');
});
