// 1 Dec 2026: Cobalt & Co's approved BUILD line waited over an hour because a 29 Nov chat claim on the same card
// (the chat was long gone) still marked the card busy. A claim from before the last restart on a card that has not
// changed for an hour no longer blocks it; a chat that still works (its card changes) keeps the card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { claimTime, parseInbox, pickNext, staleClaim } from '../scripts/auto-work.mjs';

const INBOX = [
  '- [ ] 2026-11-28T14:22 NEW IN PROGRESS: "andrewmackintos" -> our card mz9bcf1e1557 (https://trello.com/c/F86NOlhK) (times UTC) -- claimed by videoeditor-34 chat 2026-11-29T14:30',
  '- [ ] 2026-11-30T22:08 BUILD: "Cobalt & Co" (card mz9bcf1e1557) -> 8 approved pages (times UTC)',
].join('\r\n');
const now = Date.parse('2026-11-30T23:20:00Z');
const bootMs = Date.parse('2026-11-29T21:24:56Z'); // the PC started 30 Nov 02:24 PKT

test('the claim time is read from the line', () => {
  assert.equal(claimTime(INBOX.split('\r\n')[0]), Date.parse('2026-11-29T14:30Z'));
  assert.equal(claimTime('x -- claimed by auto-work 10:08'), null, 'no date: never called stale');
});

test('the old code kept the BUILD waiting; now a left-over claim does not block the card', () => {
  const lines = parseInbox(INBOX);
  assert.equal(pickNext(lines), null, 'without the facts: as before');
  const quiet = { bootMs, now, cardChangedMs: () => Date.parse('2026-11-30T22:08:14Z') }; // last change 72 min ago
  assert.match(pickNext(lines, { claims: quiet })?.text ?? '', /BUILD: "Cobalt & Co"/);
});

test('a chat that still works keeps its card; a claim made after the restart always blocks', () => {
  const lines = parseInbox(INBOX);
  const busyCard = { bootMs, now, cardChangedMs: () => now - 20 * 60 * 1000 };
  assert.equal(pickNext(lines, { claims: busyCard }), null);
  const fresh = parseInbox(INBOX.replace('2026-11-29T14:30', '2026-11-30T09:00'));
  assert.equal(staleClaim(fresh[0], { bootMs, now, cardChangedMs: () => null }), false);
  assert.equal(pickNext(fresh, { claims: { bootMs, now, cardChangedMs: () => null } }), null);
});

// 1 Dec 2026 (owner: "what if the progress pauses due to a fault?"): a chat stopped mid-work (its helpers stopped with
// it) and its claimed line waited for ever. Now a chat claim quiet for 90+ min is TAKEN OVER by the worker.
test('a stopped chat\'s claimed line is taken over after 90 quiet minutes; a working chat keeps it', () => {
  const T = Date.parse('2026-12-01T14:00:00Z');
  const boot = Date.parse('2026-12-01T00:00:00Z');
  const lines = parseInbox('- [ ] 2026-12-01T05:15 FINISH WELLNESS (card mz9c1e90d286) -- claimed by sqsp chat 2026-12-01T10:00');
  const quiet = { bootMs: boot, now: T, cardChangedMs: () => T - 100 * 60 * 1000 };
  assert.match(pickNext(lines, { claims: quiet })?.text ?? '', /FINISH WELLNESS/, 'quiet for 100 min: taken over');
  const working = { bootMs: boot, now: T, cardChangedMs: () => T - 10 * 60 * 1000 };
  assert.equal(pickNext(lines, { claims: working }), null, 'files changed 10 min ago: the chat still works');
  const byWorker = parseInbox('- [ ] 2026-12-01T05:15 FINISH X (card c9) -- claimed by auto-work 2026-12-01T10:00');
  assert.equal(pickNext(byWorker, { claims: quiet }), null, 'the worker never takes over its own running line');
});
