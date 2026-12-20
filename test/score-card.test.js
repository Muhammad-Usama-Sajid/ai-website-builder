// PLAN STEP 9 (15 Dec 2026): a score card per site (sessions, stops, questions, owner comments, owner-found faults).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endsOf, linesOf, questionsOf, sessionsOf, faultsOf, scoreOf, table, MARK } from '../scripts/score-card.mjs';
import { promptFor } from '../scripts/auto-work.mjs';

const C = 'mz489306c447';
const INBOX = [
  `- [x] 2026-12-13T01:00 PAGE BUILD: "alexmorgan" (card ${C}) page home -> build (times UTC) -- REFUSED: the gate said no`,
  `- [x] 2026-12-13T02:00 OWNER COMMENT on "alexmorgan": "fix the gap" -> our card ${C} (comment abc) (times UTC) -- DONE: answered`,
  `- [x] 2026-12-13T03:00 CONTINUE BUILD: "alexmorgan" (card ${C}) page home (times UTC) -- stopped at the page limit (AI limit)`,
  `- [ ] 2026-12-13T04:00 PAGE REVIEW: "alexmorgan" (card ${C}) page home (times UTC)`,
  '- [x] 2026-12-13T05:00 PAGE BUILD: "other" (card mz5cd62965a8) page home -> build (times UTC) -- BLOCKED',
].join('\n');

test('how a line ended: stopped / question / limit, from its result only', () => {
  assert.deepEqual(endsOf('X -- REFUSED: no'), { stopped: true, question: false, limit: false });
  assert.deepEqual(endsOf('X -- answered; asked the owner'), { stopped: false, question: true, limit: false });
  assert.equal(endsOf('X -- over the page limit').limit, true);
  assert.equal(endsOf('PAGE BUILD refused words before the result').stopped, false, 'only the result after " -- " counts');
});

test("a card's lines: both card forms, open lines, owner comments, stops, limits", () => {
  const l = linesOf(INBOX, C);
  assert.equal(l.lines, 4); assert.equal(l.open, 1); assert.equal(l.ownerComments, 1);
  assert.equal(l.stopped, 1); assert.equal(l.limit, 1); assert.equal(l.name, 'alexmorgan');
});

test('questions = "## " headings of the question files naming the card or the site', () => {
  const q = `## Q-1 (alexmorgan card ${C})\ntext alexmorgan\n## Q-2 (other site)\n## Q-3 (${C})\n`;
  assert.equal(questionsOf([q, ''], C, 'alexmorgan'), 2);
});

test('sessions: count, cost, hours, failed exits and watchdog stops from usage.csv', () => {
  const csv = `finished,card,model,exit,cost_usd,turns,minutes,error,log\nt,${C},opus,0,1.5,10,30,no,a.log\nt,${C},opus,1,2.25,5,30,no,b.log\nt,mz5cd62965a8,opus,0,9,1,1,no,c.log\n`;
  const s = sessionsOf(csv, C, { logText: (f) => (f === 'b.log' ? 'x\nSTOPPED BY THE WATCHDOG: stuck\n' : '') });
  assert.deepEqual(s, { sessions: 2, cost: 3.75, hours: 1, failed: 1, watchdog: 1 });
});

test('owner-found faults are sorted; a site without the file says "not recorded"', () => {
  assert.deepEqual(faultsOf([{ sort: 'not-found' }, { sort: 'buried' }, { sort: 'buried' }]), { recorded: true, total: 3, 'not-found': 1, buried: 2, 'fix-failed': 0 });
  const t = table([scoreOf(C, { csv: 'h\n', inbox: INBOX, faults: null })]);
  assert.match(t, /\| alexmorgan \(mz489306c447\) \| 0 \|.*\| not recorded \|/);
  assert.match(t, new RegExp(`${MARK.sessions} sessions`));
});

test('the worker records a fault the owner found (the old prompt did not)', () => {
  const p = promptFor({ card: C, text: `2026-12-15T01:00 OWNER COMMENT on "alexmorgan": "gap" -> our card ${C} (comment x) (times UTC)` });
  assert.match(p, /node scripts\/score-card\.mjs fault/);
  assert.match(p, /not-found\|buried\|fix-failed/);
});
