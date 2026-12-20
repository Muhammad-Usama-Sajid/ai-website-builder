// The board flow check's rule (owner, 29 Nov 2026: dead ends on the board must be found by the tool, not by him).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadEnds } from '../scripts/board-flow-check.mjs';

test('a card with no button and no next step is a dead end', () => {
  assert.equal(deadEnds({ hasSection: true, buttons: [], text: 'Shopify - the Shopify panel below' }).length, 1);
  assert.equal(deadEnds({ hasSection: true, buttons: ['Start'], text: '' }).length, 0);
  assert.equal(deadEnds({ hasSection: true, buttons: [], text: 'Started 29 Nov. Claude designs the Home page first' }).length, 0);
  assert.equal(deadEnds({ hasSection: false, buttons: [], text: '' }).length, 0, 'plain task cards are fine');
  assert.equal(deadEnds({ listDone: true, hasSection: true, buttons: [], text: '' }).length, 0);
});

test('a design waiting for the owner without a "Want changes?" box is a dead end (Kestrel, 29 Nov)', () => {
  const s = { hasSection: true, buttons: ['Approve Home, design the other pages'], text: 'Look at the Home design', designWaiting: true };
  assert.match(deadEnds({ ...s, hasChangeBox: false })[0], /Want changes/);
  assert.equal(deadEnds({ ...s, hasChangeBox: true }).length, 0);
});

test('a design that was made but is not shown on the card is a dead end (Kestrel Shopify card, 29 Nov)', () => {
  assert.match(deadEnds({ hasSection: true, buttons: ['Connect store'], text: 'Shopify - the Shopify panel below', designMade: true, hasDesign: false }).join(), /does not show it/);
  assert.equal(deadEnds({ hasSection: true, buttons: ['Approve'], text: '', designMade: true, hasDesign: true, designWaiting: true, hasChangeBox: true }).length, 0);
});
