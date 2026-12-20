// A DRAWING STAYS "MADE FROM THIS LIST" WHEN ONLY ANOTHER PAGE'S PHOTOS CHANGE IN site.json (15 Dec 2026: 5 page sessions
// on one site; another page's new photo focal points changed site.json while this page's build waited its turn, and the
// build refused "the design is not made from this list" twice). Fails on the old code (the core hash took every image).
import test from 'node:test';
import assert from 'node:assert/strict';
import { designHash, designCoreHash, designCoreHashV1, designMadeFrom } from '../scripts/design-from-layout.mjs';

const r = {
  x: { page: 'new-alpha', sections: [{ n: 1, blocks: [{ kind: 'image', img: 'new-alpha-desk' }] }] },
  site: { site: 'https://x.squarespace.com', colours: { a: 1 }, images: { 'new-alpha-desk': { file: 'img/a.jpg' }, 'new-beta-lake': { file: 'img/b.jpg' } } },
};
const drawing = (rr) => `<head><meta name="layout-list" content="${designHash(rr)}">\n<meta name="layout-list-core" content="${designCoreHash(rr)}">\n</head>`;
const withImage = (rr, k, v) => ({ ...rr, site: { ...rr.site, images: { ...rr.site.images, [k]: v } } });

test('design hash: another page\'s photo change keeps the drawing valid; this page\'s photo change does not', () => {
  const html = drawing(r);
  const otherFocal = withImage(r, 'new-beta-lake', { file: 'img/b.jpg', focal: [0.5, 0.3] });
  assert.ok(designMadeFrom(html, otherFocal), 'another page\'s focal point: the drawing is still made from this list');
  assert.ok(designMadeFrom(html, withImage(r, 'new-gamma-new', { file: 'img/c.jpg' })), 'another page\'s new photo too');
  assert.ok(!designMadeFrom(html, withImage(r, 'new-alpha-desk', { file: 'img/a.jpg', focal: [0, 0] })), 'this page\'s focal point needs a new drawing');
  assert.ok(!designMadeFrom(html, { ...r, site: { ...r.site, colours: { a: 2 } } }), 'a colour change needs a new drawing');
  // a drawing written with the first core hash (exceptions only) still counts while nothing changed
  const v1 = `<head><meta name="layout-list" content="x">\n<meta name="layout-list-core" content="${designCoreHashV1(r)}">\n</head>`;
  assert.ok(designMadeFrom(v1, r));
});
