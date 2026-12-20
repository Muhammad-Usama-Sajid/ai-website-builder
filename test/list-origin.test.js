// PROOF OF ORIGIN (work order 6, owner 8 Dec 2026): Stacy's 4 page lists were written by page scripts
// (design/layout/make-<page>-v2.mjs) instead of grid page -> converter; nothing knew where a list came from. Now the
// converter stamps the list and the builder refuses a list without the stamp, a list changed after converting, a list
// whose grid page changed after, and a design folder holding scripts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stampList, originFaults, listFingerprint, scriptFiles, pageOriginFaults } from '../squarespace/list-origin.mjs';

const list = { about: 'x', page: 'home', title: 'Home', sections: [{ rows: { d: 4, m: 4 }, blocks: [{ key: 't', type: 'text', style: 'p2', words: 'Hello', d: [2, 10, 1, 3], m: [2, 10, 1, 3] }] }] };
const grid = '<html><body><section><div class="b" style="--d:2/10/1/3">Hello</div></section></body></html>';

test('a list written by hand or by a page script (no stamp) is refused', () => {
  const f = originFaults(list, { gridText: grid });
  assert.equal(f.length, 1); assert.match(f[0], /NO ORIGIN/);
});

test('a converted list passes; key order and spacing do not change its fingerprint', () => {
  const s = stampList(list, { gridRel: 'design/grid-home.html', gridText: grid, commit: 'abc' });
  assert.deepEqual(originFaults(s, { gridText: grid }), []);
  const reordered = JSON.parse(JSON.stringify({ sections: s.sections, title: s.title, page: s.page, about: s.about, origin: s.origin }));
  assert.deepEqual(originFaults(reordered, { gridText: grid.replace(/\n/g, '\r\n') }), []);
  assert.equal(listFingerprint(s), s.origin.listFingerprint);
});

test('a converted list changed by hand after converting is refused', () => {
  const s = stampList(list, { gridRel: 'design/grid-home.html', gridText: grid });
  s.sections[0].blocks[0].words = 'Hello world';
  assert.match(originFaults(s, { gridText: grid }).join(' '), /changed after converting/);
});

test('a grid page changed after converting (a stale list) or missing is refused', () => {
  const s = stampList(list, { gridRel: 'design/grid-home.html', gridText: grid });
  assert.match(originFaults(s, { gridText: grid.replace('Hello', 'Hi') }).join(' '), /grid page .* changed after converting/);
  assert.match(originFaults(s, { gridText: null }).join(' '), /is missing/);
});

test('a list stamped by another tool is refused', () => {
  const s = stampList(list, { tool: 'make-home-v2', gridRel: 'design/grid-home.html', gridText: grid });
  assert.match(originFaults(s, { gridText: grid }).join(' '), /not by the converter/);
});

test('scripts in a client design folder are found (Stacy make-*-v2.mjs, Wellness gen-<page>.mjs) and refuse the page', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'origin-'));
  fs.mkdirSync(path.join(dir, 'design', 'layout'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'design', 'grid-src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'design', 'grid-home.html'), grid);
  fs.writeFileSync(path.join(dir, 'design', 'layout', 'home.json'), JSON.stringify(stampList(list, { gridRel: 'design/grid-home.html', gridText: grid })));
  assert.deepEqual(pageOriginFaults(dir, 'home'), []);
  fs.writeFileSync(path.join(dir, 'design', 'layout', 'make-home-v2.mjs'), '// page script');
  fs.writeFileSync(path.join(dir, 'design', 'grid-src', 'gen-home.mjs'), '// drawing script');
  assert.equal(scriptFiles(path.join(dir, 'design')).length, 2);
  const f = pageOriginFaults(dir, 'home');
  assert.equal(f.filter((x) => /SCRIPT IN THE DESIGN FOLDER/.test(x)).length, 2);
  fs.rmSync(dir, { recursive: true, force: true });
});
