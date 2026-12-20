// quick-compare.mjs: a fault that got BETTER is no new fault (1 Dec 2026, Lumo's Menu: card texts moved from 2px to
// 12px off their card edge were counted "new" by the old rule "bigger px = new" and the good save was refused).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareFaults } from '../squarespace/quick-compare.mjs';

const at = (...faults) => ({ 1024: { faults } });
test('a text further from its card edge (box-edge "in") or two blocks further apart is not new', () => {
  const r = compareFaults(at({ type: 'box-edge', ids: 'a in b', px: 2 }, { type: 'block-gap', ids: 'c / d', px: 4 }),
    at({ type: 'box-edge', ids: 'a in b', px: 12 }, { type: 'block-gap', ids: 'c / d', px: 11 }));
  assert.equal(r.fresh.length, 0);
});
test('a text closer to its card edge, a bigger overlap or a text further ACROSS a box edge is new', () => {
  const r = compareFaults(at({ type: 'box-edge', ids: 'a in b', px: 12 }, { type: 'overlap', ids: 'x x y', px: 4 }, { type: 'box-edge', ids: 'p on q', px: 5 }),
    at({ type: 'box-edge', ids: 'a in b', px: 3 }, { type: 'overlap', ids: 'x x y', px: 20 }, { type: 'box-edge', ids: 'p on q', px: 30 }));
  assert.equal(r.fresh.length, 3);
});
test('a fault that was not there before is new; one that is gone is fixed', () => {
  const r = compareFaults(at({ type: 'spill', ids: 'k', px: 3 }), at({ type: 'overlap', ids: 'm x n', px: 2 }));
  assert.equal(r.fresh.length, 1); assert.equal(r.fixed.length, 1);
});
