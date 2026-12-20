// 16 Dec 2026 (owner "okay do that", point 3): to-do lines grew up to 4,285 characters of session notes, and the tool
// misread an old note as a stop (3 Northwind reviews never started). A job's long notes on its line move to the progress
// file (the mark stays); a new line with a very long task keeps its head and names the file with the full task.
// Fails on the old code (no line-notes.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tidyNotes, tidyJobLine, shortNewLines, NOTE_MAX } from '../scripts/line-notes.mjs';
import { parseInbox } from '../scripts/auto-work.mjs';

const LONG = `LEFT FOR the research-profile build chain: the page is NOT built yet ${'and many more words '.repeat(30)}`;

test('a long note keeps its mark, short notes stay', () => {
  const r = tidyNotes(` -- claimed by auto-work 2026-12-15T04:59 (log x.log) -- ${LONG} -- DONE 05:10`, { where: 'p.md' });
  const parts = r.text.split(' -- ');
  assert.equal(parts[1], 'claimed by auto-work 2026-12-15T04:59 (log x.log)');
  assert.match(parts[2], /^LEFT FOR the research-profile build chain: .* \.\.\. \(full note: p\.md\)$/);
  assert.ok(parts[2].length <= NOTE_MAX);
  assert.equal(parts[3], 'DONE 05:10');
  assert.equal(r.moved.length, 1);
});

test('at a job\'s end its line is made short and the full note is in the progress file', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const claimed = '2026-12-15T03:31 PAGE REVIEW: "N" (card abc123def456) page home -> review (times UTC)';
  const inbox = `- [ ] other\n- [x] ${claimed} -- claimed by auto-work 2026-12-15T04:59 (log x.log) -- ${LONG}\n`;
  const out = tidyJobLine(inbox, claimed, { card: 'abc123def456', page: 'home', root });
  const l = parseInbox(out).find((x) => x.text.startsWith(claimed));
  assert.ok(l.raw.length < 600); assert.equal(l.page, 'home');
  assert.match(fs.readFileSync(path.join(root, 'data', 'clients', 'abc123def456', 'pages', 'finish', 'home-progress.md'), 'utf8'), /and many more words/);
  assert.equal(tidyJobLine(`- [ ] ${claimed} -- DONE\n`, claimed, { card: 'abc123def456', page: 'home', root }), null);
});

test('a new line with a very long task keeps its head; a claimed line is never cut here', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'notes-'));
  const task = `2026-12-16T01:00 CONTINUE BUILD: "N" (card abc123def456) page home (fix round 2) -> ${'fix this and that '.repeat(120)}(times UTC)`;
  const out = shortNewLines(`- [ ] ${task}\n- [ ] ${task} -- claimed by auto-work x\n`, { root });
  const [a, b] = parseInbox(out);
  assert.ok(a.raw.length < 900); assert.equal(a.page, 'home'); assert.equal(a.job, 'build');
  assert.match(a.text, /THE FULL TASK: data\/trello-sync\/line-notes\/2026-12-16T0100-abc123def456-\d+\.md \(read it first\) \(times UTC\)$/);
  assert.ok(b.raw.length > 2000, 'claimed: untouched');
  const f = path.join(root, /THE FULL TASK: (\S+)/.exec(a.text)[1]);
  assert.ok(fs.readFileSync(f, 'utf8').includes(task));
});
