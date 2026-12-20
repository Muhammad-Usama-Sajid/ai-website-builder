// THE GRID-MARGIN CHECK AS A REPORT ON ONE PAGE (owner, 11 Dec 2026: Wellness is on check v4, so the v7 grid-margin
// check never ran on Root & Rise; a report on one page without moving the site). Proven on a practice grid page copy
// with one phone text moved into the edge column (real Chrome): "DRAWN 390px s1 text ... 23px past the grid's left
// inner edge (23-367)".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drawnMarginItems, listMarginItems } from '../scripts/margin-report.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sec = (els) => ({ sections: [{ i: 0, w: 390, inner: { l: 23, r: 367 }, els }] });

test('drawn parts past the grid inner edges are named; page-edge photos, page-wide bands and wave edges are not', () => {
  assert.deepEqual(drawnMarginItems(sec([{ kind: 'shape', x: 23, y: 0, w: 344, h: 200 }]), 390), []);
  const card = drawnMarginItems(sec([{ kind: 'shape', x: 8, y: 0, w: 374, h: 200 }]), 390);
  assert.equal(card.length, 1); assert.match(card[0], /^DRAWN 390px s1 shape 374x200 at x 8: 15px past the grid's (left|right) inner edge \(23-367\)$/);
  assert.deepEqual(drawnMarginItems(sec([{ kind: 'image', x: 0, y: 0, w: 200, h: 200 }, { kind: 'shape', x: 0, y: 0, w: 390, h: 40 }, { kind: 'icon', x: 0, y: 0, w: 390, h: 7, edge: true }]), 390), []);
  assert.deepEqual(drawnMarginItems(sec([{ kind: 'text', text: 'a', x: 22, y: 0, w: 346, h: 20 }]), 390), [], '2px is no item');
});

test('the list part: a block in the edge column (both devices), a photo at the edge only with its bleed', () => {
  const x = { sections: [{ blocks: [{ at: 's1 t', type: 'text', d: [2, 26, 1, 2], m: [1, 10, 1, 2] }, { at: 's1 p', type: 'image', d: [1, 14, 1, 5], m: [2, 10, 3, 6], bleed: ['d'] }] }] };
  const f = listMarginItems(x);
  assert.equal(f.length, 1); assert.match(f[0], /^LIST s1 t: OUTSIDE THE GRID MARGINS on phone/);
});

test('report only: the site check version is never read or moved, nothing is saved, no shared browser', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'margin-report.mjs'), 'utf8').replace(/^\/\/.*$/gm, '');
  assert.doesNotMatch(src, /check-version|moveSite|siteVersion|writeFileSync|connectOverCDP|SQSP_SHARED_CDP/);
  assert.match(src, /chromium\.launch\(\{ channel: 'chrome', headless: true \}\)/);
});
