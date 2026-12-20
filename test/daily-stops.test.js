// STOPS BY CAUSE in the daily summary (owner 16 Dec 2026, "how we can get rid of this mini stuck"): the day's job stops
// are counted by cause, with how many went on by themselves and which are dead ends. Fails on the old code (no stopsByCause).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stopsByCause, summaryText } from '../scripts/daily-summary.mjs';

const day = [Date.parse('2026-12-16T00:00:00Z'), Date.parse('2026-12-17T00:00:00Z')];
const L = (open, card, page, marks) => ({ open, card, page, text: `2026-12-16T00:42 PAGE REVIEW: "x" (card ${card}) page ${page} -> y -- claimed by auto-work 2026-12-16T01:50 (log a.log) -- ${marks}` });

test('stopsByCause counts causes, the ones that went on, and dead ends (not paused ones)', () => {
  const r = stopsByCause([
    L(false, 'c1', 'about', 'auto-work stopped at the AI limit (25M); restarted by itself in a CONTINUE line'),
    L(false, 'c1', 'home', '(no internet (API not reachable), not a fault) restarted by itself in a CONTINUE line'),
    L(true, 'c1', 'in-sync', 'auto-work STOPPED: no new step for 25 min (stuck); NOT started again by itself'),
    L(true, 'c2', 'home', 'auto-work ended without finishing (exit 1); NOT started again by itself -- LEFT FOR owner: PAUSED 2026-12-16T02:00 UTC'),
    { open: false, card: 'c1', page: 'x', text: '2026-12-15T10:00 PAGE REVIEW: (card c1) page x -- claimed by auto-work 2026-12-15T10:00 (log b.log) -- auto-work ended without finishing (exit 1); NOT started again by itself' },
    L(false, 'c1', 'contact', 'DONE 02:00: passed'),
  ], day);
  assert.equal(r.n, 4);
  assert.deepEqual(r.causes, { 'AI limit': 1, outage: 1, stuck: 1, 'error exit': 1 });
  assert.equal(r.wentOn, 2);
  assert.deepEqual(r.dead, ['c1 in-sync']);
});

test('the summary names them in one line', () => {
  const base = { day: '2026-12-16', sessions: [], tokensAll: 0, saves: {}, commits: [], fullTests: [], stops: [], hold: null, limits: [], questions: [] };
  const t = summaryText({ ...base, jobStops: { n: 3, causes: { stuck: 1, 'AI limit': 2 }, wentOn: 2, dead: ['c1 in-sync'] } });
  assert.match(t, /- Job stops: 3 \(AI limit 2, stuck 1\); 2 went on by themselves; DEAD END 1 \(c1 in-sync\): the tool chat fixes the cause\./);
  assert.doesNotMatch(summaryText({ ...base, jobStops: { n: 0, causes: {}, wentOn: 0, dead: [] } }), /Job stops/);
});
