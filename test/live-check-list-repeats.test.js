// 14 Dec 2026 (a site's Case Studies page): the live check failed on two things the LIST itself asked for:
// (1) "the same block 3 times (image:...)" for 3 cards that use the same picture (one upload = one image id), and
// (2) "line lies partly over shape" for a stats table (one-row lines across one-column divider shapes, as the design).
// Both are allowed now; a picture repeated MORE than the list, or a line over a wider shape, stays a fault.
import test from 'node:test';
import assert from 'node:assert/strict';
import { liveCheckFaults } from '../squarespace/live-check.mjs';

// page cells: desktop [x1, x2, y1, y2] inclusive (list [c1, c2, r1, r2] -> [c1 - 1, c2 - 2, r1 - 1, r2 - 2])
const blk = (value, d, m) => ({ content: { value: { value } }, layout: { desktop: { start: { x: d[0], y: d[2] }, end: { x: d[1], y: d[3] } }, mobile: { start: { x: m[0], y: m[2] }, end: { x: m[1], y: m[3] } } } });
const sec = (...g) => ({ fluidEngineContext: { gridContents: g } });
const img = (id) => ({ imageId: id });
const line = {}; // a native line block has none of the known fields
const shape = { shape: { type: 'rectangle' } };

test('the same picture 3 times is fine when the LIST has that picture 3 times', () => {
  const page = sec(blk(img('p1'), [1, 7, 9, 24], [1, 8, 11, 27]), blk(img('p1'), [10, 16, 9, 24], [1, 8, 32, 48]), blk(img('p1'), [18, 24, 9, 24], [1, 8, 53, 69]));
  const list = { blocks: [{ type: 'image', img: 'card' }, { type: 'image', img: 'card' }, { type: 'image', img: 'card' }] };
  assert.deepEqual(liveCheckFaults([page], [list]).filter((t) => /same block/.test(t)), []);
});

test('a picture repeated where the list has DIFFERENT pictures is still a fault', () => {
  const page = sec(blk(img('p1'), [1, 7, 9, 24], [1, 8, 11, 27]), blk(img('p1'), [10, 16, 9, 24], [1, 8, 32, 48]));
  const list = { blocks: [{ type: 'image', img: 'a' }, { type: 'image', img: 'b' }] };
  assert.ok(liveCheckFaults([page], [list]).some((t) => /the same block 2 times \(image:p1/.test(t)));
});

test('a one-row line across one-column divider shapes (a table) is not a stacked block', () => {
  const page = sec(blk(line, [1, 24, 17, 17], [1, 8, 23, 23]), blk(shape, [9, 9, 12, 21], [5, 5, 19, 30]), blk(shape, [17, 17, 12, 21], [1, 4, 29, 29]));
  const f = liveCheckFaults([page], [{ blocks: [{ type: 'line' }, { type: 'shape' }, { type: 'shape' }] }]);
  assert.deepEqual(f.filter((t) => /partly over/.test(t)), []);
});

test('a line partly over a WIDE shape is still a fault', () => {
  const page = sec(blk(line, [1, 24, 17, 17], [1, 8, 23, 23]), blk(shape, [9, 12, 12, 21], [1, 8, 19, 30]));
  const f = liveCheckFaults([page], [{ blocks: [{ type: 'line' }, { type: 'shape' }] }]);
  assert.ok(f.some((t) => /partly over/.test(t)), f.join(' | '));
});

// 14 Dec 2026 (a new site's book page): the approved quote CARD (a shape) lies over the lower part of its photo and
// runs past it, on a higher layer = planned layering (DESIGN-THINKING, LOOK-KIT 25). The old rule refused the build.
const blkz = (value, d, m, z) => { const g = blk(value, d, m); g.layout.desktop.zIndex = z; g.layout.mobile.zIndex = z; return g; };
test('a card shape partly over a photo on another layer is planned layering, not a fault', () => {
  const page = sec(blkz(img('p1'), [2, 12, 3, 20], [1, 8, 2, 14], 20), blkz(shape, [3, 13, 17, 24], [1, 8, 13, 20], 25));
  const f = liveCheckFaults([page], [{ blocks: [{ type: 'image' }, { type: 'shape' }] }]);
  assert.deepEqual(f.filter((t) => /partly over/.test(t)), [], f.join(' | '));
});
test('a card shape partly over a photo on the SAME layer, or a text partly over a photo, is still a fault', () => {
  const same = sec(blkz(img('p1'), [2, 12, 3, 20], [1, 8, 2, 14], 30), blkz(shape, [3, 13, 17, 24], [1, 8, 13, 20], 30));
  assert.ok(liveCheckFaults([same], [{ blocks: [{ type: 'image' }, { type: 'shape' }] }]).some((t) => /partly over/.test(t)));
  const txt = sec(blkz(img('p1'), [2, 12, 3, 20], [1, 8, 2, 14], 20), blkz({ html: '<p>words</p>' }, [3, 13, 17, 24], [1, 8, 15, 20], 30));
  assert.ok(liveCheckFaults([txt], [{ blocks: [{ type: 'image' }, { type: 'text', words: 'words' }] }]).some((t) => /partly over/.test(t)));
});
