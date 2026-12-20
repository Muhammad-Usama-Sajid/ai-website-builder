// PICTURES LOST ON A REBUILD (owner, 11 Dec 2026, Root & Rise: the rebuild removed the old sections and Squarespace
// deleted 3 of their library pictures, which the new blocks used). Before any save the builder lists the pictures the old
// blocks use and uploads again first any one the new page still uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { libraryIdsIn } from '../squarespace/build-from-layout.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const A = 'a'.repeat(24); const B = 'b'.repeat(24); const C = 'c'.repeat(24);

test('the library pictures of a page: image blocks, section backgrounds, nested values', () => {
  const secs = [{ backgroundImageId: A, fluidEngineContext: { gridContents: [{ content: { value: { value: { imageId: B } } } }, { content: { value: { html: 'imageId: x' } } }] } }, { background: { contentItemId: C } }];
  assert.deepEqual([...libraryIdsIn(secs)].sort(), [A, B, C]);
  assert.equal(libraryIdsIn([{ imageId: 'not-an-id' }]).size, 0);
});

test('a rebuild lists the old pictures and uploads again first a picture the new page still uses (before any save)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'build-from-layout.mjs'), 'utf8');
  const at = src.indexOf('const old = libraryIdsIn('); const ask = src.indexOf("if (names.some((k) => img[k])) await library(");
  const firstSave = src.indexOf('saveDocument(tab, cid');
  assert.ok(at > 0 && at < ask && ask < firstSave, 'listed and marked before the library check and before the first save');
  assert.match(src.slice(at, ask), /if \(!dry\) delete img\[n\]/, 'a used one is uploaded again (the upload step takes every name without an id)');
  assert.match(src.slice(at - 400, at), /if \(!changeOnly\)/, 'only a rebuild (change-only keeps the old blocks)');
});
