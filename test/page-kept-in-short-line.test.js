// NOTHING STANDS STILL ON A CUT OR HANDED-OVER PAGE LINE (19 Dec 2026, owner "is anything stuck"):
// 1) Northwind 2 CONTINUE lines of the pages research and psychedelic-afterglow-project were cut at 700 characters before
//    their "THE JOB: PAGE BUILD ... page <slug>" part; the worker read them as whole-site lines, which wait while any
//    page of the card runs, and the 2 pages stood still for 7 hours. The cut line keeps its page mark now.
// 2) The research-library build ended "-- LEFT FOR next session: ... (session time up)"; the worker read it as "needs a
//    look" and never started it again. The sync's dead-line sweep now writes its CONTINUE line.
// Fails on the old code (no page mark: parseInbox gives page null; reviveDeadLines returns null).
import test from 'node:test';
import assert from 'node:assert/strict';
import { shortTask, pageMarkOf } from '../scripts/line-notes.mjs';
import { parseInbox, reviveDeadLines, leftForNextSession, pageJobOf } from '../scripts/auto-work.mjs';

const LONG = `2026-12-19T04:52 CONTINUE: (card mzafcb0430ab) (fresh start 3 of 8) -> the last session handed over because its context got long (log x.log). Read PROGRESS.md ${'and the last words of the session '.repeat(40)} THE JOB: 2026-12-19T03:58 PAGE BUILD: "Northwind 2" (card mzafcb0430ab) page research -> build ONLY this page (times UTC)`;

test('a cut long page line keeps its page (worker reads it as a page line, not the whole site)', () => {
  const s = shortTask(LONG, { file: 'data/trello-sync/line-notes/x.md' });
  assert.ok(s.text.length < LONG.length);
  assert.deepEqual(pageJobOf(s.text), { job: 'build', page: 'research' });
  const [l] = parseInbox(`- [ ] ${s.text}`);
  assert.equal(l.page, 'research'); assert.equal(l.card, 'mzafcb0430ab'); assert.equal(l.job, 'build');
  assert.match(s.text, /THE JOB: PAGE BUILD: \(card mzafcb0430ab\) page research \.\.\. THE FULL TASK: data\/trello-sync\/line-notes\/x\.md \(read it first\) \(times UTC\)$/);
  assert.equal(pageMarkOf('2026-12-19T03:58 SITE END: "Northwind 2" (card mzafcb0430ab) -> header'), '');
  const site = shortTask(`2026-12-19T03:58 SITE END: (card mzafcb0430ab) ${'x '.repeat(900)}`, { file: 'f.md' });
  assert.doesNotMatch(site.text, /THE JOB: PAGE/);
});

const NEXT = '- [ ] 2026-12-19T05:13 CONTINUE: (card mzafcb0430ab) (outage restart 1 of 8) -> stopped. THE JOB: 2026-12-19T03:58 PAGE BUILD: "Northwind 2" (card mzafcb0430ab) page research-library -> build ONLY this page (times UTC) -- claimed by auto-work 2026-12-19T07:29 (log data/trello-sync/auto-work/r.log) -- LEFT FOR next session: page built + saved (build 4), gate 1 = 93 items (session time up)';
const NOW = new Date('2026-12-19T12:45:00Z');

test('LEFT FOR next session goes on by itself in a CONTINUE line; a hand-over to a chat or the owner stays', () => {
  assert.ok(leftForNextSession(NEXT.slice(6)));
  const out = reviveDeadLines(NEXT, { now: NOW });
  assert.match(out, /^- \[x\] .*restarted by itself in a CONTINUE line/);
  const added = out.split('\n').find((r) => r.startsWith('- [ ] 2026-12-19T12:45 CONTINUE'));
  assert.ok(added, 'a CONTINUE line is written');
  assert.match(added, /handed the rest to the next session/);
  assert.equal(parseInbox(added)[0].page, 'research-library');
  for (const who of ['research-library builder: gate 1 had 93 open items', 'owner: PAUSED 12:00', 'cf-login session: npm test fails']) {
    const t = NEXT.replace(/LEFT FOR next session: .*$/, `LEFT FOR ${who}`);
    assert.equal(leftForNextSession(t.slice(6)), false, who);
    assert.equal(reviveDeadLines(t, { now: NOW }), null, who);
  }
});
