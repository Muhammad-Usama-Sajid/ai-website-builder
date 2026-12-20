// 2 Dec 2026: the pilot's generic grid pieces (exact columns by padding, a row gap per section, the phone grid at 6vw)
// as ONE shared recipe for every "direct" (no base build) job writer. Fails on the old code: there was no
// squarespace/recipes/direct-grid.mjs (each writer had its own copy, the first one with the wrong phone margins).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phoneCols, desktopCols, around, colLines, bestRowGap, rowsFrom, exactRows, sectionRows, lineX } from '../squarespace/recipes/direct-grid.mjs';

test('the phone grid is 6vw from each edge (23.4..366.6 at 390), not the site margin', () => {
  const c = phoneCols(390);
  assert.equal(c.left, 23.4);
  assert.equal(Math.round((c.left + c.width) * 10) / 10, 366.6);
  assert.equal(c.n, 8);
});

// CHANGED in W2 A (work order 3, owner D5, 3 Dec 2026): around() gives the grid lines only. Before W2 it also gave side
// paddings (padL / padR) that moved the text in: a see-through background with padding, which the save now refuses.
test('around: the block spans the lines around the design box, and NO padding moves the text (no hidden padding)', () => {
  for (const [c, l, r] of [[phoneCols(390), 22, 368], [desktopCols({ left: 100, width: 1240 }), 768, 1340], [desktopCols({ left: 100, width: 1240 }), 156, 453]]) {
    const A = around(c, l, r);
    assert.ok(A.x0 <= l + 0.5, 'starts at or left of the box');
    assert.ok(A.x0 + A.W >= r - 0.5, 'ends at or right of the box');
    assert.equal(A.padL, undefined); assert.equal(A.padR, undefined);
  }
  // a phone text 346px wide (22..368) is wider than the 8 content columns: it uses the margin columns
  const A = around(phoneCols(390), 22, 368);
  assert.deepEqual(A.cols, [1, 11]);
});


test('nearest columns: a box on the content edges spans every column', () => {
  const c = desktopCols({ left: 100, width: 1240 });
  assert.deepEqual(colLines(c, 100, 1340), [2, 26]);
  assert.equal(Math.round(lineX(c, 26) - 11), 1340);
});

test('row gap per section: whole rows fit the design height at 1440 AND 390', () => {
  const rowD = 27.52; const rowM = 24;
  const Hd = 20 * rowD + 19 * 13; const Hm = 30 * rowM + 29 * 13;
  assert.equal(bestRowGap(Hd, Hm, rowD, rowM), 13);
  // the default gap wins a tie
  assert.equal(bestRowGap(20 * rowD + 19 * 11, 30 * rowM + 29 * 11, rowD, rowM), 11);
  const G = { g0: 0, pitch: rowD + 13, gap: 13 };
  assert.equal(sectionRows(G, Hd), 20);
});

test('rows from a line box and an exact box', () => {
  const G = { g0: 0, pitch: 40, gap: 11 };
  const r = rowsFrom(G, 95, 150);
  assert.deepEqual(r.rows, [3, 6]); // rows 3-5 = 80..189 px holds 95..150 (two rows end at 149)
  assert.equal(r.off, 15);
  const e = exactRows(G, 95, 150);
  const H = (e.rows[1] - e.rows[0]) * 40 - 11;
  assert.ok(Math.abs((e.scaleY / 100) * H - 55) < 0.1, 'scaled to the box height');
});
