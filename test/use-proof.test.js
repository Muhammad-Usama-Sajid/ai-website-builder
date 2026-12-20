// PLAN STEP 10 (15 Dec 2026): old things aside IN CODE (a worker hook refuses archive/ and D:\Archive) and a proof of
// use read from the worker logs (phase page, tips, archive, note stops). Before: 34 worker sessions read archive files.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { oldRef } from '../scripts/worker-hooks/no-archive.mjs';
import { proofOf, report } from '../scripts/use-proof.mjs';
import { sessionArgs, workerSettings, WORKER_SETTINGS } from '../scripts/auto-work.mjs';

const HOOK = fileURLToPath(new URL('../scripts/worker-hooks/no-archive.mjs', import.meta.url));
const hook = (input, env = {}) => spawnSync(process.execPath, [HOOK], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, SQSP_OLD: '', ...env } });

test('oldRef: archive/ of this folder and D:\\Archive are old; other folders named archive are not', () => {
  for (const s of ['cat archive/owner-rules/a.md', 'D:\\sqsp-builder\\archive\\x.md', 'D:/sqsp-builder/archive/x', 'ls D:/Archive', 'D:\\Archive\\old', '"./archive/x"']) assert.ok(oldRef(s), s);
  for (const s of ['cat knowledge/RULE-BOOK.md', 'ls data/clients/x/archive/', 'git log', 'archived rows']) assert.ok(!oldRef(s), s);
});

test('the hook refuses a worker read of the archive (exit 2 + the reason), allows the rest, and SQSP_OLD=1 opens it', () => {
  const r = hook({ tool_name: 'Read', tool_input: { file_path: 'D:\\sqsp-builder\\archive\\knowledge-history\\x.md' } });
  assert.equal(r.status, 2); assert.match(r.stderr, /REFUSED \(old things aside/);
  assert.equal(hook({ tool_name: 'Read', tool_input: { file_path: 'D:\\sqsp-builder\\knowledge\\PLAN.md' } }).status, 0);
  assert.equal(hook({ tool_name: 'Bash', tool_input: { command: 'cat archive/a.md' } }, { SQSP_OLD: '1' }).status, 0);
});

test('every worker session loads the hook (the old sessions had no --settings)', () => {
  const a = sessionArgs({ model: 'opus' });
  assert.ok(a.includes('--settings')); assert.match(a[a.indexOf('--settings') + 1], /worker-settings\.json/);
  const s = workerSettings('node');
  assert.match(s.hooks.PreToolUse[0].hooks[0].command, /no-archive\.mjs/);
  assert.match(WORKER_SETTINGS, /worker-settings\.json$/);
  const src = fs.readFileSync(new URL('../scripts/auto-work.mjs', import.meta.url), 'utf8');
  assert.match(src, /writeWorkerSettings\(\);\n\s+const args = sessionArgs\(cfg\);/);
  assert.match(src, /WORKER START: prompt/);
});

const J = (o) => JSON.stringify(o);
const use = (input) => J({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input }] } });
const res = (content) => J({ type: 'user', message: { content: [{ type: 'tool_result', content }] } });

test('proof: a phase 5 line without its page and an archive file opened are MISSES', () => {
  const bad = ['WORKER START: prompt 15000 chars; phase page: no; line phase: 5; settings x', use({ file_path: 'archive/x.md' }), res('the old text')].join('\n');
  const p = proofOf(bad);
  assert.deepEqual(p.misses, ['phase 5 line without its phase page', 'archive opened (1x)']);
  const good = ['WORKER START: prompt 30000 chars; phase page: yes; line phase: 5; settings x', use({ file_path: 'archive/x.md' }), res('REFUSED (old things aside, owner 14 Dec 2026): ...'), res('PROBLEMS: spacing\nTIPS (from the book):\n- x')].join('\n');
  const q = proofOf(good);
  assert.deepEqual(q.misses, []); assert.equal(q.tips, true); assert.equal(q.archiveRefused, 1);
  assert.match(report([{ log: 'a.log', p }, { log: 'b.log', p: q }, { log: 'c.log', p: proofOf('') }]), /2 session\(s\) judged, 1 with a miss; 1 from before step 10/);
});

test('proof: a session that ends waiting on a NOTE is shown to look at', () => {
  const t = ['WORKER START: prompt 1 chars; phase page: no; line phase: none; settings x', J({ type: 'result', result: 'The page waits for the owner: 3 notes left (pixel compares).' })].join('\n');
  assert.equal(proofOf(t).noteStop, true);
  assert.equal(proofOf(['WORKER START: prompt 1 chars; phase page: no; line phase: none; settings x', J({ type: 'result', result: 'Done: 0 faults.' })].join('\n')).noteStop, false);
});
