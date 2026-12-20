// Two native settings in the block list (4 Dec 2026, Wellness restart, her mockup): a PHOTO that opens a page (her
// three large clickable image cards) and a CENTRED button (her hero). Before: the list had neither field, so the card
// title had to be an underlined text link and the button sat at the left of its block.
// Both are Squarespace's own settings, the same in the design and the build: image link = imageLink 'image' + linkTo +
// newwindow (recipes/section-parts.mjs photo); button alignment = value.buttonAlignment with Fit (map row
// button.alignment, proven-data).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { imageLinkValue, buttonAlignValue } from '../squarespace/layout-list.mjs';
import { partOf } from '../squarespace/build-from-layout.mjs';
import { checkPage } from '../scripts/layout-check.mjs';
import { nativeColor } from '../squarespace/recipes/section-parts.mjs';

test('the build writes Squarespace\'s own image link and button alignment; none = as before', () => {
  // (+ the real colour helper: a picture with no overlay now writes the overlay OFF, 19 Dec 2026, layout-list IMAGE_OVERLAY_OFF)
  const ctx = { img: { p: 'img123' }, nativeColor };
  const img = partOf({ at: 's1 p', type: 'image', img: 'p', href: '/joint-tissue-health', d: [2, 10, 1, 9], m: [2, 10, 1, 9] }, ctx);
  assert.deepEqual([img.value.imageLink, img.value.linkTo, img.value.newwindow], ['image', '/joint-tissue-health', false]);
  assert.equal(imageLinkValue('https://x.example').newwindow, true, 'another site opens in a new tab');
  assert.equal(partOf({ at: 's1 p', type: 'image', img: 'p', d: [2, 10, 1, 9], m: [2, 10, 1, 9] }, ctx).value.imageLink, undefined);
  const btn = partOf({ at: 's1 b', type: 'button', text: 'Go', href: '/a', align: 'center', d: [10, 18, 1, 3], m: [2, 10, 1, 3] }, ctx);
  assert.deepEqual(btn.value, { buttonAlignment: 'center', containerStyles: { stretchedToFill: false } });
  assert.equal(partOf({ at: 's1 b', type: 'button', text: 'Go', href: '/a', d: [10, 18, 1, 3], m: [2, 10, 1, 3] }, ctx).value, undefined);
  assert.deepEqual(buttonAlignValue(''), {});
});

test('the design draws the button\'s alignment and keeps the photo\'s link; the list check knows both fields', () => {
  const src = fs.readFileSync(new URL('../scripts/design-from-layout.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('if (b.align) h = h.replace(/sqs-block-button-container--(left|center|right)/g, `sqs-block-button-container--${b.align}`);'));
  assert.ok(src.includes('if (b.href) h = h.replace(/<img\\b/, `<img data-image-link="${esc(b.href)}"`);'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lnk-'));
  const site = JSON.parse(fs.readFileSync(new URL('./fixtures/practice/site.json', import.meta.url), 'utf8'));
  fs.writeFileSync(path.join(dir, 's.json'), JSON.stringify(site));
  const run = (align) => { fs.writeFileSync(path.join(dir, 'p.json'), JSON.stringify({ page: 'zz-lnk', title: 'T', sections: [{ theme: 'white', rows: { d: 10, m: 12 }, blocks: [
    { key: 'p', type: 'image', img: 'hero', href: '/a', d: [2, 10, 1, 7], m: [2, 10, 1, 7] },
    { key: 'b', type: 'button', text: 'Go', href: '/a', style: 'primary', align, d: [12, 20, 2, 4], m: [2, 10, 8, 10] }] }] }));
    return checkPage('mz03a56740cf', 'zz-lnk', { siteFile: path.join(dir, 's.json'), pageFile: path.join(dir, 'p.json') }).faults.join(' | '); };
  assert.doesNotMatch(run('center'), /href|align|unknown/);
  assert.match(run('middle'), /align "middle" \(left, center or right: the button's place/);
});
