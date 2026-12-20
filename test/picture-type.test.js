// A photo named .png/.jpg whose bytes are WEBP (an image CDN sends WEBP to browsers) must be uploaded as a REAL
// PNG/JPG copy (30 Nov 2026: Lumo's New Home got 14 empty picture blocks, "ImageTypeNotRecognized"; the old uploader
// sent the file as it was).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { realType, nameType, needsFix, uploadableFile } from '../squarespace/picture-type.mjs';

// a 1x1 WEBP (lossless) and a 1x1 PNG
const WEBP = Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');

test('the real type comes from the bytes, not the name', () => {
  assert.equal(realType(WEBP), 'webp');
  assert.equal(realType(PNG), 'png');
  assert.equal(realType(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'jpg');
  assert.equal(nameType('a/b/truck.PNG'), 'png');
  assert.equal(needsFix('truck.png', WEBP), true);
  assert.equal(needsFix('truck.webp', WEBP), false);
  assert.equal(needsFix('truck.png', PNG), false);
});

test('a WEBP named .png is uploaded as a real PNG copy (the old uploader sent the WEBP bytes)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pictype-'));
  const f = path.join(dir, 'truck-bridge.png'); fs.writeFileSync(f, WEBP);
  const ok = path.join(dir, 'fine.png'); fs.writeFileSync(ok, PNG);
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await b.newPage();
    assert.equal(await uploadableFile(ok, { page }), ok, 'a right file is used as it is');
    const out = await uploadableFile(f, { page });
    assert.notEqual(out, f);
    assert.equal(path.extname(out), '.png');
    assert.equal(realType(fs.readFileSync(out)), 'png');
    assert.equal(realType(fs.readFileSync(f)), 'webp', 'the original is not changed');
  } finally { await b.close(); }
});
