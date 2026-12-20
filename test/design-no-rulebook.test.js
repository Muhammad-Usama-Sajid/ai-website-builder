// NO GRID RULEBOOK IN A DESIGN REQUEST (owner, 6 Dec 2026, work order 5 CHANGE: "free design comes back"; next steps
// step 2: "server/design/compose.js must NOT send gold-rules.md or the counted gold layouts into any design request. Add a
// test that fails if a design request contains grid rules or counted layouts"). Before: compose.js added "THE GRID
// RULEBOOK" (data/study/gold-rules.md), the study's "common section layouts" with their counts and "REAL SECTIONS FROM
// THE OWNER'S BEST HOME PAGES" (c<col> r<row> lists) to every design request.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { designPrompt } from '../server/design/compose.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RULES = /GRID RULEBOOK|HOUSE STYLE|REAL SECTIONS FROM|common section layouts|\b(text|image|shape|button) c\d+ r\d+/i;

test('a design request carries no grid rulebook and no counted gold layouts', () => {
  const brief = { businessName: 'Test Co', services: 'joinery', phone: '1' };
  const final = { pages: { home: { hero: { heading: 'Fitted joinery' } } } };
  // the old third argument (the study text) and the old client.gold are ignored now
  const req = designPrompt({ brief, pages: [{ id: 'home', title: 'Home', path: '/' }], gold: 'GRID RULEBOOK cards edge to edge' }, final,
    '## Common section layouts\n- fluid:html@C8 (24)\nREAL SECTIONS FROM THE OWNER\'S BEST HOME PAGES\n  [white] text c2 r4 "Hi"');
  assert.match(req.prompt, /Fitted joinery/);
  assert.doesNotMatch(req.prompt, RULES);
});

test('no design code reads the old study rules (gold-rules, gold-patterns, the study knowledge, counted layouts)', () => {
  const files = ['server', 'server/design'].flatMap((d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => /\.m?js$/.test(f)).map((f) => `${d}/${f}`));
  const reads = /gold-rules|gold-patterns|['"]knowledge\.md['"]|goldExamples|goldRulebook|trimKnowledge/;
  const bad = files.filter((f) => reads.test(fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\s*\/\/.*$/gm, '')));
  assert.deepEqual(bad, []);
});

// THE DESIGN JOB READS NO STUDY (owner, 6 Dec 2026: "The design job must NOT read the study. Only the BUILD PLAN step
// and the BUILD job use it.")
test('the design job reads no study: only its build plan step and the build job name the build study', async () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  for (const f of ['knowledge/DESIGN-GUIDE.md', 'knowledge/DESIGN-THINKING.md', 'server/design/compose.js', 'scripts/free-design-build.mjs']) {
    assert.doesNotMatch(read(f), /design-study|data\/study/, `${f} names a study`);
  }
  const design = read('knowledge/jobs/design.md').split(/\r?\n(?=\d\. \*\*)/);
  assert.deepEqual(design.filter((s) => /design-study/.test(s)).map((s) => s.slice(0, 16)), ['5. **Build plan*'], 'only the build plan step');
  assert.match(read('knowledge/jobs/build.md'), /knowledge\/design-study\//);
  const { JOB } = await import('../server/latest-method.js');
  assert.doesNotMatch(JOB.design, /study/);
});
