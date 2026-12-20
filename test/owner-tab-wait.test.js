// 14 Dec 2026 (owner, alexmorgan Home: "why it stuck again" ... "ok"): a job that only waited for the site open at
// /config in the owner's browser was stopped as stuck after 25 silent minutes and NEVER started again. Now that stop
// becomes a CONTINUE line marked "(waits for the owner's /config tab)" (at most 3 per job) that waits while the tab is
// open and starts by itself once it is closed. Every test here fails on the old code (none of this existed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInbox, planBatch, pageJobOf, waitedForOwnerTab, ownerTabLine, OWNER_TAB_MARK, refreshOwnerEditorHosts } from '../scripts/auto-work.mjs';

const LINE = '2026-12-13T23:42 PAGE BUILD: "alexmorgan" (card mz489306c447) page home -> make the videos real players (times UTC) -- claimed by auto-work 2026-12-13T23:55 (log data/x.log)';

test('the log of a session that waited for the owner\'s /config tab is known; another stuck log is not', () => {
  assert.ok(waitedForOwnerTab('Error: SIGN-IN PRE-FLIGHT: the editor of alder-prism-z3k5.squarespace.com is open in the tool browser (1 tab(s) ...)'));
  assert.ok(waitedForOwnerTab('FOR YOU: the work on alder-prism-z3k5.squarespace.com is WAITING: the site is open at alder-prism-z3k5.squarespace.com/config'));
  assert.equal(waitedForOwnerTab('waiting for the save queue ... no answer'), false);
});

test('the stop becomes ONE marked CONTINUE line of the same page, at most 3 times', () => {
  const next = ownerTabLine(LINE, { rel: 'data/x.log', now: new Date('2026-12-14T00:30:00Z') });
  assert.match(next, /^2026-12-14T00:30 CONTINUE: \(card mz489306c447\) \(owner-tab restart 1 of 3\) \(waits for the owner's \/config tab\) /);
  assert.match(next, /THE JOB: 2026-12-13T23:42 PAGE BUILD: "alexmorgan" \(card mz489306c447\) page home -> make the videos real players \(times UTC\)$/);
  assert.deepEqual(pageJobOf(next), { job: 'build', page: 'home' }, 'it keeps its page');
  let t = next; for (let i = 0; i < 2; i += 1) t = ownerTabLine(t);
  assert.match(t, /owner-tab restart 3 of 3/);
  assert.equal(ownerTabLine(t), null, 'past 3: it stops for a look as before');
});

test('the marked line waits while the site is open at /config in the owner\'s browser and starts when the tab is closed', async () => {
  const lines = parseInbox(['# inbox', `- [ ] ${ownerTabLine(LINE)}`].join('\n'));
  const open = planBatch(lines, { max: 2, claims: { bootMs: 0, ownerTabOpen: () => true } });
  assert.equal(open.start.length, 0);
  assert.match(open.skipped?.[0]?.why ?? JSON.stringify(open), /open at \/config in the owner's browser/);
  assert.equal(planBatch(lines, { max: 2, claims: { bootMs: 0, ownerTabOpen: () => false } }).start.length, 1);
  // an unmarked line is never held by the owner's tab
  assert.equal(planBatch(parseInbox(`- [ ] ${LINE.replace(/ -- claimed.*$/, '')}`), { max: 2, claims: { bootMs: 0, ownerTabOpen: () => true } }).start.length, 1);
  assert.ok(OWNER_TAB_MARK.includes('/config'));
  // the owner's browser read: /config pages of each site; no browser = none
  const hosts = await refreshOwnerEditorHosts({ fetchFn: async () => ({ json: async () => [{ type: 'page', url: 'https://a.squarespace.com/config/' }, { type: 'page', url: 'https://b.squarespace.com/' }] }) });
  assert.deepEqual([...hosts], ['a.squarespace.com']);
  assert.equal((await refreshOwnerEditorHosts({ fetchFn: async () => { throw new Error('down'); } })).size, 0);
});
