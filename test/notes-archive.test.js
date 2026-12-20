// SMALL NOTE FILES (owner 16 Dec 2026, point 4 of the reliable plan): old status entries and answered questions leave
// knowledge/STATUS.md and knowledge/QUESTIONS-FOR-OWNER.md at each board sync. Fails on the old code (no such script;
// the sync and the snapshot did not move or commit them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dateOf, splitStatus, splitQuestions, KEEP_DAYS } from '../scripts/notes-archive.mjs';
import { SNAPSHOT_PATHS } from '../scripts/commit-ready.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = Date.UTC(2026, 11, 16, 1, 0);

test('dateOf reads both date forms, the first one wins', () => {
  assert.equal(dateOf('- 2026-12-15 23:25 UTC x'), Date.UTC(2026, 11, 15));
  assert.equal(dateOf('- 14 Dec 2026 ~04:30 PKT, later 2026-12-15'), Date.UTC(2026, 11, 14));
  assert.equal(dateOf('- no date here'), null);
});

test(`STATUS.md: entries older than ${KEEP_DAYS} days move; new, undated and the archive pointer stay`, () => {
  const md = ['- 14 Dec 2026 (tool chat): entries of 3 - 11 Dec 2026 moved to archive/x.md.', '- 2026-12-15 new', '- 12 Dec 2026 old one', '- undated note', '- 10 Dec 2026 older'].join('\n');
  const { keep, moved } = splitStatus(md, NOW);
  assert.deepEqual(moved, ['- 12 Dec 2026 old one', '- 10 Dec 2026 older']);
  assert.match(keep, /moved to archive/); assert.match(keep, /2026-12-15 new/); assert.match(keep, /undated note/);
});

test('QUESTIONS-FOR-OWNER.md: only ANSWERED / DONE sections older than a day move; open and put-off ones stay', () => {
  const md = ['# Questions', '',
    '## Q-A (13 Dec 2026) - ANSWERED by the owner', 'text',
    '## Q-B (13 Dec 2026)', 'Answer: "OK ACCEPT b" (keep) or tell me another layout.',
    '## Q-C (14 Dec 2026)', 'ANSWER (owner, 14 Dec 2026): "wait for these 2 built, after that we will do"',
    '## Q-D (14 Dec 2026)', 'DONE 14 Dec 2026 (tool abc): made.',
    '## Q-E (16 Dec 2026 00:30 UTC) - ANSWERED', 'too new'].join('\n');
  const { keep, moved } = splitQuestions(md, NOW);
  assert.deepEqual(moved.map((p) => p.split('\n')[0]), ['## Q-A (13 Dec 2026) - ANSWERED by the owner', '## Q-D (14 Dec 2026)']);
  for (const q of ['Q-B', 'Q-C', 'Q-E']) assert.match(keep, new RegExp(`## ${q} `));
  assert.match(keep, /^# Questions/);
});

test('the board sync runs it and the snapshot commits the note files and their archive', () => {
  const sync = fs.readFileSync(path.join(ROOT, 'scripts', 'trello-sync.mjs'), 'utf8');
  assert.match(sync, /import\('\.\/notes-archive\.mjs'\)[^\n]*archiveNotes\(\)/);
  for (const p of ['knowledge/STATUS.md', 'knowledge/QUESTIONS-FOR-OWNER.md', 'archive/knowledge-history/']) assert.ok(SNAPSHOT_PATHS.includes(p), p);
});
