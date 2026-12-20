import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Owner, 1 Dec 2026: the Wellness Home process is THE default workflow for every future site, from any start.
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
test('every place a website can start names knowledge/WORKFLOW.md', async () => {
  const wf = read('../knowledge/WORKFLOW.md');
  for (const must of [/ONLY review/, /NATIVE text blocks/, /at most 25%/, /finish-page\.mjs check/, /SEPARATE review/, /no\s+page limit/, /DEFAULT 3/, /deliver-site\.mjs/]) assert.match(wf, must);
  // 3 Dec 2026 (tool fix phase 4): the phrase "groups of 3 to 4" was replaced. The owner said "run maximum pages at a
  // time" (3 Dec, autoWork.pageBatch 0) and the plan sets sessions at once to default 3 (phase 7); the old phrase and
  // "up to 6 sessions" contradicted both. Nothing weakened: the other required phrases are unchanged.
  assert.doesNotMatch(wf, /groups of 3 to 4|up to 6 sessions/);
  const claude = read('../CLAUDE.md');
  assert.match(claude, /knowledge\/WORKFLOW\.md/);
  const { BUILD_CHAIN } = await import('../server/latest-method.js');
  assert.match(BUILD_CHAIN, /knowledge\/WORKFLOW\.md/);
  assert.match(read('../scripts/auto-work.mjs'), /THE WORKFLOW OF EVERY SITE, START TO END: knowledge\/WORKFLOW\.md/);
});
