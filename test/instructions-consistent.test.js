// TOOL-FIX-PLAN phase 4 (3 Dec 2026): short, consistent instructions. Every test here fails on the files as they were
// before phase 4 (CLAUDE.md 12,135 chars with the whole procedure; start reading 293,320 chars; "groups of 3 to 4" /
// "up to 6"; pageBatch 3; inline text-style.mjs as a default; publish "without asking"; no BUILDER-BRIEF.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
// 14 Dec 2026: Windows line ends (\r) are not text: a tool that rewrote CURRENT-METHODS.md with CRLF added 240 "chars" and failed the limit
const chars = (f) => [...read(f).replace(/\r/g, '')].length;
const BEFORE = 293320; // CLAUDE.md + WORKFLOW + CURRENT-METHODS + TOOLS + owner-rules INDEX before phase 4

test('CLAUDE.md is a short pointer: the finished fix plan is one line (14 Dec 2026), the hard rules stay', () => {
  const c = read('CLAUDE.md');
  assert.ok(chars('CLAUDE.md') < 4000, `CLAUDE.md is ${chars('CLAUDE.md')} chars`);
  assert.match(c, /tool fix plan is done/); // 14 Dec 2026: the plan finished 11 Dec; "IN FORCE ... read FIRST" sent chats to 102k chars of old notes
  assert.doesNotMatch(c, /TOOL FIX PLAN IN FORCE|worker stays off/);
  for (const must of [/publish, buy, delete or change billing/, /Switch \/ publish pages only with his OK/, /moves our card to Done/, /Bloom is never touched/, /No women in photos/, /knowledge\/WORKFLOW\.md/, /knowledge\/jobs\/build\.md/, /knowledge\/jobs\/design\.md/, /safety > the client's wishes > the owner's style > the checks/]) assert.match(c, must);
  assert.doesNotMatch(c, /otherproject/i);
});

// CHANGED W6 (owner 5 Dec 2026): the one builder brief became one short file per job type (BUILDER-BRIEF.md archived)
test('one instruction file per job type, each at most two pages; the design guide at most two pages', () => {
  for (const j of ['design', 'build', 'revision', 'delivery', 'shopify']) assert.ok(chars(`knowledge/jobs/${j}.md`) <= 8000, `knowledge/jobs/${j}.md`);
  assert.ok(chars('knowledge/DESIGN-GUIDE.md') <= 8000, 'DESIGN-GUIDE.md: two pages = at most ~8000 characters');
  assert.equal(fs.existsSync(path.join(ROOT, 'knowledge', 'BUILDER-BRIEF.md')), false, 'archived');
});

// CHANGED 16 Dec 2026 (owner, point 2 of the reliable plan): a job reads CLAUDE.md, its job file and ONLY its own method
// rows (scripts/job-reading.mjs: the rows of its phases); the limit holds for each job type. Before, all of
// CURRENT-METHODS.md counted (97,741 of 97,773) and every new rule needed something moved out.
test('the start reading of every job type is at most a third of its old size', async () => {
  const { JOB_PHASES, readingNow } = await import('../scripts/job-reading.mjs');
  const file = { design: 'design', build: 'build', review: 'build', revision: 'revision', delivery: 'delivery' };
  for (const type of Object.keys(JOB_PHASES)) {
    const after = chars('CLAUDE.md') + chars(`knowledge/jobs/${file[type]}.md`) + [...readingNow(type, ROOT)].length;
    assert.ok(after <= BEFORE / 3, `start reading of a ${type} job ${after} chars, limit ${Math.floor(BEFORE / 3)}`);
  }
});

test('no instruction file tells a builder to use inline text styles or an archived recipe', () => {
  const archived = /text-style\.mjs|text-gaps\.mjs|native-offset\.mjs|code-blocks\.mjs|component-code\.mjs|OLD_INLINE_TEXT/;
  for (const f of ['CLAUDE.md', 'knowledge/WORKFLOW.md', 'knowledge/jobs/build.md', 'knowledge/DESIGN-GUIDE.md', 'knowledge/TOOLS.md']) assert.doesNotMatch(read(f), archived, f);
  const methods = read('knowledge/CURRENT-METHODS.md');
  const defaults = methods.split('## Switched off')[0];
  assert.doesNotMatch(defaults, archived, 'CURRENT-METHODS names an archived recipe outside "Switched off"');
  assert.doesNotMatch(defaults, /\bOLD, REPLACED\b/, 'replaced rows go to archive/current-methods-old-rows-2026-12-03.md');
  assert.match(methods.split('## Switched off')[1] ?? '', /ARCHIVED/);
  assert.doesNotMatch(read('knowledge/WORKFLOW.md'), /inline (sizes|margins)|exact size\s+inline/i);
});

test('sessions, pages at once, publish and looked say the same in every instruction file', () => {
  const wf = read('knowledge/WORKFLOW.md');
  const cm = read('knowledge/CURRENT-METHODS.md');
  const tools = read('knowledge/TOOLS.md');
  assert.match(wf, /DEFAULT 3/); assert.match(cm, /DEFAULT 3/);
  assert.match(cm, /autoWork\.parallel 6 \(owner 20 Dec 2026/, "owner 20 Dec 2026: 6 at once (too much AI; 3 is too slow); was 0 = no fixed number");
  assert.doesNotMatch(cm, /pageBatch 3|parallel = 6|up to 6/);
  assert.match(cm, /pageBatch 0/);
  assert.match(wf, /SWITCH and PUBLISH only with the owner's OK/);
  assert.doesNotMatch(wf, /Publishing itself, he says, needs no OK/);
  assert.match(tools, /ONLY the reviewer runs `finish-page\.mjs looked/);
  assert.match(wf, /Only the reviewer runs `finish-page\.mjs looked`/);
  // CHANGED 6 Dec 2026 (old rule files deleted, owner's yes): the rule is a CLAUDE.md hard rule
  assert.match(read('CLAUDE.md'), /Switch \/ publish pages only with his OK/);
});

test('MOVING.md names the two Windows tasks and Python', () => {
  const m = read('knowledge/MOVING.md');
  for (const must of [/"Trello sync"/, /"SqspBuilderResume"/, /Python 3/, /SQSP_PYTHON/, /trello-sync\.vbs/]) assert.match(m, must);
});

test('the old out-of-date instruction files are archived', () => {
  for (const f of ['PERFECT-LOOP.md', 'PAGE-DATA-ROADMAP.md']) {
    assert.equal(fs.existsSync(path.join(ROOT, 'knowledge', f)), false, `knowledge/${f} belongs in archive/`);
  }
});
