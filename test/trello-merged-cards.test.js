// MERGED CARDS (owner 18 Dec 2026: "merge clientdoc and Shopify N Moiz, they are the same"): one card of ours can hold
// more than one partner Trello card. Before, the sync knew only trello.cardId, so a merged-away card came back at the
// next sync (every 30 min) as a new card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { trelloIndex, pushesFor } from '../scripts/trello-work.mjs';

test('an extra Trello link finds the merged card; a main link wins over an extra link', () => {
  const main = { id: 'a', trello: { cardId: 'T1', alsoCardIds: ['T2', 'T3'] } };
  const other = { id: 'b', trello: { cardId: 'T3' } };
  const m = trelloIndex([main, other, { id: 'c' }]);
  assert.equal(m.get('T1'), main);
  assert.equal(m.get('T2'), main, 'the merged-away Trello card is not made again');
  assert.equal(m.get('T3'), other, 'a card whose main link it is keeps it');
  assert.equal(m.size, 3);
});
test('only the main link pushes to the partner', () => {
  const job = { trello: { cardId: 'T1', alsoCardIds: ['T2'] } };
  assert.equal(pushesFor(job, 'T1'), true);
  assert.equal(pushesFor(job, 'T2'), false);
  assert.equal(pushesFor({}, 'T9'), true, 'a card just linked by the sync pushes as before');
});
test('the sync uses both', () => {
  const s = fs.readFileSync(new URL('../scripts/trello-sync.mjs', import.meta.url), 'utf8');
  assert.match(s, /const byTrello = trelloIndex\(ours\);/);
  assert.match(s, /if \(job && pushesFor\(job, card\.id\)\) \{/);
});
