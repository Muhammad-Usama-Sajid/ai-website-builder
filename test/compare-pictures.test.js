// The compare's BUILT pictures are stitched at the normal window size, never one full-page shot (root cause 9 Dec
// 2026: a full-page shot made Squarespace's Scale text refit, so the big numbers showed tiny in the compare pictures).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the compare pictures the built page screen by screen (no fullPage shot of the built tab)', () => {
  const s = fs.readFileSync(new URL('../scripts/design-vs-built.mjs', import.meta.url), 'utf8');
  assert.ok(!/tab\.screenshot\(\{[^}]*fullPage:\s*true/.test(s), 'a fullPage screenshot of the built tab is back');
  assert.match(s, /stitchFrame\(tab, tab/);
});
