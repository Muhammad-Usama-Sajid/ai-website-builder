// Worker sessions start lean (14 Dec 2026): only the tools the jobs use, no plugin skills. Before: ~184 tools and
// ~80 skills (trading, Zoom, ...), ~51k tokens of context at the start of every session, re-read at every step; now ~26k.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sessionArgs, JOB_TOOLS } from '../scripts/auto-work.mjs';

test('a session gets the job tool list and no skills', () => {
  const a = sessionArgs({ model: 'opus' });
  assert.equal(a[a.indexOf('--tools') + 1], JOB_TOOLS);
  assert.ok(a.includes('--disable-slash-commands'));
  assert.equal(a[a.indexOf('--model') + 1], 'opus');
  assert.ok(sessionArgs({ model: 'opus', maxBudgetUsd: 5 }).includes('--max-budget-usd'));
  assert.equal(sessionArgs({ model: 'x', tools: 'Bash, Read' })[a.indexOf('--tools') + 1], 'Bash,Read', 'config autoWork.tools overrides');
});
test('every tool the job logs used is in the list (ToolSearch keeps the Unsplash photos of design jobs)', () => {
  for (const t of ['Bash', 'PowerShell', 'Read', 'Edit', 'Write', 'Grep', 'Glob', 'Monitor', 'TaskStop', 'ToolSearch', 'ListAgents', 'SendMessage']) assert.ok(JOB_TOOLS.split(',').includes(t), t);
});
test('runSession uses sessionArgs (the old inline command had no --tools)', () => {
  const s = fs.readFileSync(new URL('../scripts/auto-work.mjs', import.meta.url), 'utf8');
  assert.match(s, /const args = sessionArgs\(cfg\);/);
});
