// Owner 15 Dec 2026: "I cant always check and ask to continue". A page that had used its minutes once (Northwind
// collaboration: 232 of 180) blocked every NEW job of that page (its next review, its next fix round) until his board
// comment "OK LIMIT <page>". Now each job line counts from its own time; a job that runs past the limit still stops
// and restarts by itself at most 5 times. The rounds cap is 6 (was 3). Every test here fails on the old code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { limitWhy, lineSince } from '../scripts/page-limit.mjs';
import { MAX_ROUNDS, parseInbox, blockReason } from '../scripts/auto-work.mjs';

const cfg = { pageLimit: { minutes: 180, tokens: 80e6 } };
const row = (startedAt, minutes) => ({ card: 'c1', page: 'collaboration', finished: new Date(startedAt + minutes * 60e3).toISOString(), startedAt, minutes, tokens: 1e6, log: `data/trello-sync/auto-work/x-${startedAt}-c1-collaboration.log` });
const lines = [{ card: 'c1', page: 'collaboration', text: 'x' }];
const usage = [row(Date.parse('2026-12-15T05:00:00Z'), 120), row(Date.parse('2026-12-15T09:00:00Z'), 112)].map((r) => ({ ...r }));
const pageOf = () => ({ page: 'collaboration' });

test('a new job line of a page has its own budget (old: the page\'s whole history blocked it)', () => {
  assert.equal(lineSince('2026-12-15T11:14 PAGE REVIEW: "N" (card c1) page collaboration -> go'), Date.parse('2026-12-15T11:14:00Z'));
  const line = { text: '2026-12-15T11:14 PAGE REVIEW: "N" (card c1) page collaboration (round 3) -> review (times UTC)' };
  const L = [{ card: 'c1', page: 'collaboration', text: `${line.text} (log ${usage[0].log})` }, { card: 'c1', page: 'collaboration', text: `x (log ${usage[1].log})` }];
  assert.equal(limitWhy('c1', 'collaboration', { cfg, usage, lines: L, comments: [], line }), null);
});

test('a job that itself used its minutes still waits (the safety stays)', () => {
  const line = { text: '2026-12-15T04:00 PAGE BUILD: "N" (card c1) page collaboration -> build (times UTC)' };
  const L = [{ card: 'c1', page: 'collaboration', text: `${line.text} (log ${usage[0].log})` }, { card: 'c1', page: 'collaboration', text: `x (log ${usage[1].log})` }];
  assert.match(limitWhy('c1', 'collaboration', { cfg, usage, lines: L, comments: [], line }) ?? '', /PAGE LIMIT: page collaboration used 232 of 180 minutes/);
});

test('fix rounds go on by themselves, also past 6 (owner 16 Dec 2026: no OK ROUND)', () => {
  assert.equal(MAX_ROUNDS, 6);
  const PB = (r) => `2026-12-15T12:00 PAGE BUILD: "N" (card c1) page collaboration (round ${r}) -> fix (times UTC)`;
  assert.equal(blockReason(parseInbox(`- [ ] ${PB(4)}`)[0], parseInbox(`- [ ] ${PB(4)}`)), null);
  assert.equal(blockReason(parseInbox(`- [ ] ${PB(7)}`)[0], parseInbox(`- [ ] ${PB(7)}`)), null);
});
