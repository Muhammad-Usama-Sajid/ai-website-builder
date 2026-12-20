// THE DESIGN-THINKING NOTEBOOK (owner, 6 Dec 2026, work order 5 W5-0: "THESE ARE NOT RULES ... It is never turned into
// a check"; "the owner's comments: by default each one is a design-thinking example; a hard rule only when he says
// always or never"). Live since next steps step 5.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('the notebook starts with the owner\'s line, CLAUDE.md and the design job point to it', () => {
  assert.equal(read('knowledge/DESIGN-THINKING.md').split(/\r?\n/)[0], 'THESE ARE NOT RULES. THEY ARE EXAMPLES OF HOW TO THINK. DECIDE BY EYE FOR EACH PAGE.');
  assert.match(read('CLAUDE.md'), /EXAMPLES in `knowledge\/DESIGN-THINKING\.md`; one becomes a hard\s+rule only when he says "always" or "never"/);
  assert.match(read('CLAUDE.md'), /At most 2 code sections per page/);
  assert.match(read('knowledge/jobs/design.md'), /knowledge\/DESIGN-THINKING\.md \(ideas:\s+examples, NOT rules/);
});

test('no check or tool code reads the notebook (it is never turned into a check)', () => {
  const code = [];
  const walk = (d) => { for (const e of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const p = `${d}/${e.name}`; if (e.isDirectory()) walk(p); else if (/\.m?js$/.test(e.name)) code.push(p); } };
  for (const d of ['squarespace', 'server', 'scripts']) walk(d);
  // a real read = a file call or a path naming it (hint texts that tell a person to look there are fine)
  const readers = code.filter((f) => /(readFileSync|readFile|join|new URL)\([^)]*DESIGN-THINKING/.test(read(f)));
  assert.deepEqual(readers, []);
});
