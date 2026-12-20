// TOO MUCH AI (owner 20 Dec 2026: "too much ai is getting consumed dont know why?" -> "Stop everything and find why").
// Measured 19 Dec: 136 worker sessions in one day; 25 sessions cut off by the 5-hour limit all started again together
// after the reset; every page took 7-9 sessions. Two worker rules, both FAIL on the old code:
//  1. restarts after the limit go one by one (one every OUTAGE_GAP_MIN minutes, never two in one batch);
//  2. the AI GUARD: a page that already had AI_GUARD_SESSIONS sessions (24 h, or since his "OK LIMIT <page>") waits,
//     and the owner is told once a day on the card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInbox, blockReason, planBatch, outageGapWhy, sessionsOf, aiGuardWhy, guardOkAt, aiGuardNews, AI_GUARD_SESSIONS } from '../scripts/auto-work.mjs';
import fs from 'node:fs';

test('the AI guard is OFF by default (owner 20 Dec 2026: it only delays the work; finish the site, fix the cause instead)', () => {
  assert.equal(AI_GUARD_SESSIONS, 0);
  const cfg = JSON.parse(fs.readFileSync(new URL('../data/trello-sync/config.json', import.meta.url), 'utf8')).autoWork;
  assert.ok(!cfg.aiGuardSessions, 'config autoWork.aiGuardSessions must be 0 / absent');
  const [page] = parseInbox('# inbox\n- [ ] 2026-12-20T05:00 PAGE BUILD: "N" (card mzafcb0430ab) page about -> fix (times UTC)');
  assert.equal(aiGuardWhy(page, { sessions: 99 }), null, 'default: never held, however many rounds');
});

const lines = (...rows) => parseInbox(['# inbox', ...rows].join('\n'));
const NOW = Date.parse('2026-12-20T06:00:00Z');
const restart = (card, page, extra = '') => `- [ ] 2026-12-20T05:00 CONTINUE: (card ${card}) (outage restart 1 of 8) (not before 2026-12-20T05:30Z) -> the last session was stopped by the Claude account limit (log x.log). THE JOB: PAGE BUILD: "S" (card ${card}) page ${page} -> build it (times UTC)${extra}`;

test('after the limit, 4 restarts of 4 sites do not all start in one batch: one, then the next after the gap', () => {
  const ls = lines(restart('mz641d47d9ae', 'home'), restart('mzdf9712ab29', 'home'), restart('mz18e3efa23b', 'about'), restart('mz68d6ede3b5', 'contact'));
  const plan = planBatch(ls, { claims: { now: NOW }, max: 6 });
  assert.equal(plan.start.length, 1, 'only one restart starts now');
  assert.ok(plan.waiting.some((w) => /one by one/.test(w.why)));
});

test('a restart claimed 2 minutes ago holds the next one; after 5 minutes the next starts', () => {
  const claimed = restart('mz641d47d9ae', 'home', ' -- claimed by auto-work 2026-12-20T05:58 (log y.log)');
  const ls = lines(claimed, restart('mzdf9712ab29', 'home'));
  const next = ls[1];
  assert.match(outageGapWhy(next, ls, { now: NOW }) ?? '', /one by one/);
  assert.equal(outageGapWhy(next, ls, { now: NOW + 5 * 60e3 }), null);
  assert.equal(outageGapWhy(next, ls, { now: NOW, gapMin: 0 }), null, 'config outageGapMin 0 = off');
});

test('a normal line (no outage restart) is never held by the restart gap', () => {
  const ls = lines(restart('mz641d47d9ae', 'home', ' -- claimed by auto-work 2026-12-20T05:58 (log y.log)'), '- [ ] 2026-12-20T05:59 PAGE BUILD: "S" (card mzdf9712ab29) page home -> build it (times UTC)');
  assert.equal(outageGapWhy(ls[1], ls, { now: NOW }), null);
});

test('sessionsOf counts a page\'s worker logs since a time, apart from a page whose name starts the same', () => {
  const names = ['2026-12-19-07-29-mzafcb0430ab-research-library.log', '2026-12-19-12-47-mzafcb0430ab-research-library.log', '2026-12-19-12-50-mzafcb0430ab-research.log', '2026-12-19-02-02-mzafcb0430ab.log', '2026-12-18-01-00-mzafcb0430ab-research-library.log'];
  const since = Date.parse('2026-12-19T00:00Z');
  assert.equal(sessionsOf(names, 'mzafcb0430ab', 'research-library', since), 2);
  assert.equal(sessionsOf(names, 'mzafcb0430ab', 'research', since), 1);
  assert.equal(sessionsOf(names, 'mzafcb0430ab', null, since), 1, 'whole-site work = the card log without a page');
});

test('switched on by an explicit number, the AI guard holds a page past its sessions, but never his own request, a revision or a tool fix', () => {
  const [page] = lines('- [ ] 2026-12-20T05:00 CONTINUE: (card mzafcb0430ab) (fresh start 3 of 8) -> go on. THE JOB: PAGE BUILD: "N" (card mzafcb0430ab) page about -> fix (times UTC)');
  assert.match(aiGuardWhy(page, { sessions: 5, max: 5 }) ?? '', /^AI GUARD: page about .*OK LIMIT about/);
  assert.equal(aiGuardWhy(page, { sessions: 4, max: 5 }), null);
  assert.equal(aiGuardWhy(page, { sessions: 50, max: 0 }), null, 'config aiGuardSessions 0 = off');
  const [own] = lines('- [ ] 2026-12-20T05:00 OWNER REQUEST: (card mzafcb0430ab) fix the hero -> do it (times UTC)');
  const [tool] = lines('- [ ] 2026-12-20T05:00 TOOL FIX: "plan" (card mzafcb0430ab) -> build it (times UTC)');
  assert.equal(aiGuardWhy(own, { sessions: 50, max: 5 }), null);
  assert.equal(aiGuardWhy(tool, { sessions: 50, max: 5 }), null);
  // in blockReason (the live facts give the count)
  assert.match(blockReason(page, [page], { aiGuard: (l) => aiGuardWhy(l, { sessions: 9, max: 5 }) }) ?? '', /^AI GUARD/);
});

test('his "OK LIMIT <page>" (or all) restarts the count from its time', () => {
  const c = (text, at) => ({ text, at, from: 'board' });
  assert.equal(guardOkAt([c('OK LIMIT about', '2026-12-20T04:00:00Z')], 'about'), Date.parse('2026-12-20T04:00:00Z'));
  assert.equal(guardOkAt([c('OK LIMIT all', '2026-12-20T03:00:00Z')], 'contact'), Date.parse('2026-12-20T03:00:00Z'));
  assert.equal(guardOkAt([c('OK LIMIT home', '2026-12-20T03:00:00Z')], 'about'), 0);
  assert.equal(guardOkAt([{ text: 'OK LIMIT about', at: '2026-12-20T04:00:00Z' }], 'about'), 0, 'not his board comment');
});

test('the owner is told once a day per page', () => {
  const plan = { waiting: [{ line: { card: 'mzafcb0430ab', page: 'about' }, why: 'AI GUARD: page about ...' }, { line: { card: 'mzafcb0430ab', page: 'about' }, why: 'AI GUARD: page about ...' }, { line: { card: 'mzafcb0430ab', page: 'home' }, why: 'no free slot' }] };
  const news = aiGuardNews(plan, {}, NOW);
  assert.equal(news.length, 1);
  assert.deepEqual(aiGuardNews(plan, { [news[0].key]: 'x' }, NOW), []);
  assert.equal(aiGuardNews(plan, { [news[0].key]: 'x' }, NOW + 86400e3).length, 1, 'next day again');
});

test('a restarted page job is told to read its short page card first (AI-saving plan step 4)', async () => {
  const { freshLine, outageLine } = await import('../scripts/auto-work.mjs');
  const job = '- [ ] 2026-12-20T05:00 PAGE BUILD: "N" (card mzafcb0430ab) page about -> fix (times UTC)';
  const f = freshLine(job, { rel: 'x.log', now: new Date(NOW) });
  assert.match(f, /FIRST read the short page card data\/clients\/mzafcb0430ab\/pages\/finish\/about-card\.md/);
  const o = outageLine(job, { kind: 'the Claude account limit', until: new Date(NOW), rel: 'x.log', now: new Date(NOW) });
  assert.match(o, /about-card\.md/);
  const site = freshLine('- [ ] 2026-12-20T05:00 SITE END: "N" (card mzafcb0430ab) -> finish (times UTC)', { rel: 'x.log', now: new Date(NOW) });
  assert.doesNotMatch(site, /page card/, 'whole-site work has no page card');
});
