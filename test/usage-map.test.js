// The usage map (owner, 5 Dec 2026, helpers cleanup the safe way): a helper is protected only when the chain CALLS it
// (import, spawn, a shell line), never because a comment or an advice text names it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildEdges, reach, stripComments, suggestGroup, makeMap, listHelpers } from '../scripts/usage-map.mjs';

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-map-'));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), text);
  }
  return root;
}

test('a name in a comment is no use', () => {
  assert.doesNotMatch(stripComments('// replaces old.mjs\nconst a = 1; /* old.mjs */', 'x.mjs'), /old\.mjs/);
  assert.doesNotMatch(stripComments('# old.sh was here\necho hi', 'x.sh'), /old\.sh/);
  assert.match(stripComments("const u = 'http://x/old.mjs';", 'x.mjs'), /old\.mjs/);
});

test('import and spawn are calls; a name inside advice text only names it', () => {
  const root = fixture({
    'scripts/a.mjs': "import { x } from './b.mjs';\nconst hint = 'then run c.mjs by hand';\n" + '\n'.repeat(20) + "spawn(process.execPath, [path.join(ROOT, 'scripts', 'd.mjs')]);\n",
    'scripts/b.mjs': 'export const x = 1;\n',
    'scripts/c.mjs': '\n',
    'scripts/d.mjs': '\n',
  });
  const helpers = listHelpers(root);
  const e = buildEdges(root, helpers, ['scripts/a.mjs']);
  assert.deepEqual([...e.get('scripts/a.mjs')].sort(), ['scripts/b.mjs', 'scripts/c.mjs', 'scripts/d.mjs']);
  assert.deepEqual([...e.calls.get('scripts/a.mjs')].sort(), ['scripts/b.mjs', 'scripts/d.mjs']);
  const via = reach(['scripts/a.mjs'], e.calls);
  assert.equal(via.get('scripts/d.mjs'), 'scripts/a.mjs');
  assert.equal(via.has('scripts/c.mjs'), false);
});

test('groups: protected first, a file nothing uses is NOTHING', () => {
  const base = { protected: false, started: false, namedByLive: [], codeUsers: [], tests: [], docs: [] };
  assert.equal(suggestGroup({ ...base, protected: true, tests: ['t'] }), 'PROTECTED');
  assert.equal(suggestGroup({ ...base, namedByLive: ['x'], codeUsers: ['x'] }), 'NAMED BY LIVE CODE');
  assert.equal(suggestGroup({ ...base, tests: ['t'] }), 'TESTS ONLY');
  assert.equal(suggestGroup(base), 'NOTHING');
});

test('on the real folder: the chain and everything it imports is protected', () => {
  const map = makeMap({ data: false });
  const row = (f) => map.rows.find((r) => r.file === f);
  for (const f of ['scripts/design-from-layout.mjs', 'scripts/html-to-layout.mjs', 'squarespace/build-from-layout.mjs', 'squarespace/finish-page.mjs', 'server/index.js', 'scripts/auto-work.mjs', 'squarespace/quick.mjs', 'squarespace/code-rules.mjs']) {
    assert.equal(row(f)?.group, 'PROTECTED', f);
  }
});
