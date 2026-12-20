// 16 Dec 2026 (owner OK to plan A, after "A lot of ai is consumed whats the reason"): 12 AI sessions of 15 Dec (8% of
// the AI) only waited for a clean npm test and committed one saved patch. scripts/commit-ready.mjs does that with plain
// code; the worker never starts an AI session for such a line. Fails on the old code (no commit-ready.mjs; the worker
// started the line).
import test from 'node:test';
import assert from 'node:assert/strict';
import { patchPaths, commitMessage, closeLines, isPatchCommitLine, NOTE } from '../scripts/commit-ready.mjs';
import { parseInbox, blockReason } from '../scripts/auto-work.mjs';

const LINE = '2026-12-15T23:42 TOOL FIX (commit only): text-link hover keeps its words. When npm test is clean, commit ONLY data/trello-sync/commit-ready/2026-12-15-23-45-rp-hover-words.patch (git apply --cached) (times UTC)';

test('the worker never starts an AI session for a "commit only" line with a saved patch', () => {
  assert.equal(isPatchCommitLine(LINE), true);
  const lines = parseInbox(`- [ ] ${LINE}\n`);
  assert.match(blockReason(lines[0], lines) ?? '', /commit-ready\.mjs .*no AI/);
  // a commit-only line WITHOUT a patch (hunks described in words) still goes to a session
  assert.equal(isPatchCommitLine('2026-12-15T20:55 TOOL FIX (commit only): commit ONLY these own hunks: scripts/code-audit.mjs (times UTC)'), false);
});

test('the paths of a patch, the message with the batch note once, the line closed with the commit id', () => {
  const patch = 'diff --git a/squarespace/live-page-only.mjs b/squarespace/live-page-only.mjs\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\ndiff --git a/test/hover-words.test.js b/test/hover-words.test.js\nnew file mode 100644\n';
  assert.deepEqual(patchPaths(patch), ['squarespace/live-page-only.mjs', 'test/hover-words.test.js']);
  const m = commitMessage('2026-12-15-23-45-rp-hover-words', `Hover keeps the words\n\n${NOTE}\n`);
  assert.equal(m.split(NOTE).length, 2, 'the batch note once (the commit hook needs it)');
  assert.match(m, /^Hover keeps the words\n/);
  assert.match(commitMessage('x'), /^Tool fix x/);
  const t = closeLines(`- [ ] ${LINE}\n- [ ] other line\n`, '2026-12-15-23-45-rp-hover-words', 'abc1234', new Date('2026-12-16T01:00:00Z'));
  assert.match(t.split('\n')[0], /^- \[x\] .* -- DONE 2026-12-16T01:00: commit abc1234 by scripts\/commit-ready\.mjs \(no AI\)$/);
  assert.equal(t.split('\n')[1], '- [ ] other line');
  assert.equal(closeLines('- [ ] other line\n', 'nothing', 'abc'), null);
});

// 19 Dec 2026: on a busy PC (6 page sessions) the parallel npm test timed out real-Chrome tests on BOTH tries, so no
// patch was ever committed; one test file at a time passed on the same code. The old code ran try 2 the same way.
test('commit-ready: the second npm test try runs one test file at a time (busy PC)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../scripts/commit-ready.mjs', import.meta.url), 'utf8');
  assert.match(src, /t === 2 \? \['--test-concurrency=1'\] : \[\]/);
});
