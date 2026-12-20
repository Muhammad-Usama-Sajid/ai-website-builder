// 2 Dec 2026 (TEST SITE Quillmoor): focal-points.mjs must also set the focal point of a SECTION BACKGROUND photo
// (the hero photo is the section's background; the finish gate's FOCAL POINT check measures section backgrounds).
// The old code collected only picture blocks (gridContents imageId). Static check of the script (it runs on import).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'squarespace', 'focal-points.mjs'), 'utf8');

test('focal-points.mjs collects the sections\' background photos as well as the picture blocks', () => {
  assert.match(src, /s\.backgroundImageId\)\s*ids\.add\(s\.backgroundImageId\)/);
  assert.match(src, /gridContents[\s\S]{0,120}v\?\.imageId\)\s*ids\.add\(v\.imageId\)/);
});

test('--exact sets a one-page picture to the design point (the 5% band left the hero 21px off)', () => {
  assert.match(src, /includes\('--exact'\) \? 0\.004 : 0\.05/);
});

test('a page built without the base build gives its address by --url (no build.json needed)', () => {
  assert.match(src, /indexOf\('--url'\)/);
});
