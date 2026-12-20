// PC + work status from facts (owner, 30 Nov 2026). Plain code parts only (no PowerShell here).
import test from 'node:test';
import assert from 'node:assert/strict';
import { describeProcess, cutByRestart, report } from '../scripts/pc-status.mjs';
import { promptFor } from '../scripts/auto-work.mjs';

test('running processes are named in plain words; other processes are left out', () => {
  assert.match(describeProcess('node.exe', 'node scripts/auto-work.mjs --owner-comments'), /reply worker/);
  assert.match(describeProcess('node.exe', 'node scripts/auto-work.mjs'), /automatic worker/);
  assert.match(describeProcess('node.exe', 'node squarespace/update-design.js mx0 home'), /build step/);
  assert.match(describeProcess('python.exe', 'D:\\projects\\voice-tool\\tools\\venv\\Scripts\\python.exe -I tools\\transcribe.py'), /transcription/);
  assert.equal(describeProcess('node.exe', 'C:\\x\\eslint-server.js'), null);
});

test('claimed open lines from before the last start are reported as cut off by the restart', () => {
  const lines = [
    { open: true, text: 'BUILD: "W" -- claimed by Wellness chat 2026-11-29T14:30' },
    { open: true, text: 'NEW: "n" -- claimed by auto-work 2026-11-30T10:21 (log x)' },
    { open: false, text: 'OLD: done -- claimed by x 2026-11-28T10:00' },
    { open: true, text: 'WAITING: not claimed' },
  ];
  assert.deepEqual(cutByRestart(lines, '2026-11-29T21:25:00Z').map((l) => l.text.slice(0, 9)), ['BUILD: "W']);
});

test('the report says plainly when the PC powered off and what was cut off', () => {
  const r = report({
    now: '2026-11-30T10:22:55Z', lastStart: '2026-11-29T21:24:56Z', uptimeHours: 13, unexpectedPowerOffs3Days: 1,
    powerEvents: [{ at: '2026-11-29T21:25:03Z', id: 41, kind: 'UNEXPECTED POWER-OFF (no clean shutdown)' }],
    cpuPercent: 60, freeMemoryGB: 11.6, memoryGB: 31.9, onCharger: true, batteryPct: 100, freeDiskGB: { C: 18.5, D: 9.4 },
    running: [], workers: { main: null, replies: null }, lastTrelloSync: null, openLines: [], cutByRestart: ['BUILD: "W"'],
  });
  assert.match(r, /PC started: 30\/11\/2026, 02:24:56 PKT/);
  assert.match(r, /UNEXPECTED POWER-OFF/);
  assert.match(r, /CUT OFF BY THE LAST RESTART \(1\)/);
});

test('the reply worker must read the facts before it answers questions about the PC', () => {
  assert.match(promptFor({ text: 'x' }), /node scripts\/pc-status\.mjs and answer ONLY from its facts/);
});
