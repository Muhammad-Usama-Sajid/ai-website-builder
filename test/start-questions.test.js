// One question round at the start of a site's build (owner 14 Dec 2026). Before: "write OK FAULTS <page>" came page by
// page, each time a page got stuck (alexmorgan: 5 asks, the work waited each time).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startQuestion, START_MARK } from '../server/start-questions.js';
import { waitingForOwner } from '../scripts/card-progress.mjs';

test('asked once, at the start, for a Squarespace build; the progress sheet lists it as waiting for him', () => {
  const q = startQuestion({ comments: [] });
  assert.match(q, /write "OK FAULTS all"/);
  const at = new Date().toISOString();
  assert.deepEqual(waitingForOwner([{ id: 'a', at, text: q }]).map((w) => w.ok), ['OK FAULTS all']);
  assert.equal(startQuestion({ comments: [{ id: 'a', at, text: q }] }), null, 'never twice on one card');
});
test('not for Shopify, and not when he already wrote OK FAULTS all on the board', () => {
  assert.equal(startQuestion({ comments: [] }, { shopify: true }), null);
  assert.equal(startQuestion({ comments: [{ id: 'o', at: '2026-12-13T02:58:00Z', text: 'OK FAULTS all', by: 'owner', from: 'board' }] }), null);
  assert.ok(startQuestion({ comments: [{ id: 't', at: '2026-12-13T02:58:00Z', text: 'OK FAULTS all' }] }), 'a tool comment is not his answer');
});
test('the design approval posts it (the old approval posted nothing)', () => {
  const s = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  const h = s.slice(s.indexOf("action === 'design-approve'"), s.indexOf("action === 'design-changes'"));
  assert.match(h, /startQuestion\(job, \{ shopify: shop \}\)/);
  assert.ok(START_MARK.length > 10);
});
