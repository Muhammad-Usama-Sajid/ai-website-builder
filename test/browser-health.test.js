// SHARED BROWSER HEALTH (16 Dec 2026): the shared browser answered /json/version but every full connect hung; three
// fix rounds stopped and waited for a chat. Now two hung connects in a row = the safe restart (never during a save,
// build or heavy run). Fake browser parts only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { healthTick, HUNG_IN_A_ROW } from '../squarespace/browser-health.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bh-'));
const parts = (o = {}) => ({ cdp: 'http://127.0.0.1:1', up: async () => true, probe: async () => ({ ok: false, ms: 60000, why: 'Timeout' }), refusal: () => null, after: () => {}, ...o });

test(`a hung connect ${HUNG_IN_A_ROW} times in a row restarts the browser (safe restart); once is only noted`, async () => {
  const data = tmp(); let restarts = 0; let watch = 0;
  const p = parts({ restart: async () => { restarts++; }, after: () => { watch++; } });
  assert.equal(await healthTick({ data, ...p }), 'hung 1');
  assert.equal(restarts, 0, 'one hung connect is not enough (it may be slow once)');
  assert.equal(await healthTick({ data, ...p }), 'restarted');
  assert.equal(restarts, 1); assert.equal(watch, 1, 'the tab watchdog starts again for the new browser');
  assert.match(fs.readFileSync(path.join(data, 'builder', 'browser-health.log'), 'utf8'), /RESTARTED/);
});

test('a working connect resets the count; a save / build / heavy run refuses the restart; a missing browser is not this check\'s job', async () => {
  const data = tmp(); let restarts = 0;
  const restart = async () => { restarts++; };
  await healthTick({ data, ...parts({ restart }) });
  assert.equal(await healthTick({ data, ...parts({ restart, probe: async () => ({ ok: true, ms: 20 }) }) }), 'ok');
  assert.equal(await healthTick({ data, ...parts({ restart }) }), 'hung 1', 'counted from 0 again');
  assert.match(await healthTick({ data, ...parts({ restart, refusal: () => 'a save is in progress' }) }), /^refused: a save/);
  assert.equal(restarts, 0);
  assert.equal(await healthTick({ data, ...parts({ restart, up: async () => false }) }), 'down');
  assert.equal(restarts, 0);
});
