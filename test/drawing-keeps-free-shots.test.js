// THE CARD'S DESIGN PICTURES ARE THE FREE DESIGN'S (15 Dec 2026, orla, owner on the card: "the approved html design
// looks different from the board images"): scripts/design-from-layout.mjs named the grid drawing's pictures
// free-<page>-desktop/phone.jpg and so overwrote the approved free design's pictures on the card. Now a page with a free
// design keeps them; the drawing's pictures get their own names. On the old tool drawingShotName / keepsFreeShots did
// not exist and every drawing took free-<page>-*.jpg: these tests failed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { drawingShotName, keepsFreeShots } from '../scripts/design-from-layout.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dfl-shots-'));

test('a page WITH a free design: the drawing never takes the free design picture names, the card keeps them', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'free-design-about.html'), '<html></html>');
  assert.equal(drawingShotName(dir, 'about', null, 1440), 'drawing-about-desktop.jpg');
  assert.equal(drawingShotName(dir, 'about', null, 390), 'drawing-about-phone.jpg');
  assert.equal(keepsFreeShots(dir, 'about', null), true);
});

test('a page with NO free design (the drawing is the design): as before', () => {
  const dir = tmp();
  assert.equal(drawingShotName(dir, 'contact', null, 1440), 'free-contact-desktop.jpg');
  assert.equal(keepsFreeShots(dir, 'contact', null), false);
});

test('a look round (out file): pictures next to the out file, as before', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'free-design-home.html'), '<html></html>');
  assert.equal(drawingShotName(dir, 'home', path.join(dir, 'grid-look-home.html'), 390), 'grid-look-home-phone.jpg');
  assert.equal(keepsFreeShots(dir, 'home', path.join(dir, 'grid-look-home.html')), false);
});
