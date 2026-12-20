// storeExecute sends big queries / variables through files (29 Nov 2026, Kestrel: a whole settings_data.json on the
// command line failed with ENAMETOOLONG). The old behaviour (always --variables inline) fails these tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { executeArgs, INLINE_LIMIT } from '../server/shopify/cli.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'exec-args-'));

test('small query and variables stay inline', () => {
  const { args, cleanup } = executeArgs('query { shop { name } }', { a: 1 }, false, { dir: dir() });
  assert.deepEqual(args, ['store', 'execute', '--query', 'query { shop { name } }', '--variables', '{"a":1}']);
  cleanup();
});

test('big variables go to --variable-file, and the file holds the JSON until cleanup', () => {
  const d = dir();
  const big = { value: 'x'.repeat(INLINE_LIMIT + 10) };
  const { args, cleanup } = executeArgs('mutation { x }', big, true, { dir: d });
  assert.ok(!args.includes('--variables'));
  const f = args[args.indexOf('--variable-file') + 1];
  assert.deepEqual(JSON.parse(fs.readFileSync(f, 'utf8')), big);
  assert.equal(args.at(-1), '--allow-mutations');
  cleanup();
  assert.equal(fs.existsSync(f), false);
});

test('a big query goes to --query-file', () => {
  const q = `query { ${'shop { name } '.repeat(1000)} }`;
  const { args, cleanup } = executeArgs(q, null, false, { dir: dir() });
  assert.ok(!args.includes('--query'));
  assert.equal(fs.readFileSync(args[args.indexOf('--query-file') + 1], 'utf8'), q);
  cleanup();
});
