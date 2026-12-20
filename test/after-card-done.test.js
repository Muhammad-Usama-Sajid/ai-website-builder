// AFTER A SITE (owner 19 Dec 2026, going to sleep: "finish Northwind 2 first ... next work on our latest plan"). A line
// with "(after card <id> is done)" waits while that card has open work that can run. Fails on the old code (the marker
// was ignored: the tool job would start at once beside the site).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInbox, blockReason } from '../scripts/auto-work.mjs';

const lines = (...rows) => parseInbox(['# inbox', ...rows].join('\n'));
const TOOL = '- [ ] 2026-12-19T20:00 TOOL FIX: the AI-saving plan (after card mxnorthwind is done) -> build it (times UTC)';

test('a line "(after card X is done)" waits while card X has an open line that can run', () => {
  const ls = lines('- [ ] 2026-12-19T18:42 PAGE BUILD: "N" (card mxnorthwind) page home -> fix it (times UTC)', TOOL);
  const tool = ls.find((l) => /AI-saving/.test(l.text));
  assert.match(blockReason(tool, ls, {}) ?? '', /after card mxnorthwind is done/);
});

test('it starts when card X has only lines left for someone, or none', () => {
  const left = lines('- [ ] 2026-12-19T18:42 DELIVER PREVIEW: "N" (card mxnorthwind) -> deliver -- LEFT FOR owner: approval', TOOL);
  assert.equal(blockReason(left.find((l) => /AI-saving/.test(l.text)), left, {}), null);
  const none = lines('- [x] 2026-12-19T18:42 PAGE BUILD: "N" (card mxnorthwind) page home -> done -- DONE', TOOL);
  assert.equal(blockReason(none.find((l) => /AI-saving/.test(l.text)), none, {}), null);
});
