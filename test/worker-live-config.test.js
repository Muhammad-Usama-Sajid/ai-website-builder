// 15 Dec 2026 (owner): he paired orla + Northwind in the queue and lowered minFreeGb, but the RUNNING worker kept the
// settings it read at its start, so orla did not start. The worker loop now reads its settings every round.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { roundConfig } from '../scripts/auto-work.mjs';

test('worker: each round uses the settings as they are NOW (queue pair, memory limit)', () => {
  const start = { siteOrder: ['northwind'], minFreeGb: 4, finalCards: ['bloom'] };
  const now = { siteOrder: [['northwind', 'orla']], minFreeGb: 1.5, finalCards: ['bloom'] };
  assert.deepEqual(roundConfig(start, () => now), now);
});

test('worker: a config that cannot be read keeps the start settings (the final-cards guard stays)', () => {
  const start = { siteOrder: ['northwind'], finalCards: ['bloom'] };
  assert.deepEqual(roundConfig(start, () => ({ enabled: false, why: 'config.json could not be read', finalCards: [] })), start);
});

test('worker loop: the settings are read inside the loop, not once before it', () => {
  const src = fs.readFileSync(new URL('../scripts/auto-work.mjs', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('async function dispatch('), src.indexOf('\n}\n', src.indexOf('async function dispatch(')));
  const loop = body.slice(body.indexOf('for (;;) {'));
  assert.match(loop, /const cfg = roundConfig\(startCfg\)/);
  assert.match(loop, /const max = /, 'parallel is read every round too');
});
