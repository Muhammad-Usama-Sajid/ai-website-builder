// Owner, 30 Nov 2026: "never name a theme 'site builder'; name it 'Custom build'". The client sees these names in
// Shopify > Themes. Old code named copies "Revision … (site builder)" and "Backup … (site builder)".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { themeName } from '../server/shopify/revision.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('theme copies are named "Custom build", never "site builder"', () => {
  for (const kind of ['work', 'backup', 'test']) {
    const n = themeName(kind, '2026-11-30 10:00');
    assert.match(n, /Custom build/);
    assert.doesNotMatch(n, /site builder/i);
  }
  assert.equal(themeName('work', '2026-11-30 10:00'), 'Custom build 2026-11-30 10:00');
  assert.equal(themeName('backup', '2026-11-30 10:00'), 'Custom build backup 2026-11-30 10:00');
});

test('no code names a theme "(site builder)"', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server', 'shopify', 'revision.js'), 'utf8');
  assert.doesNotMatch(src, /\(site builder\)`/);
  assert.match(src, /themeName\('backup'\)/);
});
