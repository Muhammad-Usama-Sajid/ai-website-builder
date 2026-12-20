// alexmorgan, 14 Dec 2026: the publish session stopped at the AI limit right after "Switch done ... Now password 123
// and the visitor test"; the next session read "do ONLY what is left", took the publish as finished and skipped the
// password, the visitor test and the delivery. The restart line now carries the last words and a proof rule.
// Old tool: no last words, no proof rule (these tests fail on it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lastWords, limitRestartLine, continuationLine, PROOF_RULE } from '../scripts/auto-work.mjs';

const msg = (text) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
const LOG = [msg('Rehearsal PASSED.'), JSON.stringify({ type: 'user' }), msg('Switch done: menu Home, Services.'), msg('Now password 123 -- and the visitor test. THE JOB: x')].join('\n');

test('lastWords: the last 3 messages, one line, no " -- " and no "THE JOB:" (they would break the line)', () => {
  const w = lastWords(LOG);
  assert.match(w, /Rehearsal PASSED\. \/ Switch done: menu Home, Services\. \/ Now password 123 - and the visitor test\./);
  assert.ok(!w.includes(' -- ') && !w.includes('THE JOB:'));
  assert.equal(lastWords(''), '');
});

test('a restart at the AI limit carries the proof rule and the last words; THE JOB stays the same', () => {
  const line = '2026-12-14T16:50 SITE END: "sample-site" (card mxsample00001) -> PUBLISH: password 123 + visitor test (times UTC) -- claimed by auto-work 2026-12-14T17:01 (log x.log)';
  const next = limitRestartLine(line, { rel: 'x.log', last: lastWords(LOG), now: new Date('2026-12-14T17:10:00Z') });
  assert.ok(next.includes(PROOF_RULE));
  assert.match(next, /last words: "Rehearsal PASSED\..*Now password 123/);
  assert.match(next, / THE JOB: 2026-12-14T16:50 SITE END: "sample-site" \(card mxsample00001\) -> PUBLISH: password 123 \+ visitor test \(times UTC\)$/);
  // a second restart keeps the same job (no growing chain of last words)
  const again = limitRestartLine(next, { rel: 'y.log', last: 'later words' });
  assert.match(again, /\(limit restart 2 of 5\)/);
  assert.equal((again.match(/THE JOB:/g) ?? []).length, 1);
  assert.equal((again.match(/last words/g) ?? []).length, 1);
});

test('a time-cap continuation carries the proof rule too', () => {
  const next = continuationLine('2026-12-14T10:00 PAGE BUILD: "x" (card abc) page home -> build (times UTC)', 'over the time cap', { last: 'Saving section 3 now' });
  assert.ok(next.includes(PROOF_RULE)); assert.match(next, /last words: "Saving section 3 now"/);
});
