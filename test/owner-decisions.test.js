// OWNER DECISIONS (owner, 8 Dec 2026, order f): "every job reads the client's OWNER-DECISIONS.md and
// OWNER-PERMISSIONS.md and never asks again about a decided point." Pure tests on a temp client folder (no client data).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDecisions, decisionFiles, readDecisions, keyWords, decidedFor, permittedCssFor, checkQuestion, decidedText, addDecision, DECISIONS_NAME } from '../squarespace/owner-decisions.mjs';
import { parsePermissions } from '../squarespace/owner-permissions.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmpClient = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'od-')); fs.mkdirSync(path.join(d, 'design')); return d; };

const NUMBERED = `# Rosa: the owner's decisions (8 Dec 2026)

1. Reference = the APPROVED design, never the drawings. Tolerance:
   text 2px, gaps 8px.
2. Script sizes: wait for "Scale text" (tool item 16).
3. Card shadows: as approved (not the kit's soft level).
`;
const TABLE = `# Rosa: decisions per section

| Page | Section | Decision (owner's words) |
|---|---|---|
| home | hero trust row | one code block (info strips may be code blocks) |
| about | lotus symbol | "use a code block for the lotus icon" |
`;

test('decisions are read from numbered points (with their next lines), bullets and table rows; headers are not decisions', () => {
  assert.deepEqual(parseDecisions(NUMBERED), [
    'Reference = the APPROVED design, never the drawings. Tolerance: text 2px, gaps 8px.',
    'Script sizes: wait for "Scale text" (tool item 16).',
    'Card shadows: as approved (not the kit\'s soft level).',
  ]);
  assert.deepEqual(parseDecisions(TABLE), ['home | hero trust row | one code block (info strips may be code blocks)', 'about | lotus symbol | "use a code block for the lotus icon"']);
  assert.deepEqual(parseDecisions('- a: "yes" (recorded 2026-12-08)\n\nplain text is not a decision\n'), ['a: "yes" (recorded 2026-12-08)']);
});

test('the client files: OWNER-DECISIONS.md first, then the older decision files; other files are not read', () => {
  const c = tmpClient();
  fs.writeFileSync(path.join(c, 'design', 'owner-decisions-2026-12-08.md'), NUMBERED);
  fs.writeFileSync(path.join(c, 'design', 'owner-section-decisions.md'), TABLE);
  fs.writeFileSync(path.join(c, 'design', 'build-plan-home.md'), '1. not a decision file\n');
  assert.deepEqual(decisionFiles(c).map((f) => path.basename(f)), ['owner-decisions-2026-12-08.md', 'owner-section-decisions.md']);
  addDecision(c, 'Buttons', 'Primary berry fill, Secondary outline, Tertiary green fill; light pink by section CSS', '2026-12-08T13:00:00.000Z');
  assert.deepEqual(decisionFiles(c).map((f) => path.basename(f)), [DECISIONS_NAME, 'owner-decisions-2026-12-08.md', 'owner-section-decisions.md']);
  const md = fs.readFileSync(path.join(c, 'design', DECISIONS_NAME), 'utf8');
  assert.match(md, /Older decisions stay in owner-decisions-2026-12-08\.md, owner-section-decisions\.md/);
  assert.match(md, /- Buttons: "Primary berry fill, Secondary outline, Tertiary green fill; light pink by section CSS" \(recorded 2026-12-08\)/);
  assert.equal(readDecisions(c).length, 6);
  assert.throws(() => addDecision(c, 'Buttons', ''), /his words|owner's words/);
  assert.deepEqual(decisionFiles(path.join(c, 'nothing')), []);
});

test('a question on a decided point is found (never asked again); a new point is not', () => {
  const c = tmpClient();
  fs.writeFileSync(path.join(c, 'design', 'owner-decisions-2026-12-08.md'), NUMBERED);
  fs.writeFileSync(path.join(c, 'design', 'owner-section-decisions.md'), TABLE);
  const ds = readDecisions(c);
  assert.ok(keyWords('QUESTION: should the script sizes use Scale text?').has('script'));
  assert.ok(!keyWords('QUESTION: should the page use it?').size, 'stop words only: no key word');
  const hit = decidedFor(ds, 'QUESTION: the script sizes on Services: Scale text or a style size?');
  assert.equal(hit.length, 1); assert.match(hit[0].text, /^Script sizes/);
  assert.equal(decidedFor(ds, 'QUESTION: the lotus icon on About: a code block?')[0]?.n, 2, 'the table row');
  assert.deepEqual(decidedFor(ds, 'QUESTION: the footer newsletter form: which fields?'), []);
  assert.deepEqual(decidedFor(ds, ''), []);
  // the owner's permissions: an "OK CSS" question about an allowed kind is decided too
  const perms = parsePermissions('```permissions\ncss | accordion | accordion, faq | .sqs-block-accordion\n```');
  assert.equal(permittedCssFor('QUESTION: OK CSS for the FAQ accordion?', perms)[0].kind, 'accordion');
  assert.deepEqual(permittedCssFor('QUESTION: the FAQ order?', perms), [], 'no CSS asked');
  const r = checkQuestion(c, 'QUESTION: OK CSS faq?', perms);
  assert.ok(r.decided); assert.match(decidedText(r, c), /OWNER-PERMISSIONS\.md: CSS kind "accordion" is allowed without an OK/);
  const r2 = checkQuestion(c, 'QUESTION: the card shadows on Home: the kit soft level?', perms);
  assert.ok(r2.decided); assert.match(decidedText(r2, c), /ALREADY DECIDED[\s\S]*owner-decisions-2026-12-08\.md #3: Card shadows/);
  assert.ok(!checkQuestion(c, 'QUESTION: the gallery page order?', perms).decided);
});

test('the card refuses a QUESTION on a decided point (--new: the chat says it is new); every job file names the step', () => {
  const card = fs.readFileSync(path.join(ROOT, 'scripts', 'card-comment.mjs'), 'utf8');
  assert.match(card, /checkQuestion\(/); assert.match(card, /--new/);
  for (const job of ['design', 'build', 'revision', 'delivery']) {
    const md = fs.readFileSync(path.join(ROOT, 'knowledge', 'jobs', `${job}.md`), 'utf8');
    assert.match(md, /owner-decisions\.mjs show/, `jobs/${job}.md reads the decisions`);
    assert.match(md, /OWNER-PERMISSIONS\.md/, `jobs/${job}.md reads the permissions`);
  }
});
