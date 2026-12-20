// 14 Dec 2026 (owner, alexmorgan: "in the answer it says its completed or may be not clear about the progress"): the
// reply mixed old notes with new facts. The progress sheet is built only from facts, and the reply worker must use it.
// Fails on the old code (no sheet, no rule).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { progressFacts, progressText, waitingForOwner, jobWords, reviewOf } from '../scripts/card-progress.mjs';

const now = Date.parse('2026-12-14T01:30:00Z');
const ok = { reviewedAt: 'x', sections: [{ n: 1, 1440: 'ok', 390: 'ok' }, { n: 2, 1440: 'ok (small)', 390: 'ok' }] };
const bad = { reviewedAt: 'x', sections: [{ n: 1, 1440: 'ok', 390: 'ok' }, { n: 2, 1440: 'the button sits 40px too low', 390: 'ok' }] };

test('each page gets ONE clear state from the facts; "ALL DONE" only when every page is ready and nothing waits in line', () => {
  const f = progressFacts({
    pages: ['home', 'services', 'case-studies', 'about', 'contact'], built: ['home', 'services', 'case-studies', 'about'],
    reviews: { home: ok, services: ok, 'case-studies': bad, about: null },
    running: [{ page: 'services', line: '2026-12-13T23:37 PAGE REVIEW: "x" (card c) page services -> review' }],
    open: [{ page: 'services', text: '2026-12-13T23:37 PAGE REVIEW: "x" (card c) page services -> review' }, { page: null, text: '2026-12-13T11:40 CONTINUE BUILD: "x" (card c) -> then a PAGE REVIEW, header + footer' }],
    comments: [{ at: '2026-12-14T01:21:00Z', text: 'QUESTION: to show the full menu please write: OK PUBLISH menu' }], now,
  });
  const t = progressText(f, { title: 'alexmorgan', at: '2026-12-14T01:30:00Z' });
  assert.match(t, /^PROGRESS of alexmorgan \(facts at 12-14 06:30 PKT\): NOT DONE YET: 1 of 5 pages ready\./);
  assert.match(t, /- home: READY: built and reviewed, every section ok/);
  assert.match(t, /- services: WORKING NOW: a review/);
  assert.match(t, /- case-studies: REVIEW FOUND FAULTS in section 2 \(of 2\)/);
  assert.match(t, /- about: BUILT, NOT REVIEWED YET/);
  assert.match(t, /- contact: NOT BUILT YET/);
  assert.match(t, /whole site, NEXT IN LINE: the build plan of the whole site/, 'a long line is named by its head, not by "review" in its body');
  assert.match(t, /WAITING FOR YOU: "OK PUBLISH menu"/);
  const all = progressFacts({ pages: ['home'], built: ['home'], reviews: { home: ok }, running: [], open: [], comments: [], now });
  assert.match(progressText(all), /ALL DONE: 1 of 1 pages ready.*\n.*\nWAITING FOR YOU: nothing\./);
});

test('an OK the owner already wrote (or "OK FAULTS all") is not waiting; an ask older than 24 h is dropped', () => {
  const cs = [{ at: '2026-12-14T00:00:00Z', text: 'please write: OK FAULTS home' }, { at: '2026-12-14T00:10:00Z', text: 'please write: OK CSS heading links' },
    { at: '2026-12-14T00:20:00Z', by: 'owner', text: 'OK CSS heading links' }, { at: '2026-12-12T00:00:00Z', text: 'please write: OK CSS number circles' }];
  assert.deepEqual(waitingForOwner(cs, now, { faultsOk: (p) => p === 'home' }).map((w) => w.ok), []);
  assert.deepEqual(waitingForOwner(cs, now).map((w) => w.ok), ['OK FAULTS home']);
  assert.equal(jobWords('2026-12-14T01:29 OWNER COMMENT on "x": "So you are done now ?"'), 'an answer to your comment');
  assert.deepEqual(reviewOf(bad).faults, [2]);
});

test('the reply worker must answer every progress question with the sheet, word for word', () => {
  const src = fs.readFileSync(new URL('../scripts/auto-work.mjs', import.meta.url), 'utf8');
  assert.match(src, /FIRST run node scripts\/card-progress\.mjs <id> and put its sheet in the/);
});
