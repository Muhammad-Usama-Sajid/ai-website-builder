// 16 Dec 2026 (owner "okay do that", point 2): the start reading was full (97,741 of 97,773 chars). A job now reads only
// the method rows of its own phases (rule-ledger tags) + the every-phase rows, made fresh at its start; the worker's
// prompt names that file. Fails on the old code (no job-reading.mjs; the prompt sent every job to the whole list).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readingOf } from '../scripts/job-reading.mjs';
import { unitId } from '../scripts/rule-ledger.mjs';
import { promptFor } from '../scripts/auto-work.mjs';

const MD = '## 4. Build\n| Task | The default | Since |\n|---|---|---|\n| Every job | a | x |\n| Build only | b | x |\n| Review only | c | x |\n| New, no tag | d | x |\nA note line.';
const L = { [unitId('| Every job | a | x |')]: { phase: [0] }, [unitId('| Build only | b | x |')]: { phase: [4] }, [unitId('| Review only | c | x |')]: { phase: [6] } };

test('a job reads the rows of its phases, the every-phase rows and the untagged ones', () => {
  const build = readingOf(MD, L, 'build'); const review = readingOf(MD, L, 'review');
  for (const s of ['## 4. Build', '| Task | The default | Since |', '| Every job |', '| New, no tag |', 'A note line.']) { assert.ok(build.includes(s), s); assert.ok(review.includes(s), s); }
  assert.ok(build.includes('| Build only |')); assert.ok(!build.includes('| Review only |'));
  assert.ok(review.includes('| Review only |')); assert.ok(!review.includes('| Build only |'));
});

test('the worker sends each job to its own rows', () => {
  const p = promptFor({ text: '2026-12-16T01:00 PAGE REVIEW: "N" (card abc123def456) page home -> x (times UTC)', card: 'abc123def456', page: 'home', job: 'review' });
  assert.match(p, /YOUR METHOD ROWS data\/trello-sync\/reading\/review\.md/);
});
