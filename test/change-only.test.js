// CHANGE-ONLY FROM A LIST (owner 9 Dec 2026): only the blocks that differ from the live page are touched, and the result
// is what a full build would make. A made-up page: no client data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLayoutChanges } from '../squarespace/layout-changes.mjs';
import { gridSections, canon } from '../squarespace/page-data-blocks.mjs';
import { changeOnlySpec, withoutIds, moveOf } from '../squarespace/change-only.mjs';

const emptyDoc = () => ({ regions: [{ sections: [{ id: 'sec1aaaaaaaaaaaa', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { mobile: { rows: 10 }, desktop: { rows: 10 } } }, gridContents: [] } }] }] });
const text = (words, d, m) => ({ type: 'text', html: `<p>${words}</p>`, d, m });
const blocksOf = (doc) => gridSections(doc)[0].fluidEngineContext.gridContents;
const sig = (doc) => blocksOf(doc).map((g) => JSON.stringify(canon({ c: withoutIds(g.content.value), l: g.layout }))).sort();

test('change-only: the same block stays, a moved one keeps its id, a changed one is changed in place (id kept), a new one is added', () => {
  const live = emptyDoc();
  applyLayoutChanges(live, { sections: [{ n: 1, add: [text('Same', [2, 10, 1, 3], [2, 10, 1, 3]), text('Moves', [2, 10, 4, 6], [2, 10, 4, 6]), text('Old words', [12, 20, 1, 3], [2, 10, 7, 9])] }] });
  const ids = blocksOf(live).map((g) => String(g.content.value.id));
  const adds = [text('Same', [2, 10, 1, 3], [2, 10, 1, 3]), text('Moves', [14, 22, 4, 6], [2, 10, 4, 6]), text('New words', [12, 20, 1, 3], [2, 10, 7, 9]), text('Brand new', [2, 10, 8, 9], [2, 10, 10, 11])];
  const full = { sections: [{ n: 1, id: 'sec1aaaaaaaa', remove: ids, add: adds, desktopRows: 10, mobileRows: 12, styles: {} }] };
  const r = changeOnlySpec(live, full);
  assert.deepEqual(r.counts, { same: 1, moved: 1, changed: 1, removed: 0, added: 1 }, r.lines.join('\n'));
  const sc = r.sections[0];
  assert.equal(sc.blocks[0].id, ids[1], 'the moved block keeps its id');
  const ch = sc.blocks.find((b) => b.id === ids[2]);
  assert.ok(ch && /New words/.test(ch.html), 'the changed text keeps its id; its new words are a change the try shows');
  assert.equal(sc.remove, undefined, 'nothing is taken off');
  assert.deepEqual(sc.add.map((a) => a.html), ['<p>Brand new</p>']);
  assert.equal(sc.mobileRows, 12, 'the section settings come from the list');
  // the change-only result is what the full build makes (content + places), and the untouched block is the same object
  const a = structuredClone(live); applyLayoutChanges(a, { sections: r.sections });
  const b = structuredClone(live); applyLayoutChanges(b, full);
  assert.deepEqual(sig(a), sig(b));
  assert.ok(blocksOf(a).some((g) => String(g.content.value.id) === ids[0]), 'the same block is still there with its id');
});

test('change-only: a page already as the list = nothing to change; extra live sections are refused', () => {
  const live = emptyDoc(); const parts = [text('One', [2, 10, 1, 3], [2, 10, 1, 3]), text('Two', [2, 10, 4, 6], [2, 10, 4, 6])];
  applyLayoutChanges(live, { sections: [{ n: 1, add: parts }] });
  const ids = blocksOf(live).map((g) => String(g.content.value.id));
  const r = changeOnlySpec(live, { sections: [{ n: 1, remove: ids, add: parts, styles: {} }] });
  assert.deepEqual(r.counts, { same: 2, moved: 0, changed: 0, removed: 0, added: 0 });
  assert.equal(r.sections[0].remove, undefined); assert.equal(r.sections[0].add, undefined);
  assert.throws(() => changeOnlySpec(live, { sections: [{ n: 1, remove: ids, add: parts, styles: {} }, { n: 2, remove: ['x'], add: [] }] }), /CHANGE-ONLY CANNOT/);
});

test('change-only: a move is used only when it gives exactly the wanted layout', () => {
  const live = emptyDoc(); applyLayoutChanges(live, { sections: [{ n: 1, add: [text('A', [2, 10, 1, 3], [2, 10, 1, 3])] }] });
  const want = emptyDoc(); applyLayoutChanges(want, { sections: [{ n: 1, add: [{ ...text('A', [4, 12, 2, 4], [2, 10, 1, 3]), dva: 'center' }] }] });
  const mv = moveOf(blocksOf(live)[0], blocksOf(want)[0]);
  assert.deepEqual(mv.d, [4, 12, 2, 4]); assert.equal(mv.dva, 'center');
});

test('change-only: a block of another kind at that place is replaced (removed + added)', () => {
  const live = emptyDoc(); applyLayoutChanges(live, { sections: [{ n: 1, add: [text('Words', [2, 10, 1, 3], [2, 10, 1, 3])] }] });
  const ids = blocksOf(live).map((g) => String(g.content.value.id));
  const r = changeOnlySpec(live, { sections: [{ n: 1, remove: ids, add: [{ type: 'line', d: [2, 10, 1, 3], m: [2, 10, 1, 3] }], styles: {} }] });
  assert.deepEqual(r.counts, { same: 0, moved: 0, changed: 0, removed: 1, added: 1 });
});

test('a picture whose file changed (a sharper crop under the same name) is uploaded again', async () => {
  const { staleUpload } = await import('../squarespace/build-from-layout.mjs');
  assert.equal(staleUpload({ file: 'img/n-services-crop.jpg', uncropped: 'img/n.jpg' }, undefined), true, 'a crop never uploaded: new');
  assert.equal(staleUpload({ file: 'img/n-services-crop.jpg', uncropped: 'img/n.jpg' }, 'img/n-services-crop.jpg'), false, 'the crop is the upload');
  assert.equal(staleUpload({ file: 'img/n.jpg' }, 'img/old.jpg'), true, 'another file than the upload');
  assert.equal(staleUpload({ file: 'img/n.jpg' }, undefined), false, 'an old upload without a record stays');
});
