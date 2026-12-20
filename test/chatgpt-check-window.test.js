// The ChatGPT check looks where ChatGPT is signed in: the tool's Shopify Chrome window (4 Dec 2026). Before, it
// looked in the Squarespace shared browser (9555), saw Cloudflare "Verifying..." and reported ChatGPT broken, while
// shopify/chatgpt-edit.js (Shopify window, 9334) made three Wellness pictures fine.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('chatgpt-check uses the same window as chatgpt-edit (the Shopify Chrome window)', () => {
  const check = fs.readFileSync(new URL('../scripts/chatgpt-check.mjs', import.meta.url), 'utf8');
  const edit = fs.readFileSync(new URL('../shopify/chatgpt-edit.js', import.meta.url), 'utf8');
  assert.match(edit, /import \{ adminBrowser \} from '\.\/admin-browser\.js';/);
  assert.match(check, /import \{ adminBrowser \} from '\.\.\/shopify\/admin-browser\.js';/);
  assert.doesNotMatch(check.replace(/^\/\/.*$/gm, ''), /9555|SQSP_SHARED_CDP/, 'not the Squarespace browser');
});
