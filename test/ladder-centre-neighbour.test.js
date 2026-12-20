// Two check fixes from Northwind Home fix round 1 (16 Dec 2026), on made-up grid data:
// 1. The centring ladder took a centred NUMBER in its circle at the card's left as "the centred text next to it", so the
//    left-aligned label under it was "meant centred" and its Align was set to centre (at every width: the desktop labels
//    then sat in the middle of their cards). A centred neighbour counts only when it sits in the middle itself.
// 2. The JOINED CARD check counted two card halves as joined only when their edges met within 2px; a half that runs
//    one column UNDER the other (how the grid joins them) was "apart".
import test from 'node:test';
import assert from 'node:assert/strict';
import { centreFaults } from '../squarespace/fix-ladders.mjs';
import { touching } from '../scripts/design-grid-match.mjs';

function phoneGrid({ rows = 30, base = 30, gap = 11, colW = 32, colGap = 11, x0 = 23 } = {}) {
  const tracks = Array.from({ length: rows }, () => base);
  const y = (L) => tracks.slice(0, L - 1).reduce((s, t) => s + t + gap, 0);
  const x = (L) => x0 + (L - 2) * (colW + colGap);
  const box = (a) => ({ t: y(a[2]), b: y(a[3]) - gap, l: x(a[0]), r: x(a[1]) - colGap });
  return { box, sec: (blocks) => ({ n: 1, rows: tracks, rowGap: gap, feL: x(2), feR: x(10) - colGap, blocks }) };
}
const blk = (g, id, kind, area, extra = {}) => { const box = g.box(area); return { id, kind, area, box, vis: { ...box }, ...extra }; };

test('centring: a centred number in its circle at the card side does not make the label under it "meant centred"', () => {
  const g = phoneGrid();
  const label = blk(g, 'label', 'text', [3, 9, 19, 20], { align: 'left' }); label.vis = { ...label.vis, r: label.vis.l + 80 };
  const sec = g.sec([
    blk(g, 'card', 'shape', [2, 10, 16, 26]),
    blk(g, 'circle', 'shape', [2, 4, 17, 19]), blk(g, 'num', 'text', [2, 4, 17, 19], { align: 'center' }),
    label, blk(g, 'body', 'text', [3, 9, 20, 25], { align: 'left' }),
  ]);
  assert.ok(!centreFaults(sec, 'm').some((f) => f.t === 'label'), 'the label stays left-aligned');
});

test('centring: a centred heading in the middle still makes the text under it "meant centred"', () => {
  const g = phoneGrid();
  const t = blk(g, 't', 'text', [3, 9, 6, 7], { align: 'left' }); t.vis = { ...t.vis, r: t.vis.l + 80 };
  const sec = g.sec([blk(g, 'h', 'text', [3, 9, 3, 6], { align: 'center' }), t]);
  assert.ok(centreFaults(sec, 'm').some((f) => f.t === 't'), 'still found');
});

test('joined card: a half that runs one column under the other half still joins it; a real gap does not', () => {
  const left = { x: 80, y: 785, w: 700, h: 216 }; const right = { x: 720, y: 785, w: 640, h: 216 };
  assert.equal(touching(left, right), true, 'runs 60px under the right half');
  assert.equal(touching({ x: 80, y: 785, w: 640, h: 216 }, right), true, 'edges meet');
  assert.equal(touching({ x: 80, y: 785, w: 620, h: 216 }, right), false, '20px apart');
  const top = { x: 23, y: 1342, w: 343, h: 210 }; const under = { x: 23, y: 1519, w: 343, h: 177 };
  assert.equal(touching(top, under), true, 'phone: the top half runs one row under the lower one');
  assert.equal(touching({ x: 0, y: 0, w: 100, h: 100 }, { x: 10, y: 0, w: 100, h: 100 }), false, 'nearly the same box is no joined card');
});
