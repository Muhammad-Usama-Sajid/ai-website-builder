// The look round (grid-design.mjs look) reads the code parts as written in the grid page FILE, never the browser's
// copy after the part's own script ran (19 Dec 2026, Brightleaf Services round 2: the ornament bar's script added
// data-gf-on + gf-orn--js, and the look round's list held that changed markup). Fails on the old look round.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the look round takes the code text from the grid page file before toList', () => {
  const src = fs.readFileSync(new URL('../scripts/grid-design.mjs', import.meta.url), 'utf8');
  const at = src.indexOf('async function lookRound(');
  assert.ok(at > 0, 'lookRound is there');
  const body = src.slice(at, src.indexOf('const r = toList(read, site, { page, title });', at) + 60);
  assert.match(body, /codeFromSource\(read, html\);[^\n]*\n\s*const r = toList\(read, site/, 'codeFromSource runs right before toList');
});
