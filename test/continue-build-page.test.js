// 15 Dec 2026 (Northwind research-profile): the owner wrote his OK ACCEPT at 04:53 UTC, but for 3 hours nothing ran.
// 'CONTINUE BUILD: "Site" (card x) page y' was read as a whole-site line: it waited for the page's own PAGE REVIEW,
// which waited for the build (a deadlock). And "asked on our card 05:02 UTC" was read as card "05".
// Every test here fails on the old code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInbox, planBatch, pageJobOf } from '../scripts/auto-work.mjs';

const LEFT = ' -- claimed by auto-work 2026-12-15T04:59 (log data/x.log) -- LEFT FOR the research-profile build chain: the page is NOT built yet';
const REVIEW = `2026-12-15T03:31 PAGE REVIEW: "Northwind Delta" (card mz9f2b3d909e) page research-profile -> SEPARATE REVIEW (times UTC)${LEFT}`;
const CB = '2026-12-15T04:45 CONTINUE BUILD: "Northwind Delta" (card mz9f2b3d909e) page research-profile -> after the owner\'s OK ACCEPT: build it (times UTC)';

test('a CONTINUE BUILD line of one page is a page build of that page', () => {
  assert.deepEqual(pageJobOf(CB), { job: 'build', page: 'research-profile' });
  assert.deepEqual(pageJobOf('2026-12-15T05:12 CONTINUE BUILD: "orla" (card mz3b4958f15b) page new-contact -> go'), { job: 'build', page: 'contact' });
});

test('a whole-site CONTINUE BUILD line (no page right after the card) stays whole-site', () => {
  assert.equal(pageJobOf('2026-12-15T03:31 CONTINUE BUILD: "Northwind Delta" (card mz9f2b3d909e) Home (page new-home) -> go'), null);
});

test('the page build starts although the page review waits for it (old: deadlock, nothing started)', () => {
  const lines = parseInbox(['# inbox', `- [ ] ${REVIEW}`, `- [ ] ${CB}`].join('\n'));
  const { start } = planBatch(lines, { max: 3, claims: { bootMs: 0 } });
  assert.deepEqual(start.map((l) => l.index), [2]);
});

test('"asked on our card 05:02 UTC" is not a card: the line keeps its own (card <id>)', () => {
  const [l] = parseInbox('- [ ] 2026-12-15T05:12 CONTINUE BUILD: "orla" (card mz3b4958f15b) page contact -> go -- LEFT FOR owner: (asked on our card 05:02 UTC, comment mzbef38ecdd4)');
  assert.equal(l.card, 'mz3b4958f15b');
  const [d] = parseInbox('- [ ] 2026-12-15T04:02 CONTINUE BUILD: "Northwind" (card mz9f2b3d909e) page x -- LEFT FOR owner: (asked on our card 15 Dec ~04:00 UTC)');
  assert.equal(d.card, 'mz9f2b3d909e');
  const [o] = parseInbox('- [ ] 2026-12-15T04:02 OWNER REQUEST: "do it" -> our card mz5fe6cccf76');
  assert.equal(o.card, 'mz5fe6cccf76');
});
