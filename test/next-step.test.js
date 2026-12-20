// 16 Dec 2026 (owner "progress update for both"): orla had NO open line for 6 hours. Its 5 pages were built, only
// Home was reviewed, and every page "waited for the site end", but no site end line was ever written. A site at the
// front of the queue with nothing open now gets its next step. Fails on the old code (no nextStepLines).
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextStepLines, parseInbox } from '../scripts/auto-work.mjs';

const C = 'mz3b4958f15b';
const done = `- [x] 2026-12-15T17:31 CONTINUE BUILD: "orla_demo" (card ${C}) page home -> x (times UTC) -- DONE\n`;
const NOW = new Date('2026-12-16T00:42:00Z');

test('built pages without a review get a review line; then the site end', () => {
  const st = { built: ['home', 'about', 'contact'], reviewed: ['home'] };
  const add = nextStepLines(parseInbox(done), { cards: [C], pageState: () => st, now: NOW });
  assert.equal(add.length, 2);
  assert.match(add[0], /^2026-12-16T00:42 PAGE REVIEW: "orla_demo" \(card mz3b4958f15b\) page about -> SEPARATE REVIEW/);
  const lines = parseInbox(`- [ ] ${add[0]}\n`); assert.equal(lines[0].job, 'review'); assert.equal(lines[0].page, 'about');
  const end = nextStepLines(parseInbox(done), { cards: [C], pageState: () => ({ built: ['home'], reviewed: ['home'] }), now: NOW });
  assert.equal(end.length, 1); assert.match(end[0], /SITE END: "orla_demo" \(card mz3b4958f15b\) -> .*OK PUBLISH/);
});

test('nothing while a line is open, after a site end / delivery line, for a final card or a card not in work', () => {
  const st = () => ({ built: ['home'], reviewed: ['home'] });
  assert.deepEqual(nextStepLines(parseInbox(`${done}- [ ] 2026-12-16T00:00 PAGE BUILD: "c" (card ${C}) page home (round 2) -> x\n`), { cards: [C], pageState: st }), []);
  assert.deepEqual(nextStepLines(parseInbox(`${done}- [x] 2026-12-16T00:00 SITE END: "c" (card ${C}) -> x\n`), { cards: [C], pageState: st }), []);
  assert.deepEqual(nextStepLines(parseInbox(done), { cards: [C], final: [C], pageState: st }), []);
  assert.deepEqual(nextStepLines(parseInbox(done), { cards: [], pageState: st }), []);
});

// 16 Dec 2026 (owner: "orla stood 2.5 h"): every PAGE REVIEW line says "its SITE END items are not its work", and the
// old test /\b(SITE END|DELIVER)\b/ on the whole text read that as a site end line, so no SITE END line was ever written.
// Only the line TYPE counts. Fails on the old code.
test('a PAGE REVIEW line that names the SITE END items does not count as a site end line', () => {
  const st = () => ({ built: ['home', 'about'], reviewed: ['home', 'about'] });
  const rev = `- [x] 2026-12-16T01:00 PAGE REVIEW: "c" (card ${C}) page about -> SEPARATE REVIEW; its SITE END items are not its work; DELIVER later (times UTC) -- DONE\n`;
  const add = nextStepLines(parseInbox(`${done}${rev}`), { cards: [C], pageState: st, now: NOW });
  assert.equal(add.length, 1); assert.match(add[0], /^2026-12-16T00:42 SITE END: /);
});

test('isSiteEndLine: the line type only', async () => {
  const { isSiteEndLine } = await import('../scripts/auto-work.mjs');
  for (const t of [`2026-12-16T00:00 SITE END: "c" (card ${C}) -> x`, `2026-12-16T00:00 DELIVER PREVIEW: "c" (card ${C})`,
    `2026-12-16T00:00 DELIVER (OWNER APPROVED): "c" (card ${C})`, `2026-12-16T00:00 DELIVER: "c"`]) assert.ok(isSiteEndLine(t), t);
  for (const t of [`2026-12-16T00:00 PAGE REVIEW: "c" (card ${C}) page about -> its SITE END items are not its work`,
    `2026-12-16T00:00 PAGE BUILD: "c" (card ${C}) page home -> then DELIVER`, `2026-12-16T00:00 OWNER REQUEST: "fix SITE END: x"`,
    `2026-12-16T00:00 DELIVERY CHECK: x`]) assert.ok(!isSiteEndLine(t), t);
});
