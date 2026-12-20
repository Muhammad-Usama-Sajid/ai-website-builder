// WIX PHOTO UPLOAD (16 Dec 2026): the MCP answer with the signed upload URLs is often cut off at 100,000 characters.
// Old way: JSON.parse of the whole answer -> crash, nothing uploaded. Now: every COMPLETE URL is used, a cut one is not.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUploadUrls } from '../wix/upload-media.mjs';

test('a cut-off answer still gives every complete upload URL, and never the cut one', () => {
  const raw = '{"root":"abc","urls":{"room-01":"https://upload.wixmp.com/upload/AAA.bbb","views & more":"https://upload.wixmp.com/upload/CCC","cut-03":"https://upload.wixmp.com/upl';
  assert.throws(() => JSON.parse(raw), 'the old JSON.parse way fails on a cut answer');
  assert.deepEqual(parseUploadUrls(raw), [
    ['room-01', 'https://upload.wixmp.com/upload/AAA.bbb'],
    ['views & more', 'https://upload.wixmp.com/upload/CCC'],
  ]);
});

test('other links in the answer (not Wix upload URLs) are not taken', () => {
  assert.deepEqual(parseUploadUrls('{"url":"https://static.wixstatic.com/media/x.jpg"}'), []);
});
