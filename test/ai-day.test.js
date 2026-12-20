// WHERE THE AI WENT (owner 20 Dec 2026, "too much ai ... dont know why?": nobody saw where the AI went until it was too
// late). Plain code: a day's sessions, restarts and the biggest pages, one line in the daily summary. Fails on the old
// code (the module did not exist; the summary had only a raw token total).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unitsOf, logUnits, logWhat, restartOf, dayReport, windowEntries } from '../scripts/ai-day.mjs';
import { summaryText } from '../scripts/daily-summary.mjs';

const step = (id, u) => JSON.stringify({ type: 'assistant', message: { id, usage: u } });

test('a step written several times while it streams counts once; the token mix is weighted', () => {
  const u = { input_tokens: 10, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000, output_tokens: 2 };
  assert.equal(unitsOf(u), 10 + 125 + 100 + 10);
  assert.equal(logUnits([step('a', u), step('a', u), '{"type":"user"}', step('b', u)].join('\n')), 2 * 245);
});

test('log names and restart marks are read right', () => {
  assert.deepEqual(logWhat('2026-12-19-07-29-mzafcb0430ab-research-library.log'), { card: 'mzafcb0430ab', page: 'research-library' });
  assert.deepEqual(logWhat('2026-12-19-02-02-mzafcb0430ab.log'), { card: 'mzafcb0430ab', page: null });
  assert.deepEqual(logWhat('2026-12-19-18-32-line.log'), { card: null, page: null });
  const inbox = '- [x] 2026-12-19T07:29 CONTINUE: (card mzafcb0430ab) (outage restart 1 of 8) -> go on -- claimed by auto-work 2026-12-19T07:29 (log data/trello-sync/auto-work/2026-12-19-07-29-mzafcb0430ab-research-library.log)';
  assert.equal(restartOf(inbox, '2026-12-19-07-29-mzafcb0430ab-research-library.log'), 'outage restart');
  assert.equal(restartOf(inbox, '2026-12-19-08-00-mzafcb0430ab-about.log'), null);
});

test('the report says sessions, restarts, the change and the biggest pages, in plain words', () => {
  const e = [
    { name: '2026-12-19-07-29-mzafcb0430ab-research-library.log', units: 60, restart: 'outage restart' },
    { name: '2026-12-19-08-29-mzafcb0430ab-research-library.log', units: 20, restart: null },
    { name: '2026-12-19-09-00-mz8a2f58b69b-home.log', units: 20, restart: null },
  ];
  const t = dayReport('2026-12-19', e, { prev: 50, names: { mzafcb0430ab: 'Northwind 2' } });
  assert.match(t, /^AI USE 2026-12-19 \(automatic worker\): 3 sessions, 1 of them restarts \(60% of the AI\)\. That is 100% MORE than the day before\./);
  assert.match(t, /Most AI: Northwind 2 research-library 80% \(2 sessions\), mz8a2f58b69b home 20% \(1 sessions\)/);
  assert.equal(dayReport('2026-12-19', []), 'AI USE 2026-12-19 (automatic worker): no sessions.');
});

test('the sessions that started in a window are read from the disk, and the daily summary carries the line', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-day-'));
  fs.writeFileSync(path.join(dir, '2026-12-19-10-00-mz1757401101-home.log'), step('a', { input_tokens: 100 }));
  fs.writeFileSync(path.join(dir, '2026-12-18-10-00-mz1757401101-home.log'), step('a', { input_tokens: 50 }));
  const e = windowEntries([Date.parse('2026-12-19T00:00Z'), Date.parse('2026-12-20T00:00Z')], { logs: dir, inbox: path.join(dir, 'none.md') });
  assert.deepEqual(e.map((x) => [x.name, x.units]), [['2026-12-19-10-00-mz1757401101-home.log', 100]]);
  const base = { day: '2026-12-19', sessions: [], saves: {}, commits: [], fullTests: [], stops: [], hold: null, limits: [], questions: [], tokensAll: 0 };
  assert.match(summaryText({ ...base, aiEntries: e, aiPrev: 50 }), /\n- Where the AI went: 1 sessions, 0 of them restarts \(0% of the AI\)\. That is 100% MORE than the day before\. Most AI: mz1757401101 home 100%/);
  assert.doesNotMatch(summaryText(base), /Where the AI went/, 'no sessions: no line');
});
