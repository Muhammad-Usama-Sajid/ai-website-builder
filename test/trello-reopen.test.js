// New work on a card that is FINISHED on our board brings it back to "New" (14 Dec 2026, thipphavanh: the partner moved
// the old card back to "Todo" with a new brief on 6 Dec; the old sync left our card in Done, the owner never saw it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { reopenForWork } from '../scripts/trello-work.mjs';

test('a Done card with new work goes back to New, with a note; nothing else moves', () => {
  const r = reopenForWork({ listId: 'done', status: 'done' }, { work: true, cardName: 'thipphavanh', list: 'Todo' });
  assert.equal(r.listId, 'new'); assert.equal(r.status, 'review');
  assert.match(r.note, /NEW ORDER \/ NEW WORK from the partner on "thipphavanh" \(their Trello list "Todo"\)/);
  assert.equal(reopenForWork({ listId: 'done', status: 'review' }, { work: true, cardName: 'x', list: 'Todo' }).status, undefined, 'a status other than done is kept');
  assert.equal(reopenForWork({ listId: 'building' }, { work: true, cardName: 'x', list: 'Todo' }), null, 'an active card stays where it is');
  assert.equal(reopenForWork({ listId: 'done' }, { work: false, cardName: 'x', list: 'Done' }), null, 'no new work: stays in Done');
});
test('the sync uses it and never pushes the move to the partner (it pushes only a move INTO Done)', () => {
  const s = fs.readFileSync(new URL('../scripts/trello-sync.mjs', import.meta.url), 'utf8');
  assert.match(s, /const reopen = reopenForWork\(job, \{ work, cardName: card\.name, list: card\.list \}\);/);
  assert.match(s, /st\.localList = job\.listId;/);
  const c = JSON.parse(fs.readFileSync(new URL('../data/trello-sync/config.json', import.meta.url), 'utf8'));
  assert.equal(c.pushComments.new, undefined, 'no push comment for New');
});
