// A DRAWING STAYS "MADE FROM THIS LIST" WHEN ONLY THE EXCEPTIONS CHANGE (15 Dec 2026, Northwind mz9f2b3d909e: 5 page sessions
// on one site; another page's new exception changed site.json while the exploration-in-action build waited its turn, and
// the build refused "the design is not made from this list" twice). Fails on the old code (no designCoreHash /
// designMadeFrom; the build compared the full hash only).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { designHash, designCoreHash, designMadeFrom, coreHashOfDesign } from '../scripts/design-from-layout.mjs';

const r = { x: { page: 'p', sections: [{ n: 1 }] }, site: { site: 'https://x.squarespace.com', colours: { a: 1 }, exceptions: [{ name: 'a', page: 'p' }] } };
const drawing = (rr) => `<head><meta name="layout-list" content="${designHash(rr)}">\n<meta name="layout-list-core" content="${designCoreHash(rr)}">\n</head>`;

test('design hash: another page\'s new exception keeps the drawing valid; a real list or site change does not', () => {
  const html = drawing(r);
  assert.equal(coreHashOfDesign(html), designCoreHash(r));
  const moreExc = { ...r, site: { ...r.site, exceptions: [...r.site.exceptions, { name: 'b', page: 'other' }] } };
  assert.notEqual(designHash(moreExc), designHash(r), 'the full hash changes');
  assert.ok(designMadeFrom(html, moreExc), 'the drawing is still made from this list');
  assert.ok(!designMadeFrom(html, { ...r, site: { ...r.site, colours: { a: 2 } } }), 'a colour change needs a new drawing');
  assert.ok(!designMadeFrom(html, { ...r, x: { ...r.x, sections: [{ n: 2 }] } }), 'a list change needs a new drawing');
  // a drawing made before (full hash only) still works while nothing changed
  const old = `<head><meta name="layout-list" content="${designHash(r)}"></head>`;
  assert.ok(designMadeFrom(old, r)); assert.ok(!designMadeFrom(old, moreExc));
  const b = fs.readFileSync(new URL('../squarespace/build-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(b, /designMadeFrom\(/, 'the build uses it');
  const d = fs.readFileSync(new URL('../scripts/design-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(d, /coreHash: designCoreHash\(r\)/, 'the drawing writes the core hash');
});
