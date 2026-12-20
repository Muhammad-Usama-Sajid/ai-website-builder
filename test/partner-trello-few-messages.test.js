// Owner, 30 Nov 2026: "do not send so many messages on the partner's Trello: only to get instructions/input or access,
// and when the website is made. Everything else comes to my board." Before, every move of our card posted
// "Design is ready and waiting for review." / "Work started on our side." to the partner (these tests fail there).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { promptFor } from '../scripts/auto-work.mjs';

test('moving our card to Review or Building posts nothing to the partner; Done still delivers', () => {
  const c = JSON.parse(fs.readFileSync(new URL('../data/trello-sync/config.json', import.meta.url), 'utf8'));
  assert.equal(c.pushComments.review, undefined);
  assert.equal(c.pushComments.building, undefined);
  assert.ok(c.pushComments.done, 'the finished site is still announced (and the card moved)');
});

test('the worker writes to the partner only for input, access, client questions and delivery', () => {
  const p = promptFor({ text: 'NEW TODO: "x"' });
  assert.match(p, /PARTNER'S TRELLO GETS FEW MESSAGES/);
  assert.match(p, /ONLY on our board \(card-comment\.mjs\)/);
});
