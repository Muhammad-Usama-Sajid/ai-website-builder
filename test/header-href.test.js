// 1 Dec 2026 (Lumo's): Git Bash turned --button-href /catering into "C:/Program Files/Git/catering" and it was saved
// on the live header. setHeader now refuses such a link.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badHref } from '../squarespace/header-footer-data.mjs';
test('a Windows path is refused as a header link, a site link is fine', () => {
  assert.ok(badHref('C:/Program Files/Git/catering'));
  assert.ok(badHref('C:\\Users\\x'));
  assert.equal(badHref('/catering'), null);
  assert.equal(badHref('https://www.lumosnyc.com/menu'), null);
  assert.equal(badHref(undefined), null);
});
