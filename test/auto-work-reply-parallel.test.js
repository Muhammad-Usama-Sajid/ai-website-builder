// 13 Dec 2026 (owner: the board chat is slow): the reply worker answered ONE comment at a time (4-5 min each).
// It must run more than one at once. Fails on the old "owner ? 1".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('the reply worker answers more than one owner comment at once', () => {
  const src = readFileSync(new URL('../scripts/auto-work.mjs', import.meta.url), 'utf8');
  assert.match(src, /owner \? Math\.max\(1, Number\(cfg\.replyParallel\) \|\| 2\)/);
});
