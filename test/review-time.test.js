// A review time is never later than the review file's save time (14 Dec 2026, alexmorgan: reviewers wrote Pakistan
// time marked "Z", 5 h in the future, so an OLD review looked newer than a later finish check).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { reviewTime } from '../squarespace/finish-page.mjs';

test('a written time later than the file save time becomes the save time', () => {
  assert.equal(reviewTime('2026-12-14T06:40:00Z', '2026-12-14T01:32:47.000Z'), '2026-12-14T01:32:47.000Z');
});
test('a written time before the save time is kept; no date / not a date = the save time', () => {
  assert.equal(reviewTime('2026-12-14T00:00:00Z', '2026-12-14T00:05:16.000Z'), '2026-12-14T00:00:00.000Z');
  assert.equal(reviewTime(undefined, '2026-12-14T00:05:16.000Z'), '2026-12-14T00:05:16.000Z');
  assert.equal(reviewTime('yesterday', '2026-12-14T00:05:16.000Z'), '2026-12-14T00:05:16.000Z');
});
test('the gate and the progress sheet both use it (the old gate only corrected a time OLDER than the check)', () => {
  const g = fs.readFileSync(new URL('../squarespace/finish-page.mjs', import.meta.url), 'utf8');
  assert.match(g, /reviewedAt: reviewTime\(rv\.reviewedAt, fs\.statSync\(rf\)\.mtime/);
  const p = fs.readFileSync(new URL('../scripts/card-progress.mjs', import.meta.url), 'utf8');
  assert.match(p, /reviewTime\(rv\.reviewedAt/);
});
