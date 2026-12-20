// ONE HEAVY JOB ON THE PC AT A TIME (owner, 28 Nov 2026 night, after 3 restarts under load: "avoid the heavy so it
// won't turn off again"). A browser build waits here while another browser build (any card, any chat) is running.
// Builds started by any chat or chain go through build-card.js / exact-place / exact-phone, so the wait lives there,
// not in each chat. (The ONE_HEAVY_JOB=0 switch is removed, W3b G1.)
//
// A WAITING step is itself a node process running a heavy script, so waiters register in a queue folder
// (data/builder/heavy-wait/<pid>.json) and do not count as running. When nothing runs, the OLDEST waiter goes first
// (no two waiters can block each other).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const QUEUE_DIR = path.resolve(HERE, '..', 'data', 'builder', 'heavy-wait');

// The steps that drive the shared browser for a long time.
export const HEAVY = /(?:^|[\\/\s"])(build-card\.js|exact-place\.js|exact-phone\.js)(?:[\s"]|$)/;

/** Every process as {pid, ppid, name, cmd} (Windows: one PowerShell call). */
export function listProcesses() {
  const ps = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,CommandLine | ConvertTo-Json -Compress';
  const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const rows = JSON.parse(out || '[]');
  return (Array.isArray(rows) ? rows : [rows]).map((r) => ({
    pid: r.ProcessId, ppid: r.ParentProcessId, name: String(r.Name ?? ''), cmd: String(r.CommandLine ?? ''),
  }));
}

/** The top of a chain: a Claude session (claude.exe, the claude.cmd wrapper, the Claude Code cli) or the automatic
 *  worker. Everything under ONE session is one job; two sessions are two jobs, even under the same parent. */
export const SESSION_ROOT = /(^|[\\/\s"'])claude(\.exe|\.cmd)?["']?(\s|$)|@anthropic-ai[\\/]claude-code|auto-work\.mjs/i;
const isSessionRoot = (p) => /^claude(\.exe)?$/i.test(p.name) || SESSION_ROOT.test(p.cmd);

/** The OTHER heavy steps alive now: node processes running a heavy script that are not in MY chain: my chain = the
 *  top of my own chain (climbing my parents up to, not into, a Claude session or the worker) and everything under it.
 *  1 Dec 2026: before, the climb went on to the shared parents (the worker, the desktop app), so the builds of two
 *  parallel worker sessions (or two chats) counted as one chain and both ran at once. */
export function otherHeavyJobs(procs, self = process.pid) {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  let top = self;
  const climbed = new Set([self]);
  for (let p = byPid.get(self); p && byPid.has(p.ppid) && !climbed.has(p.ppid); p = byPid.get(p.ppid)) {
    if (isSessionRoot(byPid.get(p.ppid))) break;
    top = p.ppid;
    climbed.add(top);
  }
  const family = new Set([top, self]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of procs) if (!family.has(p.pid) && family.has(p.ppid) && p.ppid !== 0) { family.add(p.pid); grew = true; }
  }
  return procs.filter((p) => /^node(\.exe)?$/i.test(p.name) && HEAVY.test(p.cmd) && !family.has(p.pid));
}

/** The queue of waiting steps (live ones only; entries of dead processes are removed). */
export function readQueue(dir, alive) {
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json')); } catch { return []; }
  const out = [];
  for (const n of names) {
    let e = null;
    try { e = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); } catch { /* half written: next round */ }
    if (!e?.pid) continue;
    if (!alive.has(e.pid)) { try { fs.rmSync(path.join(dir, n), { force: true }); } catch { /* gone */ } continue; }
    out.push(e);
  }
  return out.sort((a, b) => a.at - b.at || a.pid - b.pid);
}

/** Decides one round: may `self` start now? */
export function mayStart(procs, queue, self) {
  const waiting = new Set(queue.map((e) => e.pid));
  const running = otherHeavyJobs(procs, self).filter((p) => !waiting.has(p.pid));
  if (running.length) return { go: false, why: running };
  const first = queue.find((e) => otherHeavyJobs(procs, self).some((p) => p.pid === e.pid) || e.pid === self);
  return first && first.pid !== self ? { go: false, why: [], before: first } : { go: true };
}

/** Waits (checking every `every` ms) until no other heavy step runs and this one is first in the queue. */
export async function waitForOtherHeavyJobs({
  log = console.log, every = 30000, list = listProcesses, sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)),
  env = process.env, self = process.pid, maxWaitMs = 6 * 3600 * 1000, dir = QUEUE_DIR, now = () => Date.now(),
} = {}) {
  const start = now();
  const mine = path.join(dir, `${self}.json`);
  const leave = () => { try { fs.rmSync(mine, { force: true }); } catch { /* gone */ } };
  let joined = false;
  let told = '';
  try {
    for (;;) {
      let procs;
      try { procs = list(); } catch (e) { log(`ONE HEAVY JOB: could not list processes (${e.message.split('\n')[0]}); going on`); return now() - start; }
      const alive = new Set(procs.map((p) => p.pid));
      const queue = readQueue(dir, alive);
      const verdict = mayStart(procs, joined ? queue : [...queue, { pid: self, at: start }].sort((a, b) => a.at - b.at || a.pid - b.pid), self);
      if (verdict.go) {
        if (told) log(`ONE HEAVY JOB: my turn now (waited ${Math.round((now() - start) / 60000)} min)`);
        return now() - start;
      }
      if (!joined) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(mine, JSON.stringify({ pid: self, at: start, cmd: process.argv.slice(1).join(' ').slice(0, 200) }));
        process.once('exit', leave);
        joined = true;
      }
      const what = verdict.why.length
        ? `another build is running (${verdict.why.map((p) => `${p.pid} ${p.cmd.replace(/^.*?(build-card\.js|exact-place\.js|exact-phone\.js)/, '$1').slice(0, 70)}`).join('; ')})`
        : `an earlier waiting build goes first (${verdict.before.pid})`;
      if (what !== told) { log(`ONE HEAVY JOB: waiting - ${what}. Owner rule: one heavy job at a time.`); told = what; }
      if (now() - start > maxWaitMs) throw new Error(`waited ${Math.round(maxWaitMs / 3600000)} h (${what}); stopped`);
      await sleep(every);
    }
  } finally {
    leave();
  }
}
