import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// 1 Dec 2026: one card without createdAt in the server's memory made /api/jobs answer 500 for the WHOLE board.
test('the board card list never crashes on a card without a date or order', () => {
  const src = fs.readFileSync(new URL('../server/store.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export function listJobs'), src.indexOf('export function saveJob'));
  assert.ok(!/\b[ab]\.createdAt\.localeCompare/.test(body), 'listJobs calls createdAt.localeCompare without a guard');
  const sort = body.match(/\.sort\(([\s\S]*?)\);\s*\}/)[1];
  const cmp = eval(sort);
  const cards = [{ order: 0, createdAt: '2026-12-01' }, { order: 0 }, { createdAt: '2026-11-30' }];
  assert.doesNotThrow(() => cards.sort(cmp));
});

// 1 Dec 2026: 10 "zz-test-design-file-*" folders (a test's own, deleted after it) came back, because the board took them
// in and saved them again; the board then showed "Part of the page could not be drawn" (no job.brief).
test('a card folder without a brief is never taken in by the board, and a card front never needs one', () => {
  const store = fs.readFileSync(new URL('../server/store.js', import.meta.url), 'utf8');
  assert.match(store, /if \(!job\?\.id \|\| !job\.brief\) return null;/);
  const front = fs.readFileSync(new URL('../extension/js/board.js', import.meta.url), 'utf8');
  assert.doesNotMatch(front, /esc\(job\.brief\.businessName\)/);
});
