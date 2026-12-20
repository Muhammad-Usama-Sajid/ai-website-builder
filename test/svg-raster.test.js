// An SVG picture is uploaded as its PNG (13 Dec 2026): the site library refuses SVG ("not a picture file"), so the
// builder must hand the uploader a PNG. Plain code only: neutral made-up SVGs in a temp folder; the browser is faked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { isSvg, rasterPath, svgRatio, rasterSize, needsRaster, uploadFileFor, rasterPx, svgOwnLong, rasterTooSmall, pngSize } from '../squarespace/svg-raster.mjs';
import { pictureFile } from '../squarespace/upload-image-data2.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'svg-raster-'));
/** A PNG header of this size (enough for pngSize). */
const fakePng = (w, h) => { const b = Buffer.alloc(33); b.writeUInt32BE(0x89504e47, 0); b.writeUInt32BE(0x0d0a1a0a, 4); b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 24"><rect width="48" height="24"/></svg>';

test('the uploader refuses an SVG (why the builder must make a PNG)', () => {
  const d = tmp(); const f = path.join(d, 'icon.svg'); fs.writeFileSync(f, SVG);
  assert.throws(() => pictureFile(f), /not a picture file/);
});

test('proportions and size from the viewBox, else width / height, else square', () => {
  assert.equal(svgRatio(SVG), 2);
  assert.equal(svgRatio('<svg width="30" height="60"></svg>'), 0.5);
  assert.equal(svgRatio('<svg></svg>'), 1);
  assert.deepEqual(rasterSize(2), { width: 512, height: 256 });
  assert.deepEqual(rasterSize(0.5), { width: 256, height: 512 });
  assert.equal(isSvg('a/b.SVG'), true); assert.equal(isSvg('a/b.png'), false);
  assert.equal(rasterPath('a/icon.svg'), 'a/icon.svg.png');
});

test('an SVG gives its PNG to upload; a photo stays itself; the PNG is made only when missing or older', async () => {
  const d = tmp(); const f = path.join(d, 'icon.svg'); fs.writeFileSync(f, SVG);
  let launches = 0;
  const launch = async () => {
    launches++;
    return {
      newPage: async ({ viewport }) => ({
        setContent: async () => {}, waitForFunction: async () => {},
        screenshot: async ({ path: out, omitBackground, clip }) => {
          assert.equal(omitBackground, true); // transparent: no box behind the icon
          assert.deepEqual(clip, { x: 0, y: 0, width: viewport.width, height: viewport.height });
          fs.writeFileSync(out, fakePng(viewport.width, viewport.height));
        },
      }),
      close: async () => {},
    };
  };
  assert.equal(needsRaster(f), true);
  const up = await uploadFileFor(f, { launch });
  assert.equal(up, `${f}.png`); assert.equal(launches, 1);
  assert.doesNotThrow(() => pictureFile(up)); // the uploader takes it
  await uploadFileFor(f, { launch }); assert.equal(launches, 1); // not made twice
  const photo = path.join(d, 'photo.jpg'); fs.writeFileSync(photo, 'x');
  assert.equal(await uploadFileFor(photo, { launch }), photo);
});

test('the builder uploads through uploadFileFor (old code sent the SVG itself)', () => {
  const src = fs.readFileSync(path.join(HERE, '..', 'squarespace', 'build-from-layout.mjs'), 'utf8');
  assert.match(src, /uploadFileFor\(path\.join\(dir, r\.site\.images\[n\]\.file\)\)/);
  assert.doesNotMatch(src, /upload-image-data2\.mjs', SITE, path\.join\(dir, r\.site\.images\[n\]\.file\)/);
});

test('a big SVG is made at its OWN size, not 512 (Northwind new-home s5: 800x700 drawn 768x700 loaded a 512px file)', async () => {
  const BIG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 700" width="800" height="700"><path d="M0 0h1"/></svg>';
  assert.equal(svgOwnLong(BIG), 800); assert.equal(rasterPx(BIG), 800, 'the old code made 512');
  assert.equal(rasterPx(SVG), 512, 'a small icon stays 512');
  assert.equal(rasterPx('<svg viewBox="0 0 5000 1000"></svg>'), 2000, 'at most 2000');
  assert.equal(rasterPx('<svg width="100%" height="100%" viewBox="0 0 900 300"></svg>'), 900, '% sizes: the viewBox');
  const d = tmp(); const f = path.join(d, 'delta.svg'); fs.writeFileSync(f, BIG);
  fs.writeFileSync(rasterPath(f), fakePng(512, 448)); // the old 512px PNG, newer than the SVG
  const later = new Date(Date.now() + 5000); fs.utimesSync(rasterPath(f), later, later);
  assert.equal(rasterTooSmall(f), true); assert.equal(needsRaster(f), true, 'an old too small PNG is made again');
  let size = null;
  const launch = async () => ({ newPage: async ({ viewport }) => ({ setContent: async () => {}, waitForFunction: async () => {},
    screenshot: async ({ path: out }) => { size = viewport; fs.writeFileSync(out, fakePng(viewport.width, viewport.height)); } }), close: async () => {} });
  await uploadFileFor(f, { launch });
  assert.deepEqual(size, { width: 800, height: 700 });
  assert.deepEqual(pngSize(rasterPath(f)), { width: 800, height: 700 }); assert.equal(rasterTooSmall(f), false);
});

test('the builder uploads again an SVG whose PNG is too small (a fresh library item)', () => {
  const src = fs.readFileSync(path.join(HERE, '..', 'squarespace', 'build-from-layout.mjs'), 'utf8');
  assert.match(src, /sr\.rasterTooSmall\(path\.join\(dir, r\.site\.images\[k\]\.file\)\)\)\) \{ log\(`picture \$\{n\}: its PNG is smaller/);
});
