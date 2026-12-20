// Owner, 2 Dec 2026: "complete Wellness by the end of Wednesday ... next Moms On Duty, after that Cobalt, then according to
// dates; 1 website at a time". The old worker took any card's lines side by side.
import test from 'node:test';
import assert from 'node:assert/strict';
import { focusCard, planBatch, parseInbox } from '../scripts/auto-work.mjs';

const inbox = parseInbox([
  '- [ ] 2026-11-30T22:08 BUILD: "B" (card bbbbbbbbbbbb) -> 8 pages',
  '- [ ] 2026-12-02T03:01 PAGE BUILD: "A" (card aaaaaaaaaaaa) page home -> build',
  '- [ ] 2026-12-02T03:01 PAGE BUILD: "A" (card aaaaaaaaaaaa) page about -> build',
  '- [ ] 2026-12-01T07:54 NEW REVISION: "C" -> our card cccccccccccc (https://trello.com/c/x) (times UTC)',
  '- [ ] 2026-11-29T10:00 BUILD: "D" (card dddddddddddd) -> 3 pages',
].join('\n'));

test('one website at a time: the first card of siteOrder with open work, then the oldest; revisions still run', () => {
  assert.equal(focusCard(inbox, { siteOrder: ['aaaaaaaaaaaa', 'bbbbbbbbbbbb'] }), 'aaaaaaaaaaaa');
  const plan = planBatch(inbox, { max: 6, oneSite: true, siteOrder: ['aaaaaaaaaaaa', 'bbbbbbbbbbbb'] });
  const cards = plan.start.map((l) => l.card);
  assert.ok(cards.every((c) => c === 'aaaaaaaaaaaa' || c === 'cccccccccccc'), `started: ${cards}`);
  assert.ok(cards.includes('cccccccccccc'), 'a client revision may run beside the focus site');
  assert.ok(plan.waiting.some((w) => w.line.card === 'bbbbbbbbbbbb' && /one website at a time/.test(w.why)));
  assert.equal(focusCard(inbox, { siteOrder: [] }), 'dddddddddddd', 'after the list: the card with the oldest open line');
  const old = planBatch(inbox, { max: 6 }).start.map((l) => l.card);
  assert.ok(old.includes('bbbbbbbbbbbb'), 'switched off: the old behaviour');
});

// 3 Dec 2026: the owner's answers job ("OWNER REQUEST: Harbor Health: apply the owner answers ...") sat on the chat
// card for 5 hours as "one website at a time: card <Wellness> first". His own requests run beside the focus site.
test('an OWNER REQUEST line on the chat card is never held by the one-website rule', () => {
  const lines = parseInbox([
    '- [ ] 2026-12-02T03:01 PAGE BUILD: "A" (card aaaaaaaaaaaa) page home -> build',
    '- [ ] 2026-12-03T00:20 OWNER REQUEST: "A: apply the owner answers" -> our card eeeeeeeeeeee (times UTC)',
  ].join('\n'));
  assert.equal(focusCard(lines, { siteOrder: [] }), 'aaaaaaaaaaaa', 'an owner request never becomes the focus');
  const plan = planBatch(lines, { max: 6, oneSite: true, siteOrder: ['aaaaaaaaaaaa'] });
  assert.ok(plan.start.some((l) => /OWNER REQUEST/.test(l.text)), `waiting: ${plan.waiting.map((w) => w.why)}`);
});
