// 16 Dec 2026 (owner "okay do that", point 1): 163 files were changed but not in git, from many sessions; nobody could
// commit (npm test red on each other's unfinished work). Now every job's OWN changes (its Edit / Write steps) are saved
// as a patch at its end; other sessions' parts of the same file stay out. Fails on the old code (no own-changes.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { repoPath, editsOf, hunksOf, ownHunk, applyHunks, newFilePatch } from '../scripts/own-changes.mjs';

const ROOT = 'D:\\sqsp-builder';
const use = (name, input) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'x', name, input }] } });

test('the edits of a job record, as repository paths', () => {
  assert.equal(repoPath('D:\\sqsp-builder\\scripts\\a.mjs', ROOT), 'scripts/a.mjs');
  assert.equal(repoPath('d:/SQSP-builder/test/b.test.js', ROOT), 'test/b.test.js');
  assert.equal(repoPath('C:\\Users\\Hp\\x.md', ROOT), null, 'outside the folder');
  const rec = [use('Edit', { file_path: 'D:\\sqsp-builder\\scripts\\a.mjs', old_string: 'const a = 1;', new_string: 'const a = 2;\nconst b = 3;' }),
    use('Write', { file_path: 'D:\\sqsp-builder\\test\\n.test.js', content: 'new\r\n' }), use('Bash', { command: 'ls' }), 'not json'].join('\n');
  const e = editsOf(rec, ROOT);
  assert.deepEqual(e.map((x) => x.file), ['scripts/a.mjs', 'test/n.test.js']);
  assert.equal(e[1].whole, 'new\n');
});

test('only this job\'s hunks; HEAD + those hunks; a new file as a patch', () => {
  const diff = 'diff --git a/s.mjs b/s.mjs\nindex 1..2 100644\n--- a/s.mjs\n+++ b/s.mjs\n@@ -2 +2,2 @@\n-const a = 1;\n+const a = 2;\n+const b = 3;\n@@ -5,0 +7 @@\n+// another session\n';
  const d = hunksOf(diff);
  assert.equal(d.hunks.length, 2);
  const edits = [{ file: 's.mjs', old: 'const a = 1;', new: 'const a = 2;\nconst b = 3;' }];
  assert.deepEqual(d.hunks.map((h) => ownHunk(h, edits)), [true, false]);
  const head = 'x\nconst a = 1;\ny\nz\nw\n';
  assert.equal(applyHunks(head, d.hunks.filter((h) => ownHunk(h, edits))), 'x\nconst a = 2;\nconst b = 3;\ny\nz\nw\n');
  assert.equal(applyHunks(head, [d.hunks[1]]), 'x\nconst a = 1;\ny\nz\nw\n// another session\n');
  // a hunk that only removes lines: this job's when its old text had them
  const rm = hunksOf('@@ -3 +2,0 @@\n-y\n').hunks[0];
  assert.equal(ownHunk(rm, [{ old: 'y\nz', new: 'z' }]), true);
  assert.match(newFilePatch('t/n.test.js', 'a\nb\n'), /^diff --git a\/t\/n\.test\.js b\/t\/n\.test\.js\nnew file mode 100644\n--- \/dev\/null\n\+\+\+ b\/t\/n\.test\.js\n@@ -0,0 \+1,2 @@\n\+a\n\+b\n$/);
});
