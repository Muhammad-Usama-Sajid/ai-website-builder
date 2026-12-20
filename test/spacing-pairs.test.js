// The design spacing check after each save: ONE section-compare.mjs run per width for all section pairs (14 Dec 2026).
// Before, quick.mjs started one process per section x width (each opened Chrome and loaded both pages): 15-32 min per save.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pairsOf, splitPairs, compareLines } from '../squarespace/section-compare.mjs';

test('pairsOf reads --pairs "1:1,2:3" and the old one-pair form', () => {
  assert.deepEqual(pairsOf(['--pairs', '1:1,2:3', '1440']), [[1, 1], [2, 3]]);
  assert.deepEqual(pairsOf(['2', '4', '1440']), [[2, 4]]);
});
test('splitPairs gives each pair its own lines; a missing pair gets the run error', () => {
  const m = splitPairs(['=== PAIR 1 1 ===', 'a', 'b', '=== PAIR 2 3 ===', 'compare failed: section not found'].join('\n'), [[1, 1], [2, 3], [4, 4]]);
  assert.deepEqual(m.get('1:1'), ['a', 'b']);
  assert.deepEqual(m.get('2:3'), ['compare failed: section not found']);
  assert.deepEqual(m.get('4:4'), ['compare failed: no output']);
  const f = splitPairs('compare failed: timeout', [[1, 1]]);
  assert.deepEqual(f.get('1:1'), ['compare failed: timeout']);
});
test('compareLines flags a part more than 8px off', () => {
  const D = { h: 500, parts: [{ kind: 'text', t: 'Hello there friends', y: 40, h: 30, x: 10, w: 300 }], lines: [] };
  const B = { h: 500, parts: [{ kind: 'text', t: 'Hello there friends', y: 60, h: 30, x: 10, w: 300 }], lines: [] };
  const out = compareLines(D, B, 1440);
  assert.match(out[0], /section compare at 1440px/);
  assert.match(out[2], /<</);
});
test('quick.mjs runs section-compare once per width with --pairs (not once per section)', () => {
  const s = fs.readFileSync(new URL('../squarespace/quick.mjs', import.meta.url), 'utf8');
  assert.match(s, /'--pairs'/);
  assert.match(s, /splitPairs\(out, pairs\)/);
  assert.doesNotMatch(s, /section-compare\.mjs'\), SITE, page, designFile, String\(ds\), String\(bs\)/);
});
