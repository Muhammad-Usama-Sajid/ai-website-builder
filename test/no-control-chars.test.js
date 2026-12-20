// 8 Dec 2026 (tool consolidation): a script edit turned "\b" in two regexes into a BACKSPACE character, so the check
// silently never matched (design-vs-built.mjs "browser error page" since 7 Dec; caught again in design-from-layout).
// No tool file may hold a control character (tab, newline and carriage return are fine).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('no control characters (a lost \\b) in tool code', () => {
  const bad = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) {
      const p = `${d}/${e.name}`;
      if (e.isDirectory()) { if (!['node_modules', 'data'].includes(e.name)) walk(p); continue; }
      if (!/\.(m?js|cjs|py|sh)$/.test(e.name)) continue;
      const lines = fs.readFileSync(path.join(ROOT, p), 'utf8').split('\n');
      lines.forEach((l, i) => { if (/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(l)) bad.push(`${p}:${i + 1}`); });
    }
  };
  for (const d of ['squarespace', 'scripts', 'server', 'test', 'shopify']) if (fs.existsSync(path.join(ROOT, d))) walk(d);
  assert.deepEqual(bad, []);
  assert.match(fs.readFileSync(path.join(ROOT, 'scripts/design-vs-built.mjs'), 'utf8'), /\/\\bERR_\[A-Z_\]\{4,\}\\b\//, 'the error page check has its word boundaries');
});
