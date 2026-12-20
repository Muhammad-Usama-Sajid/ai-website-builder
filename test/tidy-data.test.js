// TIDY DATA (owner 15 Dec 2026: the tool folder was 16 GB; old look-check runs 3.2 GB, old evidence 0.5 GB). Before
// there was no cleanup at all: every run stayed forever.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oldQuickRuns, oldEvidence } from '../scripts/tidy-data.mjs';

const DAY = 86400e3;
const NOW = Date.parse('2026-12-15T12:00:00Z');

test('tidy: old look-check runs go, the newest run of each page always stays', () => {
  const runs = [
    { page: 'a/home', dir: 'h1', time: NOW - 10 * DAY },
    { page: 'a/home', dir: 'h2', time: NOW - 9 * DAY },
    { page: 'a/about', dir: 'b1', time: NOW - 1 * DAY },
    { page: 'a/about', dir: 'b2', time: NOW - 0.5 * DAY },
    { page: 'a/old', dir: 'o1', time: NOW - 40 * DAY },
  ];
  assert.deepEqual(oldQuickRuns(runs, NOW).map((r) => r.dir), ['h1']);
});

test('tidy: evidence pictures older than 7 days go, newer stay', () => {
  const files = [{ file: 'x', time: NOW - 8 * DAY }, { file: 'y', time: NOW - 2 * DAY }];
  assert.deepEqual(oldEvidence(files, NOW).map((f) => f.file), ['x']);
});
