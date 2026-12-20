// ONE RULE BOOK (owner, 14 Dec 2026: "we want to have 1 consistent rule book not multiple please"). Before, his rules
// were spread over CLAUDE.md, CURRENT-METHODS, LOOK-KIT, OWNER-PERMISSIONS, WORKFLOW, BAD-HABITS and a separate video
// file, and old lines contradicted newer ones (Scale "refused", number circles as code, dashes as code). This test fails
// on the old state (no knowledge/RULE-BOOK.md, nothing points to it).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('the rule book exists and holds every hard rule (also in CLAUDE.md, the same words)', () => {
  const book = read('knowledge/RULE-BOOK.md'); const claude = read('CLAUDE.md');
  for (const words of ['Bloom is never touched', 'No women in photos, also not seen from behind', 'No nudity or too much skin',
    'Never publish, buy, delete or change billing without his explicit OK', 'OK PUBLISH', 'Partner delivery only after HE moves our card to Done',
    'No paid APIs', 'At most 2 code sections per page', 'OK CODE <name>', 'BUILT ONCE, then FIXED IN PLACE', 'Never ask "OK REBUILD"']) {
    assert.ok(book.includes(words), `rule book: ${words}`);
  }
  for (const words of ['Bloom is never touched', 'No women in photos, also not seen from behind', 'No paid APIs', 'At most 2 code sections per page']) assert.ok(claude.includes(words), `CLAUDE.md: ${words}`);
  assert.match(book, /never closes the owner's own browser tabs/);
  assert.match(book, /Approvals count ONLY from his own board comments/);
});

test('all 16 video rules are in the book, each once; the old video file only points to it', () => {
  const book = read('knowledge/RULE-BOOK.md');
  for (let n = 1; n <= 16; n++) assert.equal(book.split(`VIDEO ${n} |`).length - 1, 1, `VIDEO ${n}`);
  const old = read('knowledge/owner-rules/video-lessons-2026-12-14.md');
  assert.match(old, /RULE-BOOK\.md/); assert.ok(old.split('\n').filter(Boolean).length <= 3, 'a pointer, not a second copy');
});

test('CLAUDE.md, the build job and the reviewer read the rule book; old conflicting lines are gone', () => {
  assert.match(read('CLAUDE.md'), /THE RULE BOOK = knowledge\/RULE-BOOK\.md/);
  assert.match(read('knowledge/jobs/build.md'), /Read knowledge\/RULE-BOOK\.md first/);
  assert.match(read('knowledge/WORKFLOW.md'), /## 11\. The REVIEWER's checklist\r?\n- Read knowledge\/RULE-BOOK\.md first\./);
  assert.doesNotMatch(read('knowledge/LOOK-KIT.md'), /which stays refused/, 'Scale: RULE-BOOK C14');
  assert.doesNotMatch(read('knowledge/CURRENT-METHODS.md'), /Design > Transforms > Scale stays refused/);
  assert.doesNotMatch(read('knowledge/jobs/build.md'), /a dash = a native line or shape/, 'dash: RULE-BOOK E2');
  assert.match(read('knowledge/RULE-BOOK.md'), /## Resolved 14 Dec 2026/);
});
