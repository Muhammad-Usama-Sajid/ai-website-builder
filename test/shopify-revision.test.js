// The revision engine's plain-code parts and the CLI safety rules (no store, no Claude).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applyChanges } from '../server/shopify/revision.js';
import { parseJson, run, storeDomain } from '../server/shopify/cli.js';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'shopify-theme');
const copy = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rev-'));
  fs.cpSync(FIXTURE, dir, { recursive: true });
  return dir;
};
const firstSection = (dir) => {
  const tpl = JSON.parse(fs.readFileSync(path.join(dir, 'templates', 'index.json'), 'utf8').replace(/^\s*\/\*[\s\S]*?\*\/\s*/, ''));
  return [tpl, Object.keys(tpl.sections)[0]];
};

test('set changes one JSON key and keeps everything else', () => {
  const dir = copy();
  const [before, id] = firstSection(dir);
  const r = applyChanges(dir, [{ id: 'c1', edits: [{ file: 'templates/index.json', op: 'set', path: ['sections', id, 'settings', 'heading'], value: '"Summer sale"' }] }]);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.files, ['templates/index.json']);
  const [after] = firstSection(dir);
  assert.equal(after.sections[id].settings.heading, 'Summer sale');
  assert.deepEqual(after.order, before.order);
});

test('replace must find its text exactly once; nothing is changed by guesswork', () => {
  const dir = copy();
  const file = fs.readdirSync(path.join(dir, 'sections')).find((f) => f.endsWith('.liquid'));
  const r = applyChanges(dir, [{ id: 'c1', edits: [{ file: `sections/${file}`, op: 'replace', find: 'text that is not there', replace: 'x' }] }]);
  assert.equal(r.files.length, 0);
  assert.match(r.problems[0].message, /appears 0 times/);
});

test('paths outside the theme folders are refused', () => {
  const dir = copy();
  for (const bad of ['../evil.liquid', 'C:/Windows/x.txt', 'node_modules/x.js', '']) {
    const r = applyChanges(dir, [{ id: 'c1', edits: [{ file: bad, op: 'create', content: 'x' }] }]);
    assert.equal(r.files.length, 0, bad);
    assert.equal(r.problems.length, 1, bad);
  }
});

test('create adds a new asset; create over an existing file is refused', () => {
  const dir = copy();
  const ok = applyChanges(dir, [{ id: 'c1', edits: [{ file: 'assets/site-builder.css', op: 'create', content: '.button{border-radius:999px}' }] }]);
  assert.deepEqual(ok.files, ['assets/site-builder.css']);
  const again = applyChanges(dir, [{ id: 'c2', edits: [{ file: 'assets/site-builder.css', op: 'create', content: 'x' }] }]);
  assert.match(again.problems[0].message, /already exists/);
});

test('the CLI wrapper never passes --allow-live and only accepts store addresses', () => {
  assert.throws(() => run('example', ['theme', 'push', '--allow-live']), /never uses --allow-live/);
  assert.equal(storeDomain('https://Shop-1.myshopify.com/admin'), 'shop-1.myshopify.com');
  assert.throws(() => storeDomain('admin.shopify.com'), /not a Shopify store address/);
  assert.throws(() => storeDomain('a b; rm -rf'), /not a Shopify store address/);
});

test('CLI 5.x JSON is read from the last printed object', () => {
  assert.deepEqual(parseJson('{"type":"diagnostic"}\n{"themes":[{"id":"1"}]}'), { themes: [{ id: '1' }] });
  assert.equal(parseJson(''), null);
});
