// ACCEPTED ITEMS ALREADY TOLD (owner, 6 Dec 2026, cleanup C3: "archive the 1,093 old lines" so the finish lists show only
// new things). Before: every check listed every accepted item again (1,093 "~" lines in 86 lists). The items stay accepted;
// only the ones not told yet are listed, the older ones as a count.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { acceptedToTell, toldFile } from '../squarespace/finish-page.mjs';

test('only accepted items not told yet are listed; the older ones are a count', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'told-'));
  assert.deepEqual(acceptedToTell(['a', 'b'], 'c1', data), { fresh: ['a', 'b'], older: 0 }, 'nothing told yet: all listed');
  fs.mkdirSync(path.dirname(toldFile('c1', data)), { recursive: true });
  fs.writeFileSync(toldFile('c1', data), JSON.stringify(['a']));
  assert.deepEqual(acceptedToTell(['a', 'b'], 'c1', data), { fresh: ['b'], older: 1 });
  const src = fs.readFileSync(new URL('../squarespace/finish-page.mjs', import.meta.url), 'utf8');
  assert.match(src, /new\$\{older \? `; \$\{older\} older one\(s\) already told/);
});
