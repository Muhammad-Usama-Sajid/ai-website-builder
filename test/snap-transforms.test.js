// squarespace/recipes/snap-transforms.mjs (2 Dec 2026, owner rule archive/owner-rules/feedback-no-transform-nudges.md): every
// block nudged by a native transform goes back to offset 0 / scale 100% and onto the nearest grid rows / columns.
// Fails on the old way (transforms kept: code-audit's CODE RULE "block transform") and on the first tool version's
// faults found on Wellness Home: a wide text pushed past column 27 (HTTP 400), a Fill button grown by extra rows, a
// thin shape left as a 27px box, an icon cell chosen by its box instead of its drawn square.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { snapPage, snapMoved, snapIcon, geometry, readTransform, lineFor } from '../squarespace/recipes/snap-transforms.mjs';

const L = (c1, c2, r1, r2, va = 'top') => ({ start: { x: c1 - 1, y: r1 - 1 }, end: { x: c2 - 2, y: r2 - 2 }, verticalAlignment: va, visible: true });
const T = (oy, sx = 100, sy = 100, ox = 0) => ({ offset: { x: { value: ox }, y: { value: oy } }, scale: { x: { value: sx }, y: { value: sy } }, origin: { x: { value: 50 }, y: { value: 0 } }, opacity: { value: 100 } });
const block = (id, kind, d, m, tr, extra = {}) => ({ layout: { desktop: d, mobile: m }, content: { value: { id: `yui_${id}`, definitionName: `website.components.${kind}`, value: { transforms: tr, ...extra } } } });
const docOf = (blocks) => ({ regions: [{ sections: [{ id: 'sec1aaaaaaaaaaaa', fluidEngineContext: { gridSettings: { rowGap: { value: 11 }, columnGap: { value: 11 }, breakpointSettings: { desktop: { rows: 30 }, mobile: { rows: 30 } } }, gridContents: blocks } }] }] });

test('every nudged block gets neutral transforms (opacity kept) and new cells', () => {
  const tr = T(40); tr.opacity.value = 16;
  const { job } = snapPage(docOf([block('1', 'html', L(2, 10, 3, 5), L(2, 10, 3, 5), tr)]), 'new-x');
  const b = job.changes.sections[0].blocks[0];
  assert.equal(b.value.transforms.offset.y.value, 0); assert.equal(b.value.transforms.scale.y.value, 100); assert.equal(b.value.transforms.opacity.value, 16);
  assert.deepEqual(b.d.slice(2), [4, 6]); // 40px down = 1 row (38.5px)
});

test('a moved text block never leaves the grid (wide pill text moved 8 columns right)', () => {
  const geo = geometry('desktop', 11, 11);
  const r = snapMoved(L(5, 26, 16, 18), readTransform(T(0, 100, 100, 480)), geo, { fe: [0, 0, 1000, 66], c: [0, 0, 1000, 25] }, 11);
  assert.ok(r.end.x <= 25, `end column ${r.end.x}`);
});

test('a Fill button only moves by whole rows (no extra rows, the same alignment)', () => {
  const geo = geometry('mobile', 11, 11);
  const r = snapMoved(L(2, 10, 10, 12, 'top'), readTransform(T(17)), geo, { fe: [0, 100, 342, 57.8], c: [0, 100, 342, 57.8] }, 11, 0, true);
  assert.equal(r.end.y - r.start.y, 1); assert.equal(r.va, 'top');
});

test('a text block uses one more row + centre for a half-row move', () => {
  const geo = geometry('desktop', 11, 11);
  const r = snapMoved(L(2, 10, 3, 5), readTransform(T(19)), geo, { fe: [0, 119, 300, 66], c: [0, 119, 300, 66] }, 11);
  assert.ok(r.err <= 2, `error ${r.err}`); assert.equal(r.va, 'center');
});

test('a 2px copper rule (squeezed shape) becomes a native line block within 8px', () => {
  const geo = geometry('desktop', 11, 11);
  const ln = lineFor({ x: 80, y: 434, w: 84, h: 2 }, geo, 'desktop');
  assert.ok(ln.err <= 8); assert.equal(ln.cells[1] - ln.cells[0] >= 1, true);
  const { job } = snapPage(docOf([block('9', 'shape', L(2, 4, 11, 12), L(2, 4, 11, 12), T(0, 100, 7))]), 'new-x', {}, { lines: true });
  assert.deepEqual(job.changes.sections[0].remove, ['9']); assert.equal(job.changes.sections[0].add[0].type, 'line');
});

test('an icon picture cell is chosen by its drawn square and centre', () => {
  const geo = geometry('desktop', 28, 11);
  // a 22px pin centred at x 125: one column (26px wide) is centred 23px off; two columns hold the same 27px square at x 120
  const seen = { x: 114, y: 300, w: 22, h: 22 }; const l0 = L(3, 4, 9, 10);
  const r = snapIcon(l0, { ...readTransform(null), ox: seen.x - geo.colLeft(2), oy: 300 - geo.rowTop(8) }, geo);
  assert.ok(Math.abs(r.err.x) <= 8, `x off ${r.err.x}`);
});
